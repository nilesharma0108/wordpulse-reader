import React, { useMemo, useState } from 'react';
import {
  Search,
  Bookmark,
  Pencil,
  Trash2,
  BookOpen,
  Check,
  X,
  RotateCcw,
} from 'lucide-react';
import { filterSavedWords } from '../lib/vocabulary';
import type { BookRecord, SavedWord } from '../lib/types';

interface VocabularyViewProps {
  savedWords: SavedWord[];
  books: BookRecord[];
  recentlyDeletedWord: SavedWord | null;
  onEditWord: (id: string, definition: string) => void;
  onDeleteWord: (id: string) => void;
  onUndoDeleteWord: () => void;
  onOpenBookAtPage: (bookId: string, pageNumber: number) => void;
}

export function VocabularyView({
  savedWords,
  books,
  recentlyDeletedWord,
  onEditWord,
  onDeleteWord,
  onUndoDeleteWord,
  onOpenBookAtPage,
}: VocabularyViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [bookFilter, setBookFilter] = useState<string>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<string>('');
  const [editError, setEditError] = useState<string | null>(null);

  const bookIdsInLibrary = useMemo(() => new Set(books.map((b) => b.id)), [books]);

  const distinctBookTitles = useMemo(() => {
    const titles = new Set<string>();
    for (const item of savedWords) {
      if (item.bookTitle) titles.add(item.bookTitle);
    }
    return Array.from(titles).sort();
  }, [savedWords]);

  const filteredWords = useMemo(
    () => filterSavedWords(savedWords, searchQuery, bookFilter),
    [savedWords, searchQuery, bookFilter],
  );

  const startEdit = (item: SavedWord) => {
    setEditingId(item.id);
    setEditDraft(item.definition);
    setEditError(null);
  };

  const commitEdit = (id: string) => {
    const trimmed = editDraft.trim();
    if (!trimmed) {
      setEditError('Definition cannot be empty.');
      return;
    }
    onEditWord(id, trimmed);
    setEditingId(null);
    setEditDraft('');
    setEditError(null);
  };

  return (
    <div className="space-y-6" data-testid="vocabulary-screen">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-serif-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-balance">
            Saved Vocabulary
          </h1>
          <p className="mt-1.5 text-sm text-[var(--wp-muted)] font-mono-tabular">
            {savedWords.length} {savedWords.length === 1 ? 'word' : 'words'} collected
            <span className="mx-2" aria-hidden="true">·</span>
            Tap any word while paused in the reader to look up and save
          </p>
        </div>
      </div>

      {/* Undo Delete Banner */}
      {recentlyDeletedWord && (
        <div
          role="status"
          className="px-4 py-3 rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] flex items-center justify-between gap-4"
        >
          <p className="text-sm text-[var(--wp-text-secondary)] truncate">
            Removed <span className="font-medium text-[var(--wp-text)]">“{recentlyDeletedWord.word}”</span> from your collection.
          </p>
          <button
            type="button"
            onClick={onUndoDeleteWord}
            className="min-h-[36px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 text-[var(--wp-accent)] hover:bg-[var(--wp-accent-soft)] whitespace-nowrap shrink-0 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Undo</span>
          </button>
        </div>
      )}

      {/* Search & Book Filter Bar */}
      {savedWords.length > 0 && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-[var(--wp-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search words, definitions, or source books…"
              aria-label="Search saved vocabulary"
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-[var(--wp-border-strong)] bg-[var(--wp-surface)] text-[var(--wp-text)] text-sm focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
            />
          </div>

          {distinctBookTitles.length > 1 && (
            <select
              value={bookFilter}
              onChange={(e) => setBookFilter(e.target.value)}
              aria-label="Filter vocabulary by book"
              className="min-h-[44px] px-3.5 rounded-xl border border-[var(--wp-border-strong)] bg-[var(--wp-surface)] text-[var(--wp-text)] text-sm focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
            >
              <option value="all">All books ({savedWords.length})</option>
              {distinctBookTitles.map((title) => (
                <option key={title} value={title}>
                  {title}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {/* Empty State or Word List */}
      {savedWords.length === 0 ? (
        <section className="py-16 px-6 rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] text-center flex flex-col items-center">
          <Bookmark className="w-10 h-10 text-[var(--wp-muted)] mb-4" strokeWidth={1.5} />
          <h2 className="font-serif-editorial text-xl font-semibold">
            No saved words yet
          </h2>
          <p className="mt-2 text-sm text-[var(--wp-muted)] max-w-md leading-relaxed">
            While paused in the RSVP reader, tap the active word or any word in the context line below it to view its definition and add it to your personal collection.
          </p>
        </section>
      ) : filteredWords.length === 0 ? (
        <section className="py-12 px-6 rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] text-center">
          <p className="text-sm text-[var(--wp-muted)]">
            No saved words match “{searchQuery}”.
          </p>
        </section>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredWords.map((item) => {
            const isEditing = editingId === item.id;
            const canOpenBook = bookIdsInLibrary.has(item.bookId);

            return (
              <article
                key={item.id}
                className="p-5 rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="font-serif-editorial text-xl font-semibold leading-snug">
                        {item.word}
                      </h2>
                      {(item.partOfSpeech || item.phonetic) && (
                        <p className="text-xs text-[var(--wp-muted)] mt-0.5">
                          {item.partOfSpeech && <span className="italic">{item.partOfSpeech}</span>}
                          {item.partOfSpeech && item.phonetic && (
                            <span className="mx-1.5" aria-hidden="true">·</span>
                          )}
                          {item.phonetic && <span className="font-mono-tabular">{item.phonetic}</span>}
                        </p>
                      )}
                    </div>

                    {!isEditing && (
                      <div className="flex items-center gap-1 -mt-1 -mr-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEdit(item)}
                          aria-label={`Edit ${item.word}`}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[var(--wp-muted)] hover:text-[var(--wp-text)] hover:bg-[var(--wp-surface-hover)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteWord(item.id)}
                          aria-label={`Delete ${item.word}`}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[var(--wp-muted)] hover:text-[var(--wp-danger)] hover:bg-[var(--wp-danger-soft)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  {isEditing ? (
                    <div className="space-y-2.5 pt-1">
                      <textarea
                        rows={3}
                        value={editDraft}
                        onChange={(e) => {
                          setEditDraft(e.target.value);
                          if (editError) setEditError(null);
                        }}
                        aria-label={`Edit definition for ${item.word}`}
                        className="w-full px-3 py-2 rounded-xl border border-[var(--wp-border-strong)] bg-[var(--wp-bg)] text-sm text-[var(--wp-text)] leading-relaxed focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)] resize-none"
                      />
                      {editError && (
                        <p role="alert" className="text-xs font-medium text-[var(--wp-danger)]">
                          {editError}
                        </p>
                      )}
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setEditError(null);
                          }}
                          className="min-h-[38px] px-3 rounded-xl border border-[var(--wp-border)] hover:bg-[var(--wp-surface-hover)] text-xs font-medium inline-flex items-center gap-1"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Cancel</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => commitEdit(item.id)}
                          className="min-h-[38px] px-3.5 rounded-xl bg-[var(--wp-primary-btn)] text-[var(--wp-primary-btn-fg)] hover:bg-[var(--wp-primary-btn-hover)] text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Save</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-[var(--wp-text-secondary)] leading-relaxed">
                      {item.definition}
                    </p>
                  )}
                </div>

                {/* Source Book & Page Attribution */}
                <div className="pt-3 border-t border-[var(--wp-border)] flex items-center justify-between gap-3">
                  <div className="min-w-0 text-xs text-[var(--wp-muted)] font-mono-tabular truncate">
                    <span className="truncate">{item.bookTitle}</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span>Page {item.pageNumber}</span>
                  </div>

                  {canOpenBook && (
                    <button
                      type="button"
                      onClick={() => onOpenBookAtPage(item.bookId, item.pageNumber)}
                      aria-label={`Open ${item.bookTitle} at Page ${item.pageNumber}`}
                      className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-[var(--wp-accent)] hover:bg-[var(--wp-accent-soft)] inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Open Page</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
