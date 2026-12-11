import { clampFontSize, clampWpm } from './rsvp';
import { createEmptyStatsStore } from './stats';
import {
  DEFAULT_READER_SETTINGS,
  type BookReadingStats,
  type BookRecord,
  type PageIndexInfo,
  type ReaderSettings,
  type ReadingStatsStore,
  type SavedWord,
} from './types';

export const BACKUP_SCHEMA_VERSION = 1 as const;
export const BACKUP_FILENAME = 'wordpulse-backup.json';

export interface WordPulseBackupV1 {
  schemaVersion: typeof BACKUP_SCHEMA_VERSION;
  exportedAt: number;
  settingsUpdatedAt: number;
  books: BookRecord[];
  settings: ReaderSettings;
  stats: ReadingStatsStore;
  savedWords: SavedWord[];
}

export interface LocalAppState {
  books: BookRecord[];
  settings: ReaderSettings;
  settingsUpdatedAt: number;
  stats: ReadingStatsStore;
  savedWords: SavedWord[];
}

export interface MergeSummary {
  booksAdded: number;
  booksUpdated: number;
  wordsAdded: number;
  wordsUpdated: number;
  settingsRestored: boolean;
}

export interface MergedAppState extends LocalAppState {
  summary: MergeSummary;
}

export function createBackupPayload(
  state: LocalAppState,
  exportedAt: number = Date.now(),
): WordPulseBackupV1 {
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt,
    settingsUpdatedAt: state.settingsUpdatedAt,
    books: state.books,
    settings: state.settings,
    stats: state.stats,
    savedWords: state.savedWords,
  };
}

export function serializeBackup(payload: WordPulseBackupV1): string {
  return JSON.stringify(payload);
}

function sanitizeSettings(raw: unknown): ReaderSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_READER_SETTINGS };
  }
  const obj = raw as Partial<ReaderSettings>;
  const wpm = clampWpm(typeof obj.wpm === 'number' ? obj.wpm : DEFAULT_READER_SETTINGS.wpm);
  const theme =
    obj.theme === 'dark' || obj.theme === 'sepia' || obj.theme === 'light'
      ? obj.theme
      : DEFAULT_READER_SETTINGS.theme;
  const speedRampStartWpm = Math.min(
    wpm,
    clampWpm(
      typeof obj.speedRampStartWpm === 'number'
        ? obj.speedRampStartWpm
        : DEFAULT_READER_SETTINGS.speedRampStartWpm,
    ),
  );
  return {
    wpm,
    theme,
    fontSize: clampFontSize(
      typeof obj.fontSize === 'number' ? obj.fontSize : DEFAULT_READER_SETTINGS.fontSize,
    ),
    smartPauses:
      typeof obj.smartPauses === 'boolean'
        ? obj.smartPauses
        : DEFAULT_READER_SETTINGS.smartPauses,
    speedRampEnabled:
      typeof obj.speedRampEnabled === 'boolean'
        ? obj.speedRampEnabled
        : DEFAULT_READER_SETTINGS.speedRampEnabled,
    speedRampStartWpm,
    speedRampWords:
      typeof obj.speedRampWords === 'number' && obj.speedRampWords >= 30
        ? Math.min(600, Math.round(obj.speedRampWords))
        : DEFAULT_READER_SETTINGS.speedRampWords,
    showProgressBar:
      typeof obj.showProgressBar === 'boolean'
        ? obj.showProgressBar
        : DEFAULT_READER_SETTINGS.showProgressBar,
  };
}

function sanitizeBook(raw: unknown): BookRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<BookRecord>;
  if (
    typeof obj.id !== 'string' ||
    !obj.id.trim() ||
    typeof obj.title !== 'string' ||
    !Array.isArray(obj.words) ||
    !Array.isArray(obj.pageInfos)
  ) {
    return null;
  }

  const words = obj.words.filter((w): w is string => typeof w === 'string');
  if (words.length === 0) return null;

  const pageInfos: PageIndexInfo[] = obj.pageInfos
    .filter(
      (p): p is PageIndexInfo =>
        Boolean(p) &&
        typeof p === 'object' &&
        typeof p.pageNumber === 'number' &&
        typeof p.startWordIndex === 'number' &&
        typeof p.wordCount === 'number',
    )
    .map((p) => ({
      pageNumber: Math.max(1, Math.floor(p.pageNumber)),
      startWordIndex: Math.max(0, Math.floor(p.startWordIndex)),
      wordCount: Math.max(0, Math.floor(p.wordCount)),
      preview: typeof p.preview === 'string' ? p.preview : '',
    }));

  if (pageInfos.length === 0) return null;

  const totalWords = words.length;
  const totalPages = Math.max(pageInfos.length, Math.floor(obj.totalPages ?? pageInfos.length));
  const currentWordIndex = Math.max(
    0,
    Math.min(totalWords - 1, Math.floor(obj.currentWordIndex ?? 0)),
  );
  const currentPage = Math.max(1, Math.min(totalPages, Math.floor(obj.currentPage ?? 1)));

  return {
    id: obj.id,
    title: obj.title.trim() || 'Untitled PDF',
    fileName: typeof obj.fileName === 'string' ? obj.fileName : `${obj.title}.pdf`,
    fileSize: typeof obj.fileSize === 'number' && obj.fileSize >= 0 ? obj.fileSize : 0,
    totalPages,
    totalWords,
    words,
    pageInfos,
    currentWordIndex,
    currentPage,
    lastReadAt: typeof obj.lastReadAt === 'number' ? obj.lastReadAt : null,
    addedAt: typeof obj.addedAt === 'number' ? obj.addedAt : Date.now(),
    isSample: Boolean(obj.isSample),
  };
}

function sanitizeStats(raw: unknown): ReadingStatsStore {
  if (!raw || typeof raw !== 'object') {
    return createEmptyStatsStore();
  }
  const obj = raw as Partial<ReadingStatsStore>;
  const perBook: Record<string, BookReadingStats> = {};
  if (obj.perBook && typeof obj.perBook === 'object') {
    for (const [key, val] of Object.entries(obj.perBook)) {
      if (!val || typeof val !== 'object') continue;
      const b = val as Partial<BookReadingStats>;
      if (typeof b.bookId !== 'string') continue;
      perBook[key] = {
        bookId: b.bookId,
        bookTitle: typeof b.bookTitle === 'string' ? b.bookTitle : 'Untitled PDF',
        wordsRead:
          typeof b.wordsRead === 'number' && Number.isFinite(b.wordsRead)
            ? Math.max(0, Math.round(b.wordsRead))
            : 0,
        activeSeconds:
          typeof b.activeSeconds === 'number' && Number.isFinite(b.activeSeconds)
            ? Math.max(0, b.activeSeconds)
            : 0,
        weightedWpmSum:
          typeof b.weightedWpmSum === 'number' && Number.isFinite(b.weightedWpmSum)
            ? Math.max(0, b.weightedWpmSum)
            : 0,
        lastReadDate: typeof b.lastReadDate === 'string' ? b.lastReadDate : null,
      };
    }
  }

  return {
    totalWordsRead:
      typeof obj.totalWordsRead === 'number' && Number.isFinite(obj.totalWordsRead)
        ? Math.max(0, Math.round(obj.totalWordsRead))
        : 0,
    totalActiveSeconds:
      typeof obj.totalActiveSeconds === 'number' && Number.isFinite(obj.totalActiveSeconds)
        ? Math.max(0, obj.totalActiveSeconds)
        : 0,
    weightedWpmSum:
      typeof obj.weightedWpmSum === 'number' && Number.isFinite(obj.weightedWpmSum)
        ? Math.max(0, obj.weightedWpmSum)
        : 0,
    activeDates: Array.isArray(obj.activeDates)
      ? Array.from(
          new Set(obj.activeDates.filter((d): d is string => typeof d === 'string')),
        ).sort()
      : [],
    completedBookIds: Array.isArray(obj.completedBookIds)
      ? Array.from(
          new Set(obj.completedBookIds.filter((id): id is string => typeof id === 'string')),
        )
      : [],
    perBook,
  };
}

function sanitizeSavedWord(raw: unknown): SavedWord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<SavedWord>;
  if (
    typeof obj.id !== 'string' ||
    typeof obj.word !== 'string' ||
    !obj.word.trim() ||
    typeof obj.definition !== 'string' ||
    !obj.definition.trim()
  ) {
    return null;
  }
  const savedAt = typeof obj.savedAt === 'number' ? obj.savedAt : Date.now();
  return {
    id: obj.id,
    word: obj.word.trim(),
    phonetic: typeof obj.phonetic === 'string' ? obj.phonetic : undefined,
    partOfSpeech: typeof obj.partOfSpeech === 'string' ? obj.partOfSpeech : undefined,
    definition: obj.definition.trim(),
    bookId: typeof obj.bookId === 'string' ? obj.bookId : '',
    bookTitle: typeof obj.bookTitle === 'string' ? obj.bookTitle : 'Unknown Book',
    pageNumber: typeof obj.pageNumber === 'number' && obj.pageNumber >= 1 ? Math.floor(obj.pageNumber) : 1,
    savedAt,
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : savedAt,
  };
}

/**
 * Parses and strictly validates a downloaded Google Drive backup JSON payload.
 */
export function parseBackupJson(rawJson: string): WordPulseBackupV1 {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('The backup file in Google Drive is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('The backup file format is invalid.');
  }

  const obj = parsed as Partial<WordPulseBackupV1>;
  if (obj.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported backup version (${String(obj.schemaVersion ?? 'unknown')}). Please update WordPulse Reader.`,
    );
  }

  const books = Array.isArray(obj.books)
    ? obj.books.map(sanitizeBook).filter((b): b is BookRecord => b !== null)
    : [];

  const savedWords = Array.isArray(obj.savedWords)
    ? obj.savedWords.map(sanitizeSavedWord).filter((w): w is SavedWord => w !== null)
    : [];

  const exportedAt = typeof obj.exportedAt === 'number' ? obj.exportedAt : Date.now();
  const settingsUpdatedAt =
    typeof obj.settingsUpdatedAt === 'number' ? obj.settingsUpdatedAt : exportedAt;

  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt,
    settingsUpdatedAt,
    books,
    settings: sanitizeSettings(obj.settings),
    stats: sanitizeStats(obj.stats),
    savedWords,
  };
}

function getBookFingerprint(book: BookRecord): string {
  return `${book.title.trim().toLowerCase()}|${book.totalPages}|${book.totalWords}`;
}

function chooseNewerBook(local: BookRecord, remote: BookRecord): { merged: BookRecord; updated: boolean } {
  const localRead = local.lastReadAt ?? 0;
  const remoteRead = remote.lastReadAt ?? 0;

  let preferRemote = false;
  if (remoteRead !== localRead) {
    preferRemote = remoteRead > localRead;
  } else if (remote.currentWordIndex !== local.currentWordIndex) {
    preferRemote = remote.currentWordIndex > local.currentWordIndex;
  } else {
    preferRemote = remote.addedAt > local.addedAt;
  }

  if (!preferRemote) {
    return { merged: local, updated: false };
  }

  return {
    merged: {
      ...local,
      currentWordIndex: Math.min(local.totalWords - 1, Math.max(0, remote.currentWordIndex)),
      currentPage: Math.min(local.totalPages, Math.max(1, remote.currentPage)),
      lastReadAt: remote.lastReadAt,
      addedAt: Math.min(local.addedAt, remote.addedAt),
    },
    updated: true,
  };
}

/**
 * Merges local and remote book libraries without creating duplicates.
 * Matches by exact ID first, then by (title + totalPages + totalWords) fingerprint.
 */
export function mergeBooks(
  localBooks: BookRecord[],
  remoteBooks: BookRecord[],
): { books: BookRecord[]; booksAdded: number; booksUpdated: number } {
  const mergedList = [...localBooks];
  const byId = new Map<string, number>();
  const byFingerprint = new Map<string, number>();

  mergedList.forEach((book, idx) => {
    byId.set(book.id, idx);
    byFingerprint.set(getBookFingerprint(book), idx);
  });

  let booksAdded = 0;
  let booksUpdated = 0;

  for (const remote of remoteBooks) {
    const existingIdx = byId.get(remote.id) ?? byFingerprint.get(getBookFingerprint(remote));
    if (existingIdx === undefined) {
      const nextIdx = mergedList.length;
      mergedList.push(remote);
      byId.set(remote.id, nextIdx);
      byFingerprint.set(getBookFingerprint(remote), nextIdx);
      booksAdded++;
    } else {
      const { merged, updated } = chooseNewerBook(mergedList[existingIdx], remote);
      mergedList[existingIdx] = merged;
      if (updated) booksUpdated++;
    }
  }

  mergedList.sort((a, b) => (b.lastReadAt ?? b.addedAt) - (a.lastReadAt ?? a.addedAt));

  return { books: mergedList, booksAdded, booksUpdated };
}

/**
 * Merges local and remote reading stats without double-counting sessions.
 */
export function mergeReadingStats(
  local: ReadingStatsStore,
  remote: ReadingStatsStore,
): ReadingStatsStore {
  const activeDates = Array.from(new Set([...local.activeDates, ...remote.activeDates])).sort();
  const completedBookIds = Array.from(
    new Set([...local.completedBookIds, ...remote.completedBookIds]),
  );

  const perBook: Record<string, BookReadingStats> = { ...local.perBook };
  for (const [bookId, remoteBook] of Object.entries(remote.perBook)) {
    const localBook = perBook[bookId];
    if (!localBook) {
      perBook[bookId] = { ...remoteBook };
      continue;
    }

    const useRemoteProgress = remoteBook.wordsRead > localBook.wordsRead;
    const latestDate =
      (remoteBook.lastReadDate ?? '') > (localBook.lastReadDate ?? '')
        ? remoteBook.lastReadDate
        : localBook.lastReadDate;

    perBook[bookId] = {
      bookId,
      bookTitle: remoteBook.bookTitle || localBook.bookTitle,
      wordsRead: Math.max(localBook.wordsRead, remoteBook.wordsRead),
      activeSeconds: Math.max(localBook.activeSeconds, remoteBook.activeSeconds),
      weightedWpmSum: useRemoteProgress
        ? remoteBook.weightedWpmSum
        : localBook.weightedWpmSum,
      lastReadDate: latestDate,
    };
  }

  let summedWords = 0;
  let summedSeconds = 0;
  let summedWpm = 0;
  for (const entry of Object.values(perBook)) {
    summedWords += entry.wordsRead;
    summedSeconds += entry.activeSeconds;
    summedWpm += entry.weightedWpmSum;
  }

  const maxTopWords = Math.max(local.totalWordsRead, remote.totalWordsRead);
  const totalWordsRead = Math.max(summedWords, maxTopWords);
  const totalActiveSeconds = Math.max(
    summedSeconds,
    local.totalActiveSeconds,
    remote.totalActiveSeconds,
  );

  // Keep weightedWpmSum aligned with whichever source drove totalWordsRead
  let weightedWpmSum = summedWpm;
  if (totalWordsRead > summedWords) {
    weightedWpmSum =
      remote.totalWordsRead > local.totalWordsRead
        ? remote.weightedWpmSum
        : local.weightedWpmSum;
  }

  return {
    totalWordsRead,
    totalActiveSeconds,
    weightedWpmSum,
    activeDates,
    completedBookIds,
    perBook,
  };
}

/**
 * Merges saved vocabulary words case-insensitively by word, keeping the newest updatedAt.
 */
export function mergeSavedWords(
  localWords: SavedWord[],
  remoteWords: SavedWord[],
): { savedWords: SavedWord[]; wordsAdded: number; wordsUpdated: number } {
  const byKey = new Map<string, SavedWord>();
  for (const w of localWords) {
    byKey.set(w.word.trim().toLowerCase(), w);
  }

  let wordsAdded = 0;
  let wordsUpdated = 0;

  for (const remote of remoteWords) {
    const key = remote.word.trim().toLowerCase();
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, remote);
      wordsAdded++;
    } else if (remote.updatedAt > existing.updatedAt) {
      byKey.set(key, {
        ...remote,
        phonetic: remote.phonetic ?? existing.phonetic,
        partOfSpeech: remote.partOfSpeech ?? existing.partOfSpeech,
        savedAt: Math.min(existing.savedAt, remote.savedAt),
      });
      wordsUpdated++;
    }
  }

  const savedWords = Array.from(byKey.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  return { savedWords, wordsAdded, wordsUpdated };
}

/**
 * Performs a full timestamp-aware safe merge of a remote cloud backup into local state.
 */
export function mergeBackupWithLocal(
  local: LocalAppState,
  remote: WordPulseBackupV1,
): MergedAppState {
  const { books, booksAdded, booksUpdated } = mergeBooks(local.books, remote.books);
  const { savedWords, wordsAdded, wordsUpdated } = mergeSavedWords(
    local.savedWords,
    remote.savedWords,
  );
  const stats = mergeReadingStats(local.stats, remote.stats);

  const settingsRestored = remote.settingsUpdatedAt > local.settingsUpdatedAt;
  const settings = settingsRestored ? remote.settings : local.settings;
  const settingsUpdatedAt = settingsRestored
    ? remote.settingsUpdatedAt
    : local.settingsUpdatedAt;

  return {
    books,
    settings,
    settingsUpdatedAt,
    stats,
    savedWords,
    summary: {
      booksAdded,
      booksUpdated,
      wordsAdded,
      wordsUpdated,
      settingsRestored,
    },
  };
}
