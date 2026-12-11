import React, { useEffect, useState } from 'react';
import { X, BookmarkPlus, Check, Loader2, WifiOff } from 'lucide-react';
import {
  cleanLookupWord,
  fetchDictionaryDefinition,
  type DictionaryLookupResult,
} from '../lib/vocabulary';
import type { SavedWord } from '../lib/types';

interface WordLookupSheetProps {
  rawWord: string;
  bookId: string;
  bookTitle: string;
  pageNumber: number;
  existingSavedWord: SavedWord | null;
  onSaveWord: (input: {
    word: string;
    phonetic?: string;
    partOfSpeech?: string;
    definition: string;
    bookId: string;
    bookTitle: string;
    pageNumber: number;
  }) => void;
  onClose: () => void;
}

export function WordLookupSheet({
  rawWord,
  bookId,
  bookTitle,
  pageNumber,
  existingSavedWord,
  onSaveWord,
  onClose,
}: WordLookupSheetProps) {
  const cleanedWord = cleanLookupWord(rawWord) || rawWord.trim();
  const [lookup, setLookup] = useState<DictionaryLookupResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [noteText, setNoteText] = useState<string>(existingSavedWord?.definition ?? '');
  const [selectedDefIdx, setSelectedDefIdx] = useState<number>(0);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState<boolean>(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setLookup(null);
    setSelectedDefIdx(0);
    setJustSaved(false);
    setValidationError(null);

    (async () => {
      try {
        const result = await fetchDictionaryDefinition(cleanedWord, controller.signal);
        if (controller.signal.aborted) return;
        setLookup(result);
        // Pre-fill editable meaning if user doesn't already have a saved note
        if (!existingSavedWord && result.status === 'found' && result.definitions[0]) {
          setNoteText(result.definitions[0].definition);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setLookup({
          status: 'offline',
          word: cleanedWord,
          definitions: [],
          message: 'Could not reach the dictionary service. Enter your own definition or note below.',
        });
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, [cleanedWord, existingSavedWord]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = noteText.trim();
    if (!trimmed) {
      setValidationError('Enter a definition or personal note before saving.');
      return;
    }
    setValidationError(null);
    onSaveWord({
      word: lookup?.word || cleanedWord,
      phonetic: lookup?.phonetic ?? existingSavedWord?.phonetic,
      partOfSpeech:
        lookup?.definitions[selectedDefIdx]?.partOfSpeech ||
        lookup?.partOfSpeech ||
        existingSavedWord?.partOfSpeech,
      definition: trimmed,
      bookId,
      bookTitle,
      pageNumber,
    });
    setJustSaved(true);
  };

  const displayWord = lookup?.word || cleanedWord;
  const displayPhonetic = lookup?.phonetic || existingSavedWord?.phonetic;
  const displayPos =
    lookup?.definitions[selectedDefIdx]?.partOfSpeech ||
    lookup?.partOfSpeech ||
    existingSavedWord?.partOfSpeech;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="word-lookup-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[86dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] text-[var(--wp-text)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        data-testid="word-lookup-sheet"
      >
        {/* Mobile drag affordance */}
        <div className="sm:hidden w-10 h-1 rounded-full bg-[var(--wp-border-strong)] mx-auto mt-3" />

        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[var(--wp-border)]">
          <div className="min-w-0">
            <h2
              id="word-lookup-title"
              className="font-serif-editorial text-xl font-semibold tracking-tight truncate"
            >
              {displayWord}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--wp-muted)]">
              {displayPos && <span className="italic">{displayPos}</span>}
              {displayPos && displayPhonetic && <span aria-hidden="true">·</span>}
              {displayPhonetic && <span className="font-mono-tabular">{displayPhonetic}</span>}
              {(displayPos || displayPhonetic) && <span aria-hidden="true">·</span>}
              <span className="truncate">
                {bookTitle} · Page {pageNumber}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close word lookup"
            className="min-h-[44px] min-w-[44px] -mt-1 -mr-2 flex items-center justify-center rounded-xl text-[var(--wp-muted)] hover:text-[var(--wp-text)] hover:bg-[var(--wp-surface-hover)] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSave} noValidate className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {isLoading ? (
            <div className="py-5 flex items-center gap-2.5 text-sm text-[var(--wp-muted)]">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>Looking up “{cleanedWord}”…</span>
            </div>
          ) : lookup?.status === 'found' ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[var(--wp-muted)]">
                Dictionary Definitions
              </p>
              <div className="space-y-2">
                {lookup.definitions.map((def, idx) => {
                  const isSelected = idx === selectedDefIdx && noteText.trim() === def.definition;
                  return (
                    <button
                      key={`${def.partOfSpeech}-${idx}`}
                      type="button"
                      onClick={() => {
                        setSelectedDefIdx(idx);
                        setNoteText(def.definition);
                        setValidationError(null);
                        setJustSaved(false);
                      }}
                      className={`w-full text-left p-3 rounded-xl border transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)] ${
                        isSelected
                          ? 'border-[var(--wp-accent)] bg-[var(--wp-accent-soft)]'
                          : 'border-[var(--wp-border)] bg-[var(--wp-bg)] hover:border-[var(--wp-border-strong)]'
                      }`}
                    >
                      <p className="text-sm text-[var(--wp-text)] leading-relaxed">
                        {def.partOfSpeech && (
                          <span className="text-xs italic text-[var(--wp-muted)] mr-1.5">
                            ({def.partOfSpeech})
                          </span>
                        )}
                        {def.definition}
                      </p>
                      {def.example && (
                        <p className="text-xs text-[var(--wp-muted)] mt-1 italic">
                          “{def.example}”
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl border border-[var(--wp-border)] bg-[var(--wp-bg)] flex items-start gap-2.5 text-xs sm:text-sm text-[var(--wp-text-secondary)]">
              <WifiOff className="w-4 h-4 text-[var(--wp-muted)] shrink-0 mt-0.5" />
              <span>
                {lookup?.message ??
                  'No dictionary entry found. Type a custom definition or note below.'}
              </span>
            </div>
          )}

          {/* Editable definition / custom note */}
          <div>
            <label
              htmlFor="word-lookup-definition"
              className="block text-xs font-semibold text-[var(--wp-muted)] mb-1.5"
            >
              Definition or Personal Note
            </label>
            <textarea
              id="word-lookup-definition"
              rows={3}
              value={noteText}
              onChange={(e) => {
                setNoteText(e.target.value);
                setJustSaved(false);
                if (validationError) setValidationError(null);
              }}
              placeholder="Write or refine the meaning of this word…"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--wp-border-strong)] bg-[var(--wp-bg)] text-[var(--wp-text)] text-sm leading-relaxed focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)] resize-none"
            />
            {validationError && (
              <p role="alert" className="mt-1.5 text-xs font-medium text-[var(--wp-danger)]">
                {validationError}
              </p>
            )}
          </div>

          {/* Footer actions */}
          <div className="flex items-center justify-between gap-3 pt-1">
            {existingSavedWord ? (
              <span className="text-xs text-[var(--wp-muted)]">
                Already in your collection
              </span>
            ) : (
              <span className="text-xs text-[var(--wp-muted)]">
                Saves locally with book & page
              </span>
            )}

            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-[var(--wp-primary-btn)] text-[var(--wp-primary-btn-fg)] hover:bg-[var(--wp-primary-btn-hover)] text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
            >
              {justSaved ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Saved to Collection</span>
                </>
              ) : (
                <>
                  <BookmarkPlus className="w-4 h-4" />
                  <span>{existingSavedWord ? 'Update Saved Word' : 'Add to Collection'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
