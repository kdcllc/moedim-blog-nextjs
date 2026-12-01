import Link from "next/link";
import type { SeriesContext, SeriesPost } from "../lib/series/series.d.mts";

type SeriesPart = SeriesPost & { title: string };

const FOCUS =
    "rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas";
const LINK = `text-accent underline underline-offset-2 hover:text-ink ${FOCUS}`;

export default function SeriesBox({ series }: { series: SeriesContext<SeriesPart> }) {
    const { name, slug, index, total, parts, prev, next } = series;
    return (
        <nav aria-label={`Series: ${name}`} className="mx-auto mb-10 max-w-[43rem]">
            <div className="card p-4">
                <p className="text-sm font-medium uppercase tracking-widest text-ink-subtle">{`Part ${index + 1} of ${total}`}</p>
                <p className="mt-1 font-serif text-lg font-semibold text-ink">
                    <Link href={`/series/${slug}`} className={LINK}>
                        {name}
                    </Link>
                </p>
                <details className="mt-3 text-sm">
                    <summary className={`cursor-pointer text-ink-muted hover:text-ink ${FOCUS}`}>All parts</summary>
                    <ol className="mt-2 list-decimal space-y-1 pl-6 text-ink-muted">
                        {parts.map((part, i) => (
                            <li key={part.slug}>
                                {i === index ? (
                                    <span aria-current="page" className="font-semibold text-ink">{part.title}</span>
                                ) : (
                                    <Link href={`/posts/${part.slug}`} className={LINK}>
                                        {part.title}
                                    </Link>
                                )}
                            </li>
                        ))}
                    </ol>
                </details>
                {(prev || next) && (
                    <div className="mt-3 flex flex-wrap justify-between gap-x-4 gap-y-2 text-sm">
                        {prev ? (
                            <Link href={`/posts/${prev.slug}`} className={LINK}>
                                {`Previous part: ${prev.title}`}
                            </Link>
                        ) : (
                            <span />
                        )}
                        {next && (
                            <Link href={`/posts/${next.slug}`} className={LINK}>
                                {`Next part: ${next.title}`}
                            </Link>
                        )}
                    </div>
                )}
            </div>
        </nav>
    );
}
