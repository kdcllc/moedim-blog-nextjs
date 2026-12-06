/** The frontmatter key that marks a post as a draft. */
export declare const DRAFT_FIELD: "draft";

/** True when `draft` is the boolean `true` or a string whose trimmed, lower-cased value is "true"; otherwise false; never throws for plain frontmatter data. */
export declare function isDraft(data: unknown): boolean;
