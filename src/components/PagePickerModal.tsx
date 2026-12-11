import React, { useEffect, useRef, useState } from 'react';
import { X, ArrowRight } from 'lucide-react';
import type { BookRecord } from '../lib/types';

interface PagePickerModalProps {
  book: BookRecord;
  currentPage: number;
  onSelectPage: (pageNumber: number) => void;
  onClose: () => void;
}

export function PagePickerModal({
  book,
  currentPage,
  onSelectPage,
  onClose,
}: PagePickerModalProps) {
  const [pageInput, setPageInput] = useState<string>(String(currentPage));
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const activeRowRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    inputRef.current?.select();
    activeRowRef.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, []);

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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = pageInput.trim();
    if (!trimmed) {
      setError(`Enter a page number between 1 and ${book.totalPages}.`);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > book.totalPages) {
      setError(`Page must be a whole number from 1 to ${book.totalPages}.`);
      return;
    }
    setError(null);
    onSelectPage(parsed);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="page-picker-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[85dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] text-[var(--wp-text)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden w-10 h-1 rounded-full bg-[var(--wp-border-strong)] mx-auto mt-3" />

        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[var(--wp-border)]">
          <div className="min-w-0">
            <h2 id="page-picker-title" className="text-base font-semibold truncate">
              Go to Page 1–{book.totalPages}
            </h2>
            <p className="text-xs text-[var(--wp-muted)] truncate mt-0.5">{book.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close page picker"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--wp-muted)] hover:text-[var(--wp-text)] hover:bg-[var(--wp-surface-hover)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Direct page number input */}
        <form onSubmit={handleSubmit} noValidate className="px-5 py-4 border-b border-[var(--wp-border)]">
          <label htmlFor="jump-page-number" className="block text-xs font-medium text-[var(--wp-muted)] mb-2">
            Jump directly to page
          </label>
          <div className="flex items-center gap-2.5">
            <input
              ref={inputRef}
              id="jump-page-number"
              type="number"
              inputMode="numeric"
              min={1}
              max={book.totalPages}
              value={pageInput}
              onChange={(e) => {
                setPageInput(e.target.value);
                if (error) setError(null);
              }}
              placeholder={`1–${book.totalPages}`}
              className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-[var(--wp-border-strong)] bg-[var(--wp-bg)] text-[var(--wp-text)] font-mono-tabular text-sm focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 rounded-xl bg-[var(--wp-primary-btn)] text-[var(--wp-primary-btn-fg)] hover:bg-[var(--wp-primary-btn-hover)] text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
            >
              <span>Jump</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
          {error && (
            <p role="alert" className="mt-2 text-xs text-[var(--wp-danger)] font-medium">
              {error}
            </p>
          )}
        </form>

        {/* Scrollable page list */}
        <div className="flex-1 overflow-y-auto divide-y divide-[var(--wp-border)]">
          {book.pageInfos.map((info) => {
            const isCurrent = info.pageNumber === currentPage;
            return (
              <button
                key={info.pageNumber}
                ref={isCurrent ? activeRowRef : undefined}
                type="button"
                onClick={() => onSelectPage(info.pageNumber)}
                className={`w-full text-left px-5 py-3.5 min-h-[56px] flex items-start justify-between gap-4 transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[var(--wp-accent)] ${
                  isCurrent
                    ? 'bg-[var(--wp-accent-soft)]'
                    : 'hover:bg-[var(--wp-surface-hover)]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-sm">
                    <span
                      className={`font-mono-tabular font-semibold ${
                        isCurrent ? 'text-[var(--wp-accent)]' : 'text-[var(--wp-text)]'
                      }`}
                    >
                      Page {info.pageNumber}
                    </span>
                    <span className="text-[var(--wp-muted)]" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-xs font-mono-tabular text-[var(--wp-muted)]">
                      {info.wordCount.toLocaleString()} {info.wordCount === 1 ? 'word' : 'words'}
                    </span>
                    {isCurrent && (
                      <>
                        <span className="text-[var(--wp-muted)]" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-xs font-medium text-[var(--wp-accent)]">
                          Current
                        </span>
                      </>
                    )}
                  </div>
                  <p className="text-xs text-[var(--wp-text-secondary)] truncate mt-1">
                    {info.preview}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
