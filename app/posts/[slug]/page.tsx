import type { Metadata } from "next";
import AnnotatedMarkdown from "../../components/AnnotatedMarkdown";
import Image from "next/image";
import { getPostContent, getPostMetadata, getSlugParams } from "../../components/PostsService";
import { calculateReadingTime } from "../../components/readingTime";
import CompanionApps from "../../components/CompanionApps";
import { appsForPost } from "../../lib/apps/apps.mjs";
import PostLicense from "../../components/PostLicense";
import PostMeta from "../../components/PostMeta";
import PostNav from "../../components/PostNav";
import ContactPrompt from "../../components/ContactPrompt";
import RelatedPosts from "../../components/RelatedPosts";
import { relatedPosts } from "../../lib/related/related.mjs";
import SeriesBox from "../../components/SeriesBox";
import TagChip from "../../components/TagChip";
import { seriesContext } from "../../lib/series/series.mjs";
import JsonLd from "../../components/JsonLd";
import TableOfContents from "../../components/TableOfContents";
import PrintButton from "../../components/PrintButton";
import { TOC_MIN, tocEntries } from "../../lib/toc/toc.mjs";
import { articleJsonLd, SITE_URL, absoluteUrl, breadcrumbJsonLd, isoDate, pageMetadata } from "../../lib/seo/seo.mjs";

export const generateStaticParams = () => {
    return getSlugParams();
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
    const { slug } = await params;
    const post = getPostContent(slug);
    return {
        title: post.data.title,
        description: post.data.description,
        ...pageMetadata({
            path: `/posts/${slug}`,
            title: post.data.title,
            description: post.data.description,
            image: `/posts/${slug}/og.png`,
            imageWidth: 1200,
            imageHeight: 630,
            imageType: "image/png",
            imageAlt: post.data.title,
            type: "article",
            publishedTime: isoDate(post.data.date),
            tags: getPostMetadata().find((p) => p.slug === slug)?.tags ?? [],
        }),
    };
}

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    const post = getPostContent(slug);
    const readingTime = calculateReadingTime(post.content);
    const toc = tocEntries(post.content);
    const cover = typeof post.data.coverImage === "string" && post.data.coverImage ? post.data.coverImage : undefined;
    const printUrl = `${SITE_URL.replace(/^https?:\/\//i, "")}/posts/${slug}`;

    // Posts are sorted newest first: previous = older, next = newer
    const all = getPostMetadata();
    const index = all.findIndex((p) => p.slug === slug);
    const tags = index >= 0 ? all[index].tags : [];
    const older = index >= 0 ? all[index + 1] : undefined;
    const newer = index > 0 ? all[index - 1] : undefined;
    const prev = older ? { slug: older.slug, title: older.title } : undefined;
    const next = newer ? { slug: newer.slug, title: newer.title } : undefined;

    const series = seriesContext(all, slug);
    // In a series the bottom links follow the parts; at either end the missing side falls back to the chronological neighbour.
    const navPrev = series?.prev ? { slug: series.prev.slug, title: series.prev.title } : prev;
    const navNext = series?.next ? { slug: series.next.slug, title: series.next.title } : next;
    const prevLabel = series?.prev ? "Previous part" : "Previous";
    const nextLabel = series?.next ? "Next part" : "Next";

    const related = relatedPosts(all, slug, { exclude: [navPrev?.slug, navNext?.slug].filter((s): s is string => !!s) });

    const crumbs = [
        { name: "Home", path: "/" },
        ...(series ? [{ name: series.name, path: `/series/${series.slug}` }] : []),
        { name: post.data.title, path: `/posts/${slug}` },
    ];

    return (
        <article>
            <JsonLd
                data={articleJsonLd({
                    slug,
                    title: post.data.title,
                    description: post.data.description,
                    date: post.data.date,
                    image: [absoluteUrl(`/posts/${slug}/og.png`), ...(cover ? [cover] : [])],
                    tags,
                })}
            />
            <JsonLd data={breadcrumbJsonLd(crumbs)} />
            <header className="mx-auto mb-10 max-w-[43rem]">
                <h1 className="font-serif text-4xl md:text-5xl font-bold text-ink mb-4 leading-tight">{post.data.title}</h1>
                {post.data.subtitle && (
                    <p className="text-xl text-ink-muted mb-4 leading-relaxed">{post.data.subtitle}</p>
                )}
                <PostMeta date={post.data.date} readingTime={readingTime} />
                <div className="mt-4">
                    <PrintButton />
                </div>
                <p className="hidden print:block mt-2 text-sm">{printUrl}</p>
                {tags.length > 0 && (
                    <div className="mt-6 flex flex-wrap gap-2">
                        {tags.map((tag: string) => (
                            <TagChip key={tag} tag={tag} size="md" />
                        ))}
                    </div>
                )}
            </header>
            {series && <SeriesBox series={series} />}
            {post.data.coverImage && (
                <div className="mx-auto mb-10 max-w-[43rem] overflow-hidden rounded-xl">
                    <Image
                        src={post.data.coverImage}
                        alt={post.data.title}
                        width={1200}
                        height={600}
                        className="w-full aspect-[2/1] object-cover"
                        priority
                    />
                </div>
            )}
            <TableOfContents entries={toc} variant="inline" />
            <div className="relative">
                {toc.length >= TOC_MIN && (
                    <div className="hidden xl:block absolute bottom-0 left-[calc(50%+21.5rem+1.5rem)] top-0 w-44 max-w-[14rem] 2xl:w-56">
                        <TableOfContents entries={toc} variant="sidebar" />
                    </div>
                )}
                <div className="prose prose-lg mx-auto max-w-[43rem]">
                    <AnnotatedMarkdown>{post.content}</AnnotatedMarkdown>
                </div>
            </div>
            <div className="mx-auto max-w-[43rem]">
                <CompanionApps apps={appsForPost(slug)} />
                <PostLicense />
                <RelatedPosts posts={related} />
                <PostNav prev={navPrev} next={navNext} prevLabel={prevLabel} nextLabel={nextLabel} />
                <ContactPrompt />
            </div>
        </article>
    )
}
