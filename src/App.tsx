/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { HomeShell } from './components/HomeShell';
import { LibraryView } from './components/LibraryView';
import { StatsView } from './components/StatsView';
import { VocabularyView } from './components/VocabularyView';
import { ReaderView } from './components/ReaderView';
import { PagePickerModal } from './components/PagePickerModal';
import { extractPdfFromFile, type PdfExtractionProgress } from './lib/pdfBrowser';
import { getFirstWordIndexForPage, getPageForWordIndex } from './lib/pdfExtraction';
import { createSampleBooks } from './lib/sampleBooks';
import {
  deleteBookRecord,
  hasSeededLibrary,
  loadAllBooks,
  loadReaderSettings,
  markLibrarySeeded,
  saveBookRecord,
  saveReaderSettings,
} from './lib/storage';
import {
  loadReadingStats,
  recordReadingSession,
  saveReadingStats,
  type SessionDelta,
} from './lib/stats';
import { loadSavedWords, saveSavedWords, upsertSavedWord } from './lib/vocabulary';
import type {
  BookRecord,
  HomeTab,
  ReaderSettings,
  ReaderTheme,
  ReadingStatsStore,
  SavedWord,
} from './lib/types';

export default function App() {
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [homeTab, setHomeTab] = useState<HomeTab>('library');
  const [activeBookId, setActiveBookId] = useState<string | null>(null);
  const [libraryPagePickerBook, setLibraryPagePickerBook] = useState<BookRecord | null>(null);

  const [settings, setSettings] = useState<ReaderSettings>(() => loadReaderSettings());
  const [readingStats, setReadingStats] = useState<ReadingStatsStore>(() => loadReadingStats());
  const [savedWords, setSavedWords] = useState<SavedWord[]>(() => loadSavedWords());

  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<PdfExtractionProgress | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [recentlyDeletedBook, setRecentlyDeletedBook] = useState<BookRecord | null>(null);
  const [recentlyDeletedWord, setRecentlyDeletedWord] = useState<SavedWord | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync theme attribute to <html>
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  // Initial library load from local IndexedDB (seed sample books on first launch)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let stored = await loadAllBooks();
      if (stored.length === 0 && !hasSeededLibrary()) {
        const samples = createSampleBooks();
        for (const sample of samples) {
          await saveBookRecord(sample);
        }
        markLibrarySeeded();
        stored = samples;
      }
      if (!cancelled) {
        setBooks(stored);
        setIsLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleUpdateSettings = useCallback((patch: Partial<ReaderSettings>) => {
    setSettings((prev) => {
      const next: ReaderSettings = { ...prev, ...patch };
      if (next.speedRampStartWpm > next.wpm) {
        next.speedRampStartWpm = next.wpm;
      }
      saveReaderSettings(next);
      return next;
    });
  }, []);

  const handleChangeTheme = useCallback(
    (theme: ReaderTheme) => {
      handleUpdateSettings({ theme });
    },
    [handleUpdateSettings],
  );

  const handleImportFile = useCallback(async (file: File) => {
    setImportError(null);
    setHomeTab('library');
    setIsImporting(true);
    setImportProgress(null);

    try {
      const extracted = await extractPdfFromFile(file, (progress) => {
        setImportProgress(progress);
      });

      const newBook: BookRecord = {
        id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        title: extracted.title,
        fileName: file.name,
        fileSize: file.size,
        totalPages: extracted.totalPages,
        totalWords: extracted.totalWords,
        words: extracted.words,
        pageInfos: extracted.pageInfos,
        currentWordIndex: 0,
        currentPage: 1,
        lastReadAt: null,
        addedAt: Date.now(),
      };

      await saveBookRecord(newBook);
      setBooks((prev) => [newBook, ...prev]);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Could not extract text from this PDF file.';
      setImportError(message);
    } finally {
      setIsImporting(false);
      setImportProgress(null);
    }
  }, []);

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleImportFile(file);
    }
    e.target.value = '';
  };

  const handleTriggerImport = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleSavePosition = useCallback(
    (bookId: string, wordIndex: number, pageNumber: number) => {
      const timestamp = Date.now();
      setBooks((prev) => {
        const index = prev.findIndex((b) => b.id === bookId);
        if (index === -1) return prev;
        const target = prev[index];
        const updated: BookRecord = {
          ...target,
          currentWordIndex: wordIndex,
          currentPage: pageNumber,
          lastReadAt: timestamp,
        };
        void saveBookRecord(updated);
        return [updated, ...prev.filter((b) => b.id !== bookId)];
      });
    },
    [],
  );

  const handleRecordReadingSession = useCallback((delta: SessionDelta) => {
    setReadingStats((prev) => {
      const next = recordReadingSession(prev, delta);
      saveReadingStats(next);
      return next;
    });
  }, []);

  const handleSaveWord = useCallback(
    (input: {
      word: string;
      phonetic?: string;
      partOfSpeech?: string;
      definition: string;
      bookId: string;
      bookTitle: string;
      pageNumber: number;
    }) => {
      setSavedWords((prev) => {
        const next = upsertSavedWord(prev, input);
        saveSavedWords(next);
        return next;
      });
    },
    [],
  );

  const handleEditWord = useCallback((id: string, definition: string) => {
    setSavedWords((prev) => {
      const next = prev.map((item) =>
        item.id === id ? { ...item, definition, updatedAt: Date.now() } : item,
      );
      saveSavedWords(next);
      return next;
    });
  }, []);

  const handleDeleteWord = useCallback(
    (id: string) => {
      const target = savedWords.find((w) => w.id === id);
      if (!target) return;
      setRecentlyDeletedWord(target);
      setSavedWords((prev) => {
        const next = prev.filter((w) => w.id !== id);
        saveSavedWords(next);
        return next;
      });
    },
    [savedWords],
  );

  const handleUndoDeleteWord = useCallback(() => {
    if (!recentlyDeletedWord) return;
    const restored = recentlyDeletedWord;
    setRecentlyDeletedWord(null);
    setSavedWords((prev) => {
      const next = [restored, ...prev];
      saveSavedWords(next);
      return next;
    });
  }, [recentlyDeletedWord]);

  const handleOpenBook = useCallback(
    (bookId: string, startPage?: number) => {
      if (typeof startPage === 'number') {
        const target = books.find((b) => b.id === bookId);
        if (target) {
          const wordIdx = getFirstWordIndexForPage(startPage, target.pageInfos, target.totalWords);
          const resolvedPage = getPageForWordIndex(wordIdx, target.pageInfos);
          handleSavePosition(bookId, wordIdx, resolvedPage);
        }
      }
      setLibraryPagePickerBook(null);
      setActiveBookId(bookId);
    },
    [books, handleSavePosition],
  );

  const handleDeleteBook = useCallback(
    (bookId: string) => {
      const target = books.find((b) => b.id === bookId);
      if (!target) return;
      setRecentlyDeletedBook(target);
      setBooks((prev) => prev.filter((b) => b.id !== bookId));
      if (activeBookId === bookId) {
        setActiveBookId(null);
      }
      void deleteBookRecord(bookId);
    },
    [books, activeBookId],
  );

  const handleUndoDelete = useCallback(() => {
    if (!recentlyDeletedBook) return;
    const restored = recentlyDeletedBook;
    setRecentlyDeletedBook(null);
    setBooks((prev) => [restored, ...prev]);
    void saveBookRecord(restored);
  }, [recentlyDeletedBook]);

  const handleRestoreSamples = useCallback(async () => {
    const samples = createSampleBooks();
    for (const s of samples) {
      await saveBookRecord(s);
    }
    setBooks((prev) => {
      const existingIds = new Set(prev.map((b) => b.id));
      const fresh = samples.filter((s) => !existingIds.has(s.id));
      return [...fresh, ...prev];
    });
  }, []);

  if (!isLoaded) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-[var(--wp-bg)] text-[var(--wp-muted)] text-sm">
        Loading local library…
      </div>
    );
  }

  const activeBook = activeBookId ? books.find((b) => b.id === activeBookId) ?? null : null;

  if (activeBook) {
    return (
      <ReaderView
        book={activeBook}
        settings={settings}
        savedWords={savedWords}
        onUpdateSettings={handleUpdateSettings}
        onSavePosition={handleSavePosition}
        onRecordReadingSession={handleRecordReadingSession}
        onSaveWord={handleSaveWord}
        onBackToLibrary={() => setActiveBookId(null)}
      />
    );
  }

  return (
    <>
      {/* Single hidden file input for PDF import across all home views */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        onChange={handleFileInputChange}
        className="sr-only"
        aria-label="Import PDF file"
        data-testid="pdf-file-input"
      />

      <HomeShell
        activeTab={homeTab}
        savedWordCount={savedWords.length}
        isImporting={isImporting}
        onSelectTab={setHomeTab}
        onTriggerImport={handleTriggerImport}
        onImportFile={handleImportFile}
      >
        {homeTab === 'library' && (
          <LibraryView
            books={books}
            settings={settings}
            isImporting={isImporting}
            importProgress={importProgress}
            importError={importError}
            recentlyDeletedBook={recentlyDeletedBook}
            onDismissError={() => setImportError(null)}
            onTriggerImport={handleTriggerImport}
            onOpenBook={handleOpenBook}
            onOpenPagePickerForBook={(book) => setLibraryPagePickerBook(book)}
            onDeleteBook={handleDeleteBook}
            onUndoDelete={handleUndoDelete}
            onRestoreSamples={handleRestoreSamples}
            onChangeTheme={handleChangeTheme}
          />
        )}

        {homeTab === 'stats' && (
          <StatsView
            books={books}
            stats={readingStats}
            onOpenBook={(bookId) => handleOpenBook(bookId)}
          />
        )}

        {homeTab === 'vocabulary' && (
          <VocabularyView
            savedWords={savedWords}
            books={books}
            recentlyDeletedWord={recentlyDeletedWord}
            onEditWord={handleEditWord}
            onDeleteWord={handleDeleteWord}
            onUndoDeleteWord={handleUndoDeleteWord}
            onOpenBookAtPage={(bookId, pageNumber) => handleOpenBook(bookId, pageNumber)}
          />
        )}
      </HomeShell>

      {libraryPagePickerBook && (
        <PagePickerModal
          book={libraryPagePickerBook}
          currentPage={libraryPagePickerBook.currentPage}
          onSelectPage={(pageNumber) => handleOpenBook(libraryPagePickerBook.id, pageNumber)}
          onClose={() => setLibraryPagePickerBook(null)}
        />
      )}
    </>
  );
}
