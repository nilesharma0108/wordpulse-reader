import type { SavedWord } from './types';

const VOCAB_STORAGE_KEY = 'wordpulse_vocabulary_v1';

export interface DictionaryDefinitionOption {
  partOfSpeech: string;
  definition: string;
  example?: string;
}

export interface DictionaryLookupResult {
  status: 'found' | 'not_found' | 'offline';
  word: string;
  phonetic?: string;
  partOfSpeech?: string;
  definitions: DictionaryDefinitionOption[];
  message?: string;
}

/**
 * Normalizes a tapped RSVP or context word for dictionary lookup by stripping
 * surrounding punctuation, quotes, brackets, and trailing compound hyphens.
 */
export function cleanLookupWord(rawWord: string): string {
  if (!rawWord) return '';
  return rawWord
    .trim()
    .replace(/^[^\p{L}\p{N}]+/gu, '')
    .replace(/[^\p{L}\p{N}]+$/gu, '')
    .replace(/[’']s$/iu, '')
    .trim();
}

interface RawDictionaryEntry {
  word?: string;
  phonetic?: string;
  phonetics?: Array<{ text?: string }>;
  meanings?: Array<{
    partOfSpeech?: string;
    definitions?: Array<{
      definition?: string;
      example?: string;
    }>;
  }>;
}

/**
 * Pure parser for the Free Dictionary API JSON payload.
 */
export function parseDictionaryApiResponse(
  word: string,
  payload: unknown,
): DictionaryLookupResult {
  if (!Array.isArray(payload) || payload.length === 0) {
    return {
      status: 'not_found',
      word,
      definitions: [],
      message: 'No dictionary entry found. You can add your own definition or note below.',
    };
  }

  const first = payload[0] as RawDictionaryEntry;
  const phonetic =
    first.phonetic?.trim() ||
    first.phonetics?.find((p) => typeof p.text === 'string' && p.text.trim().length > 0)?.text?.trim();

  const definitions: DictionaryDefinitionOption[] = [];
  for (const entry of payload as RawDictionaryEntry[]) {
    for (const meaning of entry.meanings ?? []) {
      const pos = meaning.partOfSpeech?.trim() || '';
      for (const def of meaning.definitions ?? []) {
        const text = def.definition?.trim();
        if (text) {
          definitions.push({
            partOfSpeech: pos,
            definition: text,
            example: def.example?.trim(),
          });
        }
        if (definitions.length >= 4) break;
      }
      if (definitions.length >= 4) break;
    }
    if (definitions.length >= 4) break;
  }

  if (definitions.length === 0) {
    return {
      status: 'not_found',
      word,
      phonetic,
      definitions: [],
      message: 'No definition text returned. You can write a custom note below.',
    };
  }

  return {
    status: 'found',
    word: first.word?.trim() || word,
    phonetic,
    partOfSpeech: definitions[0].partOfSpeech || undefined,
    definitions,
  };
}

/**
 * Fetches word phonetic, part of speech, and definitions from the public
 * Free Dictionary API with graceful offline and not-found fallbacks.
 */
export async function fetchDictionaryDefinition(
  rawWord: string,
  signal?: AbortSignal,
): Promise<DictionaryLookupResult> {
  const cleaned = cleanLookupWord(rawWord);
  if (!cleaned) {
    return {
      status: 'not_found',
      word: rawWord.trim(),
      definitions: [],
      message: 'Select a valid word to look up, or type a custom note below.',
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      status: 'offline',
      word: cleaned,
      definitions: [],
      message: 'You appear to be offline. Type a custom definition or note below to save this word.',
    };
  }

  const query = encodeURIComponent(cleaned.toLowerCase());
  const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${query}`;

  const timeoutController = new AbortController();
  let timedOut = false;
  const timeoutId = globalThis.setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, 4000);

  const forwardAbort = () => timeoutController.abort();
  signal?.addEventListener('abort', forwardAbort, { once: true });

  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: timeoutController.signal,
      headers: { Accept: 'application/json' },
    });

    if (response.status === 404) {
      return {
        status: 'not_found',
        word: cleaned,
        definitions: [],
        message: `No dictionary entry found for "${cleaned}". You can type your own definition or note below.`,
      };
    }

    if (!response.ok) {
      return {
        status: 'offline',
        word: cleaned,
        definitions: [],
        message: 'Dictionary lookup is temporarily unavailable. Enter a custom definition or note below.',
      };
    }

    const data: unknown = await response.json();
    return parseDictionaryApiResponse(cleaned, data);
  } catch (err) {
    if (!timedOut && signal?.aborted) {
      throw err;
    }
    return {
      status: 'offline',
      word: cleaned,
      definitions: [],
      message: 'Could not reach the dictionary service. You can still type and save your own definition below.',
    };
  } finally {
    globalThis.clearTimeout(timeoutId);
    signal?.removeEventListener('abort', forwardAbort);
  }
}

export function upsertSavedWord(
  list: SavedWord[],
  input: {
    word: string;
    phonetic?: string;
    partOfSpeech?: string;
    definition: string;
    bookId: string;
    bookTitle: string;
    pageNumber: number;
  },
  now: number = Date.now(),
): SavedWord[] {
  const normalizedKey = input.word.trim().toLowerCase();
  const existingIdx = list.findIndex((item) => item.word.toLowerCase() === normalizedKey);

  if (existingIdx >= 0) {
    const existing = list[existingIdx];
    const updated: SavedWord = {
      ...existing,
      word: input.word.trim(),
      phonetic: input.phonetic ?? existing.phonetic,
      partOfSpeech: input.partOfSpeech ?? existing.partOfSpeech,
      definition: input.definition.trim(),
      bookId: input.bookId,
      bookTitle: input.bookTitle,
      pageNumber: input.pageNumber,
      updatedAt: now,
    };
    return [updated, ...list.filter((_, idx) => idx !== existingIdx)];
  }

  const created: SavedWord = {
    id: `word-${now}-${Math.random().toString(36).slice(2, 7)}`,
    word: input.word.trim(),
    phonetic: input.phonetic,
    partOfSpeech: input.partOfSpeech,
    definition: input.definition.trim(),
    bookId: input.bookId,
    bookTitle: input.bookTitle,
    pageNumber: input.pageNumber,
    savedAt: now,
    updatedAt: now,
  };

  return [created, ...list];
}

export function filterSavedWords(
  list: SavedWord[],
  query: string,
  bookFilter: string = 'all',
): SavedWord[] {
  const q = query.trim().toLowerCase();
  return list.filter((item) => {
    if (bookFilter !== 'all' && item.bookTitle !== bookFilter) {
      return false;
    }
    if (!q) return true;
    return (
      item.word.toLowerCase().includes(q) ||
      item.definition.toLowerCase().includes(q) ||
      item.bookTitle.toLowerCase().includes(q) ||
      (item.partOfSpeech?.toLowerCase().includes(q) ?? false)
    );
  });
}

export function loadSavedWords(): SavedWord[] {
  try {
    const raw = localStorage.getItem(VOCAB_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedWord =>
        item &&
        typeof item.id === 'string' &&
        typeof item.word === 'string' &&
        typeof item.definition === 'string',
    );
  } catch {
    return [];
  }
}

export function saveSavedWords(words: SavedWord[]): void {
  try {
    localStorage.setItem(VOCAB_STORAGE_KEY, JSON.stringify(words));
  } catch {
    // Ignore local storage errors
  }
}
