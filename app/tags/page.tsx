import Link from "next/link";
import { getAllTags } from "../components/PostsService";

export default function TagsPage() {
    const tags = getAllTags();

    return (
        <>
            <section className="mb-12">
                <div className="rounded-2xl border border-stone-700 bg-gradient-to-br from-stone-800 to-stone-900 p-10 md:p-12 shadow-lg">
                    <h1 className="text-3xl md:text-4xl font-bold text-stone-50 mb-4">Browse by Tags</h1>
                    <p className="mt-3 text-lg text-stone-300 leading-relaxed">
                        Explore all the topics covered in the blog. Click on any tag to see related posts.
                    </p>
                </div>
            </section>

            <section className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {tags.map(({ tag, slug, count }) => (
                    <Link 
                        key={slug} 
                        href={`/tags/${slug}`}
                        className="group block p-6 rounded-xl border border-stone-700 bg-stone-800/50 hover:bg-stone-800 hover:border-amber-600 transition-all duration-300 shadow-md hover:shadow-xl"
                    >
                        <div className="flex items-start justify-between mb-2">
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6 text-amber-500 group-hover:text-amber-400 transition-colors">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M9.568 3H5.25A2.25 2.25 0 003 5.25v4.318c0 .597.237 1.17.659 1.591l9.581 9.581c.699.699 1.78.872 2.607.33a18.095 18.095 0 005.223-5.223c.542-.827.369-1.908-.33-2.607L11.16 3.66A2.25 2.25 0 009.568 3z" />
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6 6h.008v.008H6V6z" />
                            </svg>
                            <span className="inline-flex items-center justify-center px-2.5 py-1 text-xs font-semibold rounded-full bg-amber-900/40 text-amber-300 border border-amber-700">
                                {count}
                            </span>
                        </div>
                        <h3 className="text-lg font-semibold text-stone-100 group-hover:text-amber-400 transition-colors capitalize">
                            {tag}
                        </h3>
                        <p className="text-sm text-stone-400 mt-1">
                            {count} {count === 1 ? 'post' : 'posts'}
                        </p>
                    </Link>
                ))}
            </section>

            {tags.length === 0 && (
                <div className="text-center py-12">
                    <p className="text-stone-400 text-lg">No tags found.</p>
                </div>
            )}
        </>
    );
}
