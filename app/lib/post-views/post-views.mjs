// Post list layouts shared by the home page, the view switcher and their tests. Types live in post-views.d.mts.
// No imports and no environment access at module level: the browser-only code lives in the returned script text.

export const POST_VIEWS = Object.freeze(["magazine", "grid", "list", "compact"]);

export const DEFAULT_POST_VIEW = "magazine";

export const POST_VIEW_LABELS = Object.freeze({
  magazine: "Magazine",
  grid: "Grid",
  list: "List",
  compact: "Compact",
});

export const POST_VIEW_STORAGE_KEY = "post-view";

export const POST_VIEW_ATTRIBUTE = "data-post-view";

export function isPostView(value) {
  return typeof value === "string" && POST_VIEWS.includes(value);
}

export function postViewInitScript() {
  return (
    "try{" +
    "var v=localStorage.getItem(" + JSON.stringify(POST_VIEW_STORAGE_KEY) + ");" +
    "if(" + JSON.stringify(POST_VIEWS) + ".indexOf(v)!==-1){" +
    "document.documentElement.setAttribute(" + JSON.stringify(POST_VIEW_ATTRIBUTE) + ",v);" +
    "}" +
    "}catch(e){}"
  );
}
