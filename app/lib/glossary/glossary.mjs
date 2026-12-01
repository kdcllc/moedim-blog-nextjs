// Glossary of the Hebrew and Messianic terms used in the posts. Plain ESM with no imports so it loads in vm test
// loaders and in server components alike. Definitions describe how this site uses each term.

const entries = [
  { id: "adonai", term: "Adonai", aliases: [], hebrew: "אֲדֹנָי", definition: "Hebrew for \"my Lord\", spoken in place of God's covenant name when Scripture is read aloud. This site uses it as a respectful name for the God of Israel." },
  { id: "firstfruits", term: "Firstfruits", aliases: [], hebrew: "בִּכּוּרִים", definition: "The feast of Leviticus 23 on which the first of the barley harvest was brought to the Lord. This site connects it with the resurrection of Yeshua." },
  { id: "gentile", term: "Gentile", aliases: [], hebrew: "גּוֹי", definition: "A person from the nations, someone who is not of Israel by birth. In this site's usage, Gentiles who trust Messiah are grafted into Israel's covenant promises." },
  { id: "hanukkah", term: "Hanukkah", aliases: [], hebrew: "חֲנֻכָּה", definition: "The Feast of Dedication, an eight-day festival of lights that remembers the rededication of the Temple. John 10 records Yeshua attending it." },
  { id: "hashem", term: "Hashem", aliases: [], hebrew: "הַשֵּׁם", definition: "Hebrew for \"the Name\", a reverent way of referring to the name of God. It is used here as a respectful title for the Lord." },
  { id: "messiah", term: "Messiah", aliases: [], hebrew: "מָשִׁיחַ", definition: "Hebrew for \"anointed one\", the promised king and deliverer of Israel. This site teaches that Yeshua is that Messiah." },
  { id: "messianic", term: "Messianic", aliases: [], definition: "Describes faith in Yeshua as Israel's Messiah that is expressed within a Jewish context and with the Torah's feasts. It is the tradition this site writes from." },
  { id: "midrash", term: "Midrash", aliases: [], hebrew: "מִדְרָשׁ", definition: "Traditional Jewish interpretation and commentary that explores the meaning of the biblical text. The site cites it as one way Jewish readers have understood Scripture." },
  { id: "moedim", term: "Moedim", aliases: [], hebrew: "מוֹעֲדִים", definition: "Hebrew for \"appointed times\", the feasts of the Lord listed in Leviticus 23. They are the subject of much of this site." },
  { id: "pesach", term: "Pesach", aliases: ["Passover"], hebrew: "פֶּסַח", definition: "The Passover, the feast of the fourteenth of Nisan that remembers Israel's deliverance from Egypt. This site reads it as pointing to Yeshua, the Passover lamb." },
  { id: "seder", term: "Seder", aliases: [], hebrew: "סֵדֶר", definition: "The ordered Passover meal, in which the story of the Exodus is retold with matzah, wine and bitter herbs. It is held at sundown at the start of Passover." },
  { id: "shabbat", term: "Shabbat", aliases: ["Sabbath"], hebrew: "שַׁבָּת", definition: "The seventh-day Sabbath of rest, from Friday sundown to Saturday nightfall, commanded in the Torah. This site treats it as the first of the appointed times." },
  { id: "shavuot", term: "Shavuot", aliases: ["Pentecost"], hebrew: "שָׁבוּעוֹת", definition: "The Feast of Weeks, which falls on the fiftieth day counted from Firstfruits (Leviticus 23:15-16), and the day the Torah is remembered as given at Sinai. Acts 2 places the outpouring of the Spirit on this day." },
  { id: "shema", term: "Shema", aliases: [], hebrew: "שְׁמַע", definition: "The central Jewish declaration of Deuteronomy 6:4, \"Hear, O Israel: the Lord our God, the Lord is one.\" It is named for its first Hebrew word." },
  { id: "sukkot", term: "Sukkot", aliases: ["Tabernacles"], hebrew: "סֻכּוֹת", definition: "The Feast of Tabernacles, in which families live in booths for seven days to remember God's provision in the wilderness. It looks forward to God dwelling with his people." },
  { id: "talmud", term: "Talmud", aliases: [], hebrew: "תַּלְמוּד", definition: "The collected rabbinic discussions of the Oral Torah, compiled in the early centuries of the common era. The site quotes it to show how Jewish tradition understood a passage." },
  { id: "tanakh", term: "Tanakh", aliases: [], hebrew: "תַּנַ״ךְ", definition: "The Hebrew Scriptures, named for their three parts: Torah, Prophets (Nevi'im) and Writings (Ketuvim). It is what Christians call the Old Testament." },
  { id: "torah", term: "Torah", aliases: [], hebrew: "תּוֹרָה", definition: "Hebrew for \"teaching\" or \"instruction\", most often the five books of Moses. This site honors it as God's instruction to Israel and to those who join her." },
  { id: "yeshua", term: "Yeshua", aliases: [], hebrew: "יֵשׁוּעַ", definition: "The Hebrew name of Jesus, a short form of Yehoshua, \"the LORD saves\", and related to yeshuah, \"salvation\". This site uses it to keep his Jewish identity in view." },
  { id: "yom-kippur", term: "Yom Kippur", aliases: [], hebrew: "יוֹם הַכִּפֻּרִים", definition: "The Day of Atonement, the most solemn day of the biblical year, kept on the tenth of Tishrei with fasting and repentance. Leviticus 16 describes its sacrifices, which this site reads as pointing to Yeshua." },
];

entries.sort((a, b) => a.term.toLowerCase().localeCompare(b.term.toLowerCase(), "en"));
for (const entry of entries) {
  Object.freeze(entry.aliases);
  Object.freeze(entry);
}

/** All glossary entries, sorted A-Z by term. */
export const GLOSSARY = Object.freeze(entries);

const WORD_CHAR = /[\p{L}\p{N}]/u;

// Every term and alias, longest first so "Yom Kippur" wins over a shorter overlapping name.
const NEEDLES = Object.freeze(
  GLOSSARY.flatMap((entry) => [entry.term, ...entry.aliases].map((text) => ({ text, id: entry.id }))).sort(
    (a, b) => b.text.length - a.text.length,
  ),
);

/**
 * Finds whole-word, case-sensitive glossary terms in text. Returns ordered, non-overlapping spans.
 * When `seen` (a Set of ids) is given, ids already in it are skipped and each matched id is added.
 */
export function findGlossaryTerms(text, seen) {
  if (typeof text !== "string") return [];
  const candidates = [];
  for (const needle of NEEDLES) {
    let from = 0;
    for (;;) {
      const start = text.indexOf(needle.text, from);
      if (start === -1) break;
      const end = start + needle.text.length;
      from = start + 1;
      const before = start > 0 ? String.fromCodePoint(text.codePointAt(start - 1) ?? 0) : "";
      const prev = start > 1 && /[\uDC00-\uDFFF]/.test(text[start - 1]) ? text.slice(start - 2, start) : before;
      const next = end < text.length ? String.fromCodePoint(text.codePointAt(end)) : "";
      if (prev && WORD_CHAR.test(prev)) continue;
      if (next && WORD_CHAR.test(next)) continue;
      candidates.push({ start, end, text: needle.text, id: needle.id, len: needle.text.length });
    }
  }
  // Longest first, then earliest; keep those that do not overlap an already kept span.
  candidates.sort((a, b) => b.len - a.len || a.start - b.start);
  const kept = [];
  for (const c of candidates) {
    if (kept.some((k) => c.start < k.end && k.start < c.end)) continue;
    kept.push(c);
  }
  kept.sort((a, b) => a.start - b.start);
  const result = [];
  for (const { start, end, text: matched, id } of kept) {
    if (seen) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    result.push({ start, end, text: matched, id });
  }
  return result;
}
