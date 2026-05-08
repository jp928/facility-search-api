import { TOKENIZER } from './facilities.constants';

const NON_ALNUM = /[^\p{L}\p{N}]+/gu;

export function normalize(input: string): string {
  if (!input) return '';
  return input
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(NON_ALNUM, ' ')
    .trim();
}

export function tokenizeName(name: string): string[] {
  const normalized = normalize(name);
  if (!normalized) return [];
  const words = normalized.split(' ').filter(Boolean);
  const out = new Set<string>();
  for (const word of words) {
    if (word.length < TOKENIZER.MIN_GRAM) {
      out.add(word);
      continue;
    }
    const max = Math.min(word.length, TOKENIZER.MAX_GRAM);
    for (let len = TOKENIZER.MIN_GRAM; len <= max; len++) {
      out.add(word.slice(0, len));
    }
  }
  return Array.from(out);
}

export function tokenizeQuery(q: string | undefined): string[] {
  const normalized = normalize(q ?? '');
  if (!normalized) return [];
  return normalized
    .split(' ')
    .filter(Boolean)
    .map((term) => term.slice(0, TOKENIZER.MAX_GRAM));
}
