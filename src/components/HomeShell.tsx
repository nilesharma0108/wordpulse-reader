import React, { useState } from 'react';
import { BookOpen, BarChart3, Bookmark, FileUp } from 'lucide-react';
import type { HomeTab } from '../lib/types';

interface HomeShellProps {
  activeTab: HomeTab;
  savedWordCount: number;
  isImporting: boolean;
  onSelectTab: (tab: HomeTab) => void;
  onTriggerImport: () => void;
  onImportFile: (file: File) => void;
  children: React.ReactNode;
}

const NAV_TABS: { id: HomeTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'library', label: 'Library', icon: BookOpen },
  { id: 'stats', label: 'Stats', icon: BarChart3 },
  { id: 'vocabulary', label: 'Vocabulary', icon: Bookmark },
];

export function HomeShell({
  activeTab,
  savedWordCount,
  isImporting,
  onSelectTab,
  onTriggerImport,
  onImportFile,
  children,
}: HomeShellProps) {
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onImportFile(file);
    }
  };

  return (
    <div
      className={`min-h-dvh flex flex-col bg-[var(--wp-bg)] text-[var(--wp-text)] ${
        isDragging ? 'ring-2 ring-inset ring-[var(--wp-accent)]' : ''
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={handleDrop}
    >
      {/* Top Bar: Clean 3-zone contract, 56px height */}
      <header className="sticky top-0 z-30 h-14 border-b border-[var(--wp-border)] bg-[var(--wp-bg)]/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => onSelectTab('library')}
            className="text-base sm:text-lg font-bold tracking-tight text-[var(--wp-text)] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)] rounded-md"
          >
            Word<span style={{ color: 'var(--wp-accent)' }}>Pulse</span>
          </button>

          <nav
            aria-label="Main navigation"
            className="hidden sm:flex items-center gap-7 text-sm font-medium"
          >
            {NAV_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectTab(tab.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)] rounded-xs ${
                    active
                      ? 'text-[var(--wp-text)] font-semibold'
                      : 'text-[var(--wp-muted)] hover:text-[var(--wp-text)]'
                  }`}
                >
                  <span>
                    {tab.label}
                    {tab.id === 'vocabulary' && savedWordCount > 0 ? ` (${savedWordCount})` : ''}
                  </span>
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 right-0 -bottom-[17px] h-[2px] rounded-full"
                      style={{ backgroundColor: 'var(--wp-accent)' }}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={onTriggerImport}
            disabled={isImporting}
            className="min-h-[40px] px-4 rounded-xl bg-[var(--wp-primary-btn)] text-[var(--wp-primary-btn-fg)] hover:bg-[var(--wp-primary-btn-hover)] text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)]"
          >
            <FileUp className="w-4 h-4" />
            <span>Import PDF</span>
          </button>
        </div>
      </header>

      {/* Main Content Area (padded on bottom for mobile tab bar) */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10 pb-22 sm:pb-12">
        {children}
      </main>

      {/* Mobile Bottom Navigation Bar (56px height; total fixed header+bottom = 112px <= 15% of 844px) */}
      <nav
        aria-label="Mobile navigation"
        className="sm:hidden fixed bottom-0 left-0 right-0 z-30 h-14 border-t border-[var(--wp-border)] bg-[var(--wp-bg)]/95 backdrop-blur-md grid grid-cols-3"
      >
        {NAV_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-accent)] ${
                active ? 'text-[var(--wp-accent)] font-semibold' : 'text-[var(--wp-muted)]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] leading-none whitespace-nowrap">
                {tab.label}
                {tab.id === 'vocabulary' && savedWordCount > 0 ? ` (${savedWordCount})` : ''}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
