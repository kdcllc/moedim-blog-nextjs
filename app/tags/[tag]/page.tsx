import Link from "next/link";
import PostPreview from "../../components/PostPreview";
import { getPostsByTag, getTagParams, getTagBySlug } from "../../components/PostsService";

export const generateStaticParams = async () => {
    return getTagParams();
}

export default async function TagPage({ params }: { params: Promise<{ tag: string }> }) {
    const { tag: tagSlug } = await params;
    const posts = getPostsByTag(tagSlug);
    const tagData = getTagBySlug(tagSlug);
    const displayTag = tagData?.tag || tagSlug;

    return (
        <>
            <section className="mb-12">
                <div className="rounded-2xl border border-stone-700 bg-gradient-to-br from-stone-800 to-stone-900 p-10 md:p-12 shadow-lg">
                    <div className="flex items-center gap-3 mb-4">
                        <Link 
                            href="/tags" 
                            className="text-amber-400 hover:text-amber-300 transition-colors"
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
                            </svg>
                        </Link>
                        <h1 className="text-3xl md:text-4xl font-bold text-stone-50">
                            Posts tagged with <span className="text-amber-400 capitalize">"{displayTag}"</span>
                        </h1>
                    </div>
                    <p className="mt-3 text-lg text-stone-300 leading-relaxed">
                        Found {posts.length} {posts.length === 1 ? 'post' : 'posts'} with this tag.
                    </p>
                </div>
            </section>

            <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {posts.map((post) => (
                    <PostPreview key={post.slug} {...post} />
                ))}
            </section>

            {posts.length === 0 && (
                <div className="text-center py-12">
                    <p className="text-stone-400 text-lg mb-4">No posts found with this tag.</p>
                    <Link 
                        href="/tags" 
                        className="inline-flex items-center px-6 py-3 rounded-lg bg-amber-600 text-white font-medium hover:bg-amber-700 transition-colors"
                    >
                        Browse all tags
                    </Link>
                </div>
            )}
        </>
    );
}
