import React, { useState, useMemo } from 'react';
import { useSomiti } from '../../context/SomitiContext';
import { PrintableStatement } from '../common/PrintableStatement';
import {
  formatBanglaDate,
  formatBanglaDateWithDay,
  formatBanglaMonthYear,
  toBanglaDigits
} from '../../utils/dateUtils';
import somitiTrustEmblem from '../../assets/images/traditional_matir_bank_logo_1796993199212.jpg';
import {
  Wallet,
  CreditCard,
  Printer,
  Calendar,
  CheckCircle2,
  Clock,
  Building2,
  Percent,
  ChevronDown,
  ChevronUp,
  CalendarOff,
  AlertCircle,
  ShieldCheck,
  TrendingUp,
  Search,
  BookOpen,
  LayoutGrid,
  ArrowUpRight
} from 'lucide-react';

interface MemberPassbookProps {
  initialMemberId?: string;
}

type PassbookTab = 'monthly' | 'daily' | 'dues' | 'loan';

export const MemberPassbook: React.FC<MemberPassbookProps> = ({ initialMemberId }) => {
  const { members, loans, userSession, getMemberFinancials } = useSomiti();

  const isMemberRole = userSession.role === 'member';
  const defaultMemberId =
    isMemberRole && userSession.memberData
      ? userSession.memberData.id
      : initialMemberId || members[0]?.id || '01';

  const [selectedMemberId, setSelectedMemberId] = useState<string>(defaultMemberId);
  const [showPrintView, setShowPrintView] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<PassbookTab>('monthly');
  const [expandedDueMonthKey, setExpandedDueMonthKey] = useState<string | null>(null);
  const [expandedExtraMonthKey, setExpandedExtraMonthKey] = useState<string | null>(null);

  // Daily ledger filters for smooth member browsing
  const [dailyMonthFilter, setDailyMonthFilter] = useState<string>('ALL');
  const [dailySearchTerm, setDailySearchTerm] = useState<string>('');

  const activeMemberId =
    isMemberRole && userSession.memberData?.id ? userSession.memberData.id : selectedMemberId;
  const fin = getMemberFinancials(activeMemberId);

  const memberLoans = useMemo(
    () =>
      loans
        .filter((l) => l.memberId === activeMemberId)
        .sort((a, b) => b.disbursedDate.localeCompare(a.disbursedDate)),
    [loans, activeMemberId]
  );

  const hasLoan = Boolean(
    memberLoans.length > 0 || (fin && (fin.totalLoanTaken > 0 || fin.activeLoanBalance > 0))
  );
  const currentTab: PassbookTab = activeTab === 'loan' && !hasLoan ? 'monthly' : activeTab;

  const dailyMonthOptions = useMemo(() => {
    if (!fin) return [];
    const set = new Set<string>();
    fin.history.forEach((h) => {
      if (h.date && h.date.length >= 7) {
        set.add(h.date.slice(0, 7));
      }
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [fin]);

  const filteredDailyHistory = useMemo(() => {
    if (!fin) return [];
    return fin.history.filter((record) => {
      if (dailyMonthFilter !== 'ALL' && !record.date.startsWith(dailyMonthFilter)) {
        return false;
      }
      if (dailySearchTerm.trim()) {
        const q = dailySearchTerm.toLowerCase();
        return (
          record.id.toLowerCase().includes(q) ||
          formatBanglaDateWithDay(record.date).toLowerCase().includes(q) ||
          String(record.collectedAmount).includes(q)
        );
      }
      return true;
    });
  }, [fin, dailyMonthFilter, dailySearchTerm]);

  if (showPrintView && fin) {
    return (
      <PrintableStatement
        memberId={activeMemberId}
        onBack={() => setShowPrintView(false)}
        isAdminView={userSession.role === 'admin'}
      />
    );
  }

  if (!fin) {
    return (
      <div className="p-10 text-center bg-white rounded-2xl border border-slate-200">
        <p className="text-slate-500 font-bold">কোন সদস্যের তথ্য খুঁজে পাওয়া যায়নি।</p>
      </div>
    );
  }

  const { member, monthlySummaries, extraDepositDates, adjustedDueDates } = fin;
  const progressPercent = Math.min(
    100,
    Math.round((fin.totalDeposited / Math.max(1, fin.yearlyTarget)) * 100)
  );
  const totalPaidDaysCount = useMemo(
    () => new Set(fin.history.filter((h) => h.collectedAmount > 0).map((h) => h.date)).size,
    [fin.history]
  );

  const accountHealthLabel =
    fin.currentDues > 0
      ? `${toBanglaDigits(fin.unpaidDaysCount)} দিনের কিস্তি বাকি`
      : fin.surplusAmount > 0
      ? `অগ্রিম জমা +৳${fin.surplusAmount.toLocaleString('bn-BD')}`
      : 'সকল কিস্তি নিয়মিত পরিশোধিত';

  return (
    <div className={`space-y-5 tabular-nums ${isMemberRole ? 'pb-20 sm:pb-4' : ''}`}>
      {/* MEMBER SWITCHER (ADMIN / COLLECTOR VIEW ONLY) */}
      {userSession.role !== 'member' && (
        <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <span className="text-xs font-bold text-slate-700 shrink-0 whitespace-nowrap">
              সদস্য নির্বাচন:
            </span>
            <select
              value={selectedMemberId}
              onChange={(e) => {
                setSelectedMemberId(e.target.value);
                setDailyMonthFilter('ALL');
                setDailySearchTerm('');
              }}
              className="w-full sm:w-auto min-h-[40px] bg-slate-50 border border-slate-300 text-slate-900 text-xs sm:text-sm font-bold rounded-lg px-3 py-1.5 focus:ring-2 focus:ring-emerald-700"
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  #{toBanglaDigits(m.sl)}. {m.nameBn} - {m.shopNameBn} ({m.id})
                </option>
              ))}
            </select>
          </div>
          <span className="text-xs text-slate-500">
            সদস্যের ব্যক্তিগত সঞ্চয় পাসবুক ও ব্যাংকিং স্টেটমেন্ট
          </span>
        </div>
      )}

      {/* EMERALD & GOLD TRUST VAULT PASSBOOK BANNER */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#042f24] via-[#064e3b] to-[#0a362c] text-white p-5 sm:p-7 border border-emerald-800/80 shadow-sm">
        <div
          className="pointer-events-none absolute -top-20 -right-20 w-72 h-72 rounded-full bg-amber-400/10 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start sm:items-center gap-4 min-w-0">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden bg-[#064e3b] border border-amber-300/40 shrink-0 shadow-md">
              <img
                src={somitiTrustEmblem}
                alt="শিলক বাজার ব্যবসায়ী সমিতি নিরাপদ সঞ্চয় প্রতীক"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <div className="text-[11px] font-semibold text-amber-300/95 flex items-center gap-1.5 flex-wrap">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>ব্যক্তিগত ডিজিটাল পাসবুক</span>
                <span aria-hidden="true">·</span>
                <span>ক্রমিক #{toBanglaDigits(member.sl)}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-emerald-100">{member.id}</span>
              </div>

              <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight leading-snug text-balance">
                {member.nameBn}
              </h2>

              <div className="text-xs sm:text-sm text-emerald-100/90 flex items-center gap-2 flex-wrap">
                <span className="font-semibold inline-flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>{member.shopNameBn}</span>
                </span>
                {member.shopNumber && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{member.shopNumber}</span>
                  </>
                )}
                {member.phone && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{member.phone}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setShowPrintView(true)}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition active:scale-[0.98] cursor-pointer whitespace-nowrap shadow-sm"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>ব্যাংকিং স্টেটমেন্ট প্রিন্ট / PDF</span>
            </button>

            <div className="text-xs text-emerald-100/90 flex items-center sm:justify-end gap-2">
              <Calendar className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>
                দৈনিক কিস্তি:{' '}
                <strong className="text-white">
                  ৳{member.dailyTarget.toLocaleString('bn-BD')}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  fin.currentDues > 0 ? 'text-amber-200 font-bold' : 'text-emerald-200 font-bold'
                }
              >
                {accountHealthLabel}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* CORE 4-METRIC FINANCIAL GRID (BALANCED ON ALL VIEWPORTS) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        {/* Card 1: Total Deposited */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-bold">মোট সঞ্চিত জমা</span>
            <Wallet className="w-4 h-4 text-emerald-700 shrink-0" />
          </div>
          <div className="text-2xl sm:text-[26px] font-black text-emerald-950 leading-tight">
            ৳{fin.totalDeposited.toLocaleString('bn-BD')}
          </div>
          <p className="text-xs text-slate-500">
            মোট জমা দিয়েছেন {toBanglaDigits(totalPaidDaysCount)} দিন
          </p>
        </div>

        {/* Card 2: Net Receivable Balance */}
        <div className="bg-emerald-50/50 p-5 rounded-2xl border border-emerald-200 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-emerald-900">
            <span className="text-xs font-bold">
              {hasLoan ? 'ঋণ বাদে নীট প্রাপ্য' : 'বর্তমান নীট সঞ্চয়'}
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          </div>
          <div className="text-2xl sm:text-[26px] font-black text-emerald-950 leading-tight">
            ৳{fin.netSavingsBalance.toLocaleString('bn-BD')}
          </div>
          <p className="text-xs text-emerald-800 font-semibold">
            {hasLoan ? 'বকেয়া ঋণ সমন্বয় পরবর্তী প্রাপ্য' : 'বছর শেষে মোট প্রাপ্য স্থিতি'}
          </p>
        </div>

        {/* Card 3: Current Dues or Advance */}
        <div
          className={`p-5 rounded-2xl border flex flex-col justify-between gap-2 ${
            fin.currentDues > 0
              ? 'bg-rose-50/40 border-rose-200'
              : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-bold">চলতি বকেয়া স্থিতি</span>
            <Clock
              className={`w-4 h-4 shrink-0 ${
                fin.currentDues > 0 ? 'text-rose-700' : 'text-amber-600'
              }`}
            />
          </div>
          <div
            className={`text-2xl sm:text-[26px] font-black leading-tight ${
              fin.currentDues > 0 ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {fin.currentDues > 0 ? `৳${fin.currentDues.toLocaleString('bn-BD')}` : '৳০'}
          </div>
          <p className="text-xs text-slate-500">
            {fin.currentDues > 0
              ? `${toBanglaDigits(fin.unpaidDaysCount)} দিনের কিস্তি অসমন্বিত`
              : fin.surplusAmount > 0
              ? `অগ্রিম জমা +৳${fin.surplusAmount.toLocaleString('bn-BD')}`
              : 'কোনো কিস্তি বকেয়া নেই'}
          </p>
        </div>

        {/* Card 4: Active 0% Loan OR Annual Savings Goal Achievement */}
        {hasLoan ? (
          <div className="bg-white p-5 rounded-2xl border border-rose-200 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between text-rose-800">
              <span className="text-xs font-bold">অবশিষ্ট ঋণ (০% সুদ)</span>
              <CreditCard className="w-4 h-4 text-rose-700 shrink-0" />
            </div>
            <div className="text-2xl sm:text-[26px] font-black text-rose-900 leading-tight">
              ৳{fin.activeLoanBalance.toLocaleString('bn-BD')}
            </div>
            <p className="text-xs text-slate-500">
              মোট গৃহীত ঋণ: ৳{fin.totalLoanTaken.toLocaleString('bn-BD')}
            </p>
          </div>
        ) : (
          <div className="bg-amber-50/40 p-5 rounded-2xl border border-amber-200 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between text-amber-900">
              <span className="text-xs font-bold">বার্ষিক লক্ষ্য অর্জন</span>
              <TrendingUp className="w-4 h-4 text-amber-700 shrink-0" />
            </div>
            <div className="text-2xl sm:text-[26px] font-black text-amber-950 leading-tight">
              {toBanglaDigits(progressPercent)}%
            </div>
            <p className="text-xs text-slate-600">
              লক্ষ্যমাত্রা: ৳{fin.yearlyTarget.toLocaleString('bn-BD')}
            </p>
          </div>
        )}
      </section>

      {/* YEARLY SAVINGS COMPOUNDING PROGRESS BAR */}
      <section className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-extrabold text-slate-900 text-sm sm:text-base">
              ছোট ছোট সঞ্চয়ে বড় লক্ষ্য পূরণ (জানুয়ারি – ডিসেম্বর)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              দৈনিক ৳{member.dailyTarget.toLocaleString('bn-BD')} করে বার্ষিক লক্ষ্য:{' '}
              <strong className="text-slate-800">৳{fin.yearlyTarget.toLocaleString('bn-BD')}</strong>
            </p>
          </div>
          <div className="sm:text-right">
            <span className="text-xs text-slate-500 block">পূর্ণ লক্ষ্যমাত্রায় অবশিষ্ট</span>
            <span className="text-base font-black text-emerald-800">
              ৳{fin.remainingYearlyTarget.toLocaleString('bn-BD')}
            </span>
          </div>
        </div>

        <div className="w-full bg-slate-100 rounded-full h-3 overflow-hidden border border-slate-200">
          <div
            className="bg-gradient-to-r from-emerald-700 via-emerald-600 to-amber-500 h-full rounded-full transition-all duration-500"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        <div className="flex items-center justify-between text-xs text-slate-600 font-semibold">
          <span>জমা হয়েছে: ৳{fin.totalDeposited.toLocaleString('bn-BD')}</span>
          <span className="font-extrabold text-emerald-900">
            অর্জিত {toBanglaDigits(progressPercent)}%
          </span>
        </div>
      </section>

      {/* MAIN PASSBOOK WORKSPACE (CLEAN SEGMENTED NAVIGATION + VIEWS) */}
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="flex border-b border-slate-200 overflow-x-auto no-scrollbar bg-slate-50/80">
          <button
            type="button"
            onClick={() => setActiveTab('monthly')}
            className={`min-h-[48px] px-5 py-3 text-xs sm:text-sm font-extrabold border-b-2 whitespace-nowrap shrink-0 transition cursor-pointer ${
              currentTab === 'monthly'
                ? 'border-emerald-700 text-emerald-950 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-950'
            }`}
          >
            মাসিক হিসাব ও সমন্বয় ({toBanglaDigits(monthlySummaries.length)})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('daily')}
            className={`min-h-[48px] px-5 py-3 text-xs sm:text-sm font-extrabold border-b-2 whitespace-nowrap shrink-0 transition cursor-pointer ${
              currentTab === 'daily'
                ? 'border-emerald-700 text-emerald-950 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-950'
            }`}
          >
            দৈনিক জমা খাতা ({toBanglaDigits(fin.history.length)})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('dues')}
            className={`min-h-[48px] px-5 py-3 text-xs sm:text-sm font-extrabold border-b-2 whitespace-nowrap shrink-0 transition cursor-pointer ${
              currentTab === 'dues'
                ? 'border-emerald-700 text-emerald-950 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-950'
            }`}
          >
            বকেয়া ও বাড়তি সমন্বয় ({toBanglaDigits(fin.unpaidDates.length)})
          </button>

          {hasLoan && (
            <button
              type="button"
              onClick={() => setActiveTab('loan')}
              className={`min-h-[48px] px-5 py-3 text-xs sm:text-sm font-extrabold border-b-2 whitespace-nowrap shrink-0 transition cursor-pointer ${
                currentTab === 'loan'
                  ? 'border-emerald-700 text-emerald-950 bg-white'
                  : 'border-transparent text-slate-600 hover:text-slate-950'
              }`}
            >
              ০% ঋণ ও পরিশোধ ({toBanglaDigits(memberLoans.length)})
            </button>
          )}
        </div>

        {/* TAB 1: MONTHLY BREAKDOWN & DUE ADJUSTMENTS */}
        {currentTab === 'monthly' && (
          <div className="p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 text-xs text-slate-600">
              <span>
                প্রতি মাসের <strong className="text-slate-900">বকেয়া</strong> ঘরে ক্লিক করে নির্দিষ্ট তারিখ এবং <strong className="text-slate-900">বাড়তি জমা</strong> ঘরে ক্লিক করে সমন্বয়ের বিবরণ দেখতে পারবেন।
              </span>
              {extraDepositDates.length > 0 && (
                <span className="font-bold text-emerald-800 whitespace-nowrap shrink-0">
                  অতিরিক্ত জমা: {toBanglaDigits(extraDepositDates.length)} দিন
                </span>
              )}
            </div>

            {monthlySummaries.length === 0 ? (
              <div className="p-10 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 space-y-1.5">
                <p className="text-sm font-bold text-slate-700">এখনও কোনো মাসিক সঞ্চয়ের হিসাব নেই</p>
                <p className="text-xs text-slate-500">
                  দৈনিক কালেকশন এন্ট্রি হলে স্বয়ংক্রিয়ভাবে মাসভিত্তিক হিসাব এখানে যুক্ত হবে।
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {monthlySummaries.map((m) => {
                  const isDueExpanded = expandedDueMonthKey === m.monthKey;
                  const isExtraExpanded = expandedExtraMonthKey === m.monthKey;
                  const hasAnyDueDates = m.dueDates.length > 0;
                  const hasAnyExtraOrAdj =
                    m.extraDepositDates.length > 0 || (m.adjustedDueDates && m.adjustedDueDates.length > 0);
                  const totalExtraInMonth = m.extraDepositDates.reduce((s, d) => s + d.extra, 0);

                  return (
                    <div
                      key={m.monthKey}
                      className={`p-4 rounded-xl border space-y-3 transition ${
                        m.isCurrent
                          ? 'bg-emerald-50/30 border-emerald-300'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-black text-sm sm:text-base text-slate-950">
                          {m.nameBn}
                        </span>
                        <div className="text-xs text-slate-500 font-medium flex items-center gap-2">
                          <span>কার্যদিবস: {toBanglaDigits(m.activeDaysCount)} দিন</span>
                          {m.offDaysCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-rose-700 font-semibold">
                                ছুটি {toBanglaDigits(m.offDaysCount)} দিন
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-center text-xs">
                        <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                          <span className="text-[11px] text-slate-500 block font-semibold">
                            মাসিক টার্গেট
                          </span>
                          <span className="font-extrabold text-slate-800 text-sm block mt-0.5">
                            ৳{m.targetAmount.toLocaleString('bn-BD')}
                          </span>
                        </div>

                        <div className="p-2.5 bg-emerald-50/70 rounded-lg border border-emerald-200">
                          <span className="text-[11px] text-emerald-800 block font-semibold">
                            মোট জমা
                          </span>
                          <span className="font-black text-emerald-950 text-sm block mt-0.5">
                            ৳{m.depositedAmount.toLocaleString('bn-BD')}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => setExpandedDueMonthKey(isDueExpanded ? null : m.monthKey)}
                          className={`min-h-[54px] p-2 rounded-lg border text-center transition cursor-pointer flex flex-col items-center justify-center ${
                            hasAnyDueDates || m.dueAmount > 0
                              ? 'bg-rose-50 hover:bg-rose-100 border-rose-200'
                              : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                          }`}
                        >
                          <span className="text-[11px] text-slate-700 font-semibold flex items-center gap-0.5">
                            <span>বকেয়া</span>
                            {isDueExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </span>
                          <span
                            className={`font-black text-sm mt-0.5 ${
                              m.dueAmount > 0 ? 'text-rose-700' : 'text-emerald-700'
                            }`}
                          >
                            {m.dueAmount > 0 ? `৳${m.dueAmount.toLocaleString('bn-BD')}` : '৳০'}
                          </span>
                        </button>
                      </div>

                      {hasAnyExtraOrAdj && (
                        <button
                          type="button"
                          onClick={() => setExpandedExtraMonthKey(isExtraExpanded ? null : m.monthKey)}
                          className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-teal-50/80 hover:bg-teal-100/80 border border-teal-200 flex items-center justify-between text-xs transition cursor-pointer"
                        >
                          <span className="flex items-center gap-1.5 text-teal-900 font-bold">
                            <ArrowUpRight className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                            <span>
                              বাড়তি জমা ({toBanglaDigits(m.extraDepositDates.length)} দিন)
                              {m.adjustedDueDates.length > 0
                                ? ` · ${toBanglaDigits(m.adjustedDueDates.length)} দিন সমন্বয়`
                                : ''}
                            </span>
                          </span>
                          <span className="flex items-center gap-1 font-black text-teal-800 shrink-0">
                            {totalExtraInMonth > 0
                              ? `+৳${totalExtraInMonth.toLocaleString('bn-BD')}`
                              : 'বিস্তারিত'}
                            {isExtraExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </span>
                        </button>
                      )}

                      {isDueExpanded && (
                        <div className="pt-2 border-t border-slate-200 space-y-2">
                          <div className="flex items-center justify-between text-xs font-bold text-rose-900">
                            <span className="flex items-center gap-1.5">
                              <AlertCircle className="w-3.5 h-3.5 text-rose-700 shrink-0" />
                              বকেয়া তারিখ ({toBanglaDigits(m.dueDates.length)} দিন)
                            </span>
                            <button
                              type="button"
                              onClick={() => setExpandedDueMonthKey(null)}
                              className="text-slate-600 hover:text-slate-900 underline cursor-pointer"
                            >
                              বন্ধ করুন
                            </button>
                          </div>

                          {m.dueDates.length === 0 ? (
                            <p className="text-xs text-emerald-800 font-semibold bg-emerald-50 p-2.5 rounded-lg border border-emerald-200">
                              এই মাসে কোনো কিস্তি বকেয়া নেই।
                            </p>
                          ) : (
                            <div className="divide-y divide-slate-100 border border-rose-200 rounded-lg bg-white max-h-48 overflow-y-auto">
                              {m.dueDates.map((item) => (
                                <div
                                  key={item.date}
                                  className="flex items-center justify-between px-3 py-2 text-xs"
                                >
                                  <span className="font-semibold text-slate-800">
                                    {formatBanglaDateWithDay(item.date)}
                                  </span>
                                  <span className="font-black text-rose-700">
                                    বকেয়া ৳{item.due.toLocaleString('bn-BD')}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}

                          {m.offDates.length > 0 && (
                            <div className="text-[11px] text-slate-600 flex items-center gap-1.5">
                              <CalendarOff className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                              <span>ছুটি ছিল {toBanglaDigits(m.offDates.length)} দিন (বকেয়া গণনা হয়নি)</span>
                            </div>
                          )}
                        </div>
                      )}

                      {isExtraExpanded && hasAnyExtraOrAdj && (
                        <div className="pt-2 border-t border-slate-200 space-y-2.5">
                          <div className="flex items-center justify-between text-xs font-bold text-teal-950">
                            <span>বাড়তি জমা ও বকেয়া সমন্বয়</span>
                            <button
                              type="button"
                              onClick={() => setExpandedExtraMonthKey(null)}
                              className="text-slate-600 hover:text-slate-900 underline cursor-pointer"
                            >
                              বন্ধ করুন
                            </button>
                          </div>

                          {m.extraDepositDates.length > 0 && (
                            <div className="divide-y divide-slate-100 border border-teal-200 rounded-lg bg-white">
                              {m.extraDepositDates.map((item) => (
                                <div
                                  key={item.date}
                                  className="flex items-center justify-between px-3 py-2 text-xs"
                                >
                                  <span className="font-semibold text-slate-800">
                                    {formatBanglaDateWithDay(item.date)}
                                  </span>
                                  <span className="font-black text-teal-800">
                                    জমা ৳{item.paid.toLocaleString('bn-BD')} (+৳{item.extra.toLocaleString('bn-BD')})
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}

                          {m.adjustedDueDates && m.adjustedDueDates.length > 0 && (
                            <div className="space-y-1.5">
                              <span className="text-[11px] font-extrabold text-emerald-950 block">
                                যে দিনের বকেয়া সমন্বয় করা হয়েছে ({toBanglaDigits(m.adjustedDueDates.length)} দিন):
                              </span>
                              <div className="divide-y divide-slate-100 border border-emerald-200 rounded-lg bg-white">
                                {m.adjustedDueDates.map((adj) => (
                                  <div
                                    key={`${adj.dueDate}-${adj.adjustedAmount}`}
                                    className="flex flex-wrap items-center justify-between gap-1 px-3 py-2 text-[11px]"
                                  >
                                    <span className="font-bold text-slate-800">
                                      {formatBanglaDateWithDay(adj.dueDate)}
                                    </span>
                                    <span className="font-extrabold text-emerald-800">
                                      ৳{adj.adjustedAmount.toLocaleString('bn-BD')}{' '}
                                      {adj.isPartial ? '(আংশিক)' : '(পূর্ণ)'}
                                      {adj.sourceExtraDates.length > 0 && (
                                        <span className="text-slate-500 font-semibold">
                                          {' '}←{' '}
                                          {adj.sourceExtraDates
                                            .map((s) => formatBanglaDateWithDay(s.date).split(',')[0])
                                            .join(', ')}
                                        </span>
                                      )}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: DAILY LEDGER WITH MONTH FILTER & SEARCH */}
        {currentTab === 'daily' && (
          <div className="space-y-3">
            <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="তারিখ, রসিদ নং বা টাকা খুঁজুন..."
                  value={dailySearchTerm}
                  onChange={(e) => setDailySearchTerm(e.target.value)}
                  className="w-full min-h-[40px] pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-600 whitespace-nowrap">মাস দেখুন:</span>
                <select
                  value={dailyMonthFilter}
                  onChange={(e) => setDailyMonthFilter(e.target.value)}
                  className="min-h-[40px] bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-800"
                >
                  <option value="ALL">সকল মাস ({toBanglaDigits(fin.history.length)} টি)</option>
                  {dailyMonthOptions.map((mKey) => (
                    <option key={mKey} value={mKey}>
                      {formatBanglaMonthYear(mKey)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                  <tr>
                    <th className="p-3">তারিখ ও বার</th>
                    <th className="p-3">রসিদ নং</th>
                    <th className="p-3 text-right">টার্গেট</th>
                    <th className="p-3 text-right">জমা টাকা</th>
                    <th className="p-3">কালেকশন ম্যান</th>
                    <th className="p-3 text-center">অবস্থা</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDailyHistory.map((record) => {
                    const isExtra = record.collectedAmount > record.targetAmount;
                    const isFull = record.collectedAmount >= record.targetAmount;
                    const extraDiff = record.collectedAmount - record.targetAmount;
                    return (
                      <tr key={record.id} className="hover:bg-slate-50/80">
                        <td className="p-3 font-semibold text-slate-900">
                          {formatBanglaDateWithDay(record.date)}
                        </td>
                        <td className="p-3 font-mono text-slate-500">{record.id}</td>
                        <td className="p-3 text-right text-slate-500">
                          ৳{record.targetAmount.toLocaleString('bn-BD')}
                        </td>
                        <td className="p-3 text-right font-black text-emerald-800 text-sm">
                          ৳{record.collectedAmount.toLocaleString('bn-BD')}
                        </td>
                        <td className="p-3 text-slate-600">{record.collectorName}</td>
                        <td className="p-3 text-center">
                          {isExtra ? (
                            <span className="text-teal-700 font-bold">
                              বকেয়া/অগ্রিম সমন্বয় (+৳{extraDiff.toLocaleString('bn-BD')})
                            </span>
                          ) : (
                            <span className={isFull ? 'text-emerald-700 font-bold' : 'text-amber-700 font-bold'}>
                              {isFull ? 'পরিশোধিত' : 'আংশিক'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {filteredDailyHistory.length === 0 && (
                <div className="p-10 text-center text-xs text-slate-500 font-bold">
                  নির্বাচিত মাস বা অনুসন্ধানে কোনো দৈনিক জমার রেকর্ড পাওয়া যায়নি।
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: MISSED DATES & EXTRA ADJUSTMENT AUDIT */}
        {currentTab === 'dues' && (
          <div className="p-4 sm:p-5 space-y-6">
            <div className="space-y-3">
              <h4 className="text-xs font-extrabold text-rose-800">
                অসমন্বিত বকেয়া কিস্তির তারিখ ({toBanglaDigits(fin.unpaidDates.length)} দিন):
              </h4>

              {fin.unpaidDates.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                  {fin.unpaidDates.map((d) => (
                    <div
                      key={d}
                      className="p-3 bg-rose-50/70 border border-rose-200 rounded-xl flex sm:block items-center justify-between sm:text-center"
                    >
                      <span className="text-xs font-bold text-rose-950 block">
                        {formatBanglaDateWithDay(d)}
                      </span>
                      <span className="text-xs text-rose-700 font-extrabold sm:block sm:mt-0.5">
                        বকেয়া: ৳{member.dailyTarget.toLocaleString('bn-BD')}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-8 text-center bg-emerald-50/70 rounded-xl border border-emerald-200">
                  <CheckCircle2 className="w-8 h-8 text-emerald-700 mx-auto mb-2" />
                  <p className="text-sm text-emerald-950 font-bold">
                    আপনার কোনো কিস্তি বকেয়া নেই!
                  </p>
                  <p className="text-xs text-emerald-800 mt-0.5">
                    সকল দৈনিক সঞ্চয় কিস্তি নিয়মিত বা বাড়তি জমায় পরিশোধিত হয়েছে।
                  </p>
                </div>
              )}
            </div>

            {adjustedDueDates.length > 0 && (
              <div className="space-y-3 pt-4 border-t border-slate-200">
                <h4 className="text-xs font-extrabold text-emerald-900">
                  বাড়তি জমায় সমন্বয়কৃত বকেয়া তারিখসমূহ ({toBanglaDigits(adjustedDueDates.length)} দিন):
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {adjustedDueDates.map((adj) => (
                    <div
                      key={`${adj.dueDate}-${adj.adjustedAmount}`}
                      className="p-3 bg-emerald-50/50 border border-emerald-200 rounded-xl flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-bold text-slate-900 block">
                          {formatBanglaDateWithDay(adj.dueDate)}
                        </span>
                        {adj.sourceExtraDates.length > 0 && (
                          <span className="text-[11px] text-slate-600 block mt-0.5">
                            সমন্বয় উৎস:{' '}
                            {adj.sourceExtraDates
                              .map(
                                (s) =>
                                  `${formatBanglaDate(s.date)} (৳${s.amount.toLocaleString('bn-BD')})`
                              )
                              .join(', ')}
                          </span>
                        )}
                      </div>
                      <span className="font-black text-emerald-800 shrink-0">
                        ৳{adj.adjustedAmount.toLocaleString('bn-BD')}{' '}
                        {adj.isPartial ? '(আংশিক)' : '(পূর্ণ)'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {extraDepositDates.length > 0 && (
              <div className="space-y-3 pt-4 border-t border-slate-200">
                <h4 className="text-xs font-extrabold text-teal-900">
                  টার্গেটের চেয়ে বেশি জমার তারিখ ({toBanglaDigits(extraDepositDates.length)} দিন):
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {extraDepositDates.map((item) => (
                    <div
                      key={item.date}
                      className="p-3 bg-teal-50/70 border border-teal-200 rounded-xl flex items-center justify-between text-xs"
                    >
                      <div>
                        <span className="font-bold text-slate-900 block">
                          {formatBanglaDateWithDay(item.date)}
                        </span>
                        <span className="text-[11px] text-slate-600">
                          মোট জমা: ৳{item.paid.toLocaleString('bn-BD')}
                        </span>
                      </div>
                      <span className="font-black text-teal-800 bg-white px-2.5 py-1 rounded-lg border border-teal-200">
                        +৳{item.extra.toLocaleString('bn-BD')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: LOANS & REPAYMENTS */}
        {currentTab === 'loan' && hasLoan && (
          <div className="p-4 sm:p-5 space-y-4">
            <div className="p-3.5 bg-teal-50/70 border border-teal-200 rounded-xl text-xs text-teal-950 flex items-start gap-2.5">
              <Percent className="w-4 h-4 text-teal-700 mt-0.5 shrink-0" />
              <div>
                <span className="font-extrabold block">০% সুদমুক্ত সদস্য ঋণ নীতি:</span>
                যেকোনো পরিমাণ ০% সুদে ঋণ নেওয়া যায় এবং বছর শেষে মোট জমা থেকে অবশিষ্ট ঋণ বাদ দিয়ে নীট প্রাপ্য টাকা বণ্টন করা হয়।
              </div>
            </div>

            <div className="space-y-3">
              {memberLoans.map((l) => {
                const rem = Math.max(0, l.loanAmount - l.repaidAmount);
                return (
                  <div key={l.id} className="p-4 rounded-xl border border-slate-200 bg-white space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2">
                      <div>
                        <span className="font-mono text-xs font-bold text-slate-500">{l.id}</span>
                        <h4 className="font-extrabold text-sm text-slate-900">
                          {l.status === 'repaid' ? 'পরিশোধিত ০% ঋণ' : 'সক্রিয় ০% সদস্য ঋণ'}
                        </h4>
                      </div>
                      <span
                        className={`text-xs font-extrabold ${
                          rem > 0 ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {rem > 0
                          ? `অবশিষ্ট ঋণ: ৳${rem.toLocaleString('bn-BD')}`
                          : 'সম্পূর্ণ পরিশোধিত'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div>
                        <span className="text-slate-500 block">ঋণের তারিখ</span>
                        <span className="font-bold text-slate-800">
                          {formatBanglaDate(l.disbursedDate)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">গৃহীত ঋণ</span>
                        <span className="font-extrabold text-slate-900">
                          ৳{l.loanAmount.toLocaleString('bn-BD')}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">পরিশোধিত</span>
                        <span className="font-extrabold text-emerald-700">
                          ৳{l.repaidAmount.toLocaleString('bn-BD')}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">অনুমোদনকারী</span>
                        <span className="font-medium text-slate-700">{l.approvedBy}</span>
                      </div>
                    </div>

                    {l.repayments && l.repayments.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 space-y-1.5">
                        <span className="text-[11px] font-bold text-slate-500 block">
                          ঋণ কিস্তি পরিশোধের ইতিহাস:
                        </span>
                        {l.repayments.map((r) => (
                          <div
                            key={r.id}
                            className="text-xs flex items-center justify-between bg-slate-50 px-3 py-2 rounded-lg"
                          >
                            <span>
                              {formatBanglaDate(r.date)} · রসিদ: {r.receiptNo}
                            </span>
                            <span className="font-bold text-emerald-800">
                              ৳{r.amount.toLocaleString('bn-BD')}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* MOBILE THUMB-ZONE NAVIGATION FOR MEMBER USERS */}
      {isMemberRole && (
        <nav
          className="fixed bottom-0 left-0 right-0 z-40 sm:hidden bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe no-print"
          aria-label="সদস্য মোবাইল নেভিগেশন"
        >
          <div
            className={`grid ${hasLoan ? 'grid-cols-4' : 'grid-cols-3'} h-16 max-w-lg mx-auto`}
          >
            <button
              type="button"
              onClick={() => setActiveTab('monthly')}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-extrabold transition cursor-pointer ${
                currentTab === 'monthly'
                  ? 'text-emerald-800 bg-emerald-50/70'
                  : 'text-slate-500'
              }`}
            >
              <LayoutGrid className="w-5 h-5" />
              <span>মাসিক</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('daily')}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-extrabold transition cursor-pointer ${
                currentTab === 'daily'
                  ? 'text-emerald-800 bg-emerald-50/70'
                  : 'text-slate-500'
              }`}
            >
              <BookOpen className="w-5 h-5" />
              <span>দৈনিক খাতা</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('dues')}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-extrabold transition cursor-pointer ${
                currentTab === 'dues'
                  ? 'text-emerald-800 bg-emerald-50/70'
                  : 'text-slate-500'
              }`}
            >
              <Clock className="w-5 h-5" />
              <span>বকেয়া ও সমন্বয়</span>
            </button>

            {hasLoan && (
              <button
                type="button"
                onClick={() => setActiveTab('loan')}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-extrabold transition cursor-pointer ${
                  currentTab === 'loan'
                    ? 'text-emerald-800 bg-emerald-50/70'
                    : 'text-slate-500'
                }`}
              >
                <CreditCard className="w-5 h-5" />
                <span>ঋণ হিসাব</span>
              </button>
            )}
          </div>
        </nav>
      )}
    </div>
  );
};
