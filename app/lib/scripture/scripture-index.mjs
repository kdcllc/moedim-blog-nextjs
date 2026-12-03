// Passage -> posts index behind the /scripture page. Types live in scripture-index.d.mts.
// Pure: callers pass in the posts; no environment access.
import { BOOKS, findScriptureRefs, scriptureUrl } from "./scripture.mjs";
import { APOCRYPHA, apocryphaUrl, findApocryphaRefs } from "./apocrypha.mjs";

const FENCE = /^ {0,3}(`{3,}(?=[^`\n]*$)|~{3,})[^\n]*\n(?:[\s\S]*?^ {0,3}\1[`~]*[ \t]*(?:\n|$)|[\s\S]*$)/gm;
const INLINE_CODE = /(?<!`)(`+)(?!`)(?:(?!\n[ \t]*\n)[\s\S])+?(?<!`)\1(?!`)/g;

export function citableText(markdown) {
  if (typeof markdown !== "string") return "";
  return markdown.replace(FENCE, "\n").replace(INLINE_CODE, " ");
}

function bookId(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function timeOf(post) {
  const time = new Date(post.date).getTime();
  return Number.isNaN(time) ? null : time;
}

// Date ascending; unparseable dates sort last; ties by slug.
function comparePosts(a, b) {
  const ta = timeOf(a);
  const tb = timeOf(b);
  if (ta !== tb) {
    if (ta === null) return 1;
    if (tb === null) return -1;
    return ta - tb;
  }
  return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
}

// Label and sort key for one ref as seen under `chapter`.
function describe(ref) {
  const c = ref.chapter;
  if (typeof ref.chapterEnd === "number" && ref.chapterEnd > c) {
    return { label: `${c}–${ref.chapterEnd}`, key: [0, ref.chapterEnd, c] };
  }
  if (typeof ref.verse !== "number") return { label: `${c}`, key: [1, 0, 0] };
  const list = typeof ref.verses === "string" && ref.verses.includes(",") ? ref.verses : null;
  const end = typeof ref.verseEnd === "number" && ref.verseEnd > ref.verse ? ref.verseEnd : null;
  return {
    label: list !== null ? `${c}:${list.replaceAll("-", "–").replaceAll(",", ", ")}` : end === null ? `${c}:${ref.verse}` : `${c}:${ref.verse}–${end}`,
    key: [2, ref.verse, end === null ? 0 : end],
  };
}

function compareKeys(a, b) {
  for (let i = 0; i < 3; i++) if (a.key[i] !== b.key[i]) return a.key[i] - b.key[i];
  return 0;
}

function buildIndex(posts, findRefs, books, urlFor) {
  if (!Array.isArray(posts)) return [];
  // book -> chapter -> slug -> { post, labels: Map(label -> key) }
  const byBook = new Map();
  for (const post of posts) {
    if (typeof post !== "object" || post === null || typeof post.content !== "string" || !post.content) continue;
    for (const ref of findRefs(citableText(post.content))) {
      const last = typeof ref.chapterEnd === "number" && ref.chapterEnd > ref.chapter ? ref.chapterEnd : ref.chapter;
      const { label, key } = describe(ref);
      if (!byBook.has(ref.book)) byBook.set(ref.book, new Map());
      const chapters = byBook.get(ref.book);
      for (let chapter = ref.chapter; chapter <= last; chapter++) {
        if (!chapters.has(chapter)) chapters.set(chapter, new Map());
        const entries = chapters.get(chapter);
        if (!entries.has(post.slug)) entries.set(post.slug, { post, labels: new Map() });
        entries.get(post.slug).labels.set(label, key);
      }
    }
  }
  const result = [];
  for (const { name } of books) {
    const chapters = byBook.get(name);
    if (!chapters) continue;
    result.push({
      book: name,
      id: bookId(name),
      chapters: [...chapters.keys()]
        .sort((a, b) => a - b)
        .map((chapter) => ({
          chapter,
          url: urlFor(name, chapter),
          posts: [...chapters.get(chapter).values()]
            .sort((a, b) => comparePosts(a.post, b.post))
            .map(({ post, labels }) => ({
              slug: post.slug,
              title: post.title,
              date: post.date,
              refs: [...labels.entries()]
                .map(([label, key]) => ({ label, key }))
                .sort(compareKeys)
                .map((entry) => entry.label),
            })),
        })),
    });
  }
  return result;
}

export function buildScriptureIndex(posts) {
  return buildIndex(posts, findScriptureRefs, BOOKS, scriptureUrl);
}

// Same shape as buildScriptureIndex, for the Apocrypha books (Bible Gateway chapter links).
export function buildApocryphaIndex(posts) {
  return buildIndex(posts, findApocryphaRefs, APOCRYPHA, apocryphaUrl);
}
