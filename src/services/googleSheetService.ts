import { Member, CollectionRecord, LoanRecord, NoticeConfig, OffDayRecord } from '../types';
import { getDaysInMonth, BANGLA_MONTHS, toBanglaDigits } from '../utils/dateUtils';

const ENGLISH_MONTHS_LIST = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];

export interface GoogleSheetSyncResult {
  success: boolean;
  message: string;
  data?: any;
}

export interface GoogleSheetRemoteData {
  members: Member[];
  collections: CollectionRecord[];
  loans: LoanRecord[];
  notices: NoticeConfig;
}

export interface MonthlyMatrixBackupRow {
  dailyTarget: number;
  sl: number;
  name: string;
  days: number[];
  monthlyTotal: number;
  monthlyDue: number;
  unpaidDaysCount: number;
  unpaidDatesText: string;
}

export interface MonthlyMatrixSheetBackupPayload {
  sheetTabName: string;
  year: string;
  monthIndex: number;
  monthTitle: string;
  banglaSubtitle: string;
  daysInMonth: number;
  activeDaysCount: number;
  activeDayCutoff: number;
  offDayNumbers: number[];
  rows: MonthlyMatrixBackupRow[];
}

export interface DailySheetBackupRow {
  sl: number;
  id: string;
  name: string;
  shop: string;
  target: number;
  collected: number;
  due: number;
  status: 'পরিশোধিত' | 'আংশিক' | 'বকেয়া';
  collector: string;
  timestamp: string;
}

export interface DailySheetBackupPayload {
  date: string;
  totalTarget: number;
  totalCollected: number;
  totalDue: number;
  rows: DailySheetBackupRow[];
}

/**
 * নির্বাচিত তারিখের পরিপাটি দৈনিক কালেকশন শিট (দৈনিক_কালেকশন_শিট) পেলোড তৈরি
 */
export function buildDailySheetBackupPayload(params: {
  members: Member[];
  collections: CollectionRecord[];
  date: string;
}): DailySheetBackupPayload {
  const { members, collections, date } = params;
  const sortedMembers = [...members].sort((a, b) => a.sl - b.sl);

  const dayMap = new Map<string, { amount: number; collector: string; timestamp: string }>();
  collections.forEach((c) => {
    if (c.date !== date) return;
    const prev = dayMap.get(c.memberId);
    dayMap.set(c.memberId, {
      amount: (prev?.amount || 0) + (Number(c.collectedAmount) || 0),
      collector: c.collectorName || prev?.collector || 'Milton Barua Olempic',
      timestamp: c.timestamp || prev?.timestamp || '-'
    });
  });

  let totalTarget = 0;
  let totalCollected = 0;

  const rows: DailySheetBackupRow[] = sortedMembers.map((m) => {
    const entry = dayMap.get(m.id);
    const collected = entry?.amount || 0;
    const target = Number(m.dailyTarget) || 0;
    const due = Math.max(0, target - collected);
    const status: DailySheetBackupRow['status'] =
      collected >= target ? 'পরিশোধিত' : collected > 0 ? 'আংশিক' : 'বকেয়া';

    totalTarget += target;
    totalCollected += collected;

    return {
      sl: m.sl,
      id: m.id,
      name: m.nameBn,
      shop: m.shopNameBn,
      target,
      collected,
      due,
      status,
      collector: entry ? entry.collector : '-',
      timestamp: entry ? entry.timestamp : '-'
    };
  });

  return {
    date,
    totalTarget,
    totalCollected,
    totalDue: Math.max(0, totalTarget - totalCollected),
    rows
  };
}

/**
 * ওয়েবঅ্যাপের সদস্য ও কালেকশন থেকে Google Sheet-এর হুবহু ১-৩১ মাসিক ব্যাকআপ শিট তৈরি
 */
export function buildMonthlyMatrixBackupPayloads(params: {
  members: Member[];
  collections: CollectionRecord[];
  offDays: Record<string, OffDayRecord>;
  year: string;
  onlyMonthIndices?: number[];
  includeMonthIndices?: number[];
  allTwelveMonths?: boolean;
}): MonthlyMatrixSheetBackupPayload[] {
  const { members, collections, offDays, year, onlyMonthIndices, includeMonthIndices, allTwelveMonths } = params;
  if (members.length === 0) return [];

  const sortedMembers = [...members].sort((a, b) => a.sl - b.sl);
  const collectionMap = new Map<string, number>();
  const monthsWithData = new Set<number>();

  collections.forEach((c) => {
    if (!c.date || !c.date.startsWith(`${year}-`)) return;
    const key = `${c.memberId}__${c.date}`;
    collectionMap.set(key, (collectionMap.get(key) || 0) + c.collectedAmount);
    const mIdx = parseInt(c.date.slice(5, 7), 10) - 1;
    if (mIdx >= 0 && mIdx <= 11 && c.collectedAmount > 0) {
      monthsWithData.add(mIdx);
    }
  });

  const now = new Date();
  const todayISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const currentMonthKey = todayISO.slice(0, 7);

  let targetMonthIndices: number[];
  if (allTwelveMonths) {
    targetMonthIndices = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  } else if (onlyMonthIndices && onlyMonthIndices.length > 0) {
    targetMonthIndices = Array.from(new Set(onlyMonthIndices)).sort((a, b) => a - b);
  } else {
    const combined = new Set<number>(monthsWithData);
    (includeMonthIndices || []).forEach((m) => {
      if (m >= 0 && m <= 11) combined.add(m);
    });
    if (year === String(now.getFullYear())) {
      combined.add(now.getMonth());
    }
    if (combined.size === 0) {
      combined.add(0);
    }
    targetMonthIndices = Array.from(combined).sort((a, b) => a - b);
  }

  return targetMonthIndices.map((mIdx) => {
    const monthKey = `${year}-${String(mIdx + 1).padStart(2, '0')}`;
    const daysInMonth = getDaysInMonth(parseInt(year, 10) || 2026, mIdx);

    // Count active days for due calculation (for current month up to today or latest entered day; past months full days)
    let maxDayForDue = daysInMonth;
    if (monthKey === currentMonthKey) {
      let maxEntered = 0;
      collections.forEach((c) => {
        if (c.date && c.date.startsWith(`${monthKey}-`) && c.collectedAmount > 0) {
          const dNum = parseInt(c.date.slice(8, 10), 10);
          if (dNum > maxEntered) maxEntered = dNum;
        }
      });
      const todayDay = parseInt(todayISO.slice(8, 10), 10) || daysInMonth;
      maxDayForDue = Math.min(daysInMonth, Math.max(todayDay, maxEntered));
    } else if (monthKey > currentMonthKey) {
      let maxEntered = 0;
      collections.forEach((c) => {
        if (c.date && c.date.startsWith(`${monthKey}-`) && c.collectedAmount > 0) {
          const dNum = parseInt(c.date.slice(8, 10), 10);
          if (dNum > maxEntered) maxEntered = dNum;
        }
      });
      maxDayForDue = maxEntered;
    }

    let activeDaysCount = 0;
    const offDayNumbers: number[] = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${monthKey}-${String(d).padStart(2, '0')}`;
      if (offDays[iso]) {
        offDayNumbers.push(d);
      } else if (d <= maxDayForDue) {
        activeDaysCount++;
      }
    }

    const offSet = new Set(offDayNumbers);

    const rows: MonthlyMatrixBackupRow[] = sortedMembers.map((member) => {
      const days: number[] = [];
      let monthlyTotal = 0;
      const unpaidDayNums: number[] = [];

      for (let d = 1; d <= daysInMonth; d++) {
        const iso = `${monthKey}-${String(d).padStart(2, '0')}`;
        const val = collectionMap.get(`${member.id}__${iso}`) || 0;
        days.push(val);
        monthlyTotal += val;
        if (!offSet.has(d) && val === 0 && maxDayForDue > 0 && d <= maxDayForDue) {
          unpaidDayNums.push(d);
        }
      }
      const expected = member.dailyTarget * activeDaysCount;
      // Match user's sheet convention: negative when due, 0 when settled, positive if advance
      const monthlyDue = monthlyTotal - expected;
      const unpaidDaysCount = unpaidDayNums.length;
      const unpaidDatesText =
        unpaidDayNums.length > 0
          ? unpaidDayNums.join(', ')
          : activeDaysCount > 0
          ? 'সব পরিশোধিত'
          : '-';

      return {
        dailyTarget: member.dailyTarget,
        sl: member.sl,
        name: member.nameEn || member.nameBn,
        days,
        monthlyTotal,
        monthlyDue,
        unpaidDaysCount,
        unpaidDatesText
      };
    });

    const monthTitle = `${ENGLISH_MONTHS_LIST[mIdx] || `Month${mIdx + 1}`}-${year}`;
    const banglaSubtitle = `${BANGLA_MONTHS[mIdx] || monthTitle} ${toBanglaDigits(year)} (${toBanglaDigits(
      activeDaysCount
    )} দিন)`;

    return {
      sheetTabName: monthTitle,
      year,
      monthIndex: mIdx,
      monthTitle,
      banglaSubtitle,
      daysInMonth,
      activeDaysCount,
      activeDayCutoff: maxDayForDue,
      offDayNumbers,
      rows
    };
  });
}

/**
 * গুগল অ্যাপস স্ক্রিপ্ট কানেকশন টেস্ট
 */
export async function testGoogleScriptConnection(url: string): Promise<GoogleSheetSyncResult> {
  const cleanUrl = url.trim();
  if (!cleanUrl) {
    return { success: false, message: 'অনুগ্রহ করে গুগল অ্যাপস স্ক্রিপ্ট ওয়েবঅ্যাপ URL প্রদান করুন।' };
  }

  if (!cleanUrl.startsWith('https://script.google.com/macros/s/')) {
    return {
      success: false,
      message: 'ভুল URL ফরম্যাট! URL টি অবশ্যই "https://script.google.com/macros/s/.../exec" দিয়ে শুরু হতে হবে।'
    };
  }

  try {
    const separator = cleanUrl.includes('?') ? '&' : '?';
    const testUrl = `${cleanUrl}${separator}action=ping&_t=${Date.now()}`;

    const response = await fetch(testUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json'
      }
    });

    if (!response.ok) {
      return {
        success: false,
        message: `সার্ভার রেসপন্স কোড: ${response.status} (${response.statusText})। স্ক্রিপ্টটি কি 'Anyone' এক্সেস দিয়ে ডিপ্লয় করা হয়েছে?`
      };
    }

    const json = await response.json();
    if (json.status === 'success') {
      return {
        success: true,
        message: `সংযুক্ত সফল! গুগল শিট: "${json.spreadsheetName || 'শিলক বাজার ব্যবসায়ী সমিতি-২০২৭'}"।`,
        data: json
      };
    }

    return { success: false, message: json.message || 'অজানা ত্রুটি দেখা দিয়েছে।' };
  } catch (err: any) {
    return {
      success: false,
      message: `সংযোগ ত্রুটি: ${err.message || 'গুগল শিটে রিকোয়েস্ট পৌঁছাতে পারেনি'}। নিশ্চিত করুন Apps Script Deploy করার সময় "Who has access: Anyone" নির্বাচন করা আছে।`
    };
  }
}

/**
 * গুগল শিট থেকে সম্পূর্ণ লাইভ ডাটা ডাউনলোড করা
 */
export async function fetchAllFromGoogleSheet(
  url: string
): Promise<{ success: boolean; message: string; data?: GoogleSheetRemoteData }> {
  const cleanUrl = url.trim();
  if (!cleanUrl) {
    return { success: false, message: 'গুগল অ্যাপস স্ক্রিপ্ট URL পাওয়া যায়নি।' };
  }

  try {
    const separator = cleanUrl.includes('?') ? '&' : '?';
    const targetUrl = `${cleanUrl}${separator}action=getAllData&_t=${Date.now()}`;

    const response = await fetch(targetUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' }
    });

    if (!response.ok) {
      return { success: false, message: `সার্ভার এরর: ${response.status}` };
    }

    const json = await response.json();
    if (json.status === 'success') {
      return {
        success: true,
        message: 'গুগল শিট হতে সফলভাবে সর্বশেষ ডাটা সিঙ্ক হয়েছে!',
        data: {
          members: json.members || [],
          collections: json.collections || [],
          loans: json.loans || [],
          notices: json.notices || {
            urgentNoticeBn: '',
            urgentNoticeActive: false,
            showDuesNotice: true,
            lastUpdatedDate: new Date().toISOString().split('T')[0]
          }
        }
      };
    }

    return { success: false, message: json.message || 'ডাটা ফেচ ব্যর্থ হয়েছে।' };
  } catch (err: any) {
    return { success: false, message: `নেটওয়ার্ক এরর: ${err.message}` };
  }
}

/**
 * ওয়েবঅ্যাপের সম্পূর্ণ ডাটা ও মাসিক ১–৩১ শিট ব্যাকআপ এক ক্লিকে গুগল শিটে আপলোড / সিঙ্ক
 */
export async function syncAllToGoogleSheet(
  url: string,
  payload: {
    members: Member[];
    collections: CollectionRecord[];
    loans: LoanRecord[];
    notices: NoticeConfig;
    dailySheet?: DailySheetBackupPayload;
    monthlyMatrices?: MonthlyMatrixSheetBackupPayload[];
  }
): Promise<GoogleSheetSyncResult> {
  const cleanUrl = url.trim();
  if (!cleanUrl) {
    return { success: false, message: 'গুগল স্ক্রিপ্ট URL খালি!' };
  }

  try {
    const response = await fetch(cleanUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify({
        action: 'syncAll',
        payload
      })
    });

    const json = await response.json();
    if (json.status === 'success') {
      const sheetCount = payload.monthlyMatrices?.length || 0;
      const dailyUpdated = Boolean(json.summary?.dailySheetUpdated);
      return {
        success: true,
        message: `গুগল শিটে সফলভাবে সিঙ্ক হয়েছে! (${payload.members.length} জন সদস্য, ${payload.collections.length} টি কালেকশন, ${payload.loans.length} টি ঋণ${
          dailyUpdated ? ', দৈনিক কালেকশন শিট' : ''
        }${sheetCount > 0 ? `, ${sheetCount} টি মাসিক ১–৩১ শিট` : ''})`,
        data: json
      };
    }
    return { success: false, message: json.message || 'সিঙ্ক ব্যর্থ হয়েছে।' };
  } catch (err: any) {
    return { success: false, message: `আপলোড এরর: ${err.message}` };
  }
}

/**
 * আজকের বা নির্বাচিত তারিখের পরিপাটি দৈনিক কালেকশন শিট (দৈনিক_কালেকশন_শিট) গুগল শিটে পুশ করা
 */
export async function pushDailySheetToSheet(
  url: string,
  dailySheet: DailySheetBackupPayload
): Promise<GoogleSheetSyncResult> {
  const cleanUrl = url.trim();
  if (!cleanUrl) return { success: false, message: 'গুগল স্ক্রিপ্ট URL সেট করা নেই।' };

  try {
    const response = await fetch(cleanUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'syncDailySheet',
        payload: { dailySheet }
      })
    });

    const json = await response.json();
    if (json.status === 'success') {
      return {
        success: true,
        message: `${dailySheet.date} তারিখের দৈনিক কালেকশন শিট ("দৈনিক_কালেকশন_শিট" ট্যাব) গুগল শিটে সফলভাবে আপডেট হয়েছে!`,
        data: json
      };
    }
    const rawMsg = String(json.message || '');
    if (rawMsg.includes('অজানা অ্যাকশন')) {
      return {
        success: false,
        message:
          'আপনার গুগল শিটের Apps Script কোডটি পুরনো! "Apps Script সেটআপ ও সিঙ্ক" থেকে নতুন Code.gs কপি করে Deploy > Manage deployments > New version এ আপডেট করুন।'
      };
    }
    return { success: false, message: json.message || 'দৈনিক শিট সিঙ্ক ব্যর্থ হয়েছে।' };
  } catch (err: any) {
    return { success: false, message: `গুগল শিট দৈনিক সিঙ্ক এরর: ${err.message}` };
  }
}

/**
 * মাসিক ১–৩১ শিট ব্যাকআপ আলাদাভাবে গুগল শিটে পুশ করা
 */
export async function pushMonthlyMatricesToSheet(
  url: string,
  matrices: MonthlyMatrixSheetBackupPayload[]
): Promise<GoogleSheetSyncResult> {
  const cleanUrl = url.trim();
  if (!cleanUrl) return { success: false, message: 'গুগল স্ক্রিপ্ট URL সেট করা নেই।' };
  if (matrices.length === 0) return { success: false, message: 'ব্যাকআপ দেওয়ার মতো কোনো মাসিক ডাটা নেই।' };

  try {
    const response = await fetch(cleanUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'syncMonthlyMatrices',
        payload: { matrices }
      })
    });

    const json = await response.json();
    if (json.status === 'success') {
      const label =
        matrices.length === 12
          ? `সকল ১২ মাসের শিট (${matrices[0].year}) ও 'মাসিক_ড্যাশবোর্ড'`
          : `${matrices.length} টি মাসিক শিট (${matrices.map((m) => m.sheetTabName).join(', ')})`;
      return {
        success: true,
        message: `${label} গুগল শিটে সংরক্ষিত হয়েছে!`,
        data: json
      };
    }
    return { success: false, message: json.message || 'মাসিক শিট ব্যাকআপ ব্যর্থ হয়েছে।' };
  } catch (err: any) {
    return { success: false, message: `গুগল শিট ব্যাকআপ এরর: ${err.message}` };
  }
}

/**
 * একক বা ব্যাচ কালেকশন ব্যাকগ্রাউন্ডে গুগল শিটে পুশ করা
 */
export async function pushBatchCollectionToSheet(
  url: string,
  items: Array<{ memberId: string; amount: number; memberNameBn?: string; shopNameBn?: string; dailyTarget?: number }>,
  date: string,
  collectorName: string,
  options?: {
    members?: Member[];
    dailySheet?: DailySheetBackupPayload;
  }
): Promise<GoogleSheetSyncResult> {
  const cleanUrl = url.trim();
  if (!cleanUrl) return { success: false, message: 'URL নেই' };

  try {
    const response = await fetch(cleanUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'batchCollection',
        payload: {
          items,
          date,
          collectorName,
          members: options?.members,
          dailySheet: options?.dailySheet
        }
      })
    });

    const json = await response.json();
    return {
      success: json.status === 'success',
      message: json.message || 'কালেকশন শিটে সিঙ্ক হয়েছে'
    };
  } catch (err: any) {
    return { success: false, message: err.message };
  }
}

/**
 * নতুন সদস্য গুগল শিটে পুশ করা
 */
export async function pushNewMemberToSheet(url: string, member: Member): Promise<GoogleSheetSyncResult> {
  const cleanUrl = url.trim();
  if (!cleanUrl) return { success: false, message: 'URL নেই' };

  try {
    const response = await fetch(cleanUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'addMember',
        payload: { member }
      })
    });

    const json = await response.json();
    return {
      success: json.status === 'success',
      message: json.message || 'সদস্য শিটে যুক্ত হয়েছে'
    };
  } catch (err: any) {
    return { success: false, message: err.message };
  }
}

/**
 * ঋণ অনুমোদন গুগল শিটে পুশ করা
 */
export async function pushLoanToSheet(url: string, loan: LoanRecord): Promise<GoogleSheetSyncResult> {
  const cleanUrl = url.trim();
  if (!cleanUrl) return { success: false, message: 'URL নেই' };

  try {
    const response = await fetch(cleanUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'approveLoan',
        payload: { loan }
      })
    });

    const json = await response.json();
    return {
      success: json.status === 'success',
      message: json.message || 'ঋণ শিটে যুক্ত হয়েছে'
    };
  } catch (err: any) {
    return { success: false, message: err.message };
  }
}

/**
 * ঋণ কিস্তি পরিশোধ শিটে পুশ করা
 */
export async function pushLoanRepaymentToSheet(
  url: string,
  loanId: string,
  amount: number,
  receiptNo: string,
  date: string
): Promise<GoogleSheetSyncResult> {
  const cleanUrl = url.trim();
  if (!cleanUrl) return { success: false, message: 'URL নেই' };

  try {
    const response = await fetch(cleanUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'repayLoan',
        payload: { loanId, amount, receiptNo, date }
      })
    });

    const json = await response.json();
    return {
      success: json.status === 'success',
      message: json.message || 'কিস্তি শিটে আপডেট হয়েছে'
    };
  } catch (err: any) {
    return { success: false, message: err.message };
  }
}
