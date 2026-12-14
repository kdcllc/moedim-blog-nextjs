// Pure companion-apps registry: the Moedim apps that live on other subdomains.
// No imports and no environment access. Types live in apps.d.mts.

function app(id, name, url, tagline, description, alt, feastIds, postSlugs) {
  return Object.freeze({
    id,
    name,
    url,
    tagline,
    description,
    image: Object.freeze({
      src: `/images/apps/${id}.webp`,
      width: 1280,
      height: 800,
      alt,
    }),
    feastIds: Object.freeze(feastIds),
    postSlugs: Object.freeze(postSlugs),
  });
}

export const COMPANION_APPS = Object.freeze([
  app(
    "bible",
    "Hebrew Bible Reader",
    "https://bible.moedim.dev/",
    "Hebrew and English side by side",
    "Read the whole Bible in Hebrew with English side by side: the Tanakh and the New Covenant (Brit Hadasha), chapter by chapter, with verse links.",
    "Genesis 1 in the Hebrew Bible Reader, with each Hebrew verse above its English translation",
    [],
    [],
  ),
  app(
    "hanukkah",
    "The Story of Hanukkah",
    "https://hanukkah.moedim.dev/",
    "An illustrated picture book",
    "An illustrated book app about the Maccabees, the Temple and the first Hanukkah, told as a swipeable picture book with coloring pages.",
    "Cover of The Story of Hanukkah: Judah the Maccabee and families with palm branches walking up to the lit Temple",
    ["hanukkah"],
    ["hanukkah-feast-of-dedication", "story_of_hanukkah"],
  ),
  app(
    "shoresh",
    "Shoresh",
    "https://shoresh.moedim.dev/",
    "Hebrew words, roots and stories",
    "Review your Hebrew vocabulary, explore word roots and read stories made from the words you know. It opens in the browser with no account.",
    "The Roots screen in Shoresh, with a search box and a grid of Hebrew root families such as writing, reading and learning",
    [],
    ["shoresh-hebrew-word-roots", "principles-for-the-study-of-the-bible-word-study"],
  ),
]);

function matching(key, value) {
  if (typeof value !== "string" || value === "") return [];
  return COMPANION_APPS.filter((a) => a[key].includes(value));
}

export function appsForPost(slug) {
  return matching("postSlugs", slug);
}

export function appsForFeast(feastId) {
  return matching("feastIds", feastId);
}
