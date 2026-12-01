/** A glossary entry. `id` is the kebab-case of `term` and is the anchor on /glossary. */
export interface GlossaryEntry {
  readonly id: string;
  readonly term: string;
  readonly aliases: readonly string[];
  readonly definition: string;
  /** Hebrew script, when the term has a Hebrew form. */
  readonly hebrew?: string;
}

/** A glossary term found in a text: `text.slice(start, end) === text`. */
export interface GlossarySpan {
  readonly start: number;
  readonly end: number;
  readonly text: string;
  readonly id: string;
}

/** All glossary entries, sorted A-Z by term (case-insensitive). */
export const GLOSSARY: readonly GlossaryEntry[];

/**
 * Whole-word, case-sensitive matches of glossary terms and aliases, longest first, ordered and non-overlapping.
 * With `seen`, ids already in it are skipped and each matched id is added. A non-string input returns [].
 */
export function findGlossaryTerms(text: unknown, seen?: Set<string>): GlossarySpan[];
