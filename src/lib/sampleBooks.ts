import { indexDocumentPages } from './pdfExtraction';
import type { BookRecord } from './types';

const SAMPLE_BOOK_1_PAGES = [
  'Chapter 1. The Mechanics of Human Reading. Every time your eyes move across a printed line, they do not glide smoothly like a camera on tracks. Instead, your gaze makes rapid ballistic jumps called saccades, pausing briefly on individual words in moments known as fixations. Reading word-by-word at a comprehension-friendly pace removes horizontal eye fatigue.',
  'Most adult readers comfortably process between two hundred and two hundred fifty words per minute on familiar prose. A surprising portion of that time is spent not on language comprehension itself, but on the physical mechanics of locating the next word, sweeping back to the start of the following line, and occasionally re-reading phrases that slipped out of focus.',
  'Chapter 2. Optimal Recognition Point. Vision scientists discovered that the human eye recognizes a word fastest when it lands slightly left of center—a coordinate called the Optimal Recognition Point. By anchoring that exact character to a fixed vertical guide on screen, Rapid Serial Visual Presentation eliminates left-to-right eye travel completely.',
  'When your gaze rests calmly on a single focal point, the brain receives a steady cadence of words without muscular strain. Highlighting the recognition letter in a crisp accent hue serves as an effortless anchor, helping your eyes settle immediately even when encountering extraordinarily long neurophysiological terminology.',
  'Chapter 3. Pacing for Comprehension. Speed-reading myths often promise a thousand words per minute, yet cognitive research consistently demonstrates that comprehension drops sharply past twice normal reading speed. Capping playback at five hundred words per minute respects the natural bandwidth of working memory while still doubling your throughput on dense reports and books.',
  'Thoughtful rhythm matters just as much as raw speed. Pausing briefly on commas, colons, periods, and multi-syllabic vocabulary gives your mind essential micro-breaks to stitch clauses into meaning. Combined with a gentle speed ramp at the start of a session, reading stays calm, clear, and deeply absorbing from page one to the final sentence.',
];

const SAMPLE_BOOK_2_PAGES = [
  'Notes on Deep Attention. Modern screens constantly compete for peripheral vision with sidebars, badges, notifications, and crowded menus. Even when we believe we are ignoring those cues, our attentional system quietly allocates cognitive energy to suppress them.',
  'Single-task reading environments reverse that dynamic. By stripping away visual noise and presenting one clear thought at a time, your working memory stops defending against distraction and redirects its full capacity toward retaining ideas, arguments, and narrative detail.',
  'Page-level landmarks remain vital even in a word-by-word format. Readers build a spatial mental map of every book they study: knowing whether an argument appeared on page two or page forty helps anchor long-term recall and makes returning to key passages effortless.',
  'To build a lasting reading habit, choose a comfortable baseline pace around two hundred fifty words per minute for narrative essays, or step down to one hundred eighty words per minute when working through unfamiliar scientific literature. Adjust tempo freely whenever the prose shifts between light commentary and dense synthesis.',
  'Consistent daily sessions of fifteen focused minutes outpace sporadic marathon reading every time. Save your place automatically, pick up on the exact word where you paused, and let steady, unhurried rhythm carry you through your library.',
];

export function createSampleBooks(): BookRecord[] {
  const now = Date.now();

  const indexed1 = indexDocumentPages(SAMPLE_BOOK_1_PAGES);
  const indexed2 = indexDocumentPages(SAMPLE_BOOK_2_PAGES);

  return [
    {
      id: 'sample-mechanics-of-reading',
      title: 'The Mechanics of Human Reading',
      fileName: 'The_Mechanics_of_Human_Reading.pdf',
      fileSize: 428_032,
      totalPages: indexed1.totalPages,
      totalWords: indexed1.totalWords,
      words: indexed1.words,
      pageInfos: indexed1.pageInfos,
      currentWordIndex: 0,
      currentPage: 1,
      lastReadAt: now - 60_000,
      addedAt: now - 120_000,
      isSample: true,
    },
    {
      id: 'sample-notes-on-deep-attention',
      title: 'Notes on Deep Attention',
      fileName: 'Notes_on_Deep_Attention.pdf',
      fileSize: 284_672,
      totalPages: indexed2.totalPages,
      totalWords: indexed2.totalWords,
      words: indexed2.words,
      pageInfos: indexed2.pageInfos,
      currentWordIndex: 0,
      currentPage: 1,
      lastReadAt: null,
      addedAt: now - 240_000,
      isSample: true,
    },
  ];
}
