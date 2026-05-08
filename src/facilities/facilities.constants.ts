export const TOKENIZER = {
  MIN_GRAM: 2,
  MAX_GRAM: 10,
} as const;

export const SEARCH = {
  MAX_CANDIDATES: 1000,
  DEFAULT_PAGE: 1,
  DEFAULT_LIMIT: 20,
  MAX_LIMIT: 100,
} as const;

export const CACHE_TTL_SECONDS = {
  DETAIL: 300,
  SEARCH: 60,
} as const;

export const CACHE_KEY_PREFIX = {
  DETAIL: 'facility:detail',
  SEARCH: 'facility:search',
} as const;
