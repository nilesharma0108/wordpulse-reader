import type { PageIndexInfo } from './types';

export interface TextSpan {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export class ScannedPdfError extends Error {
  constructor(
    message = 'This PDF appears to contain scanned images with no selectable text. WordPulse Reader requires PDFs with an embedded text layer.',
  ) {
    super(message);
    this.name = 'ScannedPdfError';
  }
}

export interface IndexedDocument {
  words: string[];
  pageInfos: PageIndexInfo[];
  totalPages: number;
  totalWords: number;
}

interface TextLine {
  y: number;
  spans: TextSpan[];
  text: string;
}

function groupSpansIntoLines(spans: TextSpan[]): TextLine[] {
  if (spans.length === 0) return [];

  const avgHeight =
    spans.reduce((acc, s) => acc + (s.height > 0 ? s.height : 12), 0) / spans.length;
  const lineTolerance = Math.max(3.5, avgHeight * 0.45);

  // Sort top-to-bottom (PDF y increases upward, so descending y is top-to-bottom)
  const sorted = [...spans].sort((a, b) => {
    if (Math.abs(b.y - a.y) > lineTolerance) {
      return b.y - a.y;
    }
    return a.x - b.x;
  });

  const lines: TextLine[] = [];

  for (const span of sorted) {
    let targetLine: TextLine | null = null;
    for (let i = lines.length - 1; i >= Math.max(0, lines.length - 4); i--) {
      if (Math.abs(lines[i].y - span.y) <= lineTolerance) {
        targetLine = lines[i];
        break;
      }
    }

    if (targetLine) {
      targetLine.spans.push(span);
    } else {
      lines.push({ y: span.y, spans: [span], text: '' });
    }
  }

  for (const line of lines) {
    line.spans.sort((a, b) => a.x - b.x);
    let assembled = '';
    for (let i = 0; i < line.spans.length; i++) {
      const curr = line.spans[i];
      const text = curr.str.replace(/\s+/g, ' ');
      if (!text.trim()) continue;

      if (assembled.length > 0) {
        const prev = line.spans[i - 1];
        const prevRight = prev.x + prev.width;
        const gap = curr.x - prevRight;
        const refHeight = Math.max(curr.height || 10, prev.height || 10);
        const needsSpace =
          gap > refHeight * 0.14 && !assembled.endsWith(' ') && !text.startsWith(' ');
        if (needsSpace) {
          assembled += ' ';
        }
      }
      assembled += text;
    }
    line.text = assembled.replace(/\s+/g, ' ').trim();
  }

  return lines.filter((l) => l.text.length > 0);
}

/**
 * Orders extracted PDF text spans into clean human reading order,
 * handling both single-column and two-column page layouts.
 */
export function orderPageSpans(spans: TextSpan[], pageWidth: number): string[] {
  const valid = spans.filter((s) => s.str && s.str.trim().length > 0);
  if (valid.length === 0) return [];

  if (!Number.isFinite(pageWidth) || pageWidth <= 0) {
    return groupSpansIntoLines(valid).map((l) => l.text);
  }

  // Detect two-column layout by checking if narrow spans cluster cleanly on both sides of a central gutter
  const midX = pageWidth * 0.5;
  const gutterBandLeft = pageWidth * 0.44;
  const gutterBandRight = pageWidth * 0.56;

  const narrowSpans = valid.filter((s) => s.width < pageWidth * 0.46);
  const leftCandidates = narrowSpans.filter((s) => s.x + s.width <= gutterBandRight);
  const rightCandidates = narrowSpans.filter((s) => s.x >= gutterBandLeft);
  const gutterCrossers = narrowSpans.filter(
    (s) => s.x < gutterBandLeft && s.x + s.width > gutterBandRight,
  );

  // Count distinct vertical bands where left and right columns overlap vertically
  const leftYs = leftCandidates.map((s) => s.y);
  const rightYs = rightCandidates.map((s) => s.y);
  const hasTwoColumns =
    leftCandidates.length >= 4 &&
    rightCandidates.length >= 4 &&
    gutterCrossers.length <= Math.max(2, Math.floor(narrowSpans.length * 0.08)) &&
    Math.min(...leftYs) < Math.max(...rightYs) &&
    Math.min(...rightYs) < Math.max(...leftYs);

  if (!hasTwoColumns) {
    return groupSpansIntoLines(valid).map((l) => l.text);
  }

  // Determine vertical span of the two-column body region
  const colTop = Math.max(Math.max(...leftYs), Math.max(...rightYs));
  const colBottom = Math.min(Math.min(...leftYs), Math.min(...rightYs));

  const topFullWidth: TextSpan[] = [];
  const bottomFullWidth: TextSpan[] = [];
  const leftCol: TextSpan[] = [];
  const rightCol: TextSpan[] = [];

  for (const span of valid) {
    const isWide = span.width >= pageWidth * 0.46;
    const center = span.x + span.width / 2;

    if (isWide && span.y >= colTop - 4) {
      topFullWidth.push(span);
    } else if (isWide && span.y <= colBottom + 4) {
      bottomFullWidth.push(span);
    } else if (center < midX) {
      leftCol.push(span);
    } else {
      rightCol.push(span);
    }
  }

  return [
    ...groupSpansIntoLines(topFullWidth).map((l) => l.text),
    ...groupSpansIntoLines(leftCol).map((l) => l.text),
    ...groupSpansIntoLines(rightCol).map((l) => l.text),
    ...groupSpansIntoLines(bottomFullWidth).map((l) => l.text),
  ];
}

function normalizeHeaderFooterLine(line: string): string {
  return line
    .trim()
    .toLowerCase()
    .replace(/\d+/g, '#')
    .replace(/\s+/g, ' ');
}

function isStandalonePageNumber(line: string): boolean {
  const trimmed = line.trim();
  return /^(?:[-–—•·|]*\s*)?(?:page\s+|p\.\s*)?\d{1,5}(?:\s*(?:\/|of)\s*\d{1,5})?(?:\s*[-–—•·|]*)?$/i.test(
    trimmed,
  );
}

/**
 * Strips standalone page number lines and obvious repeated running headers/footers
 * across multi-page PDF documents.
 */
export function stripRepeatedHeadersFooters(pagesLines: string[][]): string[][] {
  if (pagesLines.length === 0) return [];

  const headerCounts = new Map<string, number>();
  const footerCounts = new Map<string, number>();

  if (pagesLines.length >= 3) {
    for (const lines of pagesLines) {
      if (lines.length === 0) continue;
      const topCandidates = lines.slice(0, Math.min(2, lines.length));
      const seenTop = new Set<string>();
      for (const l of topCandidates) {
        if (l.length > 90) continue;
        const norm = normalizeHeaderFooterLine(l);
        if (norm.length >= 2 && !seenTop.has(norm)) {
          seenTop.add(norm);
          headerCounts.set(norm, (headerCounts.get(norm) ?? 0) + 1);
        }
      }

      const bottomCandidates = lines.slice(Math.max(0, lines.length - 2));
      const seenBottom = new Set<string>();
      for (const l of bottomCandidates) {
        if (l.length > 90) continue;
        const norm = normalizeHeaderFooterLine(l);
        if (norm.length >= 2 && !seenBottom.has(norm)) {
          seenBottom.add(norm);
          footerCounts.set(norm, (footerCounts.get(norm) ?? 0) + 1);
        }
      }
    }
  }

  const repeatThreshold = Math.max(3, Math.ceil(pagesLines.length * 0.4));

  return pagesLines.map((lines) => {
    if (lines.length === 0) return [];

    let start = 0;
    let end = lines.length;

    // Trim top header lines (at most first 2 lines)
    while (start < Math.min(2, end)) {
      const line = lines[start];
      const norm = normalizeHeaderFooterLine(line);
      if (
        isStandalonePageNumber(line) ||
        (line.length <= 90 && (headerCounts.get(norm) ?? 0) >= repeatThreshold)
      ) {
        start++;
      } else {
        break;
      }
    }

    // Trim bottom footer lines (at most last 2 lines)
    let bottomRemoved = 0;
    while (end > start && bottomRemoved < 2) {
      const line = lines[end - 1];
      const norm = normalizeHeaderFooterLine(line);
      if (
        isStandalonePageNumber(line) ||
        (line.length <= 90 && (footerCounts.get(norm) ?? 0) >= repeatThreshold)
      ) {
        end--;
        bottomRemoved++;
      } else {
        break;
      }
    }

    return lines.slice(start, end);
  });
}

/**
 * Joins lines into clean prose while stitching hyphenated line breaks.
 */
export function joinLinesToText(lines: string[]): string {
  if (lines.length === 0) return '';
  let result = '';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (!result) {
      result = line;
      continue;
    }

    // Rejoin words broken across lines with a trailing soft hyphen
    if (/[a-zA-Z]-$/.test(result) && /^[a-z]/.test(line)) {
      result = result.slice(0, -1) + line;
    } else {
      result += ' ' + line;
    }
  }

  return result.replace(/\s+/g, ' ').trim();
}

/**
 * Splits a compound word joined by hyphens (-), en-dashes (–), or em-dashes (—)
 * into sequential RSVP chunks with the dash kept on the leading chunk
 * (e.g. "word-by-word" -> ["word-", "by-", "word"]).
 * Preserves standalone dashes and leading negative numbers like "-10".
 */
export function splitCompoundToken(token: string): string[] {
  if (!token) return [];
  // Only split when a dash/hyphen sits between two non-dash characters
  if (!/[^\-\u2013\u2014][\-\u2013\u2014]+[^\-\u2013\u2014]/.test(token)) {
    return [token];
  }

  const parts: string[] = [];
  let start = 0;

  for (let i = 0; i < token.length; i++) {
    const ch = token[i];
    const isDash = ch === '-' || ch === '\u2013' || ch === '\u2014';
    if (!isDash) continue;

    // Advance past consecutive dashes (e.g. "--")
    let endOfDash = i;
    while (
      endOfDash + 1 < token.length &&
      (token[endOfDash + 1] === '-' ||
        token[endOfDash + 1] === '\u2013' ||
        token[endOfDash + 1] === '\u2014')
    ) {
      endOfDash++;
    }

    const hasPrefix = i > start;
    const hasSuffix = endOfDash + 1 < token.length;

    if (hasPrefix && hasSuffix) {
      parts.push(token.slice(start, endOfDash + 1));
      start = endOfDash + 1;
      i = endOfDash;
    } else {
      i = endOfDash;
    }
  }

  if (start < token.length) {
    parts.push(token.slice(start));
  }

  return parts.length > 0 ? parts : [token];
}

/**
 * Tokenizes page text into RSVP-friendly display words.
 * Splits hyphenated and dash-separated compound words into sequential chunks
 * so long compound strings never cram across the reading stage at once.
 */
export function tokenizePageText(text: string): string[] {
  const cleaned = text
    .replace(/\u00AD/g, '') // soft hyphen
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return [];
  const rawTokens = cleaned.split(' ').filter((token) => token.length > 0);
  const result: string[] = [];

  for (const token of rawTokens) {
    const chunks = splitCompoundToken(token);
    for (const chunk of chunks) {
      if (chunk.length > 0) {
        result.push(chunk);
      }
    }
  }

  return result;
}

/**
 * Builds the flat word array and exact 1..N PDF page index mapping.
 * Throws ScannedPdfError if no selectable text words were extracted.
 */
export function indexDocumentPages(pagesText: string[]): IndexedDocument {
  const words: string[] = [];
  const pageInfos: PageIndexInfo[] = [];

  for (let i = 0; i < pagesText.length; i++) {
    const pageNumber = i + 1;
    const startWordIndex = words.length;
    const pageTokens = tokenizePageText(pagesText[i] ?? '');

    for (const token of pageTokens) {
      words.push(token);
    }

    const preview =
      pageTokens.length > 0
        ? pageTokens.slice(0, 14).join(' ').slice(0, 96)
        : '(No text on this page)';

    pageInfos.push({
      pageNumber,
      startWordIndex,
      wordCount: pageTokens.length,
      preview,
    });
  }

  if (words.length === 0) {
    throw new ScannedPdfError();
  }

  return {
    words,
    pageInfos,
    totalPages: pagesText.length,
    totalWords: words.length,
  };
}

/**
 * Returns the exact 1-based PDF page number for a given flat word index.
 */
export function getPageForWordIndex(wordIndex: number, pageInfos: PageIndexInfo[]): number {
  if (pageInfos.length === 0) return 1;
  const safeIndex = Math.max(0, wordIndex);

  // Filter to pages that actually contain words for exact binary search
  let low = 0;
  let high = pageInfos.length - 1;
  let resultPage = pageInfos[0].pageNumber;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const info = pageInfos[mid];
    if (info.startWordIndex <= safeIndex) {
      if (info.wordCount > 0) {
        resultPage = info.pageNumber;
      }
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  // Verify the found page contains safeIndex; if safeIndex falls on a later page with same startWordIndex
  // (due to intermediate empty pages), scan forward to the actual owning page with wordCount > 0.
  for (let i = resultPage - 1; i < pageInfos.length; i++) {
    const info = pageInfos[i];
    if (
      info.wordCount > 0 &&
      safeIndex >= info.startWordIndex &&
      safeIndex < info.startWordIndex + info.wordCount
    ) {
      return info.pageNumber;
    }
  }

  return resultPage;
}

/**
 * Returns the exact first word index of the requested 1-based PDF page.
 * If the selected page has zero words (e.g. a blank/image page inside a text PDF),
 * snaps gracefully to the nearest readable word boundary without going out of bounds.
 */
export function getFirstWordIndexForPage(
  pageNumber: number,
  pageInfos: PageIndexInfo[],
  totalWords: number,
): number {
  if (pageInfos.length === 0 || totalWords <= 0) return 0;
  const clampedPage = Math.max(1, Math.min(pageInfos.length, Math.floor(pageNumber)));
  const info = pageInfos[clampedPage - 1];
  if (!info) return 0;
  return Math.max(0, Math.min(totalWords - 1, info.startWordIndex));
}

/**
 * Finds the next or previous readable page number from currentPage.
 */
export function getAdjacentPageNumber(
  currentPage: number,
  direction: -1 | 1,
  pageInfos: PageIndexInfo[],
): number | null {
  if (pageInfos.length === 0) return null;
  let candidate = currentPage + direction;
  while (candidate >= 1 && candidate <= pageInfos.length) {
    const info = pageInfos[candidate - 1];
    if (info && info.wordCount > 0) {
      return candidate;
    }
    candidate += direction;
  }
  return null;
}

export function cleanPdfTitle(fileName: string, pdfMetaTitle?: string): string {
  const trimmedMeta = pdfMetaTitle?.trim();
  if (trimmedMeta && trimmedMeta.length >= 2 && !/^untitled$/i.test(trimmedMeta)) {
    return trimmedMeta;
  }
  return fileName
    .replace(/\.pdf$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'Untitled PDF';
}
