import Link from "next/link";
import type { Metadata } from "next";
import { pageMetadata } from "../lib/seo/seo.mjs";
import PageHero from "../components/PageHero";
import { getPostContent, getPostMetadata } from "../components/PostsService";
import { buildApocryphaIndex, buildScriptureIndex } from "../lib/scripture/scripture-index.mjs";

export const metadata: Metadata = {
    ...pageMetadata({ path: "/scripture" }),
    title: "Scripture index",
    description: "Every Bible passage cited in the posts, by book and chapter, with links to the posts that cite it.",
};

type PostEntry = { slug: string; title: string; refs: string[] };

function PostList({ posts }: { posts: PostEntry[] }) {
    return (
        <ul className="mt-2 space-y-1.5">
            {posts.map((post) => (
                <li key={post.slug} className="text-base text-ink">
                    <Link href={`/posts/${post.slug}`} className={`underline underline-offset-2 ${linkClass}`}>
                        {post.title}
                    </Link>
                    <span className="text-ink-muted"> {post.refs.join(", ")}</span>
                </li>
            ))}
        </ul>
    );
}

const linkClass = "rounded transition-colors hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export default function ScriptureIndexPage() {
    const posts = getPostMetadata("asc").map((post) => ({
        slug: post.slug,
        title: post.title,
        date: post.date,
        content: getPostContent(post.slug).content,
    }));
    const books = buildScriptureIndex(posts);
    const apocrypha = buildApocryphaIndex(posts);

    return (
        <>
            <PageHero
                title="Scripture index"
                description="Find the posts that cite a passage, book by book and chapter by chapter."
            />
            <p className="mb-10 text-base text-ink-muted">
                This list is generated from the Scripture references in the posts.
            </p>
            {books.length === 0 && apocrypha.length === 0 ? (
                <p className="text-base text-ink-muted">No Scripture references yet.</p>
            ) : (
                <>
                    <nav aria-label="Books" className="mb-12">
                        <ul className="flex flex-wrap gap-x-5 gap-y-2 text-base text-ink-muted">
                            {books.map(({ book, id }) => (
                                <li key={id}>
                                    <a href={`#${id}`} className={`inline-block py-1 ${linkClass}`}>{book}</a>
                                </li>
                            ))}
                            {apocrypha.length > 0 && (
                                <li>
                                    <a href="#apocrypha" className={`inline-block py-1 ${linkClass}`}>Apocrypha</a>
                                </li>
                            )}
                        </ul>
                    </nav>
                    <div className="space-y-12">
                        {books.map(({ book, id, chapters }) => (
                            <section key={id}>
                                <h2 id={id} className="scroll-mt-24 font-serif text-2xl font-bold text-ink">{book}</h2>
                                <div className="mt-4 space-y-6">
                                    {chapters.map((chapter) => (
                                        <div key={chapter.chapter}>
                                            <h3 className="font-serif text-lg font-bold text-ink">
                                                <a
                                                    href={chapter.url}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className={`text-accent underline-offset-2 hover:underline ${linkClass}`}
                                                >
                                                    {book} {chapter.chapter}
                                                    <span className="sr-only"> (opens in new tab)</span>
                                                </a>
                                            </h3>
                                            <PostList posts={chapter.posts} />
                                        </div>
                                    ))}
                                </div>
                            </section>
                        ))}
                        {apocrypha.length > 0 && (
                            <section aria-labelledby="apocrypha">
                                <h2 id="apocrypha" className="scroll-mt-24 font-serif text-2xl font-bold text-ink">Apocrypha</h2>
                                <p className="mt-2 text-base text-ink-muted">
                                    Not part of the Hebrew Bible. Chapter links open Bible Gateway (NRSVue).
                                </p>
                                <div className="mt-4 space-y-8">
                                    {apocrypha.map(({ book, id, chapters }) => (
                                        <div key={id}>
                                            <h3 id={id} className="scroll-mt-24 font-serif text-xl font-bold text-ink">{book}</h3>
                                            <div className="mt-3 space-y-6">
                                                {chapters.map((chapter) => (
                                                    <div key={chapter.chapter}>
                                                        <h4 className="font-serif text-lg font-bold text-ink">
                                                            <a
                                                                href={chapter.url}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className={`text-accent underline-offset-2 hover:underline ${linkClass}`}
                                                            >
                                                                {book} {chapter.chapter}
                                                                <span className="sr-only"> (opens in new tab)</span>
                                                            </a>
                                                        </h4>
                                                        <PostList posts={chapter.posts} />
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </section>
                        )}
                    </div>
                </>
            )}
        </>
    );
}
