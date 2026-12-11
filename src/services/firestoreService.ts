import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  onSnapshot,
  getDocFromServer,
  writeBatch,
  disableNetwork,
  Firestore
} from 'firebase/firestore';
import { app, auth } from './firebaseAuth';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  Member,
  CollectionRecord,
  LoanRecord,
  NoticeConfig,
  OffDayRecord,
  FinalSubmissionState,
  YearArchiveData
} from '../types';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: Array<{
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): void {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL
        })) || []
    },
    operationType,
    path
  };
  console.error('[Firestore Error]', JSON.stringify(errInfo));
}

let cloudQuotaExceeded = false;
const quotaListeners = new Set<(exceeded: boolean) => void>();

export function isFirestoreQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    const text = String(err || '').toLowerCase();
    return text.includes('resource-exhausted') || text.includes('quota exceeded');
  }
  const code = String((err as { code?: string }).code || '').toLowerCase();
  const msg = String((err as { message?: string }).message || '').toLowerCase();
  return code === 'resource-exhausted' || msg.includes('resource-exhausted') || msg.includes('quota exceeded');
}

export function isCloudQuotaExceeded(): boolean {
  return cloudQuotaExceeded;
}

export function onFirestoreQuotaChange(listener: (exceeded: boolean) => void): () => void {
  quotaListeners.add(listener);
  return () => {
    quotaListeners.delete(listener);
  };
}

function markQuotaExceededIfApplicable(err: unknown): boolean {
  if (isFirestoreQuotaError(err)) {
    if (!cloudQuotaExceeded) {
      cloudQuotaExceeded = true;
      quotaListeners.forEach((cb) => cb(true));
      console.warn('[Firestore] Daily free-tier quota exceeded. Switching to local offline cache until midnight Pacific reset.');
    }
    void disableNetwork(db).catch(() => {});
    return true;
  }
  return false;
}

// Connect to specified Cloud Firestore database with IndexedDB offline persistence + forced long-polling
// (avoids 10-second WebChannel streaming hangs behind proxies/iframes)
function createPersistentDb(): Firestore {
  const databaseId =
    firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
      ? firebaseConfig.firestoreDatabaseId
      : undefined;

  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager()
        }),
        experimentalForceLongPolling: true
      },
      databaseId
    );
  } catch (err) {
    // Fallback if Firestore was already initialized (e.g., HMR) or IndexedDB is unavailable
    return databaseId ? getFirestore(app, databaseId) : getFirestore(app);
  }
}

export const db = createPersistentDb();

let connectionProbePromise: Promise<boolean> | null = null;

// Connection test as required by skill guidelines
export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    if (cloudQuotaExceeded) {
      cloudQuotaExceeded = false;
      quotaListeners.forEach((cb) => cb(false));
    }
    console.log('[Firestore] Connected successfully to Cloud Firestore');
    return true;
  } catch (error: any) {
    if (markQuotaExceededIfApplicable(error)) {
      await disableNetwork(db).catch(() => {});
      return false;
    }
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('[Firestore] Client is offline, operating with local cache');
    } else {
      console.log('[Firestore] Connectivity probe completed:', error?.message || error);
    }
    return false;
  }
}

export function waitForConnectionProbe(): Promise<boolean> {
  if (!connectionProbePromise) {
    connectionProbePromise = Promise.race([
      testConnection(),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(!cloudQuotaExceeded), 4000))
    ]);
  }
  return connectionProbePromise;
}

if (typeof window !== 'undefined') {
  void waitForConnectionProbe();
}

const LOCAL_WIPE_SENTINEL_KEY = 'sbbs_wipe_2026_v4_verified';
const LOCAL_INIT_SENTINEL_KEY = 'sbbs_init_2026_v4_verified';

// Initial database setup without demo members or collections
export async function seedInitialDataIfEmpty(
  _initialMembers: Member[],
  _initialCollections: CollectionRecord[],
  _initialLoans: LoanRecord[],
  initialNotices: NoticeConfig
): Promise<boolean> {
  if (cloudQuotaExceeded) return false;
  try {
    if (typeof window !== 'undefined' && window.localStorage.getItem(LOCAL_INIT_SENTINEL_KEY) === 'true') {
      return false;
    }

    const initDocRef = doc(db, 'settings', 'initialization');
    const initSnap = await getDoc(initDocRef);

    if (initSnap.exists()) {
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(LOCAL_INIT_SENTINEL_KEY, 'true');
        } catch {}
      }
      return false;
    }

    const batch = writeBatch(db);
    const noticeRef = doc(db, 'notices', 'current');
    batch.set(noticeRef, initialNotices);

    batch.set(initDocRef, {
      initialized: true,
      cleanStart: true,
      timestamp: new Date().toISOString(),
      memberCount: 0
    });

    const offDaysRef = doc(db, 'settings', 'offDays');
    batch.set(offDaysRef, { days: {} });

    await batch.commit();
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(LOCAL_INIT_SENTINEL_KEY, 'true');
      } catch {}
    }
    return true;
  } catch (err) {
    if (!markQuotaExceededIfApplicable(err)) {
      console.warn('[Firestore] Init notice:', err);
    }
    return false;
  }
}

// One-time clean wipe sentinel to remove all previously seeded demo members, collections, loans, and archives
export async function performOneTimeCleanWipeIfNeeded(): Promise<boolean> {
  if (cloudQuotaExceeded) return false;
  try {
    if (typeof window !== 'undefined' && window.localStorage.getItem(LOCAL_WIPE_SENTINEL_KEY) === 'true') {
      return false;
    }

    const wipeRef = doc(db, 'settings', 'cleanWipe_2026_v4');
    const wipeSnap = await getDoc(wipeRef);
    if (wipeSnap.exists()) {
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(LOCAL_WIPE_SENTINEL_KEY, 'true');
        } catch {}
      }
      return false;
    }

    const [membersSnap, colsSnap, loansSnap, archivesSnap] = await Promise.all([
      getDocs(collection(db, 'members')),
      getDocs(collection(db, 'collections')),
      getDocs(collection(db, 'loans')),
      getDocs(collection(db, 'archives'))
    ]);

    const deleteOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
      ...membersSnap.docs.map((d) => (batch: ReturnType<typeof writeBatch>) => batch.delete(d.ref)),
      ...colsSnap.docs.map((d) => (batch: ReturnType<typeof writeBatch>) => batch.delete(d.ref)),
      ...loansSnap.docs.map((d) => (batch: ReturnType<typeof writeBatch>) => batch.delete(d.ref))
    ];

    for (const archDoc of archivesSnap.docs) {
      const chunksSnap = await getDocs(collection(db, 'archives', archDoc.id, 'chunks'));
      chunksSnap.docs.forEach((cd) => {
        deleteOps.push((batch) => batch.delete(cd.ref));
      });
      deleteOps.push((batch) => batch.delete(archDoc.ref));
    }

    if (deleteOps.length > 0) {
      await commitInChunks(deleteOps);
    }

    const currentYear = String(new Date().getFullYear());
    await Promise.all([
      setDoc(doc(db, 'settings', 'offDays'), { days: {}, updatedAt: new Date().toISOString() }),
      setDoc(doc(db, 'settings', 'finalSubmission'), {
        submittedDate: '',
        submittedAt: '',
        collectorName: '',
        unpaidCount: 0,
        totalCollected: 0
      }),
      setDoc(doc(db, 'settings', 'activeYear'), {
        runningYear: currentYear,
        updatedAt: new Date().toISOString()
      }),
      setDoc(wipeRef, {
        done: true,
        wipedAt: new Date().toISOString(),
        reason: 'clean_start_no_demo_data'
      })
    ]);

    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(LOCAL_WIPE_SENTINEL_KEY, 'true');
      } catch {}
    }

    return true;
  } catch (err) {
    if (!markQuotaExceededIfApplicable(err)) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/cleanWipe_2026_v4');
    }
    return false;
  }
}

// Real-time Subscriptions
export function subscribeToMembers(
  onUpdate: (members: Member[], meta: { fromCache: boolean }) => void
) {
  const colRef = collection(db, 'members');
  return onSnapshot(colRef, (snapshot) => {
    const list: Member[] = [];
    snapshot.forEach((d) => {
      list.push(d.data() as Member);
    });
    // Sort by serial number
    list.sort((a, b) => (a.sl || 0) - (b.sl || 0));
    onUpdate(list, { fromCache: snapshot.metadata.fromCache });
  }, (err) => {
    markQuotaExceededIfApplicable(err);
    console.warn('[Firestore] Members subscription notice:', err.message);
  });
}

export function subscribeToCollections(
  onUpdate: (records: CollectionRecord[], meta: { fromCache: boolean }) => void
) {
  const colRef = collection(db, 'collections');
  return onSnapshot(colRef, (snapshot) => {
    const list: CollectionRecord[] = [];
    snapshot.forEach((d) => {
      list.push(d.data() as CollectionRecord);
    });
    onUpdate(list, { fromCache: snapshot.metadata.fromCache });
  }, (err) => {
    markQuotaExceededIfApplicable(err);
    console.warn('[Firestore] Collections subscription notice:', err.message);
  });
}

export function subscribeToLoans(
  onUpdate: (loans: LoanRecord[], meta: { fromCache: boolean }) => void
) {
  const colRef = collection(db, 'loans');
  return onSnapshot(colRef, (snapshot) => {
    const list: LoanRecord[] = [];
    snapshot.forEach((d) => {
      list.push(d.data() as LoanRecord);
    });
    onUpdate(list, { fromCache: snapshot.metadata.fromCache });
  }, (err) => {
    markQuotaExceededIfApplicable(err);
    console.warn('[Firestore] Loans subscription notice:', err.message);
  });
}

export function subscribeToNotices(onUpdate: (notices: NoticeConfig) => void) {
  const docRef = doc(db, 'notices', 'current');
  return onSnapshot(docRef, (snapshot) => {
    if (snapshot.exists()) {
      onUpdate(snapshot.data() as NoticeConfig);
    }
  }, (err) => {
    markQuotaExceededIfApplicable(err);
    console.warn('[Firestore] Notices subscription notice:', err.message);
  });
}

export function subscribeToOffDays(onUpdate: (days: Record<string, OffDayRecord>) => void) {
  const docRef = doc(db, 'settings', 'offDays');
  return onSnapshot(docRef, (snapshot) => {
    if (snapshot.exists()) {
      const data = snapshot.data();
      onUpdate((data?.days as Record<string, OffDayRecord>) || {});
    }
  }, (err) => {
    markQuotaExceededIfApplicable(err);
    console.warn('[Firestore] OffDays subscription notice:', err.message);
  });
}

export function subscribeToFinalSubmission(onUpdate: (state: FinalSubmissionState | null) => void) {
  const docRef = doc(db, 'settings', 'finalSubmission');
  return onSnapshot(docRef, (snapshot) => {
    if (snapshot.exists()) {
      const data = snapshot.data() as FinalSubmissionState;
      if (data && data.submittedDate) {
        onUpdate(data);
      } else {
        onUpdate(null);
      }
    }
  }, (err) => {
    markQuotaExceededIfApplicable(err);
    console.warn('[Firestore] FinalSubmission subscription notice:', err.message);
  });
}

// Helper for chunked batch commits (Firestore max 500 ops per batch)
async function commitInChunks(operations: Array<(batch: ReturnType<typeof writeBatch>) => void>): Promise<void> {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
    const chunk = operations.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    chunk.forEach(op => op(batch));
    await batch.commit();
  }
}

// Members CRUD
export async function saveMemberToCloud(member: Member): Promise<void> {
  const docRef = doc(db, 'members', member.id);
  await setDoc(docRef, member);
}

export async function saveMembersBatchToCloud(members: Member[]): Promise<void> {
  if (members.length === 0) return;
  try {
    const ops = members.map((m) => (batch: ReturnType<typeof writeBatch>) => {
      const docRef = doc(db, 'members', m.id);
      batch.set(docRef, m);
    });
    await commitInChunks(ops);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'members');
    throw err;
  }
}

export async function deleteMemberFromCloud(memberId: string): Promise<void> {
  const docRef = doc(db, 'members', memberId);
  await deleteDoc(docRef);
}

export async function deleteMembersBatchFromCloud(memberIds: string[]): Promise<void> {
  if (memberIds.length === 0) return;
  try {
    const ops = memberIds.map(
      (id) => (batch: ReturnType<typeof writeBatch>) => {
        const docRef = doc(db, 'members', id);
        batch.delete(docRef);
      }
    );
    await commitInChunks(ops);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'members');
    throw err;
  }
}

export async function clearAllMembersFromCloud(): Promise<void> {
  const snap = await getDocs(collection(db, 'members'));
  if (snap.empty) return;
  const ops = snap.docs.map(d => (batch: ReturnType<typeof writeBatch>) => batch.delete(d.ref));
  await commitInChunks(ops);
}

// Collections CRUD
export async function saveBatchCollectionToCloud(records: CollectionRecord[]): Promise<void> {
  if (records.length === 0) return;
  try {
    const ops = records.map(r => (batch: ReturnType<typeof writeBatch>) => {
      const docRef = doc(db, 'collections', r.id);
      batch.set(docRef, r);
    });
    await commitInChunks(ops);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'collections');
    throw err;
  }
}

export async function updateCollectionRecordInCloud(record: CollectionRecord): Promise<void> {
  try {
    const docRef = doc(db, 'collections', record.id);
    await setDoc(docRef, record, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `collections/${record.id}`);
    throw err;
  }
}

export async function deleteCollectionRecordFromCloud(recordId: string): Promise<void> {
  try {
    const docRef = doc(db, 'collections', recordId);
    await deleteDoc(docRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `collections/${recordId}`);
    throw err;
  }
}

export async function deleteCollectionsBatchFromCloud(recordIds: string[]): Promise<void> {
  if (recordIds.length === 0) return;
  try {
    const ops = recordIds.map(
      (id) => (batch: ReturnType<typeof writeBatch>) => {
        const docRef = doc(db, 'collections', id);
        batch.delete(docRef);
      }
    );
    await commitInChunks(ops);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'collections');
    throw err;
  }
}

export async function clearOnlyCollectionsInCloud(): Promise<void> {
  try {
    const snap = await getDocs(collection(db, 'collections'));
    if (snap.empty) return;
    const ops = snap.docs.map(
      (d) => (batch: ReturnType<typeof writeBatch>) => batch.delete(d.ref)
    );
    await commitInChunks(ops);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'collections');
    throw err;
  }
}

// Loans CRUD
export async function saveLoanToCloud(loan: LoanRecord): Promise<void> {
  const docRef = doc(db, 'loans', loan.id);
  await setDoc(docRef, loan);
}

export async function updateLoanInCloud(loan: LoanRecord): Promise<void> {
  const docRef = doc(db, 'loans', loan.id);
  await setDoc(docRef, loan, { merge: true });
}

export async function updateLoansBatchInCloud(loans: LoanRecord[]): Promise<void> {
  if (loans.length === 0) return;
  try {
    const ops = loans.map((l) => (batch: ReturnType<typeof writeBatch>) => {
      const docRef = doc(db, 'loans', l.id);
      batch.set(docRef, l, { merge: true });
    });
    await commitInChunks(ops);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'loans');
    throw err;
  }
}

// Notices
export async function saveNoticesToCloud(notices: NoticeConfig): Promise<void> {
  const docRef = doc(db, 'notices', 'current');
  await setDoc(docRef, notices);
}

// Off-Days & Final Submission
export async function saveOffDaysToCloud(days: Record<string, OffDayRecord>): Promise<void> {
  const docRef = doc(db, 'settings', 'offDays');
  await setDoc(docRef, { days, updatedAt: new Date().toISOString() });
}

export async function saveFinalSubmissionToCloud(state: FinalSubmissionState | null): Promise<void> {
  const docRef = doc(db, 'settings', 'finalSubmission');
  if (!state) {
    await setDoc(docRef, {
      submittedDate: '',
      submittedAt: '',
      collectorName: '',
      unpaidCount: 0,
      totalCollected: 0
    });
  } else {
    await setDoc(docRef, state);
  }
}

// New Year Reset: Clears all collections, loans, offDays, and finalSubmission while preserving members & notices
export async function clearFinancialDataInCloud(): Promise<void> {
  const [colsSnap, loansSnap] = await Promise.all([
    getDocs(collection(db, 'collections')),
    getDocs(collection(db, 'loans'))
  ]);

  const deleteOps = [
    ...colsSnap.docs.map(d => (batch: ReturnType<typeof writeBatch>) => batch.delete(d.ref)),
    ...loansSnap.docs.map(d => (batch: ReturnType<typeof writeBatch>) => batch.delete(d.ref))
  ];

  if (deleteOps.length > 0) {
    await commitInChunks(deleteOps);
  }

  await Promise.all([
    saveOffDaysToCloud({}),
    saveFinalSubmissionToCloud(null)
  ]);
}

// Active Running Year Sync
export function subscribeToActiveYear(onUpdate: (runningYear: string) => void) {
  const docRef = doc(db, 'settings', 'activeYear');
  return onSnapshot(docRef, (snapshot) => {
    if (snapshot.exists()) {
      const data = snapshot.data();
      if (data?.runningYear) {
        onUpdate(String(data.runningYear));
      }
    }
  }, (err) => {
    if (!markQuotaExceededIfApplicable(err)) {
      handleFirestoreError(err, OperationType.GET, 'settings/activeYear');
    }
  });
}

export async function saveActiveYearToCloud(runningYear: string): Promise<void> {
  try {
    const docRef = doc(db, 'settings', 'activeYear');
    await setDoc(docRef, {
      runningYear,
      updatedAt: new Date().toISOString()
    });
  } catch (err) {
    markQuotaExceededIfApplicable(err);
    handleFirestoreError(err, OperationType.WRITE, 'settings/activeYear');
    throw err;
  }
}

// Linked Google Sheet Web App URL & Auto-Sync Config (shared across Admin & Collection Man devices)
export function subscribeToGoogleSheetConfig(
  onUpdate: (config: { scriptUrl: string; autoSyncEnabled: boolean }) => void
) {
  const docRef = doc(db, 'settings', 'googleSheet');
  return onSnapshot(
    docRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        onUpdate({
          scriptUrl: typeof data?.scriptUrl === 'string' ? data.scriptUrl.trim() : '',
          autoSyncEnabled: typeof data?.autoSyncEnabled === 'boolean' ? data.autoSyncEnabled : true
        });
      }
    },
    (err) => {
      if (!markQuotaExceededIfApplicable(err)) {
        handleFirestoreError(err, OperationType.GET, 'settings/googleSheet');
      }
    }
  );
}

export async function saveGoogleSheetConfigToCloud(
  scriptUrl: string,
  autoSyncEnabled: boolean
): Promise<void> {
  try {
    const docRef = doc(db, 'settings', 'googleSheet');
    await setDoc(docRef, {
      scriptUrl: scriptUrl.trim(),
      autoSyncEnabled,
      updatedAt: new Date().toISOString()
    });
  } catch (err) {
    markQuotaExceededIfApplicable(err);
    handleFirestoreError(err, OperationType.WRITE, 'settings/googleSheet');
    throw err;
  }
}

// Multi-Year Financial Archives (Chunked collections to stay safely under 1MB Firestore document limit)
export function subscribeToArchivedYears(onUpdate: (years: string[]) => void) {
  const colRef = collection(db, 'archives');
  return onSnapshot(colRef, (snapshot) => {
    const years: string[] = [];
    snapshot.forEach((d) => {
      const data = d.data();
      years.push(String(data?.year || d.id));
    });
    years.sort((a, b) => b.localeCompare(a));
    onUpdate(years);
  }, (err) => {
    if (!markQuotaExceededIfApplicable(err)) {
      handleFirestoreError(err, OperationType.LIST, 'archives');
    }
  });
}

export async function saveYearArchiveToCloud(archive: YearArchiveData): Promise<void> {
  const year = String(archive.year);
  const CHUNK_SIZE = 700;
  const totalChunks = Math.ceil(archive.collections.length / CHUNK_SIZE);

  try {
    // 1. Delete any stale chunks first if re-archiving the same year
    const existingChunksSnap = await getDocs(collection(db, 'archives', year, 'chunks'));
    if (!existingChunksSnap.empty) {
      const delOps = existingChunksSnap.docs.map(
        (d) => (batch: ReturnType<typeof writeBatch>) => batch.delete(d.ref)
      );
      await commitInChunks(delOps);
    }

    // 2. Save root archive document (metadata + members + loans + offDays + finalSubmission)
    const rootDocRef = doc(db, 'archives', year);
    await setDoc(rootDocRef, {
      year,
      archivedAt: archive.archivedAt,
      archivedBy: archive.archivedBy,
      membersSnapshot: archive.membersSnapshot,
      loans: archive.loans,
      offDays: archive.offDays,
      finalSubmission: archive.finalSubmission,
      totalDeposited: archive.totalDeposited,
      totalLoans: archive.totalLoans,
      chunkCount: totalChunks
    });

    // 3. Save collections in chunk documents
    if (totalChunks > 0) {
      const chunkOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      for (let i = 0; i < totalChunks; i++) {
        const slice = archive.collections.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
        const chunkRef = doc(db, 'archives', year, 'chunks', `chunk_${String(i).padStart(4, '0')}`);
        chunkOps.push((batch) => {
          batch.set(chunkRef, {
            index: i,
            records: slice
          });
        });
      }
      await commitInChunks(chunkOps);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `archives/${year}`);
    throw err;
  }
}

export async function loadYearArchiveFromCloud(year: string): Promise<YearArchiveData | null> {
  try {
    const rootRef = doc(db, 'archives', year);
    const rootSnap = await getDoc(rootRef);
    if (!rootSnap.exists()) {
      return null;
    }
    const rootData = rootSnap.data();

    const chunksSnap = await getDocs(collection(db, 'archives', year, 'chunks'));
    const sortedChunkDocs = [...chunksSnap.docs].sort((a, b) => a.id.localeCompare(b.id));
    let archivedCollections: CollectionRecord[] = [];
    sortedChunkDocs.forEach((d) => {
      const chunkData = d.data();
      if (Array.isArray(chunkData?.records)) {
        archivedCollections = archivedCollections.concat(chunkData.records as CollectionRecord[]);
      }
    });

    if (archivedCollections.length === 0 && Array.isArray(rootData?.collections)) {
      archivedCollections = rootData.collections as CollectionRecord[];
    }

    return {
      year: String(rootData?.year || year),
      archivedAt: String(rootData?.archivedAt || ''),
      archivedBy: String(rootData?.archivedBy || 'এডমিন'),
      membersSnapshot: Array.isArray(rootData?.membersSnapshot) ? (rootData.membersSnapshot as Member[]) : [],
      collections: archivedCollections,
      loans: Array.isArray(rootData?.loans) ? (rootData.loans as LoanRecord[]) : [],
      offDays: (rootData?.offDays as Record<string, OffDayRecord>) || {},
      finalSubmission: (rootData?.finalSubmission as FinalSubmissionState | null) || null,
      totalDeposited: Number(rootData?.totalDeposited || 0),
      totalLoans: Number(rootData?.totalLoans || 0),
      chunkCount: Number(rootData?.chunkCount || sortedChunkDocs.length)
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `archives/${year}`);
    return null;
  }
}

