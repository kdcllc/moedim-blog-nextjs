// Series grouping shared by the post page, the series pages and their tests. Types live in series.d.mts.
// No imports and no environment access: callers pass in the posts.

function isObject(value) {
  return typeof value === "object" && value !== null;
}

export function seriesSlug(name) {
  if (typeof name !== "string") return "";
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function seriesName(post) {
  return typeof post.series === "string" ? post.series.trim() : "";
}

function timeOf(post) {
  const time = new Date(post.date).getTime();
  return Number.isNaN(time) ? null : time;
}

function compareSlug(a, b) {
  return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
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
  return compareSlug(a, b);
}

export function getSeries(posts) {
  if (!Array.isArray(posts)) return [];
  const groups = new Map();
  for (const post of posts) {
    if (!isObject(post)) continue;
    const name = seriesName(post);
    if (!name) continue;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(post);
  }
  const result = [];
  for (const [name, members] of groups) {
    result.push({ name, slug: seriesSlug(name), posts: members.slice().sort(comparePosts) });
  }
  return result.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

export function seriesContext(posts, slug) {
  if (!Array.isArray(posts) || typeof slug !== "string") return null;
  const post = posts.find((candidate) => isObject(candidate) && candidate.slug === slug);
  if (!post) return null;
  const name = seriesName(post);
  if (!name) return null;
  const series = getSeries(posts).find((entry) => entry.name === name);
  if (!series) return null;
  const index = series.posts.findIndex((part) => part.slug === slug);
  if (index < 0) return null;
  return {
    name: series.name,
    slug: series.slug,
    index,
    total: series.posts.length,
    parts: series.posts,
    prev: series.posts[index - 1],
    next: series.posts[index + 1],
  };
}
