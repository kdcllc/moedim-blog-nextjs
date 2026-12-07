/** A curated Strong's lexicon entry. `id` is the lowercase Strong's number and is the anchor on /words. */
export interface WordEntry {
  readonly strongs: string;
  readonly id: string;
  readonly lang: "hebrew" | "greek";
  /** Pointed Hebrew or polytonic Greek, with no Strong's markup. */
  readonly lemma: string;
  readonly translit: string;
  /** Short English meaning, at most 80 characters. */
  readonly gloss: string;
}

/** A Strong's number found in a text: `text.slice(start, end)` is the matched characters, zeros included. */
export interface StrongsRef {
  readonly start: number;
  readonly end: number;
  readonly strongs: string;
}

/** A post that cites a word. `date` is omitted when the post has none. */
export interface WordPostRef {
  slug: string;
  title: string;
  date?: string;
}

/** One distinct Strong's number cited in the posts. Uncurated numbers have no translit or gloss. */
export interface WordIndexEntry {
  strongs: string;
  id: string;
  lang: "hebrew" | "greek";
  lemma?: string;
  translit?: string;
  gloss?: string;
  curated: boolean;
  posts: WordPostRef[];
}

/** Curated entries, Hebrew first then Greek, each by ascending number. */
export const WORDS: readonly WordEntry[];

/** Lowercase id of a Strong's number: "H6944" becomes "h6944". */
export function wordId(strongs: string): string;

/**
 * Whole-word Strong's numbers (H or G plus 1-5 digits) in text order. Leading zeros are dropped from `strongs`.
 * Out-of-range numbers (Hebrew 1-8674, Greek 1-5624) and lowercase letters are ignored.
 */
export function findStrongsRefs(text: string): StrongsRef[];

/** The curated entry for a Strong's number, or undefined. */
export function getWord(strongs: string): WordEntry | undefined;

/** Blue Letter Bible lexicon URL for a Strong's number. */
export function lexiconUrl(strongs: string): string;

/** One entry per distinct number cited in any post's content, Hebrew first then by number. Does not mutate `posts`. */
export function buildWordIndex(posts: { slug: string; title: string; date?: string; content: string }[]): WordIndexEntry[];

/** Meta description for a word page: name, Strong's number, meaning and citing-post count, at most 160 characters. */
export function wordDescription(entry: WordIndexEntry): string;
