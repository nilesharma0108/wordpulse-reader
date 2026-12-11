import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  cleanPdfTitle,
  indexDocumentPages,
  joinLinesToText,
  orderPageSpans,
  ScannedPdfError,
  stripRepeatedHeadersFooters,
  type IndexedDocument,
  type TextSpan,
} from './pdfExtraction';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ExtractedPdfResult extends IndexedDocument {
  title: string;
}

export interface PdfExtractionProgress {
  currentPage: number;
  totalPages: number;
}

/**
 * Extracts text on-device from a user-selected PDF file page by page,
 * preserving reading order and exact word-to-page mappings.
 */
export async function extractPdfFromFile(
  file: File,
  onProgress?: (progress: PdfExtractionProgress) => void,
): Promise<ExtractedPdfResult> {
  if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
    throw new Error('Please choose a valid PDF file (.pdf).');
  }

  const buffer = await file.arrayBuffer();
  const loadingTask = getDocument({ data: new Uint8Array(buffer) });

  let pdfDoc;
  try {
    pdfDoc = await loadingTask.promise;
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/password/i.test(msg)) {
      throw new Error('This PDF is password-protected and cannot be opened.');
    }
    throw new Error('Could not open this PDF file. It may be corrupted or unsupported.');
  }

  try {
    const numPages = pdfDoc.numPages;
    if (numPages <= 0) {
      throw new ScannedPdfError('This PDF contains no readable pages.');
    }

    let metaTitle: string | undefined;
    try {
      const metadata = await pdfDoc.getMetadata();
      const info = metadata?.info as Record<string, unknown> | undefined;
      if (info && typeof info.Title === 'string') {
        metaTitle = info.Title;
      }
    } catch {
      // Metadata is optional
    }

    const rawPagesLines: string[][] = [];

    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      onProgress?.({ currentPage: pageNum, totalPages: numPages });
      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1.0 });
      const textContent = await page.getTextContent();

      const spans: TextSpan[] = [];
      for (const item of textContent.items) {
        if ('str' in item && typeof item.str === 'string' && item.str.trim().length > 0) {
          const tx = item.transform; // [scaleX, skewY, skewX, scaleY, x, y]
          const x = tx[4] ?? 0;
          const y = tx[5] ?? 0;
          const height =
            typeof item.height === 'number' && item.height > 0
              ? item.height
              : Math.hypot(tx[2] ?? 0, tx[3] ?? 12);
          const width = typeof item.width === 'number' ? item.width : 0;

          spans.push({
            str: item.str,
            x,
            y,
            width,
            height,
          });
        }
      }

      const orderedLines = orderPageSpans(spans, viewport.width);
      rawPagesLines.push(orderedLines);
      page.cleanup();
    }

    const cleanedPagesLines = stripRepeatedHeadersFooters(rawPagesLines);
    const pagesText = cleanedPagesLines.map((lines) => joinLinesToText(lines));
    const indexed = indexDocumentPages(pagesText);

    return {
      ...indexed,
      title: cleanPdfTitle(file.name, metaTitle),
    };
  } finally {
    try {
      await pdfDoc.cleanup?.();
      await loadingTask.destroy?.();
    } catch {
      // Ignore cleanup errors after extraction
    }
  }
}
