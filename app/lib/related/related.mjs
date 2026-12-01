// Related-posts ranking shared by the post page and its tests. Types live in related.d.mts.
// No imports and no environment access: callers pass in the posts.

const EPSILON = 1e-9;

function isObject(value) {
  return typeof value === "object" && value !== null;
}

function tagSet(post) {
  const set = new Set();
  const tags = post.tags;
  if (!Array.isArray(tags)) return set;
  for (const tag of tags) {
    if (typeof tag !== "string") continue;
    const normalized = tag.trim().toLowerCase();
    if (normalized) set.add(normalized);
  }
  return set;
}

function timeOf(post) {
  const time = new Date(post.date).getTime();
  return Number.isNaN(time) ? null : time;
}

// Parseable values sort before null (unparseable); `compare` orders two parseable values.
function compareValid(a, b, compare) {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return compare(a, b);
}

function compareSlug(a, b) {
  return a.post.slug < b.post.slug ? -1 : a.post.slug > b.post.slug ? 1 : 0;
}

function compareNewest(a, b) {
  return compareValid(a.time, b.time, (x, y) => y - x) || compareSlug(a, b);
}

export function relatedPosts(posts, slug, options) {
  try {
    if (!Array.isArray(posts) || typeof slug !== "string" || slug === "") return [];
    const opts = isObject(options) ? options : {};
    const limit = typeof opts.limit === "number" && !Number.isNaN(opts.limit) ? Math.max(0, Math.floor(opts.limit)) : 3;
    const excluded = new Set(Array.isArray(opts.exclude) ? opts.exclude : []);
    if (limit === 0) return [];

    const entries = [];
    const seen = new Set();
    for (const post of posts) {
      if (!isObject(post) || typeof post.slug !== "string" || seen.has(post.slug)) continue;
      seen.add(post.slug);
      entries.push({ post, tags: tagSet(post), time: timeOf(post) });
    }

    const df = new Map();
    for (const entry of entries) {
      for (const tag of entry.tags) df.set(tag, (df.get(tag) || 0) + 1);
    }
    const total = entries.length;
    const current = entries.find((entry) => entry.post.slug === slug);

    const eligible = entries.filter((entry) => entry.post.slug !== slug && !excluded.has(entry.post.slug));
    const scored = [];
    const rest = [];
    for (const entry of eligible) {
      let score = 0;
      if (current) {
        for (const tag of entry.tags) {
          if (current.tags.has(tag)) score += Math.log(total / df.get(tag));
        }
      }
      entry.score = score;
      entry.distance = current && current.time !== null && entry.time !== null ? Math.abs(entry.time - current.time) : null;
      (score > 0 ? scored : rest).push(entry);
    }

    scored.sort((a, b) => {
      if (Math.abs(a.score - b.score) > EPSILON) return b.score - a.score;
      return compareValid(a.distance, b.distance, (x, y) => x - y) || compareNewest(a, b);
    });
    rest.sort(compareNewest);

    return scored.concat(rest).slice(0, limit).map((entry) => entry.post);
  } catch {
    return [];
  }
}
