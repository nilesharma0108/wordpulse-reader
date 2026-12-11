import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEmptyStatsStore,
  recordReadingSession,
  calculateWeightedAverageWpm,
  calculateDailyStreak,
  formatActiveDuration,
} from './stats';

test('recordReadingSession computes weighted average WPM overall and per book', () => {
  let store = createEmptyStatsStore();

  // Read 200 words in Book A at 200 WPM
  store = recordReadingSession(store, {
    bookId: 'book-a',
    bookTitle: 'Book A',
    wordsRead: 200,
    activeSeconds: 60,
    wpmSumForWords: 200 * 200,
    dateKey: '2026-12-10',
  });

  // Read 600 words in Book B at 400 WPM
  store = recordReadingSession(store, {
    bookId: 'book-b',
    bookTitle: 'Book B',
    wordsRead: 600,
    activeSeconds: 90,
    wpmSumForWords: 600 * 400,
    dateKey: '2026-12-11',
    completed: true,
  });

  assert.equal(store.totalWordsRead, 800);
  assert.equal(store.totalActiveSeconds, 150);
  // Weighted average = (200*200 + 600*400) / 800 = 350 WPM
  assert.equal(calculateWeightedAverageWpm(store.totalWordsRead, store.weightedWpmSum), 350);

  const bookA = store.perBook['book-a'];
  const bookB = store.perBook['book-b'];
  assert.equal(calculateWeightedAverageWpm(bookA.wordsRead, bookA.weightedWpmSum), 200);
  assert.equal(calculateWeightedAverageWpm(bookB.wordsRead, bookB.weightedWpmSum), 400);
  assert.deepEqual(store.completedBookIds, ['book-b']);
});

test('calculateDailyStreak handles consecutive days, active yesterday, and broken streaks', () => {
  assert.equal(calculateDailyStreak([], '2026-12-11'), 0);
  assert.equal(calculateDailyStreak(['2026-12-11'], '2026-12-11'), 1);
  assert.equal(
    calculateDailyStreak(['2026-12-09', '2026-12-10', '2026-12-11'], '2026-12-11'),
    3,
  );
  // Still alive if user read yesterday and hasn't read yet today
  assert.equal(calculateDailyStreak(['2026-12-09', '2026-12-10'], '2026-12-11'), 2);
  // Broken if gap of 2+ days
  assert.equal(calculateDailyStreak(['2026-12-07', '2026-12-08'], '2026-12-11'), 0);
});

test('formatActiveDuration formats seconds, minutes, and hours cleanly', () => {
  assert.equal(formatActiveDuration(0), '0m');
  assert.equal(formatActiveDuration(42), '42s');
  assert.equal(formatActiveDuration(135), '2m 15s');
  assert.equal(formatActiveDuration(720), '12m');
  assert.equal(formatActiveDuration(3900), '1h 5m');
});
