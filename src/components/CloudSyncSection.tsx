import React, { useState } from 'react';
import {
  Cloud,
  CloudUpload,
  CloudDownload,
  LogOut,
  AlertCircle,
  CheckCircle2,
  Loader2,
  X,
} from 'lucide-react';
import { BACKUP_FILENAME } from '../lib/backupMerge';
import type { CloudSyncMeta } from '../lib/driveSync';
import type { GoogleAccountInfo } from '../lib/googleAuth';
import { formatFileSize } from '../lib/rsvp';

export type CloudSyncBusyState = 'signing-in' | 'backing-up' | 'restoring' | null;

export interface CloudSyncController {
  account: GoogleAccountInfo | null;
  isConfigured: boolean;
  meta: CloudSyncMeta;
  busyState: CloudSyncBusyState;
  statusMessage: string | null;
  errorMessage: string | null;
  booksCount: number;
  savedWordsCount: number;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onBackupNow: () => Promise<void>;
  onRestoreFromDrive: () => Promise<void>;
  onSetAutoBackup: (enabled: boolean) => void;
  onDismissMessages: () => void;
}

type PendingConfirmation = 'backup' | 'restore' | 'enable-auto-backup' | null;

function formatLastSynced(timestamp: number | null): string {
  if (!timestamp) return 'Never backed up';
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleString();
  }
}

function GoogleMarkIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        fill="#4285F4"
        d="M17.64 9.2045c0-.6381-.0573-1.2518-.1636-1.8409H9v3.4814h4.8436c-.2086 1.125-.8427 2.0782-1.7959 2.7164v2.2581h2.9087c1.7018-1.5668 2.6836-3.874 2.6836-6.615z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.4673-.806 5.9564-2.1805l-2.9087-2.2581c-.8059.54-1.8368.859-3.0477.859-2.344 0-4.3282-1.5831-5.036-3.7104H.9574v2.3318C2.4382 15.9832 5.4818 18 9 18z"
      />
      <path
        fill="#FBBC05"
        d="M3.964 10.71c-.18-.54-.2822-1.1168-.2822-1.71s.1023-1.17.2823-1.71V4.9582H.9573A8.9965 8.9965 0 0 0 0 9c0 1.4523.3477 2.8268.9573 4.0418L3.964 10.71z"
      />
      <path
        fill="#EA4335"
        d="M9 3.5795c1.3214 0 2.5077.4541 3.4405 1.346l2.5813-2.5814C13.4632.8918 11.426 0 9 0 5.4818 0 2.4382 2.0168.9573 4.9582L3.964 7.29C4.6718 5.1627 6.6559 3.5795 9 3.5795z"
      />
    </svg>
  );
}

interface CloudSyncSectionProps {
  controller: CloudSyncController;
  headingId?: string;
  showHeading?: boolean;
}

export function CloudSyncSection({
  controller,
  headingId = 'cloud-sync-section-label',
  showHeading = true,
}: CloudSyncSectionProps) {
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation>(null);
  const {
    account,
    isConfigured,
    meta,
    busyState,
    statusMessage,
    errorMessage,
    booksCount,
    savedWordsCount,
    onSignIn,
    onSignOut,
    onBackupNow,
    onRestoreFromDrive,
    onSetAutoBackup,
    onDismissMessages,
  } = controller;

  const isBusy = busyState !== null;

  const handleConfirmAction = async () => {
    const action = pendingConfirm;
    setPendingConfirm(null);
    if (action === 'backup') {
      await onBackupNow();
    } else if (action === 'restore') {
      await onRestoreFromDrive();
    } else if (action === 'enable-auto-backup') {
      onSetAutoBackup(true);
    }
  };

  const handleAutoBackupSwitch = () => {
    if (meta.autoBackupEnabled) {
      setPendingConfirm(null);
      onSetAutoBackup(false);
    } else {
      setPendingConfirm('enable-auto-backup');
    }
  };

  return (
    <section
      aria-labelledby={showHeading ? headingId : undefined}
      className="space-y-4"
      data-testid="cloud-sync-section"
    >
      {showHeading && (
        <div className="flex items-center justify-between gap-2">
          <h3 id={headingId} className="text-xs font-semibold text-[var(--wp-muted)]">
            Google Drive Cloud Sync
          </h3>
          <span className="text-xs font-mono-tabular text-[var(--wp-muted)]">
            Private app folder
          </span>
        </div>
      )}

      {/* Status & Error Alerts */}
      {errorMessage && (
        <div
          role="alert"
          className="p-3.5 rounded-xl border border-[var(--wp-danger)]/40 bg-[var(--wp-danger-soft)] flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 text-[var(--wp-danger)] shrink-0 mt-0.5" />
            <p className="text-xs sm:text-sm text-[var(--wp-text)] leading-relaxed">
              {errorMessage}
            </p>
          </div>
          <button
            type="button"
            onClick={onDismissMessages}
            aria-label="Dismiss sync error"
            className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-[var(--wp-muted)] hover:text-[var(--wp-text)] shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {statusMessage && !errorMessage && (
        <div
          role="status"
          aria-live="polite"
          className="p-3.5 rounded-xl border border-[var(--wp-border-strong)] bg-[var(--wp-bg)] flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-[var(--wp-accent)] shrink-0 mt-0.5" />
            <p className="text-xs sm:text-sm text-[var(--wp-text)] leading-relaxed">
              {statusMessage}
            </p>
          </div>
          <button
            type="button"
            onClick={onDismissMessages}
            aria-label="Dismiss sync status"
            className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-[var(--wp-muted)] hover:text-[var(--wp-text)] shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Signed-Out State */}
      {!account ? (
        <div className="p-4 rounded-xl border border-[var(--wp-border)] bg-[var(--wp-bg)] space-y-3.5">
          <div className="flex items-start gap-3">
            <Cloud className="w-5 h-5 text-[var(--wp-muted)] shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-medium text-[var(--wp-text)]">
                Optional Google Drive Backup
              </p>
              <p className="text-xs text-[var(--wp-muted)] leading-relaxed">
                Keep your PDF library, reading positions, stats, and vocabulary backed up in a private Drive app folder so data survives uninstalls and syncs across devices. WordPulse continues to work fully offline without signing in.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => void onSignIn()}
              disabled={isBusy}
              data-testid="google-signin-button"
              className="min-h-[44px] px-4 rounded-xl border border-[#dadce0] bg-white text-[#1f1f1f] hover:bg-[#f8f9fa] active:bg-[#f1f3f4] disabled:opacity-50 text-sm font-medium inline-flex items-center justify-center gap-2.5 shadow-xs transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
            >
              {busyState === 'signing-in' ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#4285F4]" />
              ) : (
                <GoogleMarkIcon />
              )}
              <span>
                {busyState === 'signing-in' ? 'Signing in…' : 'Sign in with Google'}
              </span>
            </button>

            {meta.lastSyncedAt && (
              <span className="text-xs font-mono-tabular text-[var(--wp-muted)]">
                Last backup · {formatLastSynced(meta.lastSyncedAt)}
              </span>
            )}
          </div>

          {!isConfigured && (
            <p className="text-[11px] text-[var(--wp-muted)] leading-relaxed pt-1 border-t border-[var(--wp-border)]">
              Set <code className="font-mono-tabular">VITE_GOOGLE_WEB_CLIENT_ID</code> in your{' '}
              <code className="font-mono-tabular">.env</code> file to enable Google Sign-In on standalone web or Android builds (see <code className="font-mono-tabular">README.md</code>).
            </p>
          )}
        </div>
      ) : (
        /* Signed-In State */
        <div className="p-4 rounded-xl border border-[var(--wp-border)] bg-[var(--wp-bg)] space-y-4">
          {/* Account Header */}
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-[var(--wp-muted)]">Signed in with Google</p>
              <p
                className="text-sm font-medium text-[var(--wp-text)] truncate"
                data-testid="google-account-email"
              >
                {account.email}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setPendingConfirm(null);
                void onSignOut();
              }}
              disabled={isBusy}
              className="min-h-[40px] px-3 rounded-xl border border-[var(--wp-border)] hover:bg-[var(--wp-surface-hover)] disabled:opacity-50 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          </div>

          {/* Last Synced Metadata */}
          <div className="text-xs font-mono-tabular text-[var(--wp-muted)] flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>Last synced: {formatLastSynced(meta.lastSyncedAt)}</span>
            {meta.lastBackupSizeBytes !== null && (
              <>
                <span aria-hidden="true">·</span>
                <span>{formatFileSize(meta.lastBackupSizeBytes)}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>{BACKUP_FILENAME}</span>
          </div>

          {/* Backup & Restore Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setPendingConfirm('backup')}
              disabled={isBusy}
              data-testid="cloud-backup-now-btn"
              className="min-h-[44px] px-4 rounded-xl bg-[var(--wp-primary-btn)] text-[var(--wp-primary-btn-fg)] hover:bg-[var(--wp-primary-btn-hover)] disabled:opacity-50 text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
            >
              {busyState === 'backing-up' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CloudUpload className="w-4 h-4" />
              )}
              <span>{busyState === 'backing-up' ? 'Backing up…' : 'Backup Now'}</span>
            </button>

            <button
              type="button"
              onClick={() => setPendingConfirm('restore')}
              disabled={isBusy}
              data-testid="cloud-restore-btn"
              className="min-h-[44px] px-4 rounded-xl border border-[var(--wp-border-strong)] hover:bg-[var(--wp-surface-hover)] disabled:opacity-50 text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
            >
              {busyState === 'restoring' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CloudDownload className="w-4 h-4" />
              )}
              <span>
                {busyState === 'restoring' ? 'Restoring…' : 'Restore from Google Drive'}
              </span>
            </button>
          </div>

          {/* Explicit User Confirmation Card before Mutating Drive or Local Data */}
          {pendingConfirm && (
            <div
              role="alertdialog"
              aria-labelledby="cloud-confirm-heading"
              className="p-3.5 rounded-xl border border-[var(--wp-accent)]/50 bg-[var(--wp-surface)] space-y-3"
              data-testid="cloud-confirm-panel"
            >
              <div className="space-y-1">
                <p id="cloud-confirm-heading" className="text-xs font-semibold text-[var(--wp-text)]">
                  {pendingConfirm === 'backup' && 'Confirm Google Drive Backup'}
                  {pendingConfirm === 'restore' && 'Confirm Restore & Safe Merge'}
                  {pendingConfirm === 'enable-auto-backup' && 'Enable Automatic Background Backup?'}
                </p>
                <p className="text-xs text-[var(--wp-muted)] leading-relaxed">
                  {pendingConfirm === 'backup' &&
                    `Upload ${booksCount} ${booksCount === 1 ? 'book' : 'books'}, ${savedWordsCount} saved ${savedWordsCount === 1 ? 'word' : 'words'}, reading stats, and settings to ${BACKUP_FILENAME} in your private Google Drive app folder? This updates your cloud backup file.`}
                  {pendingConfirm === 'restore' &&
                    `Download ${BACKUP_FILENAME} from your private Google Drive app folder and merge it with this device? Newer reading positions and vocabulary edits are preserved without creating duplicates.`}
                  {pendingConfirm === 'enable-auto-backup' &&
                    `WordPulse will automatically upload updated backups to ${BACKUP_FILENAME} in your private Google Drive app folder shortly after you import or remove a book or finish a reading session.`}
                </p>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingConfirm(null)}
                  className="min-h-[38px] px-3 rounded-lg border border-[var(--wp-border)] hover:bg-[var(--wp-surface-hover)] text-xs font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmAction()}
                  className="min-h-[38px] px-3.5 rounded-lg bg-[var(--wp-primary-btn)] text-[var(--wp-primary-btn-fg)] hover:bg-[var(--wp-primary-btn-hover)] text-xs font-semibold transition-colors"
                >
                  {pendingConfirm === 'backup' && 'Upload Backup'}
                  {pendingConfirm === 'restore' && 'Restore & Merge'}
                  {pendingConfirm === 'enable-auto-backup' && 'Enable Auto-Backup'}
                </button>
              </div>
            </div>
          )}

          {/* Optional Automatic Background Backup Toggle */}
          <div className="pt-3 border-t border-[var(--wp-border)] flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-medium text-[var(--wp-text)]">
                Automatic Background Backup
              </p>
              <p className="text-xs text-[var(--wp-muted)] mt-0.5 leading-relaxed">
                Quietly sync changes a few seconds after importing or deleting a book or finishing a reading session.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={meta.autoBackupEnabled}
              aria-label="Toggle automatic background backup"
              disabled={isBusy}
              onClick={handleAutoBackupSwitch}
              className={`relative shrink-0 w-12 h-7 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)] ${
                meta.autoBackupEnabled ? 'bg-[var(--wp-accent)]' : 'bg-[var(--wp-track)]'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                  meta.autoBackupEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
