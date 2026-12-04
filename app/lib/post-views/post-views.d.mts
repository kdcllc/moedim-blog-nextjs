/** The post list layouts a reader can pick. */
export type PostView = "magazine" | "grid" | "list" | "compact";

/** Every layout id, in switcher order. */
export declare const POST_VIEWS: readonly PostView[];

/** The layout used for the server render and when nothing valid is stored. */
export declare const DEFAULT_POST_VIEW: "magazine";

/** Visible switcher label per layout. */
export declare const POST_VIEW_LABELS: Readonly<Record<PostView, string>>;

/** localStorage key holding the chosen layout. */
export declare const POST_VIEW_STORAGE_KEY: "post-view";

/** Attribute on the root element carrying the chosen layout. */
export declare const POST_VIEW_ATTRIBUTE: "data-post-view";

/** True only for the four layout ids (strict string equality). */
export declare function isPostView(value: unknown): value is PostView;

/** ES5 pre-paint script: applies a stored valid layout to the root element; a silent no-op on any error. */
export declare function postViewInitScript(): string;
