import type { Metadata } from "next";
import Markdown from "markdown-to-jsx";
import Image from "next/image";
import { getPostContent, getPostMetadata, getSlugParams } from "../../components/PostsService";
import { calculateReadingTime } from "../../components/readingTime";
import PostLicense from "../../components/PostLicense";
import PostMeta from "../../components/PostMeta";
import PostNav from "../../components/PostNav";
import RelatedPosts from "../../components/RelatedPosts";
import { relatedPosts } from "../../lib/related/related.mjs";
import TagChip from "../../components/TagChip";

export const generateStaticParams = () => {
    return getSlugParams();
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
    const { slug } = await params;
    const post = getPostContent(slug);
    return {
        title: post.data.title,
        description: post.data.description,
    };
}

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    const post = getPostContent(slug);
    const readingTime = calculateReadingTime(post.content);

    // Posts are sorted newest first: previous = older, next = newer
    const all = getPostMetadata();
    const index = all.findIndex((p) => p.slug === slug);
    const tags = index >= 0 ? all[index].tags : [];
    const older = index >= 0 ? all[index + 1] : undefined;
    const newer = index > 0 ? all[index - 1] : undefined;
    const prev = older ? { slug: older.slug, title: older.title } : undefined;
    const next = newer ? { slug: newer.slug, title: newer.title } : undefined;

    const related = relatedPosts(all, slug, { exclude: [prev?.slug, next?.slug].filter((s): s is string => !!s) });

    return (
        <article>
            <header className="mx-auto mb-10 max-w-[43rem]">
                <h1 className="font-serif text-4xl md:text-5xl font-bold text-ink mb-4 leading-tight">{post.data.title}</h1>
                {post.data.subtitle && (
                    <p className="text-xl text-ink-muted mb-4 leading-relaxed">{post.data.subtitle}</p>
                )}
                <PostMeta date={post.data.date} readingTime={readingTime} />
                {tags.length > 0 && (
                    <div className="mt-6 flex flex-wrap gap-2">
                        {tags.map((tag: string) => (
                            <TagChip key={tag} tag={tag} size="md" />
                        ))}
                    </div>
                )}
            </header>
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
            <div className="prose prose-lg mx-auto max-w-[43rem]">
                <Markdown>{post.content}</Markdown>
            </div>
            <div className="mx-auto max-w-[43rem]">
                <PostLicense />
                <RelatedPosts posts={related} />
                <PostNav prev={prev} next={next} />
            </div>
        </article>
    )
}
