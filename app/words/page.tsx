import Link from "next/link";
import type { Metadata } from "next";
import { pageMetadata } from "../lib/seo/seo.mjs";
import PageHero from "../components/PageHero";
import { getPostContent, getPostMetadata } from "../components/PostsService";
import { buildWordIndex } from "../lib/words/words.mjs";

export const metadata: Metadata = {
    ...pageMetadata({ path: "/words" }),
    title: "Word studies",
    description: "Hebrew and Greek words studied in the posts, by Strong's number, with the posts that cite them.",
};

const linkClass = "rounded transition-colors hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export default function WordsPage() {
    const posts = getPostMetadata().map((post) => ({
        slug: post.slug,
        title: post.title,
        date: post.date,
        content: getPostContent(post.slug).content,
    }));
    const index = buildWordIndex(posts);
    const sections = [
        { id: "hebrew", label: "Hebrew", entries: index.filter((e) => e.lang === "hebrew") },
        { id: "greek", label: "Greek", entries: index.filter((e) => e.lang === "greek") },
    ].filter((s) => s.entries.length > 0);

    return (
        <>
            <PageHero
                title="Word studies"
                description="Hebrew and Greek words studied in the posts, by Strong's number."
            />
            {sections.length === 0 ? (
                <p className="text-base text-ink-muted">No word studies yet.</p>
            ) : (
                <div className="space-y-12">
                    {sections.map((section) => (
                        <section key={section.id}>
                            <h2 id={section.id} className="scroll-mt-24 font-serif text-2xl font-bold text-ink">{section.label}</h2>
                            <ul className="mt-4 divide-y divide-line">
                                {section.entries.map((entry) => (
                                    <li key={entry.id}>
                                        <Link href={`/words/${entry.id}`} className={`flex flex-wrap items-baseline gap-x-3 gap-y-1 py-3 ${linkClass}`}>
                                            <span className="font-medium text-accent">{entry.strongs}</span>{" "}
                                            {entry.lemma && (
                                                entry.lang === "hebrew"
                                                    ? <span lang="he" dir="rtl" className="text-lg text-ink">{entry.lemma}</span>
                                                    : <span lang="grc" className="text-lg text-ink">{entry.lemma}</span>
                                            )}{" "}
                                            {entry.translit && <><span className="italic text-ink-muted">{entry.translit}</span>{" "}</>}
                                            <span className="text-base text-ink-muted">{entry.gloss ?? "No definition yet"}</span>{" "}
                                            <span className="text-sm text-ink-subtle">{entry.posts.length} {entry.posts.length === 1 ? "post" : "posts"}</span>
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ))}
                </div>
            )}
        </>
    );
}
