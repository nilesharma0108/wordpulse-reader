/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HomeShell } from './components/HomeShell';
import { LibraryView } from './components/LibraryView';
import { StatsView } from './components/StatsView';
import { VocabularyView } from './components/VocabularyView';
import { ReaderView } from './components/ReaderView';
import { PagePickerModal } from './components/PagePickerModal';
import { CloudSyncModal } from './components/CloudSyncModal';
import type { CloudSyncBusyState, CloudSyncController } from './components/CloudSyncSection';
import { extractPdfFromFile, type PdfExtractionProgress } from './lib/pdfBrowser';
import { getFirstWordIndexForPage, getPageForWordIndex } from './lib/pdfExtraction';
import { createSampleBooks } from './lib/sampleBooks';
import {
  deleteBookRecord,
  hasSeededLibrary,
  loadAllBooks,
  loadReaderSettings,
  loadSettingsUpdatedAt,
  markLibrarySeeded,
  replaceAllBooks,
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
import { createBackupPayload, mergeBackupWithLocal } from './lib/backupMerge';
import {
  clearInMemoryAccessToken,
  getInMemoryAccessToken,
  initGoogleAuthListener,
  isGoogleAuthConfigured,
  signInWithGoogle,
  signOutFromGoogle,
  type GoogleAccountInfo,
} from './lib/googleAuth';
import {
  DriveAuthExpiredError,
  DriveOfflineError,
  downloadBackupFromDrive,
  loadCloudSyncMeta,
  saveCloudSyncMeta,
  uploadBackupToDrive,
  type CloudSyncMeta,
} from './lib/driveSync';
import type {
  BookRecord,
  HomeTab,
  ReaderSettings,
  ReaderTheme,
  ReadingStatsStore,
  SavedWord,
} from './lib/types';

const AUTO_BACKUP_DEBOUNCE_MS = 8_000;

export default function App() {
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [homeTab, setHomeTab] = useState<HomeTab>('library');
  const [activeBookId, setActiveBookId] = useState<string | null>(null);
  const [libraryPagePickerBook, setLibraryPagePickerBook] = useState<BookRecord | null>(null);
  const [isCloudSyncModalOpen, setIsCloudSyncModalOpen] = useState(false);

  const [settings, setSettings] = useState<ReaderSettings>(() => loadReaderSettings());
  const settingsUpdatedAtRef = useRef<number>(loadSettingsUpdatedAt());
  const [readingStats, setReadingStats] = useState<ReadingStatsStore>(() => loadReadingStats());
  const [savedWords, setSavedWords] = useState<SavedWord[]>(() => loadSavedWords());

  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<PdfExtractionProgress | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [recentlyDeletedBook, setRecentlyDeletedBook] = useState<BookRecord | null>(null);
  const [recentlyDeletedWord, setRecentlyDeletedWord] = useState<SavedWord | null>(null);

  // Optional Google Drive Cloud Sync state
  const [googleAccount, setGoogleAccount] = useState<GoogleAccountInfo | null>(null);
  const [cloudSyncMeta, setCloudSyncMeta] = useState<CloudSyncMeta>(() => loadCloudSyncMeta());
  const [syncBusy, setSyncBusy] = useState<CloudSyncBusyState>(null);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const autoBackupTimerRef = useRef<number | null>(null);
  const isBackgroundSyncRunningRef = useRef(false);

  // Keep latest local state ref for safe debounced background backups
  const latestLocalRef = useRef({
    books,
    settings,
    readingStats,
    savedWords,
    googleAccount,
    cloudSyncMeta,
  });
  latestLocalRef.current = {
    books,
    settings,
    readingStats,
    savedWords,
    googleAccount,
    cloudSyncMeta,
  };

  // Sync theme attribute to <html>
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  // Listen to Firebase auth state when running in preview auth mode
  useEffect(() => {
    const unsubscribe = initGoogleAuthListener((account) => {
      setGoogleAccount(account);
    });
    return unsubscribe;
  }, []);

  // Clear pending auto-backup timer on unmount
  useEffect(() => {
    return () => {
      if (autoBackupTimerRef.current !== null) {
        window.clearTimeout(autoBackupTimerRef.current);
      }
    };
  }, []);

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

  const scheduleAutoBackup = useCallback(() => {
    const { googleAccount: acct, cloudSyncMeta: meta } = latestLocalRef.current;
    if (!acct || !meta.autoBackupEnabled) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (!getInMemoryAccessToken()) return;

    if (autoBackupTimerRef.current !== null) {
      window.clearTimeout(autoBackupTimerRef.current);
    }

    autoBackupTimerRef.current = window.setTimeout(async () => {
      autoBackupTimerRef.current = null;
      if (isBackgroundSyncRunningRef.current) return;

      const current = latestLocalRef.current;
      if (!current.googleAccount || !current.cloudSyncMeta.autoBackupEnabled) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      const token = getInMemoryAccessToken();
      if (!token) return;

      isBackgroundSyncRunningRef.current = true;
      try {
        const payload = createBackupPayload({
          books: current.books,
          settings: current.settings,
          settingsUpdatedAt: settingsUpdatedAtRef.current,
          stats: current.readingStats,
          savedWords: current.savedWords,
        });
        const uploaded = await uploadBackupToDrive(token, payload);
        setCloudSyncMeta((prev) => {
          const next: CloudSyncMeta = {
            ...prev,
            lastSyncedAt: uploaded.syncedAt,
            lastBackupSizeBytes: uploaded.sizeBytes,
          };
          saveCloudSyncMeta(next);
          return next;
        });
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) {
          clearInMemoryAccessToken();
          setGoogleAccount(null);
          setSyncError('Your Google session expired. Sign in again to resume automatic backup.');
        }
        // Offline or transient network errors fail silently in background so offline reading is uninterrupted
      } finally {
        isBackgroundSyncRunningRef.current = false;
      }
    }, AUTO_BACKUP_DEBOUNCE_MS);
  }, []);

  const handleGoogleSignIn = useCallback(async () => {
    setSyncError(null);
    setSyncStatus(null);
    setSyncBusy('signing-in');
    try {
      const { account } = await signInWithGoogle();
      setGoogleAccount(account);
      setSyncStatus(`Signed in as ${account.email}. You can now back up or restore your library.`);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setSyncBusy(null);
    }
  }, []);

  const handleGoogleSignOut = useCallback(async () => {
    if (autoBackupTimerRef.current !== null) {
      window.clearTimeout(autoBackupTimerRef.current);
      autoBackupTimerRef.current = null;
    }
    setSyncError(null);
    setSyncStatus(null);
    await signOutFromGoogle();
    setGoogleAccount(null);
    setSyncStatus('Signed out of Google. Your books and progress remain saved locally on this device.');
  }, []);

  const handleBackupNow = useCallback(async () => {
    setSyncError(null);
    setSyncStatus(null);

    const token = getInMemoryAccessToken();
    if (!token) {
      clearInMemoryAccessToken();
      setGoogleAccount(null);
      setSyncError('Your Google Drive session expired. Please sign in again to back up.');
      return;
    }

    setSyncBusy('backing-up');
    try {
      const current = latestLocalRef.current;
      const payload = createBackupPayload({
        books: current.books,
        settings: current.settings,
        settingsUpdatedAt: settingsUpdatedAtRef.current,
        stats: current.readingStats,
        savedWords: current.savedWords,
      });

      const uploaded = await uploadBackupToDrive(token, payload);
      setCloudSyncMeta((prev) => {
        const next: CloudSyncMeta = {
          ...prev,
          lastSyncedAt: uploaded.syncedAt,
          lastBackupSizeBytes: uploaded.sizeBytes,
        };
        saveCloudSyncMeta(next);
        return next;
      });

      setSyncStatus(
        `Backed up ${current.books.length} ${current.books.length === 1 ? 'book' : 'books'} and ${current.savedWords.length} saved ${current.savedWords.length === 1 ? 'word' : 'words'} to Google Drive.`,
      );
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        clearInMemoryAccessToken();
        setGoogleAccount(null);
        setSyncError(err.message);
      } else if (err instanceof DriveOfflineError) {
        setSyncError(err.message);
      } else {
        setSyncError(err instanceof Error ? err.message : 'Backup to Google Drive failed.');
      }
    } finally {
      setSyncBusy(null);
    }
  }, []);

  const handleRestoreFromDrive = useCallback(async () => {
    setSyncError(null);
    setSyncStatus(null);

    const token = getInMemoryAccessToken();
    if (!token) {
      clearInMemoryAccessToken();
      setGoogleAccount(null);
      setSyncError('Your Google Drive session expired. Please sign in again to restore.');
      return;
    }

    setSyncBusy('restoring');
    try {
      const downloaded = await downloadBackupFromDrive(token);
      if (!downloaded) {
        setSyncStatus('No backup file was found in Google Drive yet. Tap "Backup Now" to create your first backup.');
        return;
      }

      const current = latestLocalRef.current;
      const merged = mergeBackupWithLocal(
        {
          books: current.books,
          settings: current.settings,
          settingsUpdatedAt: settingsUpdatedAtRef.current,
          stats: current.readingStats,
          savedWords: current.savedWords,
        },
        downloaded.backup,
      );

      await replaceAllBooks(merged.books);
      markLibrarySeeded();

      settingsUpdatedAtRef.current = merged.settingsUpdatedAt;
      saveReaderSettings(merged.settings, merged.settingsUpdatedAt);
      saveReadingStats(merged.stats);
      saveSavedWords(merged.savedWords);

      setBooks(merged.books);
      setSettings(merged.settings);
      setReadingStats(merged.stats);
      setSavedWords(merged.savedWords);

      setCloudSyncMeta((prev) => {
        const next: CloudSyncMeta = {
          ...prev,
          lastSyncedAt: Date.now(),
          lastBackupSizeBytes: downloaded.sizeBytes ?? prev.lastBackupSizeBytes,
        };
        saveCloudSyncMeta(next);
        return next;
      });

      const parts: string[] = [];
      if (merged.summary.booksAdded > 0) {
        parts.push(
          `${merged.summary.booksAdded} ${merged.summary.booksAdded === 1 ? 'book' : 'books'} added`,
        );
      }
      if (merged.summary.booksUpdated > 0) {
        parts.push(
          `${merged.summary.booksUpdated} reading ${merged.summary.booksUpdated === 1 ? 'position' : 'positions'} updated`,
        );
      }
      if (merged.summary.wordsAdded > 0 || merged.summary.wordsUpdated > 0) {
        const totalWordsChanged = merged.summary.wordsAdded + merged.summary.wordsUpdated;
        parts.push(
          `${totalWordsChanged} vocabulary ${totalWordsChanged === 1 ? 'word' : 'words'} synced`,
        );
      }
      if (merged.summary.settingsRestored) {
        parts.push('reader preferences updated');
      }

      setSyncStatus(
        parts.length > 0
          ? `Restore complete: ${parts.join(', ')}.`
          : 'Your device is already up to date with your Google Drive backup.',
      );
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        clearInMemoryAccessToken();
        setGoogleAccount(null);
        setSyncError(err.message);
      } else if (err instanceof DriveOfflineError) {
        setSyncError(err.message);
      } else {
        setSyncError(err instanceof Error ? err.message : 'Restore from Google Drive failed.');
      }
    } finally {
      setSyncBusy(null);
    }
  }, []);

  const handleSetAutoBackup = useCallback(
    (enabled: boolean) => {
      setSyncError(null);
      setCloudSyncMeta((prev) => {
        const next: CloudSyncMeta = { ...prev, autoBackupEnabled: enabled };
        saveCloudSyncMeta(next);
        return next;
      });
      if (!enabled && autoBackupTimerRef.current !== null) {
        window.clearTimeout(autoBackupTimerRef.current);
        autoBackupTimerRef.current = null;
      }
      setSyncStatus(
        enabled
          ? 'Automatic background backup enabled.'
          : 'Automatic background backup turned off.',
      );
    },
    [],
  );

  const handleUpdateSettings = useCallback((patch: Partial<ReaderSettings>) => {
    const now = Date.now();
    settingsUpdatedAtRef.current = now;
    setSettings((prev) => {
      const next: ReaderSettings = { ...prev, ...patch };
      if (next.speedRampStartWpm > next.wpm) {
        next.speedRampStartWpm = next.wpm;
      }
      saveReaderSettings(next, now);
      return next;
    });
  }, []);

  const handleChangeTheme = useCallback(
    (theme: ReaderTheme) => {
      handleUpdateSettings({ theme });
    },
    [handleUpdateSettings],
  );

  const handleImportFile = useCallback(
    async (file: File) => {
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
        scheduleAutoBackup();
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
    },
    [scheduleAutoBackup],
  );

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

  const handleRecordReadingSession = useCallback(
    (delta: SessionDelta) => {
      setReadingStats((prev) => {
        const next = recordReadingSession(prev, delta);
        saveReadingStats(next);
        return next;
      });
      scheduleAutoBackup();
    },
    [scheduleAutoBackup],
  );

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
      scheduleAutoBackup();
    },
    [scheduleAutoBackup],
  );

  const handleEditWord = useCallback(
    (id: string, definition: string) => {
      setSavedWords((prev) => {
        const next = prev.map((item) =>
          item.id === id ? { ...item, definition, updatedAt: Date.now() } : item,
        );
        saveSavedWords(next);
        return next;
      });
      scheduleAutoBackup();
    },
    [scheduleAutoBackup],
  );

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
      scheduleAutoBackup();
    },
    [savedWords, scheduleAutoBackup],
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
    scheduleAutoBackup();
  }, [recentlyDeletedWord, scheduleAutoBackup]);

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
      scheduleAutoBackup();
    },
    [books, activeBookId, scheduleAutoBackup],
  );

  const handleUndoDelete = useCallback(() => {
    if (!recentlyDeletedBook) return;
    const restored = recentlyDeletedBook;
    setRecentlyDeletedBook(null);
    setBooks((prev) => [restored, ...prev]);
    void saveBookRecord(restored);
    scheduleAutoBackup();
  }, [recentlyDeletedBook, scheduleAutoBackup]);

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

  const cloudSyncController: CloudSyncController = useMemo(
    () => ({
      account: googleAccount,
      isConfigured: isGoogleAuthConfigured(),
      meta: cloudSyncMeta,
      busyState: syncBusy,
      statusMessage: syncStatus,
      errorMessage: syncError,
      booksCount: books.length,
      savedWordsCount: savedWords.length,
      onSignIn: handleGoogleSignIn,
      onSignOut: handleGoogleSignOut,
      onBackupNow: handleBackupNow,
      onRestoreFromDrive: handleRestoreFromDrive,
      onSetAutoBackup: handleSetAutoBackup,
      onDismissMessages: () => {
        setSyncStatus(null);
        setSyncError(null);
      },
    }),
    [
      googleAccount,
      cloudSyncMeta,
      syncBusy,
      syncStatus,
      syncError,
      books.length,
      savedWords.length,
      handleGoogleSignIn,
      handleGoogleSignOut,
      handleBackupNow,
      handleRestoreFromDrive,
      handleSetAutoBackup,
    ],
  );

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
        cloudSync={cloudSyncController}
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
            cloudSyncSignedInEmail={googleAccount?.email ?? null}
            onOpenCloudSync={() => setIsCloudSyncModalOpen(true)}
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

      {isCloudSyncModalOpen && (
        <CloudSyncModal
          controller={cloudSyncController}
          onClose={() => setIsCloudSyncModalOpen(false)}
        />
      )}
    </>
  );
}
