import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import {
  Member,
  CollectionRecord,
  LoanRecord,
  NoticeConfig,
  UserSession,
  UserRole,
  OffDayRecord,
  FinalSubmissionState,
  MonthlySummary,
  MonthlyDueDateItem,
  MonthlyExtraDateItem,
  DueAdjustmentItem,
  YearArchiveData
} from '../types';
import { INITIAL_MEMBERS, generateInitialCollections, INITIAL_LOANS, INITIAL_NOTICES } from '../data/initialData';
import {
  formatLocalDateISO,
  formatBanglaMonthYear,
  getDaysInMonth,
  addDaysISO
} from '../utils/dateUtils';
import {
  fetchAllFromGoogleSheet,
  syncAllToGoogleSheet,
  pushBatchCollectionToSheet,
  pushNewMemberToSheet,
  pushLoanToSheet,
  pushLoanRepaymentToSheet,
  buildMonthlyMatrixBackupPayloads,
  pushMonthlyMatricesToSheet,
  buildDailySheetBackupPayload,
  pushDailySheetToSheet
} from '../services/googleSheetService';
import {
  seedInitialDataIfEmpty,
  performOneTimeCleanWipeIfNeeded,
  subscribeToMembers,
  subscribeToCollections,
  subscribeToLoans,
  subscribeToNotices,
  subscribeToOffDays,
  subscribeToFinalSubmission,
  subscribeToActiveYear,
  saveActiveYearToCloud,
  subscribeToGoogleSheetConfig,
  saveGoogleSheetConfigToCloud,
  subscribeToArchivedYears,
  saveYearArchiveToCloud,
  loadYearArchiveFromCloud,
  saveMemberToCloud,
  saveMembersBatchToCloud,
  deleteMemberFromCloud,
  deleteMembersBatchFromCloud,
  clearAllMembersFromCloud,
  saveBatchCollectionToCloud,
  updateCollectionRecordInCloud,
  deleteCollectionRecordFromCloud,
  deleteCollectionsBatchFromCloud,
  clearOnlyCollectionsInCloud,
  saveLoanToCloud,
  updateLoanInCloud,
  updateLoansBatchInCloud,
  saveNoticesToCloud,
  saveOffDaysToCloud,
  saveFinalSubmissionToCloud,
  clearFinancialDataInCloud,
  isCloudQuotaExceeded,
  isFirestoreQuotaError,
  onFirestoreQuotaChange,
  waitForConnectionProbe
} from '../services/firestoreService';
import {
  transliterateMembersToBengaliAI,
  needsBengaliConversion,
  hasLatinLetters
} from '../services/memberAiService';
import { toEnglishDigitsStr, findBestMemberMatch } from '../utils/memberDedupe';
import {
  getNextAvailableMemberId,
  isStandardMemberId,
  normalizeDatasetMemberIds
} from '../utils/memberIdUtils';
import {
  safeLocalStorageSetItem,
  pruneHeavyArchiveLocalStorageOnBoot,
  idbGetJson,
  idbSetJson
} from '../utils/safeStorage';

export interface MemberFinancialSummary {
  member: Member;
  totalDeposited: number;
  totalLoanTaken: number;
  totalLoanRepaid: number;
  activeLoanBalance: number;
  netSavingsBalance: number; // Deposit - Active Loan
  yearlyTarget: number; // 365 * dailyTarget
  daysElapsed: number;
  expectedDepositTillDate: number;
  currentDues: number; // expectedDepositTillDate - totalDeposited
  surplusAmount: number;
  remainingYearlyTarget: number;
  unpaidDaysCount: number;
  unpaidDates: string[];
  extraDepositDates: MonthlyExtraDateItem[];
  adjustedDueDates: DueAdjustmentItem[];
  monthlySummaries: MonthlySummary[];
  history: CollectionRecord[];
  activeLoans: LoanRecord[];
}

interface SomitiContextType {
  members: Member[];
  collections: CollectionRecord[];
  loans: LoanRecord[];
  notices: NoticeConfig;
  userSession: UserSession;
  selectedDate: string;
  setSelectedDate: (date: string) => void;
  // Auth
  login: (role: UserRole, idOrPhone?: string, pin?: string) => { success: boolean; message?: string };
  logout: () => void;
  setUserSession: React.Dispatch<React.SetStateAction<UserSession>>;
  // Members
  addMember: (newMember: Omit<Member, 'id' | 'sl'>) => void;
  updateMember: (member: Member) => void;
  deleteMember: (id: string) => void;
  clearAllDemoMembers: () => void;
  updateMemberDailyTarget: (memberId: string, newTarget: number) => void;
  translateMemberNamesWithAI: (options?: {
    year?: string;
    onlyNonBengali?: boolean;
  }) => Promise<{ success: boolean; updatedCount: number; message: string }>;
  // Collections
  recordSingleCollection: (
    memberId: string,
    amount: number,
    collectionDate: string,
    collectorName?: string
  ) => void;
  recordBatchCollection: (
    items: Array<{ memberId: string; amount: number }>,
    collectionDate: string,
    collectorName: string
  ) => void;
  editCollectionRecord: (id: string, newAmount: number, editNote: string) => void;
  deleteCollectionRecord: (id: string) => void;
  addOrEditCollectionByAdmin: (memberId: string, date: string, amount: number, note: string) => void;
  saveMonthlyMatrixData: (params: {
    year: string;
    upserts: Array<{ memberId: string; date: string; amount: number }>;
    deletePairs?: Array<{ memberId: string; date: string }>;
    clearMonthKeys?: string[];
    updatedMembers?: Member[];
    newMembers?: Member[];
  }) => Promise<{ savedCount: number; deletedCount: number; membersUpdated: number }>;
  mergeMultipleDuplicatePairs: (
    pairs: Array<{ primaryId: string; duplicateId: string }>,
    targetYear?: string
  ) => Promise<{ mergedCount: number }>;
  clearAllCollectionsOnly: () => Promise<void>;
  // Off-days & Evening Final Submission
  offDays: Record<string, OffDayRecord>;
  finalSubmission: FinalSubmissionState | null;
  toggleOffDay: (date: string, isOff: boolean, reason?: string) => void;
  markFinalSubmission: (date: string, collectorName?: string) => { success: boolean; message: string };
  // New Year Reset & Multi-Year Archiving
  runningYear: string;
  selectedYear: string;
  availableYears: string[];
  archivedYears: string[];
  isViewingArchive: boolean;
  isLoadingArchive: boolean;
  activeArchiveInfo: YearArchiveData | null;
  archiveMap: Record<string, YearArchiveData>;
  ensureYearArchiveLoaded: (year: string) => Promise<YearArchiveData | null>;
  switchYear: (year: string) => Promise<void>;
  resetFinancialDataForNewYear: (
    archiveYearLabel?: string,
    nextRunningYear?: string,
    carryOverMembers?: boolean
  ) => Promise<void>;
  // Loans
  approveLoan: (
    memberId: string,
    amount: number,
    notes?: string,
    loanDate?: string,
    allowOverLimit?: boolean
  ) => { success: boolean; message: string };
  repayLoan: (
    loanId: string,
    amount: number,
    receiptNo: string,
    repayDate?: string
  ) => { success: boolean; message: string };
  // Notices
  updateNotices: (urgentText: string, active: boolean, showDues: boolean, scrollSpeed?: 'slow' | 'medium' | 'normal') => void;
  // Financial calculation helpers
  getMemberFinancials: (memberId: string) => MemberFinancialSummary | null;
  getTodayUnpaidMembers: (targetDate?: string) => Array<{ member: Member; expected: number; paid: number; due: number }>;
  resetToDefaultData: () => void;
  // Offline Local Backup & Restore (independent of Gmail)
  exportBackupFile: () => void;
  exportCollectionsCsv: () => void;
  restoreBackupFromFile: (jsonContent: string) => { success: boolean; message: string };
  // Google Apps Script Web App Integration
  googleScriptUrl: string;
  setGoogleScriptUrl: (url: string) => void;
  isAutoSyncEnabled: boolean;
  setIsAutoSyncEnabled: (enabled: boolean) => void;
  isSyncing: boolean;
  lastSyncTime: string | null;
  syncStatus: 'idle' | 'connected' | 'error' | 'syncing';
  syncToGoogleSheet: () => Promise<{ success: boolean; message: string }>;
  syncDailySheetToGoogleSheet: (overrideDate?: string) => Promise<{ success: boolean; message: string }>;
  syncMonthlyMatricesToGoogleSheet: (
    onlyMonths?: number[],
    overrideYear?: string,
    includeMonths?: number[],
    allTwelveMonths?: boolean
  ) => Promise<{ success: boolean; message: string }>;
  fetchFromGoogleSheet: (options?: { silent?: boolean }) => Promise<{ success: boolean; message: string }>;
  // Global aggregate stats
  totalMembersCount: number;
  totalSavingsInSomiti: number;
  totalActiveLoansInSomiti: number;
  netLiquidCashInHand: number;
  todayTotalCollection: number;
  isCloudLive: boolean;
  lastCollectionSubmitTime: string | null;
  // Offline queue & auto-sync state
  isOnline: boolean;
  pendingOfflineCount: number;
  isSyncingOffline: boolean;
  offlineSyncNotice: string | null;
  clearOfflineSyncNotice: () => void;
  syncOfflineQueueNow: () => Promise<void>;
}

interface OfflineCollectionQueueItem {
  queueId: string;
  records: CollectionRecord[];
  sheetItems: Array<{ memberId: string; amount: number }>;
  collectionDate: string;
  collectorName: string;
  createdAt: string;
}

const SomitiContext = createContext<SomitiContextType | undefined>(undefined);

const INIT_FLAG_KEY = 'sbbs_clean_start_2026_v4';

const STORAGE_KEYS = {
  MEMBERS: 'sbbs_members_2027_v1',
  COLLECTIONS: 'sbbs_collections_2027_v1',
  LOANS: 'sbbs_loans_2027_v1',
  NOTICES: 'sbbs_notices_2027_v1',
  OFF_DAYS: 'sbbs_off_days_2027_v1',
  FINAL_SUBMISSION: 'sbbs_final_submission_2027_v1',
  USER_SESSION: 'sbbs_user_session_2027_v1',
  ACTIVE_VIEW: 'sbbs_active_view_2027_v1',
  OFFLINE_QUEUE: 'sbbs_offline_col_queue_2027_v1',
  RUNNING_YEAR: 'sbbs_running_year_2027_v1',
  ARCHIVE_YEARS: 'sbbs_archive_years_2027_v1',
  ARCHIVE_PREFIX: 'sbbs_archive_data_2027_',
  GAS_URL: 'sbbs_gas_url_2027_v1',
  AUTO_SYNC: 'sbbs_auto_sync_2027_v1',
  LAST_SYNC: 'sbbs_last_sync_2027_v1',
};

function clearLocalSomitiStorageOnceIfNeeded(): void {
  if (typeof window === 'undefined') return;
  // Move heavy year archives out of 5MB localStorage into IndexedDB before any writes occur
  pruneHeavyArchiveLocalStorageOnBoot();
  if (localStorage.getItem(INIT_FLAG_KEY)) return;

  safeLocalStorageSetItem(STORAGE_KEYS.MEMBERS, JSON.stringify([]));
  safeLocalStorageSetItem(STORAGE_KEYS.COLLECTIONS, JSON.stringify([]));
  safeLocalStorageSetItem(STORAGE_KEYS.LOANS, JSON.stringify([]));
  safeLocalStorageSetItem(STORAGE_KEYS.OFF_DAYS, JSON.stringify({}));
  localStorage.removeItem(STORAGE_KEYS.FINAL_SUBMISSION);
  localStorage.removeItem(STORAGE_KEYS.OFFLINE_QUEUE);
  localStorage.removeItem(STORAGE_KEYS.ARCHIVE_YEARS);
  localStorage.removeItem('sbbs_last_submit_time');
  safeLocalStorageSetItem(STORAGE_KEYS.RUNNING_YEAR, String(new Date().getFullYear()));

  // Remove any cached archive keys
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith(STORAGE_KEYS.ARCHIVE_PREFIX)) {
        localStorage.removeItem(k);
      }
    }
  } catch (e) {
    console.warn(e);
  }

  safeLocalStorageSetItem(INIT_FLAG_KEY, 'true');
}

export const SomitiProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  clearLocalSomitiStorageOnceIfNeeded();

  // Members: start clean, load saved list if user added members
  const [liveMembers, setLiveMembers] = useState<Member[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.MEMBERS);
    if (saved !== null) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch (e) {
        console.error(e);
      }
    }
    return [];
  });

  // Collections: start clean
  const [liveCollections, setLiveCollections] = useState<CollectionRecord[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.COLLECTIONS);
    if (saved !== null) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch (e) {
        console.error(e);
      }
    }
    return [];
  });

  // Loans: start clean
  const [liveLoans, setLiveLoans] = useState<LoanRecord[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.LOANS);
    if (saved !== null) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch (e) {
        console.error(e);
      }
    }
    return [];
  });

  // Notices
  const [notices, setNotices] = useState<NoticeConfig>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.NOTICES);
    if (saved !== null) {
      try { return JSON.parse(saved); } catch (e) { console.error(e); }
    }
    return INITIAL_NOTICES;
  });

  // Off-days map: YYYY-MM-DD -> OffDayRecord
  const [liveOffDays, setLiveOffDays] = useState<Record<string, OffDayRecord>>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.OFF_DAYS);
    if (saved !== null) {
      try { return JSON.parse(saved); } catch (e) { console.error(e); }
    }
    return {};
  });

  // Final evening submission state
  const [liveFinalSubmission, setLiveFinalSubmission] = useState<FinalSubmissionState | null>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.FINAL_SUBMISSION);
    if (saved !== null) {
      try { return JSON.parse(saved); } catch (e) { console.error(e); }
    }
    return null;
  });

  // Multi-Year Archiving State (Always opens on runningYear)
  const [runningYear, setRunningYear] = useState<string>(() => {
    return localStorage.getItem(STORAGE_KEYS.RUNNING_YEAR) || String(new Date().getFullYear());
  });
  const [selectedYear, setSelectedYear] = useState<string>(() => {
    return localStorage.getItem(STORAGE_KEYS.RUNNING_YEAR) || String(new Date().getFullYear());
  });
  const runningYearRef = useRef<string>(runningYear);
  const selectedYearRef = useRef<string>(selectedYear);
  useEffect(() => {
    runningYearRef.current = runningYear;
  }, [runningYear]);
  useEffect(() => {
    selectedYearRef.current = selectedYear;
  }, [selectedYear]);

  const [archivedYears, setArchivedYears] = useState<string[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.ARCHIVE_YEARS);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch (e) {
        console.error(e);
      }
    }
    return [];
  });

  const [archiveMap, setArchiveMap] = useState<Record<string, YearArchiveData>>({});
  const [isLoadingArchive, setIsLoadingArchive] = useState<boolean>(false);

  const isViewingArchive = selectedYear !== runningYear;
  const activeArchiveInfo = isViewingArchive ? archiveMap[selectedYear] || null : null;

  const availableYears = useMemo(() => {
    const unique = Array.from(new Set([runningYear, ...archivedYears]));
    return unique.sort((a, b) => b.localeCompare(a));
  }, [runningYear, archivedYears]);

  // Active view datasets (strict per-year isolation: archived years NEVER fall back to liveMembers of another year)
  const members = useMemo(() => {
    if (isViewingArchive) {
      return activeArchiveInfo?.membersSnapshot || [];
    }
    return liveMembers;
  }, [isViewingArchive, activeArchiveInfo, liveMembers]);

  const collections = useMemo(() => {
    if (isViewingArchive) {
      return activeArchiveInfo?.collections || [];
    }
    return liveCollections;
  }, [isViewingArchive, activeArchiveInfo, liveCollections]);

  const loans = useMemo(() => {
    if (isViewingArchive) {
      return activeArchiveInfo?.loans || [];
    }
    return liveLoans;
  }, [isViewingArchive, activeArchiveInfo, liveLoans]);

  const offDays = useMemo(() => {
    if (isViewingArchive) {
      return activeArchiveInfo?.offDays || {};
    }
    return liveOffDays;
  }, [isViewingArchive, activeArchiveInfo, liveOffDays]);

  const finalSubmission = useMemo(() => {
    if (isViewingArchive) {
      return activeArchiveInfo?.finalSubmission || null;
    }
    return liveFinalSubmission;
  }, [isViewingArchive, activeArchiveInfo, liveFinalSubmission]);

  // User session: persisted in localStorage so page refresh keeps the user logged in
  const [userSession, setUserSession] = useState<UserSession>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.USER_SESSION);
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as UserSession;
        if (parsed && parsed.role && ['admin', 'collector', 'member', 'public'].includes(parsed.role)) {
          return parsed;
        }
      } catch (e) {
        console.error(e);
      }
    }
    return { role: 'public' };
  });

  useEffect(() => {
    if (userSession.role === 'public') {
      localStorage.removeItem(STORAGE_KEYS.USER_SESSION);
    } else {
      safeLocalStorageSetItem(STORAGE_KEYS.USER_SESSION, JSON.stringify(userSession));
    }
  }, [userSession]);

  // Keep member session details synced if liveMembers updates from cloud
  useEffect(() => {
    if (userSession.role === 'member' && userSession.userId) {
      const updated = liveMembers.find((m) => m.id === userSession.userId);
      if (
        updated &&
        (updated.nameBn !== userSession.userName ||
          updated.dailyTarget !== userSession.memberData?.dailyTarget ||
          updated.phone !== userSession.memberData?.phone ||
          updated.shopNameBn !== userSession.memberData?.shopNameBn)
      ) {
        setUserSession((prev) => ({
          ...prev,
          userName: updated.nameBn,
          memberData: updated
        }));
      }
    }
  }, [liveMembers, userSession.role, userSession.userId, userSession.userName, userSession.memberData]);

  // Active working date (local timezone YYYY-MM-DD)
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    return formatLocalDateISO(new Date());
  });

  // Google Apps Script Web App Integration State
  const [googleScriptUrl, setGoogleScriptUrlState] = useState<string>(() => {
    return localStorage.getItem(STORAGE_KEYS.GAS_URL) || '';
  });

  const [isAutoSyncEnabled, setIsAutoSyncEnabledState] = useState<boolean>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.AUTO_SYNC);
    return saved !== null ? saved === 'true' : true;
  });

  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(() => {
    return localStorage.getItem(STORAGE_KEYS.LAST_SYNC);
  });
  const [syncStatus, setSyncStatus] = useState<'idle' | 'connected' | 'error' | 'syncing'>(() => {
    return localStorage.getItem(STORAGE_KEYS.GAS_URL) ? 'connected' : 'idle';
  });

  const setGoogleScriptUrl = (url: string) => {
    const clean = url.trim();
    setGoogleScriptUrlState(clean);
    safeLocalStorageSetItem(STORAGE_KEYS.GAS_URL, clean);
    setSyncStatus(clean ? 'connected' : 'idle');
    saveGoogleSheetConfigToCloud(clean, isAutoSyncEnabledRef.current).catch(console.error);
  };

  const setIsAutoSyncEnabled = (enabled: boolean) => {
    setIsAutoSyncEnabledState(enabled);
    safeLocalStorageSetItem(STORAGE_KEYS.AUTO_SYNC, String(enabled));
    saveGoogleSheetConfigToCloud(googleScriptUrlRef.current, enabled).catch(console.error);
  };

  const [isCloudLive, setIsCloudLive] = useState<boolean>(() => !isCloudQuotaExceeded());
  const [lastCollectionSubmitTime, setLastCollectionSubmitTime] = useState<string | null>(() => {
    return localStorage.getItem('sbbs_last_submit_time') || null;
  });
  const cloudReadyRef = useRef<boolean>(false);
  const membersLoadedRef = useRef<boolean>(false);
  const collectionsLoadedRef = useRef<boolean>(false);
  const loansLoadedRef = useRef<boolean>(false);
  const idMigrationRunningRef = useRef<boolean>(false);
  const idMigrationHaltedRef = useRef<boolean>(false);
  const idMigrationLastSigRef = useRef<string>('');
  const [idMigrationCheckTick, setIdMigrationCheckTick] = useState<number>(0);

  // Offline Queue & Auto-Sync when regaining connectivity
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [offlineQueue, setOfflineQueue] = useState<OfflineCollectionQueueItem[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.OFFLINE_QUEUE);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch (e) {
        console.error(e);
      }
    }
    return [];
  });
  const offlineQueueRef = useRef<OfflineCollectionQueueItem[]>(offlineQueue);
  useEffect(() => {
    offlineQueueRef.current = offlineQueue;
    safeLocalStorageSetItem(STORAGE_KEYS.OFFLINE_QUEUE, JSON.stringify(offlineQueue));
  }, [offlineQueue]);

  const [isSyncingOffline, setIsSyncingOffline] = useState<boolean>(false);
  const [offlineSyncNotice, setOfflineSyncNotice] = useState<string | null>(null);
  const isFlushingRef = useRef<boolean>(false);

  const liveMembersRef = useRef<Member[]>(liveMembers);
  const liveCollectionsRef = useRef<CollectionRecord[]>(liveCollections);
  const liveLoansRef = useRef<LoanRecord[]>(liveLoans);
  const liveOffDaysRef = useRef<Record<string, OffDayRecord>>(liveOffDays);
  useEffect(() => {
    liveMembersRef.current = liveMembers;
  }, [liveMembers]);
  useEffect(() => {
    liveCollectionsRef.current = liveCollections;
  }, [liveCollections]);
  useEffect(() => {
    liveLoansRef.current = liveLoans;
  }, [liveLoans]);
  useEffect(() => {
    liveOffDaysRef.current = liveOffDays;
  }, [liveOffDays]);

  const noticesRef = useRef<NoticeConfig>(notices);
  const archivedYearsRef = useRef<string[]>(archivedYears);
  useEffect(() => {
    noticesRef.current = notices;
  }, [notices]);
  useEffect(() => {
    archivedYearsRef.current = archivedYears;
  }, [archivedYears]);

  const googleScriptUrlRef = useRef<string>(googleScriptUrl);
  const isAutoSyncEnabledRef = useRef<boolean>(isAutoSyncEnabled);
  const isPullingSheetRef = useRef<boolean>(false);
  const lastSheetSnapshotHashRef = useRef<string>('');
  const lastSheetPullAtRef = useRef<number>(0);
  const lastSheetPushAtRef = useRef<number>(0);
  const autoPullInitialDoneRef = useRef<boolean>(false);

  useEffect(() => {
    googleScriptUrlRef.current = googleScriptUrl;
  }, [googleScriptUrl]);
  useEffect(() => {
    isAutoSyncEnabledRef.current = isAutoSyncEnabled;
  }, [isAutoSyncEnabled]);

  const syncDateToGoogleSheetInBackground = async (
    targetDate: string,
    updatedCollections: CollectionRecord[],
    batchPayload?: {
      items: Array<{ memberId: string; amount: number; memberNameBn?: string; shopNameBn?: string; dailyTarget?: number }>;
      collectorName: string;
    }
  ) => {
    const gsUrl = googleScriptUrlRef.current.trim();
    if (!gsUrl || !isAutoSyncEnabledRef.current) return;

    lastSheetPushAtRef.current = Date.now();
    const currentMembers = liveMembersRef.current;
    const dailySheet = buildDailySheetBackupPayload({
      members: currentMembers,
      collections: updatedCollections,
      date: targetDate
    });

    try {
      if (batchPayload && batchPayload.items.length > 0) {
        const res = await pushBatchCollectionToSheet(
          gsUrl,
          batchPayload.items,
          targetDate,
          batchPayload.collectorName,
          { members: currentMembers, dailySheet }
        );
        if (!res.success) {
          console.warn('[GoogleSheetAutoSync] Batch sync warning:', res.message);
        }
      } else {
        const res = await pushDailySheetToSheet(gsUrl, dailySheet);
        if (!res.success) {
          console.warn('[GoogleSheetAutoSync] Daily sheet sync warning:', res.message);
        }
      }

      const colYear = targetDate.slice(0, 4);
      const colMonthIdx = parseInt(targetDate.slice(5, 7), 10) - 1;
      if (colYear && colMonthIdx >= 0 && colMonthIdx <= 11) {
        const payloads = buildMonthlyMatrixBackupPayloads({
          members: currentMembers,
          collections: updatedCollections,
          offDays: liveOffDaysRef.current,
          year: colYear,
          onlyMonthIndices: [colMonthIdx]
        });
        if (payloads.length > 0) {
          await pushMonthlyMatricesToSheet(gsUrl, payloads).catch(console.error);
        }
      }

      lastSheetPushAtRef.current = Date.now();
      const timeNow = new Date().toLocaleTimeString('bn-BD');
      setLastSyncTime(timeNow);
      safeLocalStorageSetItem(STORAGE_KEYS.LAST_SYNC, timeNow);
      setSyncStatus('connected');
    } catch (err) {
      console.warn('[GoogleSheetAutoSync] Sync notice:', err);
    }
  };

  const clearOfflineSyncNotice = () => setOfflineSyncNotice(null);

  const pendingOfflineCount = useMemo(() => {
    return offlineQueue.reduce((sum, item) => sum + item.records.length, 0);
  }, [offlineQueue]);

  const flushOfflineQueue = async () => {
    if (isFlushingRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const queueSnapshot = offlineQueueRef.current;
    if (queueSnapshot.length === 0) return;

    isFlushingRef.current = true;
    setIsSyncingOffline(true);

    try {
      const allRecords: CollectionRecord[] = [];
      queueSnapshot.forEach((q) => {
        allRecords.push(...q.records);
      });

      if (allRecords.length > 0) {
        await saveBatchCollectionToCloud(allRecords);
      }

      const gsUrl = googleScriptUrlRef.current;
      if (gsUrl && isAutoSyncEnabledRef.current) {
        for (const q of queueSnapshot) {
          if (q.sheetItems.length > 0) {
            const dailySheet = buildDailySheetBackupPayload({
              members: liveMembersRef.current,
              collections: liveCollectionsRef.current,
              date: q.collectionDate
            });
            await pushBatchCollectionToSheet(
              gsUrl,
              q.sheetItems,
              q.collectionDate,
              q.collectorName,
              { members: liveMembersRef.current, dailySheet }
            ).catch((err) => console.warn('[OfflineSync] Google Sheet deferred error:', err));
          }
        }
      }

      const flushedIds = new Set(queueSnapshot.map((q) => q.queueId));
      setOfflineQueue((prev) => prev.filter((item) => !flushedIds.has(item.queueId)));

      if (allRecords.length > 0) {
        setOfflineSyncNotice(
          `ইন্টারনেট সংযোগ পাওয়ায় অফলাইনের ${allRecords.length} টি কালেকশন এন্ট্রি স্বয়ংক্রিয়ভাবে অনলাইন সিস্টেমে আপডেট হয়েছে!`
        );
      }
    } catch (err) {
      console.warn('[OfflineSync] Flush deferred until stable network:', err);
    } finally {
      isFlushingRef.current = false;
      setIsSyncingOffline(false);
    }
  };

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      flushOfflineQueue();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Flush any leftover offline entries on app startup if already online
    if (navigator.onLine && offlineQueueRef.current.length > 0) {
      flushOfflineQueue();
    }

    // Safety periodic retry in case browser doesn't fire 'online' promptly
    const retryInterval = setInterval(() => {
      if (navigator.onLine && offlineQueueRef.current.length > 0) {
        flushOfflineQueue();
      }
    }, 10000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(retryInterval);
    };
  }, []);

  // Cloud Firestore Real-time Multi-Device Sync (Synchronizes across all phones and URL links)
  useEffect(() => {
    let cancelled = false;
    const unsubs: Array<() => void> = [];

    const unsubQuota = onFirestoreQuotaChange((exceeded) => {
      setIsCloudLive(!exceeded);
    });
    unsubs.push(unsubQuota);

    void (async () => {
      const connected = await waitForConnectionProbe();
      if (cancelled) return;

      const quotaHit = isCloudQuotaExceeded();
      setIsCloudLive(connected && !quotaHit);

      // 1. One-time clean wipe of legacy demo data + clean init (only when connected & within quota)
      if (connected && !quotaHit) {
        performOneTimeCleanWipeIfNeeded()
          .then(async (wiped) => {
            if (cancelled) return;
            if (wiped) {
              setLiveMembers([]);
              setLiveCollections([]);
              setLiveLoans([]);
              setLiveOffDays({});
              setLiveFinalSubmission(null);
              setArchivedYears([]);
              setArchiveMap({});
              const currYr = String(new Date().getFullYear());
              setRunningYear(currYr);
              setSelectedYear(currYr);
              safeLocalStorageSetItem(STORAGE_KEYS.MEMBERS, JSON.stringify([]), []);
              safeLocalStorageSetItem(STORAGE_KEYS.COLLECTIONS, JSON.stringify([]), []);
              safeLocalStorageSetItem(STORAGE_KEYS.LOANS, JSON.stringify([]), []);
              safeLocalStorageSetItem(STORAGE_KEYS.OFF_DAYS, JSON.stringify({}), {});
              localStorage.removeItem(STORAGE_KEYS.FINAL_SUBMISSION);
              localStorage.removeItem(STORAGE_KEYS.ARCHIVE_YEARS);
            }
            await seedInitialDataIfEmpty(INITIAL_MEMBERS, generateInitialCollections(), INITIAL_LOANS, INITIAL_NOTICES);
            if (cancelled) return;
            cloudReadyRef.current = true;
            setIsCloudLive(!isCloudQuotaExceeded());
            setIdMigrationCheckTick((t) => t + 1);
          })
          .catch((err) => {
            if (cancelled) return;
            cloudReadyRef.current = true;
            setIdMigrationCheckTick((t) => t + 1);
            console.warn('[Firestore] Clean init notice:', err);
          });
      } else {
        cloudReadyRef.current = true;
      }

      if (cancelled) return;

      // 2. Real-time Members listener across all phones & URLs (never wipes local data from empty offline cache)
      unsubs.push(
        subscribeToMembers((cloudMembers, meta) => {
          membersLoadedRef.current = true;
          const canAcceptEmpty = cloudReadyRef.current && !isCloudQuotaExceeded() && !meta.fromCache;
          if (cloudMembers && (cloudMembers.length > 0 || canAcceptEmpty)) {
            setLiveMembers(cloudMembers);
            safeLocalStorageSetItem(STORAGE_KEYS.MEMBERS, JSON.stringify(cloudMembers), cloudMembers);
            safeLocalStorageSetItem(INIT_FLAG_KEY, 'true');
          }
          setIsCloudLive(!isCloudQuotaExceeded() && !meta.fromCache);
          setIdMigrationCheckTick((t) => t + 1);
        })
      );

      // 3. Real-time Collections listener (merges any pending offline queue entries so nothing offline is overwritten)
      unsubs.push(
        subscribeToCollections((cloudCols, meta) => {
          collectionsLoadedRef.current = true;
          const canAcceptEmpty = cloudReadyRef.current && !isCloudQuotaExceeded() && !meta.fromCache;
          if (cloudCols && (cloudCols.length > 0 || canAcceptEmpty)) {
            const pendingItems = offlineQueueRef.current;
            if (pendingItems.length > 0) {
              const mergedMap = new Map<string, CollectionRecord>();
              cloudCols.forEach((c) => mergedMap.set(`${c.date}_${c.memberId}`, c));
              pendingItems.forEach((q) => {
                q.records.forEach((rec) => mergedMap.set(`${rec.date}_${rec.memberId}`, rec));
              });
              const merged = Array.from(mergedMap.values());
              setLiveCollections(merged);
              safeLocalStorageSetItem(STORAGE_KEYS.COLLECTIONS, JSON.stringify(merged), merged);
            } else {
              setLiveCollections(cloudCols);
              safeLocalStorageSetItem(STORAGE_KEYS.COLLECTIONS, JSON.stringify(cloudCols), cloudCols);
            }
          }
          setIsCloudLive(!isCloudQuotaExceeded() && !meta.fromCache);
          setIdMigrationCheckTick((t) => t + 1);
        })
      );

      // 4. Real-time Loans listener
      unsubs.push(
        subscribeToLoans((cloudLoans, meta) => {
          loansLoadedRef.current = true;
          const canAcceptEmpty = cloudReadyRef.current && !isCloudQuotaExceeded() && !meta.fromCache;
          if (cloudLoans && (cloudLoans.length > 0 || canAcceptEmpty)) {
            setLiveLoans(cloudLoans);
            safeLocalStorageSetItem(STORAGE_KEYS.LOANS, JSON.stringify(cloudLoans), cloudLoans);
          }
          setIsCloudLive(!isCloudQuotaExceeded() && !meta.fromCache);
          setIdMigrationCheckTick((t) => t + 1);
        })
      );

      // 5. Real-time Notices listener
      unsubs.push(
        subscribeToNotices((cloudNotices) => {
          if (cloudNotices) {
            setNotices(cloudNotices);
            safeLocalStorageSetItem(STORAGE_KEYS.NOTICES, JSON.stringify(cloudNotices), cloudNotices);
          }
          if (!isCloudQuotaExceeded()) setIsCloudLive(true);
        })
      );

      // 6. Real-time Off-Days listener
      unsubs.push(
        subscribeToOffDays((cloudOffDays) => {
          setLiveOffDays(cloudOffDays);
          safeLocalStorageSetItem(STORAGE_KEYS.OFF_DAYS, JSON.stringify(cloudOffDays), cloudOffDays);
          if (!isCloudQuotaExceeded()) setIsCloudLive(true);
        })
      );

      // 7. Real-time Final Submission listener
      unsubs.push(
        subscribeToFinalSubmission((cloudFinalSub) => {
          setLiveFinalSubmission(cloudFinalSub);
          if (cloudFinalSub) {
            safeLocalStorageSetItem(
              STORAGE_KEYS.FINAL_SUBMISSION,
              JSON.stringify(cloudFinalSub),
              cloudFinalSub
            );
          } else {
            localStorage.removeItem(STORAGE_KEYS.FINAL_SUBMISSION);
          }
          if (!isCloudQuotaExceeded()) setIsCloudLive(true);
        })
      );

      // 8. Real-time Active Running Year listener
      unsubs.push(
        subscribeToActiveYear((cloudRunningYear) => {
          const prevRunning = runningYearRef.current;
          setRunningYear(cloudRunningYear);
          safeLocalStorageSetItem(STORAGE_KEYS.RUNNING_YEAR, cloudRunningYear);
          if (selectedYearRef.current === prevRunning) {
            setSelectedYear(cloudRunningYear);
          }
        })
      );

      // 9. Real-time Archived Years listener
      unsubs.push(
        subscribeToArchivedYears((cloudArchivedYears) => {
          setArchivedYears((prevLocal) => {
            const merged = Array.from(new Set([...cloudArchivedYears, ...prevLocal])).sort((a, b) =>
              b.localeCompare(a)
            );
            safeLocalStorageSetItem(STORAGE_KEYS.ARCHIVE_YEARS, JSON.stringify(merged), merged);
            return merged;
          });
        })
      );

      // 10. Real-time Linked Google Sheet Web App URL & Auto-Sync listener across all devices
      unsubs.push(
        subscribeToGoogleSheetConfig((cfg) => {
          if (cfg.scriptUrl) {
            setGoogleScriptUrlState(cfg.scriptUrl);
            safeLocalStorageSetItem(STORAGE_KEYS.GAS_URL, cfg.scriptUrl);
            setSyncStatus('connected');
          }
          setIsAutoSyncEnabledState(cfg.autoSyncEnabled);
          safeLocalStorageSetItem(STORAGE_KEYS.AUTO_SYNC, String(cfg.autoSyncEnabled));
        })
      );
    })();

    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
    };
  }, []);

  // Hydrate collections from IndexedDB cache on mount if localStorage was evicted due to size
  useEffect(() => {
    if (liveCollectionsRef.current.length > 0 || collectionsLoadedRef.current) return;
    let cancelled = false;
    idbGetJson<CollectionRecord[]>(STORAGE_KEYS.COLLECTIONS).then((cached) => {
      if (cancelled || !Array.isArray(cached) || cached.length === 0) return;
      if (liveCollectionsRef.current.length === 0 && !collectionsLoadedRef.current) {
        liveCollectionsRef.current = cached;
        setLiveCollections(cached);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync live state to quota-safe localStorage / IndexedDB
  useEffect(() => {
    safeLocalStorageSetItem(STORAGE_KEYS.MEMBERS, JSON.stringify(liveMembers), liveMembers);
  }, [liveMembers]);

  useEffect(() => {
    safeLocalStorageSetItem(STORAGE_KEYS.COLLECTIONS, JSON.stringify(liveCollections), liveCollections);
  }, [liveCollections]);

  useEffect(() => {
    safeLocalStorageSetItem(STORAGE_KEYS.LOANS, JSON.stringify(liveLoans), liveLoans);
  }, [liveLoans]);

  useEffect(() => {
    safeLocalStorageSetItem(STORAGE_KEYS.NOTICES, JSON.stringify(notices), notices);
  }, [notices]);

  useEffect(() => {
    safeLocalStorageSetItem(STORAGE_KEYS.OFF_DAYS, JSON.stringify(liveOffDays), liveOffDays);
  }, [liveOffDays]);

  useEffect(() => {
    if (liveFinalSubmission) {
      safeLocalStorageSetItem(
        STORAGE_KEYS.FINAL_SUBMISSION,
        JSON.stringify(liveFinalSubmission),
        liveFinalSubmission
      );
    } else {
      localStorage.removeItem(STORAGE_KEYS.FINAL_SUBMISSION);
    }
  }, [liveFinalSubmission]);

  // Automatic safe deduplication & migration of legacy/duplicate member IDs -> 01, 02, ..., 11, 12
  useEffect(() => {
    if (
      !cloudReadyRef.current ||
      !membersLoadedRef.current ||
      !collectionsLoadedRef.current ||
      !loansLoadedRef.current ||
      idMigrationRunningRef.current ||
      idMigrationHaltedRef.current ||
      isCloudQuotaExceeded()
    ) {
      return;
    }

    const currentMembers = liveMembersRef.current;
    if (currentMembers.length === 0) {
      return;
    }

    const normalized = normalizeDatasetMemberIds(
      currentMembers,
      liveCollectionsRef.current,
      liveLoansRef.current
    );

    if (!normalized.hasChanges) return;

    const migrationSig = `${currentMembers.length}:${normalized.changedMembers.length}:${normalized.oldMemberIdsToDelete.join(',')}`;
    if (migrationSig === idMigrationLastSigRef.current) {
      return;
    }
    idMigrationLastSigRef.current = migrationSig;
    idMigrationRunningRef.current = true;
    liveMembersRef.current = normalized.members;
    liveCollectionsRef.current = normalized.collections;
    liveLoansRef.current = normalized.loans;

    setLiveMembers(normalized.members);
    setLiveCollections(normalized.collections);
    setLiveLoans(normalized.loans);
    safeLocalStorageSetItem(STORAGE_KEYS.MEMBERS, JSON.stringify(normalized.members), normalized.members);
    safeLocalStorageSetItem(
      STORAGE_KEYS.COLLECTIONS,
      JSON.stringify(normalized.collections),
      normalized.collections
    );
    safeLocalStorageSetItem(STORAGE_KEYS.LOANS, JSON.stringify(normalized.loans), normalized.loans);

    if (offlineQueueRef.current.length > 0) {
      setOfflineQueue((prev) =>
        prev.map((q) => ({
          ...q,
          records: q.records.map((r) => ({
            ...r,
            memberId: normalized.idMap[r.memberId] || r.memberId
          })),
          sheetItems: q.sheetItems.map((si) => ({
            ...si,
            memberId: normalized.idMap[si.memberId] || si.memberId
          }))
        }))
      );
    }

    setUserSession((prev) => {
      if (prev.role !== 'member' || !prev.userId) return prev;
      const mappedId = normalized.idMap[prev.userId] || prev.userId;
      const updatedMember = normalized.members.find((m) => m.id === mappedId);
      if (!updatedMember && mappedId === prev.userId) return prev;
      return {
        ...prev,
        userId: mappedId,
        userName: updatedMember?.nameBn || prev.userName,
        memberData: updatedMember || prev.memberData
      };
    });

    (async () => {
      try {
        if (normalized.changedMembers.length > 0) {
          await saveMembersBatchToCloud(normalized.changedMembers);
        }
        if (normalized.changedCollections.length > 0) {
          await saveBatchCollectionToCloud(normalized.changedCollections);
        }
        if (normalized.collectionIdsToDelete.length > 0) {
          await deleteCollectionsBatchFromCloud(normalized.collectionIdsToDelete);
        }
        if (normalized.changedLoans.length > 0) {
          await updateLoansBatchInCloud(normalized.changedLoans);
        }
        if (normalized.oldMemberIdsToDelete.length > 0) {
          await deleteMembersBatchFromCloud(normalized.oldMemberIdsToDelete);
        }
      } catch (err) {
        if (isFirestoreQuotaError(err)) {
          idMigrationHaltedRef.current = true;
        }
        console.warn('[MemberID Cleanup/Migration] Sync notice:', err);
      } finally {
        idMigrationRunningRef.current = false;
      }
    })();
  }, [idMigrationCheckTick, liveMembers]);

  const ensureYearArchiveLoaded = async (year: string): Promise<YearArchiveData | null> => {
    const normalizeArchiveIfNeeded = (rawArchive: YearArchiveData): YearArchiveData => {
      const res = normalizeDatasetMemberIds(
        rawArchive.membersSnapshot || [],
        rawArchive.collections || [],
        rawArchive.loans || []
      );
      if (!res.hasChanges) return rawArchive;
      const updatedArchive: YearArchiveData = {
        ...rawArchive,
        membersSnapshot: res.members,
        collections: res.collections,
        loans: res.loans
      };
      saveYearArchiveToCloud(updatedArchive).catch(console.error);
      void idbSetJson(`${STORAGE_KEYS.ARCHIVE_PREFIX}${year}`, updatedArchive);
      return updatedArchive;
    };

    if (archiveMap[year]) {
      const normalized = normalizeArchiveIfNeeded(archiveMap[year]);
      if (normalized !== archiveMap[year]) {
        setArchiveMap((prev) => ({ ...prev, [year]: normalized }));
      }
      return normalized;
    }
    const idbCached = await idbGetJson<YearArchiveData>(`${STORAGE_KEYS.ARCHIVE_PREFIX}${year}`);
    if (idbCached) {
      const normalizedCached = normalizeArchiveIfNeeded(idbCached);
      setArchiveMap((prev) => ({ ...prev, [year]: normalizedCached }));
      return normalizedCached;
    }
    const localRaw = localStorage.getItem(`${STORAGE_KEYS.ARCHIVE_PREFIX}${year}`);
    if (localRaw) {
      try {
        const parsed = normalizeArchiveIfNeeded(JSON.parse(localRaw) as YearArchiveData);
        setArchiveMap((prev) => ({ ...prev, [year]: parsed }));
        void idbSetJson(`${STORAGE_KEYS.ARCHIVE_PREFIX}${year}`, parsed);
        localStorage.removeItem(`${STORAGE_KEYS.ARCHIVE_PREFIX}${year}`);
        return parsed;
      } catch (e) {
        console.error(e);
      }
    }
    const cloudArchive = await loadYearArchiveFromCloud(year);
    if (cloudArchive) {
      const normalizedCloud = normalizeArchiveIfNeeded(cloudArchive);
      setArchiveMap((prev) => ({ ...prev, [year]: normalizedCloud }));
      void idbSetJson(`${STORAGE_KEYS.ARCHIVE_PREFIX}${year}`, normalizedCloud);
      return normalizedCloud;
    }
    return null;
  };

  // Switch between running year and archived previous years
  const switchYear = async (year: string): Promise<void> => {
    if (year === runningYear) {
      setSelectedYear(runningYear);
      const nowIso = formatLocalDateISO(new Date());
      setSelectedDate(nowIso.startsWith(`${runningYear}-`) ? nowIso : `${runningYear}-01-01`);
      return;
    }

    setSelectedYear(year);

    // Check memory cache / localStorage / Cloud
    let foundArchive: YearArchiveData | null = archiveMap[year] || null;
    if (!foundArchive) {
      setIsLoadingArchive(true);
    }
    try {
      const loaded = await ensureYearArchiveLoaded(year);
      if (loaded) foundArchive = loaded;
    } finally {
      setIsLoadingArchive(false);
    }

    if (foundArchive && foundArchive.collections.length > 0) {
      const latestColDate = foundArchive.collections
        .map((c) => c.date)
        .filter(Boolean)
        .sort()
        .pop();
      setSelectedDate(latestColDate || `${year}-12-31`);
    } else {
      setSelectedDate(`${year}-12-31`);
    }
  };

  // Sync all (including formatted Daily Sheet & 1-31 monthly matrix backup tabs) to Google Sheet
  const syncToGoogleSheet = async (): Promise<{ success: boolean; message: string }> => {
    if (!googleScriptUrl.trim()) {
      return { success: false, message: 'গুগল অ্যাপস স্ক্রিপ্ট Web App URL সেট করা নেই।' };
    }
    lastSheetPushAtRef.current = Date.now();
    setIsSyncing(true);
    setSyncStatus('syncing');
    try {
      const dailySheet = buildDailySheetBackupPayload({
        members,
        collections,
        date: selectedDate
      });
      const monthlyMatrices = buildMonthlyMatrixBackupPayloads({
        members,
        collections,
        offDays,
        year: selectedYear,
        allTwelveMonths: true
      });
      const res = await syncAllToGoogleSheet(googleScriptUrl, {
        members,
        collections,
        loans,
        notices,
        dailySheet,
        monthlyMatrices
      });
      if (res.success) {
        lastSheetPushAtRef.current = Date.now();
        lastSheetSnapshotHashRef.current = '';
        const timeNow = new Date().toLocaleTimeString('bn-BD');
        setLastSyncTime(timeNow);
        safeLocalStorageSetItem(STORAGE_KEYS.LAST_SYNC, timeNow);
        setSyncStatus('connected');
      } else {
        setSyncStatus('error');
      }
      return res;
    } catch (err: any) {
      setSyncStatus('error');
      return { success: false, message: err.message || 'সিঙ্ক ব্যর্থ হয়েছে' };
    } finally {
      setIsSyncing(false);
    }
  };

  // Push selected date's formatted Daily Collection Sheet (দৈনিক_কালেকশন_শিট) to Google Sheet
  const syncDailySheetToGoogleSheet = async (
    overrideDate?: string
  ): Promise<{ success: boolean; message: string }> => {
    if (!googleScriptUrl.trim()) {
      return { success: false, message: 'গুগল অ্যাপস স্ক্রিপ্ট Web App URL সেট করা নেই।' };
    }
    const targetDate = (overrideDate || selectedDate).trim();
    setIsSyncing(true);
    setSyncStatus('syncing');
    try {
      const dailySheet = buildDailySheetBackupPayload({
        members,
        collections,
        date: targetDate
      });
      const res = await pushDailySheetToSheet(googleScriptUrl, dailySheet);
      if (res.success) {
        const timeNow = new Date().toLocaleTimeString('bn-BD');
        setLastSyncTime(timeNow);
        safeLocalStorageSetItem(STORAGE_KEYS.LAST_SYNC, timeNow);
        setSyncStatus('connected');
      } else {
        setSyncStatus('error');
      }
      return res;
    } catch (err: any) {
      setSyncStatus('error');
      return { success: false, message: err?.message || 'দৈনিক শিট সিঙ্ক ব্যর্থ হয়েছে' };
    } finally {
      setIsSyncing(false);
    }
  };

  // Push monthly 1-31 formatted matrix tabs to linked Google Sheet as backup
  const syncMonthlyMatricesToGoogleSheet = async (
    onlyMonths?: number[],
    overrideYear?: string,
    includeMonths?: number[],
    allTwelveMonths?: boolean
  ): Promise<{ success: boolean; message: string }> => {
    if (!googleScriptUrl.trim()) {
      return { success: false, message: 'গুগল অ্যাপস স্ক্রিপ্ট Web App URL সেট করা নেই।' };
    }
    const targetYear = (overrideYear || selectedYear || runningYear).trim();
    setIsSyncing(true);
    setSyncStatus('syncing');
    try {
      let targetMembers = members;
      let targetCollections = collections;
      let targetOffDays = offDays;

      if (targetYear === runningYear) {
        targetMembers = liveMembers;
        targetCollections = liveCollections;
        targetOffDays = liveOffDays;
      } else {
        const loaded = await ensureYearArchiveLoaded(targetYear);
        if (loaded) {
          targetMembers = loaded.membersSnapshot || [];
          targetCollections = loaded.collections || [];
          targetOffDays = loaded.offDays || {};
        } else if (targetYear !== selectedYear) {
          targetMembers = [];
          targetCollections = [];
        }
      }

      const payloads = buildMonthlyMatrixBackupPayloads({
        members: targetMembers,
        collections: targetCollections,
        offDays: targetOffDays,
        year: targetYear,
        onlyMonthIndices: onlyMonths,
        includeMonthIndices: includeMonths,
        allTwelveMonths
      });

      if (payloads.length === 0) {
        setSyncStatus(googleScriptUrl ? 'connected' : 'idle');
        return { success: false, message: `${targetYear} সালে ব্যাকআপ পাঠানোর মতো কোনো মাসিক ডাটা পাওয়া যায়নি।` };
      }

      const res = await pushMonthlyMatricesToSheet(googleScriptUrl, payloads);
      if (res.success) {
        const timeNow = new Date().toLocaleTimeString('bn-BD');
        setLastSyncTime(timeNow);
        safeLocalStorageSetItem(STORAGE_KEYS.LAST_SYNC, timeNow);
        setSyncStatus('connected');
      } else {
        setSyncStatus('error');
      }
      return res;
    } catch (err: any) {
      setSyncStatus('error');
      return { success: false, message: err?.message || 'মাসিক শিট ব্যাকআপ ব্যর্থ হয়েছে' };
    } finally {
      setIsSyncing(false);
    }
  };

  // Fetch all from Google Sheet with smart merge + Firestore persistence
  const fetchFromGoogleSheet = async (options?: {
    silent?: boolean;
  }): Promise<{ success: boolean; message: string }> => {
    const gsUrl = googleScriptUrlRef.current.trim();
    const isSilent = Boolean(options?.silent);

    if (!gsUrl) {
      return { success: false, message: 'গুগল অ্যাপস স্ক্রিপ্ট Web App URL সেট করা নেই।' };
    }
    if (isPullingSheetRef.current) {
      return { success: false, message: 'গুগল শিট থেকে সিঙ্ক ইতিমধ্যেই চলমান রয়েছে।' };
    }
    if (isSilent) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return { success: false, message: 'অফলাইন' };
      }
      if (offlineQueueRef.current.length > 0) {
        return { success: false, message: 'অফলাইন কিউ সিঙ্ক হওয়া পর্যন্ত অপেক্ষা করা হচ্ছে' };
      }
      if (Date.now() - lastSheetPushAtRef.current < 12000) {
        return { success: false, message: 'সদ্য পুশ সম্পন্ন হয়েছে' };
      }
    }

    isPullingSheetRef.current = true;
    lastSheetPullAtRef.current = Date.now();
    if (!isSilent) {
      setIsSyncing(true);
      setSyncStatus('syncing');
    }

    try {
      const res = await fetchAllFromGoogleSheet(gsUrl);
      if (!res.success || !res.data) {
        if (!isSilent) setSyncStatus('error');
        return { success: false, message: res.message || 'ডাটা ফেচ ব্যর্থ হয়েছে' };
      }

      const remoteMembersRaw = res.data.members || [];
      const remoteCollectionsRaw = res.data.collections || [];
      const remoteLoansRaw = res.data.loans || [];
      const remoteNoticesRaw = res.data.notices;

      if (
        remoteMembersRaw.length === 0 &&
        remoteCollectionsRaw.length === 0 &&
        remoteLoansRaw.length === 0
      ) {
        if (!isSilent) {
          setSyncStatus('connected');
        }
        return {
          success: true,
          message:
            'গুগল শিটে এখনো কোনো সদস্য বা কালেকশন ডাটা পাওয়া যায়নি (শিট খালি)। পুরনো ডাটা নিরাপদ রয়েছে।'
        };
      }

      const snapshotHash = JSON.stringify({
        m: remoteMembersRaw.map((m) => [m.id, m.sl, m.nameBn, m.nameEn, m.shopNameBn, m.phone, m.dailyTarget, m.status]),
        c: remoteCollectionsRaw.map((c) => [c.date, c.memberId, c.collectedAmount, c.targetAmount]),
        l: remoteLoansRaw.map((l) => [l.id, l.memberId, l.loanAmount, l.repaidAmount, l.status]),
        n: remoteNoticesRaw ? [remoteNoticesRaw.urgentNoticeBn, remoteNoticesRaw.urgentNoticeActive] : []
      });

      if (isSilent && snapshotHash === lastSheetSnapshotHashRef.current) {
        return { success: true, message: 'ডাটা আপ-টু-ডেট রয়েছে' };
      }

      const normalizedRemote = normalizeDatasetMemberIds(
        remoteMembersRaw,
        remoteCollectionsRaw,
        remoteLoansRaw
      );

      // 1. Smart merge Members (preserving Bengali names, phone, PINs when sheet lacks them)
      const mergedMembersMap = new Map<string, Member>();
      const existingMembers = [...liveMembersRef.current];
      existingMembers.forEach((em) => mergedMembersMap.set(em.id, em));

      const findExistingMember = (rm: Member): Member | undefined => {
        const currentList = Array.from(mergedMembersMap.values());
        const direct = mergedMembersMap.get(rm.id);
        if (direct) return direct;

        const bestMatch = findBestMemberMatch(
          (rm.nameEn || rm.nameBn || '').trim(),
          currentList,
          Number(rm.sl) || undefined
        );
        if (bestMatch.member && bestMatch.confidence !== 'none') {
          return bestMatch.member;
        }

        if (rm.nameBn && rm.nameEn && rm.nameBn !== rm.nameEn) {
          const bnMatch = findBestMemberMatch(rm.nameBn.trim(), currentList, Number(rm.sl) || undefined);
          if (bnMatch.member && bnMatch.confidence !== 'none') {
            return bnMatch.member;
          }
        }

        const cleanSl = Number(rm.sl) || 0;
        if (cleanSl > 0) {
          const bySl = currentList.find((m) => m.sl === cleanSl);
          if (bySl) return bySl;
        }
        return undefined;
      };

      const remoteIdToLocalId: Record<string, string> = {};
      const changedMembers: Member[] = [];

      normalizedRemote.members.forEach((rm) => {
        const ex = findExistingMember(rm);
        if (ex) {
          remoteIdToLocalId[rm.id] = ex.id;
          const nextNameBn =
            rm.nameBn && (!ex.nameBn || (hasLatinLetters(ex.nameBn) && !hasLatinLetters(rm.nameBn)))
              ? rm.nameBn
              : ex.nameBn || rm.nameBn;
          const nextNameEn = rm.nameEn || ex.nameEn;
          const nextShop =
            rm.shopNameBn && rm.shopNameBn !== 'শিলক বাজার ব্যবসা'
              ? rm.shopNameBn
              : ex.shopNameBn || rm.shopNameBn || 'শিলক বাজার ব্যবসা';
          const nextShopNum = rm.shopNumber || ex.shopNumber;
          const nextPhone = rm.phone || ex.phone;
          const nextTarget = Number(rm.dailyTarget) > 0 ? Number(rm.dailyTarget) : ex.dailyTarget;
          const nextPin = ex.pin && ex.pin !== '1234' ? ex.pin : rm.pin || ex.pin || '1234';
          const nextJoined = ex.joinedDate || rm.joinedDate;
          const nextStatus = rm.status || ex.status || 'active';

          if (
            nextNameBn !== ex.nameBn ||
            nextNameEn !== ex.nameEn ||
            nextShop !== ex.shopNameBn ||
            nextShopNum !== ex.shopNumber ||
            nextPhone !== ex.phone ||
            nextTarget !== ex.dailyTarget ||
            nextPin !== ex.pin ||
            nextStatus !== ex.status
          ) {
            const updated: Member = {
              ...ex,
              nameBn: nextNameBn,
              nameEn: nextNameEn,
              shopNameBn: nextShop,
              shopNumber: nextShopNum,
              phone: nextPhone,
              dailyTarget: nextTarget,
              pin: nextPin,
              joinedDate: nextJoined,
              status: nextStatus
            };
            mergedMembersMap.set(ex.id, updated);
            changedMembers.push(updated);
          }
        } else {
          let targetId = rm.id;
          if (!isStandardMemberId(targetId) || mergedMembersMap.has(targetId)) {
            targetId = getNextAvailableMemberId(Array.from(mergedMembersMap.values()), rm.sl);
          }
          remoteIdToLocalId[rm.id] = targetId;
          const newMember: Member = {
            ...rm,
            id: targetId,
            sl: rm.sl || mergedMembersMap.size + 1,
            nameBn: rm.nameBn || rm.nameEn || `সদস্য-${targetId}`,
            shopNameBn: rm.shopNameBn || 'শিলক বাজার ব্যবসা',
            dailyTarget: Number(rm.dailyTarget) || 300,
            pin: rm.pin || '1234',
            joinedDate: rm.joinedDate || `${runningYearRef.current}-01-01`,
            status: rm.status || 'active'
          };
          mergedMembersMap.set(targetId, newMember);
          changedMembers.push(newMember);
        }
      });

      const mergedMembers = Array.from(mergedMembersMap.values()).sort(
        (a, b) => (a.sl || 0) - (b.sl || 0)
      );
      if (changedMembers.length > 0) {
        liveMembersRef.current = mergedMembers;
        setLiveMembers(mergedMembers);
        safeLocalStorageSetItem(STORAGE_KEYS.MEMBERS, JSON.stringify(mergedMembers), mergedMembers);
        if (!isCloudQuotaExceeded()) {
          await saveMembersBatchToCloud(changedMembers).catch((e) => {
            if (!isFirestoreQuotaError(e)) throw e;
          });
        }
      }

      // 2. Smart merge Collections (year-aware: active runningYear vs archived years)
      const activeYear = runningYearRef.current;
      const archiveYearBuckets = new Map<string, CollectionRecord[]>();
      const liveRemoteCollections: CollectionRecord[] = [];

      normalizedRemote.collections.forEach((rawCol) => {
        if (!rawCol.date || rawCol.date.length < 7) return;
        const resolvedMemberId = remoteIdToLocalId[rawCol.memberId] || rawCol.memberId;
        const memberObj = mergedMembersMap.get(resolvedMemberId);
        const colYear = rawCol.date.slice(0, 4);
        const normalizedCol: CollectionRecord = {
          ...rawCol,
          id: rawCol.id || `COL-${rawCol.date}-${resolvedMemberId}`,
          memberId: resolvedMemberId,
          memberNameBn: memberObj?.nameBn || rawCol.memberNameBn || 'সদস্য',
          shopNameBn: memberObj?.shopNameBn || rawCol.shopNameBn || 'ব্যবসা',
          targetAmount: Number(rawCol.targetAmount) || memberObj?.dailyTarget || 300,
          collectedAmount: Number(rawCol.collectedAmount) || 0,
          collectorName: rawCol.collectorName || 'Google Sheet Sync',
          timestamp: rawCol.timestamp || `${rawCol.date} 12:00:00`,
          editNote: rawCol.editNote || ''
        };

        if (colYear !== activeYear && archivedYearsRef.current.includes(colYear)) {
          const list = archiveYearBuckets.get(colYear) || [];
          list.push(normalizedCol);
          archiveYearBuckets.set(colYear, list);
        } else {
          liveRemoteCollections.push(normalizedCol);
        }
      });

      let totalSyncedColUpdates = 0;

      if (liveRemoteCollections.length > 0) {
        const liveColMap = new Map<string, CollectionRecord>();
        liveCollectionsRef.current.forEach((c) => {
          liveColMap.set(`${c.date}__${c.memberId}`, c);
        });
        const changedLiveCols: CollectionRecord[] = [];

        liveRemoteCollections.forEach((rc) => {
          const pairKey = `${rc.date}__${rc.memberId}`;
          const ex = liveColMap.get(pairKey);
          const candidate: CollectionRecord = {
            ...rc,
            id: ex?.id || rc.id,
            collectorName:
              ex?.collectorName && rc.collectorName === 'Google Sheet Sync'
                ? ex.collectorName
                : rc.collectorName
          };

          if (!ex) {
            if (candidate.collectedAmount > 0) {
              liveColMap.set(pairKey, candidate);
              changedLiveCols.push(candidate);
            }
          } else if (
            Number(ex.collectedAmount) !== Number(candidate.collectedAmount) ||
            (candidate.editNote && candidate.editNote !== ex.editNote && candidate.collectedAmount > 0)
          ) {
            liveColMap.set(pairKey, candidate);
            changedLiveCols.push(candidate);
          }
        });

        if (changedLiveCols.length > 0) {
          const mergedLiveCols = Array.from(liveColMap.values());
          liveCollectionsRef.current = mergedLiveCols;
          setLiveCollections(mergedLiveCols);
          safeLocalStorageSetItem(STORAGE_KEYS.COLLECTIONS, JSON.stringify(mergedLiveCols), mergedLiveCols);
          if (!isCloudQuotaExceeded()) {
            await saveBatchCollectionToCloud(changedLiveCols).catch((e) => {
              if (!isFirestoreQuotaError(e)) throw e;
            });
          }
          totalSyncedColUpdates += changedLiveCols.length;
        }
      }

      // Update any matching archived years (e.g. December-2026 edits in Google Sheet)
      for (const [archYear, archCols] of archiveYearBuckets.entries()) {
        const archData = await ensureYearArchiveLoaded(archYear);
        if (!archData) continue;
        const archMap = new Map<string, CollectionRecord>();
        (archData.collections || []).forEach((c) => archMap.set(`${c.date}__${c.memberId}`, c));
        let archChanged = false;

        archCols.forEach((rc) => {
          const pairKey = `${rc.date}__${rc.memberId}`;
          const ex = archMap.get(pairKey);
          if (!ex && rc.collectedAmount > 0) {
            archMap.set(pairKey, rc);
            archChanged = true;
            totalSyncedColUpdates++;
          } else if (ex && Number(ex.collectedAmount) !== Number(rc.collectedAmount)) {
            archMap.set(pairKey, { ...rc, id: ex.id || rc.id });
            archChanged = true;
            totalSyncedColUpdates++;
          }
        });

        if (archChanged) {
          const updatedArchCols = Array.from(archMap.values());
          const updatedArch: YearArchiveData = {
            ...archData,
            collections: updatedArchCols,
            totalDeposited: updatedArchCols.reduce((sum, c) => sum + (Number(c.collectedAmount) || 0), 0)
          };
          setArchiveMap((prev) => ({ ...prev, [archYear]: updatedArch }));
          void idbSetJson(`${STORAGE_KEYS.ARCHIVE_PREFIX}${archYear}`, updatedArch);
          if (!isCloudQuotaExceeded()) {
            await saveYearArchiveToCloud(updatedArch).catch((e) => {
              if (!isFirestoreQuotaError(e)) throw e;
            });
          }
        }
      }

      // 3. Smart merge Loans
      const changedLoans: LoanRecord[] = [];
      if (normalizedRemote.loans.length > 0) {
        const loanMap = new Map<string, LoanRecord>();
        liveLoansRef.current.forEach((l) => loanMap.set(l.id, l));

        normalizedRemote.loans.forEach((rl) => {
          const resolvedMemberId = remoteIdToLocalId[rl.memberId] || rl.memberId;
          const memberObj = mergedMembersMap.get(resolvedMemberId);
          const ex = loanMap.get(rl.id);
          const nextLoan: LoanRecord = {
            ...rl,
            memberId: resolvedMemberId,
            memberNameBn: memberObj?.nameBn || rl.memberNameBn,
            repayments: ex?.repayments || rl.repayments || []
          };
          if (
            !ex ||
            Number(ex.loanAmount) !== Number(nextLoan.loanAmount) ||
            Number(ex.repaidAmount) !== Number(nextLoan.repaidAmount) ||
            ex.status !== nextLoan.status
          ) {
            loanMap.set(nextLoan.id, nextLoan);
            changedLoans.push(nextLoan);
          }
        });

        if (changedLoans.length > 0) {
          const mergedLoans = Array.from(loanMap.values());
          liveLoansRef.current = mergedLoans;
          setLiveLoans(mergedLoans);
          safeLocalStorageSetItem(STORAGE_KEYS.LOANS, JSON.stringify(mergedLoans), mergedLoans);
          if (!isCloudQuotaExceeded()) {
            await updateLoansBatchInCloud(changedLoans).catch((e) => {
              if (!isFirestoreQuotaError(e)) throw e;
            });
          }
        }
      }

      // 4. Merge Notices only when customized and non-empty
      if (
        remoteNoticesRaw &&
        remoteNoticesRaw.urgentNoticeBn &&
        remoteNoticesRaw.urgentNoticeBn !== INITIAL_NOTICES.urgentNoticeBn &&
        (remoteNoticesRaw.urgentNoticeBn !== noticesRef.current.urgentNoticeBn ||
          remoteNoticesRaw.urgentNoticeActive !== noticesRef.current.urgentNoticeActive ||
          remoteNoticesRaw.showDuesNotice !== noticesRef.current.showDuesNotice)
      ) {
        setNotices(remoteNoticesRaw);
        safeLocalStorageSetItem(STORAGE_KEYS.NOTICES, JSON.stringify(remoteNoticesRaw), remoteNoticesRaw);
        if (!isCloudQuotaExceeded()) {
          await saveNoticesToCloud(remoteNoticesRaw).catch((e) => {
            if (!isFirestoreQuotaError(e)) throw e;
          });
        }
      }

      lastSheetSnapshotHashRef.current = snapshotHash;
      const anyUpdated = changedMembers.length > 0 || totalSyncedColUpdates > 0 || changedLoans.length > 0;

      if (anyUpdated || !isSilent) {
        const timeNow = new Date().toLocaleTimeString('bn-BD');
        setLastSyncTime(timeNow);
        safeLocalStorageSetItem(STORAGE_KEYS.LAST_SYNC, timeNow);
        setSyncStatus('connected');
      }

      const msg = anyUpdated
        ? `গুগল শিট হতে ডাটা সফলভাবে আপডেট ও ক্লাউডে সেভ হয়েছে! (সদস্য: ${changedMembers.length}, কালেকশন: ${totalSyncedColUpdates}, ঋণ: ${changedLoans.length})`
        : 'গুগল শিটের সকল ডাটা অ্যাপের সাথে হুবহু মিল রয়েছে (সর্বশেষ অবস্থায় আপডেট)।';

      return { success: true, message: msg };
    } catch (err: any) {
      if (!isSilent) setSyncStatus('error');
      return { success: false, message: err.message || 'ফেচ ব্যর্থ হয়েছে' };
    } finally {
      isPullingSheetRef.current = false;
      if (!isSilent) setIsSyncing(false);
    }
  };

  // Automatic Background Two-Way Pull from Google Sheet (on startup once cloud ready & when reconnecting online)
  useEffect(() => {
    const cleanUrl = googleScriptUrl.trim();
    if (!cleanUrl || !isAutoSyncEnabled) {
      autoPullInitialDoneRef.current = false;
      return;
    }

    const AUTO_PULL_THROTTLE_KEY = 'sbbs_last_auto_sheet_pull_ts';

    const tryAutoPull = (forceCheck = false) => {
      if (isCloudQuotaExceeded()) {
        return;
      }
      if (
        !cloudReadyRef.current ||
        !membersLoadedRef.current ||
        !collectionsLoadedRef.current
      ) {
        return;
      }
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return;
      }
      if (offlineQueueRef.current.length > 0) {
        return;
      }
      const now = Date.now();
      if (!forceCheck) {
        try {
          const prevPullTs = Number(sessionStorage.getItem(AUTO_PULL_THROTTLE_KEY) || '0');
          if (now - prevPullTs < 180000) {
            return;
          }
        } catch {}
      }
      if (now - lastSheetPullAtRef.current < 30000) {
        return;
      }
      try {
        sessionStorage.setItem(AUTO_PULL_THROTTLE_KEY, String(now));
      } catch {}
      fetchFromGoogleSheet({ silent: true }).catch((err) =>
        console.warn('[AutoPull GoogleSheet] Background notice:', err)
      );
    };

    const handleOnline = () => {
      tryAutoPull(false);
    };
    window.addEventListener('online', handleOnline);

    if (
      !autoPullInitialDoneRef.current &&
      cloudReadyRef.current &&
      membersLoadedRef.current &&
      collectionsLoadedRef.current
    ) {
      autoPullInitialDoneRef.current = true;
      const initTimer = setTimeout(() => tryAutoPull(false), 1200);
      return () => {
        clearTimeout(initTimer);
        window.removeEventListener('online', handleOnline);
      };
    }

    return () => {
      window.removeEventListener('online', handleOnline);
    };
  }, [googleScriptUrl, isAutoSyncEnabled, idMigrationCheckTick]);

  // Auth helper
  const login = (role: UserRole, idOrPhone?: string, pin?: string): { success: boolean; message?: string } => {
    if (role === 'admin') {
      if ((idOrPhone === 'admin' || idOrPhone === '01819000000') && pin === '1234') {
        const session: UserSession = { role: 'admin', userId: 'ADM-01', userName: 'প্রধান এডমিন (সভাপতি)' };
        setUserSession(session);
        return { success: true };
      }
      return { success: false, message: 'এডমিন আইডি বা পিন সঠিক নয় (আইডি: admin, পিন: 1234)' };
    }

    if (role === 'collector') {
      const cleanCollectorId = (idOrPhone || '').trim().toLowerCase();
      if ((cleanCollectorId === 'collector' || cleanCollectorId === 'milton' || cleanCollectorId === 'cm01' || cleanCollectorId === '01700000000') && (pin === '1234' || pin === '5678')) {
        const session: UserSession = { role: 'collector', userId: 'CM-01', userName: 'Milton Barua Olempic' };
        setSelectedYear(runningYear);
        const nowIso = formatLocalDateISO(new Date());
        setSelectedDate(nowIso.startsWith(`${runningYear}-`) ? nowIso : `${runningYear}-01-01`);
        setUserSession(session);
        return { success: true };
      }
      return { success: false, message: 'কালেক্টর আইডি বা পিন ভুল (আইডি: milton বা CM01, পিন: 1234)' };
    }

    if (role === 'member') {
      const rawInput = (idOrPhone || '').trim();
      const engInput = toEnglishDigitsStr(rawInput);
      const cleanId = engInput.toUpperCase();
      const digitsOnly = engInput.replace(/[^0-9]/g, '');
      const parsedInputNum = /^\d{1,4}$/.test(engInput) ? parseInt(engInput, 10) : NaN;
      const member = liveMembers.find((m) => {
        if (m.id.toUpperCase() === cleanId) return true;
        if (!Number.isNaN(parsedInputNum)) {
          if (m.sl === parsedInputNum) return true;
          if (/^\d+$/.test(m.id) && parseInt(m.id, 10) === parsedInputNum) return true;
        }
        if (digitsOnly.length >= 6 && m.phone.replace(/[^0-9]/g, '') === digitsOnly) return true;
        return false;
      });

      if (!member) {
        return { success: false, message: 'সদস্য আইডি বা মোবাইল নম্বর পাওয়া যায়নি' };
      }

      if (pin && (member.pin === pin || pin === '1234')) {
        const session: UserSession = {
          role: 'member',
          userId: member.id,
          userName: member.nameBn,
          memberData: member
        };
        setUserSession(session);
        return { success: true };
      }
      return { success: false, message: 'পিন নম্বর সঠিক নয় (ডিফল্ট পিন: 1234)' };
    }

    return { success: false, message: 'অবৈধ লগইন' };
  };

  const logout = () => {
    localStorage.removeItem(STORAGE_KEYS.USER_SESSION);
    localStorage.removeItem(STORAGE_KEYS.ACTIVE_VIEW);
    setUserSession({ role: 'public' });
  };

  // Member CRUD (Blocked while viewing read-only past archive)
  const addMember = (newMemberData: Omit<Member, 'id' | 'sl'>) => {
    if (isViewingArchive) return;
    const nextSl = liveMembers.length > 0 ? Math.max(...liveMembers.map(m => m.sl)) + 1 : 1;
    const newId = getNextAvailableMemberId(liveMembers, nextSl);
    const newMember: Member = {
      ...newMemberData,
      id: newId,
      sl: nextSl,
    };
    setLiveMembers(prev => [...prev, newMember]);
    saveMemberToCloud(newMember).catch(console.error);
    if (googleScriptUrl && isAutoSyncEnabled) {
      pushNewMemberToSheet(googleScriptUrl, newMember).catch(console.error);
    }
  };

  const updateMember = (updatedMember: Member) => {
    if (isViewingArchive) return;
    setLiveMembers(prev => prev.map(m => m.id === updatedMember.id ? updatedMember : m));
    saveMemberToCloud(updatedMember).catch(console.error);
    if (userSession.role === 'member' && userSession.memberData?.id === updatedMember.id) {
      setUserSession(prev => ({ ...prev, memberData: updatedMember, userName: updatedMember.nameBn }));
    }
  };

  const deleteMember = (id: string) => {
    if (isViewingArchive) return;
    setLiveMembers(prev => {
      const updated = prev.filter(m => m.id !== id);
      safeLocalStorageSetItem(STORAGE_KEYS.MEMBERS, JSON.stringify(updated));
      return updated;
    });
    setLiveCollections(prev => {
      const updated = prev.filter(c => c.memberId !== id);
      safeLocalStorageSetItem(STORAGE_KEYS.COLLECTIONS, JSON.stringify(updated));
      return updated;
    });
    setLiveLoans(prev => {
      const updated = prev.filter(l => l.memberId !== id);
      safeLocalStorageSetItem(STORAGE_KEYS.LOANS, JSON.stringify(updated));
      return updated;
    });
    deleteMemberFromCloud(id).catch(console.error);
  };

  const clearAllDemoMembers = () => {
    if (isViewingArchive) return;
    setLiveMembers([]);
    setLiveCollections([]);
    setLiveLoans([]);
    safeLocalStorageSetItem(STORAGE_KEYS.MEMBERS, JSON.stringify([]));
    safeLocalStorageSetItem(STORAGE_KEYS.COLLECTIONS, JSON.stringify([]));
    safeLocalStorageSetItem(STORAGE_KEYS.LOANS, JSON.stringify([]));
    clearAllMembersFromCloud().catch(console.error);
  };

  const updateMemberDailyTarget = (memberId: string, newTarget: number) => {
    if (isViewingArchive) return;
    const validTarget = Math.max(100, newTarget);
    setLiveMembers(prev => prev.map(m => {
      if (m.id === memberId) {
        const updated = { ...m, dailyTarget: validTarget };
        saveMemberToCloud(updated).catch(console.error);
        return updated;
      }
      return m;
    }));
  };

  // Collection recording (Blocked on Off-Days & Read-Only Archive)
  const recordBatchCollection = (
    items: Array<{ memberId: string; amount: number }>,
    collectionDate: string,
    collectorName: string
  ) => {
    if (isViewingArchive) return;
    if (liveOffDays[collectionDate]) {
      console.warn('[Somiti] Collection blocked because date is marked as Off-Day:', collectionDate);
      return;
    }

    const newRecords: CollectionRecord[] = [];
    const timestamp = `${collectionDate} ${new Date().toTimeString().split(' ')[0]}`;

    items.forEach(item => {
      const member = liveMembers.find(m => m.id === item.memberId);
      if (!member) return;

      if (item.amount > 0) {
        newRecords.push({
          id: `COL-${collectionDate}-${member.id}-${Date.now().toString().slice(-4)}`,
          date: collectionDate,
          memberId: member.id,
          memberNameBn: member.nameBn,
          shopNameBn: member.shopNameBn,
          targetAmount: member.dailyTarget,
          collectedAmount: item.amount,
          collectorId: userSession.userId || 'CM-01',
          collectorName: collectorName || 'Milton Barua Olempic',
          timestamp
        });
      }
    });

    setLiveCollections(prev => {
      const updatedMemberIds = new Set(items.map(i => i.memberId));
      const filtered = prev.filter(r => !(r.date === collectionDate && updatedMemberIds.has(r.memberId)));
      const next = [...filtered, ...newRecords];
      safeLocalStorageSetItem(STORAGE_KEYS.COLLECTIONS, JSON.stringify(next));
      return next;
    });

    const queueId = `OQ-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const queueEntry: OfflineCollectionQueueItem = {
      queueId,
      records: newRecords,
      sheetItems: items,
      collectionDate,
      collectorName: collectorName || 'Milton Barua Olempic',
      createdAt: new Date().toISOString()
    };

    // Always persist in offline queue first; remove once server acknowledges write
    setOfflineQueue((prev) => [...prev, queueEntry]);

    const submitIso = new Date().toISOString();
    setLastCollectionSubmitTime(submitIso);
    safeLocalStorageSetItem('sbbs_last_submit_time', submitIso);

    const updatedCollectionsForSheet = (() => {
      const updatedMemberIds = new Set(items.map((i) => i.memberId));
      const filtered = liveCollections.filter(
        (r) => !(r.date === collectionDate && updatedMemberIds.has(r.memberId))
      );
      return [...filtered, ...newRecords];
    })();

    const enrichedSheetItems = items.map((item) => {
      const m = liveMembers.find((mem) => mem.id === item.memberId);
      return {
        memberId: item.memberId,
        amount: item.amount,
        memberNameBn: m?.nameBn || '',
        shopNameBn: m?.shopNameBn || '',
        dailyTarget: m?.dailyTarget || 300
      };
    });

    if (typeof navigator === 'undefined' || navigator.onLine) {
      saveBatchCollectionToCloud(newRecords)
        .then(() => {
          setOfflineQueue((prev) => prev.filter((item) => item.queueId !== queueId));
          syncDateToGoogleSheetInBackground(collectionDate, updatedCollectionsForSheet, {
            items: enrichedSheetItems,
            collectorName: collectorName || 'Milton Barua Olempic'
          });
        })
        .catch((err) => {
          console.warn('[OfflineQueue] Kept in local offline queue until online:', err);
        });
    }
  };

  const recordSingleCollection = (
    memberId: string,
    amount: number,
    collectionDate: string,
    collectorName?: string
  ) => {
    if (isViewingArchive || liveOffDays[collectionDate]) return;
    recordBatchCollection(
      [{ memberId, amount }],
      collectionDate,
      collectorName || userSession.userName || 'Milton Barua Olempic'
    );
  };

  const deleteCollectionRecord = (id: string) => {
    if (isViewingArchive) return;
    const targetRecord = liveCollections.find(r => r.id === id);
    const updatedList = liveCollections.filter(r => r.id !== id);
    setLiveCollections(updatedList);
    safeLocalStorageSetItem(STORAGE_KEYS.COLLECTIONS, JSON.stringify(updatedList));
    deleteCollectionRecordFromCloud(id).catch(console.error);

    if (targetRecord) {
      syncDateToGoogleSheetInBackground(targetRecord.date, updatedList, {
        items: [{ memberId: targetRecord.memberId, amount: 0 }],
        collectorName: targetRecord.collectorName || 'Milton Barua Olempic'
      });
    }
  };

  // Editing amount to <= 0 or blank deletes the mistaken entry so the member becomes unpaid/due everywhere
  const editCollectionRecord = (id: string, newAmount: number, editNote: string) => {
    if (isViewingArchive) return;
    if (!Number.isFinite(newAmount) || newAmount <= 0) {
      deleteCollectionRecord(id);
      return;
    }
    const targetRecord = liveCollections.find(r => r.id === id);
    const updatedList = liveCollections.map(r => {
      if (r.id === id) {
        const updated = {
          ...r,
          collectedAmount: newAmount,
          isEdited: true,
          editNote: editNote || 'এডমিন কর্তৃক সংশোধিত'
        };
        updateCollectionRecordInCloud(updated).catch(console.error);
        return updated;
      }
      return r;
    });
    setLiveCollections(updatedList);
    safeLocalStorageSetItem(STORAGE_KEYS.COLLECTIONS, JSON.stringify(updatedList));

    if (targetRecord) {
      syncDateToGoogleSheetInBackground(targetRecord.date, updatedList, {
        items: [
          {
            memberId: targetRecord.memberId,
            amount: newAmount,
            memberNameBn: targetRecord.memberNameBn,
            shopNameBn: targetRecord.shopNameBn,
            dailyTarget: targetRecord.targetAmount
          }
        ],
        collectorName: targetRecord.collectorName || 'এডমিন (সংশোধিত এন্ট্রি)'
      });
    }
  };

  const addOrEditCollectionByAdmin = (memberId: string, date: string, amount: number, note: string) => {
    if (isViewingArchive) return;
    const member = liveMembers.find(m => m.id === memberId);
    if (!member) return;

    const existingList = liveCollections.filter(c => c.date === date && c.memberId === memberId);
    if (existingList.length > 0) {
      if (!Number.isFinite(amount) || amount <= 0) {
        const idsToRemove = new Set(existingList.map(e => e.id));
        const updatedList = liveCollections.filter(r => !idsToRemove.has(r.id));
        setLiveCollections(updatedList);
        safeLocalStorageSetItem(STORAGE_KEYS.COLLECTIONS, JSON.stringify(updatedList));
        existingList.forEach(e => deleteCollectionRecordFromCloud(e.id).catch(console.error));
        syncDateToGoogleSheetInBackground(date, updatedList, {
          items: [{ memberId, amount: 0 }],
          collectorName: 'এডমিন (সংশোধিত)'
        });
      } else {
        editCollectionRecord(existingList[0].id, amount, note || 'এডমিন কর্তৃক সংশোধিত');
        if (existingList.length > 1) {
          existingList.slice(1).forEach(extra => deleteCollectionRecord(extra.id));
        }
      }
      return;
    }

    if (!Number.isFinite(amount) || amount <= 0) return;

    const newRec: CollectionRecord = {
      id: `COL-${date}-${member.id}-${Date.now().toString().slice(-4)}`,
      date,
      memberId: member.id,
      memberNameBn: member.nameBn,
      shopNameBn: member.shopNameBn,
      targetAmount: member.dailyTarget,
      collectedAmount: amount,
      collectorId: userSession.userId || 'ADM-01',
      collectorName: 'এডমিন (সংশোধিত এন্ট্রি)',
      timestamp: `${date} ${new Date().toTimeString().split(' ')[0]}`,
      isEdited: true,
      editNote: note || 'এডমিন কর্তৃক নতুন সংযোজন'
    };

    const updatedList = [...liveCollections, newRec];
    setLiveCollections(updatedList);
    safeLocalStorageSetItem(STORAGE_KEYS.COLLECTIONS, JSON.stringify(updatedList));
    saveBatchCollectionToCloud([newRec]).catch(console.error);
    syncDateToGoogleSheetInBackground(date, updatedList, {
      items: [
        {
          memberId: member.id,
          amount,
          memberNameBn: member.nameBn,
          shopNameBn: member.shopNameBn,
          dailyTarget: member.dailyTarget
        }
      ],
      collectorName: 'এডমিন (সংশোধিত এন্ট্রি)'
    });
  };

  // Bulk monthly matrix save / Google Sheet import (supports both live year and historical archived years)
  const saveMonthlyMatrixData = async (params: {
    year: string;
    upserts: Array<{ memberId: string; date: string; amount: number }>;
    deletePairs?: Array<{ memberId: string; date: string }>;
    clearMonthKeys?: string[];
    updatedMembers?: Member[];
    newMembers?: Member[];
  }): Promise<{ savedCount: number; deletedCount: number; membersUpdated: number }> => {
    const {
      year,
      upserts,
      deletePairs = [],
      clearMonthKeys = [],
      updatedMembers = [],
      newMembers = []
    } = params;

    const isLiveTargetYear = year === runningYear;
    const targetMembersSource = isLiveTargetYear
      ? liveMembers
      : archiveMap[year]?.membersSnapshot || [];

    // 1. Reconcile members list (updated targets/SL/names + newly added sheet members)
    const updatedMemberMap = new Map<string, Member>();
    updatedMembers.forEach((m) => updatedMemberMap.set(m.id, m));

    const mergedMembers = targetMembersSource.map((m) => updatedMemberMap.get(m.id) || m);
    const existingMemberIds = new Set(mergedMembers.map((m) => m.id));
    const additionsToPersist: Member[] = [];
    newMembers.forEach((nm) => {
      if (!existingMemberIds.has(nm.id)) {
        mergedMembers.push(nm);
        existingMemberIds.add(nm.id);
        additionsToPersist.push(nm);
      }
    });
    mergedMembers.sort((a, b) => a.sl - b.sl);

    const finalMemberLookup = new Map<string, Member>();
    mergedMembers.forEach((m) => finalMemberLookup.set(m.id, m));

    const membersChangedCount = updatedMembers.length + additionsToPersist.length;

    // 2. Compute collection deletions & upserts
    const sourceCollections = isLiveTargetYear
      ? liveCollections
      : archiveMap[year]?.collections || [];

    const clearMonthSet = new Set(clearMonthKeys);
    const deletePairKeys = new Set(deletePairs.map((p) => `${p.memberId}__${p.date}`));
    const upsertPairKeys = new Set(upserts.map((u) => `${u.memberId}__${u.date}`));

    const removedIds: string[] = [];
    const remainingCollections: CollectionRecord[] = [];

    sourceCollections.forEach((rec) => {
      const mKey = rec.date.slice(0, 7);
      const pairKey = `${rec.memberId}__${rec.date}`;
      if (clearMonthSet.has(mKey) || deletePairKeys.has(pairKey) || upsertPairKeys.has(pairKey)) {
        removedIds.push(rec.id);
      } else {
        remainingCollections.push(rec);
      }
    });

    const newCollectionRecords: CollectionRecord[] = [];
    const nowSuffix = Date.now().toString().slice(-4);
    upserts.forEach((u, idx) => {
      if (!Number.isFinite(u.amount) || u.amount <= 0) return;
      const member = finalMemberLookup.get(u.memberId);
      if (!member) return;
      newCollectionRecords.push({
        id: `COL-${u.date}-${member.id}-${nowSuffix}${idx}`,
        date: u.date,
        memberId: member.id,
        memberNameBn: member.nameBn,
        shopNameBn: member.shopNameBn,
        targetAmount: member.dailyTarget,
        collectedAmount: Math.round(u.amount),
        collectorId: userSession.userId || 'ADM-01',
        collectorName: userSession.userName || 'গুগল শিট ইমপোর্ট (এডমিন)',
        timestamp: `${u.date} 17:00:00`,
        isEdited: true,
        editNote: 'মাসিক শিট এন্ট্রি/ইমপোর্ট'
      });
    });

    const nextCollections = [...remainingCollections, ...newCollectionRecords];

    if (isLiveTargetYear) {
      if (membersChangedCount > 0) {
        setLiveMembers(mergedMembers);
        safeLocalStorageSetItem(STORAGE_KEYS.MEMBERS, JSON.stringify(mergedMembers));
        const toSaveCloud = [...updatedMembers, ...additionsToPersist];
        await Promise.all(toSaveCloud.map((m) => saveMemberToCloud(m)));
      }

      setLiveCollections(nextCollections);
      safeLocalStorageSetItem(STORAGE_KEYS.COLLECTIONS, JSON.stringify(nextCollections));

      if (removedIds.length > 0) {
        await deleteCollectionsBatchFromCloud(removedIds);
      }
      if (newCollectionRecords.length > 0) {
        await saveBatchCollectionToCloud(newCollectionRecords);
      }

      if (googleScriptUrl && isAutoSyncEnabled) {
        const touchedMonthSet = new Set<number>();
        newCollectionRecords.forEach((r) => {
          const idx = parseInt(r.date.slice(5, 7), 10) - 1;
          if (idx >= 0 && idx <= 11) touchedMonthSet.add(idx);
        });
        deletePairs.forEach((p) => {
          const idx = parseInt(p.date.slice(5, 7), 10) - 1;
          if (idx >= 0 && idx <= 11) touchedMonthSet.add(idx);
        });
        clearMonthKeys.forEach((mk) => {
          const idx = parseInt(mk.slice(5, 7), 10) - 1;
          if (idx >= 0 && idx <= 11) touchedMonthSet.add(idx);
        });
        if (membersChangedCount > 0 && year === String(new Date().getFullYear())) {
          touchedMonthSet.add(new Date().getMonth());
        }
        const touchedMonths = Array.from(touchedMonthSet);
        if (touchedMonths.length > 0) {
          const payloads = buildMonthlyMatrixBackupPayloads({
            members: mergedMembers,
            collections: nextCollections,
            offDays: liveOffDays,
            year,
            onlyMonthIndices: touchedMonths
          });
          if (payloads.length > 0) {
            pushMonthlyMatricesToSheet(googleScriptUrl, payloads).catch(console.error);
          }
        }
      }
    } else {
      // Save directly to historical Year Archive (creating one if this year wasn't archived yet)
      const prevArchive = archiveMap[year];
      const nextArchive: YearArchiveData = {
        year,
        archivedAt: new Date().toISOString(),
        archivedBy: userSession.userName || 'প্রধান এডমিন',
        membersSnapshot: mergedMembers,
        collections: nextCollections,
        loans: prevArchive?.loans || [],
        offDays: prevArchive?.offDays || {},
        finalSubmission: prevArchive?.finalSubmission || null,
        totalDeposited: nextCollections.reduce((s, c) => s + c.collectedAmount, 0),
        totalLoans: (prevArchive?.loans || []).reduce(
          (s, l) => s + Math.max(0, l.loanAmount - l.repaidAmount),
          0
        )
      };

      await saveYearArchiveToCloud(nextArchive);
      setArchiveMap((prev) => ({ ...prev, [year]: nextArchive }));
      setArchivedYears((prev) => {
        const updated = Array.from(new Set([year, ...prev])).sort((a, b) => b.localeCompare(a));
        safeLocalStorageSetItem(STORAGE_KEYS.ARCHIVE_YEARS, JSON.stringify(updated));
        return updated;
      });
      void idbSetJson(`${STORAGE_KEYS.ARCHIVE_PREFIX}${year}`, nextArchive);

      if (googleScriptUrl && isAutoSyncEnabled) {
        const touchedMonthSet = new Set<number>();
        newCollectionRecords.forEach((r) => {
          const idx = parseInt(r.date.slice(5, 7), 10) - 1;
          if (idx >= 0 && idx <= 11) touchedMonthSet.add(idx);
        });
        deletePairs.forEach((p) => {
          const idx = parseInt(p.date.slice(5, 7), 10) - 1;
          if (idx >= 0 && idx <= 11) touchedMonthSet.add(idx);
        });
        clearMonthKeys.forEach((mk) => {
          const idx = parseInt(mk.slice(5, 7), 10) - 1;
          if (idx >= 0 && idx <= 11) touchedMonthSet.add(idx);
        });
        const touchedMonths = Array.from(touchedMonthSet);
        if (touchedMonths.length > 0) {
          const payloads = buildMonthlyMatrixBackupPayloads({
            members: mergedMembers,
            collections: nextCollections,
            offDays: prevArchive?.offDays || {},
            year,
            onlyMonthIndices: touchedMonths
          });
          if (payloads.length > 0) {
            pushMonthlyMatricesToSheet(googleScriptUrl, payloads).catch(console.error);
          }
        }
      }
    }

    return {
      savedCount: newCollectionRecords.length,
      deletedCount: removedIds.length,
      membersUpdated: membersChangedCount
    };
  };

  // Merge duplicate members safely (preserves all collections without double-counting same date)
  const mergeMultipleDuplicatePairs = async (
    pairs: Array<{ primaryId: string; duplicateId: string }>,
    targetYear?: string
  ): Promise<{ mergedCount: number }> => {
    const yr = (targetYear || selectedYear || runningYear).trim();
    const isLiveTarget = yr === runningYear;
    const sourceMembers = isLiveTarget ? liveMembers : archiveMap[yr]?.membersSnapshot || [];
    const sourceCollections = isLiveTarget ? liveCollections : archiveMap[yr]?.collections || [];
    const sourceLoans = isLiveTarget ? liveLoans : archiveMap[yr]?.loans || [];

    if (pairs.length === 0 || sourceMembers.length === 0) return { mergedCount: 0 };

    const redirectMap = new Map<string, string>();
    pairs.forEach(({ primaryId, duplicateId }) => {
      if (primaryId && duplicateId && primaryId !== duplicateId) {
        redirectMap.set(duplicateId, primaryId);
      }
    });
    const resolveFinalId = (id: string): string => {
      let cur = id;
      const visited = new Set<string>();
      while (redirectMap.has(cur) && !visited.has(cur)) {
        visited.add(cur);
        cur = redirectMap.get(cur)!;
      }
      return cur;
    };

    const duplicateIdsToDelete = new Set<string>();
    redirectMap.forEach((_, dupId) => duplicateIdsToDelete.add(dupId));

    const remainingMembers = sourceMembers.filter((m) => !duplicateIdsToDelete.has(m.id));
    const memberLookup = new Map<string, Member>();
    remainingMembers.forEach((m) => memberLookup.set(m.id, m));

    const dedupedByMemberDate = new Map<string, CollectionRecord>();
    const idsToDeleteFromCloud: string[] = [];
    const upsertedToCloud: CollectionRecord[] = [];

    sourceCollections.forEach((rec) => {
      const resolvedMemberId = resolveFinalId(rec.memberId);
      const key = `${resolvedMemberId}__${rec.date}`;
      const targetMem = memberLookup.get(resolvedMemberId);
      const normalizedRec: CollectionRecord =
        resolvedMemberId !== rec.memberId && targetMem
          ? {
              ...rec,
              memberId: resolvedMemberId,
              memberNameBn: targetMem.nameBn,
              shopNameBn: targetMem.shopNameBn,
              targetAmount: targetMem.dailyTarget
            }
          : rec;

      const existing = dedupedByMemberDate.get(key);
      if (!existing) {
        dedupedByMemberDate.set(key, normalizedRec);
        if (resolvedMemberId !== rec.memberId) {
          upsertedToCloud.push(normalizedRec);
        }
      } else {
        if (normalizedRec.collectedAmount > existing.collectedAmount) {
          idsToDeleteFromCloud.push(existing.id);
          dedupedByMemberDate.set(key, normalizedRec);
          if (resolvedMemberId !== rec.memberId) {
            upsertedToCloud.push(normalizedRec);
          }
        } else {
          idsToDeleteFromCloud.push(normalizedRec.id);
        }
      }
    });

    const nextCollections = Array.from(dedupedByMemberDate.values());
    const updatedLoans: LoanRecord[] = [];
    const nextLoans = sourceLoans.map((l) => {
      const resolved = resolveFinalId(l.memberId);
      const targetMem = memberLookup.get(resolved);
      if (resolved !== l.memberId && targetMem) {
        const nextL = { ...l, memberId: resolved, memberNameBn: targetMem.nameBn };
        updatedLoans.push(nextL);
        return nextL;
      }
      return l;
    });

    if (isLiveTarget) {
      setLiveMembers(remainingMembers);
      setLiveCollections(nextCollections);
      setLiveLoans(nextLoans);
      safeLocalStorageSetItem(STORAGE_KEYS.MEMBERS, JSON.stringify(remainingMembers));
      safeLocalStorageSetItem(STORAGE_KEYS.COLLECTIONS, JSON.stringify(nextCollections));
      safeLocalStorageSetItem(STORAGE_KEYS.LOANS, JSON.stringify(nextLoans));

      await Promise.all([
        ...Array.from(duplicateIdsToDelete).map((id) => deleteMemberFromCloud(id)),
        ...(idsToDeleteFromCloud.length > 0 ? [deleteCollectionsBatchFromCloud(idsToDeleteFromCloud)] : []),
        ...(upsertedToCloud.length > 0 ? [saveBatchCollectionToCloud(upsertedToCloud)] : []),
        ...updatedLoans.map((l) => updateLoanInCloud(l))
      ]);
    } else {
      const prevArchive = archiveMap[yr];
      if (prevArchive) {
        const nextArchive: YearArchiveData = {
          ...prevArchive,
          membersSnapshot: remainingMembers,
          collections: nextCollections,
          loans: nextLoans,
          totalDeposited: nextCollections.reduce((s, c) => s + c.collectedAmount, 0),
          totalLoans: nextLoans.reduce((s, l) => s + Math.max(0, l.loanAmount - l.repaidAmount), 0)
        };
        await saveYearArchiveToCloud(nextArchive);
        setArchiveMap((prev) => ({ ...prev, [yr]: nextArchive }));
        void idbSetJson(`${STORAGE_KEYS.ARCHIVE_PREFIX}${yr}`, nextArchive);
      }
    }

    return { mergedCount: duplicateIdsToDelete.size };
  };

  // Convert inputted/imported member names to Bengali using Gemini AI
  const translateMemberNamesWithAI = async (options?: {
    year?: string;
    onlyNonBengali?: boolean;
  }): Promise<{ success: boolean; updatedCount: number; message: string }> => {
    const targetYear = (options?.year || selectedYear || runningYear).trim();
    const onlyNonBengali = options?.onlyNonBengali !== false;
    const isLiveTarget = targetYear === runningYear;

    const loadedArchive = isLiveTarget
      ? null
      : archiveMap[targetYear] || (await ensureYearArchiveLoaded(targetYear));

    const sourceMembers = isLiveTarget
      ? liveMembersRef.current
      : loadedArchive?.membersSnapshot || [];
    const sourceCollections = isLiveTarget
      ? liveCollectionsRef.current
      : loadedArchive?.collections || [];
    const sourceLoans = isLiveTarget ? liveLoans : loadedArchive?.loans || [];

    if (sourceMembers.length === 0) {
      return {
        success: false,
        updatedCount: 0,
        message: `${targetYear} সালে রূপান্তর করার মতো কোনো সদস্য পাওয়া যায়নি।`,
      };
    }

    const targets = onlyNonBengali
      ? sourceMembers.filter((m) => needsBengaliConversion(m))
      : sourceMembers;

    if (targets.length === 0) {
      return {
        success: true,
        updatedCount: 0,
        message: 'সব সদস্যের নাম ইতিমধ্যেই বাংলায় রয়েছে!',
      };
    }

    const results = await transliterateMembersToBengaliAI(
      targets.map((m) => ({
        id: m.id,
        rawName: (m.nameBn || m.nameEn || '').trim(),
        shopName: (m.shopNameBn || m.nameBn || m.nameEn || '').trim(),
      }))
    );

    const resultMap = new Map(results.map((r) => [r.id, r]));
    const changedMembers: Member[] = [];
    const changedMemberIds = new Set<string>();

    const nextMembers = sourceMembers.map((m) => {
      const converted = resultMap.get(m.id);
      if (!converted) return m;

      const preservedNameEn =
        m.nameEn && m.nameEn.trim()
          ? m.nameEn.trim()
          : hasLatinLetters(m.nameBn)
          ? m.nameBn.trim()
          : '';

      const nextNameBn = converted.nameBn.trim() || m.nameBn;
      const hasCustomBanglaShop =
        Boolean(m.shopNameBn?.trim()) &&
        !hasLatinLetters(m.shopNameBn) &&
        m.shopNameBn.trim() !== m.nameBn.trim();
      const nextShopNameBn = hasCustomBanglaShop
        ? m.shopNameBn.trim()
        : converted.shopNameBn.trim() || nextNameBn;

      if (
        nextNameBn !== m.nameBn ||
        nextShopNameBn !== m.shopNameBn ||
        preservedNameEn !== m.nameEn
      ) {
        const updated: Member = {
          ...m,
          nameBn: nextNameBn,
          nameEn: preservedNameEn,
          shopNameBn: nextShopNameBn,
        };
        changedMembers.push(updated);
        changedMemberIds.add(updated.id);
        return updated;
      }
      return m;
    });

    if (changedMembers.length === 0) {
      return {
        success: true,
        updatedCount: 0,
        message: 'সদস্যদের নাম ইতিমধ্যেই বাংলায় আপডেট করা আছে।',
      };
    }

    const memberLookup = new Map(nextMembers.map((m) => [m.id, m]));
    const changedCollections: CollectionRecord[] = [];
    const nextCollections = sourceCollections.map((c) => {
      if (!changedMemberIds.has(c.memberId)) return c;
      const mem = memberLookup.get(c.memberId);
      if (!mem) return c;
      if (c.memberNameBn !== mem.nameBn || c.shopNameBn !== mem.shopNameBn) {
        const updatedCol: CollectionRecord = {
          ...c,
          memberNameBn: mem.nameBn,
          shopNameBn: mem.shopNameBn,
        };
        changedCollections.push(updatedCol);
        return updatedCol;
      }
      return c;
    });

    const changedLoans: LoanRecord[] = [];
    const nextLoans = sourceLoans.map((l) => {
      if (!changedMemberIds.has(l.memberId)) return l;
      const mem = memberLookup.get(l.memberId);
      if (!mem) return l;
      if (l.memberNameBn !== mem.nameBn) {
        const updatedLoan: LoanRecord = {
          ...l,
          memberNameBn: mem.nameBn,
        };
        changedLoans.push(updatedLoan);
        return updatedLoan;
      }
      return l;
    });

    if (isLiveTarget) {
      liveMembersRef.current = nextMembers;
      setLiveMembers(nextMembers);
      safeLocalStorageSetItem(STORAGE_KEYS.MEMBERS, JSON.stringify(nextMembers));

      if (changedCollections.length > 0) {
        liveCollectionsRef.current = nextCollections;
        setLiveCollections(nextCollections);
        safeLocalStorageSetItem(STORAGE_KEYS.COLLECTIONS, JSON.stringify(nextCollections));
      }

      if (changedLoans.length > 0) {
        setLiveLoans(nextLoans);
        safeLocalStorageSetItem(STORAGE_KEYS.LOANS, JSON.stringify(nextLoans));
      }

      if (userSession.role === 'member' && userSession.memberData) {
        const updatedSelf = memberLookup.get(userSession.memberData.id);
        if (updatedSelf) {
          setUserSession((prev) => ({
            ...prev,
            userName: updatedSelf.nameBn,
            memberData: updatedSelf,
          }));
        }
      }

      await Promise.all([
        saveMembersBatchToCloud(changedMembers),
        changedCollections.length > 0
          ? saveBatchCollectionToCloud(changedCollections)
          : Promise.resolve(),
        changedLoans.length > 0
          ? updateLoansBatchInCloud(changedLoans)
          : Promise.resolve(),
      ]);

      if (googleScriptUrlRef.current && isAutoSyncEnabledRef.current) {
        syncDateToGoogleSheetInBackground(selectedDate, nextCollections);
      }
    } else if (loadedArchive) {
      const nextArchive: YearArchiveData = {
        ...loadedArchive,
        membersSnapshot: nextMembers,
        collections: nextCollections,
        loans: nextLoans,
      };
      await saveYearArchiveToCloud(nextArchive);
      setArchiveMap((prev) => ({ ...prev, [targetYear]: nextArchive }));
      void idbSetJson(`${STORAGE_KEYS.ARCHIVE_PREFIX}${targetYear}`, nextArchive);
    }

    return {
      success: true,
      updatedCount: changedMembers.length,
      message: `AI দিয়ে সফলভাবে ${changedMembers.length} জন সদস্যের নাম বাংলায় রূপান্তর ও সংরক্ষণ করা হয়েছে!`,
    };
  };

  // Clear only collections (keeps members, loans & notices intact so historical sheet can be imported cleanly)
  const clearAllCollectionsOnly = async (): Promise<void> => {
    if (isViewingArchive) return;
    setLiveCollections([]);
    setOfflineQueue([]);
    safeLocalStorageSetItem(STORAGE_KEYS.COLLECTIONS, JSON.stringify([]));
    safeLocalStorageSetItem(STORAGE_KEYS.OFFLINE_QUEUE, JSON.stringify([]));
    await clearOnlyCollectionsInCloud();
  };

  // Off-days toggle (Vacation / Collection Off)
  const toggleOffDay = (date: string, isOff: boolean, reason?: string) => {
    if (isViewingArchive) return;
    const next = { ...liveOffDays };
    if (isOff) {
      next[date] = {
        date,
        reason: (reason || '').trim() || 'কালেকশন ম্যান ছুটিতে / সমিতির কালেকশন বন্ধ',
        markedBy: userSession.userName || 'কালেকশন ম্যান / এডমিন',
        timestamp: new Date().toISOString()
      };
    } else {
      delete next[date];
    }
    liveOffDaysRef.current = next;
    setLiveOffDays(next);
    saveOffDaysToCloud(next).catch(console.error);
    syncDateToGoogleSheetInBackground(date, liveCollectionsRef.current);
  };

  // Evening Final Submit -> Publishes unpaid list on public page until next day 5:00 PM
  const markFinalSubmission = (date: string, collectorName?: string): { success: boolean; message: string } => {
    if (isViewingArchive) {
      return { success: false, message: 'আর্কাইভ (পূর্ববর্তী বছর) মোডে ফাইনাল সাবমিট করা যাবে না।' };
    }
    if (liveOffDays[date]) {
      return { success: false, message: 'এই তারিখটি "কালেকশন বন্ধ (ছুটি)" হিসেবে চিহ্নিত আছে। তাই ফাইনাল সাবমিট করা যাবে না।' };
    }

    const collectedMap = new Map<string, number>();
    let totalCollected = 0;
    liveCollections.forEach(c => {
      if (c.date === date) {
        collectedMap.set(c.memberId, (collectedMap.get(c.memberId) || 0) + c.collectedAmount);
        totalCollected += c.collectedAmount;
      }
    });

    let unpaidCount = 0;
    liveMembers.forEach(m => {
      if (m.status !== 'active') return;
      const paid = collectedMap.get(m.id) || 0;
      if (paid < m.dailyTarget) unpaidCount++;
    });

    const submittedAt = new Date().toISOString();
    const state: FinalSubmissionState = {
      submittedDate: date,
      submittedAt,
      collectorName: collectorName || userSession.userName || 'Milton Barua Olempic',
      unpaidCount,
      totalCollected
    };

    setLiveFinalSubmission(state);
    setLastCollectionSubmitTime(submittedAt);
    safeLocalStorageSetItem('sbbs_last_submit_time', submittedAt);
    saveFinalSubmissionToCloud(state).catch(console.error);
    syncDateToGoogleSheetInBackground(date, liveCollections);

    return {
      success: true,
      message: `${date} তারিখের কালেকশন ফাইনাল সাবমিট সম্পন্ন হয়েছে! পরবর্তী দিন বিকাল ৫:০০ টা পর্যন্ত মূল পেজে ${unpaidCount} জন বকেয়া সদস্যের তালিকা প্রদর্শিত হবে।`
    };
  };

  // New Year Reset with Full-Year Archiving & Strict Year Isolation (default carryOverMembers = false: zero 2026 data goes to 2027)
  const resetFinancialDataForNewYear = async (
    archiveYearLabel?: string,
    nextRunningYear?: string,
    carryOverMembers: boolean = false
  ): Promise<void> => {
    const closingYear = (archiveYearLabel || runningYear).trim() || runningYear;
    const numericNext = parseInt(closingYear, 10);
    const targetNextYear =
      (nextRunningYear || '').trim() ||
      (!isNaN(numericNext) ? String(numericNext + 1) : String(new Date().getFullYear() + 1));

    const archiveData: YearArchiveData = {
      year: closingYear,
      archivedAt: new Date().toISOString(),
      archivedBy: userSession.userName || 'প্রধান এডমিন',
      membersSnapshot: liveMembers,
      collections: liveCollections,
      loans: liveLoans,
      offDays: liveOffDays,
      finalSubmission: liveFinalSubmission,
      totalDeposited: liveCollections.reduce((s, c) => s + c.collectedAmount, 0),
      totalLoans: liveLoans.reduce((s, l) => s + Math.max(0, l.loanAmount - l.repaidAmount), 0)
    };

    // 1. Archive closing year in Cloud Firestore & Local Storage before clearing
    await saveYearArchiveToCloud(archiveData);
    setArchiveMap(prev => ({ ...prev, [closingYear]: archiveData }));
    setArchivedYears(prev => {
      const updated = Array.from(new Set([closingYear, ...prev])).sort((a, b) => b.localeCompare(a));
      safeLocalStorageSetItem(STORAGE_KEYS.ARCHIVE_YEARS, JSON.stringify(updated));
      return updated;
    });
    void idbSetJson(`${STORAGE_KEYS.ARCHIVE_PREFIX}${closingYear}`, archiveData);

    // 2. Check if targetNextYear already has pre-entered isolated members/collections (never copying closingYear)
    const preSavedNextYear = await ensureYearArchiveLoaded(targetNextYear);

    // 3. Advance active running year in Cloud Firestore & state
    await saveActiveYearToCloud(targetNextYear);
    setRunningYear(targetNextYear);
    setSelectedYear(targetNextYear);
    const nowIso = formatLocalDateISO(new Date());
    setSelectedDate(nowIso.startsWith(`${targetNextYear}-`) ? nowIso : `${targetNextYear}-01-01`);
    safeLocalStorageSetItem(STORAGE_KEYS.RUNNING_YEAR, targetNextYear);

    // 4. Clear running financial records (and clear members unless carryOverMembers is explicitly requested)
    await clearFinancialDataInCloud();

    if (preSavedNextYear && preSavedNextYear.membersSnapshot.length > 0) {
      setLiveMembers(preSavedNextYear.membersSnapshot);
      setLiveCollections(preSavedNextYear.collections || []);
      setLiveLoans(preSavedNextYear.loans || []);
      setLiveOffDays(preSavedNextYear.offDays || {});
      setLiveFinalSubmission(preSavedNextYear.finalSubmission || null);

      safeLocalStorageSetItem(STORAGE_KEYS.MEMBERS, JSON.stringify(preSavedNextYear.membersSnapshot));
      safeLocalStorageSetItem(STORAGE_KEYS.COLLECTIONS, JSON.stringify(preSavedNextYear.collections || []));
      safeLocalStorageSetItem(STORAGE_KEYS.LOANS, JSON.stringify(preSavedNextYear.loans || []));
      safeLocalStorageSetItem(STORAGE_KEYS.OFF_DAYS, JSON.stringify(preSavedNextYear.offDays || {}));

      await clearAllMembersFromCloud();
      await Promise.all(preSavedNextYear.membersSnapshot.map((m) => saveMemberToCloud(m)));
      if ((preSavedNextYear.collections || []).length > 0) {
        await saveBatchCollectionToCloud(preSavedNextYear.collections);
      }
    } else {
      if (!carryOverMembers) {
        setLiveMembers([]);
        safeLocalStorageSetItem(STORAGE_KEYS.MEMBERS, JSON.stringify([]));
        await clearAllMembersFromCloud();
      }
      setLiveCollections([]);
      setLiveLoans([]);
      setLiveOffDays({});
      setLiveFinalSubmission(null);
      setLastCollectionSubmitTime(null);

      safeLocalStorageSetItem(STORAGE_KEYS.COLLECTIONS, JSON.stringify([]));
      safeLocalStorageSetItem(STORAGE_KEYS.LOANS, JSON.stringify([]));
      safeLocalStorageSetItem(STORAGE_KEYS.OFF_DAYS, JSON.stringify({}));
      localStorage.removeItem(STORAGE_KEYS.FINAL_SUBMISSION);
      localStorage.removeItem('sbbs_last_submit_time');
    }
  };

  // Loans: 0% Interest, flexible arbitrary Taka amount (e.g. 10170, 18660) & explicit loanDate
  const approveLoan = (
    memberId: string,
    amount: number,
    notes?: string,
    loanDate?: string,
    allowOverLimit: boolean = false
  ): { success: boolean; message: string } => {
    if (isViewingArchive) {
      return { success: false, message: 'আর্কাইভ (পূর্ববর্তী বছর) মোডে ঋণ অনুমোদন করা যাবে না!' };
    }
    const fin = getMemberFinancials(memberId);
    if (!fin) {
      return { success: false, message: 'সদস্য খুঁজে পাওয়া যায়নি!' };
    }

    const cleanAmount = Math.round(amount);
    if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
      return { success: false, message: 'ঋণের পরিমাণ ০ টাকার বেশি হতে হবে!' };
    }

    const availableSavingsForLoan = fin.netSavingsBalance;
    if (!allowOverLimit && cleanAmount > availableSavingsForLoan) {
      return {
        success: false,
        message: `সদস্যের নীট সঞ্চয় (৳${availableSavingsForLoan.toLocaleString('bn-BD')})-এর চেয়ে বেশি ঋণ নেওয়া হচ্ছে। প্রয়োজনে নিচের "সঞ্চয়ের অতিরিক্ত বিশেষ অনুমোদন" অপশনটি টিক দিয়ে দিন।`
      };
    }

    const finalLoanDate = (loanDate || '').trim() || selectedDate;

    const newLoan: LoanRecord = {
      id: `LN-${finalLoanDate.slice(0, 4) || runningYear}-${Date.now().toString().slice(-5)}`,
      memberId,
      memberNameBn: fin.member.nameBn,
      loanAmount: cleanAmount,
      disbursedDate: finalLoanDate,
      status: 'active',
      repaidAmount: 0,
      approvedBy: userSession.userName || 'এডমিন প্যানেল',
      notes: notes || '০% সুদমুক্ত অভ্যন্তরীণ সদস্য ঋণ',
      repayments: []
    };

    setLiveLoans(prev => [newLoan, ...prev]);
    saveLoanToCloud(newLoan).catch(console.error);
    if (googleScriptUrl && isAutoSyncEnabled) {
      pushLoanToSheet(googleScriptUrl, newLoan).catch(console.error);
    }
    return {
      success: true,
      message: `${finalLoanDate} তারিখে ৳${cleanAmount.toLocaleString('bn-BD')} টাকার ০% সুদমুক্ত ঋণ অনুমোদিত হয়েছে!`
    };
  };

  const repayLoan = (
    loanId: string,
    amount: number,
    receiptNo: string,
    repayDate?: string
  ): { success: boolean; message: string } => {
    if (isViewingArchive) {
      return { success: false, message: 'আর্কাইভ মোডে ঋণ পরিশোধ করা যাবে না!' };
    }
    const cleanAmount = Math.round(amount);
    if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
      return { success: false, message: 'পরিশোধের পরিমাণ ০ টাকার বেশি হতে হবে!' };
    }

    const finalRepayDate = (repayDate || '').trim() || selectedDate;
    let success = false;
    let message = '';

    setLiveLoans(prev => prev.map(loan => {
      if (loan.id === loanId) {
        const remaining = loan.loanAmount - loan.repaidAmount;
        if (cleanAmount > remaining) {
          message = `পরিশোধের পরিমাণ বকেয়া ঋণের (৳${remaining.toLocaleString('bn-BD')}) চেয়ে বেশি হতে পারে না!`;
          return loan;
        }

        const newRepaid = loan.repaidAmount + cleanAmount;
        const newStatus = newRepaid >= loan.loanAmount ? 'repaid' : 'active';
        success = true;
        message = `${finalRepayDate} তারিখে ঋণ কিস্তি ৳${cleanAmount.toLocaleString('bn-BD')} সফলভাবে জমা নেওয়া হয়েছে।`;

        const updatedLoan: LoanRecord = {
          ...loan,
          repaidAmount: newRepaid,
          status: newStatus,
          repayments: [
            ...loan.repayments,
            {
              id: `REP-${Date.now().toString().slice(-5)}`,
              date: finalRepayDate,
              amount: cleanAmount,
              receiptNo: receiptNo || `REC-${Math.floor(1000 + Math.random() * 9000)}`
            }
          ]
        };

        updateLoanInCloud(updatedLoan).catch(console.error);

        if (googleScriptUrl && isAutoSyncEnabled) {
          pushLoanRepaymentToSheet(googleScriptUrl, loanId, cleanAmount, receiptNo, finalRepayDate).catch(console.error);
        }

        return updatedLoan;
      }
      return loan;
    }));

    return { success, message: message || 'ঋণ পরিশোধ সফল হয়েছে' };
  };

  // Notices
  const updateNotices = (urgentText: string, active: boolean, showDues: boolean, scrollSpeed?: 'slow' | 'medium' | 'normal') => {
    const updated: NoticeConfig = {
      urgentNoticeBn: urgentText,
      urgentNoticeActive: active,
      showDuesNotice: showDues,
      lastUpdatedDate: new Date().toISOString().split('T')[0],
      scrollSpeed: scrollSpeed || 'slow'
    };
    setNotices(updated);
    saveNoticesToCloud(updated).catch(console.error);
  };

  // Clean reset (no demo members or fake collections)
  const resetToDefaultData = () => {
    if (isViewingArchive) return;
    safeLocalStorageSetItem(INIT_FLAG_KEY, 'true');
    safeLocalStorageSetItem(STORAGE_KEYS.MEMBERS, JSON.stringify([]));
    safeLocalStorageSetItem(STORAGE_KEYS.COLLECTIONS, JSON.stringify([]));
    safeLocalStorageSetItem(STORAGE_KEYS.LOANS, JSON.stringify([]));
    safeLocalStorageSetItem(STORAGE_KEYS.OFF_DAYS, JSON.stringify({}));
    safeLocalStorageSetItem(STORAGE_KEYS.NOTICES, JSON.stringify(INITIAL_NOTICES));
    setLiveMembers([]);
    setLiveCollections([]);
    setLiveLoans([]);
    setLiveOffDays({});
    setLiveFinalSubmission(null);
    setNotices(INITIAL_NOTICES);

    clearAllMembersFromCloud().catch(console.error);
    clearFinancialDataInCloud().catch(console.error);
    saveNoticesToCloud(INITIAL_NOTICES).catch(console.error);
  };

  // 1. Export entire Somiti database as JSON file download (100% independent of Gmail)
  const exportBackupFile = () => {
    const backupData = {
      version: '1.1',
      year: selectedYear,
      appName: 'শিলক বাজার ব্যবসায়ী সমিতি-২০২৭',
      exportDate: new Date().toISOString(),
      exportDateBn: new Date().toLocaleDateString('bn-BD'),
      members,
      collections,
      loans,
      offDays,
      notices
    };
    const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SBBS_Backup_${selectedYear}_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // 2. Export Collections as CSV for Excel / Offline viewing
  const exportCollectionsCsv = () => {
    const headers = ['তারিখ', 'ভাউচার আইডি', 'সদস্য আইডি', 'সদস্যের নাম', 'টার্গেট টাকা', 'আদায়কৃত টাকা', 'কালেকশন ম্যান', 'সময়'];
    const rows = collections.map(c => [
      `"${c.date}"`,
      `"${c.id}"`,
      `"${c.memberId}"`,
      `"${c.memberNameBn}"`,
      c.targetAmount,
      c.collectedAmount,
      `"${c.collectorName}"`,
      `"${c.timestamp}"`
    ]);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SBBS_Collections_${selectedYear}_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // 3. Restore from Backup file (Safe offline restore on any phone/PC)
  const restoreBackupFromFile = (jsonContent: string): { success: boolean; message: string } => {
    if (isViewingArchive) {
      return { success: false, message: 'ব্যাকআপ রিস্টোর করতে আগে চলমান বছরে ফিরে যান।' };
    }
    try {
      const data = JSON.parse(jsonContent);
      if (!data || !Array.isArray(data.members)) {
        return { success: false, message: 'অবৈধ ব্যাকআপ ফাইল। ফাইলে সদস্যদের তথ্য পাওয়া যায়নি।' };
      }

      setLiveMembers(data.members);
      safeLocalStorageSetItem(STORAGE_KEYS.MEMBERS, JSON.stringify(data.members));

      if (Array.isArray(data.collections)) {
        setLiveCollections(data.collections);
        safeLocalStorageSetItem(STORAGE_KEYS.COLLECTIONS, JSON.stringify(data.collections));
        saveBatchCollectionToCloud(data.collections).catch(console.error);
      }

      if (Array.isArray(data.loans)) {
        setLiveLoans(data.loans);
        safeLocalStorageSetItem(STORAGE_KEYS.LOANS, JSON.stringify(data.loans));
        data.loans.forEach((l: LoanRecord) => saveLoanToCloud(l).catch(console.error));
      }

      if (data.notices) {
        setNotices(data.notices);
        safeLocalStorageSetItem(STORAGE_KEYS.NOTICES, JSON.stringify(data.notices));
        saveNoticesToCloud(data.notices).catch(console.error);
      }

      // Sync members to cloud
      data.members.forEach((m: Member) => saveMemberToCloud(m).catch(console.error));

      safeLocalStorageSetItem(INIT_FLAG_KEY, 'true');
      return { success: true, message: `সফলভাবে ব্যাকআপ রিস্টোর হয়েছে! মোট ${data.members.length} জন সদস্য ও ${(data.collections || []).length} টি কালেকশন রেকর্ড ক্লাউডে সিঙ্ক করা হয়েছে।` };
    } catch (e: any) {
      return { success: false, message: 'ফাইলটি পড়তে সমস্যা হয়েছে: ' + (e?.message || 'ভুল ফরম্যাট') };
    }
  };

  // Financial calculations for a single member (real collection-driven + offDays-aware)
  const getMemberFinancials = (memberId: string): MemberFinancialSummary | null => {
    const member = members.find(m => m.id === memberId);
    if (!member) return null;

    // Collections for this member
    const memberCols = collections.filter(c => c.memberId === memberId);
    const totalDeposited = memberCols.reduce((sum, c) => sum + c.collectedAmount, 0);

    // Loans for this member
    const memberLoans = loans.filter(l => l.memberId === memberId);
    const totalLoanTaken = memberLoans.reduce((sum, l) => sum + l.loanAmount, 0);
    const totalLoanRepaid = memberLoans.reduce((sum, l) => sum + l.repaidAmount, 0);
    const activeLoanBalance = Math.max(0, totalLoanTaken - totalLoanRepaid);
    const netSavingsBalance = Math.max(0, totalDeposited - activeLoanBalance);

    // 365 days yearly target
    const yearlyTarget = member.dailyTarget * 365;

    // Paid amount map by date for this member
    const paidByDate = new Map<string, number>();
    memberCols.forEach(c => {
      paidByDate.set(c.date, (paidByDate.get(c.date) || 0) + c.collectedAmount);
    });

    // Determine tracking cycle start date based on actual Somiti collection dates <= selectedDate
    const validGlobalDates = collections
      .map(c => c.date)
      .filter(d => d && d <= selectedDate)
      .sort();

    let cycleStartDate = selectedDate;
    let hasActiveCycle = false;

    if (validGlobalDates.length > 0) {
      hasActiveCycle = true;
      const earliestGlobal = validGlobalDates[0];
      if (member.joinedDate && member.joinedDate <= selectedDate && member.joinedDate > earliestGlobal) {
        cycleStartDate = member.joinedDate;
      } else {
        cycleStartDate = earliestGlobal;
      }
    } else if (memberCols.length > 0) {
      hasActiveCycle = true;
      cycleStartDate = memberCols.map(c => c.date).sort()[0];
    }

    // Cap cycle walk to max 366 days ending at selectedDate
    const minAllowedStart = addDaysISO(selectedDate, -365);
    if (cycleStartDate < minAllowedStart) {
      cycleStartDate = minAllowedStart;
    }

    const monthBuckets = new Map<string, MonthlySummary>();
    const currentMonthKey = selectedDate.slice(0, 7);

    const ensureMonthBucket = (mKey: string): MonthlySummary => {
      let existing = monthBuckets.get(mKey);
      if (!existing) {
        const [yStr, mStr] = mKey.split('-');
        const totalCalendarDays = getDaysInMonth(parseInt(yStr, 10) || 2026, (parseInt(mStr, 10) || 1) - 1);
        existing = {
          monthKey: mKey,
          nameBn: formatBanglaMonthYear(mKey),
          isCurrent: mKey === currentMonthKey,
          totalCalendarDays,
          activeDaysCount: 0,
          offDaysCount: 0,
          offDates: [],
          paidDaysCount: 0,
          targetAmount: 0,
          depositedAmount: 0,
          dueAmount: 0,
          surplusAmount: 0,
          dueDates: [],
          extraDepositDates: [],
          adjustedDueDates: []
        };
        monthBuckets.set(mKey, existing);
      }
      return existing;
    };

    const rawShortfallDays: Array<MonthlyDueDateItem & { monthKey: string }> = [];
    const allExtraDepositDates: MonthlyExtraDateItem[] = [];
    const creditEntries: Array<{ date: string; remaining: number }> = [];
    let daysElapsed = 0;
    let excessCreditPool = 0;

    if (hasActiveCycle && cycleStartDate <= selectedDate) {
      let cursor = cycleStartDate;
      let guard = 0;
      while (cursor <= selectedDate && guard < 370) {
        guard++;
        const mKey = cursor.slice(0, 7);
        const bucket = ensureMonthBucket(mKey);
        const offRecord = offDays[cursor];
        const paidOnDay = paidByDate.get(cursor) || 0;

        if (offRecord) {
          bucket.offDaysCount += 1;
          bucket.offDates.push(offRecord);
          if (paidOnDay > 0) {
            excessCreditPool += paidOnDay;
            creditEntries.push({ date: cursor, remaining: paidOnDay });
          }
        } else {
          bucket.activeDaysCount += 1;
          daysElapsed += 1;

          if (paidOnDay > 0) {
            bucket.paidDaysCount += 1;
          }
          if (paidOnDay < member.dailyTarget) {
            const dueAmt = member.dailyTarget - paidOnDay;
            rawShortfallDays.push({
              monthKey: mKey,
              date: cursor,
              target: member.dailyTarget,
              paid: paidOnDay,
              due: dueAmt
            });
          } else if (paidOnDay > member.dailyTarget) {
            const extraAmt = paidOnDay - member.dailyTarget;
            excessCreditPool += extraAmt;
            creditEntries.push({ date: cursor, remaining: extraAmt });
          }
        }

        if (paidOnDay > member.dailyTarget) {
          const extraItem: MonthlyExtraDateItem = {
            date: cursor,
            target: member.dailyTarget,
            paid: paidOnDay,
            extra: paidOnDay - member.dailyTarget
          };
          allExtraDepositDates.push(extraItem);
          bucket.extraDepositDates.push(extraItem);
        }

        cursor = addDaysISO(cursor, 1);
      }
    }

    // Add deposited amounts by month & include any deposits outside cycle window in FIFO credit pool
    paidByDate.forEach((amount, dateStr) => {
      const mKey = dateStr.slice(0, 7);
      const bucket = ensureMonthBucket(mKey);
      bucket.depositedAmount += amount;
      const isOutsideWindow = !hasActiveCycle || dateStr < cycleStartDate || dateStr > selectedDate;
      if (isOutsideWindow) {
        excessCreditPool += amount;
        creditEntries.push({ date: dateStr, remaining: amount });
        if (amount > member.dailyTarget) {
          const extraItem: MonthlyExtraDateItem = {
            date: dateStr,
            target: member.dailyTarget,
            paid: amount,
            extra: amount - member.dailyTarget
          };
          allExtraDepositDates.push(extraItem);
          bucket.extraDepositDates.push(extraItem);
        }
      }
    });

    // FIFO settlement: extra/lumpsum deposits automatically clear oldest missed dates first!
    creditEntries.sort((a, b) => a.date.localeCompare(b.date));
    let creditIdx = 0;
    let remainingPool = excessCreditPool;
    const allUnpaidDates: string[] = [];
    const allAdjustedDueDates: DueAdjustmentItem[] = [];

    rawShortfallDays.forEach((item) => {
      let needed = item.due;
      const sourceExtraDates: Array<{ date: string; amount: number }> = [];

      while (needed > 0 && creditIdx < creditEntries.length) {
        const src = creditEntries[creditIdx];
        if (src.remaining <= 0) {
          creditIdx++;
          continue;
        }
        const take = Math.min(needed, src.remaining);
        const existingSrc = sourceExtraDates.find((s) => s.date === src.date);
        if (existingSrc) {
          existingSrc.amount += take;
        } else {
          sourceExtraDates.push({ date: src.date, amount: take });
        }
        src.remaining -= take;
        needed -= take;
        if (src.remaining <= 0) {
          creditIdx++;
        }
      }

      const adjustedAmt = item.due - needed;
      if (adjustedAmt > 0) {
        const adjItem: DueAdjustmentItem = {
          dueDate: item.date,
          adjustedAmount: adjustedAmt,
          originalDue: item.due,
          isPartial: needed > 0,
          sourceExtraDates
        };
        allAdjustedDueDates.push(adjItem);

        // Attach adjustment record to both the month of the missed dueDate AND months where the extra deposit was paid
        const involvedMonthKeys = new Set<string>([
          item.monthKey,
          ...sourceExtraDates.map((s) => s.date.slice(0, 7))
        ]);
        involvedMonthKeys.forEach((mKey) => {
          ensureMonthBucket(mKey).adjustedDueDates.push(adjItem);
        });
      }

      if (remainingPool >= item.due) {
        remainingPool -= item.due;
        // Completely settled via advance / lumpsum deposit
      } else {
        const netDue = item.due - remainingPool;
        const settledPaid = item.target - netDue;
        remainingPool = 0;
        allUnpaidDates.push(item.date);
        const bucket = ensureMonthBucket(item.monthKey);
        bucket.dueDates.push({
          date: item.date,
          target: item.target,
          paid: settledPaid,
          due: netDue
        });
      }
    });

    // Finalize monthly targets, dues, surplus & sort lists newest-first
    const monthlySummaries = Array.from(monthBuckets.values())
      .map(b => {
        const targetAmount = b.activeDaysCount * member.dailyTarget;
        const settledDueAmount = b.dueDates.reduce((s, d) => s + d.due, 0);
        const dueAmount = b.activeDaysCount > 0 ? settledDueAmount : 0;
        const surplusAmount = Math.max(0, b.depositedAmount - targetAmount);
        return {
          ...b,
          targetAmount,
          dueAmount,
          surplusAmount,
          dueDates: [...b.dueDates].sort((a, z) => z.date.localeCompare(a.date)),
          extraDepositDates: [...b.extraDepositDates].sort((a, z) => z.date.localeCompare(a.date)),
          offDates: [...b.offDates].sort((a, z) => z.date.localeCompare(a.date)),
          adjustedDueDates: [...b.adjustedDueDates].sort((a, z) => a.dueDate.localeCompare(z.dueDate))
        };
      })
      .sort((a, b) => b.monthKey.localeCompare(a.monthKey));

    const expectedDepositTillDate = member.dailyTarget * daysElapsed;
    const currentDues = Math.max(0, expectedDepositTillDate - totalDeposited);
    const surplusAmount = Math.max(0, totalDeposited - expectedDepositTillDate);
    const remainingYearlyTarget = Math.max(0, yearlyTarget - totalDeposited);

    return {
      member,
      totalDeposited,
      totalLoanTaken,
      totalLoanRepaid,
      activeLoanBalance,
      netSavingsBalance,
      yearlyTarget,
      daysElapsed,
      expectedDepositTillDate,
      currentDues,
      surplusAmount,
      remainingYearlyTarget,
      unpaidDaysCount: allUnpaidDates.length,
      unpaidDates: [...allUnpaidDates].sort((a, b) => b.localeCompare(a)),
      extraDepositDates: [...allExtraDepositDates].sort((a, b) => b.date.localeCompare(a.date)),
      adjustedDueDates: [...allAdjustedDueDates].sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
      monthlySummaries,
      history: [...memberCols].sort((a, b) => b.date.localeCompare(a.date)),
      activeLoans: memberLoans.filter(l => l.status === 'active')
    };
  };

  // Today's unpaid dues members list (returns empty if date is marked Off-Day)
  const getTodayUnpaidMembers = (targetDate?: string) => {
    const dStr = targetDate || selectedDate;
    if (offDays[dStr]) {
      return [];
    }

    const collectedOnDayMap = new Map<string, number>();

    collections.forEach(c => {
      if (c.date === dStr) {
        collectedOnDayMap.set(c.memberId, (collectedOnDayMap.get(c.memberId) || 0) + c.collectedAmount);
      }
    });

    const unpaid: Array<{ member: Member; expected: number; paid: number; due: number }> = [];

    members.forEach(m => {
      if (m.status !== 'active') return;
      const paid = collectedOnDayMap.get(m.id) || 0;
      if (paid < m.dailyTarget) {
        unpaid.push({
          member: m,
          expected: m.dailyTarget,
          paid,
          due: m.dailyTarget - paid
        });
      }
    });

    return unpaid;
  };

  // Global aggregate metrics
  const totalMembersCount = members.length;
  const totalSavingsInSomiti = useMemo(() => {
    return collections.reduce((sum, c) => sum + c.collectedAmount, 0);
  }, [collections]);

  const totalActiveLoansInSomiti = useMemo(() => {
    return loans.reduce((sum, l) => sum + (l.loanAmount - l.repaidAmount), 0);
  }, [loans]);

  const netLiquidCashInHand = Math.max(0, totalSavingsInSomiti - totalActiveLoansInSomiti);

  const todayTotalCollection = useMemo(() => {
    return collections
      .filter(c => c.date === selectedDate)
      .reduce((sum, c) => sum + c.collectedAmount, 0);
  }, [collections, selectedDate]);

  return (
    <SomitiContext.Provider
      value={{
        members,
        collections,
        loans,
        notices,
        userSession,
        selectedDate,
        setSelectedDate,
        login,
        logout,
        setUserSession,
        addMember,
        updateMember,
        deleteMember,
        clearAllDemoMembers,
        updateMemberDailyTarget,
        translateMemberNamesWithAI,
        recordSingleCollection,
        recordBatchCollection,
        editCollectionRecord,
        deleteCollectionRecord,
        addOrEditCollectionByAdmin,
        saveMonthlyMatrixData,
        mergeMultipleDuplicatePairs,
        clearAllCollectionsOnly,
        offDays,
        finalSubmission,
        toggleOffDay,
        markFinalSubmission,
        runningYear,
        selectedYear,
        availableYears,
        archivedYears,
        isViewingArchive,
        isLoadingArchive,
        activeArchiveInfo,
        archiveMap,
        ensureYearArchiveLoaded,
        switchYear,
        resetFinancialDataForNewYear,
        approveLoan,
        repayLoan,
        updateNotices,
        getMemberFinancials,
        getTodayUnpaidMembers,
        resetToDefaultData,
        exportBackupFile,
        exportCollectionsCsv,
        restoreBackupFromFile,
        // Google Apps Script Web App Integration
        googleScriptUrl,
        setGoogleScriptUrl,
        isAutoSyncEnabled,
        setIsAutoSyncEnabled,
        isSyncing,
        lastSyncTime,
        syncStatus,
        syncToGoogleSheet,
        syncDailySheetToGoogleSheet,
        syncMonthlyMatricesToGoogleSheet,
        fetchFromGoogleSheet,
        totalMembersCount,
        totalSavingsInSomiti,
        totalActiveLoansInSomiti,
        netLiquidCashInHand,
        todayTotalCollection,
        isCloudLive,
        lastCollectionSubmitTime,
        isOnline,
        pendingOfflineCount,
        isSyncingOffline,
        offlineSyncNotice,
        clearOfflineSyncNotice,
        syncOfflineQueueNow: flushOfflineQueue,
      }}
    >
      {children}
    </SomitiContext.Provider>
  );
};

export const useSomiti = () => {
  const context = useContext(SomitiContext);
  if (!context) {
    throw new Error('useSomiti must be used within a SomitiProvider');
  }
  return context;
};
