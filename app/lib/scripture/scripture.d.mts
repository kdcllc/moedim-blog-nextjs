import type { ApocryphaRef } from "./apocrypha.mjs";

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
  /** URL verse spec (first verse/range plus same-chapter list items), e.g. "28,31-39"; absent without a verse. */
  verses?: string;
  /** Link to the passage in the Hebrew Bible Reader (bible.moedim.dev): `/{Book-Slug}/{chapter}` plus `/{verses}` when a verse is given (no `#` anchor). */
  url: string;
}

/** A canonical reference tagged `source: "bible"`. */
export type BibleRef = ScriptureRef & { source: "bible" };

/** A reference found by `findPassageRefs`, discriminated by `source`. */
export type PassageRef = BibleRef | ApocryphaRef;

/** The 66 books in canonical order. */
export const BOOKS: readonly BibleBook[];

/** Link to the passage in the Hebrew Bible Reader (bible.moedim.dev): `/{Book-Slug}/{chapter}` plus `/{verses}` when a verse is given (no `#` anchor). */
export function scriptureUrl(book: string, chapter: number, verse?: number | string, verseEnd?: number): string;

/** Ordered, non-overlapping references in `text`; a non-string yields `[]`. */
export function findScriptureRefs(text: unknown): ScriptureRef[];

/** Canonical and Apocrypha references merged, ordered and non-overlapping (longer span wins, ties go to `bible`); a non-string yields `[]`. */
export function findPassageRefs(text: unknown): PassageRef[];
