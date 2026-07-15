export function normalizeSearchText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function searchScore(query: string, values: Array<string | undefined | null>): number {
  const normalizedQuery = normalizeSearchText(query);

  if (!normalizedQuery) {
    return 0;
  }

  const haystack = normalizeSearchText(values.filter(Boolean).join(' '));

  if (!haystack) {
    return 0;
  }

  if (haystack === normalizedQuery) {
    return 100;
  }
  if (haystack.startsWith(normalizedQuery)) {
    return 80;
  }
  if (haystack.includes(normalizedQuery)) {
    return 60;
  }

  const queryTerms = normalizedQuery.split(' ');
  const matchedTerms = queryTerms.filter(term =>
    haystack.split(' ').some(word => word.startsWith(term) || word.includes(term)),
  );

  return matchedTerms.length > 0
    ? Math.round((matchedTerms.length / queryTerms.length) * 45)
    : 0;
}

export function filterBySearchScore<T>(
  items: T[],
  query: string,
  values: (item: T) => Array<string | undefined | null>,
): T[] {
  if (!query.trim()) {
    return items;
  }

  return items
    .map(item => ({item, score: searchScore(query, values(item))}))
    .filter(entry => entry.score > 0)
    .sort((left, right) => right.score - left.score)
    .map(entry => entry.item);
}
