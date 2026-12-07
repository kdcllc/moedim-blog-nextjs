import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { pageMetadata } from "../../lib/seo/seo.mjs";
import { getPostContent, getPostMetadata } from "../../components/PostsService";
import { formatDate } from "../../components/formatDate";
import { buildWordIndex, lexiconUrl, wordDescription } from "../../lib/words/words.mjs";

export const dynamicParams = false;

const linkClass = "rounded transition-colors hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

function loadIndex() {
    return buildWordIndex(
        getPostMetadata().map((post) => ({
            slug: post.slug,
            title: post.title,
            date: post.date,
            content: getPostContent(post.slug).content,
        })),
    );
}

export const generateStaticParams = () => loadIndex().map((e) => ({ id: e.id }));

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
    const { id } = await params;
    const entry = loadIndex().find((e) => e.id === id);
    if (!entry) return {};
    return {
        ...pageMetadata({ path: `/words/${id}` }),
        title: `${entry.strongs} ${entry.translit ?? entry.lemma ?? ""}`.trim(),
        description: wordDescription(entry),
    };
}

export default async function WordPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const entry = loadIndex().find((e) => e.id === id);
    if (!entry) notFound();

    return (
        <article>
            <h1 className="font-serif text-3xl font-bold text-ink md:text-4xl">
                {entry.lemma ? (
                    <>
                        <span lang={entry.lang === "hebrew" ? "he" : "grc"} dir={entry.lang === "hebrew" ? "rtl" : undefined}>{entry.lemma}</span>
                        {entry.translit && <>{" "}<span className="ml-3 text-2xl font-normal italic text-ink-muted">{entry.translit}</span></>}
                    </>
                ) : (
                    entry.strongs
                )}
            </h1>
            <p className="mt-4 text-lg text-ink-muted">
                <span className="font-medium text-ink">{entry.strongs}</span>
                {" · "}
                {entry.gloss ?? "No definition yet"}
            </p>
            <p className="mt-4 text-base text-ink-muted">
                Strong&apos;s {entry.strongs} is cited in {entry.posts.length} {entry.posts.length === 1 ? "post" : "posts"} on Moedim.dev.
            </p>
            <p className="mt-6">
                <a
                    href={lexiconUrl(entry.strongs)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`text-accent underline underline-offset-2 ${linkClass}`}
                >
                    Look up {entry.strongs} in Blue Letter Bible
                    <span className="sr-only"> (opens in new tab)</span>
                </a>
            </p>
            <section className="mt-10">
                <h2 className="font-serif text-2xl font-bold text-ink">Posts that cite {entry.strongs}</h2>
                <ul className="mt-4 space-y-1.5">
                    {entry.posts.map((post) => (
                        <li key={post.slug} className="text-base text-ink">
                            <Link href={`/posts/${post.slug}`} className={`underline underline-offset-2 ${linkClass}`}>{post.title}</Link>
                            {post.date && <span className="text-ink-muted"> · {formatDate(post.date)}</span>}
                        </li>
                    ))}
                </ul>
            </section>
            <p className="mt-10">
                <Link href="/words" className={`text-accent underline underline-offset-2 ${linkClass}`}>All word studies</Link>
            </p>
        </article>
    );
}
