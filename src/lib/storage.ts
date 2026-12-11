import { DEFAULT_READER_SETTINGS, type BookRecord, type ReaderSettings } from './types';
import { clampFontSize, clampWpm } from './rsvp';

const DB_NAME = 'wordpulse-reader-db';
const DB_VERSION = 1;
const BOOKS_STORE = 'books';
const SETTINGS_KEY = 'wordpulse_reader_settings_v1';
const SETTINGS_UPDATED_AT_KEY = 'wordpulse_reader_settings_updated_at_v1';
const SEEDED_KEY = 'wordpulse_reader_seeded_v1';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(BOOKS_STORE)) {
        db.createObjectStore(BOOKS_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open local library'));
  });
}

export async function loadAllBooks(): Promise<BookRecord[]> {
  try {
    const db = await openDatabase();
    return await new Promise<BookRecord[]>((resolve, reject) => {
      const tx = db.transaction(BOOKS_STORE, 'readonly');
      const store = tx.objectStore(BOOKS_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const books = (req.result as BookRecord[]) ?? [];
        books.sort((a, b) => {
          const timeA = a.lastReadAt ?? a.addedAt;
          const timeB = b.lastReadAt ?? b.addedAt;
          return timeB - timeA;
        });
        resolve(books);
      };
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    return [];
  }
}

export async function saveBookRecord(book: BookRecord): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(BOOKS_STORE, 'readwrite');
      const store = tx.objectStore(BOOKS_STORE);
      store.put(book);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // Gracefully degrade if storage quota is exceeded or blocked
  }
}

export async function replaceAllBooks(books: BookRecord[]): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(BOOKS_STORE, 'readwrite');
    const store = tx.objectStore(BOOKS_STORE);
    store.clear();
    for (const book of books) {
      store.put(book);
    }
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to write restored books to local storage'));
    };
  });
}

export async function deleteBookRecord(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(BOOKS_STORE, 'readwrite');
      const store = tx.objectStore(BOOKS_STORE);
      store.delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // Ignore storage errors
  }
}

export function hasSeededLibrary(): boolean {
  try {
    return localStorage.getItem(SEEDED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markLibrarySeeded(): void {
  try {
    localStorage.setItem(SEEDED_KEY, 'true');
  } catch {
    // Ignore storage errors
  }
}

export function loadSettingsUpdatedAt(): number {
  try {
    const raw = localStorage.getItem(SETTINGS_UPDATED_AT_KEY);
    if (!raw) return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function loadReaderSettings(): ReaderSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_READER_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<ReaderSettings>;
    const wpm = clampWpm(parsed.wpm ?? DEFAULT_READER_SETTINGS.wpm);
    const theme =
      parsed.theme === 'dark' || parsed.theme === 'sepia' || parsed.theme === 'light'
        ? parsed.theme
        : DEFAULT_READER_SETTINGS.theme;
    const speedRampStartWpm = Math.min(
      wpm,
      clampWpm(parsed.speedRampStartWpm ?? DEFAULT_READER_SETTINGS.speedRampStartWpm),
    );
    return {
      wpm,
      theme,
      fontSize: clampFontSize(parsed.fontSize ?? DEFAULT_READER_SETTINGS.fontSize),
      smartPauses:
        typeof parsed.smartPauses === 'boolean'
          ? parsed.smartPauses
          : DEFAULT_READER_SETTINGS.smartPauses,
      speedRampEnabled:
        typeof parsed.speedRampEnabled === 'boolean'
          ? parsed.speedRampEnabled
          : DEFAULT_READER_SETTINGS.speedRampEnabled,
      speedRampStartWpm,
      speedRampWords:
        typeof parsed.speedRampWords === 'number' && parsed.speedRampWords >= 30
          ? Math.min(600, Math.round(parsed.speedRampWords))
          : DEFAULT_READER_SETTINGS.speedRampWords,
      showProgressBar:
        typeof parsed.showProgressBar === 'boolean'
          ? parsed.showProgressBar
          : DEFAULT_READER_SETTINGS.showProgressBar,
    };
  } catch {
    return { ...DEFAULT_READER_SETTINGS };
  }
}

export function saveReaderSettings(settings: ReaderSettings, updatedAt: number = Date.now()): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    localStorage.setItem(SETTINGS_UPDATED_AT_KEY, String(updatedAt));
  } catch {
    // Ignore storage errors
  }
}
