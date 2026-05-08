import { tokenizeName, tokenizeQuery, normalize } from './tokenizer';

describe('normalize', () => {
  it('lowercases and strips diacritics', () => {
    expect(normalize('Café Olé')).toBe('cafe ole');
  });

  it('collapses non-alphanumeric to single spaces and trims', () => {
    expect(normalize('  City — Fitness/Central  ')).toBe('city fitness central');
  });

  it('returns empty string for empty input', () => {
    expect(normalize('')).toBe('');
  });
});

describe('tokenizeName', () => {
  it('produces edge-n-grams (2..10) for each word, deduped', () => {
    const tokens = tokenizeName('City Fitness Central');
    expect(tokens).toEqual(
      expect.arrayContaining([
        'ci', 'cit', 'city',
        'fi', 'fit', 'fitn', 'fitne', 'fitnes', 'fitness',
        'ce', 'cen', 'cent', 'centr', 'centra', 'central',
      ]),
    );
    expect(new Set(tokens).size).toBe(tokens.length); // deduped
  });

  it('keeps short words (< MIN_GRAM) whole', () => {
    expect(tokenizeName('A b cd')).toEqual(expect.arrayContaining(['a', 'b', 'cd']));
  });

  it('caps grams at MAX_GRAM', () => {
    const tokens = tokenizeName('Aquaaerobicsxyz');
    const longest = tokens.reduce((m: number, t: string | any[]) => Math.max(m, t.length), 0);
    expect(longest).toBeLessThanOrEqual(10);
  });

  it('returns [] for empty input', () => {
    expect(tokenizeName('')).toEqual([]);
  });
});

describe('tokenizeQuery', () => {
  it('returns one normalized term per input word', () => {
    expect(tokenizeQuery('Harbour View')).toEqual(['harbour', 'view']);
  });

  it('truncates each term to MAX_GRAM so long input still matches stored prefixes', () => {
    expect(tokenizeQuery('aquaaerobicsxyz')).toEqual(['aquaaerobi']);
  });

  it('drops empty tokens', () => {
    expect(tokenizeQuery('  ,  ')).toEqual([]);
  });

  it('returns [] for undefined or empty', () => {
    expect(tokenizeQuery(undefined)).toEqual([]);
    expect(tokenizeQuery('')).toEqual([]);
  });
});
