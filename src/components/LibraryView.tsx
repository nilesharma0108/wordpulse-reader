import React from 'react';
import {
  FileUp,
  BookOpen,
  Trash2,
  ListOrdered,
  AlertCircle,
  RotateCcw,
  X,
  Cloud,
} from 'lucide-react';
import {
  calculateProgressPercent,
  estimateRemainingSeconds,
  formatFileSize,
  formatTimeRemaining,
} from '../lib/rsvp';
import type { BookRecord, ReaderSettings, ReaderTheme } from '../lib/types';
import type { PdfExtractionProgress } from '../lib/pdfBrowser';

interface LibraryViewProps {
  books: BookRecord[];
  settings: ReaderSettings;
  isImporting: boolean;
  importProgress: PdfExtractionProgress | null;
  importError: string | null;
  recentlyDeletedBook: BookRecord | null;
  onDismissError: () => void;
  onTriggerImport: () => void;
  onOpenBook: (bookId: string, startPage?: number) => void;
  onOpenPagePickerForBook: (book: BookRecord) => void;
  onDeleteBook: (bookId: string) => void;
  onUndoDelete: () => void;
  onRestoreSamples: () => void;
  onChangeTheme: (theme: ReaderTheme) => void;
  cloudSyncSignedInEmail: string | null;
  onOpenCloudSync: () => void;
}

const THEME_OPTIONS: { id: ReaderTheme; label: string }[] = [
  { id: 'dark', label: 'AMOLED' },
  { id: 'sepia', label: 'Sepia' },
  { id: 'light', label: 'Light' },
];

export function LibraryView({
  books,
  settings,
  isImporting,
  importProgress,
  importError,
  recentlyDeletedBook,
  onDismissError,
  onTriggerImport,
  onOpenBook,
  onOpenPagePickerForBook,
  onDeleteBook,
  onUndoDelete,
  onRestoreSamples,
  onChangeTheme,
  cloudSyncSignedInEmail,
  onOpenCloudSync,
}: LibraryViewProps) {
  const featuredBook = books[0] ?? null;
  const totalWordsAcrossLibrary = books.reduce((sum, b) => sum + b.totalWords, 0);

  return (
    <div id="library" className="space-y-8">
      {/* Library Header + Theme Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-serif-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-balance">
            Reading Library
          </h1>
          <p className="mt-1.5 text-sm text-[var(--wp-muted)] font-mono-tabular">
            {books.length} {books.length === 1 ? 'PDF' : 'PDFs'}
            <span className="mx-2" aria-hidden="true">·</span>
            {totalWordsAcrossLibrary.toLocaleString()} words indexed
            <span className="mx-2" aria-hidden="true">·</span>
            Default {settings.wpm} WPM
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={onOpenCloudSync}
            data-testid="open-cloud-sync-btn"
            aria-label={
              cloudSyncSignedInEmail
                ? `Cloud Sync signed in as ${cloudSyncSignedInEmail}`
                : 'Open Google Drive Cloud Sync'
            }
            className="min-h-[44px] px-3.5 rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)] hover:bg-[var(--wp-surface-hover)] text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
          >
            <Cloud
              className={`w-4 h-4 shrink-0 ${
                cloudSyncSignedInEmail ? 'text-[var(--wp-accent)]' : 'text-[var(--wp-muted)]'
              }`}
            />
            <span>Cloud Sync</span>
          </button>

          <div
            role="group"
            aria-label="Theme selection"
            className="inline-flex items-center gap-1 p-1 rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)]"
          >
            {THEME_OPTIONS.map((t) => {
              const active = settings.theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onChangeTheme(t.id)}
                  aria-pressed={active}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)] ${
                    active
                      ? 'bg-[var(--wp-primary-btn)] text-[var(--wp-primary-btn-fg)]'
                      : 'text-[var(--wp-muted)] hover:text-[var(--wp-text)]'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Indexing Progress Banner */}
      {isImporting && (
        <div
          role="status"
          aria-live="polite"
          className="p-4 rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] flex flex-col gap-2.5"
        >
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium">Indexing PDF text on device…</span>
            {importProgress && (
              <span className="font-mono-tabular text-xs text-[var(--wp-muted)]">
                Page {importProgress.currentPage} of {importProgress.totalPages}
              </span>
            )}
          </div>
          <div className="h-1.5 w-full rounded-full bg-[var(--wp-track)] overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-150"
              style={{
                backgroundColor: 'var(--wp-accent)',
                width: importProgress
                  ? `${Math.max(8, Math.round((importProgress.currentPage / importProgress.totalPages) * 100))}%`
                  : '25%',
              }}
            />
          </div>
        </div>
      )}

      {/* Scanned / Invalid PDF Error Banner */}
      {importError && (
        <div
          role="alert"
          className="p-4 rounded-2xl border border-[var(--wp-danger)]/40 bg-[var(--wp-danger-soft)] flex items-start justify-between gap-4"
        >
          <div className="flex items-start gap-3 min-w-0">
            <AlertCircle className="w-5 h-5 text-[var(--wp-danger)] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--wp-text)]">
                Unable to import PDF
              </p>
              <p className="text-xs sm:text-sm text-[var(--wp-text-secondary)] mt-1 leading-relaxed">
                {importError}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismissError}
            aria-label="Dismiss error message"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[var(--wp-muted)] hover:text-[var(--wp-text)] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Undo Delete Banner */}
      {recentlyDeletedBook && (
        <div
          role="status"
          className="px-4 py-3 rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] flex items-center justify-between gap-4"
        >
          <p className="text-sm text-[var(--wp-text-secondary)] truncate">
            Removed <span className="font-medium text-[var(--wp-text)]">{recentlyDeletedBook.title}</span> from your library.
          </p>
          <button
            type="button"
            onClick={onUndoDelete}
            className="min-h-[36px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 text-[var(--wp-accent)] hover:bg-[var(--wp-accent-soft)] whitespace-nowrap shrink-0 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Undo</span>
          </button>
        </div>
      )}

      {/* Empty State */}
      {books.length === 0 ? (
        <section className="py-16 px-6 rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] text-center flex flex-col items-center">
          <BookOpen className="w-10 h-10 text-[var(--wp-muted)] mb-4" strokeWidth={1.5} />
          <h2 className="font-serif-editorial text-xl font-semibold">
            Your local PDF library is empty
          </h2>
          <p className="mt-2 text-sm text-[var(--wp-muted)] max-w-md leading-relaxed">
            Import any text-based PDF ebook from your device to index every page and start reading word-by-word offline.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onTriggerImport}
              className="min-h-[44px] px-5 rounded-xl bg-[var(--wp-primary-btn)] text-[var(--wp-primary-btn-fg)] hover:bg-[var(--wp-primary-btn-hover)] text-sm font-medium inline-flex items-center gap-2 transition-colors"
            >
              <FileUp className="w-4 h-4" />
              <span>Import PDF</span>
            </button>
            <button
              type="button"
              onClick={onRestoreSamples}
              className="min-h-[44px] px-5 rounded-xl border border-[var(--wp-border-strong)] hover:bg-[var(--wp-surface-hover)] text-sm font-medium transition-colors"
            >
              Load Sample Books
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* Featured Resume Reading Hero Card */}
          {featuredBook && (
            <section id="continue-reading" aria-labelledby="continue-heading">
              <h2 id="continue-heading" className="text-xs font-semibold text-[var(--wp-muted)] mb-3">
                {featuredBook.currentWordIndex > 0 ? 'Continue Reading' : 'Ready to Read'}
              </h2>
              <div className="p-5 sm:p-7 rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="min-w-0 flex-1 space-y-3">
                  <h3 className="font-serif-editorial text-xl sm:text-2xl font-semibold leading-snug text-balance">
                    {featuredBook.title}
                  </h3>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-[var(--wp-muted)] font-mono-tabular">
                    <span>
                      Page {featuredBook.currentPage} of {featuredBook.totalPages}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {featuredBook.totalWords.toLocaleString()} words
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatFileSize(featuredBook.fileSize)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[var(--wp-text)] font-medium">
                      {calculateProgressPercent(featuredBook.currentWordIndex, featuredBook.totalWords)}% read
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {formatTimeRemaining(
                        estimateRemainingSeconds(
                          Math.max(0, featuredBook.totalWords - 1 - featuredBook.currentWordIndex),
                          settings.wpm,
                          settings.smartPauses,
                        ),
                      )}
                    </span>
                  </div>

                  <div className="h-1.5 w-full max-w-xl rounded-full bg-[var(--wp-track)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        backgroundColor: 'var(--wp-accent)',
                        width: `${calculateProgressPercent(featuredBook.currentWordIndex, featuredBook.totalWords)}%`,
                      }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenBook(featuredBook.id)}
                    className="min-h-[48px] px-6 rounded-xl bg-[var(--wp-primary-btn)] text-[var(--wp-primary-btn-fg)] hover:bg-[var(--wp-primary-btn-hover)] text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>
                      {featuredBook.currentWordIndex > 0 ? 'Resume Reading' : 'Start Reading'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPagePickerForBook(featuredBook)}
                    className="min-h-[48px] px-4 rounded-xl border border-[var(--wp-border-strong)] hover:bg-[var(--wp-surface-hover)] text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
                  >
                    <ListOrdered className="w-4 h-4" />
                    <span>Go to Page</span>
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Full Imported PDFs Grid */}
          <section id="all-books" aria-labelledby="all-books-heading">
            <h2 id="all-books-heading" className="text-xs font-semibold text-[var(--wp-muted)] mb-3">
              All Imported PDFs
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
              {books.map((book) => {
                const progressPct = calculateProgressPercent(book.currentWordIndex, book.totalWords);
                const remainingWords = Math.max(0, book.totalWords - 1 - book.currentWordIndex);
                const eta = formatTimeRemaining(
                  estimateRemainingSeconds(remainingWords, settings.wpm, settings.smartPauses),
                );

                return (
                  <article
                    key={book.id}
                    className="p-5 rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] flex flex-col justify-between gap-5 transition-colors hover:border-[var(--wp-border-strong)]"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-serif-editorial text-lg font-semibold leading-snug line-clamp-2">
                          {book.title}
                        </h3>
                        <button
                          type="button"
                          onClick={() => onDeleteBook(book.id)}
                          aria-label={`Delete ${book.title}`}
                          className="min-h-[40px] min-w-[40px] -mt-1.5 -mr-2 flex items-center justify-center rounded-xl text-[var(--wp-muted)] hover:text-[var(--wp-danger)] hover:bg-[var(--wp-danger-soft)] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="text-xs text-[var(--wp-muted)] font-mono-tabular flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span>{formatFileSize(book.fileSize)}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Page {book.currentPage} / {book.totalPages}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{book.totalWords.toLocaleString()} words</span>
                      </div>

                      <div className="pt-1 space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-mono-tabular">
                          <span className="text-[var(--wp-text-secondary)] font-medium">
                            {progressPct}% complete
                          </span>
                          <span className="text-[var(--wp-muted)]">{eta}</span>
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
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-3 border-t border-[var(--wp-border)]">
                      <button
                        type="button"
                        onClick={() => onOpenBook(book.id)}
                        aria-label={`${book.currentWordIndex > 0 ? 'Resume' : 'Read'} ${book.title}`}
                        className="flex-1 min-h-[44px] px-4 rounded-xl bg-[var(--wp-primary-btn)] text-[var(--wp-primary-btn-fg)] hover:bg-[var(--wp-primary-btn-hover)] text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
                      >
                        {book.currentWordIndex > 0 ? 'Resume' : 'Read'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenPagePickerForBook(book)}
                        aria-label={`Choose page for ${book.title}`}
                        className="min-h-[44px] px-3.5 rounded-xl border border-[var(--wp-border)] hover:bg-[var(--wp-surface-hover)] text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
                      >
                        Pages
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </>
      )}

      {/* Local Drag & Drop Import Zone */}
      <section id="import-zone" className="pt-2">
        <button
          type="button"
          onClick={onTriggerImport}
          disabled={isImporting}
          className="w-full py-7 px-6 rounded-2xl border border-dashed border-[var(--wp-border-strong)] hover:bg-[var(--wp-surface)] text-center transition-colors flex flex-col items-center justify-center gap-2 focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
        >
          <FileUp className="w-5 h-5 text-[var(--wp-muted)]" />
          <span className="text-sm font-medium text-[var(--wp-text)]">
            Drop a PDF ebook here, or click to select from device storage
          </span>
          <span className="text-xs text-[var(--wp-muted)]">
            Extracted and indexed entirely on-device with exact page 1–N word mapping
          </span>
        </button>
      </section>
    </div>
  );
}
