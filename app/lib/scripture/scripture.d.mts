/** One book of the Bible. */
export interface BibleBook {
  /** Canonical English name, e.g. "1 Samuel". */
  readonly name: string;
  /** Other full names that may stand with a chapter only, e.g. "Song of Solomon". */
  readonly aliases: readonly string[];
  /** Abbreviations; a reference using one needs a verse. */
  readonly abbrevs: readonly string[];
  /** Number of chapters. */
  readonly chapters: number;
}

/** A scripture reference found in text; `text === input.slice(start, end)`. */
export interface ScriptureRef {
  start: number;
  end: number;
  text: string;
  /** Canonical book name (a `BOOKS` entry name). */
  book: string;
  chapter: number;
  /** Last chapter of a chapter range such as "Genesis 15-17" (full names only). */
  chapterEnd?: number;
  verse?: number;
  verseEnd?: number;
  /** Link to the passage in the Moedim Bible (bible.moedim.dev): chapter page, `#v{verse}` anchor when a verse is given. */
  url: string;
}

/** The 66 books in canonical order. */
export const BOOKS: readonly BibleBook[];

/** Link to the passage in the Moedim Bible (bible.moedim.dev): chapter page, `#v{verse}` anchor when a verse is given. */
export function scriptureUrl(book: string, chapter: number, verse?: number, verseEnd?: number): string;

/** Ordered, non-overlapping references in `text`; a non-string yields `[]`. */
export function findScriptureRefs(text: unknown): ScriptureRef[];
