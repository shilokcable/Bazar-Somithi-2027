import React, { useState, useMemo, useEffect } from 'react';
import { useSomiti } from '../../context/SomitiContext';
import { 
  FileSpreadsheet, 
  Download, 
  Copy, 
  Check, 
  Calendar, 
  Search, 
  ExternalLink,
  RefreshCw,
  Code2,
  Globe,
  Radio,
  CheckCircle2,
  AlertTriangle,
  UploadCloud,
  DownloadCloud,
  Sparkles,
  Link2,
  Layers,
  HelpCircle
} from 'lucide-react';
import { GOOGLE_APPS_SCRIPT_SOURCE } from '../../data/googleAppsScriptCode';
import { testGoogleScriptConnection } from '../../services/googleSheetService';
import { MonthlyMatrixSheet } from './MonthlyMatrixSheet';

export const GoogleSheetView: React.FC = () => {
  const { 
    members, 
    collections, 
    loans, 
    notices,
    selectedDate, 
    setSelectedDate, 
    getMemberFinancials,
    googleScriptUrl,
    setGoogleScriptUrl,
    isAutoSyncEnabled,
    setIsAutoSyncEnabled,
    isSyncing,
    lastSyncTime,
    syncStatus,
    syncToGoogleSheet,
    syncDailySheetToGoogleSheet,
    syncMonthlyMatricesToGoogleSheet,
    fetchFromGoogleSheet
  } = useSomiti();

  const [activeSheetTab, setActiveSheetTab] = useState<'gas' | 'monthly' | 'daily' | 'master' | 'loans'>('gas');
  const [searchTerm, setSearchTerm] = useState('');
  const [copied, setCopied] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);

  // GAS Setup state
  const [urlInput, setUrlInput] = useState(googleScriptUrl);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    message: string;
    spreadsheetName?: string;
    scriptVersion?: string;
    supportsDailySheet?: boolean;
    supportsMonthlyDashboard?: boolean;
    supportsYearMonthSelector?: boolean;
    supportsSafeDashboardV2?: boolean;
    supportsMonthTabRead?: boolean;
    supportsTwoWayAutoSync?: boolean;
  } | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    setUrlInput(googleScriptUrl);
  }, [googleScriptUrl]);

  // Daily records for selected date
  const dailySheetData = useMemo(() => {
    return members.map(m => {
      const rec = collections.find(c => c.date === selectedDate && c.memberId === m.id);
      const collected = rec ? rec.collectedAmount : 0;
      const target = m.dailyTarget;
      const due = Math.max(0, target - collected);
      const status = collected >= target ? 'পরিশোধিত' : collected > 0 ? 'আংশিক' : 'বকেয়া';

      return {
        sl: m.sl,
        id: m.id,
        name: m.nameBn,
        shop: m.shopNameBn,
        phone: m.phone,
        target,
        collected,
        due,
        status,
        collector: rec ? rec.collectorName : '-',
        timestamp: rec ? rec.timestamp : '-'
      };
    });
  }, [members, collections, selectedDate]);

  // Master Ledger Sheet
  const masterSheetData = useMemo(() => {
    return members.map(m => {
      const fin = getMemberFinancials(m.id);
      return {
        sl: m.sl,
        id: m.id,
        name: m.nameBn,
        shop: m.shopNameBn,
        dailyTarget: m.dailyTarget,
        totalDeposit: fin?.totalDeposited || 0,
        activeLoan: fin?.activeLoanBalance || 0,
        netSavings: fin?.netSavingsBalance || 0,
        currentDues: fin?.currentDues || 0,
        yearlyTarget: fin?.yearlyTarget || (m.dailyTarget * 365),
        remainingYearly: fin?.remainingYearlyTarget || 0
      };
    });
  }, [members, getMemberFinancials]);

  // Formula bar summary calculation
  const totalDailyCollected = useMemo(() => {
    return dailySheetData.reduce((sum, r) => sum + r.collected, 0);
  }, [dailySheetData]);

  const totalDailyTarget = useMemo(() => {
    return dailySheetData.reduce((sum, r) => sum + r.target, 0);
  }, [dailySheetData]);

  // Test connection handler
  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestResult(null);
    setActionFeedback(null);
    try {
      const res = await testGoogleScriptConnection(urlInput);
      setTestResult({
        success: res.success,
        message: res.message,
        spreadsheetName: res.data?.spreadsheetName,
        scriptVersion: res.data?.scriptVersion,
        supportsDailySheet: Boolean(res.data?.supportsDailySheet),
        supportsMonthlyDashboard: Boolean(res.data?.supportsMonthlyDashboard),
        supportsYearMonthSelector: Boolean(res.data?.supportsYearMonthSelector),
        supportsSafeDashboardV2: Boolean(res.data?.supportsSafeDashboardV2),
        supportsMonthTabRead: Boolean(res.data?.supportsMonthTabRead),
        supportsTwoWayAutoSync: Boolean(res.data?.supportsTwoWayAutoSync)
      });
      if (res.success) {
        setGoogleScriptUrl(urlInput);
      }
    } finally {
      setIsTesting(false);
    }
  };

  // Save URL handler
  const handleSaveUrl = () => {
    setGoogleScriptUrl(urlInput);
    setActionFeedback({
      type: 'success',
      message: 'গুগল স্ক্রিপ্ট Web App URL সফলভাবে সেভ করা হয়েছে (সব ডিভাইসে স্বয়ংক্রিয়ভাবে সিঙ্ক হবে)!'
    });
    setTimeout(() => setActionFeedback(null), 3500);
  };

  // Push Daily Sheet only (for selectedDate)
  const handlePushDailySheet = async () => {
    if (!googleScriptUrl) {
      setActionFeedback({
        type: 'error',
        message: 'আগে "Apps Script সেটআপ ও সিঙ্ক" ট্যাবে আপনার গুগল শিটের Web App URL টি সেভ করুন!'
      });
      return;
    }
    const res = await syncDailySheetToGoogleSheet(selectedDate);
    setActionFeedback({
      type: res.success ? 'success' : 'error',
      message: res.message
    });
    setTimeout(() => setActionFeedback(null), 5000);
  };

  // Push to Google Sheet
  const handlePushAll = async () => {
    if (!googleScriptUrl) {
      setActionFeedback({
        type: 'error',
        message: 'আগে আপনার গুগল স্ক্রিপ্ট Web App URL টি সেভ ও কানেক্ট করুন!'
      });
      return;
    }
    const res = await syncToGoogleSheet();
    setActionFeedback({
      type: res.success ? 'success' : 'error',
      message: res.message
    });
    setTimeout(() => setActionFeedback(null), 4000);
  };

  // Fetch from Google Sheet
  const handleFetchAll = async () => {
    if (!googleScriptUrl) {
      setActionFeedback({
        type: 'error',
        message: 'আগে আপনার গুগল স্ক্রিপ্ট Web App URL টি সেভ ও কানেক্ট করুন!'
      });
      return;
    }
    const res = await fetchFromGoogleSheet();
    setActionFeedback({
      type: res.success ? 'success' : 'error',
      message: res.message
    });
    setTimeout(() => setActionFeedback(null), 4000);
  };

  // Download CSV formatted for Google Sheets with UTF-8 BOM
  const handleExportCSV = () => {
    let headers: string[] = [];
    let rows: (string | number)[][] = [];
    let fileName = `Shilok_Bazar_Somiti_${selectedDate}.csv`;

    if (activeSheetTab === 'daily') {
      headers = ['ক্রমিক', 'সদস্য কোড', 'নাম', 'দোকানের নাম', 'মোবাইল', 'দৈনিক টার্গেট (৳)', 'আদায়কৃত টাকা (৳)', 'বকেয়া টাকা (৳)', 'স্ট্যাটাস', 'কালেক্টর', 'সময়'];
      rows = dailySheetData.map(r => [
        r.sl,
        r.id,
        `"${r.name}"`,
        `"${r.shop}"`,
        r.phone,
        r.target,
        r.collected,
        r.due,
        r.status,
        `"${r.collector}"`,
        `"${r.timestamp}"`
      ]);
      fileName = `SBBS_Daily_Collection_${selectedDate}.csv`;
    } else if (activeSheetTab === 'master') {
      headers = ['ক্রমিক', 'সদস্য কোড', 'নাম', 'দোকানের নাম', 'দৈনিক টার্গেট (৳)', 'মোট জমা (৳)', 'গৃহীত ঋণ (৳)', 'নীট জমা (৳)', 'চলতি বকেয়া (৳)', 'বার্ষিক টার্গেট (৳)', 'অবশিষ্ট বার্ষিক জমা (৳)'];
      rows = masterSheetData.map(r => [
        r.sl,
        r.id,
        `"${r.name}"`,
        `"${r.shop}"`,
        r.dailyTarget,
        r.totalDeposit,
        r.activeLoan,
        r.netSavings,
        r.currentDues,
        r.yearlyTarget,
        r.remainingYearly
      ]);
      fileName = `SBBS_Master_Ledger_2027.csv`;
    } else if (activeSheetTab === 'loans') {
      headers = ['ঋণ আইডি', 'সদস্য কোড', 'নাম', 'অনুমোদনের তারিখ', 'ঋণের পরিমাণ (৳)', 'পরিশোধিত (৳)', 'অবশিষ্ট ঋণ (৳)', 'সুদের হার', 'অনুমোদনকারী', 'স্ট্যাটাস'];
      rows = loans.map(l => [
        l.id,
        l.memberId,
        `"${l.memberNameBn}"`,
        l.disbursedDate,
        l.loanAmount,
        l.repaidAmount,
        l.loanAmount - l.repaidAmount,
        '০% (সুদমুক্ত)',
        `"${l.approvedBy}"`,
        l.status === 'active' ? 'চলমান' : 'পরিশোধিত'
      ]);
      fileName = `SBBS_Zero_Interest_Loans_2027.csv`;
    }

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.setAttribute('download', fileName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCopyTable = () => {
    let text = '';
    if (activeSheetTab === 'daily') {
      text = dailySheetData.map(r => `${r.sl}\t${r.id}\t${r.name}\t${r.shop}\t${r.target}\t${r.collected}\t${r.due}\t${r.status}`).join('\n');
    } else {
      text = masterSheetData.map(r => `${r.sl}\t${r.id}\t${r.name}\t${r.shop}\t${r.dailyTarget}\t${r.totalDeposit}\t${r.activeLoan}\t${r.netSavings}\t${r.currentDues}`).join('\n');
    }
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyScriptCode = () => {
    navigator.clipboard.writeText(GOOGLE_APPS_SCRIPT_SOURCE);
    setCodeCopied(true);
    setTimeout(() => setCodeCopied(false), 2500);
  };

  const handleDownloadScriptFile = () => {
    const blob = new Blob([GOOGLE_APPS_SCRIPT_SOURCE], { type: 'text/javascript;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.setAttribute('download', 'Shilok_Bazar_Somiti_Code.gs');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-4">
      {/* GOOGLE SHEET STYLED TOP BAR */}
      <div className="bg-white rounded-2xl border border-slate-300 shadow-md overflow-hidden">
        {/* Top Green Brand Ribbon */}
        <div className="print:hidden bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 text-white px-4 py-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-emerald-900">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-emerald-600 rounded-xl shadow-xs">
              <FileSpreadsheet className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-black text-sm sm:text-base">
                  শিলক বাজার ব্যবসায়ী সমিতি-২০২৭ (গুগল শিট ও অ্যাপস স্ক্রিপ্ট ক্লাউড)
                </span>
                <span className={`px-2.5 py-0.5 text-[10px] rounded-full font-bold flex items-center gap-1 ${
                  syncStatus === 'connected'
                    ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                    : 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                }`}>
                  <span>{syncStatus === 'connected' ? 'গুগল শিট কানেক্টেড' : 'লোকাল মোড'}</span>
                </span>
              </div>
              <p className="text-[11px] text-emerald-200 mt-0.5">
                গুগল স্প্রেডশিট ও গুগল অ্যাপস স্ক্রিপ্ট (Google Apps Script) দিয়ে সম্পূর্ণ সিস্টেম লাইভ পরিচালনা করুন
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-center flex-wrap">
            <button
              onClick={() => setActiveSheetTab('gas')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition ${
                activeSheetTab === 'gas'
                  ? 'bg-amber-400 text-slate-950 shadow-md'
                  : 'bg-white/10 text-white hover:bg-white/20 border border-white/20'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>Apps Script সেটআপ ও সিঙ্ক</span>
            </button>

            <button
              onClick={() => setActiveSheetTab('monthly')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition ${
                activeSheetTab === 'monthly'
                  ? 'bg-amber-400 text-slate-950 shadow-md'
                  : 'bg-emerald-600/80 text-white hover:bg-emerald-500 border border-emerald-400/40'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>📅 মাসিক শিট (১–৩১ ও ২০২৬/২০২৭)</span>
            </button>

            {activeSheetTab === 'daily' && (
              <button
                onClick={handlePushDailySheet}
                disabled={isSyncing}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black rounded-lg flex items-center gap-1.5 shadow-md transition active:scale-95 border border-emerald-400/50 disabled:opacity-60"
                title="নির্বাচিত তারিখের দৈনিক কালেকশন শিট গুগল শিটে পাঠান"
              >
                <UploadCloud className="w-3.5 h-3.5 text-amber-300" />
                <span>{isSyncing ? 'পাঠানো হচ্ছে...' : 'গুগল শিটে ডেইলি শিট পাঠান'}</span>
              </button>
            )}

            {activeSheetTab !== 'monthly' && (
              <>
                <button
                  onClick={handleCopyTable}
                  className="px-3 py-1.5 bg-emerald-800 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 transition active:scale-95 border border-emerald-700"
                  title="গুগল শিটে পেস্ট করার জন্য কপি করুন"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-amber-300" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'কপি হয়েছে!' : 'ডাটা কপি'}</span>
                </button>

                <button
                  onClick={handleExportCSV}
                  className="px-3.5 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black rounded-lg flex items-center gap-1.5 shadow-md transition active:scale-95"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV ডাউনলোড</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* FEEDBACK ALERT MESSAGE */}
        {actionFeedback && (
          <div className={`p-3 text-xs font-bold border-b flex items-center justify-between ${
            actionFeedback.type === 'success' 
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200' 
              : 'bg-rose-50 text-rose-900 border-rose-200'
          }`}>
            <div className="flex items-center gap-2">
              {actionFeedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-rose-600" />}
              <span>{actionFeedback.message}</span>
            </div>
            <button onClick={() => setActionFeedback(null)} className="text-slate-400 hover:text-slate-600">✕</button>
          </div>
        )}

        {/* TAB 1: GOOGLE APPS SCRIPT WEB APP INTEGRATION & LIVE SYNC */}
        {activeSheetTab === 'gas' && (
          <div className="p-5 sm:p-6 space-y-6 bg-slate-50">
            {/* Top Connectivity Card */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="font-black text-base text-slate-900 flex items-center gap-2">
                    <Globe className="w-5 h-5 text-emerald-700" />
                    গুগল অ্যাপস স্ক্রিপ্ট (Google Apps Script Web App) সংযোগ
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    আপনার গুগল শিট হতে ডিপ্লয়কৃত Web App URL টি এখানে যুক্ত করলেই রিয়েল-টাইম দুইমুখী ডাটা সিঙ্ক চালু হবে।
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  {lastSyncTime && (
                    <span className="text-[11px] text-slate-500 font-semibold">
                      সর্বশেষ সিঙ্ক: <strong className="text-slate-800">{lastSyncTime}</strong>
                    </span>
                  )}
                  <a
                    href="https://sheets.new"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 rounded-lg text-xs font-bold flex items-center gap-1.5 transition"
                  >
                    <span>নতুন গুগল শিট খুলুন</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              {/* URL Input Form */}
              <div className="space-y-2">
                <label className="block text-xs font-extrabold text-slate-700">
                  🌐 গুগল অ্যাপস স্ক্রিপ্ট Web App URL:
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <Link2 className="w-4 h-4" />
                    </div>
                    <input
                      type="url"
                      placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs sm:text-sm font-mono font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleTestConnection}
                      disabled={isTesting || !urlInput.trim()}
                      className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 disabled:opacity-50 active:scale-95"
                    >
                      {isTesting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Radio className="w-3.5 h-3.5 text-emerald-400" />}
                      <span>{isTesting ? 'পরীক্ষা চলছে...' : 'কানেকশন টেস্ট'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSaveUrl}
                      disabled={!urlInput.trim()}
                      className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition disabled:opacity-50 shadow-sm active:scale-95"
                    >
                      সেভ করুন
                    </button>
                  </div>
                </div>
              </div>

              {/* Test Result Feedback */}
              {testResult && (
                <div className="space-y-2">
                  <div className={`p-3.5 rounded-xl text-xs font-bold flex items-start gap-2.5 ${
                    testResult.success
                      ? 'bg-emerald-50 border border-emerald-200 text-emerald-950'
                      : 'bg-rose-50 border border-rose-200 text-rose-950'
                  }`}>
                    {testResult.success ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 flex-shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-rose-600 mt-0.5 flex-shrink-0" />
                    )}
                    <div>
                      <span className="block font-black">{testResult.message}</span>
                      {testResult.spreadsheetName && (
                        <span className="text-[11px] text-emerald-700 mt-0.5 block">
                          গুগল স্প্রেডশিট নাম: <strong>{testResult.spreadsheetName}</strong>
                        </span>
                      )}
                    </div>
                  </div>

                  {testResult.success && (!testResult.supportsDailySheet || !testResult.supportsMonthlyDashboard || !testResult.supportsYearMonthSelector || !testResult.supportsSafeDashboardV2 || !testResult.supportsMonthTabRead || !testResult.supportsTwoWayAutoSync) && (
                    <div className="p-3.5 rounded-xl text-xs bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 flex-shrink-0" />
                      <div className="space-y-1">
                        <span className="font-black block">
                          ⚠️ আপনার গুগল শিটে পুরনো Apps Script কোড ({testResult.scriptVersion || 'পুরনো ভার্সন'}) চলছে — গুগল শিটের মাসিক (January–December) ও দৈনিক ট্যাবের ডাটা অটোমেটিক অ্যাপে আনতে কোড আপডেট করুন:
                        </span>
                        <span className="block text-[11px] text-amber-900">
                          নিচের <strong>Code.gs (v2027.7)</strong> কপি করে গুগল শিটের <strong>Extensions &gt; Apps Script</strong> এ পেস্ট করুন, Save দিয়ে <strong>Deploy &gt; Manage deployments &gt; Edit (পেন্সিল) &gt; Version: New version &gt; Deploy</strong> করুন (Web App URL একই থাকবে)। এরপর পেজ রিলোড করলেই শিট থেকে ডাটা অটোমেটিক অ্যাপে চলে আসবে।
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Push & Pull Actions Bar */}
              <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800">
                    <input
                      type="checkbox"
                      checked={isAutoSyncEnabled}
                      onChange={(e) => setIsAutoSyncEnabled(e.target.checked)}
                      className="w-4 h-4 text-emerald-600 rounded focus:ring-emerald-500"
                    />
                    <span>অটো-সিঙ্ক (Auto Sync) চালু রাখুন</span>
                  </label>
                  <span className="text-[11px] text-slate-500 hidden md:inline">
                    (অ্যাপ ও গুগল শিটের ডাটা স্বয়ংক্রিয়ভাবে দুই-দিকেই আপডেট হবে)
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Push to Sheet */}
                  <button
                    onClick={handlePushAll}
                    disabled={isSyncing}
                    className="flex-1 sm:flex-initial px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs transition active:scale-95 disabled:opacity-60"
                    title="বর্তমান সকল ডাটা, দৈনিক শিট ও মাসিক ১-৩১ শিট গুগল শিটে পাঠান"
                  >
                    <UploadCloud className="w-3.5 h-3.5" />
                    <span>{isSyncing ? 'সিঙ্ক হচ্ছে...' : 'সম্পূর্ণ ডাটা পুশ করুন'}</span>
                  </button>

                  {/* Push Daily Sheet Only */}
                  <button
                    onClick={handlePushDailySheet}
                    disabled={isSyncing}
                    className="flex-1 sm:flex-initial px-3.5 py-1.5 bg-sky-700 hover:bg-sky-800 text-white rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs transition active:scale-95 disabled:opacity-60"
                    title="নির্বাচিত তারিখের পরিপাটি দৈনিক কালেকশন শিট (দৈনিক_কালেকশন_শিট) গুগল শিটে পাঠান"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>দৈনিক শিট সিঙ্ক</span>
                  </button>

                  {/* Push Monthly Matrix Backup (All 12 months + Interactive Dashboard) */}
                  <button
                    onClick={async () => {
                      if (!googleScriptUrl) {
                        setActionFeedback({
                          type: 'error',
                          message: 'আগে আপনার গুগল স্ক্রিপ্ট Web App URL টি সেভ ও কানেক্ট করুন!'
                        });
                        return;
                      }
                      const res = await syncMonthlyMatricesToGoogleSheet(undefined, undefined, undefined, true);
                      setActionFeedback({
                        type: res.success ? 'success' : 'error',
                        message: res.message
                      });
                      setTimeout(() => setActionFeedback(null), 5000);
                    }}
                    disabled={isSyncing}
                    className="flex-1 sm:flex-initial px-3.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 shadow-xs transition active:scale-95 disabled:opacity-60"
                    title="সকল ১২ মাসের (January–December) ১–৩১ শিট ও মাস সিলেক্ট করার ইন্টারেক্টিভ 'মাসিক_ড্যাশবোর্ড' গুগল শিটে পাঠান"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>১২ মাস ও ড্যাশবোর্ড সিঙ্ক</span>
                  </button>

                  {/* Pull from Sheet */}
                  <button
                    onClick={handleFetchAll}
                    disabled={isSyncing}
                    className="flex-1 sm:flex-initial px-3.5 py-1.5 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs transition active:scale-95 disabled:opacity-60"
                    title="গুগল শিট থেকে সর্বশেষ ডাটা ডাউনলোড করুন"
                  >
                    <DownloadCloud className="w-3.5 h-3.5" />
                    <span>শিট হতে ডাটা আনুন</span>
                  </button>
                </div>
              </div>
            </div>

            {/* STEP BY STEP GUIDE IN BENGALI */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 bg-amber-100 rounded-lg text-amber-800">
                    <HelpCircle className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-extrabold text-sm text-slate-900">
                      গুগল শিট ও গুগল স্ক্রিপ্ট ওয়েবঅ্যাপ চালু করার সহজ নিয়ম (৬টি ধাপ)
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      সম্পূর্ণ ফ্রি ও কোনো কোডিং জ্ঞান ছাড়া মাত্র ২ মিনিটে সেটআপ সম্পন্ন করুন:
                    </p>
                  </div>
                </div>

                <a
                  href="https://sheets.new"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-bold text-emerald-700 hover:underline flex items-center gap-1"
                >
                  <span>sheets.new খুলুন</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                {/* Step 1 */}
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-emerald-700 text-white font-bold flex items-center justify-center text-[11px]">১</span>
                    <span className="font-extrabold text-slate-900">নতুন গুগল শিট তৈরি</span>
                  </div>
                  <p className="text-slate-600 text-[11px]">
                    গুগল ড্রাইভে গিয়ে একটি নতুন স্প্রেডশিট খুলুন এবং ফাইলের নাম দিন <strong className="text-slate-800">"শিলক বাজার ব্যবসায়ী সমিতি-২০২৭"</strong>।
                  </p>
                </div>

                {/* Step 2 */}
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-emerald-700 text-white font-bold flex items-center justify-center text-[11px]">২</span>
                    <span className="font-extrabold text-slate-900">Apps Script মেন্যু ওপেন</span>
                  </div>
                  <p className="text-slate-600 text-[11px]">
                    শিটের উপরের মেন্যু থেকে <strong className="text-slate-800">Extensions (এক্সটেনশন) &gt; Apps Script (অ্যাপস স্ক্রিপ্ট)</strong> এ ক্লিক করুন।
                  </p>
                </div>

                {/* Step 3 */}
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-emerald-700 text-white font-bold flex items-center justify-center text-[11px]">৩</span>
                    <span className="font-extrabold text-slate-900">Code.gs কোড পেস্ট</span>
                  </div>
                  <p className="text-slate-600 text-[11px]">
                    নিচে দেওয়া সম্পূর্ণ কোডটি কপি করে <strong className="text-slate-800">Code.gs</strong> ফাইলে পেস্ট করুন এবং উপরের Save আইকনে চাপ দিন।
                  </p>
                </div>

                {/* Step 4 */}
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-emerald-700 text-white font-bold flex items-center justify-center text-[11px]">৪</span>
                    <span className="font-extrabold text-slate-900">Deploy &gt; New deployment</span>
                  </div>
                  <p className="text-slate-600 text-[11px]">
                    উপরে ডানদিকের নীল <strong className="text-slate-800">Deploy</strong> বাটন থেকে <strong className="text-slate-800">New deployment</strong> নির্বাচন করুন।
                  </p>
                </div>

                {/* Step 5 */}
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-emerald-700 text-white font-bold flex items-center justify-center text-[11px]">৫</span>
                    <span className="font-extrabold text-slate-900">Web app নির্বাচন ও পারমিশন</span>
                  </div>
                  <p className="text-slate-600 text-[11px]">
                    গিয়ার আইকনে চাপ দিয়ে <strong className="text-slate-800">Web app</strong> সিলেক্ট করুন। <br />
                    Execute as: <strong className="text-emerald-800">Me</strong> এবং Who has access: <strong className="text-rose-700 font-bold">Anyone (যে কেউ)</strong> দিন।
                  </p>
                </div>

                {/* Step 6 */}
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-emerald-700 text-white font-bold flex items-center justify-center text-[11px]">৬</span>
                    <span className="font-extrabold text-slate-900">URL কপি ও কানেক্ট</span>
                  </div>
                  <p className="text-slate-600 text-[11px]">
                    প্রাপ্ত <strong className="text-slate-800">Web app URL</strong> কপি করে উপরের বক্সে পেস্ট করে "কানেকশন টেস্ট" করুন। কাজ শেষ!
                  </p>
                </div>
              </div>
            </div>

            {/* FULL APPS SCRIPT CODE VIEWER */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="bg-slate-900 text-white p-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Code2 className="w-4 h-4 text-emerald-400" />
                  <span className="font-mono text-xs font-bold text-slate-200">Code.gs (রেডি গুগল অ্যাপস স্ক্রিপ্ট সোর্স কোড)</span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={handleDownloadScriptFile}
                    className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg text-xs font-semibold flex items-center gap-1 transition"
                  >
                    <Download className="w-3 h-3" />
                    <span>ফাইল ডাউনলোড (.gs)</span>
                  </button>

                  <button
                    onClick={handleCopyScriptCode}
                    className="px-3.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm transition active:scale-95"
                  >
                    {codeCopied ? <Check className="w-3.5 h-3.5 text-amber-300" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{codeCopied ? 'কোড কপি হয়েছে!' : 'সম্পূর্ণ কোড কপি করুন'}</span>
                  </button>
                </div>
              </div>

              <div className="relative">
                <pre className="p-4 bg-slate-950 text-emerald-300 font-mono text-[11px] leading-relaxed max-h-96 overflow-y-auto selection:bg-emerald-700 selection:text-white">
                  <code>{GOOGLE_APPS_SCRIPT_SOURCE}</code>
                </pre>
              </div>

              <div className="p-3 bg-slate-100 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600">
                <span>
                  * এই স্ক্রিপ্টে <strong>মাসিক_ড্যাশবোর্ড</strong> (প্রথমে <strong>সাল</strong> এবং পরে <strong>মাস</strong> সিলেক্ট করলেই ওই মাসের সম্পূর্ণ ১–৩১ শিট, প্রতিদিনের মোট আদায় ও বকেয়া তারিখ প্রদর্শিত হয়), <strong>January–December</strong> (সকল ১২ মাসের শিট, টাকা না দিলে খালি ঘরে হলুদ রং), <strong>দৈনিক_কালেকশন_শিট</strong>, <strong>দৈনিক_আদায়</strong>, <strong>সদস্য_তালিকা</strong> ও <strong>সুদমুক্ত_ঋণ</strong> স্বয়ংক্রিয়ভাবে তৈরি ও আপডেট হয়।
                </span>
                <button
                  onClick={handleCopyScriptCode}
                  className="font-bold text-emerald-800 hover:underline flex items-center gap-1 flex-shrink-0"
                >
                  <Copy className="w-3 h-3" />
                  <span>কপি করুন</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: MONTHLY 1-31 SHEET MATRIX (EXACT GOOGLE SHEET FORMAT + JAN-NOV DUES) */}
        {activeSheetTab === 'monthly' && <MonthlyMatrixSheet />}

        {/* Formula Bar & Date Filter (Visible on daily/master/loans table views) */}
        {activeSheetTab !== 'gas' && activeSheetTab !== 'monthly' && (
          <div className="bg-slate-100 px-4 py-2 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 flex-1">
              <span className="font-mono font-black text-slate-500 bg-white px-2 py-1 rounded border border-slate-300">
                fx
              </span>
              <div className="bg-white border border-slate-300 px-3 py-1 rounded-md font-mono text-slate-700 flex-1 truncate font-semibold">
                {activeSheetTab === 'daily' && `=SUM(E2:E${dailySheetData.length + 1}) → মোট আদায়: ৳${totalDailyCollected.toLocaleString('bn-BD')} (টার্গেট: ৳${totalDailyTarget.toLocaleString('bn-BD')})`}
                {activeSheetTab === 'master' && `=SUM(F2:F${masterSheetData.length + 1}) → সর্বমোট জমা তহবিল`}
                {activeSheetTab === 'loans' && `=COUNTIF(H2:H${loans.length + 1}, "চলমান") → সক্রিয় ০% ঋণ তালিকা`}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {activeSheetTab === 'daily' && (
                <>
                  <div className="flex items-center gap-1.5 bg-white border border-slate-300 px-2 py-1 rounded-md">
                    <Calendar className="w-3.5 h-3.5 text-emerald-700" />
                    <span className="font-bold text-slate-600">শিটের তারিখ:</span>
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      className="font-bold text-slate-900 focus:outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handlePushDailySheet}
                    disabled={isSyncing}
                    className="px-3 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded-md text-xs font-extrabold flex items-center gap-1.5 shadow-2xs transition active:scale-95 disabled:opacity-60"
                    title="এই তারিখের দৈনিক শিট সরাসরি আপনার লিংক করা গুগল শিটের 'দৈনিক_কালেকশন_শিট' ট্যাবে পাঠান"
                  >
                    <UploadCloud className="w-3.5 h-3.5 text-amber-300" />
                    <span>{isSyncing ? 'সিঙ্ক হচ্ছে...' : 'গুগল শিটে পাঠান'}</span>
                  </button>
                </>
              )}

              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="শিটে খুঁজুন..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-7 pr-2 py-1 bg-white border border-slate-300 rounded-md text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-600"
                />
              </div>
            </div>
          </div>
        )}

        {/* SHEET GRID TABLES */}
        {activeSheetTab !== 'gas' && activeSheetTab !== 'monthly' && (
          <div className="overflow-x-auto max-h-[600px] border-b border-slate-200 font-sans">
            {activeSheetTab === 'daily' && (
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 z-10 bg-emerald-100 text-emerald-950 font-black border-b border-emerald-300 shadow-2xs">
                  <tr>
                    <th className="p-2 border-r border-emerald-200 text-center w-12 bg-emerald-200/60">#</th>
                    <th className="p-2 border-r border-emerald-200">কোড</th>
                    <th className="p-2 border-r border-emerald-200">সদস্যের নাম (বাংলায়)</th>
                    <th className="p-2 border-r border-emerald-200">প্রতিষ্ঠানের নাম</th>
                    <th className="p-2 border-r border-emerald-200 text-right">দৈনিক টার্গেট</th>
                    <th className="p-2 border-r border-emerald-200 text-right bg-emerald-200/80">আদায়কৃত টাকা</th>
                    <th className="p-2 border-r border-emerald-200 text-right">বকেয়া</th>
                    <th className="p-2 border-r border-emerald-200 text-center">স্ট্যাটাস</th>
                    <th className="p-2 border-r border-emerald-200">কালেকশন ম্যান</th>
                    <th className="p-2">এন্ট্রি টাইমস্ট্যাম্প</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-medium">
                  {dailySheetData
                    .filter(r => !searchTerm || r.name.includes(searchTerm) || r.shop.includes(searchTerm) || r.id.includes(searchTerm))
                    .map((row, idx) => (
                      <tr key={row.id} className={idx % 2 === 0 ? 'bg-white hover:bg-slate-50' : 'bg-slate-50/70 hover:bg-slate-100'}>
                        <td className="p-2 text-center border-r border-slate-200 text-slate-400 font-mono bg-slate-100/50">{row.sl}</td>
                        <td className="p-2 font-mono font-bold text-slate-700 border-r border-slate-200">{row.id}</td>
                        <td className="p-2 font-bold text-slate-900 border-r border-slate-200">{row.name}</td>
                        <td className="p-2 text-slate-600 border-r border-slate-200">{row.shop}</td>
                        <td className="p-2 text-right font-mono text-slate-500 border-r border-slate-200">৳{row.target}</td>
                        <td className="p-2 text-right font-mono font-black text-emerald-800 bg-emerald-50/40 border-r border-slate-200">৳{row.collected}</td>
                        <td className={`p-2 text-right font-mono font-bold border-r border-slate-200 ${row.due > 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                          ৳{row.due}
                        </td>
                        <td className="p-2 text-center border-r border-slate-200">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            row.status === 'পরিশোধিত' ? 'bg-emerald-100 text-emerald-800' : row.status === 'আংশিক' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'
                          }`}>
                            {row.status}
                          </span>
                        </td>
                        <td className="p-2 text-slate-600 border-r border-slate-200">{row.collector}</td>
                        <td className="p-2 font-mono text-slate-400 text-[11px]">{row.timestamp}</td>
                      </tr>
                    ))}
                </tbody>
                <tfoot className="sticky bottom-0 bg-slate-900 text-white font-black text-xs">
                  <tr>
                    <td colSpan={4} className="p-2.5 text-right uppercase tracking-wider text-amber-300">মোট হিসাব (TOTAL):</td>
                    <td className="p-2.5 text-right font-mono text-amber-300">৳{totalDailyTarget.toLocaleString('bn-BD')}</td>
                    <td className="p-2.5 text-right font-mono text-emerald-400 text-sm">৳{totalDailyCollected.toLocaleString('bn-BD')}</td>
                    <td className="p-2.5 text-right font-mono text-rose-400">৳{(totalDailyTarget - totalDailyCollected).toLocaleString('bn-BD')}</td>
                    <td colSpan={3} className="p-2.5 text-slate-400 text-[11px]">স্বয়ংক্রিয় গুগল শিট ফর্মুলা হিসাব</td>
                  </tr>
                </tfoot>
              </table>
            )}

            {activeSheetTab === 'master' && (
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 z-10 bg-teal-100 text-teal-950 font-black border-b border-teal-300">
                  <tr>
                    <th className="p-2 border-r border-teal-200 text-center w-12 bg-teal-200/60">#</th>
                    <th className="p-2 border-r border-teal-200">কোড</th>
                    <th className="p-2 border-r border-teal-200">সদস্যের নাম</th>
                    <th className="p-2 border-r border-teal-200">প্রতিষ্ঠানের নাম</th>
                    <th className="p-2 border-r border-teal-200 text-right">দৈনিক টার্গেট</th>
                    <th className="p-2 border-r border-teal-200 text-right bg-emerald-100 text-emerald-950">মোট জমা তহবিল</th>
                    <th className="p-2 border-r border-teal-200 text-right text-rose-900 bg-rose-100">বকেয়া ঋণ</th>
                    <th className="p-2 border-r border-teal-200 text-right text-teal-950 font-black bg-teal-200/80">নীট সঞ্চয় ব্যালেন্স</th>
                    <th className="p-2 border-r border-teal-200 text-right">চলতি বকেয়া</th>
                    <th className="p-2 border-r border-teal-200 text-right">বার্ষিক টার্গেট (৩৬৫ দিন)</th>
                    <th className="p-2 text-right">অবশিষ্ট লক্ষ্যমাত্রা</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-medium">
                  {masterSheetData
                    .filter(r => !searchTerm || r.name.includes(searchTerm) || r.shop.includes(searchTerm))
                    .map((row, idx) => (
                      <tr key={row.id} className={idx % 2 === 0 ? 'bg-white hover:bg-slate-50' : 'bg-slate-50/70 hover:bg-slate-100'}>
                        <td className="p-2 text-center border-r border-slate-200 text-slate-400 font-mono bg-slate-100/50">{row.sl}</td>
                        <td className="p-2 font-mono font-bold text-slate-700 border-r border-slate-200">{row.id}</td>
                        <td className="p-2 font-bold text-slate-900 border-r border-slate-200">{row.name}</td>
                        <td className="p-2 text-slate-600 border-r border-slate-200">{row.shop}</td>
                        <td className="p-2 text-right font-mono text-slate-500 border-r border-slate-200">৳{row.dailyTarget}</td>
                        <td className="p-2 text-right font-mono font-black text-emerald-800 bg-emerald-50/40 border-r border-slate-200">৳{row.totalDeposit.toLocaleString('bn-BD')}</td>
                        <td className="p-2 text-right font-mono font-bold text-rose-700 bg-rose-50/40 border-r border-slate-200">৳{row.activeLoan.toLocaleString('bn-BD')}</td>
                        <td className="p-2 text-right font-mono font-black text-teal-900 bg-teal-50/60 border-r border-slate-200">৳{row.netSavings.toLocaleString('bn-BD')}</td>
                        <td className="p-2 text-right font-mono font-bold text-amber-700 border-r border-slate-200">৳{row.currentDues.toLocaleString('bn-BD')}</td>
                        <td className="p-2 text-right font-mono text-slate-500 border-r border-slate-200">৳{row.yearlyTarget.toLocaleString('bn-BD')}</td>
                        <td className="p-2 text-right font-mono font-bold text-slate-700">৳{row.remainingYearly.toLocaleString('bn-BD')}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}

            {activeSheetTab === 'loans' && (
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 z-10 bg-rose-100 text-rose-950 font-black border-b border-rose-300">
                  <tr>
                    <th className="p-2 border-r border-rose-200">ঋণ আইডি</th>
                    <th className="p-2 border-r border-rose-200">সদস্য কোড</th>
                    <th className="p-2 border-r border-rose-200">সদস্যের নাম</th>
                    <th className="p-2 border-r border-rose-200">অনুমোদনের তারিখ</th>
                    <th className="p-2 border-r border-rose-200 text-right">ঋণের পরিমাণ (০% সুদে)</th>
                    <th className="p-2 border-r border-rose-200 text-right">পরিশোধিত টাকা</th>
                    <th className="p-2 border-r border-rose-200 text-right bg-rose-200/80">অবশিষ্ট বকেয়া</th>
                    <th className="p-2 border-r border-rose-200">সুদের হার</th>
                    <th className="p-2">অনুমোদনকারী</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rose-100 font-medium">
                  {loans.map((l) => (
                    <tr key={l.id} className="hover:bg-rose-50/50">
                      <td className="p-2 font-mono font-bold text-rose-900 border-r border-rose-100">{l.id}</td>
                      <td className="p-2 font-mono text-slate-600 border-r border-rose-100">{l.memberId}</td>
                      <td className="p-2 font-bold text-slate-900 border-r border-rose-100">{l.memberNameBn}</td>
                      <td className="p-2 text-slate-600 border-r border-rose-100">{l.disbursedDate}</td>
                      <td className="p-2 text-right font-mono font-bold border-r border-rose-100">৳{l.loanAmount.toLocaleString('bn-BD')}</td>
                      <td className="p-2 text-right font-mono font-bold text-emerald-700 border-r border-rose-100">৳{l.repaidAmount.toLocaleString('bn-BD')}</td>
                      <td className="p-2 text-right font-mono font-black text-rose-800 bg-rose-50 border-r border-rose-100">
                        ৳{(l.loanAmount - l.repaidAmount).toLocaleString('bn-BD')}
                      </td>
                      <td className="p-2 font-bold text-emerald-800 border-r border-rose-100">০% (সুদমুক্ত)</td>
                      <td className="p-2 text-slate-600">{l.approvedBy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* BOTTOM SHEET TABS LIKE GOOGLE SHEETS */}
        <div className="print:hidden bg-slate-200 px-2 py-1.5 flex items-center gap-1 border-t border-slate-300 overflow-x-auto">
          <button
            onClick={() => setActiveSheetTab('gas')}
            className={`px-4 py-1.5 rounded-t-lg text-xs font-bold transition flex items-center gap-1.5 ${
              activeSheetTab === 'gas'
                ? 'bg-white text-slate-950 shadow-xs border-t-2 border-amber-500 font-black'
                : 'text-slate-700 hover:bg-slate-300'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>⚡ Apps Script ওয়েবঅ্যাপ সংযোগ</span>
          </button>
          <button
            onClick={() => setActiveSheetTab('monthly')}
            className={`px-4 py-1.5 rounded-t-lg text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap ${
              activeSheetTab === 'monthly'
                ? 'bg-white text-emerald-950 shadow-xs border-t-2 border-yellow-500 font-black'
                : 'text-slate-700 hover:bg-slate-300'
            }`}
          >
            <span>📅 মাসিক শিট (১–৩১ তারিখ)</span>
          </button>
          <button
            onClick={() => setActiveSheetTab('daily')}
            className={`px-4 py-1.5 rounded-t-lg text-xs font-bold transition flex items-center gap-1.5 ${
              activeSheetTab === 'daily'
                ? 'bg-white text-emerald-950 shadow-xs border-t-2 border-emerald-600'
                : 'text-slate-700 hover:bg-slate-300'
            }`}
          >
            <span>📊 দৈনিক কালেকশন শিট</span>
          </button>
          <button
            onClick={() => setActiveSheetTab('master')}
            className={`px-4 py-1.5 rounded-t-lg text-xs font-bold transition flex items-center gap-1.5 ${
              activeSheetTab === 'master'
                ? 'bg-white text-teal-950 shadow-xs border-t-2 border-teal-600'
                : 'text-slate-700 hover:bg-slate-300'
            }`}
          >
            <span>👥 সদস্য মাস্টার লেজার (সকল হিসাব)</span>
          </button>
          <button
            onClick={() => setActiveSheetTab('loans')}
            className={`px-4 py-1.5 rounded-t-lg text-xs font-bold transition flex items-center gap-1.5 ${
              activeSheetTab === 'loans'
                ? 'bg-white text-rose-950 shadow-xs border-t-2 border-rose-600'
                : 'text-slate-700 hover:bg-slate-300'
            }`}
          >
            <span>💰 ০% ঋণ রেজিস্টার</span>
          </button>
        </div>
      </div>
    </div>
  );
};
