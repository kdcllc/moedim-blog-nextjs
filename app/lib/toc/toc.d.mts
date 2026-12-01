/** A heading found in a post: `id` is the unique anchor the renderer gives it. */
export interface Heading {
  readonly depth: number;
  readonly text: string;
  readonly id: string;
}

/** A table-of-contents entry (an h2 or h3 heading with non-empty text). */
export interface TocEntry {
  readonly depth: 2 | 3;
  readonly text: string;
  readonly id: string;
}

/** Minimum number of TOC entries for a post to show a table of contents. */
export const TOC_MIN: 3;

/** Slug of one heading's text; `section` when nothing is left. */
export function headingSlug(text: string): string;

/** A slugger giving unique slugs within one post: repeats get -2, -3, and so on. */
export function createSlugger(): (text: string) => string;

/** Strips inline markdown from a heading's source text. */
export function headingPlainText(markdownInline: string): string;

/** A parsed markdown-to-jsx node, as far as heading text needs it. */
export interface HeadingSourceNode {
  readonly type: number;
  readonly text?: string;
  readonly children?: readonly HeadingSourceNode[];
}

/** The plain text a parsed heading node renders (images excluded). */
export function headingNodeText(node: HeadingSourceNode): string;

/** Headings (h1-h6) in document order, parsed by markdown-to-jsx, at any nesting. */
export function extractHeadings(markdown: string): Heading[];

/** The h2 and h3 headings with non-empty text. */
export function tocEntries(markdown: string): TocEntry[];
