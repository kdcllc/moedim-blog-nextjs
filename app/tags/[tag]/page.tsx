import type { Metadata } from "next";
import Link from "next/link";
import PageHero from "../../components/PageHero";
import PostPreview from "../../components/PostPreview";
import { getPostsByTag, getTagParams, getTagBySlug } from "../../components/PostsService";

export const generateStaticParams = async () => {
    return getTagParams();
}

export async function generateMetadata({ params }: { params: Promise<{ tag: string }> }): Promise<Metadata> {
    const { tag } = await params;
    const raw = getTagBySlug(tag)?.tag || tag;
    const t = raw.replace(/(^|\s)(\S)/g, (_, sp, c) => sp + c.toUpperCase());
    return {
        title: `Posts tagged “${t}”`,
        description: `Posts on Moedim.dev tagged “${t}”.`,
    };
}

export default async function TagPage({ params }: { params: Promise<{ tag: string }> }) {
    const { tag: tagSlug } = await params;
    const posts = getPostsByTag(tagSlug);
    const tagData = getTagBySlug(tagSlug);
    const displayTag = tagData?.tag || tagSlug;

    return (
        <>
            <PageHero
                eyebrow={<Link href="/tags" className="hover:underline">← All tags</Link>}
                title={<>Posts tagged “<span className="capitalize">{displayTag}</span>”</>}
                description={`Found ${posts.length} ${posts.length === 1 ? 'post' : 'posts'} with this tag.`}
            />

            <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {posts.map((post) => (
                    <PostPreview key={post.slug} {...post} />
                ))}
            </section>

            {posts.length === 0 && (
                <div className="text-center py-12">
                    <p className="text-ink-muted text-lg mb-4">No posts found with this tag.</p>
                    <Link href="/tags" className="btn">
                        Browse all tags
                    </Link>
                </div>
            )}
        </>
    );
}
