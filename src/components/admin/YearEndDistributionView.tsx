import React, { useState, useMemo, useEffect } from 'react';
import { useSomiti } from '../../context/SomitiContext';
import { toBanglaDigits, formatBanglaDateWithDay, formatLocalDateISO, addDaysISO } from '../../utils/dateUtils';
import {
  Printer,
  RotateCcw,
  AlertTriangle,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  ShieldAlert,
  CalendarCheck,
  Search,
  Scissors,
  Ticket,
  ClipboardList
} from 'lucide-react';

type TokensPerPageOption = 7 | 8 | 10;

function chunkArray<T>(items: T[], size: number): T[][] {
  if (size <= 0) return [items];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export const YearEndDistributionView: React.FC = () => {
  const {
    members,
    collections,
    loans,
    offDays,
    exportBackupFile,
    runningYear,
    selectedYear: contextYear,
    availableYears,
    isViewingArchive,
    switchYear,
    resetFinancialDataForNewYear
  } = useSomiti();

  const [filterScope, setFilterScope] = useState<'ALL' | string>(contextYear || runningYear);
  const [viewMode, setViewMode] = useState<'register' | 'tokens'>('register');
  const [tokensPerPage, setTokensPerPage] = useState<TokensPerPageOption>(8);
  const [tokenFilterMode, setTokenFilterMode] = useState<'all' | 'activeOnly'>('all');
  const [summaryCutoffMode, setSummaryCutoffMode] = useState<'till_today' | 'dec_31'>('till_today');

  const [searchTerm, setSearchTerm] = useState<string>('');
  const [showResetModal, setShowResetModal] = useState<boolean>(false);
  const [archiveYearInput, setArchiveYearInput] = useState<string>(runningYear);
  const [nextYearInput, setNextYearInput] = useState<string>(() => {
    const n = parseInt(runningYear, 10);
    return isNaN(n) ? String(new Date().getFullYear() + 1) : String(n + 1);
  });
  const [confirmText, setConfirmText] = useState<string>('');
  const [carryOverMembers, setCarryOverMembers] = useState<boolean>(false);
  const [isResetting, setIsResetting] = useState<boolean>(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  useEffect(() => {
    if (contextYear) {
      setFilterScope(contextYear);
    }
  }, [contextYear]);

  const selectedYear = filterScope;
  const todayISO = formatLocalDateISO(new Date());
  const isCurrentYearBeforeEnd =
    selectedYear === runningYear &&
    todayISO.startsWith(`${selectedYear}-`) &&
    todayISO < `${selectedYear}-12-31`;

  const effectiveCutoffDate =
    selectedYear === 'ALL'
      ? '9999-12-31'
      : isCurrentYearBeforeEnd && summaryCutoffMode === 'till_today'
      ? todayISO
      : `${selectedYear}-12-31`;

  // Compute Jan-Dec (or up to cutoffDate) summary per member: Total Joma, Loan, Bokeya, Net Payable
  const memberDistributionRows = useMemo(() => {
    const startDate = selectedYear === 'ALL' ? '0000-01-01' : `${selectedYear}-01-01`;
    const cutoffDate = effectiveCutoffDate;

    const validGlobalDates = collections
      .map((c) => c.date)
      .filter((d) => d && d >= startDate && d <= cutoffDate)
      .sort();
    const earliestGlobalDate = validGlobalDates.length > 0 ? validGlobalDates[0] : null;

    return members.map((member) => {
      const mCols = collections.filter(
        (c) => c.memberId === member.id && c.date >= startDate && c.date <= cutoffDate
      );
      const totalDeposited = mCols.reduce((sum, c) => sum + c.collectedAmount, 0);
      const collectionDaysCount = new Set(mCols.filter((c) => c.collectedAmount > 0).map((c) => c.date)).size;

      const mLoans = loans.filter(
        (l) => l.memberId === member.id && (selectedYear === 'ALL' || l.disbursedDate <= cutoffDate)
      );
      const activeLoanBalance = mLoans.reduce(
        (sum, l) => sum + Math.max(0, l.loanAmount - l.repaidAmount),
        0
      );

      // Compute Bokeya (installment due) across active non-off-days in [cycleStartDate, cutoffDate]
      let cycleStartDate = cutoffDate;
      let hasCycle = false;
      if (earliestGlobalDate) {
        hasCycle = true;
        if (member.joinedDate && member.joinedDate <= cutoffDate && member.joinedDate > earliestGlobalDate) {
          cycleStartDate = member.joinedDate;
        } else {
          cycleStartDate = earliestGlobalDate;
        }
      } else if (mCols.length > 0) {
        hasCycle = true;
        cycleStartDate = mCols.map((c) => c.date).sort()[0];
      }

      let activeDays = 0;
      if (hasCycle && cycleStartDate <= cutoffDate && cutoffDate !== '9999-12-31') {
        let cursor = cycleStartDate;
        let guard = 0;
        while (cursor <= cutoffDate && guard < 370) {
          guard++;
          if (!offDays[cursor]) {
            activeDays++;
          }
          cursor = addDaysISO(cursor, 1);
        }
      }

      const expectedDeposit = member.dailyTarget * activeDays;
      const installmentDue = Math.max(0, expectedDeposit - totalDeposited);
      const surplusDeposit = Math.max(0, totalDeposited - expectedDeposit);

      const rawNet = totalDeposited - activeLoanBalance;
      const netPayable = Math.max(0, rawNet);
      const netLoanShortfall = rawNet < 0 ? Math.abs(rawNet) : 0;

      return {
        member,
        totalDeposited,
        collectionDaysCount,
        activeLoanBalance,
        installmentDue,
        surplusDeposit,
        netPayable,
        netLoanShortfall
      };
    });
  }, [members, collections, loans, offDays, selectedYear, effectiveCutoffDate]);

  const filteredRows = useMemo(() => {
    let base = memberDistributionRows;
    if (viewMode === 'tokens' && tokenFilterMode === 'activeOnly') {
      base = base.filter((r) => r.totalDeposited > 0 || r.activeLoanBalance > 0);
    }
    if (!searchTerm.trim()) return base;
    const term = searchTerm.toLowerCase();
    return base.filter(
      (r) =>
        r.member.nameBn.toLowerCase().includes(term) ||
        r.member.id.toLowerCase().includes(term) ||
        String(r.member.sl) === term ||
        r.member.shopNameBn.toLowerCase().includes(term)
    );
  }, [memberDistributionRows, searchTerm, viewMode, tokenFilterMode]);

  const tokenPages = useMemo(() => {
    return chunkArray(filteredRows, tokensPerPage);
  }, [filteredRows, tokensPerPage]);

  const totals = useMemo(() => {
    return memberDistributionRows.reduce(
      (acc, r) => ({
        deposited: acc.deposited + r.totalDeposited,
        due: acc.due + r.installmentDue,
        loan: acc.loan + r.activeLoanBalance,
        netPayable: acc.netPayable + r.netPayable
      }),
      { deposited: 0, due: 0, loan: 0, netPayable: 0 }
    );
  }, [memberDistributionRows]);

  const handlePrintSheet = () => {
    window.print();
  };

  const handleExportDistributionCsv = () => {
    const headers = [
      'ক্রমিক নং',
      'সদস্য আইডি',
      'সদস্যের নাম',
      'প্রতিষ্ঠান',
      'মোবাইল',
      'দৈনিক টার্গেট',
      'মোট জমা (টাকা)',
      'বকেয়া কিস্তি (টাকা)',
      'সমন্বয়যোগ্য ঋণ (টাকা)',
      'নীট প্রাপ্য টাকা',
      'প্রাপ্তি স্বীকার / স্বাক্ষর'
    ];
    const rows = memberDistributionRows.map((r) => [
      r.member.sl,
      `"${r.member.id}"`,
      `"${r.member.nameBn}"`,
      `"${r.member.shopNameBn}"`,
      `"${r.member.phone}"`,
      r.member.dailyTarget,
      r.totalDeposited,
      r.installmentDue,
      r.activeLoanBalance,
      r.netPayable,
      '""'
    ]);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SBBS_Jan_Dec_Distribution_${selectedYear}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const isConfirmValid =
    confirmText.trim().toUpperCase() === 'RESET' || confirmText.trim() === 'নতুন বছর';

  const handleNewYearReset = async () => {
    if (!isConfirmValid) return;
    setIsResetting(true);
    try {
      const closingYr = archiveYearInput.trim() || runningYear;
      const nextYr = nextYearInput.trim() || String((parseInt(closingYr, 10) || new Date().getFullYear()) + 1);
      await resetFinancialDataForNewYear(closingYr, nextYr, carryOverMembers);
      setShowResetModal(false);
      setConfirmText('');
      setResetMessage(
        `${toBanglaDigits(closingYr)} সালের সম্পূর্ণ হিসাব ও সদস্য তালিকা আর্কাইভে নিরাপদে সংরক্ষিত হয়েছে এবং ${toBanglaDigits(nextYr)} সম্পূর্ণ নতুন বছর হিসেবে ${carryOverMembers ? 'পুরোনো সদস্য তালিকাসহ ' : 'নতুনভাবে (০ সদস্য ও ৳০ ব্যালেন্স দিয়ে) '}শুরু হয়েছে! উপরের "সাল নির্বাচন" থেকে যেকোনো সময় ${toBanglaDigits(closingYr)} সালের হিসাব দেখা যাবে।`
      );
    } catch (err: any) {
      setResetMessage('রিসেট করতে সমস্যা হয়েছে: ' + (err?.message || 'অজানা ত্রুটি'));
    } finally {
      setIsResetting(false);
    }
  };

  const displayYearLabel =
    selectedYear === 'ALL'
      ? `${toBanglaDigits(contextYear)} সালের সমাপনী হিসাব (৩১ ডিসেম্বর)`
      : isCurrentYearBeforeEnd && summaryCutoffMode === 'till_today'
      ? `১ জানুয়ারি – আজ (${formatBanglaDateWithDay(effectiveCutoffDate)})`
      : `জানুয়ারি – ৩১ ডিসেম্বর, ${toBanglaDigits(selectedYear)}`;

  return (
    <div className="space-y-6">
      {/* SCOPED A4 TOKEN PRINT STYLES */}
      {viewMode === 'tokens' && (
        <style>{`
          @media print {
            @page {
              size: A4 portrait;
              margin: 6mm;
            }
            .print-area.token-sheet-print-root {
              padding: 0 !important;
              margin: 0 !important;
              background: transparent !important;
              border: none !important;
              box-shadow: none !important;
            }
            .token-a4-page {
              width: 100% !important;
              height: 282mm !important;
              max-height: 282mm !important;
              padding: 0 !important;
              margin: 0 !important;
              border: none !important;
              box-shadow: none !important;
              border-radius: 0 !important;
              background: white !important;
              display: flex !important;
              flex-direction: column !important;
              overflow: hidden !important;
              break-after: page;
              page-break-after: always;
            }
            .token-a4-page:last-child {
              break-after: auto;
              page-break-after: auto;
            }
            .token-card-item {
              break-inside: avoid;
              page-break-inside: avoid;
            }
          }
        `}</style>
      )}

      {/* RESET SUCCESS FEEDBACK */}
      {resetMessage && (
        <div className="no-print bg-emerald-900 text-white p-4 rounded-2xl border-2 border-emerald-400 shadow-lg flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-xs sm:text-sm font-bold">
            <CheckCircle2 className="w-6 h-6 text-amber-300 shrink-0" />
            <span>{resetMessage}</span>
          </div>
          <button
            onClick={() => setResetMessage(null)}
            className="px-3 py-1 bg-emerald-800 hover:bg-emerald-700 rounded-lg text-xs font-bold shrink-0"
          >
            ঠিক আছে
          </button>
        </div>
      )}

      {/* TOP CONTROLS BAR (HIDDEN ON PRINT) */}
      <div className="no-print bg-white p-5 rounded-2xl border border-emerald-200 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="font-black text-base sm:text-lg text-emerald-950 flex items-center gap-2">
              <CalendarCheck className="w-5 h-5 text-emerald-700" />
              <span>জানুয়ারি – ডিসেম্বর ({toBanglaDigits(selectedYear)}) বার্ষিক সঞ্চয় বণ্টন ও স্বাক্ষর রেজিস্টার</span>
            </h3>
            <p className="text-xs text-slate-600">
              সদস্যদের মোট জমা, চলমান ঋণ, কিস্তি বকেয়া ও নীট প্রাপ্য টাকার পূর্ণাঙ্গ হিসাব — A4 টোকেন বিতরণ করে রেজিস্টারে স্বাক্ষরসহ টাকা বণ্টন করুন।
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={contextYear}
              onChange={(e) => {
                setFilterScope(e.target.value);
                switchYear(e.target.value);
              }}
              className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {toBanglaDigits(y)} সাল {y === runningYear ? '(চলমান বছর)' : '(আর্কাইভ হিসাব)'}
                </option>
              ))}
            </select>

            {viewMode === 'register' && (
              <button
                type="button"
                onClick={handleExportDistributionCsv}
                className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 shadow-sm transition cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Excel CSV</span>
              </button>
            )}

            <button
              type="button"
              onClick={handlePrintSheet}
              className="px-5 py-2 bg-gradient-to-r from-emerald-700 to-teal-800 hover:from-emerald-800 hover:to-teal-900 text-white font-black text-xs sm:text-sm rounded-xl flex items-center gap-1.5 shadow-md transition active:scale-95 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>
                {viewMode === 'tokens'
                  ? `টোকেন শিট প্রিন্ট (${toBanglaDigits(tokensPerPage)} জন/পেজ)`
                  : 'বণ্টন ও স্বাক্ষর শীট প্রিন্ট / PDF'}
              </span>
            </button>
          </div>
        </div>

        {/* MODE SWITCHER: REGISTER vs A4 MEMBER SHORT SUMMARY TOKENS */}
        <div className="pt-3 border-t border-slate-100 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-extrabold">
              <button
                type="button"
                onClick={() => setViewMode('register')}
                className={`px-3.5 py-2 rounded-lg flex items-center gap-1.5 transition cursor-pointer ${
                  viewMode === 'register'
                    ? 'bg-emerald-700 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-950'
                }`}
              >
                <ClipboardList className="w-4 h-4" />
                <span>বণ্টন ও স্বাক্ষর রেজিস্টার</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('tokens')}
                className={`px-3.5 py-2 rounded-lg flex items-center gap-1.5 transition cursor-pointer ${
                  viewMode === 'tokens'
                    ? 'bg-indigo-700 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-950'
                }`}
              >
                <Ticket className="w-4 h-4" />
                <span>সদস্য শর্ট সামারি টোকেন (A4)</span>
              </button>
            </div>

            {isCurrentYearBeforeEnd && (
              <div className="inline-flex bg-amber-50 p-1 rounded-xl border border-amber-200 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setSummaryCutoffMode('till_today')}
                  className={`px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                    summaryCutoffMode === 'till_today'
                      ? 'bg-amber-600 text-white shadow-2xs'
                      : 'text-amber-900 hover:bg-amber-100'
                  }`}
                >
                  আজ পর্যন্ত ({toBanglaDigits(todayISO.slice(8, 10))} ডিসে)
                </button>
                <button
                  type="button"
                  onClick={() => setSummaryCutoffMode('dec_31')}
                  className={`px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                    summaryCutoffMode === 'dec_31'
                      ? 'bg-amber-600 text-white shadow-2xs'
                      : 'text-amber-900 hover:bg-amber-100'
                  }`}
                >
                  ৩১ ডিসেম্বর পর্যন্ত
                </button>
              </div>
            )}
          </div>

          {/* A4 TOKEN PAGE DENSITY & FILTER OPTIONS */}
          {viewMode === 'tokens' && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-extrabold text-indigo-950 flex items-center gap-1">
                <Scissors className="w-3.5 h-3.5 text-indigo-600" />
                <span>প্রতি A4 পেজে:</span>
              </span>
              <div className="inline-flex bg-indigo-50 p-1 rounded-xl border border-indigo-200 text-xs font-extrabold">
                {([7, 8, 10] as TokensPerPageOption[]).map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => setTokensPerPage(count)}
                    className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                      tokensPerPage === count
                        ? 'bg-indigo-700 text-white shadow-xs'
                        : 'text-indigo-900 hover:bg-indigo-100'
                    }`}
                  >
                    {toBanglaDigits(count)} জন
                  </button>
                ))}
              </div>

              <select
                value={tokenFilterMode}
                onChange={(e) => setTokenFilterMode(e.target.value as 'all' | 'activeOnly')}
                className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-800"
              >
                <option value="all">সকল সদস্য ({toBanglaDigits(memberDistributionRows.length)} জন)</option>
                <option value="activeOnly">যাদের জমা বা ঋণ আছে</option>
              </select>
            </div>
          )}
        </div>

        {/* Search + Totals Summary Row */}
        <div className="pt-3 border-t border-slate-100 flex flex-col lg:flex-row items-center justify-between gap-3">
          <div className="relative w-full lg:w-80">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="সদস্যের নাম, ক্রমিক বা আইডি খুঁজুন..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-xl font-bold text-emerald-900 tabular-nums">
              মোট জমা: ৳{totals.deposited.toLocaleString('bn-BD')}
            </span>
            <span className="px-3 py-1.5 bg-amber-50 border border-amber-200 rounded-xl font-bold text-amber-900 tabular-nums">
              মোট বকেয়া: ৳{totals.due.toLocaleString('bn-BD')}
            </span>
            <span className="px-3 py-1.5 bg-rose-50 border border-rose-200 rounded-xl font-bold text-rose-900 tabular-nums">
              ঋণ সমন্বয়: ৳{totals.loan.toLocaleString('bn-BD')}
            </span>
            <span className="px-3 py-1.5 bg-teal-900 text-amber-300 rounded-xl font-black tabular-nums">
              নীট প্রাপ্য: ৳{totals.netPayable.toLocaleString('bn-BD')}
            </span>
          </div>
        </div>
      </div>

      {/* VIEW 1: PRINTABLE REGISTER AREA */}
      {viewMode === 'register' && (
        <div className="print-area bg-white p-5 sm:p-8 rounded-2xl border border-slate-300 shadow-sm text-slate-900 space-y-5">
          {/* Formal Register Header */}
          <div className="text-center pb-4 border-b-2 border-slate-900 space-y-1">
            <h1 className="text-xl sm:text-2xl font-black text-slate-950">
              শিলক বাজার ব্যবসায়ী সমিতি-২০২৭
            </h1>
            <p className="text-xs font-semibold text-slate-600">
              শিলক বাজার, রাঙ্গুনিয়া, চট্টগ্রাম
            </p>
            <div className="inline-block mt-1 px-4 py-1 bg-slate-100 border border-slate-400 rounded-lg text-xs sm:text-sm font-black text-slate-950">
              জানুয়ারি – ডিসেম্বর ({toBanglaDigits(selectedYear === 'ALL' ? contextYear : selectedYear)}) বার্ষিক সঞ্চয় বণ্টন ও স্বাক্ষর রেজিস্টার
            </div>
            <p className="text-[11px] text-slate-600 pt-1 italic">
              "আমি/আমরা বার্ষিক হিসাব সমাপনীতে টোকেন অনুযায়ী আমার/আমাদের মোট জমাকৃত সঞ্চয় হতে ঋণ সমন্বয় পরবর্তী নীট প্রাপ্য টাকা সম্পূর্ণ বুঝে পেয়ে নিম্নে স্বাক্ষর প্রদান করলাম।"
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1 font-semibold">
              <span>হিসাবের সময়কাল: {displayYearLabel}</span>
              <span>মোট নিবন্ধিত সদস্য: {toBanglaDigits(members.length)} জন</span>
            </div>
          </div>

          {/* Distribution & Signature Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse border border-slate-400">
              <thead>
                <tr className="bg-slate-100 text-slate-900 font-black border-b-2 border-slate-400">
                  <th className="p-2 border border-slate-400 text-center w-10">ক্রঃ</th>
                  <th className="p-2 border border-slate-400 w-20">আইডি</th>
                  <th className="p-2 border border-slate-400">সদস্যের নাম ও প্রতিষ্ঠান</th>
                  <th className="p-2 border border-slate-400 text-right w-20">দৈনিক</th>
                  <th className="p-2 border border-slate-400 text-right w-24">মোট জমা (৳)</th>
                  <th className="p-2 border border-slate-400 text-right w-24">বকেয়া (৳)</th>
                  <th className="p-2 border border-slate-400 text-right w-24">ঋণ (৳)</th>
                  <th className="p-2 border border-slate-400 text-right w-24 bg-emerald-50">নীট জমা (৳)</th>
                  <th className="p-2 border border-slate-400 text-center w-48">
                    প্রাপ্য বুঝে পেয়েছি (স্বাক্ষর ও তারিখ)
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row) => (
                  <tr key={row.member.id} className="break-inside-avoid hover:bg-slate-50/70">
                    <td className="p-2 border border-slate-300 text-center font-mono font-bold">
                      {toBanglaDigits(row.member.sl)}
                    </td>
                    <td className="p-2 border border-slate-300 font-mono text-[11px] font-bold">
                      {row.member.id}
                    </td>
                    <td className="p-2 border border-slate-300">
                      <div className="font-extrabold text-slate-950">{row.member.nameBn}</div>
                      <div className="text-[10px] text-slate-500">
                        {row.member.shopNameBn} {row.member.phone ? `• ${row.member.phone}` : ''}
                      </div>
                    </td>
                    <td className="p-2 border border-slate-300 text-right font-semibold tabular-nums">
                      ৳{row.member.dailyTarget.toLocaleString('bn-BD')}
                    </td>
                    <td className="p-2 border border-slate-300 text-right font-bold text-emerald-900 tabular-nums">
                      ৳{row.totalDeposited.toLocaleString('bn-BD')}
                    </td>
                    <td className="p-2 border border-slate-300 text-right font-semibold text-amber-800 tabular-nums">
                      {row.installmentDue > 0
                        ? `৳${row.installmentDue.toLocaleString('bn-BD')}`
                        : '৳০'}
                    </td>
                    <td className="p-2 border border-slate-300 text-right font-semibold text-rose-700 tabular-nums">
                      {row.activeLoanBalance > 0
                        ? `৳${row.activeLoanBalance.toLocaleString('bn-BD')}`
                        : '৳০'}
                    </td>
                    <td className="p-2 border border-slate-300 text-right font-black text-slate-950 bg-emerald-50/50 tabular-nums">
                      ৳{row.netPayable.toLocaleString('bn-BD')}
                      {row.netLoanShortfall > 0 && (
                        <span className="block text-[9px] text-rose-700 font-bold">
                          (বাকি ঋণ: ৳{row.netLoanShortfall.toLocaleString('bn-BD')})
                        </span>
                      )}
                    </td>
                    <td className="p-2 border border-slate-300 align-bottom h-12">
                      <div className="flex items-end justify-between text-[9px] text-slate-400 h-full pt-4">
                        <span className="border-t border-dashed border-slate-400 pt-0.5 w-24 text-center">
                          স্বাক্ষর
                        </span>
                        <span className="border-t border-dashed border-slate-400 pt-0.5 w-16 text-center">
                          তারিখ
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-black text-slate-950 border-t-2 border-slate-500">
                  <td colSpan={4} className="p-2.5 border border-slate-400 text-right">
                    সর্বমোট হিসাব ({toBanglaDigits(memberDistributionRows.length)} জন সদস্য):
                  </td>
                  <td className="p-2.5 border border-slate-400 text-right text-emerald-900 tabular-nums">
                    ৳{totals.deposited.toLocaleString('bn-BD')}
                  </td>
                  <td className="p-2.5 border border-slate-400 text-right text-amber-800 tabular-nums">
                    ৳{totals.due.toLocaleString('bn-BD')}
                  </td>
                  <td className="p-2.5 border border-slate-400 text-right text-rose-800 tabular-nums">
                    ৳{totals.loan.toLocaleString('bn-BD')}
                  </td>
                  <td className="p-2.5 border border-slate-400 text-right bg-amber-50 text-slate-950 tabular-nums">
                    ৳{totals.netPayable.toLocaleString('bn-BD')}
                  </td>
                  <td className="p-2.5 border border-slate-400 text-center text-[10px] text-slate-600">
                    বণ্টন অনুমোদিত
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Executive Committee Sign-Off Block */}
          <div className="pt-10 grid grid-cols-4 gap-4 text-center text-xs break-inside-avoid">
            <div>
              <div className="h-10 border-b border-dashed border-slate-500"></div>
              <span className="font-bold block mt-1">কালেকশন ম্যান</span>
              <span className="text-[10px] text-slate-500">Milton Barua Olempic</span>
            </div>
            <div>
              <div className="h-10 border-b border-dashed border-slate-500"></div>
              <span className="font-bold block mt-1">অর্থ সম্পাদক / ক্যাশিয়ার</span>
              <span className="text-[10px] text-slate-500">হিসাব যাচাইকারী</span>
            </div>
            <div>
              <div className="h-10 border-b border-dashed border-slate-500"></div>
              <span className="font-bold block mt-1">সাধারণ সম্পাদক</span>
              <span className="text-[10px] text-slate-500">কার্যনির্বাহী সংসদ</span>
            </div>
            <div>
              <div className="h-10 border-b border-dashed border-slate-500"></div>
              <span className="font-bold block mt-1">সভাপতি</span>
              <span className="text-[10px] text-slate-500">শিলক বাজার ব্যবসায়ী সমিতি</span>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: A4 MEMBER SHORT SUMMARY TOKEN SHEETS (7 / 8 / 10 PER A4 PAGE) */}
      {viewMode === 'tokens' && (
        <div className="print-area token-sheet-print-root space-y-6">
          <div className="no-print bg-indigo-50 border border-indigo-200 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-indigo-950">
            <div className="font-bold">
              মোট {toBanglaDigits(filteredRows.length)} জন সদস্যের জন্য{' '}
              <span className="font-black text-indigo-700">
                {toBanglaDigits(tokenPages.length)} টি A4 পেজ
              </span>{' '}
              তৈরি হয়েছে (প্রতি পেজে {toBanglaDigits(tokensPerPage)} জন)।
            </div>
            <div className="text-[11px] text-indigo-700 font-semibold">
              টোকেন কেটে সদস্যকে দিন — সদস্য এডমিনের কাছে টোকেন এনে রেজিস্টারে স্বাক্ষর করে টাকা বুঝে নেবেন।
            </div>
          </div>

          {filteredRows.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm font-bold text-slate-500">
              টোকেন তৈরির জন্য কোনো সদস্য পাওয়া যায়নি।
            </div>
          ) : (
            tokenPages.map((pageRows, pageIndex) => (
              <div
                key={pageIndex}
                className="token-a4-page bg-white rounded-2xl border border-slate-300 shadow-sm p-3 sm:p-4 text-slate-900 flex flex-col"
              >
                {/* Compact A4 Page Strip Header */}
                <div className="flex items-center justify-between border-b border-slate-800 pb-1.5 mb-2 text-[10px] font-bold text-slate-700 shrink-0">
                  <span className="font-black text-slate-950 text-[11px]">
                    শিলক বাজার ব্যবসায়ী সমিতি — সদস্য হিসাব টোকেন ({toBanglaDigits(selectedYear === 'ALL' ? contextYear : selectedYear)})
                  </span>
                  <span>হিসাব: {displayYearLabel}</span>
                  <span>
                    পেজ {toBanglaDigits(pageIndex + 1)} / {toBanglaDigits(tokenPages.length)}
                  </span>
                </div>

                {/* Exact Grid Layout per A4 density: 7 (1x7 strips) | 8 (2x4 cards) | 10 (2x5 cards) */}
                {tokensPerPage === 7 ? (
                  <div className="grid grid-cols-1 gap-2 flex-1 content-start">
                    {pageRows.map((row) => (
                      <div
                        key={row.member.id}
                        className="token-card-item border border-dashed border-slate-500 rounded-lg px-3 py-2 flex items-center justify-between gap-3 bg-white h-[35mm]"
                      >
                        {/* Left: Identity */}
                        <div className="w-[33%] min-w-0 pr-2 border-r border-slate-200 space-y-0.5">
                          <div className="flex items-center justify-between text-[9px] font-extrabold text-slate-500">
                            <span>টোকেন #{toBanglaDigits(row.member.sl)}</span>
                            <span className="font-mono text-slate-700">{row.member.id}</span>
                          </div>
                          <div className="text-xs font-black text-slate-950 truncate">
                            {row.member.nameBn}
                          </div>
                          <div className="text-[10px] text-slate-600 truncate">
                            {row.member.shopNameBn}
                          </div>
                          <div className="text-[9px] font-bold text-slate-500">
                            দৈনিক জমা: ৳{row.member.dailyTarget.toLocaleString('bn-BD')}
                          </div>
                        </div>

                        {/* Middle: 4 Core Figures */}
                        <div className="flex-1 grid grid-cols-4 gap-1.5 text-center">
                          <div className="border border-slate-300 rounded px-1.5 py-1 bg-slate-50/70">
                            <span className="block text-[9px] font-bold text-slate-600">মোট জমা</span>
                            <span className="block text-xs font-black text-emerald-900 tabular-nums mt-0.5">
                              ৳{row.totalDeposited.toLocaleString('bn-BD')}
                            </span>
                          </div>
                          <div className="border border-slate-300 rounded px-1.5 py-1 bg-slate-50/70">
                            <span className="block text-[9px] font-bold text-slate-600">চলমান ঋণ</span>
                            <span className="block text-xs font-black text-rose-800 tabular-nums mt-0.5">
                              ৳{row.activeLoanBalance.toLocaleString('bn-BD')}
                            </span>
                          </div>
                          <div className="border border-slate-300 rounded px-1.5 py-1 bg-slate-50/70">
                            <span className="block text-[9px] font-bold text-slate-600">মোট বকেয়া</span>
                            <span className="block text-xs font-black text-amber-800 tabular-nums mt-0.5">
                              ৳{row.installmentDue.toLocaleString('bn-BD')}
                            </span>
                          </div>
                          <div className="border-2 border-slate-900 rounded px-1.5 py-1 bg-emerald-50/60">
                            <span className="block text-[9px] font-black text-slate-800">নীট জমা</span>
                            <span className="block text-xs font-black text-slate-950 tabular-nums mt-0.5">
                              ৳{row.netPayable.toLocaleString('bn-BD')}
                            </span>
                          </div>
                        </div>

                        {/* Right: Register Sign-Off Reminder */}
                        <div className="w-[22%] pl-2 border-l border-slate-200 flex flex-col justify-between h-full text-right">
                          <div className="text-[8.5px] leading-tight text-slate-700 font-semibold">
                            টোকেনটি নিয়ে এডমিনের নিকট বণ্টন রেজিস্টারে স্বাক্ষর করে প্রাপ্য টাকা বুঝে নিন।
                          </div>
                          <div className="text-[9px] font-bold text-slate-500 border-t border-dashed border-slate-400 pt-0.5 text-center">
                            এডমিন স্বাক্ষর / সিল
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div
                    className={`grid grid-cols-2 flex-1 content-start ${
                      tokensPerPage === 8 ? 'gap-2.5' : 'gap-2'
                    }`}
                  >
                    {pageRows.map((row) => (
                      <div
                        key={row.member.id}
                        className={`token-card-item border border-dashed border-slate-600 rounded-lg bg-white flex flex-col justify-between ${
                          tokensPerPage === 8 ? 'p-2.5 h-[64mm]' : 'p-2 h-[51mm]'
                        }`}
                      >
                        {/* Token Header */}
                        <div className="border-b border-slate-300 pb-1 flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[9px] font-black text-slate-700 uppercase tracking-tight">
                              শিলক বাজার ব্যবসায়ী সমিতি • জানু–ডিসে ({toBanglaDigits(selectedYear === 'ALL' ? contextYear : selectedYear)})
                            </div>
                            <div
                              className={`font-black text-slate-950 truncate ${
                                tokensPerPage === 8 ? 'text-sm mt-0.5' : 'text-xs'
                              }`}
                            >
                              {toBanglaDigits(row.member.sl)}. {row.member.nameBn}
                            </div>
                            <div className="text-[9.5px] text-slate-600 truncate">
                              {row.member.shopNameBn} • দৈনিক: ৳{row.member.dailyTarget.toLocaleString('bn-BD')}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="block font-mono text-[10px] font-black text-slate-900 bg-slate-100 border border-slate-300 px-1.5 py-0.5 rounded">
                              {row.member.id}
                            </span>
                          </div>
                        </div>

                        {/* 4 Figures Grid: Total Joma | Loan | Bokeya | Net Joma */}
                        <div className="grid grid-cols-2 gap-1.5 my-1">
                          <div className="border border-slate-300 rounded px-2 py-1 flex items-center justify-between bg-slate-50/60">
                            <span className="text-[9.5px] font-bold text-slate-700">মোট জমা:</span>
                            <span className="text-[11px] font-black text-emerald-900 tabular-nums">
                              ৳{row.totalDeposited.toLocaleString('bn-BD')}
                            </span>
                          </div>

                          <div className="border border-slate-300 rounded px-2 py-1 flex items-center justify-between bg-slate-50/60">
                            <span className="text-[9.5px] font-bold text-slate-700">চলমান ঋণ:</span>
                            <span className="text-[11px] font-black text-rose-800 tabular-nums">
                              ৳{row.activeLoanBalance.toLocaleString('bn-BD')}
                            </span>
                          </div>

                          <div className="border border-slate-300 rounded px-2 py-1 flex items-center justify-between bg-slate-50/60">
                            <span className="text-[9.5px] font-bold text-slate-700">মোট বকেয়া:</span>
                            <span className="text-[11px] font-black text-amber-800 tabular-nums">
                              ৳{row.installmentDue.toLocaleString('bn-BD')}
                            </span>
                          </div>

                          <div className="border-2 border-slate-900 rounded px-2 py-1 flex items-center justify-between bg-emerald-50/70">
                            <span className="text-[9.5px] font-black text-slate-900">নীট জমা:</span>
                            <span className="text-xs font-black text-slate-950 tabular-nums">
                              ৳{row.netPayable.toLocaleString('bn-BD')}
                            </span>
                          </div>
                        </div>

                        {/* Token Footer Instruction + Stamp Line */}
                        <div className="border-t border-slate-200 pt-1 flex items-end justify-between gap-2 text-[8.5px] text-slate-700">
                          <span className="font-semibold leading-tight flex-1">
                            টোকেনটি নিয়ে এডমিনের নিকট বণ্টন ও স্বাক্ষর রেজিস্টারে স্বাক্ষর করে প্রাপ্য টাকা বুঝে নিন।
                          </span>
                          <span className="border-t border-dashed border-slate-400 pt-0.5 px-2 text-[8px] font-bold text-slate-500 shrink-0">
                            কর্তৃপক্ষের স্বাক্ষর
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* NEW YEAR RESET ZONE (ADMIN ONLY, RUNNING YEAR ONLY, HIDDEN ON PRINT) */}
      {!isViewingArchive && (
        <div className="no-print bg-gradient-to-r from-rose-950 via-red-950 to-slate-950 text-white p-6 sm:p-8 rounded-3xl border-2 border-rose-500/60 shadow-xl space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="p-3 bg-rose-900/90 rounded-2xl border border-rose-400/60 text-amber-300 shrink-0">
                <RotateCcw className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-400 text-rose-950 text-[10px] font-black uppercase">
                  আর্কাইভ সংরক্ষণ ও নতুন বছর শুরু
                </div>
                <h4 className="text-lg sm:text-xl font-black text-white">
                  {toBanglaDigits(runningYear)} সাল আর্কাইভে সংরক্ষণ করে নতুন বছর শুরু করুন
                </h4>
                <p className="text-xs sm:text-sm text-rose-100/90 max-w-2xl leading-relaxed">
                  ৩১ ডিসেম্বর সকল সদস্যের প্রাপ্য টাকা বণ্টনের পর এটি ব্যবহার করুন। বর্তমান{' '}
                  <strong className="text-amber-300">{toBanglaDigits(runningYear)} সালের সকল সদস্য, জমা, ঋণ ও হিসাব আর্কাইভে স্থায়ীভাবে সংরক্ষিত থাকবে</strong>{' '}
                  এবং নতুন বছর সম্পূর্ণ ফাঁকাভাবে শুরু হবে (আগের বছরের কোনো তথ্য বা নাম নতুন বছরে যাবে না)।
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={exportBackupFile}
                className="px-4 py-3 bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition"
              >
                <Download className="w-4 h-4 text-amber-300" />
                <span>ব্যাকআপ (.json) নিন</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setArchiveYearInput(runningYear);
                  const n = parseInt(runningYear, 10);
                  setNextYearInput(isNaN(n) ? String(new Date().getFullYear() + 1) : String(n + 1));
                  setShowResetModal(true);
                }}
                className="px-5 py-3 bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white font-black text-xs sm:text-sm rounded-xl shadow-lg border border-rose-400 flex items-center justify-center gap-2 transition active:scale-95 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>আর্কাইভ ও নতুন বছর শুরু করুন</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRMATION MODAL FOR NEW YEAR RESET */}
      {showResetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs no-print">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border-2 border-rose-300 space-y-4 text-slate-900">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-rose-100 text-rose-700 rounded-xl">
                <ShieldAlert className="w-7 h-7" />
              </div>
              <div>
                <h3 className="font-black text-base text-rose-950">
                  আর্কাইভ সংরক্ষণ ও নতুন বছর শুরু
                </h3>
                <p className="text-xs text-slate-500">
                  চলমান বছরের সব হিসাব আর্কাইভে সংরক্ষিত থাকবে এবং নতুন বছর শুরু হবে।
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">সংরক্ষিত (আর্কাইভ) সাল:</label>
                <input
                  type="text"
                  value={archiveYearInput}
                  onChange={(e) => setArchiveYearInput(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-xl font-black text-slate-900"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">নতুন চলমান সাল:</label>
                <input
                  type="text"
                  value={nextYearInput}
                  onChange={(e) => setNextYearInput(e.target.value)}
                  className="w-full p-2 border border-emerald-300 rounded-xl font-black text-emerald-900 bg-emerald-50/40"
                />
              </div>
            </div>

            <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-950 space-y-1.5 font-semibold">
              <div className="flex items-center gap-1.5 font-black text-emerald-800">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <span>কীভাবে কাজ করবে?</span>
              </div>
              <p>• <strong>আর্কাইভ সংরক্ষণ:</strong> {toBanglaDigits(archiveYearInput || runningYear)} সালের সকল সদস্য, জমা, ঋণ ও হিসাব ক্লাউড আর্কাইভে জমা থাকবে — যেকোনো সময় সাল সিলেক্ট করে দেখা যাবে।</p>
              <p>• <strong>নতুন বছর ({toBanglaDigits(nextYearInput)}):</strong> {!carryOverMembers ? `${toBanglaDigits(archiveYearInput || runningYear)} সাল থেকে কোনো তথ্য বা সদস্য নাম ${toBanglaDigits(nextYearInput)} সালে যাবে না — সম্পূর্ণ নতুন সদস্য যুক্ত করে নতুন বছর শুরু হবে।` : 'শুধু সদস্য তালিকা রেখে হিসাব ৳০ থেকে শুরু হবে।'}</p>

              <label className="flex items-center gap-2 pt-1.5 border-t border-amber-200 cursor-pointer text-slate-900 font-bold">
                <input
                  type="checkbox"
                  checked={!carryOverMembers}
                  onChange={(e) => setCarryOverMembers(!e.target.checked)}
                  className="w-4 h-4 accent-emerald-700"
                />
                <span>আগের বছরের কোনো সদস্য/তথ্য নতুন বছরে নিবো না (নতুন বছরে নতুন সদস্য যোগ করবো)</span>
              </label>
            </div>

            <div className="space-y-1.5 text-xs">
              <label className="block font-bold text-slate-700">
                নিশ্চিত করতে নিচে <span className="font-mono bg-rose-100 text-rose-800 px-1.5 py-0.5 rounded">নতুন বছর</span> অথবা <span className="font-mono bg-rose-100 text-rose-800 px-1.5 py-0.5 rounded">RESET</span> লিখুন:
              </label>
              <input
                type="text"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="নতুন বছর বা RESET লিখুন"
                className="w-full p-2.5 border border-slate-300 rounded-xl font-bold text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setShowResetModal(false);
                  setConfirmText('');
                }}
                disabled={isResetting}
                className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-600"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={!isConfirmValid || isResetting}
                onClick={handleNewYearReset}
                className={`px-5 py-2 rounded-xl text-xs font-black text-white shadow-sm transition ${
                  isConfirmValid && !isResetting
                    ? 'bg-rose-700 hover:bg-rose-800 cursor-pointer'
                    : 'bg-slate-300 text-slate-500 cursor-not-allowed'
                }`}
              >
                {isResetting ? 'রিসেট হচ্ছে...' : 'হ্যাঁ, নতুন বছরের জন্য রিসেট করুন'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
