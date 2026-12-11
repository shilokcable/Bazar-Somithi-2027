const IDB_DB_NAME = 'sbbs_app_cache_v1';
const IDB_STORE_NAME = 'kv';
const HEAVY_ARCHIVE_PREFIX = 'sbbs_archive_data_2027_';

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbSetJson<T>(key: string, value: T): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      tx.objectStore(IDB_STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function idbGetJson<T>(key: string): Promise<T | null> {
  const db = await openCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const req = tx.objectStore(IDB_STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbRemove(key: string): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      tx.objectStore(IDB_STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function evictHeavyArchiveKeysFromLocalStorage(): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    const archiveKeys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(HEAVY_ARCHIVE_PREFIX)) {
        archiveKeys.push(k);
      }
    }
    archiveKeys.forEach((k) => {
      const raw = localStorage.getItem(k);
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          void idbSetJson(k, parsed);
        } catch {
          // Ignore malformed legacy cache
        }
      }
      localStorage.removeItem(k);
    });
  } catch {
    // Ignore storage iteration issues
  }
}

/**
 * Moves heavy yearly archive blobs out of 5MB localStorage into IndexedDB on startup
 * so small critical keys and collection caches don't hit QuotaExceededError.
 */
export function pruneHeavyArchiveLocalStorageOnBoot(): void {
  evictHeavyArchiveKeysFromLocalStorage();
}

/**
 * Safely writes to localStorage without ever throwing QuotaExceededError.
 * If localStorage is full, evicts heavy archive blobs first, retries, and
 * falls back cleanly to IndexedDB for large datasets.
 */
export function safeLocalStorageSetItem(
  key: string,
  value: string,
  idbFallbackData?: unknown
): boolean {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return false;
  }

  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    // First clear any heavy archive keys left in localStorage and retry
    evictHeavyArchiveKeysFromLocalStorage();
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      // Remove stale copy of this oversized key so critical small keys can still write
      try {
        if (value.length > 250_000) {
          localStorage.removeItem(key);
        }
      } catch {
        // Ignore removal error
      }
      if (idbFallbackData !== undefined) {
        void idbSetJson(key, idbFallbackData);
      } else {
        try {
          void idbSetJson(key, JSON.parse(value));
        } catch {
          void idbSetJson(key, value);
        }
      }
      return false;
    }
  }
}

export function safeLocalStorageRemoveItem(key: string): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}
