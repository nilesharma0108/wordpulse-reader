import type { BookReadingStats, BookRecord, ReadingStatsStore } from './types';

const STATS_STORAGE_KEY = 'wordpulse_reading_stats_v1';

export function createEmptyStatsStore(): ReadingStatsStore {
  return {
    totalWordsRead: 0,
    totalActiveSeconds: 0,
    weightedWpmSum: 0,
    activeDates: [],
    completedBookIds: [],
    perBook: {},
  };
}

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + deltaDays);
  return getLocalDateKey(dt);
}

export interface SessionDelta {
  bookId: string;
  bookTitle: string;
  wordsRead: number;
  activeSeconds: number;
  wpmSumForWords: number; // sum of effectiveWpm across each word read
  dateKey?: string;
  completed?: boolean;
}

/**
 * Records a completed or checkpointed reading session into the stats store.
 * Pure and immutable so it can be cleanly tested and stored.
 */
export function recordReadingSession(
  store: ReadingStatsStore,
  delta: SessionDelta,
): ReadingStatsStore {
  const safeWords = Math.max(0, Math.round(delta.wordsRead));
  const safeSeconds = Math.max(0, delta.activeSeconds);
  const safeWpmSum = Math.max(0, delta.wpmSumForWords);

  if (safeWords === 0 && safeSeconds <= 0 && !delta.completed) {
    return store;
  }

  const dateKey = delta.dateKey ?? getLocalDateKey();

  const existingBook: BookReadingStats = store.perBook[delta.bookId] ?? {
    bookId: delta.bookId,
    bookTitle: delta.bookTitle,
    wordsRead: 0,
    activeSeconds: 0,
    weightedWpmSum: 0,
    lastReadDate: null,
  };

  const updatedBook: BookReadingStats = {
    ...existingBook,
    bookTitle: delta.bookTitle || existingBook.bookTitle,
    wordsRead: existingBook.wordsRead + safeWords,
    activeSeconds: existingBook.activeSeconds + safeSeconds,
    weightedWpmSum: existingBook.weightedWpmSum + safeWpmSum,
    lastReadDate: safeWords > 0 || safeSeconds > 0 ? dateKey : existingBook.lastReadDate,
  };

  const activeDatesSet = new Set(store.activeDates);
  if (safeWords > 0 || safeSeconds >= 1) {
    activeDatesSet.add(dateKey);
  }
  const activeDates = Array.from(activeDatesSet).sort();

  const completedSet = new Set(store.completedBookIds);
  if (delta.completed) {
    completedSet.add(delta.bookId);
  }

  return {
    totalWordsRead: store.totalWordsRead + safeWords,
    totalActiveSeconds: store.totalActiveSeconds + safeSeconds,
    weightedWpmSum: store.weightedWpmSum + safeWpmSum,
    activeDates,
    completedBookIds: Array.from(completedSet),
    perBook: {
      ...store.perBook,
      [delta.bookId]: updatedBook,
    },
  };
}

/**
 * Computes weighted average reading speed (WPM) weighted by words read.
 */
export function calculateWeightedAverageWpm(wordsRead: number, weightedWpmSum: number): number {
  if (!Number.isFinite(wordsRead) || wordsRead <= 0 || !Number.isFinite(weightedWpmSum)) {
    return 0;
  }
  return Math.round(weightedWpmSum / wordsRead);
}

/**
 * Computes current consecutive daily reading streak.
 * Counts consecutive days ending today; if no reading has occurred yet today,
 * preserves the streak ending yesterday so the user can extend it today.
 */
export function calculateDailyStreak(
  activeDates: string[],
  todayKey: string = getLocalDateKey(),
): number {
  if (activeDates.length === 0) return 0;

  const dateSet = new Set(activeDates);
  const yesterdayKey = addDaysToDateKey(todayKey, -1);

  let cursor: string;
  if (dateSet.has(todayKey)) {
    cursor = todayKey;
  } else if (dateSet.has(yesterdayKey)) {
    cursor = yesterdayKey;
  } else {
    return 0;
  }

  let streak = 0;
  while (dateSet.has(cursor)) {
    streak++;
    cursor = addDaysToDateKey(cursor, -1);
  }
  return streak;
}

export function computeLibraryBookCounts(
  books: BookRecord[],
  completedBookIds: string[],
): { completedCount: number; inProgressCount: number; notStartedCount: number } {
  const completedSet = new Set(completedBookIds);
  let inProgressCount = 0;
  let notStartedCount = 0;

  for (const book of books) {
    const isFinished = book.totalWords > 0 && book.currentWordIndex >= book.totalWords - 1;
    if (isFinished || completedSet.has(book.id)) {
      completedSet.add(book.id);
    } else if (book.currentWordIndex > 0) {
      inProgressCount++;
    } else {
      notStartedCount++;
    }
  }

  return {
    completedCount: completedSet.size,
    inProgressCount,
    notStartedCount,
  };
}

export function formatActiveDuration(totalSeconds: number): string {
  const secs = Math.max(0, Math.round(totalSeconds));
  if (secs === 0) return '0m';
  if (secs < 60) return `${secs}s`;
  const totalMinutes = Math.floor(secs / 60);
  const remSecs = secs % 60;
  if (totalMinutes < 60) {
    return remSecs > 0 && totalMinutes < 10 ? `${totalMinutes}m ${remSecs}s` : `${totalMinutes}m`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const remMins = totalMinutes % 60;
  return remMins === 0 ? `${hours}h` : `${hours}h ${remMins}m`;
}

export function loadReadingStats(): ReadingStatsStore {
  try {
    const raw = localStorage.getItem(STATS_STORAGE_KEY);
    if (!raw) return createEmptyStatsStore();
    const parsed = JSON.parse(raw) as Partial<ReadingStatsStore>;
    return {
      totalWordsRead:
        typeof parsed.totalWordsRead === 'number' && Number.isFinite(parsed.totalWordsRead)
          ? Math.max(0, parsed.totalWordsRead)
          : 0,
      totalActiveSeconds:
        typeof parsed.totalActiveSeconds === 'number' &&
        Number.isFinite(parsed.totalActiveSeconds)
          ? Math.max(0, parsed.totalActiveSeconds)
          : 0,
      weightedWpmSum:
        typeof parsed.weightedWpmSum === 'number' && Number.isFinite(parsed.weightedWpmSum)
          ? Math.max(0, parsed.weightedWpmSum)
          : 0,
      activeDates: Array.isArray(parsed.activeDates)
        ? parsed.activeDates.filter((d): d is string => typeof d === 'string')
        : [],
      completedBookIds: Array.isArray(parsed.completedBookIds)
        ? parsed.completedBookIds.filter((id): id is string => typeof id === 'string')
        : [],
      perBook: parsed.perBook && typeof parsed.perBook === 'object' ? parsed.perBook : {},
    };
  } catch {
    return createEmptyStatsStore();
  }
}

export function saveReadingStats(store: ReadingStatsStore): void {
  try {
    localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore local storage quota errors
  }
}
