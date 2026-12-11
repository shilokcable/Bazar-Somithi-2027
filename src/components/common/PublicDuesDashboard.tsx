import React, { useState, useMemo } from 'react';
import { useSomiti } from '../../context/SomitiContext';
import {
  formatBanglaDateWithDay,
  getNextDay5PMCutoff,
  toBanglaDigits,
  formatLocalDateISO
} from '../../utils/dateUtils';
import { formatShortBanglaDayMonth } from '../../utils/whatsappUtils';
import {
  AlertCircle,
  CheckCircle2,
  Phone,
  Search,
  Store,
  ExternalLink,
  CalendarOff,
  Calendar
} from 'lucide-react';

interface PublicDuesDashboardProps {
  onOpenLogin: () => void;
  onSelectMember?: (memberId: string) => void;
  variant?: 'full' | 'column';
}

export const PublicDuesDashboard: React.FC<PublicDuesDashboardProps> = ({
  onOpenLogin,
  onSelectMember,
  variant = 'full'
}) => {
  const {
    members,
    collections,
    getMemberFinancials,
    getTodayUnpaidMembers,
    selectedDate,
    totalMembersCount,
    offDays,
    finalSubmission,
    notices
  } = useSomiti();

  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState<'cumulative' | 'daily'>('cumulative');

  const todayISO = useMemo(() => formatLocalDateISO(new Date()), []);
  const todayOffDay = offDays[todayISO] || offDays[selectedDate];

  const submittedDate = finalSubmission?.submittedDate || '';
  const hasFinalSubmission = Boolean(submittedDate && !offDays[submittedDate]);
  const isWithin5PMWindow = useMemo(() => {
    if (!hasFinalSubmission || !submittedDate) return false;
    const cutoff = getNextDay5PMCutoff(submittedDate);
    return Date.now() <= cutoff.getTime();
  }, [hasFinalSubmission, submittedDate]);

  const latestDailyList = useMemo(() => {
    if (!isWithin5PMWindow || !submittedDate) return [];
    return getTodayUnpaidMembers(submittedDate);
  }, [isWithin5PMWindow, submittedDate, getTodayUnpaidMembers, members, collections, offDays]);

  const cumulativeDuesList = useMemo(() => {
    return members
      .filter((m) => m.status === 'active')
      .map((member) => {
        const fin = getMemberFinancials(member.id);
        if (!fin || fin.currentDues <= 0) return null;
        const sortedUnpaidDates = [...fin.unpaidDates].sort((a, b) => a.localeCompare(b));
        return {
          member,
          currentDues: fin.currentDues,
          unpaidDaysCount: sortedUnpaidDates.length || fin.unpaidDaysCount,
          unpaidDates: sortedUnpaidDates
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => a.member.sl - b.member.sl);
  }, [members, collections, offDays, selectedDate, getMemberFinancials]);

  const filteredCumulative = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return cumulativeDuesList;
    return cumulativeDuesList.filter(
      (item) =>
        item.member.nameBn.toLowerCase().includes(q) ||
        item.member.shopNameBn.toLowerCase().includes(q) ||
        item.member.id.toLowerCase().includes(q) ||
        item.member.phone.includes(q) ||
        String(item.member.sl) === q
    );
  }, [cumulativeDuesList, searchTerm]);

  const filteredDaily = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return latestDailyList;
    return latestDailyList.filter(
      (item) =>
        item.member.nameBn.toLowerCase().includes(q) ||
        item.member.shopNameBn.toLowerCase().includes(q) ||
        item.member.id.toLowerCase().includes(q) ||
        item.member.phone.includes(q) ||
        String(item.member.sl) === q
    );
  }, [latestDailyList, searchTerm]);

  const totalCumulativeDueSum = useMemo(
    () => cumulativeDuesList.reduce((sum, item) => sum + item.currentDues, 0),
    [cumulativeDuesList]
  );

  const totalDailyDueSum = useMemo(
    () => latestDailyList.reduce((sum, item) => sum + item.due, 0),
    [latestDailyList]
  );

  if (notices.showDuesNotice === false) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-2">
        <AlertCircle className="w-6 h-6 text-slate-400 mx-auto" />
        <p className="text-xs font-bold text-slate-600">
          বর্তমানে মূল পেজে বকেয়া তালিকা প্রদর্শন বন্ধ রয়েছে। নিজস্ব হিসাব দেখতে লগইন করুন।
        </p>
      </div>
    );
  }

  const isColumnMode = variant === 'column';

  return (
    <div className="space-y-3 tabular-nums">
      {todayOffDay && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 flex items-center gap-3">
          <div className="p-2 bg-rose-100 rounded-xl text-rose-700 shrink-0">
            <CalendarOff className="w-4 h-4" />
          </div>
          <div className="text-xs">
            <p className="font-extrabold text-rose-950">
              {formatBanglaDateWithDay(todayOffDay.date)} — কালেকশন ছুটি
            </p>
            <p className="text-rose-800 mt-0.5">{todayOffDay.reason}</p>
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Executive Slate Header Strip */}
        <div className="bg-slate-900 text-white p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <h2 className="font-display-bn text-base sm:text-lg font-bold tracking-tight text-white">
                  তারিখসহ বকেয়া তালিকা
                </h2>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-300">
                হালনাগাদ: {formatBanglaDateWithDay(selectedDate)}
              </p>
            </div>

            <div className="text-right shrink-0">
              <span className="text-[10px] text-slate-400 block font-semibold">মোট চলমান বকেয়া</span>
              <span className="font-mono-num text-base sm:text-lg font-bold text-amber-300">
                ৳{totalCumulativeDueSum.toLocaleString('bn-BD')}
              </span>
            </div>
          </div>

          <div className="mt-3 pt-3 border-t border-white/10 flex items-center justify-between text-xs text-slate-300">
            <span>
              বকেয়া সদস্য:{' '}
              <strong className="font-mono-num text-white">
                {toBanglaDigits(cumulativeDuesList.length)} জন
              </strong>{' '}
              (মোট {toBanglaDigits(totalMembersCount)})
            </span>
            {isWithin5PMWindow && submittedDate && (
              <span className="text-[11px] text-amber-300 font-semibold">
                ফাইনাল সাবমিট: {formatShortBanglaDayMonth(submittedDate)}
              </span>
            )}
          </div>
        </div>

        {/* Search & View Filter */}
        <div className="p-3.5 bg-stone-50/70 border-b border-slate-200 space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="নাম, দোকান বা ক্রমিক নং দিয়ে খুঁজুন..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full min-h-[40px] pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#064e3b]"
            />
          </div>

          {isWithin5PMWindow && latestDailyList.length > 0 && (
            <div className="grid grid-cols-2 gap-1 p-1 bg-white rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => setViewMode('cumulative')}
                className={`min-h-[38px] py-1.5 px-2 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  viewMode === 'cumulative'
                    ? 'bg-[#064e3b] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                তারিখসহ মোট ({toBanglaDigits(cumulativeDuesList.length)})
              </button>
              <button
                type="button"
                onClick={() => setViewMode('daily')}
                className={`min-h-[38px] py-1.5 px-2 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  viewMode === 'daily'
                    ? 'bg-[#064e3b] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                সর্বশেষ দিন ({toBanglaDigits(latestDailyList.length)})
              </button>
            </div>
          )}
        </div>

        {/* List Area */}
        <div className={isColumnMode ? 'max-h-[600px] overflow-y-auto divide-y divide-slate-100' : 'divide-y divide-slate-100'}>
          {viewMode === 'daily' && isWithin5PMWindow ? (
            filteredDaily.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 font-medium">
                {latestDailyList.length === 0
                  ? `${formatBanglaDateWithDay(submittedDate)} তারিখে কোনো বকেয়া নেই।`
                  : 'অনুসন্ধানে কোনো বকেয়া সদস্য মেলেনি।'}
              </div>
            ) : (
              <>
                <div className="px-4 py-2.5 bg-amber-50/70 border-b border-amber-200/70 text-xs text-amber-950 font-semibold flex items-center justify-between">
                  <span>{formatBanglaDateWithDay(submittedDate)}</span>
                  <span className="font-mono-num font-bold">
                    ৳{totalDailyDueSum.toLocaleString('bn-BD')}
                  </span>
                </div>
                {filteredDaily.map(({ member, expected, paid, due }) => (
                  <div key={member.id} className="p-3.5 hover:bg-stone-50/80 transition space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm text-slate-900">
                          #{toBanglaDigits(member.sl)}. {member.nameBn}
                        </div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                          <span className="inline-flex items-center gap-1">
                            <Store className="w-3 h-3" />
                            {member.shopNameBn || `দোকান #${member.sl}`}
                          </span>
                          <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
                            <Calendar className="w-3 h-3" />
                            {formatShortBanglaDayMonth(submittedDate)}
                          </span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-mono-num block text-sm font-bold text-rose-700">
                          ৳{due.toLocaleString('bn-BD')}
                        </span>
                        <span className="block text-[10px] text-slate-500">
                          টার্গেট ৳{expected.toLocaleString('bn-BD')}
                          {paid > 0 ? ` · জমা ৳${paid.toLocaleString('bn-BD')}` : ''}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      {member.phone ? (
                        <a
                          href={`tel:${member.phone}`}
                          className="inline-flex items-center gap-1 min-h-[32px] text-[11px] font-semibold text-[#064e3b] hover:underline"
                        >
                          <Phone className="w-3 h-3" />
                          <span>{member.phone}</span>
                        </a>
                      ) : (
                        <span />
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (onSelectMember) onSelectMember(member.id);
                          onOpenLogin();
                        }}
                        className="inline-flex items-center gap-1 min-h-[32px] text-[11px] font-semibold text-slate-700 hover:text-[#064e3b] hover:underline cursor-pointer"
                      >
                        <span>পাসবুক দেখুন</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </>
            )
          ) : cumulativeDuesList.length === 0 ? (
            <div className="p-10 text-center space-y-2 bg-emerald-50/40">
              <CheckCircle2 className="w-8 h-8 text-[#064e3b] mx-auto" />
              <h3 className="text-sm font-bold text-emerald-950">
                কোনো সদস্যের কিস্তি বকেয়া নেই
              </h3>
              <p className="text-xs text-slate-600">
                সকল সক্রিয় সদস্যের দৈনিক সঞ্চয় কিস্তি পরিশোধিত রয়েছে।
              </p>
            </div>
          ) : filteredCumulative.length === 0 ? (
            <div className="p-8 text-center text-xs font-medium text-slate-500">
              অনুসন্ধানে কোনো বকেয়া সদস্য মেলেনি।
            </div>
          ) : (
            filteredCumulative.map(({ member, currentDues, unpaidDaysCount, unpaidDates }) => {
              const visibleDates = unpaidDates.slice(0, isColumnMode ? 4 : 6);
              const remainingCount = unpaidDates.length - visibleDates.length;

              return (
                <div key={member.id} className="p-3.5 hover:bg-stone-50/80 transition space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-900 truncate">
                        #{toBanglaDigits(member.sl)}. {member.nameBn}
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1.5 truncate mt-0.5">
                        <Store className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="truncate">{member.shopNameBn || `দোকান #${member.sl}`}</span>
                        <span>·</span>
                        <span>দৈনিক ৳{member.dailyTarget.toLocaleString('bn-BD')}</span>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="font-mono-num block font-bold text-sm text-rose-700">
                        ৳{currentDues.toLocaleString('bn-BD')}
                      </span>
                      <span className="block text-[11px] text-slate-500">
                        {toBanglaDigits(unpaidDaysCount)} দিন বাকি
                      </span>
                    </div>
                  </div>

                  {/* Unpaid Dates Display */}
                  {unpaidDates.length > 0 && (
                    <div className="text-[11px] text-rose-800 bg-rose-50/60 border border-rose-200/70 rounded-lg px-2.5 py-1.5">
                      <span className="font-semibold text-rose-950">বকেয়া তারিখ: </span>
                      <span>
                        {visibleDates.map(formatShortBanglaDayMonth).join(', ')}
                        {remainingCount > 0 ? ` (+আরও ${toBanglaDigits(remainingCount)} দিন)` : ''}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-0.5 text-[11px]">
                    {member.phone ? (
                      <a
                        href={`tel:${member.phone}`}
                        className="inline-flex items-center gap-1 min-h-[32px] font-semibold text-[#064e3b] hover:underline"
                      >
                        <Phone className="w-3 h-3" />
                        <span>{member.phone}</span>
                      </a>
                    ) : (
                      <span />
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        if (onSelectMember) onSelectMember(member.id);
                        onOpenLogin();
                      }}
                      className="inline-flex items-center gap-1 min-h-[32px] font-semibold text-slate-700 hover:text-[#064e3b] hover:underline cursor-pointer"
                    >
                      <span>লগইন করে পাসবুক</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
