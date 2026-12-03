/** One Apocrypha (deuterocanonical) book as listed by Bible Gateway's NRSVue. */
export interface ApocryphaBook {
  /** Canonical English name, e.g. "1 Maccabees". */
  readonly name: string;
  /** Other full names, e.g. "Ecclesiasticus". */
  readonly aliases: readonly string[];
  /** Abbreviations (include `short`); a reference using one needs a verse. */
  readonly abbrevs: readonly string[];
  /** SBL abbreviation used for short labels, e.g. "1 Macc". */
  readonly short: string;
  /** Number of chapters. */
  readonly chapters: number;
  /** Book name used in the Bible Gateway search (equals `name`). */
  readonly gateway: string;
}

/** An Apocrypha reference found in text; `text === input.slice(start, end)`. */
export interface ApocryphaRef {
  start: number;
  end: number;
  text: string;
  /** Canonical book name (an `APOCRYPHA` entry name). */
  book: string;
  chapter: number;
  /** Last chapter of a chapter range such as "1 Maccabees 4-6" (full names only). */
  chapterEnd?: number;
  verse?: number;
  verseEnd?: number;
  /** Verse spec (first verse/range plus same-chapter list items), e.g. "52-56,59"; absent without a verse. */
  verses?: string;
  /** Bible Gateway NRSVue link. */
  url: string;
  source: "apocrypha";
}

/** The 17 Apocrypha books in Bible Gateway NRSVue order. */
export const APOCRYPHA: readonly ApocryphaBook[];

/** Bible Gateway NRSVue link for a passage; `verse` is a number or verse spec string. Unknown book yields `null`. */
export function apocryphaUrl(book: string, chapter: number, verse?: number | string, verseEnd?: number): string | null;

/** Ordered, non-overlapping Apocrypha references in `text`; a non-string yields `[]`. */
export function findApocryphaRefs(text: unknown): ApocryphaRef[];
