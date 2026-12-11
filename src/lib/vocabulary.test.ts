import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanLookupWord,
  parseDictionaryApiResponse,
  upsertSavedWord,
  filterSavedWords,
} from './vocabulary';

test('cleanLookupWord strips quotes, punctuation, possessive suffix, and compound trailing hyphens', () => {
  assert.equal(cleanLookupWord('word-'), 'word');
  assert.equal(cleanLookupWord('“saccades,”'), 'saccades');
  assert.equal(cleanLookupWord('(fixations).'), 'fixations');
  assert.equal(cleanLookupWord("reader's"), 'reader');
});

test('parseDictionaryApiResponse extracts phonetic, part of speech, and definitions', () => {
  const payload = [
    {
      word: 'saccade',
      phonetic: '/səˈkɑːd/',
      meanings: [
        {
          partOfSpeech: 'noun',
          definitions: [
            {
              definition: 'A rapid movement of the eye between fixation points.',
              example: 'Reading consists of alternating fixations and saccades.',
            },
          ],
        },
      ],
    },
  ];

  const result = parseDictionaryApiResponse('saccade', payload);
  assert.equal(result.status, 'found');
  assert.equal(result.phonetic, '/səˈkɑːd/');
  assert.equal(result.partOfSpeech, 'noun');
  assert.equal(result.definitions.length, 1);
  assert.match(result.definitions[0].definition, /rapid movement/i);
});

test('upsertSavedWord and filterSavedWords save, update without duplicates, and search', () => {
  let list = upsertSavedWord(
    [],
    {
      word: 'saccade',
      phonetic: '/səˈkɑːd/',
      partOfSpeech: 'noun',
      definition: 'A rapid movement of the eye between fixation points.',
      bookId: 'b1',
      bookTitle: 'The Mechanics of Human Reading',
      pageNumber: 1,
    },
    1000,
  );
  assert.equal(list.length, 1);

  // Updating same word (case-insensitive) updates in place
  list = upsertSavedWord(
    list,
    {
      word: 'Saccade',
      definition: 'Rapid ballistic eye jump during reading.',
      bookId: 'b1',
      bookTitle: 'The Mechanics of Human Reading',
      pageNumber: 2,
    },
    2000,
  );
  assert.equal(list.length, 1);
  assert.equal(list[0].definition, 'Rapid ballistic eye jump during reading.');
  assert.equal(list[0].pageNumber, 2);

  assert.equal(filterSavedWords(list, 'ballistic').length, 1);
  assert.equal(filterSavedWords(list, 'mechanics').length, 1);
  assert.equal(filterSavedWords(list, 'nonexistent').length, 0);
});
