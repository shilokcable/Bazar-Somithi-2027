import React, { useState, useMemo, useEffect } from 'react';
import { useSomiti } from '../../context/SomitiContext';
import { DueAdjustmentItem } from '../../types';
import {
  buildWhatsAppUrl,
  buildDailyDueWhatsAppMessage,
  buildMonthEndDueWhatsAppMessage,
  isLastDayOfMonth,
  formatShortBanglaDayMonth,
  formatDueAdjustmentSummaryText
} from '../../utils/whatsappUtils';
import {
  formatBanglaDateWithDay,
  formatBanglaMonthYear,
  toBanglaDigits
} from '../../utils/dateUtils';
import {
  MessageSquare,
  X,
  Check,
  Copy,
  CheckCircle2,
  ExternalLink,
  Calendar,
  PhoneOff,
  Eye
} from 'lucide-react';

interface WhatsAppDuesModalProps {
  isOpen?: boolean;
  onClose: () => void;
  targetDate: string;
  initialMode?: 'daily' | 'monthEnd' | 'month_end';
}

const SENT_LOG_KEY = 'sbbs_wa_sent_log_v1';

type MonthSummaryFilter = 'due_or_adjusted' | 'due_only' | 'adjusted_only' | 'all';

export const WhatsAppDuesModal: React.FC<WhatsAppDuesModalProps> = ({
  isOpen = true,
  onClose,
  targetDate,
  initialMode
}) => {
  const { members, collections, getTodayUnpaidMembers, getMemberFinancials, offDays } = useSomiti();
  const isMonthEnd = isLastDayOfMonth(targetDate);
  const defaultMonthKey = targetDate.slice(0, 7);

  const resolveInitialMode = (): 'daily' | 'month_end' => {
    if (initialMode === 'monthEnd' || initialMode === 'month_end') return 'month_end';
    if (initialMode === 'daily') return 'daily';
    return isLastDayOfMonth(targetDate) ? 'month_end' : 'daily';
  };

  const [mode, setMode] = useState<'daily' | 'month_end'>(resolveInitialMode);
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(defaultMonthKey);
  const [monthFilter, setMonthFilter] = useState<MonthSummaryFilter>('due_or_adjusted');
  const [previewMemberId, setPreviewMemberId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);

  const [sentMap, setSentMap] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(SENT_LOG_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    if (isOpen) {
      setMode(resolveInitialMode());
      setSelectedMonthKey(targetDate.slice(0, 7));
      setPreviewMemberId(null);
    }
  }, [isOpen, targetDate, initialMode]);

  const availableMonthKeys = useMemo(() => {
    const keys = new Set<string>([defaultMonthKey]);
    collections.forEach((c) => {
      if (c.date && c.date.length >= 7) {
        keys.add(c.date.slice(0, 7));
      }
    });
    return Array.from(keys).sort((a, b) => b.localeCompare(a));
  }, [collections, defaultMonthKey]);

  const sentScopeKey = mode === 'month_end' ? selectedMonthKey : targetDate;

  const markAsSent = (memberId: string) => {
    const k = `${mode}__${sentScopeKey}__${memberId}`;
    setSentMap((prev) => {
      const next = { ...prev, [k]: true };
      try {
        localStorage.setItem(SENT_LOG_KEY, JSON.stringify(next));
      } catch {
        // ignore storage limit
      }
      return next;
    });
  };

  // Daily unpaid list
  const dailySmsItems = useMemo(() => {
    if (offDays[targetDate]) return [];
    const list = getTodayUnpaidMembers(targetDate);
    return list.map((item) => {
      const fin = getMemberFinancials(item.member.id);
      const message = buildDailyDueWhatsAppMessage({
        member: item.member,
        date: targetDate,
        dailyTarget: item.expected,
        paidToday: item.paid,
        dueToday: item.due,
        cumulativeDue: fin?.currentDues || item.due,
        unsettledDatesCount: fin?.unpaidDates.length || 1
      });
      const waUrl = buildWhatsAppUrl(item.member.phone, message);
      return {
        member: item.member,
        dueAmount: item.due,
        paidAmount: item.paid,
        unpaidDates: [targetDate],
        adjustedDueDates: [] as DueAdjustmentItem[],
        message,
        waUrl
      };
    });
  }, [offDays, targetDate, getTodayUnpaidMembers, getMemberFinancials]);

  // Monthly summary SMS list for selectedMonthKey (includes due details + extra-deposit due adjustments)
  const allMonthSmsItems = useMemo(() => {
    const items: Array<{
      member: (typeof members)[0];
      dueAmount: number;
      paidAmount: number;
      unpaidDates: string[];
      adjustedDueDates: DueAdjustmentItem[];
      message: string;
      waUrl: string | null;
    }> = [];

    members.forEach((m) => {
      if (m.status !== 'active') return;
      const fin = getMemberFinancials(m.id);
      if (!fin) return;

      const mSummary = fin.monthlySummaries.find((ms) => ms.monthKey === selectedMonthKey);
      if (!mSummary) return;

      // Skip members with completely empty activity and zero dues/targets in that month
      if (
        mSummary.depositedAmount === 0 &&
        mSummary.dueAmount === 0 &&
        mSummary.adjustedDueDates.length === 0 &&
        mSummary.targetAmount === 0
      ) {
        return;
      }

      const unpaidDateStrings = mSummary.dueDates.map((d) => d.date).sort();
      const message = buildMonthEndDueWhatsAppMessage({
        member: m,
        monthKey: selectedMonthKey,
        totalDepositedInMonth: mSummary.depositedAmount,
        monthlyTargetAmount: mSummary.targetAmount,
        monthlyDueAmount: mSummary.dueAmount,
        unpaidDates: unpaidDateStrings,
        cumulativeYearDue: fin.currentDues,
        extraDepositDates: mSummary.extraDepositDates,
        adjustedDueDates: mSummary.adjustedDueDates,
        monthlySurplusAmount: mSummary.surplusAmount
      });
      const waUrl = buildWhatsAppUrl(m.phone, message);
      items.push({
        member: m,
        dueAmount: mSummary.dueAmount,
        paidAmount: mSummary.depositedAmount,
        unpaidDates: unpaidDateStrings,
        adjustedDueDates: mSummary.adjustedDueDates,
        message,
        waUrl
      });
    });

    return items.sort((a, b) => a.member.sl - b.member.sl);
  }, [members, getMemberFinancials, selectedMonthKey]);

  const monthFilterCounts = useMemo(() => {
    return {
      all: allMonthSmsItems.length,
      due_or_adjusted: allMonthSmsItems.filter(
        (i) => i.dueAmount > 0 || i.adjustedDueDates.length > 0
      ).length,
      due_only: allMonthSmsItems.filter((i) => i.dueAmount > 0).length,
      adjusted_only: allMonthSmsItems.filter((i) => i.adjustedDueDates.length > 0).length
    };
  }, [allMonthSmsItems]);

  const filteredMonthEndItems = useMemo(() => {
    if (monthFilter === 'due_only') {
      return allMonthSmsItems.filter((i) => i.dueAmount > 0);
    }
    if (monthFilter === 'adjusted_only') {
      return allMonthSmsItems.filter((i) => i.adjustedDueDates.length > 0);
    }
    if (monthFilter === 'due_or_adjusted') {
      const list = allMonthSmsItems.filter(
        (i) => i.dueAmount > 0 || i.adjustedDueDates.length > 0
      );
      return list.length > 0 ? list : allMonthSmsItems;
    }
    return allMonthSmsItems;
  }, [allMonthSmsItems, monthFilter]);

  const activeItems = mode === 'month_end' ? filteredMonthEndItems : dailySmsItems;

  if (!isOpen) return null;

  const sentCount = activeItems.filter((i) => sentMap[`${mode}__${sentScopeKey}__${i.member.id}`]).length;

  const handleCopySingle = (memberId: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(memberId);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleCopyAllMessages = () => {
    const combined = activeItems
      .map(
        (item, idx) =>
          `[${idx + 1}] #${item.member.sl} ${item.member.nameBn} (${item.member.phone || 'নম্বর নেই'}):\n${item.message}`
      )
      .join('\n\n------------------------\n\n');
    navigator.clipboard?.writeText(combined);
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/75 backdrop-blur-xs no-print">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col overflow-hidden text-slate-900">
        {/* Modal Header */}
        <div className="bg-emerald-900 text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-800 border border-emerald-700 flex items-center justify-center shrink-0">
              <MessageSquare className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <h3 className="font-extrabold text-sm sm:text-base truncate">
                WhatsApp বকেয়া ও মাসিক সামারি SMS
              </h3>
              <p className="text-[11px] text-emerald-200 flex items-center gap-1.5 mt-0.5">
                <Calendar className="w-3 h-3 shrink-0" />
                <span>{formatBanglaDateWithDay(targetDate)}</span>
                {isMonthEnd && (
                  <span className="text-amber-300 font-bold">· মাসের শেষ দিন</span>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-emerald-200 hover:text-white hover:bg-emerald-800 transition cursor-pointer"
            aria-label="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher (Daily Due vs Monthly Summary + Adjustment Details) */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5 shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="inline-flex bg-white p-1 rounded-xl border border-slate-200 text-xs font-bold">
              <button
                type="button"
                onClick={() => setMode('daily')}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                  mode === 'daily'
                    ? 'bg-emerald-700 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                দৈনিক বকেয়া ({toBanglaDigits(dailySmsItems.length)} জন)
              </button>
              <button
                type="button"
                onClick={() => setMode('month_end')}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                  mode === 'month_end'
                    ? 'bg-amber-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                মাসিক সামারি + সমন্বয় ({toBanglaDigits(allMonthSmsItems.length)} জন)
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-600 font-semibold tabular-nums">
                পাঠানো হয়েছে: <strong className="text-emerald-800">{toBanglaDigits(sentCount)}</strong>/{toBanglaDigits(activeItems.length)}
              </span>
              {activeItems.length > 0 && (
                <button
                  type="button"
                  onClick={handleCopyAllMessages}
                  className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 rounded-lg font-bold flex items-center gap-1 cursor-pointer transition"
                >
                  {copiedAll ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedAll ? 'সব কপি হয়েছে' : 'সব SMS কপি'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Month Selector & Sub-filter for Monthly Summary Mode */}
          {mode === 'month_end' && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-slate-600">মাস:</span>
                <select
                  value={selectedMonthKey}
                  onChange={(e) => setSelectedMonthKey(e.target.value)}
                  className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-extrabold text-slate-800"
                >
                  {availableMonthKeys.map((mKey) => (
                    <option key={mKey} value={mKey}>
                      {formatBanglaMonthYear(mKey)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-1 text-[11px] font-bold">
                {(
                  [
                    { id: 'due_or_adjusted', label: `বকেয়া/সমন্বয় (${toBanglaDigits(monthFilterCounts.due_or_adjusted)})` },
                    { id: 'adjusted_only', label: `বাড়তি জমায় সমন্বয় (${toBanglaDigits(monthFilterCounts.adjusted_only)})` },
                    { id: 'due_only', label: `শুধু বকেয়া (${toBanglaDigits(monthFilterCounts.due_only)})` },
                    { id: 'all', label: `সব সদস্য (${toBanglaDigits(monthFilterCounts.all)})` }
                  ] as Array<{ id: MonthSummaryFilter; label: string }>
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setMonthFilter(f.id)}
                    className={`px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                      monthFilter === f.id
                        ? 'bg-emerald-700 border-emerald-700 text-white'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Content List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {mode === 'month_end' && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 font-medium">
              <strong>{formatBanglaMonthYear(selectedMonthKey)} মাসের সামারি SMS:</strong> কোনো সদস্য বাড়তি জমা দিয়ে থাকলে তা দিয়ে কোন কোন দিনের বকেয়া সমন্বয় করা হয়েছে এবং কী পরিমাণ বকেয়া রয়েছে তার পূর্ণাঙ্গ বিবরণ প্রতিটি SMS-এ যুক্ত রয়েছে।
            </div>
          )}

          {activeItems.length === 0 ? (
            <div className="p-10 text-center space-y-2 bg-emerald-50/50 rounded-2xl border border-emerald-200">
              <CheckCircle2 className="w-9 h-9 text-emerald-600 mx-auto" />
              <h4 className="font-extrabold text-sm text-emerald-950">
                {mode === 'month_end'
                  ? `${formatBanglaMonthYear(selectedMonthKey)} মাসে এই ফিল্টারে কোনো সদস্য পাওয়া যায়নি`
                  : 'আজকের সকল সদস্যের কিস্তি পরিশোধিত হয়েছে!'}
              </h4>
              <p className="text-xs text-slate-600">
                {mode === 'month_end'
                  ? 'উপরের "সব সদস্য" ফিল্টার নির্বাচন করে সবার মাসিক সামারি দেখতে পারবেন।'
                  : 'বর্তমানে WhatsApp-এ বকেয়া SMS পাঠানোর প্রয়োজন নেই।'}
              </p>
            </div>
          ) : (
            activeItems.map((item) => {
              const isSent = Boolean(sentMap[`${mode}__${sentScopeKey}__${item.member.id}`]);
              const isPreviewOpen = previewMemberId === item.member.id;
              return (
                <div
                  key={item.member.id}
                  className={`p-4 rounded-2xl border transition space-y-2.5 ${
                    isSent
                      ? 'bg-emerald-50/40 border-emerald-200'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold text-slate-500 tabular-nums">
                          #{item.member.sl}
                        </span>
                        <span className="font-extrabold text-sm text-slate-900">
                          {item.member.nameBn}
                        </span>
                        {isSent && (
                          <span className="text-[11px] font-bold text-emerald-700 inline-flex items-center gap-0.5">
                            <Check className="w-3 h-3" /> পাঠানো হয়েছে
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 font-mono mt-0.5 flex items-center gap-2 flex-wrap">
                        <span>{item.member.phone || 'মোবাইল নম্বর নেই'}</span>
                        <span>·</span>
                        {mode === 'month_end' && (
                          <>
                            <span className="font-sans font-bold text-emerald-800 tabular-nums">
                              জমা: ৳{item.paidAmount.toLocaleString('bn-BD')}
                            </span>
                            <span>·</span>
                          </>
                        )}
                        <span
                          className={`font-sans font-bold tabular-nums ${
                            item.dueAmount > 0 ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {item.dueAmount > 0
                            ? `বকেয়া: ৳${item.dueAmount.toLocaleString('bn-BD')}`
                            : 'মাসের বকেয়া: ৳০'}
                        </span>
                      </div>

                      {mode === 'month_end' && item.adjustedDueDates.length > 0 && (
                        <div className="text-[11px] text-teal-900 bg-teal-50 border border-teal-200 rounded-lg px-2.5 py-1.5 mt-1.5">
                          <span className="font-extrabold">
                            বাড়তি জমায় বকেয়া সমন্বয় ({toBanglaDigits(item.adjustedDueDates.length)} দিন):{' '}
                          </span>
                          <span>
                            {item.adjustedDueDates.map(formatDueAdjustmentSummaryText).join('; ')}
                          </span>
                        </div>
                      )}

                      {mode === 'month_end' && item.unpaidDates.length > 0 && (
                        <div className="text-[11px] text-slate-600 mt-1">
                          <span className="font-bold text-rose-800">
                            অবশিষ্ট বকেয়া তারিখ ({toBanglaDigits(item.unpaidDates.length)} দিন):{' '}
                          </span>
                          <span>{item.unpaidDates.map(formatShortBanglaDayMonth).join(', ')}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewMemberId(isPreviewOpen ? null : item.member.id)
                        }
                        className="min-h-[38px] px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition"
                        title="SMS লেখা দেখুন"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{isPreviewOpen ? 'লুকান' : 'দেখুন'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopySingle(item.member.id, item.message)}
                        className="min-h-[38px] px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition"
                      >
                        {copiedKey === item.member.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                            <span>কপি হয়েছে</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>কপি</span>
                          </>
                        )}
                      </button>

                      {item.waUrl ? (
                        <a
                          href={item.waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => markAsSent(item.member.id)}
                          className="min-h-[38px] px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs transition"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>WhatsApp-এ পাঠান</span>
                          <ExternalLink className="w-3 h-3 opacity-80" />
                        </a>
                      ) : (
                        <span className="min-h-[38px] px-3 py-1.5 bg-slate-100 text-slate-400 rounded-xl text-[11px] font-bold inline-flex items-center gap-1">
                          <PhoneOff className="w-3.5 h-3.5" />
                          <span>নম্বর নেই</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {isPreviewOpen && (
                    <pre className="whitespace-pre-wrap font-sans text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-xl p-3 leading-relaxed">
                      {item.message}
                    </pre>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
