import React, { useState, useMemo } from 'react';
import { useSomiti } from '../../context/SomitiContext';
import { formatBanglaDateWithDay } from '../../utils/dateUtils';
import { WhatsAppDuesModal } from './WhatsAppDuesModal';
import { 
  AlertCircle, 
  CheckCircle2, 
  Phone, 
  Search, 
  ChevronDown, 
  ChevronUp, 
  Calendar,
  CalendarOff,
  Store,
  ExternalLink,
  MessageCircle
} from 'lucide-react';

interface DuesSidebarWidgetProps {
  onSelectMember?: (memberId: string) => void;
  className?: string;
  isPublic?: boolean;
  allowDateChange?: boolean;
  onOpenLogin?: () => void;
}

export const DuesSidebarWidget: React.FC<DuesSidebarWidgetProps> = ({ 
  onSelectMember, 
  className = '',
  isPublic = false,
  allowDateChange = true,
  onOpenLogin
}) => {
  const { getTodayUnpaidMembers, selectedDate, setSelectedDate, members, offDays } = useSomiti();
  const [searchTerm, setSearchTerm] = useState('');
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false);
  const currentOffDay = offDays[selectedDate];

  // Get unpaid members for selected date
  const unpaidList = useMemo(() => {
    return getTodayUnpaidMembers(selectedDate);
  }, [getTodayUnpaidMembers, selectedDate, members, offDays]);

  // Filter based on search input
  const filteredUnpaid = useMemo(() => {
    if (!searchTerm.trim()) return unpaidList;
    const term = searchTerm.toLowerCase();
    return unpaidList.filter(item => 
      item.member.nameBn.toLowerCase().includes(term) ||
      item.member.shopNameBn.toLowerCase().includes(term) ||
      item.member.id.toLowerCase().includes(term) ||
      item.member.phone.includes(term)
    );
  }, [unpaidList, searchTerm]);

  // Total due sum
  const totalDueSum = useMemo(() => {
    return unpaidList.reduce((sum, item) => sum + item.due, 0);
  }, [unpaidList]);

  return (
    <aside className={`bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden text-slate-800 ${className}`}>
      {/* Widget Header - Static, Non-moving */}
      <div className="bg-slate-900 text-white p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 bg-white/10 rounded-lg text-rose-400">
              <AlertCircle className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display-bn font-bold text-sm sm:text-base leading-tight text-white">
                দৈনিক বকেয়া তালিকা
              </h3>
              <div className="text-[11px] text-slate-300 flex items-center gap-1.5 mt-0.5 flex-wrap">
                <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                <span>{formatBanglaDateWithDay(selectedDate)}</span>
                {allowDateChange && (
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="ml-1 bg-slate-800 border border-slate-700 rounded px-1.5 py-0 text-[10px] text-slate-200 font-medium focus:outline-none cursor-pointer"
                    title="তারিখ পরিবর্তন করে বকেয়া দেখুন"
                  />
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="font-mono-num text-xs font-bold text-amber-300">
              {unpaidList.length} জন
            </span>
            <button
              type="button"
              onClick={() => setIsCollapsed(!isCollapsed)}
              className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition cursor-pointer"
              title={isCollapsed ? 'তালিকাসমূহ দেখুন' : 'তালিকা ছোট করুন'}
            >
              {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Quick summary line */}
        {!isCollapsed && unpaidList.length > 0 && (
          <div className="mt-3 pt-2.5 border-t border-white/10 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-300">আজকের সর্বমোট বকেয়া:</span>
              <span className="font-mono-num font-bold text-amber-300 text-sm">
                ৳{totalDueSum.toLocaleString('bn-BD')}
              </span>
            </div>
            {!isPublic && (
              <button
                type="button"
                onClick={() => setShowWhatsAppModal(true)}
                className="w-full min-h-[38px] py-1.5 px-3 bg-[#064e3b] hover:bg-[#043b2c] text-white font-semibold text-xs rounded-xl flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>WhatsApp বকেয়া SMS পাঠান</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Widget Body */}
      {!isCollapsed && (
        <div className="p-3 space-y-3">
          {/* Quick Search if more than 3 members */}
          {unpaidList.length > 3 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="বকেয়া সদস্য খুঁজুন..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full min-h-[38px] pl-8 pr-2.5 py-1.5 bg-stone-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#064e3b]"
              />
            </div>
          )}

          {/* Off-day, Unpaid List or Congratulations */}
          {currentOffDay ? (
            <div className="p-6 text-center space-y-2 bg-rose-50/70 border border-rose-200 rounded-xl">
              <div className="inline-flex p-2 bg-rose-100 text-rose-700 rounded-full">
                <CalendarOff className="w-6 h-6" />
              </div>
              <h4 className="font-bold text-xs sm:text-sm text-rose-950">
                আজ কালেকশন বন্ধ (ছুটি)
              </h4>
              <p className="text-[11px] text-rose-800">
                {currentOffDay.reason}
              </p>
            </div>
          ) : unpaidList.length === 0 ? (
            <div className="p-6 text-center space-y-2 bg-emerald-50/60 border border-emerald-200 rounded-xl">
              <div className="inline-flex p-2 bg-emerald-100 text-[#064e3b] rounded-full">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h4 className="font-bold text-xs sm:text-sm text-emerald-950">
                সম্পূর্ণ পরিশোধিত
              </h4>
              <p className="text-[11px] text-emerald-800">
                আজকের নির্ধারিত সকল সদস্যের সঞ্চয় কিস্তি পূর্ণাঙ্গ আদায় হয়েছে।
              </p>
            </div>
          ) : filteredUnpaid.length === 0 ? (
            <div className="p-4 text-center text-xs text-slate-500">
              অনুসন্ধানে কোনো সদস্য মেলেনি।
            </div>
          ) : (
            <div className="max-h-[460px] overflow-y-auto pr-1 divide-y divide-slate-100">
              {filteredUnpaid.map((item) => {
                const { member, expected, paid, due } = item;
                return (
                  <div
                    key={member.id}
                    className="py-2.5 px-2 flex flex-col gap-1.5 hover:bg-stone-50/80 rounded-xl transition"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono-num text-[11px] font-semibold text-slate-400 shrink-0">
                            #{member.sl}
                          </span>
                          <span className="font-bold text-xs text-slate-900 truncate">
                            {member.nameBn}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 text-[11px] text-slate-500 mt-0.5 truncate">
                          <Store className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate">{member.shopNameBn || `সদস্য #${member.sl}`}</span>
                        </div>
                      </div>

                      {/* Unboxed Tabular Due Figure */}
                      <div className="text-right shrink-0">
                        <span className="font-mono-num block font-bold text-xs text-rose-700">
                          ৳{due.toLocaleString('bn-BD')} বকেয়া
                        </span>
                        {paid > 0 && (
                          <span className="block text-[10px] text-[#064e3b] font-medium mt-0.5">
                            জমা: ৳{paid.toLocaleString('bn-BD')}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Member Quick Actions */}
                    <div className="flex items-center justify-between text-[11px] pt-1 text-slate-500">
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] text-slate-400">টার্গেট:</span>
                        <strong className="font-mono-num text-slate-700 font-semibold">
                          ৳{expected}
                        </strong>
                      </div>

                      <div className="flex items-center gap-3">
                        {member.phone && (
                          <a
                            href={`tel:${member.phone}`}
                            className="inline-flex items-center gap-1 min-h-[32px] text-[#064e3b] hover:underline font-medium transition"
                            title="কল করুন"
                          >
                            <Phone className="w-3 h-3" />
                            <span>কল</span>
                          </a>
                        )}

                        {isPublic ? (
                          <button
                            type="button"
                            onClick={() => (onOpenLogin ? onOpenLogin() : onSelectMember && onSelectMember(member.id))}
                            className="inline-flex items-center gap-1 min-h-[32px] text-slate-700 hover:text-[#064e3b] hover:underline font-semibold transition cursor-pointer"
                            title="পাসবুক দেখতে লগইন করুন"
                          >
                            <span>পাসবুক</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        ) : (
                          onSelectMember && (
                            <button
                              type="button"
                              onClick={() => onSelectMember(member.id)}
                              className="inline-flex items-center gap-1 min-h-[32px] text-slate-700 hover:text-[#064e3b] hover:underline font-semibold transition cursor-pointer"
                              title="পাসবুক স্টেটমেন্ট দেখুন"
                            >
                              <span>পাসবুক</span>
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Footer note */}
          <div className="pt-2 border-t border-slate-100 text-[10px] text-slate-400 text-center">
            * কালেকশন ম্যান টাকা এন্ট্রি করলে এই তালিকা স্বয়ংক্রিয়ভাবে আপডেট হবে।
          </div>
        </div>
      )}
      {showWhatsAppModal && (
        <WhatsAppDuesModal
          targetDate={selectedDate}
          onClose={() => setShowWhatsAppModal(false)}
        />
      )}
    </aside>
  );
};
