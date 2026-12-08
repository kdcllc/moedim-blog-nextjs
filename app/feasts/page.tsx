import Link from "next/link";
import type { Metadata } from "next";
import { pageMetadata } from "../lib/seo/seo.mjs";
import PageHero from "../components/PageHero";
import UpcomingFeasts from "../components/feasts/UpcomingFeasts";
import type { FeastPost } from "../components/feasts/UpcomingFeasts";
import { getPostMetadata } from "../components/PostsService";
import { appsForFeast } from "../lib/apps/apps.mjs";
import { feastReferenceLinks } from "../lib/feasts/reference-links.mjs";
import { APPOINTED_TIMES_POST, FEASTS, upcomingFeasts } from "../lib/feasts/calendar.mjs";

export const metadata: Metadata = {
    ...pageMetadata({ path: "/feasts" }),
    title: "Feast Calendar",
    description: "The upcoming biblical feasts and festivals with their dates, each linked to the posts about it.",
};

export default function FeastsPage() {
    const bySlug = new Map(getPostMetadata().map((post) => [post.slug, post]));
    const posts: Record<string, FeastPost> = {};
    for (const feast of FEASTS) {
        for (const slug of feast.postSlugs) {
            const post = bySlug.get(slug);
            if (post) posts[slug] = { slug, title: post.title };
        }
    }

    const apps: Record<string, { name: string; url: string }[]> = {};
    for (const feast of FEASTS) {
        const matched = appsForFeast(feast.id);
        if (matched.length > 0) apps[feast.id] = matched.map(({ name, url }) => ({ name, url }));
    }

    const references = feastReferenceLinks(FEASTS);

    return (
        <>
            <PageHero
                title="Feast Calendar"
                description={
                    <>
                        Upcoming appointed times of Leviticus 23 and other festivals, in date order. For an introduction, read{" "}
                        <Link href={`/posts/${APPOINTED_TIMES_POST}`} className="rounded-md text-accent underline underline-offset-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas">
                            The Lord&apos;s Appointed Times
                        </Link>
                        .
                    </>
                }
            />
            <p className="mb-4 text-base text-ink-muted">
                Dates follow the Hebrew calendar as kept in Israel. Each feast begins at sundown the evening before the first date shown; the Passover Seder is held at sundown on the evening of Passover&apos;s date.
            </p>
            <p className="mb-10 text-base text-ink-muted">
                <a href="/feasts.ics" className="rounded-md text-accent underline underline-offset-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas">
                    Add the feasts to your calendar (.ics)
                </a>
                <span className="mt-1 block text-sm">Calendar apps can import the file or subscribe to its address.</span>
            </p>
            <UpcomingFeasts initial={upcomingFeasts(new Date(), 12)} posts={posts} apps={apps} references={references} />
        </>
    );
}
