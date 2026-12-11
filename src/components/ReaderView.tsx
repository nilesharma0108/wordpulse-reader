import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  SlidersHorizontal,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  RotateCw,
  Minus,
  Plus,
  ChevronDown,
} from 'lucide-react';
import {
  MIN_WPM,
  MAX_WPM,
  WPM_STEP,
  clampWpm,
  splitWordByOrp,
  getDynamicWordFontSize,
  calculateWordDelayMs,
  calculateRampedWpm,
  estimateRemainingSeconds,
  formatTimeRemaining,
  calculateProgressPercent,
} from '../lib/rsvp';
import {
  getAdjacentPageNumber,
  getFirstWordIndexForPage,
  getPageForWordIndex,
} from '../lib/pdfExtraction';
import { cleanLookupWord } from '../lib/vocabulary';
import type { SessionDelta } from '../lib/stats';
import type { BookRecord, ReaderSettings, SavedWord } from '../lib/types';
import { PagePickerModal } from './PagePickerModal';
import { ReaderSettingsModal } from './ReaderSettingsModal';
import { WordLookupSheet } from './WordLookupSheet';
import type { CloudSyncController } from './CloudSyncSection';

interface ReaderViewProps {
  book: BookRecord;
  settings: ReaderSettings;
  savedWords: SavedWord[];
  cloudSync?: CloudSyncController;
  onUpdateSettings: (patch: Partial<ReaderSettings>) => void;
  onSavePosition: (bookId: string, wordIndex: number, pageNumber: number) => void;
  onRecordReadingSession: (delta: SessionDelta) => void;
  onSaveWord: (input: {
    word: string;
    phonetic?: string;
    partOfSpeech?: string;
    definition: string;
    bookId: string;
    bookTitle: string;
    pageNumber: number;
  }) => void;
  onBackToLibrary: () => void;
}

export function ReaderView({
  book,
  settings,
  savedWords,
  cloudSync,
  onUpdateSettings,
  onSavePosition,
  onRecordReadingSession,
  onSaveWord,
  onBackToLibrary,
}: ReaderViewProps) {
  const [wordIndex, setWordIndex] = useState<number>(() =>
    Math.max(0, Math.min(Math.max(0, book.totalWords - 1), book.currentWordIndex)),
  );
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [wordsReadThisPlay, setWordsReadThisPlay] = useState<number>(0);
  const [isPagePickerOpen, setIsPagePickerOpen] = useState<boolean>(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [lookupWord, setLookupWord] = useState<string | null>(null);

  // Active reading session accumulators for accurate Stats persistence
  const sessionWordsRef = useRef<number>(0);
  const sessionWpmSumRef = useRef<number>(0);
  const sessionStartMsRef = useRef<number | null>(null);

  const flushReadingSession = useCallback(
    (completed = false) => {
      const wordsRead = sessionWordsRef.current;
      const wpmSum = sessionWpmSumRef.current;
      const startMs = sessionStartMsRef.current;
      const elapsedSec = startMs !== null ? Math.max(0, (Date.now() - startMs) / 1000) : 0;

      sessionWordsRef.current = 0;
      sessionWpmSumRef.current = 0;
      sessionStartMsRef.current = null;

      if (wordsRead > 0 || elapsedSec >= 0.5 || completed) {
        onRecordReadingSession({
          bookId: book.id,
          bookTitle: book.title,
          wordsRead,
          activeSeconds: elapsedSec,
          wpmSumForWords: wpmSum,
          completed,
        });
      }
    },
    [book.id, book.title, onRecordReadingSession],
  );

  // Sync if book ID or externally requested starting position changes
  useEffect(() => {
    const safeIdx = Math.max(0, Math.min(Math.max(0, book.totalWords - 1), book.currentWordIndex));
    setWordIndex(safeIdx);
    setIsPlaying(false);
    setWordsReadThisPlay(0);
    setLookupWord(null);
  }, [book.id, book.currentWordIndex, book.totalWords]);

  const currentPage = useMemo(
    () => getPageForWordIndex(wordIndex, book.pageInfos),
    [wordIndex, book.pageInfos],
  );

  // Keep refs to latest position so unmount/beforeunload always persists exact word & page
  const latestPosRef = useRef({ bookId: book.id, wordIndex, currentPage });
  latestPosRef.current = { bookId: book.id, wordIndex, currentPage };

  const persistNow = useCallback(
    (nextWordIndex: number) => {
      const clamped = Math.max(0, Math.min(Math.max(0, book.totalWords - 1), nextWordIndex));
      const nextPage = getPageForWordIndex(clamped, book.pageInfos);
      onSavePosition(book.id, clamped, nextPage);
    },
    [book.id, book.pageInfos, book.totalWords, onSavePosition],
  );

  // Periodic checkpoint every 10 seconds while playing so stats persist safely
  useEffect(() => {
    if (!isPlaying) return;
    if (sessionStartMsRef.current === null) {
      sessionStartMsRef.current = Date.now();
    }
    const interval = window.setInterval(() => {
      const wordsRead = sessionWordsRef.current;
      const wpmSum = sessionWpmSumRef.current;
      const startMs = sessionStartMsRef.current;
      const now = Date.now();
      const elapsedSec = startMs !== null ? Math.max(0, (now - startMs) / 1000) : 0;

      if (wordsRead > 0 || elapsedSec >= 1) {
        sessionWordsRef.current = 0;
        sessionWpmSumRef.current = 0;
        sessionStartMsRef.current = now;
        onRecordReadingSession({
          bookId: book.id,
          bookTitle: book.title,
          wordsRead,
          activeSeconds: elapsedSec,
          wpmSumForWords: wpmSum,
        });
      }
    }, 10_000);

    return () => window.clearInterval(interval);
  }, [isPlaying, book.id, book.title, onRecordReadingSession]);

  // Auto-save position & flush stats on exit / page unload / unmount
  useEffect(() => {
    const handleBeforeUnload = () => {
      flushReadingSession(false);
      const { bookId, wordIndex: idx, currentPage: pg } = latestPosRef.current;
      onSavePosition(bookId, idx, pg);
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      flushReadingSession(false);
      const { bookId, wordIndex: idx, currentPage: pg } = latestPosRef.current;
      onSavePosition(bookId, idx, pg);
    };
  }, [onSavePosition, flushReadingSession]);

  const effectiveWpm = useMemo(() => {
    if (!settings.speedRampEnabled || !isPlaying) {
      return settings.wpm;
    }
    return calculateRampedWpm(
      wordsReadThisPlay,
      settings.speedRampStartWpm,
      settings.wpm,
      settings.speedRampWords,
    );
  }, [
    settings.speedRampEnabled,
    settings.speedRampStartWpm,
    settings.wpm,
    settings.speedRampWords,
    isPlaying,
    wordsReadThisPlay,
  ]);

  const isAtEnd = wordIndex >= book.totalWords - 1;

  // Main RSVP playback timer (smart pauses + proportional long-word timing + speed ramp aware)
  useEffect(() => {
    if (!isPlaying) return;
    if (wordIndex >= book.totalWords - 1) {
      setIsPlaying(false);
      flushReadingSession(true);
      persistNow(book.totalWords - 1);
      return;
    }

    const currentWord = book.words[wordIndex] ?? '';
    const nextPage = getPageForWordIndex(wordIndex + 1, book.pageInfos);
    const isPageEnd = nextPage !== currentPage;
    const delayMs = calculateWordDelayMs(
      currentWord,
      effectiveWpm,
      settings.smartPauses,
      isPageEnd,
    );

    const timer = window.setTimeout(() => {
      sessionWordsRef.current += 1;
      sessionWpmSumRef.current += effectiveWpm;
      const next = Math.min(book.totalWords - 1, wordIndex + 1);
      setWordIndex(next);
      setWordsReadThisPlay((c) => c + 1);
      if (next >= book.totalWords - 1) {
        setIsPlaying(false);
        flushReadingSession(true);
        persistNow(next);
      }
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [
    isPlaying,
    wordIndex,
    book.words,
    book.totalWords,
    book.pageInfos,
    currentPage,
    effectiveWpm,
    settings.smartPauses,
    persistNow,
    flushReadingSession,
  ]);

  const togglePlayPause = useCallback(() => {
    if (isPlaying) {
      setIsPlaying(false);
      flushReadingSession(false);
      persistNow(latestPosRef.current.wordIndex);
      return;
    }
    setLookupWord(null);
    if (latestPosRef.current.wordIndex >= book.totalWords - 1) {
      setWordIndex(0);
    }
    setWordsReadThisPlay(0);
    sessionStartMsRef.current = Date.now();
    setIsPlaying(true);
  }, [isPlaying, book.totalWords, persistNow, flushReadingSession]);

  const jumpToWord = useCallback(
    (nextIndex: number) => {
      if (isPlaying) {
        flushReadingSession(false);
        sessionStartMsRef.current = Date.now();
      }
      const clamped = Math.max(0, Math.min(Math.max(0, book.totalWords - 1), nextIndex));
      setWordIndex(clamped);
      persistNow(clamped);
    },
    [isPlaying, book.totalWords, persistNow, flushReadingSession],
  );

  const handleJumpToPage = useCallback(
    (targetPage: number) => {
      const targetWordIdx = getFirstWordIndexForPage(targetPage, book.pageInfos, book.totalWords);
      setIsPlaying(false);
      flushReadingSession(false);
      setWordsReadThisPlay(0);
      setWordIndex(targetWordIdx);
      onSavePosition(book.id, targetWordIdx, getPageForWordIndex(targetWordIdx, book.pageInfos));
      setIsPagePickerOpen(false);
    },
    [book.id, book.pageInfos, book.totalWords, onSavePosition, flushReadingSession],
  );

  const prevReadablePage = useMemo(
    () => getAdjacentPageNumber(currentPage, -1, book.pageInfos),
    [currentPage, book.pageInfos],
  );
  const nextReadablePage = useMemo(
    () => getAdjacentPageNumber(currentPage, 1, book.pageInfos),
    [currentPage, book.pageInfos],
  );

  const handlePrevPage = useCallback(() => {
    if (prevReadablePage !== null) {
      handleJumpToPage(prevReadablePage);
    } else {
      handleJumpToPage(1);
    }
  }, [prevReadablePage, handleJumpToPage]);

  const handleNextPage = useCallback(() => {
    if (nextReadablePage !== null) {
      handleJumpToPage(nextReadablePage);
    }
  }, [nextReadablePage, handleJumpToPage]);

  const adjustWpm = useCallback(
    (delta: number) => {
      onUpdateSettings({ wpm: clampWpm(settings.wpm + delta) });
    },
    [onUpdateSettings, settings.wpm],
  );

  const handleExit = useCallback(() => {
    setIsPlaying(false);
    flushReadingSession(false);
    persistNow(latestPosRef.current.wordIndex);
    onBackToLibrary();
  }, [persistNow, flushReadingSession, onBackToLibrary]);

  const openWordLookup = useCallback((rawWord: string) => {
    const cleaned = cleanLookupWord(rawWord);
    if (!cleaned && !rawWord.trim()) return;
    setLookupWord(rawWord);
  }, []);

  // Keyboard shortcuts for desktop ergonomics
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isPagePickerOpen || isSettingsOpen || lookupWord !== null) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === 'ArrowLeft' && e.shiftKey) {
        e.preventDefault();
        handlePrevPage();
      } else if (e.key === 'ArrowRight' && e.shiftKey) {
        e.preventDefault();
        handleNextPage();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        jumpToWord(wordIndex - 10);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        jumpToWord(wordIndex + 10);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        adjustWpm(WPM_STEP);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        adjustWpm(-WPM_STEP);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isPagePickerOpen,
    isSettingsOpen,
    lookupWord,
    togglePlayPause,
    handlePrevPage,
    handleNextPage,
    jumpToWord,
    wordIndex,
    adjustWpm,
  ]);

  const activeWord = book.words[wordIndex] ?? '';
  const orpParts = useMemo(() => splitWordByOrp(activeWord), [activeWord]);
  const dynamicFontSize = useMemo(
    () => getDynamicWordFontSize(activeWord, settings.fontSize),
    [activeWord, settings.fontSize],
  );
  const mobileVwCap = activeWord.length >= 16 ? 6.8 : activeWord.length >= 13 ? 8.2 : 10.5;

  const contextTokens = useMemo(() => {
    const start = Math.max(0, wordIndex - 4);
    const end = Math.min(book.totalWords, wordIndex + 5);
    const items: { index: number; text: string; isCurrent: boolean }[] = [];
    for (let i = start; i < end; i++) {
      items.push({ index: i, text: book.words[i], isCurrent: i === wordIndex });
    }
    return {
      items,
      hasMoreBefore: start > 0,
      hasMoreAfter: end < book.totalWords,
    };
  }, [book.words, book.totalWords, wordIndex]);

  const existingSavedForLookup = useMemo(() => {
    if (!lookupWord) return null;
    const key = cleanLookupWord(lookupWord).toLowerCase();
    if (!key) return null;
    return savedWords.find((w) => w.word.toLowerCase() === key) ?? null;
  }, [lookupWord, savedWords]);

  const progressPct = calculateProgressPercent(wordIndex, book.totalWords);
  const remainingWords = Math.max(0, book.totalWords - 1 - wordIndex);
  const etaLabel = formatTimeRemaining(
    estimateRemainingSeconds(remainingWords, effectiveWpm, settings.smartPauses),
  );

  const isActivelyRamping =
    settings.speedRampEnabled && isPlaying && effectiveWpm < settings.wpm;

  const wordGridStyle: React.CSSProperties = {
    gridTemplateColumns: '1fr auto 1fr',
    fontSize: `clamp(20px, min(${dynamicFontSize}px, ${mobileVwCap}vw), ${dynamicFontSize}px)`,
    lineHeight: 1.2,
  };

  return (
    <div
      className="min-h-dvh flex flex-col bg-[var(--wp-bg)] text-[var(--wp-text)]"
      data-testid="rsvp-reader-screen"
      data-playing={isPlaying ? 'true' : 'false'}
    >
      {/* Minimal Distraction-Free Top Bar */}
      <header
        className={`h-14 px-3 sm:px-6 flex items-center justify-between gap-3 border-b border-[var(--wp-border)] transition-opacity duration-200 ${
          isPlaying ? 'opacity-45 hover:opacity-100 focus-within:opacity-100' : 'opacity-100'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={handleExit}
            aria-label="Back to library"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--wp-muted)] hover:text-[var(--wp-text)] hover:bg-[var(--wp-surface-hover)] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <span className="text-sm font-medium text-[var(--wp-text-secondary)] truncate max-w-[140px] sm:max-w-sm">
            {book.title}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              flushReadingSession(false);
              persistNow(wordIndex);
              setIsPagePickerOpen(true);
            }}
            aria-label={`Page ${currentPage} of ${book.totalPages}, open page selector`}
            className="min-h-[40px] px-3 rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)] hover:bg-[var(--wp-surface-hover)] text-xs sm:text-sm font-mono-tabular font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
          >
            <span>
              Page {currentPage} of {book.totalPages}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-[var(--wp-muted)]" />
          </button>

          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              flushReadingSession(false);
              persistNow(wordIndex);
              setIsSettingsOpen(true);
            }}
            aria-label="Reader customization settings"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--wp-muted)] hover:text-[var(--wp-text)] hover:bg-[var(--wp-surface-hover)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
          >
            <SlidersHorizontal className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main Focal Anchor: Distraction-Free RSVP Stage */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 sm:px-8 py-6">
        <div className="w-full max-w-3xl py-8 sm:py-12 relative flex flex-col items-center justify-center select-none">
          {/* Top Focus Guide Line + Center ORP Vertical Tick */}
          <div className="w-full relative h-4 flex items-center justify-center mb-4 sm:mb-6" aria-hidden="true">
            <div className="w-full h-px" style={{ backgroundColor: 'var(--wp-guide)' }} />
            <div
              className="w-[2px] h-4 absolute top-0 left-1/2 -translate-x-1/2 rounded-full"
              style={{ backgroundColor: 'var(--wp-guide-center)' }}
            />
          </div>

          {/* Single Centered Word with Exact Center-Anchored ORP Highlight */}
          {isPlaying ? (
            <button
              type="button"
              onClick={togglePlayPause}
              aria-label="Pause reading"
              data-testid="rsvp-word-stage"
              className="w-full py-2 rounded-xl focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
            >
              <div
                data-testid="rsvp-active-word"
                aria-live="off"
                className="grid items-baseline w-full min-h-[1.35em] font-medium tracking-tight whitespace-nowrap"
                style={wordGridStyle}
              >
                <span className="text-right justify-self-end whitespace-pre text-[var(--wp-text)]">
                  {orpParts.before}
                </span>
                <span
                  data-testid="rsvp-orp-letter"
                  className="text-center font-semibold"
                  style={{ color: 'var(--wp-accent)' }}
                >
                  {orpParts.orp}
                </span>
                <span className="text-left justify-self-start whitespace-pre text-[var(--wp-text)]">
                  {orpParts.after}
                </span>
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openWordLookup(activeWord)}
              aria-label={`Look up word ${cleanLookupWord(activeWord) || activeWord}`}
              title="Tap to look up definition and save"
              data-testid="rsvp-word-stage"
              className="w-full py-2 rounded-xl hover:bg-[var(--wp-surface)]/60 transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
            >
              <div
                data-testid="rsvp-active-word"
                aria-live="off"
                className="grid items-baseline w-full min-h-[1.35em] font-medium tracking-tight whitespace-nowrap"
                style={wordGridStyle}
              >
                <span className="text-right justify-self-end whitespace-pre text-[var(--wp-text)]">
                  {orpParts.before}
                </span>
                <span
                  data-testid="rsvp-orp-letter"
                  className="text-center font-semibold"
                  style={{ color: 'var(--wp-accent)' }}
                >
                  {orpParts.orp}
                </span>
                <span className="text-left justify-self-start whitespace-pre text-[var(--wp-text)]">
                  {orpParts.after}
                </span>
              </div>
            </button>
          )}

          {/* Bottom Focus Guide Line + Center ORP Vertical Tick */}
          <div className="w-full relative h-4 flex items-center justify-center mt-4 sm:mt-6" aria-hidden="true">
            <div className="w-full h-px" style={{ backgroundColor: 'var(--wp-guide)' }} />
            <div
              className="w-[2px] h-4 absolute bottom-0 left-1/2 -translate-x-1/2 rounded-full"
              style={{ backgroundColor: 'var(--wp-guide-center)' }}
            />
          </div>
        </div>

        {/* Interactive Context Preview Line When Paused / Ramping Status When Playing */}
        <div className="min-h-[56px] mt-1 flex flex-col items-center justify-center max-w-2xl w-full px-2 text-center gap-1.5">
          {isPlaying ? (
            isActivelyRamping ? (
              <p className="text-xs font-mono-tabular text-[var(--wp-muted)]">
                Speed Ramp active · {effectiveWpm} → {settings.wpm} WPM
              </p>
            ) : null
          ) : (
            <>
              <div
                className="flex flex-wrap items-center justify-center gap-x-1 gap-y-0.5 text-xs sm:text-sm text-[var(--wp-muted)]"
                data-testid="rsvp-context-line"
              >
                {contextTokens.hasMoreBefore && <span aria-hidden="true">…</span>}
                {contextTokens.items.map((item) => (
                  <button
                    key={item.index}
                    type="button"
                    onClick={() => openWordLookup(item.text)}
                    aria-label={`Look up ${cleanLookupWord(item.text) || item.text}`}
                    className={`px-1 py-0.5 rounded-md transition-colors hover:bg-[var(--wp-surface-hover)] hover:text-[var(--wp-text)] focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)] ${
                      item.isCurrent
                        ? 'text-[var(--wp-text)] font-semibold underline decoration-[var(--wp-accent)] underline-offset-4'
                        : ''
                    }`}
                  >
                    {item.text}
                  </button>
                ))}
                {contextTokens.hasMoreAfter && <span aria-hidden="true">…</span>}
              </div>

              {isAtEnd ? (
                <div className="flex items-center gap-3 text-xs text-[var(--wp-muted)]">
                  <span>End of book reached</span>
                  <button
                    type="button"
                    onClick={() => jumpToWord(0)}
                    className="font-semibold text-[var(--wp-accent)] hover:underline"
                  >
                    Restart from Page 1
                  </button>
                </div>
              ) : (
                <p className="text-[11px] text-[var(--wp-muted)]">
                  Tap any word above to look up definition &amp; save
                </p>
              )}
            </>
          )}
        </div>
      </main>

      {/* Ergonomic Thumb-Zone Control Deck */}
      <section
        aria-label="Playback and speed controls"
        className={`w-full max-w-2xl mx-auto px-4 sm:px-6 pb-5 sm:pb-6 space-y-4 transition-opacity duration-200 ${
          isPlaying ? 'opacity-65 hover:opacity-100 focus-within:opacity-100' : 'opacity-100'
        }`}
      >
        {/* Word / Page Scrubber */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs font-mono-tabular text-[var(--wp-muted)]">
            <span>
              Word {(wordIndex + 1).toLocaleString()} / {book.totalWords.toLocaleString()}
            </span>
            <span>
              Page {currentPage} of {book.totalPages}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(0, book.totalWords - 1)}
            value={wordIndex}
            onChange={(e) => {
              const idx = Number(e.target.value);
              if (isPlaying) {
                setIsPlaying(false);
                flushReadingSession(false);
              }
              setWordIndex(idx);
            }}
            onMouseUp={() => persistNow(wordIndex)}
            onTouchEnd={() => persistNow(wordIndex)}
            onKeyUp={() => persistNow(wordIndex)}
            aria-label="Word and page scrubber"
            className="wp-slider w-full"
          />
        </div>

        {/* Transport Buttons Row (Prev Page, -10 Words, Play/Pause, +10 Words, Next Page) */}
        <div className="flex items-center justify-center gap-2 sm:gap-4">
          <button
            type="button"
            onClick={handlePrevPage}
            disabled={currentPage <= 1 && wordIndex === 0}
            aria-label="Previous page"
            title="Previous Page (Shift + Left)"
            className="min-h-[48px] min-w-[48px] px-2.5 rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)] hover:bg-[var(--wp-surface-hover)] disabled:opacity-35 inline-flex flex-col items-center justify-center gap-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
          >
            <SkipBack className="w-4 h-4" />
            <span className="text-[10px] font-medium text-[var(--wp-muted)] leading-none">
              Prev Pg
            </span>
          </button>

          <button
            type="button"
            onClick={() => jumpToWord(wordIndex - 10)}
            disabled={wordIndex <= 0}
            aria-label="Rewind 10 words"
            title="Rewind 10 words (Left Arrow)"
            className="min-h-[48px] min-w-[52px] px-2.5 rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)] hover:bg-[var(--wp-surface-hover)] disabled:opacity-35 inline-flex flex-col items-center justify-center gap-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
          >
            <RotateCcw className="w-4 h-4" />
            <span className="text-[10px] font-mono-tabular font-medium text-[var(--wp-muted)] leading-none">
              -10
            </span>
          </button>

          <button
            type="button"
            onClick={togglePlayPause}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            title="Play or Pause (Space)"
            className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[var(--wp-primary-btn)] text-[var(--wp-primary-btn-fg)] hover:bg-[var(--wp-primary-btn-hover)] flex items-center justify-center shadow-md active:scale-95 transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wp-accent)]"
          >
            {isPlaying ? (
              <Pause className="w-6 h-6 fill-current" />
            ) : (
              <Play className="w-6 h-6 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => jumpToWord(wordIndex + 10)}
            disabled={wordIndex >= book.totalWords - 1}
            aria-label="Skip forward 10 words"
            title="Skip forward 10 words (Right Arrow)"
            className="min-h-[48px] min-w-[52px] px-2.5 rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)] hover:bg-[var(--wp-surface-hover)] disabled:opacity-35 inline-flex flex-col items-center justify-center gap-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
          >
            <RotateCw className="w-4 h-4" />
            <span className="text-[10px] font-mono-tabular font-medium text-[var(--wp-muted)] leading-none">
              +10
            </span>
          </button>

          <button
            type="button"
            onClick={handleNextPage}
            disabled={nextReadablePage === null}
            aria-label="Next page"
            title="Next Page (Shift + Right)"
            className="min-h-[48px] min-w-[48px] px-2.5 rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)] hover:bg-[var(--wp-surface-hover)] disabled:opacity-35 inline-flex flex-col items-center justify-center gap-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
          >
            <SkipForward className="w-4 h-4" />
            <span className="text-[10px] font-medium text-[var(--wp-muted)] leading-none">
              Next Pg
            </span>
          </button>
        </div>

        {/* WPM Speed Control Strip (120–500 WPM hard cap) */}
        <div className="p-3.5 sm:p-4 rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <div className="flex items-baseline gap-2 shrink-0 whitespace-nowrap">
              <span
                data-testid="wpm-readout"
                className="text-base sm:text-lg font-mono-tabular font-semibold text-[var(--wp-text)] whitespace-nowrap"
              >
                {isActivelyRamping ? `${effectiveWpm} → ${settings.wpm}` : settings.wpm} WPM
              </span>
              <span className="text-xs text-[var(--wp-muted)] whitespace-nowrap">
                (max {MAX_WPM})
              </span>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 text-xs shrink-0">
              <button
                type="button"
                onClick={() => onUpdateSettings({ smartPauses: !settings.smartPauses })}
                aria-pressed={settings.smartPauses}
                className={`min-h-[36px] px-2.5 rounded-lg font-medium whitespace-nowrap shrink-0 transition-colors ${
                  settings.smartPauses
                    ? 'text-[var(--wp-accent)] bg-[var(--wp-accent-soft)]'
                    : 'text-[var(--wp-muted)] hover:text-[var(--wp-text)]'
                }`}
              >
                Smart Pauses {settings.smartPauses ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({ speedRampEnabled: !settings.speedRampEnabled })
                }
                aria-pressed={settings.speedRampEnabled}
                className={`min-h-[36px] px-2.5 rounded-lg font-medium whitespace-nowrap shrink-0 transition-colors ${
                  settings.speedRampEnabled
                    ? 'text-[var(--wp-accent)] bg-[var(--wp-accent-soft)]'
                    : 'text-[var(--wp-muted)] hover:text-[var(--wp-text)]'
                }`}
              >
                Ramp {settings.speedRampEnabled ? 'On' : 'Off'}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => adjustWpm(-WPM_STEP)}
              disabled={settings.wpm <= MIN_WPM}
              aria-label="Decrease speed by 10 WPM"
              className="min-h-[44px] min-w-[52px] px-2.5 rounded-xl border border-[var(--wp-border)] hover:bg-[var(--wp-surface-hover)] disabled:opacity-35 text-xs font-mono-tabular font-semibold inline-flex items-center justify-center gap-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
            >
              <Minus className="w-3.5 h-3.5" />
              <span>10</span>
            </button>

            <input
              type="range"
              min={MIN_WPM}
              max={MAX_WPM}
              step={WPM_STEP}
              value={settings.wpm}
              onChange={(e) => onUpdateSettings({ wpm: clampWpm(Number(e.target.value)) })}
              aria-label="Reading speed in words per minute"
              className="wp-slider flex-1"
            />

            <button
              type="button"
              onClick={() => adjustWpm(WPM_STEP)}
              disabled={settings.wpm >= MAX_WPM}
              aria-label="Increase speed by 10 WPM"
              className="min-h-[44px] min-w-[52px] px-2.5 rounded-xl border border-[var(--wp-border)] hover:bg-[var(--wp-surface-hover)] disabled:opacity-35 text-xs font-mono-tabular font-semibold inline-flex items-center justify-center gap-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>10</span>
            </button>
          </div>
        </div>
      </section>

      {/* Optional Bottom Progress Bar */}
      {settings.showProgressBar && (
        <footer
          data-testid="bottom-progress-bar"
          className="relative border-t border-[var(--wp-border)] bg-[var(--wp-bg-subtle)]"
        >
          <div className="h-[2px] w-full bg-[var(--wp-track)]">
            <div
              className="h-full transition-all duration-150"
              style={{
                backgroundColor: 'var(--wp-accent)',
                width: `${progressPct}%`,
              }}
            />
          </div>
          <div className="max-w-4xl mx-auto px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 text-xs font-mono-tabular text-[var(--wp-muted)]">
            <div className="flex items-center gap-2 truncate">
              <span className="text-[var(--wp-text-secondary)] font-medium">
                Page {currentPage} / {book.totalPages}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {(wordIndex + 1).toLocaleString()} / {book.totalWords.toLocaleString()} words
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span>{etaLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="text-[var(--wp-text)] font-medium">{progressPct}%</span>
            </div>
          </div>
        </footer>
      )}

      {/* Go to Page Modal */}
      {isPagePickerOpen && (
        <PagePickerModal
          book={book}
          currentPage={currentPage}
          onSelectPage={handleJumpToPage}
          onClose={() => setIsPagePickerOpen(false)}
        />
      )}

      {/* Reader Customization Sheet */}
      {isSettingsOpen && (
        <ReaderSettingsModal
          settings={settings}
          onUpdate={onUpdateSettings}
          onClose={() => setIsSettingsOpen(false)}
          cloudSync={cloudSync}
        />
      )}

      {/* Word Lookup & Save Bottom Sheet */}
      {lookupWord !== null && (
        <WordLookupSheet
          rawWord={lookupWord}
          bookId={book.id}
          bookTitle={book.title}
          pageNumber={currentPage}
          existingSavedWord={existingSavedForLookup}
          onSaveWord={onSaveWord}
          onClose={() => setLookupWord(null)}
        />
      )}
    </div>
  );
}
