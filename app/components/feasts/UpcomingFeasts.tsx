"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { FEASTS, startEvening, upcomingFeasts } from "../../lib/feasts/calendar.mjs";
import type { UpcomingFeast } from "../../lib/feasts/calendar.mjs";
import type { ReferenceSegment } from "../../lib/feasts/reference-links.mjs";

export interface FeastPost {
    slug: string;
    title: string;
}

const COUNT = 12;
const FEASTS_BY_ID = new Map(FEASTS.map((feast) => [feast.id, feast]));

const DATE_FORMAT = { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" } as const;
const fullDate = new Intl.DateTimeFormat('en-GB', { ...DATE_FORMAT, year: "numeric" });
const dayMonth = { format: (date: Date) => fullDate.formatToParts(date).filter((part) => part.type !== "year").map((part) => part.value).join("").trim() };

const isoDay = (date: Date) => date.toISOString().slice(0, 10);

/** Countdown to the evening the feast begins, so it agrees with the "Begins at sundown on ..." line. */
export function relativeLabel(item: UpcomingFeast, evening: "of" | "before"): string {
    if (item.inProgress) return "In progress";
    const e = evening === "before" ? item.daysUntil - 1 : item.daysUntil;
    if (e < 0) return "In progress";
    if (e === 0) return evening === "of" ? "Seder tonight at sundown" : "Begins tonight at sundown";
    if (e === 1) return "Begins tomorrow evening";
    return `Begins in ${e} days`;
}

function ReferenceLine({ reference, segments }: { reference: string; segments: ReferenceSegment[] | undefined }) {
    if (!segments || segments.length === 0) return <p className="text-sm font-medium text-ink-muted">{reference}</p>;
    return (
        <p className="text-sm font-medium text-ink-muted">
            {segments.map((segment, index) =>
                "url" in segment ? (
                    <a key={index} href={segment.url} target="_blank" rel="noopener noreferrer" title={segment.title} className="text-accent underline underline-offset-2 hover:text-ink">
                        {segment.text}
                    </a>
                ) : (
                    segment.text
                )
            )}
        </p>
    );
}

type FeastApps = Record<string, { name: string; url: string }[]>;

function FeastItem({ item, isNext, mounted, posts, apps, references }: { item: UpcomingFeast; isNext: boolean; mounted: boolean; posts: Record<string, FeastPost>; apps: FeastApps; references: Record<string, ReferenceSegment[]> }) {
    const feast = FEASTS_BY_ID.get(item.id);
    if (!feast) return null;
    const multiDay = item.end.getTime() !== item.start.getTime();
    const sameYear = item.start.getUTCFullYear() === item.end.getUTCFullYear();
    const evening = startEvening(item.id, item.start);
    const eveningLabel = feast.evening === "of" ? "Seder at sundown on" : "Begins at sundown on";
    const linked = feast.postSlugs.map((slug) => posts[slug]).filter((post): post is FeastPost => Boolean(post));
    const feastApps = apps[item.id] ?? [];

    return (
        <li className="card flex flex-col gap-2 p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {isNext && (
                    <span className="rounded-full bg-accent-solid px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-on-accent">Next</span>
                )}
                <h2 className="text-lg font-semibold leading-snug text-ink">{feast.name}</h2>
                <span lang="he" dir="rtl" className="text-lg text-ink-muted">{feast.hebrewName}</span>
                <span className="rounded-full border border-line px-2 py-0.5 text-xs font-medium text-ink-subtle">{feast.group === "appointed" ? "Leviticus 23" : "Other festival"}</span>
                {mounted && <span className="ml-auto text-sm font-medium text-accent">{relativeLabel(item, feast.evening)}</span>}
            </div>
            <p className="text-base text-ink">
                <time dateTime={isoDay(item.start)}>{multiDay && sameYear ? dayMonth.format(item.start) : fullDate.format(item.start)}</time>
                {multiDay && (
                    <>
                        {" – "}
                        <time dateTime={isoDay(item.end)}>{fullDate.format(item.end)}</time>
                    </>
                )}
            </p>
            <p className="text-sm text-ink-subtle">
                {eveningLabel} <time dateTime={isoDay(evening)}>{fullDate.format(evening)}</time>
            </p>
            <ReferenceLine reference={feast.reference} segments={references[item.id]} />
            <p className="text-base text-ink-muted">{feast.summary}</p>
            {(linked.length > 0 || feastApps.length > 0) && (
                <ul className="flex flex-col gap-1">
                    {linked.map((post) => (
                        <li key={post.slug}>
                            <Link
                                href={`/posts/${post.slug}`}
                                className="inline-flex min-h-11 items-center rounded-md text-accent underline underline-offset-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
                            >
                                Read: {post.title}
                            </Link>
                        </li>
                    ))}
                    {feastApps.map((app) => (
                        <li key={app.url}>
                            <a
                                href={app.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-11 items-center rounded-md text-accent underline underline-offset-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
                            >
                                Open {app.name}
                            </a>
                        </li>
                    ))}
                </ul>
            )}
        </li>
    );
}

export default function UpcomingFeasts({ initial, posts, apps = {}, references = {} }: { initial: UpcomingFeast[]; posts: Record<string, FeastPost>; apps?: Record<string, { name: string; url: string }[]>; references?: Record<string, ReferenceSegment[]> }) {
    const [items, setItems] = useState<UpcomingFeast[]>(initial);
    const [mounted, setMounted] = useState(false);

    // Recompute from the reader's clock after mount; render stays pure so the
    // build-time HTML and the first client render match.
    useEffect(() => {
        setItems(upcomingFeasts(new Date(), COUNT));
        setMounted(true);
    }, []);

    if (items.length === 0) return <p className="text-ink-muted">No upcoming feasts found.</p>;

    return (
        <ol className="flex flex-col gap-4">
            {items.map((item, index) => (
                <FeastItem
                    key={`${item.id}-${item.hebrewYear}`}
                    item={item}
                    isNext={index === 0}
                    mounted={mounted}
                    posts={posts}
                    apps={apps}
                    references={references}
                />
            ))}
        </ol>
    );
}
