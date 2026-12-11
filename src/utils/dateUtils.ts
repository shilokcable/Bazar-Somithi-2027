export const BANGLA_MONTHS = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

export const BANGLA_WEEKDAYS = [
  'রবিবার',
  'সোমবার',
  'মঙ্গলবার',
  'বুধবার',
  'বৃহস্পতিবার',
  'শুক্রবার',
  'শনিবার',
];

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBanglaDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

/**
 * Parses YYYY-MM-DD safely in local timezone (no UTC midnight shift).
 */
export function parseLocalDate(dateStr: string): Date {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) {
    return new Date();
  }
  return new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
}

/**
 * Formats Date as YYYY-MM-DD in local timezone.
 */
export function formatLocalDateISO(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Adds N days to YYYY-MM-DD and returns YYYY-MM-DD.
 */
export function addDaysISO(dateStr: string, days: number): string {
  const d = parseLocalDate(dateStr);
  d.setDate(d.getDate() + days);
  return formatLocalDateISO(d);
}

/**
 * Returns Bengali weekday name for YYYY-MM-DD (e.g., "বৃহস্পতিবার").
 */
export function getBanglaWeekday(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  return BANGLA_WEEKDAYS[d.getDay()] || '';
}

/**
 * Returns e.g. "১২ নভেম্বর, ২০২৬"
 */
export function formatBanglaDate(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const year = toBanglaDigits(parts[0]);
  const monthIdx = parseInt(parts[1], 10) - 1;
  const month = BANGLA_MONTHS[monthIdx] || parts[1];
  const day = toBanglaDigits(parseInt(parts[2], 10));
  return `${day} ${month}, ${year}`;
}

/**
 * Returns e.g. "১২ নভেম্বর, ২০২৬ (বৃহস্পতিবার)"
 */
export function formatBanglaDateWithDay(dateStr: string): string {
  if (!dateStr) return '';
  const datePart = formatBanglaDate(dateStr);
  const weekday = getBanglaWeekday(dateStr);
  return weekday ? `${datePart} (${weekday})` : datePart;
}

/**
 * Returns e.g. "নভেম্বর ২০২৬" for YYYY-MM
 */
export function formatBanglaMonthYear(monthKey: string): string {
  const [y, m] = monthKey.split('-');
  if (!y || !m) return monthKey;
  const monthName = BANGLA_MONTHS[parseInt(m, 10) - 1] || m;
  return `${monthName} ${toBanglaDigits(y)}`;
}

/**
 * Returns the exact 5:00 PM (17:00:00) Date object on the day AFTER `submittedDate`.
 */
export function getNextDay5PMCutoff(submittedDate: string): Date {
  const parts = submittedDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) {
    return new Date(0);
  }
  // Next day at 17:00:00 local time
  return new Date(parts[0], parts[1] - 1, parts[2] + 1, 17, 0, 0, 0);
}

/**
 * Returns how many days in a given YYYY-MM month.
 */
export function getDaysInMonth(year: number, monthIndexZeroBased: number): number {
  return new Date(year, monthIndexZeroBased + 1, 0).getDate();
}
