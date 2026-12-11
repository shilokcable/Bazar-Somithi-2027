import { DueAdjustmentItem, Member, MonthlyExtraDateItem } from '../types';
import {
  formatBanglaDate,
  formatBanglaDateWithDay,
  formatBanglaMonthYear,
  getDaysInMonth,
  toBanglaDigits,
  BANGLA_MONTHS
} from './dateUtils';

/**
 * Normalizes a Bangladeshi mobile number for wa.me links (e.g. 01819-123456 -> 8801819123456).
 * Returns empty string if phone has insufficient digits.
 */
export function normalizeBDWhatsAppNumber(rawPhone?: string): string {
  if (!rawPhone) return '';
  // Convert Bangla digits to ASCII digits first
  const bnMap: Record<string, string> = {
    '০': '0',
    '১': '1',
    '২': '2',
    '৩': '3',
    '৪': '4',
    '৫': '5',
    '৬': '6',
    '৭': '7',
    '৮': '8',
    '৯': '9'
  };
  const ascii = rawPhone.replace(/[০-৯]/g, (c) => bnMap[c] || c);
  const digits = ascii.replace(/[^0-9]/g, '');
  if (!digits) return '';

  if (digits.startsWith('8801') && digits.length === 13) return digits;
  if (digits.startsWith('01') && digits.length === 11) return `88${digits}`;
  if (digits.startsWith('1') && digits.length === 10) return `880${digits}`;
  if (digits.length >= 10) return digits;
  return '';
}

export function buildWhatsAppUrl(phone: string | undefined, message: string): string | null {
  const normalized = normalizeBDWhatsAppNumber(phone);
  if (!normalized) return null;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

/**
 * Checks whether a YYYY-MM-DD date is the last calendar day of its month (e.g. 28/29 Feb, 30, or 31).
 */
export function isLastDayOfMonth(dateStr: string): boolean {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return false;
  const [y, m, d] = parts;
  const lastDay = getDaysInMonth(y, m - 1);
  return d === lastDay;
}

/**
 * Formats a short readable Bengali date like "১৪ নভে" from YYYY-MM-DD.
 */
export function formatShortBanglaDayMonth(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const mIdx = parseInt(parts[1], 10) - 1;
  const dayNum = parseInt(parts[2], 10);
  const fullMonth = BANGLA_MONTHS[mIdx] || parts[1];
  const shortMonth = fullMonth.length > 5 ? fullMonth.slice(0, 4) : fullMonth;
  return `${toBanglaDigits(dayNum)} ${shortMonth}`;
}

export interface DailyDueSmsPayload {
  member: Member;
  date: string;
  dailyTarget: number;
  paidToday: number;
  dueToday: number;
  cumulativeDue: number;
  unsettledDatesCount: number;
}

export function buildDailyDueWhatsAppMessage(payload: DailyDueSmsPayload): string {
  const { member, date, dailyTarget, paidToday, dueToday, cumulativeDue, unsettledDatesCount } = payload;
  const formattedDate = formatBanglaDateWithDay(date);

  const lines = [
    `*শিলক বাজার ব্যবসায়ী সমিতি*`,
    `প্রিয় ${member.nameBn} (#${toBanglaDigits(member.sl)}),`,
    `তারিখ: ${formattedDate}`,
    ``,
    paidToday > 0
      ? `আজকের দৈনিক কিস্তি ৳${dailyTarget.toLocaleString('bn-BD')} এর মধ্যে ৳${paidToday.toLocaleString('bn-BD')} জমা হয়েছে। আজকের বকেয়া: *৳${dueToday.toLocaleString('bn-BD')}*।`
      : `আজকের দৈনিক সঞ্চয় কিস্তি *৳${dueToday.toLocaleString('bn-BD')}* বকেয়া রয়েছে।`,
  ];

  if (cumulativeDue > dueToday && unsettledDatesCount > 1) {
    lines.push(
      `সর্বমোট অসমন্বিত বকেয়া (${toBanglaDigits(unsettledDatesCount)} দিন): *৳${cumulativeDue.toLocaleString('bn-BD')}*।`
    );
  }

  lines.push(``, `অনুগ্রহ করে নিয়মিত কিস্তি পরিশোধ করে সঞ্চয় হালনাগাদ রাখুন। ধন্যবাদ।`);
  return lines.join('\n');
}

export interface MonthEndDueSmsPayload {
  member: Member;
  monthKey: string; // YYYY-MM
  totalDepositedInMonth: number;
  monthlyTargetAmount: number;
  monthlyDueAmount: number;
  unpaidDates: string[]; // YYYY-MM-DD[]
  cumulativeYearDue: number;
  extraDepositDates?: MonthlyExtraDateItem[];
  adjustedDueDates?: DueAdjustmentItem[];
  monthlySurplusAmount?: number;
}

export function formatDueAdjustmentSummaryText(adj: DueAdjustmentItem): string {
  const dueLabel = formatShortBanglaDayMonth(adj.dueDate);
  const sourcesText = adj.sourceExtraDates
    .map((s) => formatShortBanglaDayMonth(s.date))
    .join(', ');
  const amountLabel = adj.isPartial
    ? `৳${adj.originalDue.toLocaleString('bn-BD')} এর ৳${adj.adjustedAmount.toLocaleString('bn-BD')} আংশিক`
    : `৳${adj.adjustedAmount.toLocaleString('bn-BD')}`;
  return sourcesText
    ? `${dueLabel} (${amountLabel} ← ${sourcesText} জমার বাড়তি থেকে)`
    : `${dueLabel} (${amountLabel})`;
}

export function buildMonthEndDueWhatsAppMessage(payload: MonthEndDueSmsPayload): string {
  const {
    member,
    monthKey,
    totalDepositedInMonth,
    monthlyTargetAmount,
    monthlyDueAmount,
    unpaidDates,
    cumulativeYearDue,
    extraDepositDates = [],
    adjustedDueDates = [],
    monthlySurplusAmount = 0
  } = payload;

  const monthTitle = formatBanglaMonthYear(monthKey);
  const formattedUnpaidDates =
    unpaidDates.length > 0
      ? [...unpaidDates].sort().map(formatShortBanglaDayMonth).join(', ')
      : '';

  const lines = [
    `*শিলক বাজার ব্যবসায়ী সমিতি — মাসিক হিসাব সামারি*`,
    `প্রিয় ${member.nameBn} (#${toBanglaDigits(member.sl)}),`,
    `${monthTitle} মাসের পূর্ণাঙ্গ হিসাব সামারি:`,
    ``,
    `• মাসিক ধার্যকৃত জমা: ৳${monthlyTargetAmount.toLocaleString('bn-BD')}`,
    `• এ মাসে মোট জমা: ৳${totalDepositedInMonth.toLocaleString('bn-BD')}`,
  ];

  if (extraDepositDates.length > 0) {
    const sortedExtras = [...extraDepositDates].sort((a, b) => a.date.localeCompare(b.date));
    const totalExtraInMonth = sortedExtras.reduce((sum, e) => sum + e.extra, 0);
    const extraDatesText = sortedExtras
      .map((e) => `${formatShortBanglaDayMonth(e.date)} (+৳${e.extra.toLocaleString('bn-BD')})`)
      .join(', ');
    lines.push(
      `• বাড়তি জমা: +৳${totalExtraInMonth.toLocaleString('bn-BD')} (${extraDatesText})`
    );
  }

  if (adjustedDueDates.length > 0) {
    const sortedAdj = [...adjustedDueDates].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const totalAdjusted = sortedAdj.reduce((sum, a) => sum + a.adjustedAmount, 0);
    const adjSummaryText = sortedAdj.map(formatDueAdjustmentSummaryText).join('; ');
    lines.push(
      `• *বাড়তি জমায় বকেয়া সমন্বয় (${toBanglaDigits(sortedAdj.length)} দিন, মোট ৳${totalAdjusted.toLocaleString('bn-BD')}):* ${adjSummaryText}`
    );
  }

  if (monthlyDueAmount > 0) {
    lines.push(
      `• *${monthTitle} মাসের অবশিষ্ট বকেয়া: ৳${monthlyDueAmount.toLocaleString('bn-BD')}*`
    );
    if (formattedUnpaidDates) {
      lines.push(
        `• অসমন্বিত বকেয়া তারিখসমূহ (${toBanglaDigits(unpaidDates.length)} দিন): ${formattedUnpaidDates}`
      );
    }
  } else if (adjustedDueDates.length > 0) {
    lines.push(
      `• *${monthTitle} মাসের বকেয়া: ৳০* (বাড়তি জমায় বকেয়া সমন্বয় হয়ে সম্পূর্ণ পরিশোধিত)`
    );
  } else {
    lines.push(`• *${monthTitle} মাসের বকেয়া: ৳০* (সকল কিস্তি নিয়মিত পরিশোধিত)`);
  }

  if (monthlySurplusAmount > 0) {
    lines.push(`• এ মাসে অগ্রিম / উদ্বৃত্ত স্থিতি: +৳${monthlySurplusAmount.toLocaleString('bn-BD')}`);
  }

  if (cumulativeYearDue > monthlyDueAmount) {
    lines.push(`• পূর্ববর্তী মাসসহ সর্বমোট বকেয়া: *৳${cumulativeYearDue.toLocaleString('bn-BD')}*`);
  }

  lines.push(
    ``,
    monthlyDueAmount > 0 || cumulativeYearDue > 0
      ? `অনুগ্রহ করে আপনার সুবিধামতো বকেয়া টাকা পরিশোধ করে খাতা হালনাগাদ করুন। ধন্যবাদ।`
      : `নিয়মিত সঞ্চয় কিস্তি পরিশোধের জন্য আন্তরিক ধন্যবাদ।`
  );

  return lines.join('\n');
}

export function formatShortBanglaDateForUI(dateStr: string): string {
  return formatBanglaDate(dateStr);
}
