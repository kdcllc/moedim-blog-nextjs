// Pure companion-apps registry: the Moedim apps that live on other subdomains.
// No imports and no environment access. Types live in apps.d.mts.

function app(id, name, url, tagline, description, feastIds, postSlugs) {
  return Object.freeze({
    id,
    name,
    url,
    tagline,
    description,
    feastIds: Object.freeze(feastIds),
    postSlugs: Object.freeze(postSlugs),
  });
}

export const COMPANION_APPS = Object.freeze([
  app(
    "bible",
    "Moedim Bible",
    "https://bible.moedim.dev/",
    "Hebrew and English side by side",
    "Read the whole Bible in Hebrew with English side by side: the Tanakh and the New Covenant (Brit Hadasha), chapter by chapter, with verse links.",
    [],
    [],
  ),
  app(
    "hanukkah",
    "The Story of Hanukkah",
    "https://hanukkah.moedim.dev/",
    "An illustrated picture book",
    "An illustrated book app about the Maccabees, the Temple and the first Hanukkah, told as a swipeable picture book with coloring pages.",
    ["hanukkah"],
    ["hanukkah-feast-of-dedication", "story_of_hanukkah"],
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
