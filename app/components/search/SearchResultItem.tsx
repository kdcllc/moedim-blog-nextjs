'use client';

import Link from 'next/link';
import type { SearchHit } from '../../lib/search/core.mjs';
import PostMeta from '../PostMeta';
import HighlightedText from './HighlightedText';

export default function SearchResultItem({
  hit,
  onTagSelect,
  id,
}: {
  hit: SearchHit;
  onTagSelect: (slug: string) => void;
  id?: string;
}) {
  const { doc } = hit;
  return (
    <li id={id} className="card flex flex-col gap-2 p-4 sm:p-5">
      <h2 className="text-lg font-semibold leading-snug text-ink">
        <Link
          href={doc.url}
          className="inline-flex min-h-11 items-center rounded-md hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
        >
          <span>
            <HighlightedText segments={hit.titleSegments} />
          </span>
        </Link>
      </h2>
      {doc.kind === 'post' && doc.date ? (
        <PostMeta date={doc.date.replace(/-/g, "/")} />
      ) : (
        <span className="text-sm text-ink-subtle">Page</span>
      )}
      {hit.snippet.length > 0 && (
        <p className="text-base text-ink-muted">
          <HighlightedText segments={hit.snippet} />
        </p>
      )}
      {doc.tags.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Tags">
          {doc.tags.map((t) => (
            <li key={t.slug}>
              <button
                type="button"
                onClick={() => onTagSelect(t.slug)}
                className="chip min-h-11 px-3 py-1 text-xs font-medium capitalize"
              >
                {t.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
