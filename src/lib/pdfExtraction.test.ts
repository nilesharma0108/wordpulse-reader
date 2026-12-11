import test from 'node:test';
import assert from 'node:assert/strict';
import {
  orderPageSpans,
  stripRepeatedHeadersFooters,
  joinLinesToText,
  splitCompoundToken,
  tokenizePageText,
  indexDocumentPages,
  getPageForWordIndex,
  getFirstWordIndexForPage,
  getAdjacentPageNumber,
  ScannedPdfError,
  type TextSpan,
} from './pdfExtraction';

test('splitCompoundToken and tokenizePageText chunk hyphenated and dash-separated compounds cleanly', () => {
  assert.deepEqual(splitCompoundToken('word-by-word'), ['word-', 'by-', 'word']);
  assert.deepEqual(splitCompoundToken('comprehension-friendly,'), ['comprehension-', 'friendly,']);
  assert.deepEqual(splitCompoundToken('center—a'), ['center—', 'a']);
  assert.deepEqual(splitCompoundToken('10–15'), ['10–', '15']);
  assert.deepEqual(splitCompoundToken('-10'), ['-10']);
  assert.deepEqual(splitCompoundToken('—'), ['—']);

  assert.deepEqual(
    tokenizePageText('Read word-by-word at a fast—yet steady—pace.'),
    ['Read', 'word-', 'by-', 'word', 'at', 'a', 'fast—', 'yet', 'steady—', 'pace.'],
  );
});

test('orderPageSpans reads two-column layouts left column first then right column', () => {
  const spans: TextSpan[] = [
    // Full-width title at top
    { str: 'Two Column Report', x: 60, y: 740, width: 420, height: 18 },
    // Left column (x ~ 50..250)
    { str: 'Left line one', x: 50, y: 680, width: 180, height: 12 },
    { str: 'Left line two', x: 50, y: 660, width: 180, height: 12 },
    { str: 'Left line three', x: 50, y: 640, width: 180, height: 12 },
    { str: 'Left line four', x: 50, y: 620, width: 180, height: 12 },
    // Right column (x ~ 330..530)
    { str: 'Right line one', x: 330, y: 680, width: 180, height: 12 },
    { str: 'Right line two', x: 330, y: 660, width: 180, height: 12 },
    { str: 'Right line three', x: 330, y: 640, width: 180, height: 12 },
    { str: 'Right line four', x: 330, y: 620, width: 180, height: 12 },
  ];

  const lines = orderPageSpans(spans, 600);
  assert.deepEqual(lines, [
    'Two Column Report',
    'Left line one',
    'Left line two',
    'Left line three',
    'Left line four',
    'Right line one',
    'Right line two',
    'Right line three',
    'Right line four',
  ]);
});

test('stripRepeatedHeadersFooters removes repeating headers and standalone page numbers', () => {
  const pages = [
    ['Annual Research Review', 'First page opening sentence.', 'Page 1'],
    ['Annual Research Review', 'Second page body text.', 'Page 2'],
    ['Annual Research Review', 'Third page analysis here.', 'Page 3'],
    ['Annual Research Review', 'Fourth page conclusion.', '4'],
  ];

  const stripped = stripRepeatedHeadersFooters(pages);
  assert.deepEqual(stripped, [
    ['First page opening sentence.'],
    ['Second page body text.'],
    ['Third page analysis here.'],
    ['Fourth page conclusion.'],
  ]);
});

test('joinLinesToText repairs soft-hyphenated words across line breaks', () => {
  const text = joinLinesToText(['Improved compre-', 'hension speed for readers.']);
  assert.equal(text, 'Improved comprehension speed for readers.');
});

test('indexDocumentPages preserves exact word-to-page mapping including blank intermediate pages', () => {
  const doc = indexDocumentPages([
    'Alpha beta gamma.',
    '', // Blank illustration page
    'Delta epsilon.',
    'Zeta eta theta iota.',
  ]);

  assert.equal(doc.totalPages, 4);
  assert.equal(doc.totalWords, 9);
  assert.equal(getPageForWordIndex(0, doc.pageInfos), 1);
  assert.equal(getPageForWordIndex(2, doc.pageInfos), 1);
  assert.equal(getPageForWordIndex(3, doc.pageInfos), 3);
  assert.equal(getPageForWordIndex(4, doc.pageInfos), 3);
  assert.equal(getPageForWordIndex(5, doc.pageInfos), 4);

  assert.equal(getFirstWordIndexForPage(1, doc.pageInfos, doc.totalWords), 0);
  assert.equal(getFirstWordIndexForPage(3, doc.pageInfos, doc.totalWords), 3);
  assert.equal(getFirstWordIndexForPage(4, doc.pageInfos, doc.totalWords), 5);
  assert.equal(doc.words[getFirstWordIndexForPage(4, doc.pageInfos, doc.totalWords)], 'Zeta');

  assert.equal(getAdjacentPageNumber(1, 1, doc.pageInfos), 3);
  assert.equal(getAdjacentPageNumber(3, -1, doc.pageInfos), 1);
  assert.equal(getAdjacentPageNumber(4, 1, doc.pageInfos), null);
});

test('indexDocumentPages throws ScannedPdfError when no selectable text exists', () => {
  assert.throws(() => indexDocumentPages(['', '   ', '']), ScannedPdfError);
});
