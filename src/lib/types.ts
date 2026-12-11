export type ReaderTheme = 'dark' | 'sepia' | 'light';

export interface PageIndexInfo {
  pageNumber: number; // 1-based PDF page number (1..N)
  startWordIndex: number; // Index in flat words array where this page begins
  wordCount: number; // Number of extracted words on this page
  preview: string; // First ~90 characters of the page for the page picker list
}

export interface BookRecord {
  id: string;
  title: string;
  fileName: string;
  fileSize: number; // bytes
  totalPages: number;
  totalWords: number;
  words: string[];
  pageInfos: PageIndexInfo[];
  currentWordIndex: number; // 0 .. Math.max(0, totalWords - 1)
  currentPage: number; // 1 .. totalPages
  lastReadAt: number | null; // epoch ms
  addedAt: number; // epoch ms
  isSample?: boolean;
}

export interface ReaderSettings {
  wpm: number; // 120 .. 500, default 250
  theme: ReaderTheme;
  fontSize: number; // px, 32 .. 76, default 52
  smartPauses: boolean;
  speedRampEnabled: boolean;
  speedRampStartWpm: number; // 120 .. wpm
  speedRampWords: number; // number of words over which to ramp up
  showProgressBar: boolean;
}

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  wpm: 250,
  theme: 'dark',
  fontSize: 52,
  smartPauses: true,
  speedRampEnabled: false,
  speedRampStartWpm: 180,
  speedRampWords: 150,
  showProgressBar: true,
};

export type HomeTab = 'library' | 'stats' | 'vocabulary';

export interface BookReadingStats {
  bookId: string;
  bookTitle: string;
  wordsRead: number;
  activeSeconds: number;
  weightedWpmSum: number; // sum of (words * wpm) for weighted average calculation
  lastReadDate: string | null; // YYYY-MM-DD
}

export interface ReadingStatsStore {
  totalWordsRead: number;
  totalActiveSeconds: number;
  weightedWpmSum: number;
  activeDates: string[]; // sorted unique YYYY-MM-DD local date strings
  completedBookIds: string[];
  perBook: Record<string, BookReadingStats>;
}

export interface SavedWord {
  id: string;
  word: string; // normalized display word
  phonetic?: string;
  partOfSpeech?: string;
  definition: string;
  bookId: string;
  bookTitle: string;
  pageNumber: number;
  savedAt: number;
  updatedAt: number;
}

