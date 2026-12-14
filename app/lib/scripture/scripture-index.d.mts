/** The fields the index reads from a post. */
export interface IndexPost {
  slug: string;
  title: string;
  date: string;
  /** Markdown body (no frontmatter). */
  content: string;
}

/** A post citing a chapter, with the passages it cites there. */
export interface IndexPostEntry {
  slug: string;
  title: string;
  date: string;
  /** Deduplicated labels such as "23", "23:5", "23:10–11", "8:28, 31–39" (verse list) or "15–17" (en dash). */
  refs: string[];
}

/** One chapter of a book and the posts that cite it (date ascending, ties by slug). */
export interface IndexChapter {
  chapter: number;
  /** Hebrew Bible Reader (bible.moedim.dev) link for the chapter. */
  url: string;
  posts: IndexPostEntry[];
}

/** A cited book with its cited chapters in ascending order. */
export interface IndexBook {
  /** Canonical book name. */
  book: string;
  /** URL-friendly id, e.g. "1-samuel". */
  id: string;
  chapters: IndexChapter[];
}

/** `markdown` without fenced code blocks and inline code spans; "" for a non-string. */
export function citableText(markdown: unknown): string;

/** Passage -> posts index in canonical book order; only cited books appear. Never mutates its input; a non-array yields `[]`. */
export function buildScriptureIndex(posts: readonly IndexPost[]): IndexBook[];

/** Apocrypha passage -> posts index in `APOCRYPHA` order (chapter urls are Bible Gateway NRSVue links); only cited books appear. Never mutates its input; a non-array yields `[]`. */
export function buildApocryphaIndex(posts: readonly IndexPost[]): IndexBook[];
