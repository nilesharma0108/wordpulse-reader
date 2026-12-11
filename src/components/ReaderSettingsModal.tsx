import React, { useEffect } from 'react';
import { X, Minus, Plus } from 'lucide-react';
import {
  MIN_FONT_SIZE,
  MAX_FONT_SIZE,
  MIN_WPM,
  clampFontSize,
  clampWpm,
  splitWordByOrp,
} from '../lib/rsvp';
import type { ReaderSettings, ReaderTheme } from '../lib/types';
import { CloudSyncSection, type CloudSyncController } from './CloudSyncSection';

interface ReaderSettingsModalProps {
  settings: ReaderSettings;
  onUpdate: (patch: Partial<ReaderSettings>) => void;
  onClose: () => void;
  cloudSync?: CloudSyncController;
}

const THEMES: { id: ReaderTheme; label: string; bg: string; fg: string; accent: string }[] = [
  { id: 'dark', label: 'AMOLED Dark', bg: '#000000', fg: '#f4f4f5', accent: '#f04438' },
  { id: 'sepia', label: 'Warm Sepia', bg: '#f4ede1', fg: '#2a2118', accent: '#c43b24' },
  { id: 'light', label: 'Light', bg: '#ffffff', fg: '#111116', accent: '#dc2626' },
];

const RAMP_WORD_OPTIONS = [75, 150, 300];

export function ReaderSettingsModal({
  settings,
  onUpdate,
  onClose,
  cloudSync,
}: ReaderSettingsModalProps) {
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

  const previewParts = splitWordByOrp('comprehension');

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reader-settings-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] text-[var(--wp-text)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1 rounded-full bg-[var(--wp-border-strong)] mx-auto mt-3" />

        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[var(--wp-border)]">
          <h2 id="reader-settings-title" className="text-base font-semibold">
            Reader Customization
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reader settings"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--wp-muted)] hover:text-[var(--wp-text)] hover:bg-[var(--wp-surface-hover)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          {/* Theme selector */}
          <section aria-labelledby="theme-section-label">
            <h3 id="theme-section-label" className="text-xs font-semibold text-[var(--wp-muted)] mb-3">
              Reading Theme
            </h3>
            <div className="grid grid-cols-3 gap-2.5">
              {THEMES.map((theme) => {
                const active = settings.theme === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => onUpdate({ theme: theme.id })}
                    aria-pressed={active}
                    className={`min-h-[56px] px-3 py-2.5 rounded-xl border text-left transition-all flex flex-col justify-between gap-2 focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)] ${
                      active
                        ? 'border-[var(--wp-accent)] ring-1 ring-[var(--wp-accent)] bg-[var(--wp-accent-soft)]'
                        : 'border-[var(--wp-border)] hover:border-[var(--wp-border-strong)] bg-[var(--wp-bg)]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-4 h-4 rounded-full border border-black/20 shrink-0"
                        style={{ backgroundColor: theme.bg }}
                        aria-hidden="true"
                      />
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: theme.accent }}
                        aria-hidden="true"
                      />
                    </div>
                    <span className="text-xs font-medium whitespace-nowrap truncate">
                      {theme.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Word Font Size */}
          <section aria-labelledby="font-size-section-label" className="pt-4 border-t border-[var(--wp-border)]">
            <div className="flex items-center justify-between mb-3">
              <h3 id="font-size-section-label" className="text-xs font-semibold text-[var(--wp-muted)]">
                Word Font Size
              </h3>
              <span className="text-xs font-mono-tabular text-[var(--wp-text)]">
                {settings.fontSize} px
              </span>
            </div>

            {/* Live ORP Preview */}
            <div className="mb-3 py-4 px-3 rounded-xl border border-[var(--wp-border)] bg-[var(--wp-bg)] flex items-center justify-center overflow-hidden">
              <div
                className="grid items-baseline w-full font-medium tracking-tight"
                style={{
                  gridTemplateColumns: '1fr auto 1fr',
                  fontSize: `clamp(22px, min(${settings.fontSize}px, 9.5vw), ${settings.fontSize}px)`,
                  lineHeight: 1.15,
                }}
              >
                <span className="text-right justify-self-end">{previewParts.before}</span>
                <span className="font-semibold" style={{ color: 'var(--wp-accent)' }}>
                  {previewParts.orp}
                </span>
                <span className="text-left justify-self-start">{previewParts.after}</span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onUpdate({ fontSize: clampFontSize(settings.fontSize - 4) })}
                disabled={settings.fontSize <= MIN_FONT_SIZE}
                aria-label="Decrease font size"
                className="min-h-[44px] min-w-[44px] rounded-xl border border-[var(--wp-border)] flex items-center justify-center hover:bg-[var(--wp-surface-hover)] disabled:opacity-35 transition-colors"
              >
                <Minus className="w-4 h-4" />
              </button>
              <input
                type="range"
                min={MIN_FONT_SIZE}
                max={MAX_FONT_SIZE}
                step={2}
                value={settings.fontSize}
                onChange={(e) => onUpdate({ fontSize: clampFontSize(Number(e.target.value)) })}
                aria-label="Word font size slider"
                className="wp-slider flex-1"
              />
              <button
                type="button"
                onClick={() => onUpdate({ fontSize: clampFontSize(settings.fontSize + 4) })}
                disabled={settings.fontSize >= MAX_FONT_SIZE}
                aria-label="Increase font size"
                className="min-h-[44px] min-w-[44px] rounded-xl border border-[var(--wp-border)] flex items-center justify-center hover:bg-[var(--wp-surface-hover)] disabled:opacity-35 transition-colors"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </section>

          {/* Pacing & Display Toggles */}
          <section className="pt-4 border-t border-[var(--wp-border)] space-y-4">
            <h3 className="text-xs font-semibold text-[var(--wp-muted)]">Pacing & Display</h3>

            {/* Smart Pacing Pauses */}
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[var(--wp-text)]">Smart Pacing Pauses</p>
                <p className="text-xs text-[var(--wp-muted)] mt-0.5 leading-relaxed">
                  Add brief micro-pauses on periods, commas, colons, semicolons, and long words for natural comprehension.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.smartPauses}
                aria-label="Toggle smart pacing pauses"
                onClick={() => onUpdate({ smartPauses: !settings.smartPauses })}
                className={`relative shrink-0 w-12 h-7 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)] ${
                  settings.smartPauses ? 'bg-[var(--wp-accent)]' : 'bg-[var(--wp-track)]'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                    settings.smartPauses ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Gentle Speed Ramp */}
            <div className="pt-3 border-t border-[var(--wp-border)] space-y-3">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[var(--wp-text)]">Gentle Speed Ramp</p>
                  <p className="text-xs text-[var(--wp-muted)] mt-0.5 leading-relaxed">
                    Ease in from a slower starting speed and step gradually up to your target WPM when you press Play.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.speedRampEnabled}
                  aria-label="Toggle gentle speed ramp"
                  onClick={() => onUpdate({ speedRampEnabled: !settings.speedRampEnabled })}
                  className={`relative shrink-0 w-12 h-7 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)] ${
                    settings.speedRampEnabled ? 'bg-[var(--wp-accent)]' : 'bg-[var(--wp-track)]'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                      settings.speedRampEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {settings.speedRampEnabled && (
                <div className="p-3.5 rounded-xl bg-[var(--wp-bg)] border border-[var(--wp-border)] space-y-3.5">
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-[var(--wp-muted)]">Starting speed</span>
                      <span className="font-mono-tabular text-[var(--wp-text)]">
                        {Math.min(settings.speedRampStartWpm, settings.wpm)} WPM → {settings.wpm} WPM
                      </span>
                    </div>
                    <input
                      type="range"
                      min={MIN_WPM}
                      max={Math.max(MIN_WPM, settings.wpm)}
                      step={10}
                      value={Math.min(settings.speedRampStartWpm, settings.wpm)}
                      onChange={(e) =>
                        onUpdate({
                          speedRampStartWpm: Math.min(
                            settings.wpm,
                            clampWpm(Number(e.target.value)),
                          ),
                        })
                      }
                      aria-label="Speed ramp starting WPM"
                      className="wp-slider w-full"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-[var(--wp-muted)]">Ramp duration</span>
                    <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--wp-surface)] border border-[var(--wp-border)]">
                      {RAMP_WORD_OPTIONS.map((count) => {
                        const active = settings.speedRampWords === count;
                        return (
                          <button
                            key={count}
                            type="button"
                            onClick={() => onUpdate({ speedRampWords: count })}
                            className={`px-2.5 py-1.5 rounded-md text-xs font-mono-tabular whitespace-nowrap transition-colors ${
                              active
                                ? 'bg-[var(--wp-primary-btn)] text-[var(--wp-primary-btn-fg)] font-semibold'
                                : 'text-[var(--wp-muted)] hover:text-[var(--wp-text)]'
                            }`}
                          >
                            {count} words
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Progress Bar toggle */}
            <div className="pt-3 border-t border-[var(--wp-border)] flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[var(--wp-text)]">Bottom Progress Bar</p>
                <p className="text-xs text-[var(--wp-muted)] mt-0.5 leading-relaxed">
                  Show current page, word progress, and estimated time remaining at your current WPM.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.showProgressBar}
                aria-label="Toggle bottom progress bar"
                onClick={() => onUpdate({ showProgressBar: !settings.showProgressBar })}
                className={`relative shrink-0 w-12 h-7 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)] ${
                  settings.showProgressBar ? 'bg-[var(--wp-accent)]' : 'bg-[var(--wp-track)]'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                    settings.showProgressBar ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </section>

          {/* Optional Google Drive Cloud Sync */}
          {cloudSync && (
            <div className="pt-4 border-t border-[var(--wp-border)]">
              <CloudSyncSection controller={cloudSync} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
