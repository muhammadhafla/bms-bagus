import { sanitizeSearchQuery } from '@/lib/utils';

export type FilterMode = 'include' | 'exclude';

export interface ParsedSearchQuery {
  includeQuery: string;
  excludeTerms: string[];
}

const EXCLUDE_TOKEN_REGEX = /(?:^|\s)(?:-"([^"]*)"|-(\S*))/g;

/**
 * Memisahkan token negasi (`-kata` atau `-"frasa berspasi"`) dari query pencarian positif,
 * sekaligus mensterilkan karakter sintaks PostgREST agar aman dipakai di `.or()` / `.not()`.
 */
export function parseSearchTokens(rawQuery?: string | null): ParsedSearchQuery {
  if (!rawQuery) {
    return { includeQuery: '', excludeTerms: [] };
  }

  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return { includeQuery: '', excludeTerms: [] };
  }

  const excludeTerms: string[] = [];
  const seenExcludes = new Set<string>();
  let hasMatches = false;

  const remaining = trimmed.replace(
    EXCLUDE_TOKEN_REGEX,
    (_fullMatch, quotedTerm?: string, singleTerm?: string) => {
      hasMatches = true;
      const rawCandidate = (quotedTerm ?? singleTerm ?? '').replace(/^-+/, '');
      const cleaned = sanitizeSearchQuery(rawCandidate)
        .replace(/\*/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();

      if (cleaned && !seenExcludes.has(cleaned)) {
        seenExcludes.add(cleaned);
        excludeTerms.push(cleaned);
      }

      return ' ';
    },
  );

  if (!hasMatches) {
    return {
      includeQuery: sanitizeSearchQuery(rawQuery).toLowerCase(),
      excludeTerms: [],
    };
  }

  const normalizedRemaining = remaining.replace(/\s+/g, ' ').trim();
  return {
    includeQuery: sanitizeSearchQuery(normalizedRemaining).toLowerCase(),
    excludeTerms,
  };
}

/**
 * Menghapus token `-kata` tertentu dari string pencarian secara bersih.
 */
export function removeExcludeTermFromSearch(rawQuery: string, termToRemove: string): string {
  const target = termToRemove.trim().toLowerCase();
  if (!rawQuery || !target) return rawQuery;

  const next = rawQuery.replace(
    EXCLUDE_TOKEN_REGEX,
    (fullMatch, quotedTerm?: string, singleTerm?: string) => {
      const rawCandidate = quotedTerm ?? singleTerm ?? '';
      const cleaned = sanitizeSearchQuery(rawCandidate)
        .replace(/\*/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
      return cleaned === target ? ' ' : fullMatch;
    },
  );

  return next.replace(/\s+/g, ' ').trim();
}

/**
 * Mem-parse parameter URL `kategori` (tunggal atau berulang) dan `kategoriMode`.
 */
export function parseCategorySearchParams(
  rawKategori?: string | string[],
  rawMode?: string | string[],
): { categoryNames: string[]; categoryMode: FilterMode } {
  const rawList = Array.isArray(rawKategori)
    ? rawKategori
    : typeof rawKategori === 'string'
      ? [rawKategori]
      : [];

  const seen = new Set<string>();
  const categoryNames: string[] = [];

  for (const item of rawList) {
    const trimmed = item.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      categoryNames.push(trimmed);
    }
  }

  const modeValue = Array.isArray(rawMode) ? rawMode[0] : rawMode;
  const categoryMode: FilterMode = modeValue === 'exclude' ? 'exclude' : 'include';

  return { categoryNames, categoryMode };
}

/**
 * Mengembalikan salinan daftar nama kategori terurut untuk konsistensi React Query key.
 */
export function normalizeCategoryKeyNames(categoryNames?: string[]): string[] {
  if (!categoryNames || categoryNames.length === 0) return [];
  return Array.from(new Set(categoryNames.map((n) => n.trim()).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b),
  );
}
