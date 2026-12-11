import React from 'react';
import { Flame, BookOpen } from 'lucide-react';
import {
  calculateDailyStreak,
  calculateWeightedAverageWpm,
  computeLibraryBookCounts,
  formatActiveDuration,
  getLocalDateKey,
} from '../lib/stats';
import { calculateProgressPercent } from '../lib/rsvp';
import type { BookRecord, ReadingStatsStore } from '../lib/types';

interface StatsViewProps {
  books: BookRecord[];
  stats: ReadingStatsStore;
  onOpenBook: (bookId: string) => void;
}

export function StatsView({ books, stats, onOpenBook }: StatsViewProps) {
  const todayKey = getLocalDateKey();
  const streak = calculateDailyStreak(stats.activeDates, todayKey);
  const readToday = stats.activeDates.includes(todayKey);
  const overallAvgWpm = calculateWeightedAverageWpm(stats.totalWordsRead, stats.weightedWpmSum);
  const { completedCount, inProgressCount } = computeLibraryBookCounts(
    books,
    stats.completedBookIds,
  );

  // Merge current library books with any tracked stats records
  const bookBreakdown = books.map((book) => {
    const bookStat = stats.perBook[book.id];
    const wordsRead = bookStat?.wordsRead ?? 0;
    const activeSeconds = bookStat?.activeSeconds ?? 0;
    const avgWpm = bookStat
      ? calculateWeightedAverageWpm(bookStat.wordsRead, bookStat.weightedWpmSum)
      : 0;
    const progressPct = calculateProgressPercent(book.currentWordIndex, book.totalWords);

    return {
      book,
      wordsRead,
      activeSeconds,
      avgWpm,
      progressPct,
    };
  });

  return (
    <div className="space-y-8" data-testid="stats-screen">
      {/* Header */}
      <div>
        <h1 className="font-serif-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-balance">
          Reading Statistics
        </h1>
        <p className="mt-1.5 text-sm text-[var(--wp-muted)]">
          Tracked locally across every session on this device
        </p>
      </div>

      {/* Primary KPI Grid */}
      <section aria-label="Reading summary metrics" className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Daily Reading Streak */}
        <div className="col-span-2 lg:col-span-1 p-5 rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--wp-muted)]">Daily Streak</span>
            <Flame
              className="w-4 h-4"
              style={{ color: streak > 0 ? 'var(--wp-accent)' : 'var(--wp-muted)' }}
              aria-hidden="true"
            />
          </div>
          <div>
            <p
              data-testid="stats-streak-value"
              className="text-2xl sm:text-3xl font-mono-tabular font-semibold tracking-tight"
            >
              {streak} {streak === 1 ? 'day' : 'days'}
            </p>
            <p className="text-xs text-[var(--wp-muted)] mt-1">
              {readToday
                ? 'Active today'
                : streak > 0
                  ? 'Read today to extend'
                  : 'Read today to start'}
            </p>
          </div>
        </div>

        {/* Weighted Average Speed */}
        <div className="p-5 rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] flex flex-col justify-between gap-3">
          <span className="text-xs font-medium text-[var(--wp-muted)]">Weighted Avg Speed</span>
          <div>
            <p
              data-testid="stats-avg-wpm"
              className="text-2xl sm:text-3xl font-mono-tabular font-semibold tracking-tight"
            >
              {overallAvgWpm > 0 ? `${overallAvgWpm}` : '—'}
              {overallAvgWpm > 0 && (
                <span className="text-sm font-normal text-[var(--wp-muted)] ml-1">WPM</span>
              )}
            </p>
            <p className="text-xs text-[var(--wp-muted)] mt-1">Across all sessions</p>
          </div>
        </div>

        {/* Total Words Read */}
        <div className="p-5 rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] flex flex-col justify-between gap-3">
          <span className="text-xs font-medium text-[var(--wp-muted)]">Total Words Read</span>
          <div>
            <p
              data-testid="stats-words-read"
              className="text-2xl sm:text-3xl font-mono-tabular font-semibold tracking-tight"
            >
              {stats.totalWordsRead.toLocaleString()}
            </p>
            <p className="text-xs text-[var(--wp-muted)] mt-1">
              {stats.activeDates.length} active {stats.activeDates.length === 1 ? 'day' : 'days'}
            </p>
          </div>
        </div>

        {/* Total Active Reading Time */}
        <div className="p-5 rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] flex flex-col justify-between gap-3">
          <span className="text-xs font-medium text-[var(--wp-muted)]">Active Reading Time</span>
          <div>
            <p
              data-testid="stats-active-time"
              className="text-2xl sm:text-3xl font-mono-tabular font-semibold tracking-tight"
            >
              {formatActiveDuration(stats.totalActiveSeconds)}
            </p>
            <p className="text-xs text-[var(--wp-muted)] mt-1">Playback time only</p>
          </div>
        </div>

        {/* Books Completed & In Progress */}
        <div className="p-5 rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] flex flex-col justify-between gap-3">
          <span className="text-xs font-medium text-[var(--wp-muted)]">Books Progress</span>
          <div>
            <p
              data-testid="stats-books-completed"
              className="text-2xl sm:text-3xl font-mono-tabular font-semibold tracking-tight"
            >
              {completedCount}
              <span className="text-sm font-normal text-[var(--wp-muted)] ml-1.5">done</span>
            </p>
            <p className="text-xs text-[var(--wp-muted)] mt-1 font-mono-tabular">
              {inProgressCount} in progress · {books.length} in library
            </p>
          </div>
        </div>
      </section>

      {/* Per-Book Reading Speed & Progress Breakdown */}
      <section aria-labelledby="per-book-stats-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 id="per-book-stats-heading" className="text-xs font-semibold text-[var(--wp-muted)]">
            Per-Book Breakdown
          </h2>
          {stats.totalWordsRead === 0 && (
            <span className="text-xs text-[var(--wp-muted)]">
              Press Play in any book to record speed and time
            </span>
          )}
        </div>

        {bookBreakdown.length === 0 ? (
          <div className="p-10 rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] text-center text-sm text-[var(--wp-muted)]">
            Import a PDF in your Library to start tracking per-book reading speed and completion.
          </div>
        ) : (
          <div className="rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] divide-y divide-[var(--wp-border)] overflow-hidden">
            {bookBreakdown.map(({ book, wordsRead, activeSeconds, avgWpm, progressPct }) => (
              <div
                key={book.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="font-serif-editorial text-base sm:text-lg font-semibold truncate">
                      {book.title}
                    </h3>
                    <span className="text-xs font-mono-tabular text-[var(--wp-text-secondary)] shrink-0">
                      {progressPct}%
                    </span>
                  </div>

                  <div className="h-1.5 w-full rounded-full bg-[var(--wp-track)] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        backgroundColor: 'var(--wp-accent)',
                        width: `${progressPct}%`,
                      }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono-tabular text-[var(--wp-muted)]">
                    <span>
                      Page {book.currentPage} / {book.totalPages}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Avg speed:{' '}
                      <strong className="font-medium text-[var(--wp-text)]">
                        {avgWpm > 0 ? `${avgWpm} WPM` : 'Not recorded'}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{wordsRead.toLocaleString()} words read</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatActiveDuration(activeSeconds)}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenBook(book.id)}
                  aria-label={`Open ${book.title}`}
                  className="min-h-[44px] px-4 rounded-xl border border-[var(--wp-border-strong)] hover:bg-[var(--wp-surface-hover)] text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
                >
                  <BookOpen className="w-4 h-4" />
                  <span>{book.currentWordIndex > 0 ? 'Resume' : 'Read'}</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
