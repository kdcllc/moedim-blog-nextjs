import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { SITE_NAME, SITE_URL, absoluteUrl, pageMetadata } from "../lib/seo/seo.mjs";
import PageHero from "../components/PageHero";
import JsonLd from "../components/JsonLd";
import { getPostMetadata } from "../components/PostsService";
import { COMPANION_APPS } from "../lib/apps/apps.mjs";

export const metadata: Metadata = {
    ...pageMetadata({ path: "/apps" }),
    title: "Apps",
    description: "Companion apps from Moedim.dev: the Hebrew Bible Reader, The Story of Hanukkah picture book, and Shoresh for Hebrew words and roots.",
};

const APPLICATION_CATEGORY: Record<string, string> = {
    bible: "ReferenceApplication",
    hanukkah: "BookApplication",
    shoresh: "EducationalApplication",
};

const linkClass =
    "rounded-md text-accent underline underline-offset-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas";

export default function AppsPage() {
    const bySlug = new Map(getPostMetadata().map((post) => [post.slug, post]));

    const itemList = {
        "@context": "https://schema.org",
        "@type": "ItemList",
        itemListElement: COMPANION_APPS.map((app, index) => ({
            "@type": "ListItem",
            position: index + 1,
            item: {
                "@type": "WebApplication",
                name: app.name,
                url: app.url,
                description: app.description,
                image: absoluteUrl(app.image.src),
                applicationCategory: APPLICATION_CATEGORY[app.id] ?? "ReferenceApplication",
                operatingSystem: "Web",
                isPartOf: { "@type": "WebSite", name: SITE_NAME, url: SITE_URL },
            },
        })),
    };

    return (
        <>
            <JsonLd data={itemList} />
            <PageHero
                title="Apps"
                description="Companion apps that carry the study from the blog into reading, storytelling and learning Hebrew."
            />
            <ul className="space-y-6">
                {COMPANION_APPS.map((app, index) => {
                    const posts = app.postSlugs.flatMap((slug) => {
                        const post = bySlug.get(slug);
                        return post ? [{ slug, title: post.title }] : [];
                    });
                    return (
                        <li key={app.id} className="rounded-xl border border-line bg-surface p-6">
                            <Image
                                src={app.image.src}
                                alt={app.image.alt}
                                width={app.image.width}
                                height={app.image.height}
                                loading={index === 0 ? "eager" : "lazy"}
                                sizes="(min-width: 1024px) 900px, 100vw"
                                className="mb-4 h-auto w-full rounded-lg border border-line"
                            />
                            <h2 className="font-serif text-xl font-bold text-ink">{app.name}</h2>
                            <p className="mt-1 text-sm text-ink-muted">{app.tagline}</p>
                            <p className="mt-3 text-base leading-relaxed text-ink-muted">{app.description}</p>
                            <p className="mt-3 text-sm text-ink-muted">{new URL(app.url).host}</p>
                            <p className="mt-3">
                                <a href={app.url} target="_blank" rel="noopener noreferrer" className={linkClass}>
                                    Open {app.name}
                                </a>
                            </p>
                            {posts.length > 0 && (
                                <div className="mt-4">
                                    <p className="text-sm font-medium text-ink">Related posts</p>
                                    <ul className="mt-1 space-y-1 text-base">
                                        {posts.map((post) => (
                                            <li key={post.slug}>
                                                <Link href={`/posts/${post.slug}`} className={linkClass}>
                                                    {post.title}
                                                </Link>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}
                        </li>
                    );
                })}
            </ul>
        </>
    );
}
