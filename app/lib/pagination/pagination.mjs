// Pagination math shared by the home page, the /page/N routes and their tests. Types live in pagination.d.mts.
// No imports and no environment access: callers pass in the items.

export const POSTS_PER_PAGE = 5;

function isPage(value) {
  return Number.isInteger(value) && value >= 1;
}

export function pageCount(total, perPage = POSTS_PER_PAGE) {
  if (!isPage(perPage)) throw new RangeError("perPage must be an integer >= 1");
  const count = typeof total === "number" && Number.isFinite(total) && total >= 0 ? total : 0;
  return count === 0 ? 1 : Math.ceil(count / perPage);
}

export function pageHref(page) {
  if (!isPage(page)) throw new RangeError("page must be an integer >= 1");
  return page === 1 ? "/" : `/page/${page}`;
}

export function paginate(items, page, perPage = POSTS_PER_PAGE) {
  const totalPages = pageCount(items.length, perPage);
  if (!isPage(page) || page > totalPages) return null;
  return {
    items: items.slice((page - 1) * perPage, page * perPage),
    page,
    perPage,
    totalItems: items.length,
    totalPages,
    hasPrev: page > 1,
    hasNext: page < totalPages,
    prevHref: page > 1 ? pageHref(page - 1) : null,
    nextHref: page < totalPages ? pageHref(page + 1) : null,
  };
}

export function staticPageParams(total, perPage = POSTS_PER_PAGE) {
  const params = [];
  const last = pageCount(total, perPage);
  for (let page = 2; page <= last; page++) params.push({ page: String(page) });
  return params;
}

export function parsePageParam(raw) {
  if (typeof raw !== "string" || !/^[1-9][0-9]*$/.test(raw)) return null;
  const page = Number(raw);
  return page >= 2 ? page : null;
}

export function pageWindow(current, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const whole = typeof current === "number" && Number.isFinite(current) ? Math.trunc(current) : 1;
  const at = Math.min(Math.max(whole, 1), totalPages);
  const keep = new Set([1, totalPages]);
  for (let page = at - 1; page <= at + 1; page++) {
    if (page >= 1 && page <= totalPages) keep.add(page);
  }
  const sorted = Array.from(keep).sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0) {
      const diff = sorted[i] - sorted[i - 1];
      if (diff === 2) out.push(sorted[i] - 1);
      else if (diff > 2) out.push("gap");
    }
    out.push(sorted[i]);
  }
  return out;
}
