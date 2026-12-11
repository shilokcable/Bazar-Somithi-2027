import React, { useMemo, useState } from 'react';
import { useSomiti } from '../../context/SomitiContext';
import { addDaysISO, formatBanglaDateWithDay, toBanglaDigits } from '../../utils/dateUtils';
import { ArrowLeft, Calendar, Printer } from 'lucide-react';

interface ManualCollectionPrintSheetProps {
  onClose: () => void;
  initialStartDate?: string;
}

export const ManualCollectionPrintSheet: React.FC<ManualCollectionPrintSheetProps> = ({
  onClose,
  initialStartDate,
}) => {
  const { members, selectedDate } = useSomiti();
  const [startDate, setStartDate] = useState<string>(initialStartDate || selectedDate);
  const [blankDates, setBlankDates] = useState<boolean>(false);
  const [rowsPerPageMode, setRowsPerPageMode] = useState<'26' | 'all'>('26');

  const sortedMembers = useMemo(
    () => members.slice().sort((a, b) => a.sl - b.sl),
    [members]
  );

  const pages = useMemo(() => {
    if (rowsPerPageMode === 'all' || sortedMembers.length <= 28) {
      return [sortedMembers];
    }
    const chunkSize = Math.ceil(sortedMembers.length / Math.ceil(sortedMembers.length / 26));
    const result: (typeof sortedMembers)[] = [];
    for (let i = 0; i < sortedMembers.length; i += chunkSize) {
      result.push(sortedMembers.slice(i, i + chunkSize));
    }
    return result;
  }, [sortedMembers, rowsPerPageMode]);

  const threeDays = useMemo(() => {
    return [0, 1, 2].map((offset) => {
      const iso = addDaysISO(startDate, offset);
      return {
        dayNum: offset + 1,
        label: offset === 0 ? '১ম দিন' : offset === 1 ? '২য় দিন' : '৩য় দিন',
        iso,
        banglaDate: formatBanglaDateWithDay(iso),
      };
    });
  }, [startDate]);

  return (
    <div className="space-y-4">
      {/* Dynamic Landscape A4 print rule active only while this sheet is open */}
      <style>{`
        @media print {
          @page {
            size: A4 landscape;
            margin: 6mm;
          }
          body, html {
            background: #ffffff !important;
          }
          .print-area {
            padding: 0 !important;
            margin: 0 !important;
            width: 100% !important;
          }
          .manual-sheet-page {
            box-shadow: none !important;
            border: none !important;
            padding: 0 !important;
            margin: 0 !important;
          }
        }
      `}</style>

      {/* NO-PRINT CONTROL BAR */}
      <div className="no-print bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>ফিরে যান</span>
          </button>

          <div>
            <h2 className="text-sm sm:text-base font-black text-slate-900">
              ৩ দিনের ম্যানুয়াল কালেকশন শিট (A4 Landscape)
            </h2>
            <p className="text-[11px] text-slate-500 font-semibold">
              হাতে হিসাব লিখার জন্য ৩ কলাম (ক্রঃ | সদস্যের নাম | টাকা) — প্রিন্ট করে পরে ছবি তুলে AI দিয়ে অটো এন্ট্রি করা যাবে।
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!blankDates && (
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-xl text-xs">
              <Calendar className="w-3.5 h-3.5 text-emerald-700" />
              <span className="font-bold text-slate-600">১ম দিন:</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="bg-transparent font-extrabold text-slate-900 focus:outline-none cursor-pointer"
              />
            </div>
          )}

          <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={blankDates}
              onChange={(e) => setBlankDates(e.target.checked)}
              className="rounded accent-emerald-700"
            />
            <span>তারিখ ফাঁকা রাখুন</span>
          </label>

          <select
            value={rowsPerPageMode}
            onChange={(e) => setRowsPerPageMode(e.target.value as '26' | 'all')}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
          >
            <option value="26">২৬ জন/পৃষ্ঠা (বড় ও পরিষ্কার ঘর)</option>
            <option value="all">সকল সদস্য (১ পৃষ্ঠায় কম্প্যাক্ট)</option>
          </select>

          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[40px] px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs sm:text-sm rounded-xl shadow-sm flex items-center gap-1.5 cursor-pointer transition active:scale-95"
          >
            <Printer className="w-4 h-4" />
            <span>প্রিন্ট / PDF (A4 Landscape)</span>
          </button>
        </div>
      </div>

      {/* PRINTABLE A4 LANDSCAPE SHEETS */}
      <div className="print-area overflow-x-auto pb-4">
        <div className="space-y-6 min-w-[960px]">
          {pages.map((pageMembers, pageIdx) => {
            const isLastPage = pageIdx === pages.length - 1;
            const isCompact = rowsPerPageMode === 'all' && pageMembers.length > 35;

            return (
              <div
                key={pageIdx}
                className={`manual-sheet-page bg-white border border-slate-300 shadow-sm p-3 sm:p-4 text-slate-950 ${
                  !isLastPage ? 'page-break' : ''
                }`}
              >
                {/* Sheet Top Header */}
                <div className="flex items-center justify-between border-b-2 border-slate-900 pb-1.5 mb-2.5">
                  <div>
                    <h3 className="text-sm font-black tracking-tight text-slate-950">
                      শিলক বাজার ব্যবসায়ী সমিতি-২০২৭ · দৈনিক ম্যানুয়াল কালেকশন শিট (৩ দিন)
                    </h3>
                  </div>
                  <div className="text-[11px] font-bold text-slate-700">
                    পৃষ্ঠা: {toBanglaDigits(pageIdx + 1)} / {toBanglaDigits(pages.length)} · ক্রঃ{' '}
                    {toBanglaDigits(pageMembers[0]?.sl || 1)}–
                    {toBanglaDigits(pageMembers[pageMembers.length - 1]?.sl || pageMembers.length)}
                  </div>
                </div>

                {/* 3 SIDE-BY-SIDE DAY BLOCKS ACROSS A4 LANDSCAPE */}
                <div className="grid grid-cols-3 gap-3">
                  {threeDays.map((day, dIdx) => (
                    <div
                      key={day.dayNum}
                      className={`flex flex-col ${
                        dIdx < 2 ? 'pr-3 border-r border-dashed border-slate-400' : ''
                      }`}
                    >
                      {/* Day Header Box */}
                      <div className="bg-slate-100 border border-slate-800 px-2 py-1 mb-1 flex items-center justify-between">
                        <span className="text-[11px] font-black text-slate-950">
                          {day.label}
                        </span>
                        <span className="text-[10.5px] font-bold text-slate-900">
                          {blankDates ? 'তারিখ: ____/____/২০২__' : day.banglaDate}
                        </span>
                      </div>

                      {/* Strict 3-Column Table: ক্রঃ | সদস্যের নাম | টাকা */}
                      <table className="w-full border-collapse border border-slate-800 text-slate-950">
                        <thead>
                          <tr className="bg-slate-200/80">
                            <th className="border border-slate-800 px-1 py-1 text-center text-[10px] font-black w-7">
                              ক্রঃ
                            </th>
                            <th className="border border-slate-800 px-1.5 py-1 text-left text-[10px] font-black">
                              সদস্যের নাম
                            </th>
                            <th className="border border-slate-800 px-1.5 py-1 text-right text-[10px] font-black w-[66px]">
                              টাকা
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {pageMembers.map((member) => (
                            <tr key={`${day.dayNum}-${member.id}`} className="bg-white">
                              <td
                                className={`border border-slate-700 px-1 text-center font-mono font-bold tabular-nums ${
                                  isCompact ? 'py-[1.5px] text-[9px]' : 'py-[3px] text-[10.5px]'
                                }`}
                              >
                                {member.sl}
                              </td>
                              <td
                                className={`border border-slate-700 px-1.5 font-bold truncate max-w-[165px] ${
                                  isCompact ? 'py-[1.5px] text-[9.5px]' : 'py-[3px] text-[10.5px]'
                                }`}
                              >
                                {member.nameBn}
                              </td>
                              <td
                                className={`border border-slate-700 px-1.5 text-right bg-white ${
                                  isCompact ? 'py-[1.5px]' : 'py-[3px]'
                                }`}
                              >
                                {/* Empty writing box for manual amount entry */}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="bg-slate-100 font-black">
                            <td
                              colSpan={2}
                              className="border border-slate-800 px-1.5 py-1.5 text-right text-[10.5px]"
                            >
                              মোট আদায় (৳):
                            </td>
                            <td className="border border-slate-800 px-1.5 py-1.5 bg-white" />
                          </tr>
                        </tfoot>
                      </table>

                      <div className="mt-1 flex items-center justify-between text-[9px] font-semibold text-slate-600 px-0.5">
                        <span>বকেয়া থাকলে ঘর ফাঁকা রাখুন</span>
                        <span>স্বাক্ষর: __________</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
