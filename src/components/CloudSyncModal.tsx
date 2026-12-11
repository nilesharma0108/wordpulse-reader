import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { CloudSyncSection, type CloudSyncController } from './CloudSyncSection';

interface CloudSyncModalProps {
  controller: CloudSyncController;
  onClose: () => void;
}

export function CloudSyncModal({ controller, onClose }: CloudSyncModalProps) {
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cloud-sync-modal-title"
      data-testid="cloud-sync-modal"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] text-[var(--wp-text)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1 rounded-full bg-[var(--wp-border-strong)] mx-auto mt-3" />

        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[var(--wp-border)]">
          <h2 id="cloud-sync-modal-title" className="text-base font-semibold">
            Google Drive Cloud Sync
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cloud sync settings"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--wp-muted)] hover:text-[var(--wp-text)] hover:bg-[var(--wp-surface-hover)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5">
          <CloudSyncSection controller={controller} showHeading={false} />
        </div>
      </div>
    </div>
  );
}
