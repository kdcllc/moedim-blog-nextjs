// Scripture reference finder shared by the reader tools and their tests. Types live in scripture.d.mts.
// No environment access: callers pass in plain text. The only import is the pure ./apocrypha.mjs.

import { findApocryphaRefs } from "./apocrypha.mjs";

function book(name, chapters, aliases, abbrevs) {
  return Object.freeze({
    name,
    aliases: Object.freeze(aliases),
    abbrevs: Object.freeze(abbrevs),
    chapters,
  });
}

export const BOOKS = Object.freeze([
  book("Genesis", 50, [], ["Gen", "Gn"]),
  book("Exodus", 40, [], ["Exod", "Exo", "Ex"]),
  book("Leviticus", 27, [], ["Lev", "Lv"]),
  book("Numbers", 36, [], ["Num", "Nm"]),
  book("Deuteronomy", 34, [], ["Deut", "Dt"]),
  book("Joshua", 24, [], ["Josh", "Jos"]),
  book("Judges", 21, [], ["Judg", "Jdg"]),
  book("Ruth", 4, [], []),
  book("1 Samuel", 31, [], ["1 Sam", "1 Sm"]),
  book("2 Samuel", 24, [], ["2 Sam", "2 Sm"]),
  book("1 Kings", 22, [], ["1 Kgs", "1 Ki"]),
  book("2 Kings", 25, [], ["2 Kgs", "2 Ki"]),
  book("1 Chronicles", 29, [], ["1 Chron", "1 Chr"]),
  book("2 Chronicles", 36, [], ["2 Chron", "2 Chr"]),
  book("Ezra", 10, [], []),
  book("Nehemiah", 13, [], ["Neh"]),
  book("Esther", 10, [], ["Esth", "Est"]),
  book("Job", 42, [], []),
  book("Psalms", 150, ["Psalm"], ["Pss", "Psa", "Ps"]),
  book("Proverbs", 31, [], ["Prov", "Prv", "Pr"]),
  book("Ecclesiastes", 12, [], ["Eccles", "Eccl", "Ecc"]),
  book("Song of Songs", 8, ["Song of Solomon"], ["Song", "SoS"]),
  book("Isaiah", 66, [], ["Isa", "Is."]),
  book("Jeremiah", 52, [], ["Jer"]),
  book("Lamentations", 5, [], ["Lam"]),
  book("Ezekiel", 48, [], ["Ezek", "Eze"]),
  book("Daniel", 12, [], ["Dan"]),
  book("Hosea", 14, [], ["Hos"]),
  book("Joel", 3, [], []),
  book("Amos", 9, [], []),
  book("Obadiah", 1, [], ["Obad", "Ob"]),
  book("Jonah", 4, [], ["Jnh"]),
  book("Micah", 7, [], ["Mic"]),
  book("Nahum", 3, [], ["Nah"]),
  book("Habakkuk", 3, [], ["Hab"]),
  book("Zephaniah", 3, [], ["Zeph", "Zep"]),
  book("Haggai", 2, [], ["Hag"]),
  book("Zechariah", 14, [], ["Zech", "Zec"]),
  book("Malachi", 4, [], ["Mal"]),
  book("Matthew", 28, [], ["Matt", "Mat", "Mt"]),
  book("Mark", 16, [], ["Mk"]),
  book("Luke", 24, [], ["Lk"]),
  book("John", 21, [], ["Jn"]),
  book("Acts", 28, [], []),
  book("Romans", 16, [], ["Rom", "Ro"]),
  book("1 Corinthians", 16, [], ["1 Cor"]),
  book("2 Corinthians", 13, [], ["2 Cor"]),
  book("Galatians", 6, [], ["Gal"]),
  book("Ephesians", 6, [], ["Eph"]),
  book("Philippians", 4, [], ["Phil", "Php"]),
  book("Colossians", 4, [], ["Col"]),
  book("1 Thessalonians", 5, [], ["1 Thess", "1 Thes", "1 Th"]),
  book("2 Thessalonians", 3, [], ["2 Thess", "2 Thes", "2 Th"]),
  book("1 Timothy", 6, [], ["1 Tim", "1 Tm"]),
  book("2 Timothy", 4, [], ["2 Tim", "2 Tm"]),
  book("Titus", 3, [], ["Tit"]),
  book("Philemon", 1, [], ["Phlm", "Phm"]),
  book("Hebrews", 13, [], ["Heb"]),
  book("James", 5, [], ["Jas"]),
  book("1 Peter", 5, [], ["1 Pet", "1 Pt"]),
  book("2 Peter", 3, [], ["2 Pet", "2 Pt"]),
  book("1 John", 5, [], ["1 Jn"]),
  book("2 John", 1, [], ["2 Jn"]),
  book("3 John", 1, [], ["3 Jn"]),
  book("Jude", 1, [], []),
  book("Revelation", 22, [], ["Rev", "Rv"]),
]);

const ROMAN = { I: "1", II: "2", III: "3" };

// base form (without any 1/2/3 prefix) + prefix number -> { book, abbrev }.
const FORMS = new Map();

function addForm(form, bookEntry, abbrev) {
  const match = /^([123]) (.+)$/.exec(form);
  const number = match ? match[1] : "";
  const base = match ? match[2] : form;
  FORMS.set(`${number}|${base}`, { book: bookEntry, abbrev });
}

for (const entry of BOOKS) {
  addForm(entry.name, entry, false);
  for (const alias of entry.aliases) addForm(alias, entry, false);
  for (const abbrev of entry.abbrevs) addForm(abbrev, entry, true);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const BASES = [...new Set([...FORMS.keys()].map((key) => key.slice(key.indexOf("|") + 1)))]
  .sort((a, b) => b.length - a.length || a.localeCompare(b))
  .map(escapeRegExp)
  .join("|");

// groups: 1 numeral prefix, 2 book base, 3 optional dot, 4 chapter, 5 verse, 6 verse suffix,
// 7 verseEnd, 8 verseEnd suffix, 9 chapterEnd. A space is optional after a dot ("Jn.19:19") and after the colon.
const REF = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:(III|II|I|[123])[ \\u00a0]?)?(${BASES})(\\.)?(?:(?<=\\.)[ \\u00a0]?|[ \\u00a0])(\\d+)` +
    `(?::[ \\u00a0]?(\\d+)([a-c])?(?:[-\\u2013](\\d+)([a-c])?)?|[-\\u2013](\\d+))?`,
  "gu",
);

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

const BIBLE_APP_URL = "https://bible.moedim.dev";

const SLUG_OVERRIDES = { "Song of Songs": "Song-of-Solomon" };

function bookSlug(bookName) {
  return Object.hasOwn(SLUG_OVERRIDES, bookName)
    ? SLUG_OVERRIDES[bookName]
    : String(bookName).replaceAll(" ", "-");
}

const VERSE_SPEC = /^\d+(-\d+)?(,\d+(-\d+)?)*$/;

// A verse spec is usable only when strictly ascending with no zeros: ends exceed starts, each item starts after the previous item ends.
function ascendingSpec(spec) {
  let prev = 0;
  for (const item of spec.split(",")) {
    const [a, b] = item.split("-").map(Number);
    if (a < 1 || a <= prev || (b !== undefined && b <= a)) return false;
    prev = b === undefined ? a : b;
  }
  return true;
}

// Canonical bible-refs path form: /<Book-Slug>/<chapter>[/<verses>], never a "#" anchor. `verse` is a number or a
// verse spec string ("28,31-39"); anything else yields the chapter URL.
export function scriptureUrl(bookName, chapter, verse, verseEnd) {
  const url = `${BIBLE_APP_URL}/${bookSlug(bookName)}/${chapter}`;
  if (typeof verse === "number") {
    if (!Number.isInteger(verse) || verse < 1) return url;
    return Number.isInteger(verseEnd) && verseEnd > verse ? `${url}/${verse}-${verseEnd}` : `${url}/${verse}`;
  }
  if (typeof verse === "string" && VERSE_SPEC.test(verse) && ascendingSpec(verse)) return `${url}/${verse}`;
  return url;
}

const LIST_ITEM = /,[ \u00a0]?(\d+)([a-c])?(?:[-\u2013](\d+)([a-c])?)?/uy;

// Same-chapter verse list continuation after the first verse/range. Returns { end, items } (items are spec strings).
function readVerseList(text, end, lastNumber) {
  const items = [];
  let position = end;
  let last = lastNumber;
  for (;;) {
    LIST_ITEM.lastIndex = position;
    const match = LIST_ITEM.exec(text);
    if (!match) break;
    const first = Number(match[1]);
    const second = match[3] === undefined ? undefined : Number(match[3]);
    if (!(first > last)) break;
    if (second !== undefined && !(second > first)) break;
    const itemEnd = position + match[0].length;
    if (!trailingOk(text, itemEnd)) break;
    const after = text.slice(itemEnd).match(/^[ \t\r\n\u00a0]*(\S)?/u)[1];
    if (after !== undefined && /\p{L}/u.test(after)) break;
    items.push(second === undefined ? String(first) : `${first}-${second}`);
    last = second ?? first;
    position = itemEnd;
  }
  return { end: position, items };
}

function trailingOk(text, end) {
  const next = text.charAt(end);
  if (next === "") return true;
  if (LETTER_OR_DIGIT.test(next)) return false;
  if (next === ":" && /\d/.test(text.charAt(end + 1))) return false;
  return true;
}

export function findScriptureRefs(text) {
  if (typeof text !== "string") return [];
  const refs = [];
  REF.lastIndex = 0;
  let match;
  while ((match = REF.exec(text)) !== null) {
    const [whole, prefix, base, dot, chapterText, verseText, , verseEndText, verseEndSuffix, chapterEndText] = match;
    const index = match.index;
    const number = prefix ? (ROMAN[prefix] ?? prefix) : "";
    const form = FORMS.get(`${number}|${base}`);
    const chapter = Number(chapterText);
    const verse = verseText === undefined ? undefined : Number(verseText);
    let verseEnd = verseEndText === undefined ? undefined : Number(verseEndText);
    let chapterEnd = chapterEndText === undefined ? undefined : Number(chapterEndText);
    let end = index + whole.length;

    // Drop a range whose end is not past its start; the reference ends before the "-".
    if (verse !== undefined && verseEnd !== undefined && !(verseEnd > verse)) {
      end -= verseEndText.length + (verseEndSuffix ? verseEndSuffix.length : 0) + 1;
      verseEnd = undefined;
    }
    if (chapterEnd !== undefined && !(form && !form.abbrev && chapterEnd > chapter && chapterEnd <= form.book.chapters)) {
      end -= chapterEndText.length + 1;
      chapterEnd = undefined;
    }

    let valid =
      form !== undefined &&
      chapter >= 1 &&
      chapter <= form.book.chapters &&
      (verse === undefined || verse >= 1) &&
      (!form.abbrev || verse !== undefined) &&
      (form.abbrev || !dot);
    if (valid && !trailingOk(text, end)) valid = false;

    if (!valid) {
      // A bare numeral that is not part of the book ("Section 2 Xyz"): retry from the book name, but never
      // fall back from a known prefixed book ("3 John 2" is not John 2).
      REF.lastIndex = prefix ? index + whole.indexOf(base, prefix.length) + (form ? base.length : 0) : index + 1;
      continue;
    }

    let verses;
    if (verse !== undefined) {
      const list = chapterEnd === undefined ? readVerseList(text, end, verseEnd ?? verse) : { end, items: [] };
      end = list.end;
      verses = [verseEnd !== undefined ? `${verse}-${verseEnd}` : String(verse), ...list.items].join(",");
    }

    refs.push({
      start: index,
      end,
      text: text.slice(index, end),
      book: form.book.name,
      chapter,
      ...(chapterEnd !== undefined ? { chapterEnd } : {}),
      ...(verse !== undefined ? { verse } : {}),
      ...(verseEnd !== undefined ? { verseEnd } : {}),
      ...(verses !== undefined ? { verses } : {}),
      url: chapterEnd !== undefined ? scriptureUrl(form.book.name, chapter) : scriptureUrl(form.book.name, chapter, verses),
    });
    REF.lastIndex = end;
  }
  return refs;
}

// Canonical and Apocrypha references merged into one ordered, non-overlapping list tagged with `source`.
// On overlap the longer span wins; ties go to the canonical ("bible") reference.
export function findPassageRefs(text) {
  if (typeof text !== "string") return [];
  // Sorted by start ascending, then end descending: a ref can only overlap the LAST kept ref (every earlier kept
  // ref ends at or before the last one's start), so the single-element comparison in the merge loop is sufficient.
  const all = [
    ...findScriptureRefs(text).map((ref) => ({ ...ref, source: "bible" })),
    ...findApocryphaRefs(text),
  ].sort((a, b) => a.start - b.start || b.end - a.end);
  const merged = [];
  for (const ref of all) {
    const last = merged[merged.length - 1];
    if (!last || ref.start >= last.end) {
      merged.push(ref);
      continue;
    }
    const lengthDiff = ref.end - ref.start - (last.end - last.start);
    if (lengthDiff > 0 || (lengthDiff === 0 && ref.source === "bible" && last.source !== "bible")) {
      merged[merged.length - 1] = ref;
    }
  }
  return merged;
}
