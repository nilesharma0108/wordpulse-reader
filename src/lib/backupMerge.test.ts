import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKUP_FILENAME,
  BACKUP_SCHEMA_VERSION,
  createBackupPayload,
  mergeBackupWithLocal,
  mergeBooks,
  mergeReadingStats,
  mergeSavedWords,
  parseBackupJson,
  serializeBackup,
  type LocalAppState,
} from './backupMerge';
import { MAX_FONT_SIZE, MAX_WPM } from './rsvp';
import { createEmptyStatsStore } from './stats';
import { DEFAULT_READER_SETTINGS, type BookRecord, type SavedWord } from './types';

function makeBook(overrides: Partial<BookRecord> = {}): BookRecord {
  const words = overrides.words ?? ['Alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta'];
  return {
    id: overrides.id ?? 'book-1',
    title: overrides.title ?? 'Deep Work Notes',
    fileName: overrides.fileName ?? 'deep-work.pdf',
    fileSize: overrides.fileSize ?? 42_000,
    totalPages: overrides.totalPages ?? 2,
    totalWords: words.length,
    words,
    pageInfos: overrides.pageInfos ?? [
      { pageNumber: 1, startWordIndex: 0, wordCount: 3, preview: 'Alpha beta gamma' },
      { pageNumber: 2, startWordIndex: 3, wordCount: 3, preview: 'delta epsilon zeta' },
    ],
    currentWordIndex: overrides.currentWordIndex ?? 0,
    currentPage: overrides.currentPage ?? 1,
    lastReadAt: overrides.lastReadAt ?? null,
    addedAt: overrides.addedAt ?? 1_700_000_000_000,
    isSample: overrides.isSample ?? false,
  };
}

function makeWord(overrides: Partial<SavedWord> = {}): SavedWord {
  return {
    id: overrides.id ?? 'word-1',
    word: overrides.word ?? 'saccade',
    phonetic: overrides.phonetic ?? '/səˈkɑːd/',
    partOfSpeech: overrides.partOfSpeech ?? 'noun',
    definition: overrides.definition ?? 'A rapid eye movement between fixation points.',
    bookId: overrides.bookId ?? 'book-1',
    bookTitle: overrides.bookTitle ?? 'Deep Work Notes',
    pageNumber: overrides.pageNumber ?? 1,
    savedAt: overrides.savedAt ?? 1_700_000_000_000,
    updatedAt: overrides.updatedAt ?? 1_700_000_000_000,
  };
}

describe('Google Drive backup serialization & validation', () => {
  it('round-trips a full LocalAppState through serializeBackup and parseBackupJson', () => {
    const state: LocalAppState = {
      books: [makeBook({ currentWordIndex: 4, currentPage: 2, lastReadAt: 1_700_000_100_000 })],
      settings: { ...DEFAULT_READER_SETTINGS, wpm: 360, theme: 'sepia' },
      settingsUpdatedAt: 1_700_000_200_000,
      stats: {
        totalWordsRead: 420,
        totalActiveSeconds: 90,
        weightedWpmSum: 420 * 320,
        activeDates: ['2026-12-10', '2026-12-11'],
        completedBookIds: ['book-0'],
        perBook: {
          'book-1': {
            bookId: 'book-1',
            bookTitle: 'Deep Work Notes',
            wordsRead: 420,
            activeSeconds: 90,
            weightedWpmSum: 420 * 320,
            lastReadDate: '2026-12-11',
          },
        },
      },
      savedWords: [makeWord()],
    };

    const payload = createBackupPayload(state, 1_700_000_300_000);
    assert.equal(payload.schemaVersion, BACKUP_SCHEMA_VERSION);
    assert.equal(BACKUP_FILENAME, 'wordpulse-backup.json');

    const parsed = parseBackupJson(serializeBackup(payload));
    assert.equal(parsed.exportedAt, 1_700_000_300_000);
    assert.equal(parsed.books.length, 1);
    assert.equal(parsed.books[0].currentWordIndex, 4);
    assert.equal(parsed.settings.wpm, 360);
    assert.equal(parsed.settings.theme, 'sepia');
    assert.equal(parsed.stats.totalWordsRead, 420);
    assert.equal(parsed.savedWords[0].word, 'saccade');
  });

  it('rejects malformed JSON and unsupported schema versions', () => {
    assert.throws(() => parseBackupJson('{invalid json'), /not valid JSON/i);
    assert.throws(
      () => parseBackupJson(JSON.stringify({ schemaVersion: 99, books: [] })),
      /Unsupported backup version/i,
    );
  });

  it('clamps out-of-range settings and skips corrupted book/word entries', () => {
    const raw = JSON.stringify({
      schemaVersion: 1,
      exportedAt: 1_700_000_000_000,
      settings: { wpm: 9999, fontSize: 500, theme: 'neon' },
      books: [
        { id: '', title: 'Broken', words: [], pageInfos: [] },
        makeBook({ id: 'ok-1', currentWordIndex: 999, currentPage: 50 }),
      ],
      savedWords: [
        { id: 'bad', word: '', definition: 'missing word' },
        makeWord({ id: 'ok-w' }),
      ],
      stats: { totalWordsRead: -50 },
    });

    const parsed = parseBackupJson(raw);
    assert.equal(parsed.settings.wpm, MAX_WPM);
    assert.equal(parsed.settings.fontSize, MAX_FONT_SIZE);
    assert.equal(parsed.settings.theme, DEFAULT_READER_SETTINGS.theme);
    assert.equal(parsed.books.length, 1);
    assert.equal(parsed.books[0].currentWordIndex, 5);
    assert.equal(parsed.books[0].currentPage, 2);
    assert.equal(parsed.savedWords.length, 1);
    assert.equal(parsed.stats.totalWordsRead, 0);
  });
});

describe('mergeBooks', () => {
  it('preserves newer lastReadAt progress and deduplicates matching books by fingerprint', () => {
    const localOlder = makeBook({
      id: 'local-id-1',
      title: 'Thinking Fast',
      currentWordIndex: 1,
      currentPage: 1,
      lastReadAt: 1_700_000_100_000,
    });
    const remoteNewerSameBookDifferentId = makeBook({
      id: 'remote-id-9',
      title: 'thinking fast',
      currentWordIndex: 4,
      currentPage: 2,
      lastReadAt: 1_700_000_500_000,
    });
    const remoteNewBook = makeBook({
      id: 'remote-id-2',
      title: 'Atomic Habits',
      words: ['One', 'two', 'three'],
      pageInfos: [{ pageNumber: 1, startWordIndex: 0, wordCount: 3, preview: 'One two three' }],
      totalPages: 1,
      lastReadAt: 1_700_000_200_000,
    });

    const res = mergeBooks([localOlder], [remoteNewerSameBookDifferentId, remoteNewBook]);
    assert.equal(res.books.length, 2);
    assert.equal(res.booksAdded, 1);
    assert.equal(res.booksUpdated, 1);

    const thinkingFast = res.books.find((b) => b.id === 'local-id-1');
    assert.ok(thinkingFast);
    assert.equal(thinkingFast.currentWordIndex, 4);
    assert.equal(thinkingFast.currentPage, 2);
  });

  it('does not overwrite newer local reading position with an older remote backup', () => {
    const localNewer = makeBook({
      id: 'book-1',
      currentWordIndex: 5,
      currentPage: 2,
      lastReadAt: 1_700_000_900_000,
    });
    const remoteOlder = makeBook({
      id: 'book-1',
      currentWordIndex: 1,
      currentPage: 1,
      lastReadAt: 1_700_000_100_000,
    });

    const res = mergeBooks([localNewer], [remoteOlder]);
    assert.equal(res.books.length, 1);
    assert.equal(res.booksUpdated, 0);
    assert.equal(res.books[0].currentWordIndex, 5);
  });
});

describe('mergeReadingStats & mergeSavedWords', () => {
  it('merges reading stats without double-counting and unions activeDates and completedBookIds', () => {
    const local = {
      ...createEmptyStatsStore(),
      totalWordsRead: 500,
      totalActiveSeconds: 120,
      weightedWpmSum: 500 * 250,
      activeDates: ['2026-12-09', '2026-12-10'],
      completedBookIds: ['book-a'],
      perBook: {
        'book-a': {
          bookId: 'book-a',
          bookTitle: 'Book A',
          wordsRead: 500,
          activeSeconds: 120,
          weightedWpmSum: 500 * 250,
          lastReadDate: '2026-12-10',
        },
      },
    };

    const remote = {
      ...createEmptyStatsStore(),
      totalWordsRead: 900,
      totalActiveSeconds: 200,
      weightedWpmSum: 900 * 300,
      activeDates: ['2026-12-10', '2026-12-11'],
      completedBookIds: ['book-a', 'book-b'],
      perBook: {
        'book-a': {
          bookId: 'book-a',
          bookTitle: 'Book A',
          wordsRead: 600,
          activeSeconds: 140,
          weightedWpmSum: 600 * 280,
          lastReadDate: '2026-12-11',
        },
        'book-b': {
          bookId: 'book-b',
          bookTitle: 'Book B',
          wordsRead: 300,
          activeSeconds: 60,
          weightedWpmSum: 300 * 340,
          lastReadDate: '2026-12-11',
        },
      },
    };

    const merged = mergeReadingStats(local, remote);
    assert.deepEqual(merged.activeDates, ['2026-12-09', '2026-12-10', '2026-12-11']);
    assert.deepEqual(merged.completedBookIds.sort(), ['book-a', 'book-b']);
    assert.equal(merged.perBook['book-a'].wordsRead, 600);
    assert.equal(merged.perBook['book-b'].wordsRead, 300);
    assert.equal(merged.totalWordsRead, 900);
  });

  it('merges saved words case-insensitively keeping the newest updatedAt', () => {
    const localWord = makeWord({
      id: 'w-local',
      word: 'Saccade',
      definition: 'Old definition',
      updatedAt: 1_700_000_100_000,
    });
    const remoteUpdated = makeWord({
      id: 'w-remote',
      word: 'saccade',
      definition: 'Updated crisp definition',
      updatedAt: 1_700_000_900_000,
    });
    const remoteExtra = makeWord({
      id: 'w-extra',
      word: 'fixation',
      definition: 'Maintaining visual gaze on a single point.',
      updatedAt: 1_700_000_500_000,
    });

    const res = mergeSavedWords([localWord], [remoteUpdated, remoteExtra]);
    assert.equal(res.savedWords.length, 2);
    assert.equal(res.wordsAdded, 1);
    assert.equal(res.wordsUpdated, 1);
    const saccade = res.savedWords.find((w) => w.word.toLowerCase() === 'saccade');
    assert.equal(saccade?.definition, 'Updated crisp definition');
  });

  it('chooses settings based on settingsUpdatedAt during full mergeBackupWithLocal', () => {
    const localState: LocalAppState = {
      books: [makeBook()],
      settings: { ...DEFAULT_READER_SETTINGS, wpm: 260, theme: 'dark' },
      settingsUpdatedAt: 1_700_000_100_000,
      stats: createEmptyStatsStore(),
      savedWords: [],
    };

    const remoteBackup = createBackupPayload(
      {
        books: [makeBook()],
        settings: { ...DEFAULT_READER_SETTINGS, wpm: 380, theme: 'sepia' },
        settingsUpdatedAt: 1_700_000_500_000,
        stats: createEmptyStatsStore(),
        savedWords: [makeWord()],
      },
      1_700_000_500_000,
    );

    const merged = mergeBackupWithLocal(localState, remoteBackup);
    assert.equal(merged.summary.settingsRestored, true);
    assert.equal(merged.settings.wpm, 380);
    assert.equal(merged.settings.theme, 'sepia');
    assert.equal(merged.summary.wordsAdded, 1);
  });
});
