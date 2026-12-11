export const MIN_WPM = 120;
export const MAX_WPM = 500;
export const DEFAULT_WPM = 250;
export const WPM_STEP = 10;

export const MIN_FONT_SIZE = 32;
export const MAX_FONT_SIZE = 76;
export const DEFAULT_FONT_SIZE = 52;

export function clampWpm(wpm: number): number {
  if (!Number.isFinite(wpm)) return DEFAULT_WPM;
  return Math.min(MAX_WPM, Math.max(MIN_WPM, Math.round(wpm)));
}

export function clampFontSize(size: number): number {
  if (!Number.isFinite(size)) return DEFAULT_FONT_SIZE;
  return Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(size)));
}

export interface OrpParts {
  before: string;
  orp: string;
  after: string;
  orpIndex: number;
}

/**
 * Computes the Optimal Recognition Point (ORP) character index for a word.
 * Leading and trailing punctuation (including trailing hyphens on split
 * compound chunks like "word-") are excluded when measuring core word length.
 */
export function getOrpIndex(word: string): number {
  if (!word || word.length <= 1) return 0;

  const leadingMatch = word.match(/^[^\p{L}\p{N}]+/u);
  const trailingMatch = word.match(/[^\p{L}\p{N}]+$/u);
  const coreStart = leadingMatch ? leadingMatch[0].length : 0;
  const trailingLen = trailingMatch ? trailingMatch[0].length : 0;
  const coreLength = Math.max(0, word.length - coreStart - trailingLen);

  if (coreLength === 0) {
    return Math.floor((word.length - 1) / 2);
  }

  let offset = 0;
  if (coreLength <= 1) {
    offset = 0;
  } else if (coreLength <= 5) {
    offset = 1;
  } else if (coreLength <= 9) {
    offset = 2;
  } else if (coreLength <= 13) {
    offset = 3;
  } else {
    offset = 4;
  }

  return Math.min(word.length - 1, coreStart + offset);
}

export function splitWordByOrp(word: string): OrpParts {
  if (!word) {
    return { before: '', orp: '', after: '', orpIndex: 0 };
  }
  const orpIndex = getOrpIndex(word);
  return {
    before: word.slice(0, orpIndex),
    orp: word.charAt(orpIndex),
    after: word.slice(orpIndex + 1),
    orpIndex,
  };
}

/**
 * Dynamically scales down font size slightly for unusually long single words
 * (13+ characters) so the ORP stays strictly centered without overflowing or
 * feeling cramped on screen.
 */
export function getDynamicWordFontSize(word: string, baseFontSize: number): number {
  const safeBase = clampFontSize(baseFontSize);
  const len = word ? word.length : 0;
  if (len < 13) {
    return safeBase;
  }

  // Step smoothly from 0.90x at 13 chars down to 0.62x at 22+ chars
  const excess = len - 13;
  const scale = Math.max(0.62, 0.9 - excess * 0.032);
  return Math.max(22, Math.round(safeBase * scale));
}

/**
 * Calculates how long a single word should remain visible in milliseconds.
 * When smartPauses is enabled, adds realistic comprehension dwell for sentence
 * endings, clause punctuation, proportional long-word duration (+15% to +35%
 * for 8+ character words), and page boundaries.
 */
export function calculateWordDelayMs(
  word: string,
  wpm: number,
  smartPauses: boolean,
  isPageBoundary = false,
): number {
  const safeWpm = clampWpm(wpm);
  const baseMs = 60_000 / safeWpm;

  if (!smartPauses) {
    return Math.round(baseMs);
  }

  let multiplier = 1.0;

  // Strip closing quotes/brackets to inspect sentence or clause punctuation
  const strippedEnd = word.replace(/["'”’)\]]+$/u, '');
  const coreWord = word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

  if (/[.!?…]$/u.test(strippedEnd)) {
    multiplier *= 2.15;
  } else if (/[,;:—–]$/u.test(strippedEnd)) {
    multiplier *= 1.45;
  }

  // Proportional length scaling for 8+ character words (+15% at 8 chars up to +35% at 14+ chars)
  if (coreWord.length >= 8) {
    const lengthBonus = Math.min(0.35, 0.15 + (coreWord.length - 8) * (0.2 / 6));
    multiplier += lengthBonus;
  }

  if (isPageBoundary) {
    multiplier += 0.35;
  }

  return Math.round(baseMs * multiplier);
}

/**
 * Computes the effective WPM during an active Speed Ramp session.
 * Gently steps from startWpm up to targetWpm over rampWords words,
 * never exceeding MAX_WPM (500).
 */
export function calculateRampedWpm(
  wordsReadInSession: number,
  startWpm: number,
  targetWpm: number,
  rampWords: number,
): number {
  const safeTarget = clampWpm(targetWpm);
  const safeStart = Math.min(clampWpm(startWpm), safeTarget);
  if (rampWords <= 0 || wordsReadInSession >= rampWords || safeStart >= safeTarget) {
    return safeTarget;
  }
  const progress = Math.max(0, Math.min(1, wordsReadInSession / rampWords));
  const raw = safeStart + (safeTarget - safeStart) * progress;
  const stepped = Math.round(raw / 5) * 5;
  return Math.min(safeTarget, Math.max(safeStart, stepped));
}

export function estimateRemainingSeconds(
  remainingWords: number,
  wpm: number,
  smartPauses: boolean,
): number {
  if (remainingWords <= 0) return 0;
  const safeWpm = clampWpm(wpm);
  const smartPauseFactor = smartPauses ? 1.18 : 1.0;
  return Math.ceil((remainingWords / safeWpm) * 60 * smartPauseFactor);
}

export function formatTimeRemaining(seconds: number): string {
  if (seconds <= 0) return 'Done';
  if (seconds < 60) return '< 1 min left';
  const totalMinutes = Math.ceil(seconds / 60);
  if (totalMinutes < 60) {
    return `${totalMinutes} min left`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins === 0 ? `${hours}h left` : `${hours}h ${mins}m left`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function calculateProgressPercent(currentWordIndex: number, totalWords: number): number {
  if (totalWords <= 0) return 0;
  if (totalWords === 1) return currentWordIndex > 0 ? 100 : 0;
  const clamped = Math.max(0, Math.min(totalWords - 1, currentWordIndex));
  return Math.round((clamped / (totalWords - 1)) * 100);
}
