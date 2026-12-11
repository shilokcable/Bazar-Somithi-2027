import React, { useMemo, useState } from 'react';
import { useSomiti } from '../../context/SomitiContext';
import { formatBanglaDate, formatBanglaDateWithDay, toBanglaDigits } from '../../utils/dateUtils';
import { formatShortBanglaDayMonth } from '../../utils/whatsappUtils';
import somitiTrustEmblem from '../../assets/images/traditional_matir_bank_logo_1796993199212.jpg';
import { Printer, ArrowLeft } from 'lucide-react';

interface PrintableStatementProps {
  memberId: string;
  onBack?: () => void;
  isAdminView?: boolean;
}

interface BankLedgerEntry {
  key: string;
  date: string;
  sortOrder: number;
  reference: string;
  description: string;
  debit: number;
  credit: number;
  runningDeposit: number;
  runningLoan: number;
  runningNetBalance: number;
}

export const PrintableStatement: React.FC<PrintableStatementProps> = ({
  memberId,
  onBack,
  isAdminView = false
}) => {
  const { getMemberFinancials, selectedDate, selectedYear, loans } = useSomiti();
  const [showAllLedgerRows, setShowAllLedgerRows] = useState(false);

  const fin = getMemberFinancials(memberId);

  const memberLoans = useMemo(() => {
    return loans
      .filter((l) => l.memberId === memberId)
      .sort((a, b) => a.disbursedDate.localeCompare(b.disbursedDate));
  }, [loans, memberId]);

  // Chronological bank-style ledger merging deposits, loan disbursements, and loan repayments
  const bankLedger = useMemo<BankLedgerEntry[]>(() => {
    if (!fin) return [];

    type RawEvent = {
      key: string;
      date: string;
      sortOrder: number;
      reference: string;
      description: string;
      type: 'deposit' | 'loan_disbursement' | 'loan_repayment';
      amount: number;
    };

    const events: RawEvent[] = [];

    fin.history.forEach((c) => {
      events.push({
        key: `dep-${c.id}`,
        date: c.date,
        sortOrder: 1,
        reference: c.id,
        description:
          c.collectedAmount > c.targetAmount
            ? `দৈনিক সঞ্চয় ও বকেয়া সমন্বয় জমা (${c.collectorName})`
            : c.collectedAmount < c.targetAmount
            ? `আংশিক দৈনিক সঞ্চয় জমা (${c.collectorName})`
            : `দৈনিক সঞ্চয় কিস্তি জমা (${c.collectorName})`,
        type: 'deposit',
        amount: c.collectedAmount
      });
    });

    memberLoans.forEach((l) => {
      events.push({
        key: `loan-${l.id}`,
        date: l.disbursedDate,
        sortOrder: 2,
        reference: l.id,
        description: `০% সুদমুক্ত ঋণ গ্রহণ${l.notes ? ` (${l.notes})` : ''}`,
        type: 'loan_disbursement',
        amount: l.loanAmount
      });

      (l.repayments || []).forEach((r) => {
        events.push({
          key: `rep-${r.id}`,
          date: r.date,
          sortOrder: 3,
          reference: r.receiptNo || r.id,
          description: `ঋণ কিস্তি পরিশোধ (ঋণ: ${l.id})`,
          type: 'loan_repayment',
          amount: r.amount
        });
      });
    });

    events.sort((a, b) => {
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return a.key.localeCompare(b.key);
    });

    let runningDeposit = 0;
    let runningLoan = 0;

    return events.map((ev) => {
      let debit = 0;
      let credit = 0;

      if (ev.type === 'deposit') {
        credit = ev.amount;
        runningDeposit += ev.amount;
      } else if (ev.type === 'loan_disbursement') {
        debit = ev.amount;
        runningLoan += ev.amount;
      } else {
        credit = ev.amount;
        runningLoan = Math.max(0, runningLoan - ev.amount);
      }

      const runningNetBalance = runningDeposit - runningLoan;

      return {
        key: ev.key,
        date: ev.date,
        sortOrder: ev.sortOrder,
        reference: ev.reference,
        description: ev.description,
        debit,
        credit,
        runningDeposit,
        runningLoan,
        runningNetBalance
      };
    });
  }, [fin, memberLoans]);

  if (!fin) {
    return (
      <div className="p-8 text-center text-slate-500 font-bold">
        সদস্যের তথ্য পাওয়া যায়নি।
      </div>
    );
  }

  const { member } = fin;
  const hasAnyLoan = memberLoans.length > 0 || fin.totalLoanTaken > 0 || fin.activeLoanBalance > 0;
  const chronologicalMonths = [...fin.monthlySummaries].sort((a, b) =>
    a.monthKey.localeCompare(b.monthKey)
  );
  const chronologicalUnpaidDates = [...fin.unpaidDates].sort((a, b) => a.localeCompare(b));
  const displayedLedger = showAllLedgerRows ? bankLedger : bankLedger.slice(-40);

  return (
    <div className="space-y-4">
      {/* Top Bar (Screen only) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs no-print">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition cursor-pointer"
              aria-label="ফিরে যান"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <div>
            <h3 className="font-extrabold text-sm sm:text-base text-slate-900">
              {isAdminView ? 'এডমিন ভেরিফাইড ব্যাংকিং স্টেটমেন্ট' : 'সদস্য ব্যাংকিং হিসাব বিবরণী'}
            </h3>
            <p className="text-xs text-slate-500">
              {member.nameBn} ({member.id}) · জানুয়ারি–ডিসেম্বর {toBanglaDigits(selectedYear)}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          <span>প্রিন্ট / PDF সংরক্ষণ</span>
        </button>
      </div>

      {/* PRINTABLE BANKING ACCOUNT STATEMENT */}
      <div className="print-area bg-white p-6 sm:p-10 rounded-xl border border-slate-300 max-w-4xl mx-auto text-slate-900 space-y-6 tabular-nums">
        {/* Letterhead */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b-2 border-slate-900">
          <div className="flex items-center gap-3.5">
            <img
              src={somitiTrustEmblem}
              alt="শিলক বাজার ব্যবসায়ী সমিতি"
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-xl object-cover border border-amber-500/40 bg-[#064e3b] shrink-0"
            />
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-slate-950 tracking-tight">
                শিলক বাজার ব্যবসায়ী সমিতি-২০২৭
              </h1>
              <p className="text-xs text-slate-600 font-medium mt-0.5">
                শিলক বাজার, রাঙ্গুনিয়া, চট্টগ্রাম
              </p>
              <p className="text-[11px] font-bold text-emerald-800 mt-0.5">
                হিসাব বিবরণী (STATEMENT OF ACCOUNT)
              </p>
            </div>
          </div>

          <div className="sm:text-right text-xs space-y-0.5 bg-slate-50 px-3.5 py-2.5 rounded-lg border border-slate-200">
            <div>
              <span className="text-slate-500">বিবরণী নং: </span>
              <span className="font-mono font-bold text-slate-900">
                STMT-{selectedYear}-{member.id}
              </span>
            </div>
            <div>
              <span className="text-slate-500">সময়কাল: </span>
              <span className="font-bold text-slate-900">
                ০১ জানু – {formatBanglaDate(selectedDate)}
              </span>
            </div>
            <div>
              <span className="text-slate-500">হিসাবের ধরণ: </span>
              <span className="font-bold text-slate-900">দৈনিক সঞ্চয় ও ০% ঋণ</span>
            </div>
          </div>
        </div>

        {/* Account Holder Metadata Table */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs">
          <div className="space-y-1.5">
            <div className="flex justify-between gap-2 border-b border-slate-200/70 pb-1">
              <span className="text-slate-500">হিসাবধারীর নাম</span>
              <span className="font-extrabold text-slate-950">{member.nameBn}</span>
            </div>
            <div className="flex justify-between gap-2 border-b border-slate-200/70 pb-1">
              <span className="text-slate-500">প্রতিষ্ঠান / দোকান</span>
              <span className="font-bold text-slate-900">{member.shopNameBn}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">ঠিকানা / দোকান নং</span>
              <span className="font-medium text-slate-800">{member.shopNumber || '---'}</span>
            </div>
          </div>

          <div className="space-y-1.5 sm:border-l sm:border-slate-200 sm:pl-4">
            <div className="flex justify-between gap-2 border-b border-slate-200/70 pb-1">
              <span className="text-slate-500">সদস্য অ্যাকাউন্ট নং</span>
              <span className="font-mono font-extrabold text-slate-950">
                {member.id} (ক্রমিক #{toBanglaDigits(member.sl)})
              </span>
            </div>
            <div className="flex justify-between gap-2 border-b border-slate-200/70 pb-1">
              <span className="text-slate-500">মোবাইল নম্বর</span>
              <span className="font-mono font-bold text-slate-900">{member.phone || '---'}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">দৈনিক নির্ধারিত কিস্তি</span>
              <span className="font-extrabold text-emerald-900">
                ৳{member.dailyTarget.toLocaleString('bn-BD')} / দিন
              </span>
            </div>
          </div>
        </div>

        {/* Banking Balance Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 border border-slate-300 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-300 overflow-hidden">
          <div className="p-3.5 bg-white">
            <span className="text-[11px] font-bold text-slate-500 block">মোট সঞ্চিত জমা (ক্রেডিট)</span>
            <span className="text-lg font-black text-emerald-900 block mt-0.5">
              ৳{fin.totalDeposited.toLocaleString('bn-BD')}
            </span>
          </div>

          <div className="p-3.5 bg-white">
            <span className="text-[11px] font-bold text-slate-500 block">অবশিষ্ট ০% ঋণ (ডেবিট)</span>
            <span className="text-lg font-black text-rose-800 block mt-0.5">
              ৳{fin.activeLoanBalance.toLocaleString('bn-BD')}
            </span>
          </div>

          <div className="p-3.5 bg-slate-50">
            <span className="text-[11px] font-bold text-slate-700 block">নীট স্থিতি (জমা − ঋণ)</span>
            <span className="text-lg font-black text-slate-950 block mt-0.5">
              ৳{(fin.totalDeposited - fin.activeLoanBalance).toLocaleString('bn-BD')}
            </span>
          </div>

          <div className="p-3.5 bg-white">
            <span className="text-[11px] font-bold text-slate-500 block">
              {fin.currentDues > 0 ? 'অপরিশোধিত কিস্তি বকেয়া' : 'অগ্রিম / স্থিতি'}
            </span>
            <span
              className={`text-lg font-black block mt-0.5 ${
                fin.currentDues > 0 ? 'text-rose-700' : 'text-emerald-700'
              }`}
            >
              {fin.currentDues > 0
                ? `৳${fin.currentDues.toLocaleString('bn-BD')}`
                : fin.surplusAmount > 0
                ? `+৳${fin.surplusAmount.toLocaleString('bn-BD')}`
                : '৳০'}
            </span>
          </div>
        </div>

        {/* Monthly Breakdown (Jan - Dec) */}
        {chronologicalMonths.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-700">
              মাসভিত্তিক হিসাব বিবরণী ({toBanglaDigits(selectedYear)})
            </h4>
            <div className="overflow-x-auto border border-slate-300 rounded-lg">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 text-slate-800 font-bold border-b border-slate-300">
                  <tr>
                    <th className="py-2 px-3">মাস</th>
                    <th className="py-2 px-3 text-center">কার্যদিবস</th>
                    <th className="py-2 px-3 text-right">নির্ধারিত জমা (৳)</th>
                    <th className="py-2 px-3 text-right">প্রকৃত জমা (৳)</th>
                    <th className="py-2 px-3 text-right">বকেয়া / অগ্রিম</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {chronologicalMonths.map((m) => (
                    <tr key={m.monthKey}>
                      <td className="py-2 px-3 font-bold text-slate-900">{m.nameBn}</td>
                      <td className="py-2 px-3 text-center text-slate-600">
                        {toBanglaDigits(m.activeDaysCount)} দিন
                      </td>
                      <td className="py-2 px-3 text-right text-slate-700">
                        ৳{m.targetAmount.toLocaleString('bn-BD')}
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-emerald-800">
                        ৳{m.depositedAmount.toLocaleString('bn-BD')}
                      </td>
                      <td className="py-2 px-3 text-right font-bold">
                        {m.dueAmount > 0 ? (
                          <span className="text-rose-700">
                            বকেয়া ৳{m.dueAmount.toLocaleString('bn-BD')}
                          </span>
                        ) : m.surplusAmount > 0 ? (
                          <span className="text-teal-700">
                            অগ্রিম +৳{m.surplusAmount.toLocaleString('bn-BD')}
                          </span>
                        ) : (
                          <span className="text-emerald-700">পরিশোধিত</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Active / Past Loans Schedule */}
        {hasAnyLoan && (
          <div className="space-y-2">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-700">
              ০% সুদমুক্ত ঋণের বিবরণ
            </h4>
            <div className="overflow-x-auto border border-slate-300 rounded-lg">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 text-slate-800 font-bold border-b border-slate-300">
                  <tr>
                    <th className="py-2 px-3">ঋণ নং</th>
                    <th className="py-2 px-3">ঋণের তারিখ</th>
                    <th className="py-2 px-3 text-right">ঋণের পরিমাণ</th>
                    <th className="py-2 px-3 text-right">পরিশোধিত</th>
                    <th className="py-2 px-3 text-right">অবশিষ্ট ঋণ</th>
                    <th className="py-2 px-3">বিবরণ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {memberLoans.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2 px-3 font-mono font-bold text-slate-800">{l.id}</td>
                      <td className="py-2 px-3 font-semibold text-slate-800">
                        {formatBanglaDate(l.disbursedDate)}
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-slate-900">
                        ৳{l.loanAmount.toLocaleString('bn-BD')}
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-emerald-700">
                        ৳{l.repaidAmount.toLocaleString('bn-BD')}
                      </td>
                      <td className="py-2 px-3 text-right font-black text-rose-700">
                        ৳{Math.max(0, l.loanAmount - l.repaidAmount).toLocaleString('bn-BD')}
                      </td>
                      <td className="py-2 px-3 text-slate-600">{l.notes || '০% সুদমুক্ত ঋণ'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Chronological Banking Statement Ledger */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-700">
              লেনদেনের বিবরণী (ডেবিট / ক্রেডিট ও ক্রমপুঞ্জিত স্থিতি)
            </h4>
            <div className="flex items-center gap-3 text-[11px] text-slate-500">
              <span>মোট এন্ট্রি: {toBanglaDigits(bankLedger.length)} টি</span>
              {bankLedger.length > 40 && (
                <button
                  type="button"
                  onClick={() => setShowAllLedgerRows(!showAllLedgerRows)}
                  className="text-emerald-700 font-bold underline no-print cursor-pointer"
                >
                  {showAllLedgerRows ? 'সর্বশেষ ৪০টি দেখুন' : 'সবগুলো দেখুন'}
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-300 rounded-lg">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-900 text-white font-bold">
                <tr>
                  <th className="py-2.5 px-3">তারিখ</th>
                  <th className="py-2.5 px-3">বিবরণ ও রসিদ/রেফারেন্স</th>
                  <th className="py-2.5 px-3 text-right">ডেবিট / ঋণ (৳)</th>
                  <th className="py-2.5 px-3 text-right">ক্রেডিট / জমা (৳)</th>
                  <th className="py-2.5 px-3 text-right">নীট স্থিতি (৳)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {displayedLedger.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500 font-semibold">
                      এই হিসাব বর্ষে কোনো লেনদেন এন্ট্রি পাওয়া যায়নি।
                    </td>
                  </tr>
                ) : (
                  displayedLedger.map((row) => (
                    <tr key={row.key} className="hover:bg-slate-50/70">
                      <td className="py-2 px-3 font-semibold text-slate-800 whitespace-nowrap">
                        {formatBanglaDate(row.date)}
                      </td>
                      <td className="py-2 px-3">
                        <div className="font-semibold text-slate-900">{row.description}</div>
                        <div className="text-[10px] font-mono text-slate-400">{row.reference}</div>
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-rose-700 whitespace-nowrap">
                        {row.debit > 0 ? `৳${row.debit.toLocaleString('bn-BD')}` : '—'}
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-emerald-800 whitespace-nowrap">
                        {row.credit > 0 ? `৳${row.credit.toLocaleString('bn-BD')}` : '—'}
                      </td>
                      <td className="py-2 px-3 text-right font-black text-slate-950 whitespace-nowrap bg-slate-50/60">
                        ৳{row.runningNetBalance.toLocaleString('bn-BD')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {bankLedger.length > 0 && (
                <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-black text-slate-950">
                  <tr>
                    <td colSpan={2} className="py-2.5 px-3 text-right">
                      সমাপনী মোট (জানুয়ারি – {formatBanglaDate(selectedDate)}):
                    </td>
                    <td className="py-2.5 px-3 text-right text-rose-800">
                      ৳{fin.totalLoanTaken.toLocaleString('bn-BD')}
                    </td>
                    <td className="py-2.5 px-3 text-right text-emerald-900">
                      ৳{(fin.totalDeposited + fin.totalLoanRepaid).toLocaleString('bn-BD')}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      ৳{(fin.totalDeposited - fin.activeLoanBalance).toLocaleString('bn-BD')}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        {/* Unsettled Due Dates */}
        {chronologicalUnpaidDates.length > 0 && (
          <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-lg text-xs space-y-2">
            <div className="font-extrabold text-rose-900">
              অসমন্বিত বকেয়া কিস্তির তারিখসমূহ ({toBanglaDigits(chronologicalUnpaidDates.length)} দিন · মোট বকেয়া: ৳
              {fin.currentDues.toLocaleString('bn-BD')}):
            </div>
            <div className="flex flex-wrap gap-1.5">
              {chronologicalUnpaidDates.map((d) => (
                <span
                  key={d}
                  className="px-2 py-0.5 rounded bg-white border border-rose-200 text-rose-800 font-bold text-[11px]"
                >
                  {formatShortBanglaDayMonth(d)}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Settlement Formula Note */}
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span>
            হিসাব নীতি: জানুয়ারি–ডিসেম্বর বাৎসরিক সঞ্চয় চক্র। বছর শেষে মোট জমা হতে বকেয়া ঋণ বাদ দিয়ে নীট প্রাপ্য টাকা বিতরণ করা হয়।
          </span>
          <span className="font-bold text-slate-800">
            প্রস্তুতের তারিখ: {formatBanglaDateWithDay(selectedDate)}
          </span>
        </div>

        {/* Official Signatories */}
        <div className="pt-8 border-t border-slate-300 grid grid-cols-2 sm:grid-cols-4 gap-6 text-center text-xs">
          <div>
            <div className="h-10 border-b border-dashed border-slate-400"></div>
            <span className="font-bold text-slate-800 block mt-1.5">সদস্যের স্বাক্ষর</span>
            <span className="text-[10px] text-slate-500">{member.nameBn}</span>
          </div>

          <div>
            <div className="h-10 border-b border-dashed border-slate-400"></div>
            <span className="font-bold text-slate-800 block mt-1.5">কালেকশন ম্যান</span>
            <span className="text-[10px] text-slate-500">Milton Barua Olempic</span>
          </div>

          <div>
            <div className="h-10 border-b border-dashed border-slate-400"></div>
            <span className="font-bold text-slate-800 block mt-1.5">অর্থ সম্পাদক</span>
            <span className="text-[10px] text-slate-500">ক্যাশিয়ার</span>
          </div>

          <div>
            <div className="h-10 border-b border-dashed border-slate-400"></div>
            <span className="font-bold text-slate-800 block mt-1.5">সভাপতি / সাঃ সম্পাদক</span>
            <span className="text-[10px] text-slate-500">শিলক বাজার ব্যবসায়ী সমিতি</span>
          </div>
        </div>
      </div>
    </div>
  );
};
