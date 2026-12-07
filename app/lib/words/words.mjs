// Word study data and helpers: finds Strong's numbers in post text, holds curated lexicon entries for the numbers the
// posts cite, and builds the index behind /words. Plain ESM with no imports so it loads in vm test loaders and in
// server components alike.

const MAX_HEBREW = 8674;
const MAX_GREEK = 5624;

const raw = [
  { strongs: "H430", lang: "hebrew", lemma: "אֱלֹהִים", translit: "ʼĕlôhîym", gloss: "God, gods, judges; the plural name of God" },
  { strongs: "H539", lang: "hebrew", lemma: "אָמַן", translit: "ʼâman", gloss: "to support, be faithful, believe" },
  { strongs: "H559", lang: "hebrew", lemma: "אָמַר", translit: "ʼâmar", gloss: "to say, to speak" },
  { strongs: "H784", lang: "hebrew", lemma: "אֵשׁ", translit: "ʼêsh", gloss: "fire" },
  { strongs: "H1285", lang: "hebrew", lemma: "בְּרִית", translit: "bᵉrîyth", gloss: "covenant, alliance, pledge" },
  { strongs: "H1431", lang: "hebrew", lemma: "גָּדַל", translit: "gâdal", gloss: "to grow up, become great or important" },
  { strongs: "H1696", lang: "hebrew", lemma: "דָּבַר", translit: "dâbar", gloss: "to speak, declare" },
  { strongs: "H1961", lang: "hebrew", lemma: "הָיָה", translit: "hâyâh", gloss: "to be, become, come to pass, exist" },
  { strongs: "H2009", lang: "hebrew", lemma: "הִנֵּה", translit: "hinnêh", gloss: "behold, lo, see" },
  { strongs: "H2142", lang: "hebrew", lemma: "זָכַר", translit: "zâkar", gloss: "to remember, recall, call to mind" },
  { strongs: "H2449", lang: "hebrew", lemma: "חָכַם", translit: "châkam", gloss: "to be wise, to be made wise" },
  { strongs: "H2550", lang: "hebrew", lemma: "חָמַל", translit: "châmal", gloss: "to have compassion, to spare" },
  { strongs: "H2580", lang: "hebrew", lemma: "חֵן", translit: "chên", gloss: "grace, favor" },
  { strongs: "H2598", lang: "hebrew", lemma: "חֲנֻכָּה", translit: "chănukkâh", gloss: "dedication" },
  { strongs: "H2974", lang: "hebrew", lemma: "יָאַל", translit: "yâʼal", gloss: "to be willing, to begin, to be content" },
  { strongs: "H3027", lang: "hebrew", lemma: "יָד", translit: "yâd", gloss: "hand; power and direction" },
  { strongs: "H3045", lang: "hebrew", lemma: "יָדַע", translit: "yâdaʻ", gloss: "to know, to have knowledge of" },
  { strongs: "H3068", lang: "hebrew", lemma: "יְהֹוָה", translit: "Yᵉhôvâh", gloss: "the LORD (YHWH), the proper name of the God of Israel" },
  { strongs: "H3381", lang: "hebrew", lemma: "יָרַד", translit: "yârad", gloss: "to come down, descend" },
  { strongs: "H3384", lang: "hebrew", lemma: "יָרָה", translit: "yârâh", gloss: "to throw, point out, teach" },
  { strongs: "H3444", lang: "hebrew", lemma: "יְשׁוּעָה", translit: "yᵉshûwʻâh", gloss: "salvation, deliverance" },
  { strongs: "H3467", lang: "hebrew", lemma: "יָשַׁע", translit: "yâshaʻ", gloss: "to save, to deliver" },
  { strongs: "H3510", lang: "hebrew", lemma: "כָּאַב", translit: "kâʼab", gloss: "to be in pain, to suffer" },
  { strongs: "H4294", lang: "hebrew", lemma: "מַטֶּה", translit: "maṭṭeh", gloss: "rod, staff, branch" },
  { strongs: "H4325", lang: "hebrew", lemma: "מַיִם", translit: "mayim", gloss: "water" },
  { strongs: "H4341", lang: "hebrew", lemma: "מַכְאֹב", translit: "makʼôb", gloss: "pain, sorrow" },
  { strongs: "H4843", lang: "hebrew", lemma: "מָרַר", translit: "mârar", gloss: "to be bitter" },
  { strongs: "H5175", lang: "hebrew", lemma: "נָחָשׁ", translit: "nâchâsh", gloss: "serpent, snake" },
  { strongs: "H5394", lang: "hebrew", lemma: "נָשַׁל", translit: "nâshal", gloss: "to slip off, to clear away" },
  { strongs: "H5572", lang: "hebrew", lemma: "סְנֶה", translit: "çᵉneh", gloss: "thorny bush, bramble" },
  { strongs: "H5647", lang: "hebrew", lemma: "עָבַד", translit: "ʻâbad", gloss: "to work, serve" },
  { strongs: "H5680", lang: "hebrew", lemma: "עִבְרִי", translit: "ʻIbrîy", gloss: "Hebrew; one from beyond" },
  { strongs: "H6040", lang: "hebrew", lemma: "עֳנִי", translit: "ʻŏnîy", gloss: "affliction, misery, trouble" },
  { strongs: "H6818", lang: "hebrew", lemma: "צְעָקָה", translit: "tsᵉʻâqâh", gloss: "cry, outcry" },
  { strongs: "H6879", lang: "hebrew", lemma: "צָרַע", translit: "tsâraʻ", gloss: "to be struck with leprosy" },
  { strongs: "H6942", lang: "hebrew", lemma: "קָדַשׁ", translit: "qâdash", gloss: "to be set apart, consecrated, holy" },
  { strongs: "H6944", lang: "hebrew", lemma: "קֹדֶשׁ", translit: "qôdesh", gloss: "holiness; a sacred place or thing" },
  { strongs: "H7200", lang: "hebrew", lemma: "רָאָה", translit: "râʼâh", gloss: "to see, look at, perceive" },
  { strongs: "H8085", lang: "hebrew", lemma: "שָׁמַע", translit: "shâmaʻ", gloss: "to hear, listen, obey" },
  { strongs: "H8199", lang: "hebrew", lemma: "שָׁפַט", translit: "shâphaṭ", gloss: "to judge, govern" },
  { strongs: "H8269", lang: "hebrew", lemma: "שַׂר", translit: "sar", gloss: "prince, chief, ruler" },
  { strongs: "H8392", lang: "hebrew", lemma: "תֵּבָה", translit: "têbâh", gloss: "ark, basket" },
  { strongs: "G11", lang: "greek", lemma: "Ἀβραάμ", translit: "Abraam", gloss: "Abraham" },
  { strongs: "G125", lang: "greek", lemma: "Αἴγυπτος", translit: "Aiguptos", gloss: "Egypt" },
  { strongs: "G1448", lang: "greek", lemma: "ἐγγίζω", translit: "eggizō", gloss: "to draw near, approach" },
  { strongs: "G1456", lang: "greek", lemma: "ἐγκαίνια", translit: "egkainia", gloss: "dedication, the Feast of Dedication" },
  { strongs: "G1492", lang: "greek", lemma: "εἴδω", translit: "eidō", gloss: "to see, perceive, know" },
  { strongs: "G1860", lang: "greek", lemma: "ἐπαγγελία", translit: "epaggelia", gloss: "promise, announcement" },
  { strongs: "G1861", lang: "greek", lemma: "ἐπαγγέλλομαι", translit: "epaggellomai", gloss: "to announce, to promise" },
  { strongs: "G2686", lang: "greek", lemma: "κατασοφίζομαι", translit: "katasophizomai", gloss: "to deal craftily with" },
  { strongs: "G4982", lang: "greek", lemma: "σῴζω", translit: "sōzō", gloss: "to save, deliver, make whole" },
  { strongs: "G5485", lang: "greek", lemma: "χάρις", translit: "charis", gloss: "grace, favor, kindness" },
];

const num = (strongs) => Number(strongs.slice(1));
const rank = (strongs) => (strongs[0] === "H" ? 0 : 1);
const byOrder = (a, b) => rank(a.strongs) - rank(b.strongs) || num(a.strongs) - num(b.strongs);

/** Returns the lowercase id for a Strong's number: "H6944" becomes "h6944". */
export function wordId(strongs) {
  return String(strongs).toLowerCase();
}

const entries = raw.map((e) => ({ strongs: e.strongs, id: wordId(e.strongs), lang: e.lang, lemma: e.lemma, translit: e.translit, gloss: e.gloss }));
entries.sort(byOrder);
for (const entry of entries) Object.freeze(entry);

/** Curated word entries, Hebrew first then Greek, each by ascending number. */
export const WORDS = Object.freeze(entries);

const BY_STRONGS = new Map(WORDS.map((entry) => [entry.strongs, entry]));

/**
 * Finds whole-word Strong's numbers (H or G plus 1-5 digits) in text, in text order. Leading zeros are dropped from
 * `strongs` but kept in the span. Numbers outside Hebrew 1-8674 or Greek 1-5624 are ignored.
 */
export function findStrongsRefs(text) {
  if (typeof text !== "string") return [];
  const refs = [];
  const pattern = /(?<![\p{L}\p{N}])([HG])([0-9]{1,5})(?![\p{L}\p{N}])/gu;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    const n = Number(match[2]);
    if (n < 1 || n > (match[1] === "H" ? MAX_HEBREW : MAX_GREEK)) continue;
    refs.push({ start: match.index, end: match.index + match[0].length, strongs: match[1] + String(n) });
  }
  return refs;
}

/** Returns the curated entry for a Strong's number, or undefined. */
export function getWord(strongs) {
  return BY_STRONGS.get(strongs);
}

/** Returns the Blue Letter Bible lexicon URL for a Strong's number. */
export function lexiconUrl(strongs) {
  const text = String(strongs).charAt(0).toUpperCase() === "H" ? "wlc" : "tr";
  return `https://www.blueletterbible.org/lexicon/${wordId(strongs)}/kjv/${text}/0-1/`;
}

const HEBREW_CHAR = /[\u0590-\u05FF\uFB1D-\uFB4F]/;
const GREEK_CHAR = /[\u0370-\u03FF\u1F00-\u1FFF]/;
const SKIPPABLE = /^[ "'\u2018\u2019\u201C\u201D(]$/;

// The first run of Hebrew or Greek letters that starts after at most 3 skippable characters, or undefined.
function lemmaAfter(text, from) {
  let i = from;
  let skipped = 0;
  while (i < text.length && SKIPPABLE.test(text[i])) {
    if (++skipped > 3) return undefined;
    i++;
  }
  const script = HEBREW_CHAR.test(text[i] ?? "") ? HEBREW_CHAR : GREEK_CHAR.test(text[i] ?? "") ? GREEK_CHAR : null;
  if (!script) return undefined;
  let end = i;
  while (end < text.length && script.test(text[end])) end++;
  return text.slice(i, end);
}

/**
 * Builds the word index from posts: one entry per distinct Strong's number cited in any post's content, Hebrew first
 * then by number. Uncurated numbers carry only a lemma scraped from the text next to the citation, when there is one.
 */
export function buildWordIndex(posts) {
  const found = new Map();
  for (const post of posts) {
    const content = typeof post.content === "string" ? post.content : "";
    for (const ref of findStrongsRefs(content)) {
      let item = found.get(ref.strongs);
      if (!item) {
        item = { strongs: ref.strongs, posts: [], lemma: undefined };
        found.set(ref.strongs, item);
      }
      if (!item.posts.some((p) => p.slug === post.slug)) {
        const cite = { slug: post.slug, title: post.title };
        if (post.date !== undefined) cite.date = post.date;
        item.posts.push(cite);
      }
      if (item.lemma === undefined) item.lemma = lemmaAfter(content, ref.end);
    }
  }
  return [...found.values()].sort(byOrder).map((item) => {
    const word = BY_STRONGS.get(item.strongs);
    const base = { strongs: item.strongs, id: wordId(item.strongs), lang: item.strongs[0] === "H" ? "hebrew" : "greek" };
    if (word) {
      return { ...base, lemma: word.lemma, translit: word.translit, gloss: word.gloss, curated: true, posts: item.posts };
    }
    const entry = { ...base, curated: false, posts: item.posts };
    if (item.lemma !== undefined) entry.lemma = item.lemma;
    return entry;
  });
}

/**
 * Builds the meta description for a word page: name, Strong's number, meaning and how many posts cite it, listing up to
 * three post titles. Always ends in sentence punctuation and is at most 160 characters.
 */
export function wordDescription(entry) {
  const head = entry.translit ?? entry.strongs;
  const lemma = entry.lemma ? ` (${entry.lemma})` : "";
  const meaning = entry.gloss ?? "a word studied on Moedim.dev";
  const n = entry.posts.length;
  let text = `${head}${lemma}, Strong's ${entry.strongs}: ${meaning}. Cited in ${n} Moedim.dev ${n === 1 ? "post" : "posts"}`;
  if (n >= 1 && n <= 3) text += `: ${entry.posts.map((p, i) => (i < n - 1 ? p.title.replace(/\.$/, "") : p.title)).join("; ")}`;
  if (!/[.?!]$/.test(text)) text += ".";
  if (text.length <= 160) return text;
  const cut = text.slice(0, 160).lastIndexOf(" ", 159);
  const head160 = text.slice(0, cut > 0 ? cut : 159);
  return head160.replace(/[\s.,;:!?\-–—]+$/, "") + "…";
}
