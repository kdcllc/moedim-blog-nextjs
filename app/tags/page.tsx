import Link from "next/link";
import type { Metadata } from "next";
import PageHero from "../components/PageHero";
import { getAllTags } from "../components/PostsService";

export const metadata: Metadata = { title: "Tags", description: "Browse Moedim.dev posts by tag." };

export default function TagsPage() {
    const tags = getAllTags();

    return (
        <>
            <PageHero
                title="Browse by Tags"
                description="Explore all the topics covered in the blog. Click on any tag to see related posts."
            />

            <section className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {tags.map(({ tag, slug, count }) => (
                    <Link key={slug} href={`/tags/${slug}`} className="card group block p-6">
                        <div className="flex items-start justify-between mb-2">
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6 text-accent" aria-hidden="true">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M9.568 3H5.25A2.25 2.25 0 003 5.25v4.318c0 .597.237 1.17.659 1.591l9.581 9.581c.699.699 1.78.872 2.607.33a18.095 18.095 0 005.223-5.223c.542-.827.369-1.908-.33-2.607L11.16 3.66A2.25 2.25 0 009.568 3z" />
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6 6h.008v.008H6V6z" />
                            </svg>
                        </div>
                        <h2 className="font-serif text-lg font-semibold text-ink group-hover:text-accent transition-colors capitalize">
                            {tag}
                        </h2>
                        <p className="text-sm text-ink-subtle mt-1">
                            {count} {count === 1 ? 'post' : 'posts'}
                        </p>
                    </Link>
                ))}
            </section>

            {tags.length === 0 && (
                <div className="text-center py-12">
                    <p className="text-ink-muted text-lg">No tags found.</p>
                </div>
            )}
        </>
    );
}
