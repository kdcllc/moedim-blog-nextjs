import Link from "next/link";
import type { Metadata } from "next";
import PageHero from "../../components/PageHero";
import PostMeta from "../../components/PostMeta";
import { getPostMetadata } from "../../components/PostsService";
import { getSeries } from "../../lib/series/series.mjs";
import JsonLd from "../../components/JsonLd";
import { breadcrumbJsonLd, pageMetadata } from "../../lib/seo/seo.mjs";

export const dynamicParams = false;

export const generateStaticParams = () => getSeries(getPostMetadata()).map((s) => ({ slug: s.slug }));

const findSeries = (slug: string) => {
    const found = getSeries(getPostMetadata()).find((s) => s.slug === slug);
    if (!found) throw new Error(`Unknown series: ${slug}`);
    return found;
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
    const { slug } = await params;
    const series = findSeries(slug);
    return {
        title: series.name,
        description: `A ${series.posts.length}-part series, in reading order.`,
        ...pageMetadata({ path: `/series/${slug}` }),
    };
}

export default async function SeriesPage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    const series = findSeries(slug);

    return (
        <>
            <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: series.name, path: `/series/${slug}` }])} />
            <PageHero title={series.name} description={`A ${series.posts.length}-part series, in reading order.`} />
            <ol className="grid grid-cols-1 gap-4">
                {series.posts.map((post) => (
                    <li key={post.slug} className="card group relative p-4 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring has-[a:focus-visible]:ring-offset-2 has-[a:focus-visible]:ring-offset-canvas">
                        <PostMeta date={post.date} className="mb-1" />
                        <h2 className="font-serif text-lg font-semibold leading-snug text-ink transition-colors group-hover:text-accent">
                            <Link href={`/posts/${post.slug}`} className="after:absolute after:inset-0 focus-visible:outline-none">
                                {post.title}
                            </Link>
                        </h2>
                        <p className="mt-1 text-sm leading-relaxed text-ink-muted">{post.description}</p>
                    </li>
                ))}
            </ol>
        </>
    );
}
