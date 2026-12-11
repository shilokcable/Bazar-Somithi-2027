import React, { useMemo, useState, useEffect, useRef } from 'react';
import * as XLSX from 'xlsx';
import { useSomiti } from '../../context/SomitiContext';
import { Member } from '../../types';
import {
  BANGLA_MONTHS,
  getDaysInMonth,
  toBanglaDigits,
  formatLocalDateISO
} from '../../utils/dateUtils';
import {
  normalizeNameKey,
  findBestMemberMatch,
  detectDuplicateMemberPairs
} from '../../utils/memberDedupe';
import { getNextAvailableMemberId } from '../../utils/memberIdUtils';
import {
  needsBengaliConversion,
  transliterateMembersToBengaliAI,
  hasLatinLetters
} from '../../services/memberAiService';
import {
  Calendar,
  ClipboardPaste,
  Upload,
  Save,
  Edit3,
  X,
  Check,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  Download,
  Printer,
  Search,
  BarChart3,
  FileSpreadsheet,
  ArrowUpDown,
  SlidersHorizontal,
  Layers,
  UserPlus,
  UploadCloud,
  Sparkles
} from 'lucide-react';

const ENGLISH_MONTHS = [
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

const SHORT_ENGLISH_MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec'
];

const SHORT_BANGLA_MONTHS = [
  'জানু',
  'ফেব্রু',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টে',
  'অক্টো',
  'নভে',
  'ডিসে'
];

const BN_TO_EN_DIGITS: Record<string, string> = {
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

function toEnglishDigits(input: string): string {
  return input.replace(/[০-৯]/g, (ch) => BN_TO_EN_DIGITS[ch] ?? ch);
}

function parseNumericCell(raw: unknown): number {
  if (raw === null || raw === undefined) return 0;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 0;
  }
  const cleaned = toEnglishDigits(String(raw))
    .replace(/৳|,|\s+/g, '')
    .trim();
  if (!cleaned || cleaned === '-') return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : 0;
}

// Name matching & duplicate detection helpers imported from ../../utils/memberDedupe

function splitDelimitedLine(line: string, delimiter: '\t' | ','): string[] {
  if (delimiter === '\t') {
    return line.split('\t').map((c) => c.trim());
  }
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function detectMonthIndexFromText(text: string): number {
  const lower = toEnglishDigits(text).toLowerCase();
  const fullIdx = ENGLISH_MONTHS.findIndex((m) => lower.includes(m.toLowerCase()));
  if (fullIdx !== -1) return fullIdx;

  const bnIdx = BANGLA_MONTHS.findIndex((m) => text.includes(m));
  if (bnIdx !== -1) return bnIdx;

  for (let i = 0; i < SHORT_ENGLISH_MONTHS.length; i++) {
    const regex = new RegExp(`(^|[^a-z])${SHORT_ENGLISH_MONTHS[i]}([^a-z]|$)`, 'i');
    if (regex.test(lower)) return i;
  }

  const ymMatch = lower.match(/(202\d)[-_/](\d{1,2})/);
  if (ymMatch) {
    const m = parseInt(ymMatch[2], 10);
    if (m >= 1 && m <= 12) return m - 1;
  }
  return -1;
}

function detectYearFromText(text: string): string | null {
  const match = toEnglishDigits(text).match(/\b(202[5-9])\b/);
  return match ? match[1] : null;
}

interface ParsedImportRow {
  rowKey: string;
  sheetTarget: number;
  sheetSl: number;
  sheetName: string;
  dayAmounts: Record<number, number>; // day 1..31 -> amount
  sheetTotal: number;
  matchedMemberId: string; // '' means create new member
  confidence: 'exact' | 'alias' | 'manual' | 'none';
}

interface ParsedImportTab {
  tabId: string;
  tabLabel: string;
  targetYear: string;
  targetMonth: number;
  selectedForImport: boolean;
  rows: ParsedImportRow[];
  totalAmount: number;
}

function parse2DGridToImportRows(
  grid: string[][],
  targetYear: string,
  targetMonthIdx: number,
  members: Member[]
): ParsedImportRow[] {
  if (!grid || grid.length === 0) return [];
  const maxDays = getDaysInMonth(parseInt(targetYear, 10) || 2026, targetMonthIdx);

  let headerRowIdx = -1;
  let targetCol = 0;
  let slCol = 1;
  let nameCol = 2;
  let dayStartCol = 3;

  for (let i = 0; i < Math.min(10, grid.length); i++) {
    const cells = grid[i].map((c) => String(c ?? '').trim());
    const lowerCells = cells.map((c) => c.toLowerCase());

    const slIdx = lowerCells.findIndex((c) => c === 'sl' || c === 'sl.' || c === 'ক্রমিক' || c === '#');
    const nameIdx = lowerCells.findIndex(
      (c) => c === 'name' || c === 'member name' || c.includes('সদস্যের নাম') || c === 'নাম'
    );
    const day1Idx = lowerCells.findIndex((c) => toEnglishDigits(c) === '1');

    if (nameIdx !== -1 || (slIdx !== -1 && day1Idx !== -1)) {
      headerRowIdx = i;
      nameCol = nameIdx !== -1 ? nameIdx : slIdx !== -1 ? slIdx + 1 : 2;
      slCol = slIdx !== -1 ? slIdx : Math.max(0, nameCol - 1);
      targetCol = slCol > 0 ? slCol - 1 : -1;
      dayStartCol = day1Idx !== -1 ? day1Idx : nameCol + 1;
      break;
    }
  }

  const parsed: ParsedImportRow[] = [];
  const startIdx = headerRowIdx >= 0 ? headerRowIdx + 1 : 0;
  const claimedMemberIdsInTab = new Set<string>();
  const rowIndexByTabKey = new Map<string, number>();

  for (let r = startIdx; r < grid.length; r++) {
    const cells = grid[r].map((c) => String(c ?? '').trim());
    if (cells.length < 4) continue;

    const joinedLower = cells.join(' ').toLowerCase();
    if (
      joinedLower.includes('bazar samithi') ||
      joinedLower.includes('daily target') ||
      joinedLower.includes('monthly total') ||
      joinedLower.includes('mothly total') ||
      joinedLower.includes('grand total') ||
      joinedLower.includes('sub total') ||
      ENGLISH_MONTHS.some((m) => joinedLower.trim().startsWith(m.toLowerCase()))
    ) {
      continue;
    }

    let rowTargetCol = targetCol;
    let rowSlCol = slCol;
    let rowNameCol = nameCol;
    let rowDayStartCol = dayStartCol;

    if (headerRowIdx === -1) {
      const c0Num = parseNumericCell(cells[0]);
      const c1Num = parseNumericCell(cells[1]);
      const c2IsText = cells[2] && isNaN(Number(toEnglishDigits(cells[2]).replace(/,/g, '')));
      if (c0Num >= 50 && c1Num > 0 && c1Num < 500 && c2IsText) {
        rowTargetCol = 0;
        rowSlCol = 1;
        rowNameCol = 2;
        rowDayStartCol = 3;
      } else if (c0Num > 0 && c0Num < 500 && cells[1] && isNaN(Number(toEnglishDigits(cells[1])))) {
        rowTargetCol = -1;
        rowSlCol = 0;
        rowNameCol = 1;
        rowDayStartCol = 2;
      }
    }

    const rawSlCell = (cells[rowSlCol] || '').trim().toLowerCase();
    const rawName = (cells[rowNameCol] || '').trim();
    const rawNameLower = rawName.toLowerCase();
    if (
      !rawName ||
      /^[0-9০-৯.,৳\-\s/+]+$/.test(rawName) ||
      [
        'total',
        'grand total',
        'sub total',
        'subtotal',
        'monthly total',
        'mothly total',
        'daily total',
        'net total',
        'balance',
        'cash',
        'due',
        'due total',
        'expense',
        'signature',
        'remark',
        'মোট',
        'সর্বমোট',
        'সর্ব মোট',
        'অবশিষ্ট',
        'বকেয়া',
        'খরচ',
        'স্বাক্ষর'
      ].includes(rawNameLower) ||
      rawNameLower.startsWith('total ') ||
      rawNameLower.endsWith(' total') ||
      ['total', 'মোট', 'সর্বমোট'].includes(rawSlCell)
    ) {
      continue;
    }

    const sheetTarget = rowTargetCol >= 0 ? parseNumericCell(cells[rowTargetCol]) : 0;
    const explicitSl = parseNumericCell(cells[rowSlCol]);
    const sheetSl = explicitSl || parsed.length + 1;

    const dayAmounts: Record<number, number> = {};
    let rowSum = 0;
    for (let d = 1; d <= maxDays; d++) {
      const cellIdx = rowDayStartCol + (d - 1);
      if (cellIdx < cells.length) {
        const val = parseNumericCell(cells[cellIdx]);
        if (val > 0) {
          dayAmounts[d] = val;
          rowSum += val;
        }
      }
    }

    const matchRes = findBestMemberMatch(rawName, members, explicitSl || undefined, claimedMemberIdsInTab);
    if (matchRes.member?.id) {
      claimedMemberIdsInTab.add(matchRes.member.id);
    }

    // Prevent exact duplicate rows inside the SAME tab (merge dayAmounts into first row)
    const normRowName = normalizeNameKey(rawName);
    const dedupeTabKey = matchRes.member?.id
      ? `ID:${matchRes.member.id}`
      : `NAME:${normRowName}:SL:${explicitSl || 0}`;

    const existingIdx = rowIndexByTabKey.get(dedupeTabKey);
    if (existingIdx !== undefined) {
      const targetRow = parsed[existingIdx];
      Object.entries(dayAmounts).forEach(([dStr, val]) => {
        const dNum = Number(dStr);
        if (val > 0 && !targetRow.dayAmounts[dNum]) {
          targetRow.dayAmounts[dNum] = val;
        }
      });
      targetRow.sheetTotal = Object.values(targetRow.dayAmounts).reduce((s, v) => s + v, 0);
      continue;
    }

    rowIndexByTabKey.set(dedupeTabKey, parsed.length);
    parsed.push({
      rowKey: `IMP-${targetYear}-${targetMonthIdx}-${r}-${sheetSl}`,
      sheetTarget: sheetTarget || matchRes.member?.dailyTarget || 100,
      sheetSl,
      sheetName: rawName,
      dayAmounts,
      sheetTotal: rowSum,
      matchedMemberId: matchRes.member?.id || '',
      confidence: matchRes.confidence
    });
  }

  return parsed;
}

interface MonthlyMatrixSheetProps {
  searchTerm?: string;
}

export const MonthlyMatrixSheet: React.FC<MonthlyMatrixSheetProps> = ({ searchTerm = '' }) => {
  const {
    members,
    collections,
    offDays,
    runningYear,
    selectedYear,
    availableYears,
    archivedYears,
    archiveMap,
    ensureYearArchiveLoaded,
    selectedDate,
    setSelectedDate,
    switchYear,
    toggleOffDay,
    saveMonthlyMatrixData,
    mergeMultipleDuplicatePairs,
    translateMemberNamesWithAI,
    clearAllCollectionsOnly,
    googleScriptUrl,
    syncMonthlyMatricesToGoogleSheet,
    isSyncing,
    userSession
  } = useSomiti();

  const isAdmin = userSession.role === 'admin';
  const todayISO = formatLocalDateISO(new Date());

  // Active sheet view mode
  const [viewMode, setViewMode] = useState<'month' | 'jan_nov_summary'>('month');
  const [sheetYear, setSheetYear] = useState<string>(() => selectedYear || runningYear || '2026');
  const [sheetMonth, setSheetMonth] = useState<number>(() => {
    const mFromDate = parseInt((selectedDate || '').slice(5, 7), 10);
    if (mFromDate >= 1 && mFromDate <= 12) return mFromDate - 1;
    return 0;
  });
  const [showBanglaSubName, setShowBanglaSubName] = useState<boolean>(false);
  const [localSearch, setLocalSearch] = useState<string>('');
  const [forceFullMonthExpected, setForceFullMonthExpected] = useState<boolean>(false);

  // Multi-month summary controls
  const [summaryStartMonth, setSummaryStartMonth] = useState<number>(0); // 0 = Jan
  const [summaryEndMonth, setSummaryEndMonth] = useState<number>(() =>
    (selectedYear || runningYear) === '2026' ? 10 : 11
  ); // Nov for 2026, Jan-Dec for 2027
  const [summaryFilter, setSummaryFilter] = useState<'all' | 'dues_only'>('all');
  const [summarySort, setSummarySort] = useState<'sl' | 'dues_desc'>('sl');

  // Inline editing state
  const [isEditMode, setIsEditMode] = useState<boolean>(false);
  const [dirtyCells, setDirtyCells] = useState<Record<string, number>>({});
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Day column quick action menu
  const [activeDayMenu, setActiveDayMenu] = useState<number | null>(null);

  // Import Google Sheet / Excel (.xlsx/.csv) / Paste Modal state
  const [showImportModal, setShowImportModal] = useState<boolean>(false);
  const [importYear, setImportYear] = useState<string>(() => sheetYear);
  const [importMonth, setImportMonth] = useState<number>(() => sheetMonth);
  const [rawPasteText, setRawPasteText] = useState<string>('');
  const [parsedRows, setParsedRows] = useState<ParsedImportRow[]>([]);
  const [workbookTabs, setWorkbookTabs] = useState<ParsedImportTab[]>([]);
  const [activeImportTabIdx, setActiveImportTabIdx] = useState<number>(0);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [syncMembersFromSheet, setSyncMembersFromSheet] = useState<boolean>(true);
  const [replaceExistingMonthData, setReplaceExistingMonthData] = useState<boolean>(true);
  const [autoTranslateImportAI, setAutoTranslateImportAI] = useState<boolean>(true);
  const [isImporting, setIsImporting] = useState<boolean>(false);
  const [isAiTranslatingNames, setIsAiTranslatingNames] = useState<boolean>(false);

  const directFileUploadRef = useRef<HTMLInputElement | null>(null);
  const modalFileUploadRef = useRef<HTMLInputElement | null>(null);

  // Safe confirmation state for clearing collections
  const [clearConfirmMode, setClearConfirmMode] = useState<'none' | 'month' | 'jan_nov' | 'all_demo'>('none');
  const [isClearing, setIsClearing] = useState<boolean>(false);

  // Quick Add Member modal state (isolated strictly to sheetYear)
  const [showAddMemberModal, setShowAddMemberModal] = useState<boolean>(false);
  const [quickMemberForm, setQuickMemberForm] = useState({
    sl: '1',
    nameBn: '',
    nameEn: '',
    dailyTarget: '300',
    shopNameBn: '',
    phone: ''
  });
  const [isAddingMember, setIsAddingMember] = useState<boolean>(false);

  // Duplicate client detector & 1-click merge state
  const [showDupDetails, setShowDupDetails] = useState<boolean>(false);
  const [uncheckedDupIds, setUncheckedDupIds] = useState<Record<string, boolean>>({});
  const [isMergingDups, setIsMergingDups] = useState<boolean>(false);

  useEffect(() => {
    if (selectedYear && selectedYear !== sheetYear) {
      setSheetYear(selectedYear);
      setSummaryEndMonth(selectedYear === '2026' ? 10 : 11);
    }
  }, [selectedYear]);

  // Preload isolated year data if sheetYear is a preview/archive year (e.g. 2027 while running 2026)
  useEffect(() => {
    if (sheetYear && sheetYear !== selectedYear) {
      ensureYearArchiveLoaded(sheetYear).catch(console.error);
    }
  }, [sheetYear, selectedYear]);

  const selectableYears = useMemo(() => {
    const base = new Set<string>([runningYear, selectedYear, '2026', '2027', ...availableYears]);
    return Array.from(base)
      .filter(Boolean)
      .sort((a, b) => b.localeCompare(a));
  }, [runningYear, selectedYear, availableYears]);

  // Switch year safely: never trigger global archive lock for a future unarchived year (like previewing 2027 in 2026)
  const handleYearChange = async (yr: string) => {
    setSheetYear(yr);
    setSummaryEndMonth(yr === '2026' ? 10 : 11);
    setDirtyCells({});
    setActiveDayMenu(null);
    if (yr === runningYear || archivedYears.includes(yr)) {
      if (yr !== selectedYear) {
        await switchYear(yr);
      }
    } else {
      await ensureYearArchiveLoaded(yr);
    }
  };

  // Strict per-year member & collection isolation: 2026 members/collections NEVER leak into 2027
  const isSyncedToSelectedYear = sheetYear === selectedYear;

  const yearMembers = useMemo<Member[]>(() => {
    if (isSyncedToSelectedYear) return members;
    return archiveMap[sheetYear]?.membersSnapshot || [];
  }, [isSyncedToSelectedYear, members, archiveMap, sheetYear]);

  const yearCollections = useMemo(() => {
    if (isSyncedToSelectedYear) return collections;
    return archiveMap[sheetYear]?.collections || [];
  }, [isSyncedToSelectedYear, collections, archiveMap, sheetYear]);

  const getMembersForTargetYear = (yr: string): Member[] => {
    if (yr === selectedYear) return members;
    if (yr === sheetYear) return yearMembers;
    return archiveMap[yr]?.membersSnapshot || [];
  };

  const monthKey = `${sheetYear}-${String(sheetMonth + 1).padStart(2, '0')}`;
  const daysInMonth = useMemo(() => {
    return getDaysInMonth(parseInt(sheetYear, 10) || 2026, sheetMonth);
  }, [sheetYear, sheetMonth]);

  const dayNumbers = useMemo(() => {
    return Array.from({ length: daysInMonth }, (_, i) => i + 1);
  }, [daysInMonth]);

  const sortedMembers = useMemo(() => {
    return [...yearMembers].sort((a, b) => a.sl - b.sl);
  }, [yearMembers]);

  const duplicatePairs = useMemo(() => {
    return detectDuplicateMemberPairs(yearMembers, yearCollections);
  }, [yearMembers, yearCollections]);

  const englishNamedMembersCount = useMemo(() => {
    return yearMembers.filter((m) => needsBengaliConversion(m)).length;
  }, [yearMembers]);

  const handleAiConvertSheetMembers = async () => {
    if (isAiTranslatingNames || yearMembers.length === 0) return;
    setIsAiTranslatingNames(true);
    setStatusBanner(null);
    try {
      const res = await translateMemberNamesWithAI({
        year: sheetYear,
        onlyNonBengali: true
      });
      if (res.success && res.updatedCount > 0) {
        setShowBanglaSubName(true);
      }
      setStatusBanner({
        type: res.success ? 'success' : 'error',
        message: res.message
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'AI দিয়ে নাম বাংলায় রূপান্তর করা যায়নি';
      setStatusBanner({
        type: 'error',
        message
      });
    } finally {
      setIsAiTranslatingNames(false);
    }
  };

  const handleMergeDetectedDuplicates = async () => {
    const activePairs = duplicatePairs.filter((p) => !uncheckedDupIds[p.duplicate.id]);
    if (activePairs.length === 0) return;

    setIsMergingDups(true);
    setStatusBanner(null);
    try {
      const res = await mergeMultipleDuplicatePairs(
        activePairs.map((p) => ({
          primaryId: p.primary.id,
          duplicateId: p.duplicate.id
        })),
        sheetYear
      );
      setUncheckedDupIds({});
      setShowDupDetails(false);
      setStatusBanner({
        type: 'success',
        message: `সফলভাবে ${toBanglaDigits(res.mergedCount)} টি ডুপ্লিকেট ক্লায়েন্ট মার্জ করা হয়েছে! তাদের সব দিনের টাকা একত্রিত হয়ে এখন প্রতিটি সদস্য ১ বার দেখাচ্ছে।`
      });
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        message: 'ডুপ্লিকেট মার্জ করতে সমস্যা হয়েছে: ' + (err?.message || 'ত্রুটি')
      });
    } finally {
      setIsMergingDups(false);
    }
  };

  const importYearMembers = useMemo(() => {
    const base =
      importYear === selectedYear
        ? members
        : importYear === sheetYear
        ? yearMembers
        : archiveMap[importYear]?.membersSnapshot || [];
    return [...base].sort((a, b) => a.sl - b.sl);
  }, [importYear, selectedYear, sheetYear, members, yearMembers, archiveMap]);

  const effectiveSearch = (localSearch || searchTerm).trim().toLowerCase();

  const filteredMembers = useMemo(() => {
    if (!effectiveSearch) return sortedMembers;
    return sortedMembers.filter(
      (m) =>
        m.nameBn.toLowerCase().includes(effectiveSearch) ||
        m.nameEn.toLowerCase().includes(effectiveSearch) ||
        String(m.sl).includes(effectiveSearch) ||
        m.id.toLowerCase().includes(effectiveSearch)
    );
  }, [sortedMembers, effectiveSearch]);

  // Fast lookup: `${memberId}__${YYYY-MM-DD}` -> total collected amount (filtered cleanly to sheetYear)
  const collectionMap = useMemo(() => {
    const map = new Map<string, number>();
    yearCollections.forEach((c) => {
      if (!c.date || !c.date.startsWith(`${sheetYear}-`) || c.collectedAmount <= 0) return;
      const key = `${c.memberId}__${c.date}`;
      map.set(key, (map.get(key) || 0) + c.collectedAmount);
    });
    return map;
  }, [yearCollections, sheetYear]);

  // Month stats pills across Jan-Dec for selected sheetYear
  const monthCollectedTotals = useMemo(() => {
    const totals = new Array<number>(12).fill(0);
    const counts = new Array<number>(12).fill(0);
    yearCollections.forEach((c) => {
      if (c.date && c.date.startsWith(`${sheetYear}-`) && c.collectedAmount > 0) {
        const mIdx = parseInt(c.date.slice(5, 7), 10) - 1;
        if (mIdx >= 0 && mIdx < 12) {
          totals[mIdx] += c.collectedAmount;
          counts[mIdx] += 1;
        }
      }
    });
    return { totals, counts };
  }, [yearCollections, sheetYear]);

  // Latest entered day in this month (e.g., if Collector entered Dec 6, returns 6)
  const latestEnteredDayInMonth = useMemo(() => {
    let maxDay = 0;
    yearCollections.forEach((c) => {
      if (c.date && c.date.startsWith(`${monthKey}-`) && c.collectedAmount > 0) {
        const d = parseInt(c.date.slice(8, 10), 10);
        if (d > maxDay) maxDay = d;
      }
    });
    return maxDay;
  }, [yearCollections, monthKey]);

  const currentCalendarMonthKey = todayISO.slice(0, 7);
  const isCurrentCalendarMonth = monthKey === currentCalendarMonthKey;
  const isPastCalendarMonth = monthKey < currentCalendarMonthKey;
  const isFutureCalendarMonth = monthKey > currentCalendarMonthKey;

  // Determine up to which day blank cells highlight yellow & count as expected days
  const effectiveDueDayLimit = useMemo(() => {
    if (isPastCalendarMonth) return daysInMonth;
    if (forceFullMonthExpected) return daysInMonth;
    if (isCurrentCalendarMonth) {
      const todayDay = parseInt(todayISO.slice(8, 10), 10) || daysInMonth;
      return Math.min(daysInMonth, Math.max(todayDay, latestEnteredDayInMonth));
    }
    // Future month (e.g., viewing Jan 2027 in Dec 2026) -> only up to entered days, or 0 if blank
    return latestEnteredDayInMonth;
  }, [
    isPastCalendarMonth,
    isCurrentCalendarMonth,
    forceFullMonthExpected,
    daysInMonth,
    todayISO,
    latestEnteredDayInMonth
  ]);

  const activeDayCutoffISO = useMemo(() => {
    if (effectiveDueDayLimit <= 0) return '';
    return `${monthKey}-${String(effectiveDueDayLimit).padStart(2, '0')}`;
  }, [monthKey, effectiveDueDayLimit]);

  // Active expected days count in current month (excluding official off-days)
  const activeDaysInMonthCount = useMemo(() => {
    if (effectiveDueDayLimit <= 0) return 0;
    let count = 0;
    for (let d = 1; d <= effectiveDueDayLimit; d++) {
      const dateStr = `${monthKey}-${String(d).padStart(2, '0')}`;
      if (!offDays[dateStr]) {
        count++;
      }
    }
    return count;
  }, [effectiveDueDayLimit, monthKey, offDays]);

  // Monthly grid rows
  const matrixRows = useMemo(() => {
    return filteredMembers.map((member) => {
      let monthlyTotal = 0;
      const dayValues: number[] = [];
      const unpaidDayNums: number[] = [];

      for (let d = 1; d <= daysInMonth; d++) {
        const dateStr = `${monthKey}-${String(d).padStart(2, '0')}`;
        const key = `${member.id}__${dateStr}`;
        const amt = Object.prototype.hasOwnProperty.call(dirtyCells, key)
          ? dirtyCells[key]
          : collectionMap.get(key) || 0;
        dayValues.push(amt);
        monthlyTotal += amt;
        if (!offDays[dateStr] && amt === 0 && activeDayCutoffISO !== '' && dateStr <= activeDayCutoffISO) {
          unpaidDayNums.push(d);
        }
      }

      const expectedMonthly = member.dailyTarget * activeDaysInMonthCount;
      const signedDue = monthlyTotal - expectedMonthly;

      return {
        member,
        dayValues,
        monthlyTotal,
        expectedMonthly,
        signedDue,
        unpaidDayNums
      };
    });
  }, [filteredMembers, daysInMonth, monthKey, dirtyCells, collectionMap, activeDaysInMonthCount, offDays, activeDayCutoffISO]);

  // Daily column footer totals
  const columnFooterTotals = useMemo(() => {
    const dayTotals = new Array<number>(daysInMonth).fill(0);
    let grandMonthlyTotal = 0;
    let grandSignedDue = 0;
    let unpaidMembersCount = 0;

    matrixRows.forEach((row) => {
      row.dayValues.forEach((v, idx) => {
        dayTotals[idx] += v;
      });
      grandMonthlyTotal += row.monthlyTotal;
      grandSignedDue += row.signedDue;
      if (row.unpaidDayNums.length > 0) {
        unpaidMembersCount++;
      }
    });

    return { dayTotals, grandMonthlyTotal, grandSignedDue, unpaidMembersCount };
  }, [matrixRows, daysInMonth]);

  const dirtyCount = Object.keys(dirtyCells).length;

  const handleCellChange = (memberId: string, dateStr: string, rawVal: string) => {
    const key = `${memberId}__${dateStr}`;
    const original = collectionMap.get(key) || 0;
    const parsed = parseNumericCell(rawVal);

    setDirtyCells((prev) => {
      const next = { ...prev };
      if (parsed === original) {
        delete next[key];
      } else {
        next[key] = parsed;
      }
      return next;
    });
  };

  const handleQuickFillDay = (day: number, mode: 'fill_target' | 'clear_day') => {
    const dateStr = `${monthKey}-${String(day).padStart(2, '0')}`;
    setDirtyCells((prev) => {
      const next = { ...prev };
      sortedMembers.forEach((m) => {
        if (m.status !== 'active' && mode === 'fill_target') return;
        const key = `${m.id}__${dateStr}`;
        const orig = collectionMap.get(key) || 0;
        const nextVal = mode === 'fill_target' ? m.dailyTarget : 0;
        if (nextVal === orig) {
          delete next[key];
        } else {
          next[key] = nextVal;
        }
      });
      return next;
    });
    setActiveDayMenu(null);
  };

  const handleSaveDirtyCells = async () => {
    if (dirtyCount === 0) return;
    setIsSaving(true);
    setStatusBanner(null);
    try {
      const upserts: Array<{ memberId: string; date: string; amount: number }> = [];
      const deletePairs: Array<{ memberId: string; date: string }> = [];

      Object.entries(dirtyCells).forEach(([key, amt]) => {
        const [memberId, date] = key.split('__');
        if (!memberId || !date) return;
        if (amt > 0) {
          upserts.push({ memberId, date, amount: amt });
        } else {
          deletePairs.push({ memberId, date });
        }
      });

      const res = await saveMonthlyMatrixData({
        year: sheetYear,
        upserts,
        deletePairs
      });

      setDirtyCells({});
      setIsEditMode(false);
      setStatusBanner({
        type: 'success',
        message: `সফলভাবে সংরক্ষিত হয়েছে! (${toBanglaDigits(res.savedCount)} টি এন্ট্রি আপডেট এবং ${toBanglaDigits(res.deletedCount)} টি পরিবর্তন সিঙ্ক হয়েছে)`
      });
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        message: 'সংরক্ষণে সমস্যা হয়েছে: ' + (err?.message || 'অজানা ত্রুটি')
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmClear = async () => {
    setIsClearing(true);
    setStatusBanner(null);
    try {
      if (clearConfirmMode === 'month') {
        const res = await saveMonthlyMatrixData({
          year: sheetYear,
          upserts: [],
          clearMonthKeys: [monthKey]
        });
        setDirtyCells({});
        setStatusBanner({
          type: 'success',
          message: `${ENGLISH_MONTHS[sheetMonth]}-${sheetYear} মাসের সকল এন্ট্রি (${toBanglaDigits(res.deletedCount)} টি) মুছে ফেলা হয়েছে। অন্যান্য মাস ও সদস্য তালিকা অক্ষত আছে।`
        });
      } else if (clearConfirmMode === 'jan_nov') {
        const janNovKeys = Array.from({ length: 11 }, (_, i) => `${sheetYear}-${String(i + 1).padStart(2, '0')}`);
        const res = await saveMonthlyMatrixData({
          year: sheetYear,
          upserts: [],
          clearMonthKeys: janNovKeys
        });
        setDirtyCells({});
        setStatusBanner({
          type: 'success',
          message: `জানুয়ারি–নভেম্বর ${toBanglaDigits(sheetYear)} এর ${toBanglaDigits(res.deletedCount)} টি এন্ট্রি মুছে ফেলা হয়েছে। ডিসেম্বর ${toBanglaDigits(sheetYear)} এবং সদস্য তালিকা অক্ষত রাখা হয়েছে।`
        });
      } else if (clearConfirmMode === 'all_demo') {
        if (sheetYear === runningYear) {
          await clearAllCollectionsOnly();
        } else {
          const allMonths = Array.from({ length: 12 }, (_, i) => `${sheetYear}-${String(i + 1).padStart(2, '0')}`);
          await saveMonthlyMatrixData({
            year: sheetYear,
            upserts: [],
            clearMonthKeys: allMonths
          });
        }
        setDirtyCells({});
        setStatusBanner({
          type: 'success',
          message: `${toBanglaDigits(sheetYear)} সালের সকল কালেকশন ডাটা মুছে ফেলা হয়েছে! এখন শিট আপলোড বা কালেকশন পোর্টাল থেকে নতুন এন্ট্রি করতে পারবেন।`
        });
      }
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        message: 'মুছতে সমস্যা হয়েছে: ' + (err?.message || 'ত্রুটি')
      });
    } finally {
      setIsClearing(false);
      setClearConfirmMode('none');
    }
  };

  // Multi-month Summary (Jan -> Nov 2026 or Jan -> Dec 2027)
  const janNovSummaryData = useMemo(() => {
    const startIdx = Math.min(summaryStartMonth, summaryEndMonth);
    const endIdx = Math.max(summaryStartMonth, summaryEndMonth);
    const rangeMonths: number[] = [];
    for (let m = startIdx; m <= endIdx; m++) {
      rangeMonths.push(m);
    }

    let totalRangeActiveDays = 0;

    rangeMonths.forEach((mIdx) => {
      const mKey = `${sheetYear}-${String(mIdx + 1).padStart(2, '0')}`;
      const dCount = getDaysInMonth(parseInt(sheetYear, 10) || 2026, mIdx);

      // For past completed months count all days; for current ongoing month count up to today/latest entered day
      let maxDayForMonth = dCount;
      if (mKey === currentCalendarMonthKey) {
        let maxEntered = 0;
        yearCollections.forEach((c) => {
          if (c.date && c.date.startsWith(`${mKey}-`) && c.collectedAmount > 0) {
            const dNum = parseInt(c.date.slice(8, 10), 10);
            if (dNum > maxEntered) maxEntered = dNum;
          }
        });
        const todayD = parseInt(todayISO.slice(8, 10), 10) || dCount;
        maxDayForMonth = Math.min(dCount, Math.max(todayD, maxEntered));
      } else if (mKey > currentCalendarMonthKey) {
        let maxEntered = 0;
        yearCollections.forEach((c) => {
          if (c.date && c.date.startsWith(`${mKey}-`) && c.collectedAmount > 0) {
            const dNum = parseInt(c.date.slice(8, 10), 10);
            if (dNum > maxEntered) maxEntered = dNum;
          }
        });
        maxDayForMonth = maxEntered;
      }

      for (let d = 1; d <= maxDayForMonth; d++) {
        const iso = `${mKey}-${String(d).padStart(2, '0')}`;
        if (!offDays[iso]) totalRangeActiveDays++;
      }
    });

    const rows = filteredMembers.map((member) => {
      const monthlyTotals: number[] = [];
      let totalPaid = 0;

      rangeMonths.forEach((mIdx) => {
        const mKey = `${sheetYear}-${String(mIdx + 1).padStart(2, '0')}`;
        const dCount = getDaysInMonth(parseInt(sheetYear, 10) || 2026, mIdx);
        let mSum = 0;
        for (let d = 1; d <= dCount; d++) {
          const iso = `${mKey}-${String(d).padStart(2, '0')}`;
          mSum += collectionMap.get(`${member.id}__${iso}`) || 0;
        }
        monthlyTotals.push(mSum);
        totalPaid += mSum;
      });

      const totalExpected = member.dailyTarget * totalRangeActiveDays;
      const netBalance = totalPaid - totalExpected;
      const dueRemaining = Math.max(0, totalExpected - totalPaid);
      const advanceAmount = Math.max(0, totalPaid - totalExpected);

      return {
        member,
        monthlyTotals,
        totalPaid,
        totalExpected,
        netBalance,
        dueRemaining,
        advanceAmount
      };
    });

    let filtered = summaryFilter === 'dues_only' ? rows.filter((r) => r.dueRemaining > 0) : rows;
    if (summarySort === 'dues_desc') {
      filtered = [...filtered].sort((a, b) => b.dueRemaining - a.dueRemaining || a.member.sl - b.member.sl);
    }

    const totalExpectedAll = filtered.reduce((s, r) => s + r.totalExpected, 0);
    const totalPaidAll = filtered.reduce((s, r) => s + r.totalPaid, 0);
    const totalDueAll = filtered.reduce((s, r) => s + r.dueRemaining, 0);

    return {
      rangeMonths,
      totalRangeActiveDays,
      rows: filtered,
      totalExpectedAll,
      totalPaidAll,
      totalDueAll
    };
  }, [
    summaryStartMonth,
    summaryEndMonth,
    sheetYear,
    currentCalendarMonthKey,
    todayISO,
    yearCollections,
    offDays,
    filteredMembers,
    collectionMap,
    summaryFilter,
    summarySort
  ]);

  const handleApplyNov30Cutoff = () => {
    const novEnd = `${sheetYear}-11-30`;
    setSelectedDate(novEnd);
    setStatusBanner({
      type: 'success',
      message: `হিসাবের শেষ তারিখ ${toBanglaDigits('30')} নভেম্বর, ${toBanglaDigits(sheetYear)} নির্ধারণ করা হয়েছে। ড্যাশবোর্ড ও মাস্টার লেজারে নভেম্বর পর্যন্ত বকেয়া হিসাব দেখাবে (ডিসেম্বর এন্ট্রি কালেকশন ম্যান পোর্টাল থেকে যথারীতি চলবে)।`
    });
  };

  // --- TEXT / CSV / PASTE PARSER ---
  const parseTextToRows = (text: string, targetYear: string, targetMonthIdx: number) => {
    setWorkbookTabs([]);
    if (!text.trim()) {
      setParsedRows([]);
      return;
    }

    const lines = text
      .split(/\r?\n/)
      .map((l) => l.replace(/\uFEFF/g, ''))
      .filter((l) => l.trim().length > 0);

    if (lines.length === 0) {
      setParsedRows([]);
      return;
    }

    const tabScore = lines.slice(0, 6).reduce((s, l) => s + (l.split('\t').length - 1), 0);
    const delimiter: '\t' | ',' = tabScore >= 4 ? '\t' : ',';

    let detectedMonthIdx = targetMonthIdx;
    let detectedYear = targetYear;
    for (let i = 0; i < Math.min(5, lines.length); i++) {
      const mIdx = detectMonthIndexFromText(lines[i]);
      if (mIdx !== -1) {
        detectedMonthIdx = mIdx;
        if (mIdx !== targetMonthIdx) setImportMonth(mIdx);
      }
      const yrFound = detectYearFromText(lines[i]);
      if (yrFound) {
        detectedYear = yrFound;
        if (yrFound !== targetYear) setImportYear(yrFound);
      }
    }

    const grid = lines.map((l) => splitDelimitedLine(l, delimiter));
    const parsed = parse2DGridToImportRows(grid, detectedYear, detectedMonthIdx, getMembersForTargetYear(detectedYear));
    setParsedRows(parsed);
  };

  // --- EXCEL (.XLSX / .XLS) & CSV WORKBOOK FILE HANDLER ---
  const processUploadedSheetFile = async (file: File, openModalIfClosed: boolean) => {
    setUploadedFileName(file.name);
    setStatusBanner(null);

    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.csv') || lowerName.endsWith('.tsv') || lowerName.endsWith('.txt')) {
      const content = await file.text();
      setRawPasteText(content);
      parseTextToRows(content, importYear, importMonth);
      if (openModalIfClosed) {
        setImportYear(sheetYear);
        setImportMonth(sheetMonth);
        setShowImportModal(true);
      }
      return;
    }

    // Excel Workbook (.xlsx / .xls) downloaded from Google Sheets or Excel
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const tabs: ParsedImportTab[] = [];

      workbook.SheetNames.forEach((tabName, tIdx) => {
        const worksheet = workbook.Sheets[tabName];
        if (!worksheet) return;
        const aoa = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1, defval: '' });
        const strGrid = aoa.map((row) => (Array.isArray(row) ? row.map((c) => String(c ?? '')) : []));
        if (strGrid.length < 3) return;

        // Detect month and year from sheet tab name OR top 5 banner rows
        const topText = [tabName, ...strGrid.slice(0, 5).map((r) => r.join(' '))].join(' ');
        const detectedMonth = detectMonthIndexFromText(tabName);
        const headerMonth = detectedMonth !== -1 ? detectedMonth : detectMonthIndexFromText(topText);
        const finalMonth = headerMonth !== -1 ? headerMonth : sheetMonth;

        const yrFromTab = detectYearFromText(tabName) || detectYearFromText(topText) || importYear;
        const rows = parse2DGridToImportRows(strGrid, yrFromTab, finalMonth, getMembersForTargetYear(yrFromTab));
        if (rows.length === 0) return;

        const tabTotal = rows.reduce((s, r) => s + r.sheetTotal, 0);
        // If workbook has Dec tab with 0 amount, keep it unchecked by default so live Collector Dec entries remain safe
        const hasAnyData = tabTotal > 0;

        tabs.push({
          tabId: `TAB-${tIdx}-${tabName}`,
          tabLabel: tabName,
          targetYear: yrFromTab,
          targetMonth: finalMonth,
          selectedForImport: hasAnyData && !(finalMonth === 11 && tabTotal === 0),
          rows,
          totalAmount: tabTotal
        });
      });

      if (tabs.length === 1) {
        // Single-sheet workbook
        const single = tabs[0];
        setWorkbookTabs([]);
        setImportYear(single.targetYear);
        setImportMonth(single.targetMonth);
        setParsedRows(single.rows);
        setRawPasteText(`[আপলোডকৃত এক্সেল ফাইল: ${file.name} (${single.tabLabel})]`);
      } else if (tabs.length > 1) {
        // Multi-month workbook (e.g., Jan-Nov 2026 in one Excel file!)
        setWorkbookTabs(tabs);
        setActiveImportTabIdx(0);
        setParsedRows(tabs[0].rows);
        setImportYear(tabs[0].targetYear);
        setImportMonth(tabs[0].targetMonth);
        setRawPasteText(`[মাল্টি-শিট ওয়ার্কবুক: ${file.name} — মোট ${toBanglaDigits(tabs.length)} টি মাস পাওয়া গেছে]`);
      } else {
        setWorkbookTabs([]);
        setParsedRows([]);
        setStatusBanner({
          type: 'error',
          message: 'আপলোডকৃত ফাইলে কোনো বৈধ মাসিক শিট পাওয়া যায়নি। অনুগ্রহ করে Name, Sl ও ১–৩১ তারিখের কলাম আছে কিনা দেখুন।'
        });
        return;
      }

      if (openModalIfClosed) {
        setShowImportModal(true);
      }
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        message: 'এক্সেল/শিট ফাইলটি পড়তে সমস্যা হয়েছে: ' + (err?.message || 'অবৈধ ফরম্যাট')
      });
    }
  };

  const handleOpenImportModal = () => {
    setImportYear(sheetYear);
    setImportMonth(sheetMonth);
    setRawPasteText('');
    setParsedRows([]);
    setWorkbookTabs([]);
    setUploadedFileName(null);
    setShowImportModal(true);
  };

  const handleDirectFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processUploadedSheetFile(file, true);
  };

  const handleModalFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processUploadedSheetFile(file, false);
  };

  // Update member mapping in single mode OR active workbook tab
  const handleUpdateRowMatch = (rowKey: string, nextMemberId: string) => {
    if (workbookTabs.length > 0) {
      setWorkbookTabs((prev) =>
        prev.map((tab, idx) =>
          idx === activeImportTabIdx
            ? {
                ...tab,
                rows: tab.rows.map((r) =>
                  r.rowKey === rowKey ? { ...r, matchedMemberId: nextMemberId, confidence: 'manual' } : r
                )
              }
            : tab
        )
      );
    } else {
      setParsedRows((prev) =>
        prev.map((p) => (p.rowKey === rowKey ? { ...p, matchedMemberId: nextMemberId, confidence: 'manual' } : p))
      );
    }
  };

  const handleExecuteImport = async () => {
    const tabsToProcess: Array<{
      targetYear: string;
      targetMonth: number;
      rows: ParsedImportRow[];
    }> =
      workbookTabs.length > 0
        ? workbookTabs
            .filter((t) => t.selectedForImport && t.rows.length > 0)
            .map((t) => ({
              targetYear: t.targetYear,
              targetMonth: t.targetMonth,
              rows: t.rows
            }))
        : parsedRows.length > 0
        ? [
            {
              targetYear: importYear,
              targetMonth: importMonth,
              rows: parsedRows
            }
          ]
        : [];

    if (tabsToProcess.length === 0) return;

    setIsImporting(true);
    setStatusBanner(null);

    try {
      let totalSaved = 0;
      let totalMembersChanged = 0;

      // Group tabs by year so 2026 and 2027 remain 100% strictly isolated
      const tabsByYear = new Map<string, typeof tabsToProcess>();
      tabsToProcess.forEach((tab) => {
        const list = tabsByYear.get(tab.targetYear) || [];
        list.push(tab);
        tabsByYear.set(tab.targetYear, list);
      });

      for (const [yrKey, yearTabs] of tabsByYear.entries()) {
        // Strict per-year member registry (never mix 2026 members into 2027)
        const localMemberRegistry = [...getMembersForTargetYear(yrKey)];

        const createdNewMemberByName = new Map<string, Member>();
        const upserts: Array<{ memberId: string; date: string; amount: number }> = [];
        const clearMonthKeys: string[] = [];
        const updatedMembersMap = new Map<string, Member>();
        const newMembersMap = new Map<string, Member>();

        yearTabs.forEach((tab) => {
          const mKey = `${yrKey}-${String(tab.targetMonth + 1).padStart(2, '0')}`;
          if (replaceExistingMonthData) {
            clearMonthKeys.push(mKey);
          }

          const claimedInThisTab = new Set<string>();

          tab.rows.forEach((row) => {
            let targetMemberId = row.matchedMemberId;

            if (targetMemberId && claimedInThisTab.has(targetMemberId)) {
              targetMemberId = '';
            }

            // Dynamic lookup against localMemberRegistry (catches cross-tab members from Jan -> Feb..Nov + spelling/SL variations!)
            if (!targetMemberId) {
              const dynamicMatch = findBestMemberMatch(
                row.sheetName,
                localMemberRegistry,
                row.sheetSl,
                claimedInThisTab
              );
              if (dynamicMatch.member) {
                targetMemberId = dynamicMatch.member.id;
              }
            }

            if (!targetMemberId) {
              const normName = normalizeNameKey(row.sheetName);
              const alreadyCreated = createdNewMemberByName.get(normName);
              if (alreadyCreated && !claimedInThisTab.has(alreadyCreated.id)) {
                targetMemberId = alreadyCreated.id;
              } else {
                const newId = getNextAvailableMemberId(localMemberRegistry, row.sheetSl);
                const phoneSuffix = String(parseInt(newId, 10) || row.sheetSl || 1).padStart(3, '0');
                const newMem: Member = {
                  id: newId,
                  sl: row.sheetSl,
                  nameBn: row.sheetName,
                  nameEn: row.sheetName,
                  shopNameBn: row.sheetName,
                  shopNumber: `দোকান নং-${String(row.sheetSl).padStart(2, '0')}`,
                  phone: `01819-000${phoneSuffix}`,
                  dailyTarget: row.sheetTarget || 100,
                  pin: '1234',
                  joinedDate: `${yrKey}-01-01`,
                  status: 'active'
                };
                if (normName) createdNewMemberByName.set(normName, newMem);
                newMembersMap.set(newId, newMem);
                localMemberRegistry.push(newMem);
                targetMemberId = newId;
              }
            } else if (syncMembersFromSheet) {
              const existing = localMemberRegistry.find((m) => m.id === targetMemberId);
              if (existing && !newMembersMap.has(existing.id)) {
                const targetJoinedDate =
                  !existing.joinedDate || existing.joinedDate > `${yrKey}-01-01`
                    ? `${yrKey}-01-01`
                    : existing.joinedDate;
                const needsUpdate =
                  existing.sl !== row.sheetSl ||
                  existing.dailyTarget !== row.sheetTarget ||
                  existing.nameEn !== row.sheetName ||
                  existing.joinedDate !== targetJoinedDate;

                if (needsUpdate) {
                  const updatedObj: Member = {
                    ...existing,
                    sl: row.sheetSl,
                    nameEn: row.sheetName,
                    dailyTarget: row.sheetTarget > 0 ? row.sheetTarget : existing.dailyTarget,
                    joinedDate: targetJoinedDate
                  };
                  updatedMembersMap.set(existing.id, updatedObj);
                  const regIdx = localMemberRegistry.findIndex((m) => m.id === existing.id);
                  if (regIdx !== -1) localMemberRegistry[regIdx] = updatedObj;
                }
              }
            }

            claimedInThisTab.add(targetMemberId);

            Object.entries(row.dayAmounts).forEach(([dayStr, amt]) => {
              if (amt > 0) {
                const dayPadded = String(Number(dayStr)).padStart(2, '0');
                upserts.push({
                  memberId: targetMemberId,
                  date: `${mKey}-${dayPadded}`,
                  amount: amt
                });
              }
            });
          });
        });

        if (autoTranslateImportAI) {
          const matchedExistingToCheck = localMemberRegistry.filter(
            (m) =>
              !newMembersMap.has(m.id) &&
              !updatedMembersMap.has(m.id) &&
              needsBengaliConversion(m)
          );
          const aiCandidates = [
            ...Array.from(newMembersMap.values()),
            ...Array.from(updatedMembersMap.values()),
            ...matchedExistingToCheck
          ].filter((m) => needsBengaliConversion(m));

          if (aiCandidates.length > 0) {
            try {
              const convertedList = await transliterateMembersToBengaliAI(
                aiCandidates.map((m) => ({
                  id: m.id,
                  rawName: (m.nameBn || m.nameEn || '').trim(),
                  shopName: (m.shopNameBn || m.nameBn || m.nameEn || '').trim()
                }))
              );
              const convertedMap = new Map(convertedList.map((r) => [r.id, r]));
              aiCandidates.forEach((orig) => {
                const conv = convertedMap.get(orig.id);
                if (!conv) return;
                const preservedEn =
                  orig.nameEn?.trim() || (hasLatinLetters(orig.nameBn) ? orig.nameBn.trim() : '');
                const nextShop =
                  orig.shopNameBn?.trim() &&
                  !hasLatinLetters(orig.shopNameBn) &&
                  orig.shopNameBn.trim() !== orig.nameBn.trim()
                    ? orig.shopNameBn.trim()
                    : conv.shopNameBn.trim() || conv.nameBn.trim();
                const updatedObj: Member = {
                  ...orig,
                  nameBn: conv.nameBn.trim() || orig.nameBn,
                  nameEn: preservedEn,
                  shopNameBn: nextShop
                };
                if (newMembersMap.has(orig.id)) {
                  newMembersMap.set(orig.id, updatedObj);
                } else {
                  updatedMembersMap.set(orig.id, updatedObj);
                }
              });
              if (convertedList.length > 0) {
                setShowBanglaSubName(true);
              }
            } catch (aiErr) {
              console.warn('[AI Import Bengali Notice]', aiErr);
            }
          }
        }

        const res = await saveMonthlyMatrixData({
          year: yrKey,
          upserts,
          clearMonthKeys,
          updatedMembers: Array.from(updatedMembersMap.values()),
          newMembers: Array.from(newMembersMap.values())
        });

        totalSaved += res.savedCount;
        totalMembersChanged += res.membersUpdated;
      }

      const lastTab = tabsToProcess[tabsToProcess.length - 1];
      setSheetYear(lastTab.targetYear);
      setSheetMonth(lastTab.targetMonth);
      setShowImportModal(false);
      setDirtyCells({});

      setStatusBanner({
        type: 'success',
        message: `সফলভাবে ${toBanglaDigits(tabsToProcess.length)} টি মাস ইমপোর্ট হয়েছে! (${toBanglaDigits(totalSaved)} টি দিনের এন্ট্রি সংরক্ষিত, ${toBanglaDigits(totalMembersChanged)} টি সদস্য তথ্য সমন্বয় করা হয়েছে)`
      });
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        message: 'ইমপোর্ট করতে ত্রুটি হয়েছে: ' + (err?.message || 'আবার চেষ্টা করুন')
      });
    } finally {
      setIsImporting(false);
    }
  };

  // Export CSV / Excel (.xlsx)
  const handleExportMonthlyCsv = () => {
    if (viewMode === 'jan_nov_summary') {
      const mLabels = janNovSummaryData.rangeMonths.map(
        (mIdx) => `${ENGLISH_MONTHS[mIdx]}-${sheetYear}`
      );
      const headers = [
        'Daily Target',
        'Sl',
        'Name',
        ...mLabels,
        'Expected Total',
        'Total Paid',
        'Net Balance (Due/Advance)'
      ];
      const csvRows = janNovSummaryData.rows.map((r) => [
        r.member.dailyTarget,
        r.member.sl,
        `"${r.member.nameEn || r.member.nameBn}"`,
        ...r.monthlyTotals,
        r.totalExpected,
        r.totalPaid,
        r.netBalance
      ]);
      const content = '\uFEFF' + [headers.join(','), ...csvRows.map((e) => e.join(','))].join('\n');
      const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Bazar_Samithi_${sheetYear}_Summary_Report.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return;
    }

    const row1 = ['', '', `Bazar Samithi-${sheetYear}`];
    const row2 = ['', '', `${ENGLISH_MONTHS[sheetMonth]}-${sheetYear}`];
    const headers = [
      'Daily Target',
      'Sl',
      'Name',
      ...dayNumbers.map((d) => String(d)),
      'Monthly Total',
      'Monthly Due',
      'Unpaid Dates'
    ];
    const csvRows = matrixRows.map((r) => [
      r.member.dailyTarget,
      r.member.sl,
      `"${r.member.nameEn || r.member.nameBn}"`,
      ...r.dayValues.map((v) => (v > 0 ? String(v) : '')),
      r.monthlyTotal,
      r.signedDue,
      `"${r.unpaidDayNums.length > 0 ? r.unpaidDayNums.join(', ') : activeDaysInMonthCount > 0 ? 'Paid' : '-'}"`
    ]);
    const content =
      '\uFEFF' +
      [row1.join(','), row2.join(','), headers.join(','), ...csvRows.map((e) => e.join(','))].join(
        '\n'
      );
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Bazar_Samithi_${ENGLISH_MONTHS[sheetMonth]}_${sheetYear}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Export all 12 months of sheetYear as a single Excel (.xlsx) workbook
  const handleExportYearExcelWorkbook = () => {
    const wb = XLSX.utils.book_new();
    for (let mIdx = 0; mIdx < 12; mIdx++) {
      const mKey = `${sheetYear}-${String(mIdx + 1).padStart(2, '0')}`;
      const dCount = getDaysInMonth(parseInt(sheetYear, 10) || 2026, mIdx);
      const headerDays = Array.from({ length: dCount }, (_, i) => i + 1);

      let activeCount = 0;
      for (let d = 1; d <= dCount; d++) {
        if (!offDays[`${mKey}-${String(d).padStart(2, '0')}`]) activeCount++;
      }

      const sheetAoA: (string | number)[][] = [
        ['', '', `Bazar Samithi-${sheetYear}`],
        ['Daily Target', 'Sl', 'Name', ...headerDays, 'Monthly Total', 'Monthly Due'],
        ['', '', `${ENGLISH_MONTHS[mIdx]}-${sheetYear}`]
      ];

      sortedMembers.forEach((m) => {
        let sum = 0;
        const vals: (string | number)[] = headerDays.map((d) => {
          const iso = `${mKey}-${String(d).padStart(2, '0')}`;
          const amt = collectionMap.get(`${m.id}__${iso}`) || 0;
          sum += amt;
          return amt > 0 ? amt : '';
        });
        const expected = m.dailyTarget * activeCount;
        sheetAoA.push([m.dailyTarget, m.sl, m.nameEn || m.nameBn, ...vals, sum, sum - expected]);
      });

      const ws = XLSX.utils.aoa_to_sheet(sheetAoA);
      XLSX.utils.book_append_sheet(wb, ws, `${ENGLISH_MONTHS[mIdx]}-${sheetYear}`);
    }
    XLSX.writeFile(wb, `Bazar_Samithi_${sheetYear}_All_Months.xlsx`);
  };

  const activeDisplayedImportRows =
    workbookTabs.length > 0 ? workbookTabs[activeImportTabIdx]?.rows || [] : parsedRows;

  const totalSelectedTabsCount =
    workbookTabs.length > 0 ? workbookTabs.filter((t) => t.selectedForImport).length : parsedRows.length > 0 ? 1 : 0;

  const handleOpenQuickAddMember = () => {
    const nextSl = yearMembers.length > 0 ? Math.max(...yearMembers.map((m) => m.sl)) + 1 : 1;
    setQuickMemberForm({
      sl: String(nextSl),
      nameBn: '',
      nameEn: '',
      dailyTarget: '300',
      shopNameBn: '',
      phone: ''
    });
    setShowAddMemberModal(true);
  };

  const handleAiFillQuickMember = async () => {
    const rawName = (quickMemberForm.nameEn || quickMemberForm.nameBn).trim();
    if (!rawName || isAiTranslatingNames) return;
    setIsAiTranslatingNames(true);
    try {
      const results = await transliterateMembersToBengaliAI([
        {
          id: 'quick-add-preview',
          rawName,
          shopName: (quickMemberForm.shopNameBn || rawName).trim()
        }
      ]);
      const conv = results[0];
      if (conv) {
        setQuickMemberForm((prev) => ({
          ...prev,
          nameBn: conv.nameBn,
          nameEn:
            prev.nameEn.trim() || (hasLatinLetters(prev.nameBn) ? prev.nameBn.trim() : ''),
          shopNameBn:
            prev.shopNameBn.trim() && !hasLatinLetters(prev.shopNameBn)
              ? prev.shopNameBn
              : conv.shopNameBn
        }));
      }
    } catch (err: unknown) {
      setStatusBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'AI দিয়ে নাম বাংলায় রূপান্তর করা যায়নি।'
      });
    } finally {
      setIsAiTranslatingNames(false);
    }
  };

  const handleQuickAddMemberSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedBn = quickMemberForm.nameBn.trim();
    const trimmedEn = quickMemberForm.nameEn.trim();
    if (!trimmedBn && !trimmedEn) return;

    const finalBn = trimmedBn || trimmedEn;
    const finalEn = trimmedEn || trimmedBn;
    const parsedTarget = Math.max(50, parseInt(toEnglishDigits(quickMemberForm.dailyTarget), 10) || 100);
    const parsedSl =
      parseInt(toEnglishDigits(quickMemberForm.sl), 10) ||
      (yearMembers.length > 0 ? Math.max(...yearMembers.map((m) => m.sl)) + 1 : 1);
    const finalShop = quickMemberForm.shopNameBn.trim() || finalBn;
    const finalPhone = quickMemberForm.phone.trim() || `01819-000${String(parsedSl).padStart(3, '0')}`;

    setIsAddingMember(true);
    try {
      const newId = getNextAvailableMemberId(yearMembers, parsedSl);

      const newMember: Member = {
        id: newId,
        sl: parsedSl,
        nameBn: finalBn,
        nameEn: finalEn,
        shopNameBn: finalShop,
        shopNumber: `দোকান নং-${String(parsedSl).padStart(2, '0')}`,
        phone: finalPhone,
        dailyTarget: parsedTarget,
        pin: '1234',
        joinedDate: `${sheetYear}-01-01`,
        status: 'active'
      };
      await saveMonthlyMatrixData({
        year: sheetYear,
        upserts: [],
        newMembers: [newMember]
      });

      setShowAddMemberModal(false);
      setStatusBanner({
        type: 'success',
        message: `${toBanglaDigits(sheetYear)} সালের শিটে "${finalBn}" (দৈনিক ৳${toBanglaDigits(parsedTarget)}) সফলভাবে যুক্ত করা হয়েছে!`
      });
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        message: 'সদস্য যুক্ত করতে সমস্যা হয়েছে: ' + (err?.message || 'ত্রুটি')
      });
    } finally {
      setIsAddingMember(false);
    }
  };

  return (
    <div className="bg-white font-sans">
      {/* Landscape A4 Print Styles */}
      <style>{`
        @media print {
          @page {
            size: A4 landscape;
            margin: 5mm;
          }
          body, html {
            background: #ffffff !important;
          }
          .matrix-scroll-wrapper {
            overflow: visible !important;
            max-height: none !important;
          }
          .matrix-sticky-col {
            position: static !important;
          }
          .matrix-table td, .matrix-table th {
            font-size: 8px !important;
            padding: 2px 3px !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>

      {/* Hidden direct file input for instant sheet upload */}
      <input
        ref={directFileUploadRef}
        type="file"
        accept=".xlsx,.xls,.csv,.tsv,.txt"
        onChange={handleDirectFileInputChange}
        className="hidden"
      />

      {/* TOP CONTROLS BAR (Hidden when printing) */}
      <div className="print:hidden p-3 sm:p-4 bg-slate-50 border-b border-slate-200 space-y-3">
        {/* View Switcher + Year & Action Buttons */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {/* Mode Toggle */}
            <div className="inline-flex bg-slate-200/80 p-1 rounded-xl border border-slate-300">
              <button
                type="button"
                onClick={() => setViewMode('month')}
                className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition ${
                  viewMode === 'month'
                    ? 'bg-white text-emerald-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                <span>মাসিক শিট (১–৩১ তারিখ)</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('jan_nov_summary')}
                className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition ${
                  viewMode === 'jan_nov_summary'
                    ? 'bg-white text-indigo-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5 text-indigo-600" />
                <span>
                  {sheetYear === '2026' ? 'জানু–নভেঃ/সারা বছর বকেয়া' : `${toBanglaDigits(sheetYear)} মোট বকেয়া ও জমা`}
                </span>
              </button>
            </div>

            {/* Year Selector */}
            <div className="flex items-center gap-1.5 bg-white border border-slate-300 px-2.5 py-1.5 rounded-xl text-xs">
              <Calendar className="w-3.5 h-3.5 text-emerald-700" />
              <span className="font-bold text-slate-600">সাল:</span>
              <select
                value={sheetYear}
                onChange={(e) => handleYearChange(e.target.value)}
                className="font-black text-slate-900 bg-transparent focus:outline-none cursor-pointer"
              >
                {selectableYears.map((y) => (
                  <option key={y} value={y}>
                    {toBanglaDigits(y)} ({y})
                  </option>
                ))}
              </select>
            </div>

            {/* Search in matrix */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder="নাম / ক্রমিক খুঁজুন..."
                className="pl-8 pr-2.5 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500 w-44"
              />
            </div>

            {/* Bangla/English Name toggle */}
            <button
              type="button"
              onClick={() => setShowBanglaSubName((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition ${
                showBanglaSubName
                  ? 'bg-sky-50 border-sky-300 text-sky-900'
                  : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {showBanglaSubName ? '✓ Eng + বাংলা নাম' : 'বাংলা নাম দেখান'}
            </button>
          </div>

          {/* Right Admin Actions */}
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
              <>
                {yearMembers.length > 0 && (
                  <button
                    type="button"
                    disabled={isAiTranslatingNames}
                    onClick={handleAiConvertSheetMembers}
                    className="px-3 py-1.5 bg-violet-700 hover:bg-violet-800 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-sm transition active:scale-95 disabled:opacity-60"
                    title="শিটের সদস্যদের ইংরেজি নাম AI দিয়ে স্বয়ংক্রিয়ভাবে বাংলায় রূপান্তর করুন"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                    <span>
                      {isAiTranslatingNames
                        ? 'AI বাংলা করছে...'
                        : englishNamedMembersCount > 0
                        ? `AI নাম বাংলা করুন (${toBanglaDigits(englishNamedMembersCount)})`
                        : 'AI নাম বাংলা করুন'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleOpenQuickAddMember}
                  className="px-3 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-sm transition active:scale-95"
                >
                  <UserPlus className="w-3.5 h-3.5 text-amber-300" />
                  <span>নতুন সদস্য ({toBanglaDigits(sheetYear)})</span>
                </button>

                <button
                  type="button"
                  onClick={() => directFileUploadRef.current?.click()}
                  className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-sm transition active:scale-95"
                >
                  <Upload className="w-3.5 h-3.5 text-amber-300" />
                  <span>শিট আপলোড (.xlsx / .csv)</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenImportModal}
                  className="px-3 py-1.5 bg-teal-50 hover:bg-teal-100 text-teal-950 border border-teal-300 rounded-xl text-xs font-black flex items-center gap-1.5 transition active:scale-95"
                >
                  <ClipboardPaste className="w-3.5 h-3.5 text-teal-700" />
                  <span>কপি-পেস্ট ইমপোর্ট</span>
                </button>

                {viewMode === 'month' && (
                  <button
                    type="button"
                    onClick={() => {
                      if (isEditMode && dirtyCount > 0) return;
                      setIsEditMode((v) => !v);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 border transition active:scale-95 ${
                      isEditMode
                        ? 'bg-amber-400 text-slate-950 border-amber-500 shadow-sm'
                        : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-300'
                    }`}
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>{isEditMode ? 'এডিট মোড চালু' : 'ঘরে এন্ট্রি/এডিট'}</span>
                  </button>
                )}

                {sheetYear === '2026' && selectedDate !== '2026-11-30' && (
                  <button
                    type="button"
                    onClick={handleApplyNov30Cutoff}
                    title="নভেম্বর ৩০ পর্যন্ত বকেয়া হিসাব নির্ধারণ করুন"
                    className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600" />
                    <span>৩০ নভেঃ পর্যন্ত বাকি</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setClearConfirmMode('jan_nov')}
                  className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 rounded-xl text-xs font-bold flex items-center gap-1 transition"
                  title="জানুয়ারি–নভেম্বর মুছুন অথবা সব ডেমো কালেকশন পরিষ্কার করুন"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>ডাটা পরিষ্কার</span>
                </button>
              </>
            )}

            {isAdmin && (
              <button
                type="button"
                disabled={isSyncing}
                onClick={async () => {
                  if (!googleScriptUrl) {
                    setStatusBanner({
                      type: 'error',
                      message: 'প্রথমে "Apps Script সেটআপ ও সিঙ্ক" ট্যাবে আপনার গুগল শিটের Web App URL যুক্ত করুন।'
                    });
                    return;
                  }
                  const res = await syncMonthlyMatricesToGoogleSheet(undefined, sheetYear, [sheetMonth], true);
                  setStatusBanner({
                    type: res.success ? 'success' : 'error',
                    message: res.message
                  });
                }}
                className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300 rounded-xl text-xs font-bold flex items-center gap-1 transition disabled:opacity-60"
                title={`${sheetYear} সালের সকল ১২ মাস (January–December) ও ইন্টারেক্টিভ 'মাসিক_ড্যাশবোর্ড' লিংক করা গুগল শিটে পাঠান`}
              >
                <UploadCloud className="w-3.5 h-3.5 text-emerald-700" />
                <span>{isSyncing ? 'শিট যাচ্ছে...' : '১২ মাস গুগল শিটে পাঠান'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleExportMonthlyCsv}
              className="px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-xl text-xs font-bold flex items-center gap-1 transition"
              title="এই মাসের CSV ডাউনলোড"
            >
              <Download className="w-3.5 h-3.5 text-emerald-700" />
              <span>CSV</span>
            </button>

            <button
              type="button"
              onClick={handleExportYearExcelWorkbook}
              className="px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-xl text-xs font-bold flex items-center gap-1 transition"
              title={`${sheetYear} সালের ১২ মাসের সম্পূর্ণ Excel (.xlsx) ফাইল ডাউনলোড`}
            >
              <Download className="w-3.5 h-3.5 text-indigo-700" />
              <span>Excel</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition"
            >
              <Printer className="w-3.5 h-3.5 text-amber-300" />
              <span>প্রিন্ট</span>
            </button>
          </div>
        </div>

        {/* 12 Month Pills Strip + Live Daily Connection Info */}
        {viewMode === 'month' && (
          <div className="flex flex-wrap items-center gap-1.5">
            {ENGLISH_MONTHS.map((enName, idx) => {
              const hasData = monthCollectedTotals.counts[idx] > 0;
              const isSelected = idx === sheetMonth;
              const isLiveMonth = `${sheetYear}-${String(idx + 1).padStart(2, '0')}` === currentCalendarMonthKey;
              return (
                <button
                  key={enName}
                  type="button"
                  onClick={() => {
                    setSheetMonth(idx);
                    setActiveDayMenu(null);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition flex items-center gap-1 ${
                    isSelected
                      ? 'bg-emerald-800 text-white border-emerald-900 shadow-xs'
                      : hasData
                      ? 'bg-emerald-50 text-emerald-900 border-emerald-300 hover:bg-emerald-100'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span>
                    {SHORT_BANGLA_MONTHS[idx]} ({enName.slice(0, 3)})
                  </span>
                  {isLiveMonth && (
                    <span className="px-1 rounded bg-amber-300 text-slate-950 text-[9px] font-black">
                      LIVE
                    </span>
                  )}
                  {hasData && !isLiveMonth && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isSelected ? 'bg-amber-300' : 'bg-emerald-600'
                      }`}
                    />
                  )}
                </button>
              );
            })}

            {isAdmin && (
              <button
                type="button"
                onClick={() => setClearConfirmMode('month')}
                className="ml-auto text-[11px] font-bold text-rose-700 hover:underline flex items-center gap-1 px-2 py-1"
              >
                <Trash2 className="w-3 h-3" />
                <span>{SHORT_BANGLA_MONTHS[sheetMonth]} মাসের ডাটা মুছুন</span>
              </button>
            )}
          </div>
        )}

        {/* Live Daily Sync + Current Month Indicator */}
        {viewMode === 'month' && (isCurrentCalendarMonth || sheetYear === '2027') && (
          <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-950">
            <div className="flex items-center gap-2 font-bold">
              <span>
                {isCurrentCalendarMonth
                  ? `${BANGLA_MONTHS[sheetMonth]} ${toBanglaDigits(sheetYear)} (চলমান মাস): কালেকশন ম্যান পোর্টাল থেকে দৈনিক এন্ট্রি করলে সাথে সাথেই এই ও গুগল শিটের তারিখের ঘরে বসে যাবে। বর্তমানে ${toBanglaDigits(effectiveDueDayLimit)} তারিখ পর্যন্ত বকেয়া (হলুদ ঘর) হিসাব দেখানো হচ্ছে।`
                  : sheetYear !== runningYear
                  ? `২০২৭ সালের মাসিক শিট (আগাম প্রিভিউ): নতুন বছরে (২০২৭) কালেকশন ম্যানের পোর্টাল থেকে দৈনিক এন্ট্রি করলে সরাসরি এই ${toBanglaDigits(sheetYear)} সালের শিটে স্বয়ংক্রিয়ভাবে বসে যাবে।`
                  : `${BANGLA_MONTHS[sheetMonth]} ${toBanglaDigits(sheetYear)}: যেকোনো মাস সিলেক্ট করে ওই মাসের মোট জমা, দৈনিক আদায় ও বকেয়া তারিখ একসাথে দেখুন।`}
              </span>
            </div>

            {isCurrentCalendarMonth && (
              <label className="flex items-center gap-1.5 font-bold cursor-pointer bg-white px-2.5 py-1 rounded-lg border border-emerald-200">
                <input
                  type="checkbox"
                  checked={forceFullMonthExpected}
                  onChange={(e) => setForceFullMonthExpected(e.target.checked)}
                  className="w-3.5 h-3.5 accent-emerald-700"
                />
                <span>পুরো {toBanglaDigits(daysInMonth)} দিনের টার্গেট ধরুন</span>
              </label>
            )}
          </div>
        )}

        {/* Unsaved Inline Edits Sticky Bar */}
        {isEditMode && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-amber-950 font-bold">
              <Edit3 className="w-4 h-4 text-amber-700" />
              <span>
                এডিট মোড চালু আছে: যেকোনো তারিখের ঘরে সরাসরি টাকা লিখুন। তারিখের হেডারে ক্লিক করে সবার টার্গেট বসাতে বা ছুটি (Off-Day) দিতে পারবেন।
              </span>
            </div>
            <div className="flex items-center gap-2">
              {dirtyCount > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setDirtyCells({})}
                    className="px-3 py-1 bg-white border border-slate-300 text-slate-700 rounded-lg font-bold hover:bg-slate-100"
                  >
                    বাতিল ({toBanglaDigits(dirtyCount)})
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={handleSaveDirtyCells}
                    className="px-4 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-black flex items-center gap-1.5 shadow-sm disabled:opacity-60"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>
                      {isSaving
                        ? 'সংরক্ষণ হচ্ছে...'
                        : `পরিবর্তন সেভ করুন (${toBanglaDigits(dirtyCount)})`}
                    </span>
                  </button>
                </>
              )}
              {dirtyCount === 0 && (
                <button
                  type="button"
                  onClick={() => setIsEditMode(false)}
                  className="px-3 py-1 bg-white border border-amber-300 text-amber-900 rounded-lg font-bold hover:bg-amber-100"
                >
                  এডিট বন্ধ করুন
                </button>
              )}
            </div>
          </div>
        )}

        {/* Clear Confirmation Inline Banner */}
        {clearConfirmMode !== 'none' && (
          <div className="bg-rose-50 border border-rose-300 rounded-xl p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
            <div className="flex items-start gap-2 text-rose-950">
              <AlertTriangle className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" />
              <div>
                <p className="font-black">
                  {clearConfirmMode === 'jan_nov'
                    ? `জানুয়ারি–নভেম্বর ${toBanglaDigits(sheetYear)} এর ডাটা মুছতে চান? (ডিসেম্বর ${toBanglaDigits(sheetYear)} অক্ষত থাকবে)`
                    : clearConfirmMode === 'all_demo'
                    ? 'সকল মাসের কালেকশন রেকর্ড সম্পূর্ণভাবে মুছে ফেলতে চান?'
                    : `শুধুমাত্র ${ENGLISH_MONTHS[sheetMonth]}-${sheetYear} মাসের কালেকশন মুছে ফেলতে চান?`}
                </p>
                <p className="text-[11px] text-rose-800 mt-0.5">
                  সদস্য তালিকা (নাম, ক্রমিক ও দৈনিক টার্গেট) অক্ষত থাকবে।
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isClearing}
                onClick={() => setClearConfirmMode('none')}
                className="px-3 py-1.5 bg-white border border-slate-300 text-slate-700 rounded-lg font-bold"
              >
                না, থাক
              </button>
              {clearConfirmMode === 'jan_nov' && (
                <button
                  type="button"
                  disabled={isClearing}
                  onClick={() => setClearConfirmMode('all_demo')}
                  className="px-3 py-1.5 bg-amber-100 border border-amber-300 text-amber-950 rounded-lg font-bold"
                >
                  ডিসেম্বরসহ সব মুছতে চাই
                </button>
              )}
              <button
                type="button"
                disabled={isClearing}
                onClick={handleConfirmClear}
                className="px-3.5 py-1.5 bg-rose-700 hover:bg-rose-800 text-white rounded-lg font-black disabled:opacity-50"
              >
                {isClearing ? 'মুছে ফেলা হচ্ছে...' : 'হ্যাঁ, মুছে ফেলুন'}
              </button>
            </div>
          </div>
        )}

        {/* Duplicate Client Detector & 1-Click Merge Banner */}
        {isAdmin && duplicatePairs.length > 0 && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 space-y-2.5 text-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start gap-2 text-amber-950">
                <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                <div>
                  <p className="font-black">
                    ডুপ্লিকেট ক্লায়েন্ট শনাক্ত হয়েছে: {toBanglaDigits(duplicatePairs.length)} জন সদস্য শিটে ২ বার দেখাচ্ছে
                  </p>
                  <p className="text-[11px] text-amber-900">
                    মার্জ করলে উভয় সারির সকল দিনের টাকা ১ জায়গায় একত্রিত হবে এবং অতিরিক্ত সারি মুছে যাবে।
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowDupDetails((v) => !v)}
                  className="px-2.5 py-1.5 bg-white border border-amber-300 text-amber-950 rounded-lg font-bold"
                >
                  {showDupDetails ? 'তালিকা লুকান' : `তালিকা দেখুন (${toBanglaDigits(duplicatePairs.length)})`}
                </button>
                <button
                  type="button"
                  disabled={isMergingDups}
                  onClick={handleMergeDetectedDuplicates}
                  className="px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-black shadow-xs disabled:opacity-50"
                >
                  {isMergingDups ? 'মার্জ হচ্ছে...' : 'এক ক্লিকে সব ডুপ্লিকেট মার্জ করুন'}
                </button>
              </div>
            </div>

            {showDupDetails && (
              <div className="bg-white border border-amber-200 rounded-lg p-2 max-h-48 overflow-y-auto divide-y divide-slate-100">
                {duplicatePairs.map((p) => {
                  const checked = !uncheckedDupIds[p.duplicate.id];
                  return (
                    <label
                      key={p.duplicate.id}
                      className="flex items-center justify-between gap-2 py-1.5 px-1 cursor-pointer hover:bg-amber-50/40"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setUncheckedDupIds((prev) => ({
                              ...prev,
                              [p.duplicate.id]: !e.target.checked
                            }))
                          }
                          className="w-3.5 h-3.5 accent-emerald-700 shrink-0"
                        />
                        <span className="font-bold text-slate-900 truncate">
                          #{p.primary.sl} {p.primary.nameEn || p.primary.nameBn} (৳
                          {p.primaryTotalAmount.toLocaleString('bn-BD')})
                        </span>
                        <span className="text-slate-400 font-black">⟷</span>
                        <span className="font-bold text-rose-700 truncate">
                          #{p.duplicate.sl} {p.duplicate.nameEn || p.duplicate.nameBn} (৳
                          {p.duplicateTotalAmount.toLocaleString('bn-BD')})
                        </span>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 bg-amber-100 text-amber-900 rounded shrink-0">
                        {p.reason}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Status Feedback Banner */}
        {statusBanner && (
          <div
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between border ${
              statusBanner.type === 'success'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                : 'bg-rose-50 border-rose-300 text-rose-950'
            }`}
          >
            <div className="flex items-center gap-2">
              {statusBanner.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{statusBanner.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              className="text-slate-500 hover:text-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* EMPTY YEAR ISOLATION STATE */}
      {yearMembers.length === 0 && (
        <div className="p-8 sm:p-12 text-center bg-slate-50/70 border-b border-slate-200 space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center mx-auto border border-emerald-200">
            <FileSpreadsheet className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-lg mx-auto">
            <h4 className="text-base font-black text-slate-900">
              {toBanglaDigits(sheetYear)} সালের শিটে কোনো সদস্য বা হিসাব নেই
            </h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              ২০২৬ ও ২০২৭ সালের হিসাব সম্পূর্ণ আলাদা রাখা হয়েছে। {toBanglaDigits(sheetYear)} সালের জন্য নতুন সদস্য যোগ করুন অথবা আপনার এক্সেল/গুগল শিট ফাইল আপলোড করুন।
            </p>
          </div>
          {isAdmin && (
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleOpenQuickAddMember}
                className="px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-sm transition active:scale-95"
              >
                <UserPlus className="w-4 h-4 text-amber-300" />
                <span>নতুন সদস্য যোগ করুন ({toBanglaDigits(sheetYear)})</span>
              </button>
              <button
                type="button"
                onClick={() => directFileUploadRef.current?.click()}
                className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-sm transition active:scale-95"
              >
                <Upload className="w-4 h-4 text-amber-300" />
                <span>শিট আপলোড (.xlsx / .csv)</span>
              </button>
              <button
                type="button"
                onClick={handleOpenImportModal}
                className="px-4 py-2 bg-white hover:bg-slate-100 text-teal-900 border border-teal-300 rounded-xl text-xs font-black flex items-center gap-1.5 transition"
              >
                <ClipboardPaste className="w-4 h-4 text-teal-700" />
                <span>কপি-পেস্ট ইমপোর্ট</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* VIEW 1: EXACT GOOGLE SHEET MONTHLY MATRIX (1-31) */}
      {viewMode === 'month' && yearMembers.length > 0 && (
        <>
          {/* Selected Month Instant Overview Cards */}
          <div className="print:hidden px-3 sm:px-4 py-2.5 bg-gradient-to-r from-emerald-50 via-white to-amber-50 border-b border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 flex items-center justify-between shadow-2xs">
              <div>
                <div className="text-[10px] font-bold text-slate-500">নির্বাচিত মাস</div>
                <div className="font-black text-slate-900">
                  {BANGLA_MONTHS[sheetMonth]} {toBanglaDigits(sheetYear)}
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 font-black text-[10px]">
                {toBanglaDigits(activeDaysInMonthCount)} দিন
              </span>
            </div>

            <div className="bg-white border border-emerald-200 rounded-xl px-3 py-2 flex items-center justify-between shadow-2xs">
              <div>
                <div className="text-[10px] font-bold text-emerald-700">এই মাসে মোট জমা</div>
                <div className="font-black text-emerald-950 font-mono text-sm">
                  ৳{columnFooterTotals.grandMonthlyTotal.toLocaleString('bn-BD')}
                </div>
              </div>
              {effectiveDueDayLimit > 0 && (
                <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                  {toBanglaDigits(effectiveDueDayLimit)} তাং: ৳{(columnFooterTotals.dayTotals[effectiveDueDayLimit - 1] || 0).toLocaleString('bn-BD')}
                </span>
              )}
            </div>

            <div className="bg-white border border-rose-200 rounded-xl px-3 py-2 flex items-center justify-between shadow-2xs">
              <div>
                <div className="text-[10px] font-bold text-rose-700">মাসের মোট বকেয়া / ব্যালেন্স</div>
                <div className={`font-black font-mono text-sm ${columnFooterTotals.grandSignedDue < 0 ? 'text-rose-700' : 'text-emerald-800'}`}>
                  {columnFooterTotals.grandSignedDue > 0 ? '+' : ''}৳{columnFooterTotals.grandSignedDue.toLocaleString('bn-BD')}
                </div>
              </div>
              <span className="text-[10px] font-bold text-amber-900 bg-[#FFFF00] px-2 py-0.5 rounded-md border border-amber-300">
                বকেয়া: {toBanglaDigits(columnFooterTotals.unpaidMembersCount)} জন
              </span>
            </div>

            <div className="bg-white border border-amber-200 rounded-xl px-3 py-2 flex items-center justify-between shadow-2xs">
              <div className="space-y-0.5">
                <div className="text-[10px] font-bold text-slate-600">ঘরের রঙ নির্দেশিকা</div>
                <div className="flex items-center gap-2 text-[10px] font-bold">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#FFFF00] border border-slate-400 inline-block" />
                    বাকি (খালি ঘর)
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-xs bg-white border border-slate-400 inline-block" />
                    জমা হয়েছে
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="matrix-scroll-wrapper overflow-x-auto max-h-[650px] border-b border-slate-300">
            <table className="matrix-table w-full border-collapse text-[11px] select-none">
              <thead className="sticky top-0 z-30">
                {/* ROW 1: Yellow Banner "Bazar Samithi-2026" */}
                <tr>
                  <th
                    rowSpan={2}
                    className="matrix-sticky-col sticky left-0 z-40 bg-slate-100 border border-slate-400 px-1.5 py-1 text-center font-black text-slate-900 min-w-[54px] w-[54px] align-bottom"
                  >
                    Daily
                    <br />
                    Target
                  </th>
                  <th
                    colSpan={2}
                    className="matrix-sticky-col sticky left-[54px] z-40 bg-[#FFFF00] border border-slate-400 px-1 py-1"
                  />
                  <th
                    colSpan={daysInMonth + 3}
                    className="bg-[#FFFF00] border border-slate-400 py-1.5 text-center text-sm sm:text-base font-black text-slate-950 tracking-wide"
                  >
                    Bazar Samithi-{sheetYear}
                  </th>
                </tr>

              {/* ROW 2: Sl | Name | 1..31 | Monthly Total | Monthly Due */}
              <tr>
                <th className="matrix-sticky-col sticky left-[54px] z-40 bg-[#FFFF00] border border-slate-400 px-1 py-1 text-center font-black text-slate-950 min-w-[36px] w-[36px]">
                  Sl
                </th>
                <th className="matrix-sticky-col sticky left-[90px] z-40 bg-[#FFFF00] border border-slate-400 px-2 py-1 text-left font-black text-slate-950 min-w-[155px] w-[155px] shadow-[2px_0_4px_-2px_rgba(0,0,0,0.2)]">
                  Name
                </th>
                {dayNumbers.map((d) => {
                  const dateStr = `${monthKey}-${String(d).padStart(2, '0')}`;
                  const isOff = Boolean(offDays[dateStr]);
                  const isTodayCell = dateStr === todayISO;
                  return (
                    <th
                      key={d}
                      onClick={() => {
                        if (isAdmin) {
                          setActiveDayMenu(activeDayMenu === d ? null : d);
                        }
                      }}
                      title={
                        isOff
                          ? `${dateStr}: ছুটি (Off-Day) — ক্লিক করে পরিবর্তন করুন`
                          : isAdmin
                          ? `${dateStr}: ক্লিক করে দ্রুত এন্ট্রি / ছুটি দিন`
                          : dateStr
                      }
                      className={`relative border border-slate-400 px-1 py-1 text-center font-black min-w-[46px] ${
                        isAdmin ? 'cursor-pointer hover:brightness-95' : ''
                      } ${
                        isOff
                          ? 'bg-slate-300 text-slate-700'
                          : isTodayCell
                          ? 'bg-amber-300 text-slate-950 ring-1 ring-inset ring-emerald-700'
                          : 'bg-[#FFFF00] text-slate-950'
                      }`}
                    >
                      <div>{d}</div>
                      {isOff && (
                        <div className="text-[8px] leading-none text-rose-700 font-bold">OFF</div>
                      )}

                      {activeDayMenu === d && isAdmin && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="print:hidden absolute left-1/2 -translate-x-1/2 top-full mt-1 z-50 w-44 bg-white border border-slate-300 rounded-xl shadow-xl p-1.5 text-left font-sans"
                        >
                          <div className="px-2 py-1 text-[10px] font-black text-slate-500 border-b border-slate-100 mb-1 flex items-center justify-between">
                            <span>{dateStr}</span>
                            <button
                              type="button"
                              onClick={() => setActiveDayMenu(null)}
                              className="text-slate-400 hover:text-slate-700"
                            >
                              ✕
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setIsEditMode(true);
                              handleQuickFillDay(d, 'fill_target');
                            }}
                            className="w-full text-left px-2 py-1.5 rounded-lg text-[11px] font-bold text-emerald-800 hover:bg-emerald-50"
                          >
                            ✓ সবার দৈনিক টার্গেট বসান
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsEditMode(true);
                              handleQuickFillDay(d, 'clear_day');
                            }}
                            className="w-full text-left px-2 py-1.5 rounded-lg text-[11px] font-bold text-rose-700 hover:bg-rose-50"
                          >
                            ✕ এই দিনের সব টাকা মুছুন
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              toggleOffDay(dateStr, !isOff, 'সমিতির কালেকশন বন্ধ (ছুটি)');
                              setActiveDayMenu(null);
                            }}
                            className="w-full text-left px-2 py-1.5 rounded-lg text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                          >
                            {isOff ? '↺ ছুটি বাতিল করুন' : '⛔ ছুটি (Off-Day) চিহ্নিত করুন'}
                          </button>
                        </div>
                      )}
                    </th>
                  );
                })}
                <th className="bg-[#FFFF00] border border-slate-400 px-2 py-1 text-center font-black text-slate-950 min-w-[82px]">
                  Monthly Total
                </th>
                <th className="bg-[#FFFF00] border border-slate-400 px-2 py-1 text-center font-black text-slate-950 min-w-[78px]">
                  Monthly Due
                </th>
                <th className="bg-[#FFFF00] border border-slate-400 px-2 py-1 text-left font-black text-slate-950 min-w-[130px]">
                  বকেয়া তারিখ
                </th>
              </tr>

              {/* ROW 3: Peach Month Header */}
              <tr>
                <th
                  colSpan={3}
                  className="matrix-sticky-col sticky left-0 z-40 bg-[#F9CB9C] border border-slate-400 px-2 py-1 text-center text-[10px] font-bold text-slate-800 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.2)]"
                >
                  {BANGLA_MONTHS[sheetMonth]} {toBanglaDigits(sheetYear)} ({toBanglaDigits(activeDaysInMonthCount)} দিন)
                </th>
                <th
                  colSpan={daysInMonth + 3}
                  className="bg-[#F9CB9C] border border-slate-400 py-1 text-center text-xs sm:text-sm font-black text-slate-950"
                >
                  {ENGLISH_MONTHS[sheetMonth]}-{sheetYear}
                </th>
              </tr>
            </thead>

            <tbody>
              {matrixRows.map(({ member, dayValues, monthlyTotal, signedDue, unpaidDayNums }) => (
                <tr key={member.id} className="hover:brightness-[0.98]">
                  {/* Daily Target */}
                  <td className="matrix-sticky-col sticky left-0 z-10 bg-white border border-slate-300 px-1.5 py-1 text-right font-mono font-bold text-slate-800">
                    {member.dailyTarget}
                  </td>

                  {/* Sl */}
                  <td className="matrix-sticky-col sticky left-[54px] z-10 bg-white border border-slate-300 px-1 py-1 text-center font-mono font-bold text-slate-700">
                    {member.sl}
                  </td>

                  {/* Name (#CFE2F3 light blue matching user's sheet) */}
                  <td className="matrix-sticky-col sticky left-[90px] z-10 bg-[#CFE2F3] border border-slate-300 px-2 py-1 text-left font-bold text-slate-950 whitespace-nowrap shadow-[2px_0_4px_-2px_rgba(0,0,0,0.18)]">
                    <div className="truncate max-w-[148px]" title={`${member.nameEn} (${member.nameBn})`}>
                      {member.nameEn || member.nameBn}
                    </div>
                    {showBanglaSubName && member.nameBn && (
                      <div className="text-[9px] text-slate-700 font-semibold leading-tight truncate max-w-[148px]">
                        {member.nameBn}
                      </div>
                    )}
                  </td>

                  {/* 1..31 Day Cells */}
                  {dayNumbers.map((d, dIdx) => {
                    const dateStr = `${monthKey}-${String(d).padStart(2, '0')}`;
                    const amount = dayValues[dIdx];
                    const isOff = Boolean(offDays[dateStr]);
                    const isDirty = Object.prototype.hasOwnProperty.call(
                      dirtyCells,
                      `${member.id}__${dateStr}`
                    );
                    const shouldHighlightUnpaidYellow =
                      !isOff &&
                      amount === 0 &&
                      activeDayCutoffISO !== '' &&
                      dateStr <= activeDayCutoffISO;

                    return (
                      <td
                        key={d}
                        className={`border border-slate-300 p-0 text-right font-mono ${
                          isOff
                            ? 'bg-slate-200 text-slate-400'
                            : isDirty
                            ? 'bg-emerald-100 text-emerald-950 font-black'
                            : amount > 0
                            ? 'bg-white text-slate-950 font-medium'
                            : shouldHighlightUnpaidYellow
                            ? 'bg-[#FFFF00]'
                            : isFutureCalendarMonth
                            ? 'bg-slate-50/70'
                            : 'bg-slate-50'
                        }`}
                      >
                        {isEditMode ? (
                          <input
                            type="text"
                            inputMode="numeric"
                            value={amount > 0 ? String(amount) : ''}
                            placeholder={isOff ? 'OFF' : ''}
                            disabled={isOff}
                            onChange={(e) => handleCellChange(member.id, dateStr, e.target.value)}
                            className="w-full h-full min-w-[44px] px-1 py-1 text-right bg-transparent focus:bg-sky-50 focus:outline-none focus:ring-1 focus:ring-emerald-600 font-mono text-[11px]"
                          />
                        ) : (
                          <div className="px-1 py-1 min-h-[22px] leading-tight">
                            {amount > 0 ? amount : isOff ? 'OFF' : ''}
                          </div>
                        )}
                      </td>
                    );
                  })}

                  {/* Monthly Total */}
                  <td className="bg-slate-50 border border-slate-400 px-1.5 py-1 text-right font-mono font-black text-slate-950">
                    {monthlyTotal}
                  </td>

                  {/* Monthly Due */}
                  <td
                    className={`border border-slate-400 px-1.5 py-1 text-right font-mono font-black ${
                      signedDue < 0
                        ? 'bg-rose-50 text-rose-700'
                        : signedDue > 0
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'bg-white text-slate-900'
                    }`}
                  >
                    {signedDue > 0 ? `+${signedDue}` : signedDue}
                  </td>

                  {/* Exact Unpaid Dates */}
                  <td
                    className={`border border-slate-400 px-2 py-1 text-left text-[10px] font-bold whitespace-nowrap ${
                      unpaidDayNums.length > 0
                        ? 'bg-amber-50 text-rose-800'
                        : activeDaysInMonthCount > 0
                        ? 'bg-emerald-50/70 text-emerald-800'
                        : 'bg-slate-50 text-slate-400'
                    }`}
                  >
                    {unpaidDayNums.length > 0
                      ? `${toBanglaDigits(unpaidDayNums.length)} দিন (${unpaidDayNums.map((d) => toBanglaDigits(d)).join(', ')})`
                      : activeDaysInMonthCount > 0
                      ? '✓ পরিশোধিত'
                      : '-'}
                  </td>
                </tr>
              ))}
            </tbody>

            {/* FOOTER TOTALS ROW */}
            <tfoot className="sticky bottom-0 z-20">
              <tr className="bg-slate-900 text-white font-mono font-black text-[11px]">
                <td
                  colSpan={3}
                  className="matrix-sticky-col sticky left-0 z-30 bg-slate-900 border border-slate-600 px-2 py-1.5 text-right text-amber-300"
                >
                  মোট ({toBanglaDigits(matrixRows.length)} জন)
                </td>
                {columnFooterTotals.dayTotals.map((tot, i) => (
                  <td key={i} className="border border-slate-700 px-1 py-1.5 text-right">
                    {tot > 0 ? tot : '-'}
                  </td>
                ))}
                <td className="border border-slate-600 px-1.5 py-1.5 text-right text-emerald-300">
                  {columnFooterTotals.grandMonthlyTotal}
                </td>
                <td
                  className={`border border-slate-600 px-1.5 py-1.5 text-right ${
                    columnFooterTotals.grandSignedDue < 0 ? 'text-rose-300' : 'text-emerald-300'
                  }`}
                >
                  {columnFooterTotals.grandSignedDue > 0
                    ? `+${columnFooterTotals.grandSignedDue}`
                    : columnFooterTotals.grandSignedDue}
                </td>
                <td className="border border-slate-600 px-2 py-1.5 text-left text-amber-200 font-sans text-[10px]">
                  বকেয়া সদস্য: {toBanglaDigits(columnFooterTotals.unpaidMembersCount)} জন
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        </>
      )}

      {/* VIEW 2: MULTI-MONTH SUMMARY (JAN-NOV OR FULL YEAR 2026 / 2027) */}
      {viewMode === 'jan_nov_summary' && yearMembers.length > 0 && (
        <div className="space-y-3 p-3 sm:p-4">
          <div className="print:hidden bg-indigo-50/70 border border-indigo-200 rounded-2xl p-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-black text-indigo-950">হিসাবের পরিসর:</span>
              <select
                value={summaryStartMonth}
                onChange={(e) => setSummaryStartMonth(Number(e.target.value))}
                className="bg-white border border-indigo-300 rounded-lg px-2 py-1 font-bold text-slate-900"
              >
                {BANGLA_MONTHS.map((m, i) => (
                  <option key={m} value={i}>
                    {m} ({ENGLISH_MONTHS[i].slice(0, 3)})
                  </option>
                ))}
              </select>
              <span className="font-bold text-indigo-700">থেকে</span>
              <select
                value={summaryEndMonth}
                onChange={(e) => setSummaryEndMonth(Number(e.target.value))}
                className="bg-white border border-indigo-300 rounded-lg px-2 py-1 font-bold text-slate-900"
              >
                {BANGLA_MONTHS.map((m, i) => (
                  <option key={m} value={i}>
                    {m} ({ENGLISH_MONTHS[i].slice(0, 3)})
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  setSummaryStartMonth(0);
                  setSummaryEndMonth(10);
                }}
                className={`px-2.5 py-1 rounded-lg font-bold border ${
                  summaryStartMonth === 0 && summaryEndMonth === 10
                    ? 'bg-indigo-700 text-white border-indigo-800'
                    : 'bg-white text-indigo-900 border-indigo-200 hover:bg-indigo-100'
                }`}
              >
                জানু–নভেঃ
              </button>
              <button
                type="button"
                onClick={() => {
                  setSummaryStartMonth(0);
                  setSummaryEndMonth(11);
                }}
                className={`px-2.5 py-1 rounded-lg font-bold border ${
                  summaryStartMonth === 0 && summaryEndMonth === 11
                    ? 'bg-indigo-700 text-white border-indigo-800'
                    : 'bg-white text-indigo-900 border-indigo-200 hover:bg-indigo-100'
                }`}
              >
                সারা বছর (জানু–ডিসেঃ)
              </button>

              <span className="px-2 py-0.5 bg-white border border-indigo-200 rounded-md font-bold text-indigo-900">
                মোট কার্যদিবস: {toBanglaDigits(janNovSummaryData.totalRangeActiveDays)} দিন
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() =>
                  setSummaryFilter((f) => (f === 'all' ? 'dues_only' : 'all'))
                }
                className={`px-3 py-1 rounded-lg font-bold border transition ${
                  summaryFilter === 'dues_only'
                    ? 'bg-rose-700 text-white border-rose-800'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                {summaryFilter === 'dues_only' ? '✓ শুধু বকেয়া সদস্য' : 'শুধু বকেয়া দেখুন'}
              </button>

              <button
                type="button"
                onClick={() =>
                  setSummarySort((s) => (s === 'sl' ? 'dues_desc' : 'sl'))
                }
                className="px-3 py-1 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg font-bold text-slate-800 flex items-center gap-1"
              >
                <ArrowUpDown className="w-3.5 h-3.5 text-indigo-600" />
                <span>{summarySort === 'dues_desc' ? 'সর্বোচ্চ বকেয়া আগে' : 'ক্রমিক (SL) অনুসারে'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div className="text-[11px] font-bold text-slate-500">
                নির্বাচিত সময়ের মোট টার্গেট ({SHORT_BANGLA_MONTHS[Math.min(summaryStartMonth, summaryEndMonth)]}–{SHORT_BANGLA_MONTHS[Math.max(summaryStartMonth, summaryEndMonth)]} {toBanglaDigits(sheetYear)})
              </div>
              <div className="text-lg font-black text-slate-900 font-mono mt-0.5">
                ৳{janNovSummaryData.totalExpectedAll.toLocaleString('bn-BD')}
              </div>
            </div>
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
              <div className="text-[11px] font-bold text-emerald-700">মোট আদায়কৃত টাকা</div>
              <div className="text-lg font-black text-emerald-900 font-mono mt-0.5">
                ৳{janNovSummaryData.totalPaidAll.toLocaleString('bn-BD')}
              </div>
            </div>
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-3">
              <div className="text-[11px] font-bold text-rose-700">মোট বকেয়া পাওনা (সবার বাকি)</div>
              <div className="text-lg font-black text-rose-800 font-mono mt-0.5">
                ৳{janNovSummaryData.totalDueAll.toLocaleString('bn-BD')}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[560px] border border-slate-300 rounded-xl">
            <table className="w-full border-collapse text-xs">
              <thead className="sticky top-0 z-20">
                <tr className="bg-[#FFFF00] text-slate-950 font-black border-b border-slate-400">
                  <th className="sticky left-0 z-30 bg-slate-100 border border-slate-400 p-2 text-center w-14">
                    Target
                  </th>
                  <th className="sticky left-[56px] z-30 bg-[#FFFF00] border border-slate-400 p-2 text-center w-10">
                    Sl
                  </th>
                  <th className="sticky left-[96px] z-30 bg-[#FFFF00] border border-slate-400 p-2 text-left min-w-[155px]">
                    Name
                  </th>
                  {janNovSummaryData.rangeMonths.map((mIdx) => (
                    <th
                      key={mIdx}
                      onClick={() => {
                        setSheetMonth(mIdx);
                        setViewMode('month');
                      }}
                      title="ক্লিক করে এই মাসের ১–৩১ শিট খুলুন"
                      className="border border-slate-400 p-2 text-right cursor-pointer hover:bg-amber-300 min-w-[66px]"
                    >
                      {SHORT_BANGLA_MONTHS[mIdx]}
                    </th>
                  ))}
                  <th className="bg-slate-200 border border-slate-400 p-2 text-right min-w-[85px]">
                    মোট টার্গেট
                  </th>
                  <th className="bg-emerald-200 border border-slate-400 p-2 text-right min-w-[85px]">
                    মোট জমা
                  </th>
                  <th className="bg-rose-200 border border-slate-400 p-2 text-right min-w-[95px]">
                    মোট বকেয়া / বাকি
                  </th>
                </tr>
              </thead>
              <tbody>
                {janNovSummaryData.rows.map((r) => (
                  <tr key={r.member.id} className="hover:bg-slate-50">
                    <td className="sticky left-0 z-10 bg-white border border-slate-300 px-2 py-1.5 text-right font-mono font-bold">
                      {r.member.dailyTarget}
                    </td>
                    <td className="sticky left-[56px] z-10 bg-white border border-slate-300 px-2 py-1.5 text-center font-mono font-bold">
                      {r.member.sl}
                    </td>
                    <td className="sticky left-[96px] z-10 bg-[#CFE2F3] border border-slate-300 px-2 py-1.5 font-bold text-slate-950 whitespace-nowrap">
                      <div>{r.member.nameEn || r.member.nameBn}</div>
                      {showBanglaSubName && (
                        <div className="text-[10px] text-slate-700 font-semibold">{r.member.nameBn}</div>
                      )}
                    </td>
                    {r.monthlyTotals.map((amt, idx) => (
                      <td
                        key={idx}
                        className={`border border-slate-300 px-2 py-1.5 text-right font-mono ${
                          amt > 0 ? 'bg-white text-slate-900 font-semibold' : 'bg-amber-50 text-slate-400'
                        }`}
                      >
                        {amt > 0 ? amt.toLocaleString('en-US') : '০'}
                      </td>
                    ))}
                    <td className="border border-slate-300 px-2 py-1.5 text-right font-mono text-slate-700 bg-slate-50">
                      ৳{r.totalExpected.toLocaleString('bn-BD')}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-black text-emerald-800 bg-emerald-50/50">
                      ৳{r.totalPaid.toLocaleString('bn-BD')}
                    </td>
                    <td
                      className={`border border-slate-300 px-2 py-1.5 text-right font-mono font-black ${
                        r.dueRemaining > 0
                          ? 'bg-rose-100 text-rose-800'
                          : r.advanceAmount > 0
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-white text-slate-600'
                      }`}
                    >
                      {r.dueRemaining > 0
                        ? `বাকি ৳${r.dueRemaining.toLocaleString('bn-BD')}`
                        : r.advanceAmount > 0
                        ? `অগ্রিম +৳${r.advanceAmount.toLocaleString('bn-BD')}`
                        : 'পরিশোধিত (০)'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* EXCEL / CSV / GOOGLE SHEET IMPORT MODAL */}
      {showImportModal && (
        <div className="print:hidden fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white w-full max-w-5xl rounded-2xl border border-slate-300 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="bg-emerald-900 text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Upload className="w-5 h-5 text-amber-300" />
                <div>
                  <h3 className="font-black text-sm sm:text-base">
                    গুগল শিট / এক্সেল (.xlsx / .csv) আপলোড ও কপি-পেস্ট ইমপোর্ট
                  </h3>
                  <p className="text-[11px] text-emerald-200">
                    গুগল শিট থেকে Download (.xlsx বা .csv) করে সরাসরি আপলোড দিন — জানুয়ারি থেকে নভেম্বর সব মাস একসাথে ইমপোর্ট হবে (ডিসেম্বর লাইভ থাকবে)।
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
              {/* Upload File + Year/Month */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div>
                  <label className="block text-[11px] font-black text-slate-700 mb-1">কোন সাল:</label>
                  <select
                    value={importYear}
                    disabled={workbookTabs.length > 1}
                    onChange={(e) => {
                      const nextY = e.target.value;
                      setImportYear(nextY);
                      if (rawPasteText.trim() && workbookTabs.length === 0) {
                        parseTextToRows(rawPasteText, nextY, importMonth);
                      }
                    }}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold disabled:opacity-60"
                  >
                    {selectableYears.map((y) => (
                      <option key={y} value={y}>
                        {toBanglaDigits(y)} ({y})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-black text-slate-700 mb-1">কোন মাস ইমপোর্ট করছেন:</label>
                  <select
                    value={importMonth}
                    disabled={workbookTabs.length > 1}
                    onChange={(e) => {
                      const nextM = Number(e.target.value);
                      setImportMonth(nextM);
                      if (rawPasteText.trim() && workbookTabs.length === 0) {
                        parseTextToRows(rawPasteText, importYear, nextM);
                      }
                    }}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold disabled:opacity-60"
                  >
                    {BANGLA_MONTHS.map((m, idx) => (
                      <option key={m} value={idx}>
                        {m} ({ENGLISH_MONTHS[idx]})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col justify-end">
                  <input
                    ref={modalFileUploadRef}
                    type="file"
                    accept=".xlsx,.xls,.csv,.tsv,.txt"
                    onChange={handleModalFileInputChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => modalFileUploadRef.current?.click()}
                    className="w-full py-1.5 px-3 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-black flex items-center justify-center gap-1.5 shadow-xs"
                  >
                    <Upload className="w-3.5 h-3.5 text-amber-300" />
                    <span>{uploadedFileName ? 'অন্য ফাইল আপলোড (.xlsx/.csv)' : '.xlsx / .csv ফাইল আপলোড করুন'}</span>
                  </button>
                </div>
              </div>

              {/* Multi-Sheet Excel Workbook Tabs Summary */}
              {workbookTabs.length > 0 && (
                <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 font-black text-indigo-950">
                      <Layers className="w-4 h-4 text-indigo-700" />
                      <span>
                        এক্সেল ওয়ার্কবুকে মোট {toBanglaDigits(workbookTabs.length)} টি মাস/শিট পাওয়া গেছে ({uploadedFileName}):
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setWorkbookTabs((prev) =>
                            prev.map((t) => ({ ...t, selectedForImport: t.targetMonth !== 11 || t.totalAmount > 0 }))
                          )
                        }
                        className="px-2 py-1 bg-white border border-indigo-300 text-indigo-900 rounded-lg text-[11px] font-bold"
                      >
                        সব সিলেক্ট (ডিসেম্বর বাদে ফাঁকাগুলো)
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {workbookTabs.map((tab, idx) => (
                      <div
                        key={tab.tabId}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer transition ${
                          activeImportTabIdx === idx
                            ? 'bg-indigo-700 text-white border-indigo-900 shadow-xs'
                            : tab.selectedForImport
                            ? 'bg-white text-slate-900 border-emerald-400'
                            : 'bg-slate-100 text-slate-500 border-slate-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={tab.selectedForImport}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setWorkbookTabs((prev) =>
                              prev.map((t, i) => (i === idx ? { ...t, selectedForImport: checked } : t))
                            );
                          }}
                          className="w-3.5 h-3.5 accent-emerald-600"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setActiveImportTabIdx(idx);
                            setImportYear(tab.targetYear);
                            setImportMonth(tab.targetMonth);
                          }}
                          className="text-left"
                        >
                          <span>{SHORT_BANGLA_MONTHS[tab.targetMonth]}-{toBanglaDigits(tab.targetYear)}</span>
                          <span className="ml-1 opacity-80 font-mono">
                            (৳{tab.totalAmount.toLocaleString('en-US')})
                          </span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Paste Box (when not multi-tab Excel workbook) */}
              {workbookTabs.length === 0 && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-black text-slate-800">
                      অথবা গুগল শিট থেকে কপি করে এখানে পেস্ট করুন (Ctrl+V):
                    </label>
                    {rawPasteText && (
                      <button
                        type="button"
                        onClick={() => {
                          setRawPasteText('');
                          setParsedRows([]);
                          setUploadedFileName(null);
                        }}
                        className="text-[11px] font-bold text-rose-600 hover:underline"
                      >
                        মুছে ফেলুন
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={4}
                    value={rawPasteText}
                    onChange={(e) => {
                      setRawPasteText(e.target.value);
                      parseTextToRows(e.target.value, importYear, importMonth);
                    }}
                    placeholder={`উদাহরণ:\nDaily Target\tSl\tName\t1\t2\t3...\n200\t1\tAmir Khan\t200\t200\t200...\n700\t11\tJamal\t\t\t...`}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-[11px] focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              )}

              {/* Options */}
              {activeDisplayedImportRows.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs">
                  <label className="flex items-center gap-2 font-bold text-slate-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={syncMembersFromSheet}
                      onChange={(e) => setSyncMembersFromSheet(e.target.checked)}
                      className="w-4 h-4 accent-emerald-700"
                    />
                    <span>
                      শিটের ক্রমিক (SL), ইংরেজি নাম ও দৈনিক টার্গেট অনুযায়ী সদস্য তালিকা আপডেট/যোগ করুন
                    </span>
                  </label>

                  <label className="flex items-center gap-2 font-bold text-slate-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={replaceExistingMonthData}
                      onChange={(e) => setReplaceExistingMonthData(e.target.checked)}
                      className="w-4 h-4 accent-emerald-700"
                    />
                    <span>
                      শুধু নির্বাচিত মাসের আগের এন্ট্রি মুছে নতুনগুলো বসান (অন্য মাস অক্ষত থাকবে)
                    </span>
                  </label>

                  <label className="flex items-center gap-2 font-bold text-indigo-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoTranslateImportAI}
                      onChange={(e) => setAutoTranslateImportAI(e.target.checked)}
                      className="w-4 h-4 accent-indigo-700"
                    />
                    <span className="flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <span>ইমপোর্টের সময় AI দিয়ে ইংরেজি নাম বাংলা করুন</span>
                    </span>
                  </label>
                </div>
              )}

              {/* Preview Table */}
              {activeDisplayedImportRows.length > 0 && (
                <div className="border border-slate-300 rounded-xl overflow-hidden">
                  <div className="bg-slate-100 px-3 py-2 border-b border-slate-200 flex items-center justify-between text-xs font-black text-slate-800">
                    <span>
                      প্রিভিউ ({ENGLISH_MONTHS[importMonth]}-{importYear}): {toBanglaDigits(activeDisplayedImportRows.length)} জন | মোট আদায়:{' '}
                      ৳{activeDisplayedImportRows.reduce((s, r) => s + r.sheetTotal, 0).toLocaleString('bn-BD')}
                    </span>
                    <span className="text-[11px] text-emerald-700">
                      ম্যাচ হয়েছে: {toBanglaDigits(activeDisplayedImportRows.filter((r) => r.matchedMemberId).length)} | নতুন:{' '}
                      {toBanglaDigits(activeDisplayedImportRows.filter((r) => !r.matchedMemberId).length)}
                    </span>
                  </div>
                  <div className="max-h-60 overflow-y-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] font-black text-slate-600">
                        <tr>
                          <th className="p-2">SL</th>
                          <th className="p-2">Target</th>
                          <th className="p-2">শিটের নাম</th>
                          <th className="p-2">অ্যাপের সদস্য ম্যাচিং</th>
                          <th className="p-2 text-right">এন্ট্রি দিন</th>
                          <th className="p-2 text-right">মোট টাকা</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeDisplayedImportRows.map((row) => (
                          <tr key={row.rowKey} className="hover:bg-slate-50">
                            <td className="p-2 font-mono font-bold">{row.sheetSl}</td>
                            <td className="p-2 font-mono">{row.sheetTarget}</td>
                            <td className="p-2 font-bold text-slate-900">{row.sheetName}</td>
                            <td className="p-2">
                              <select
                                value={row.matchedMemberId}
                                onChange={(e) => handleUpdateRowMatch(row.rowKey, e.target.value)}
                                className={`w-full border rounded-lg px-2 py-1 text-[11px] font-bold ${
                                  row.matchedMemberId
                                    ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                                    : 'bg-amber-50 border-amber-300 text-amber-950'
                                }`}
                              >
                                <option value="">
                                  + নতুন সদস্য তৈরি করুন ({row.sheetName}, SL #{row.sheetSl})
                                </option>
                                {importYearMembers.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    #{m.sl} — {m.nameEn} ({m.nameBn}) [৳{m.dailyTarget}]
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="p-2 text-right font-mono">
                              {Object.keys(row.dayAmounts).length} দিন
                            </td>
                            <td className="p-2 text-right font-mono font-black text-emerald-800">
                              ৳{row.sheetTotal.toLocaleString('en-US')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="bg-slate-100 px-5 py-3 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="px-4 py-2 bg-white border border-slate-300 text-slate-700 rounded-xl text-xs font-bold hover:bg-slate-50"
              >
                বন্ধ করুন
              </button>
              <button
                type="button"
                disabled={isImporting || totalSelectedTabsCount === 0}
                onClick={handleExecuteImport}
                className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-sm disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>
                  {isImporting
                    ? 'ইমপোর্ট হচ্ছে...'
                    : workbookTabs.length > 0
                    ? `নির্বাচিত ${toBanglaDigits(totalSelectedTabsCount)} টি মাস ইমপোর্ট করুন`
                    : `${ENGLISH_MONTHS[importMonth]}-${importYear} ডাটা সংরক্ষণ করুন`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QUICK ADD MEMBER MODAL (YEAR-ISOLATED FOR 2026 / 2027) */}
      {showAddMemberModal && (
        <div className="print:hidden fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white w-full max-w-md rounded-2xl border border-slate-300 shadow-2xl overflow-hidden">
            <div className="bg-indigo-900 text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-amber-300" />
                <div>
                  <h3 className="font-black text-sm">
                    নতুন সদস্য যোগ করুন ({toBanglaDigits(sheetYear)} সাল)
                  </h3>
                  <p className="text-[11px] text-indigo-200">
                    এই সদস্য শুধুমাত্র {toBanglaDigits(sheetYear)} সালের শিটে যুক্ত হবে
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddMemberModal(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleQuickAddMemberSubmit} className="p-4 sm:p-5 space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">ক্রমিক (SL):</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={quickMemberForm.sl}
                    onChange={(e) => setQuickMemberForm((p) => ({ ...p, sl: e.target.value }))}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-xl font-mono font-bold text-slate-900"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">দৈনিক টার্গেট (৳): *</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={quickMemberForm.dailyTarget}
                    onChange={(e) => setQuickMemberForm((p) => ({ ...p, dailyTarget: e.target.value }))}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-xl font-black text-emerald-900"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[100, 200, 300, 500, 700, 1000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setQuickMemberForm((p) => ({ ...p, dailyTarget: String(amt) }))}
                    className="px-2 py-0.5 bg-slate-100 hover:bg-emerald-100 border border-slate-200 rounded-lg font-bold text-slate-700"
                  >
                    ৳{amt}
                  </button>
                ))}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-bold text-slate-700">সদস্যের নাম (বাংলায়): *</label>
                  <button
                    type="button"
                    disabled={isAiTranslatingNames}
                    onClick={handleAiFillQuickMember}
                    className="px-2 py-0.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-md font-bold text-[10px] inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <Sparkles className="w-3 h-3 text-indigo-600" />
                    <span>{isAiTranslatingNames ? 'হচ্ছে...' : 'AI বাংলা'}</span>
                  </button>
                </div>
                <input
                  type="text"
                  required
                  placeholder="যেমন: আমির খান"
                  value={quickMemberForm.nameBn}
                  onChange={(e) => setQuickMemberForm((p) => ({ ...p, nameBn: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">ইংরেজি নাম (ঐচ্ছিক):</label>
                <input
                  type="text"
                  placeholder="যেমন: Amir Khan"
                  value={quickMemberForm.nameEn}
                  onChange={(e) => setQuickMemberForm((p) => ({ ...p, nameEn: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">দোকান / প্রতিষ্ঠান:</label>
                  <input
                    type="text"
                    placeholder="যেমন: খান স্টোর"
                    value={quickMemberForm.shopNameBn}
                    onChange={(e) => setQuickMemberForm((p) => ({ ...p, shopNameBn: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">মোবাইল নম্বর:</label>
                  <input
                    type="text"
                    placeholder="01819-XXXXXX"
                    value={quickMemberForm.phone}
                    onChange={(e) => setQuickMemberForm((p) => ({ ...p, phone: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddMemberModal(false)}
                  disabled={isAddingMember}
                  className="px-4 py-2 border border-slate-300 rounded-xl font-bold text-slate-600 hover:bg-slate-100"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={isAddingMember}
                  className="px-5 py-2 bg-indigo-700 hover:bg-indigo-800 text-white rounded-xl font-black shadow-sm disabled:opacity-50"
                >
                  {isAddingMember ? 'সংরক্ষণ হচ্ছে...' : `${toBanglaDigits(sheetYear)} এ যোগ করুন`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
