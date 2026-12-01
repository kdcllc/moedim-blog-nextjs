import type { Metadata } from "next";
import { pageMetadata } from "../lib/seo/seo.mjs";
import PageHero from "../components/PageHero";
import { GLOSSARY } from "../lib/glossary/glossary.mjs";

export const metadata: Metadata = {
    ...pageMetadata({ path: "/glossary" }),
    title: "Glossary",
    description: "Plain definitions of the Hebrew and Messianic terms used in the posts, from A to Z.",
};

export default function GlossaryPage() {
    return (
        <>
            <PageHero
                title="Glossary"
                description="Hebrew and Messianic terms you will meet in the posts, explained in a sentence or two."
            />
            <p className="mb-10 text-base text-ink-muted">
                These definitions describe how this site uses each term. They are short introductions, not complete accounts.
            </p>
            <dl className="space-y-8">
                {GLOSSARY.map((entry) => (
                    <div key={entry.id}>
                        <dt id={entry.id} className="scroll-mt-24 font-serif text-xl font-bold text-ink">
                            {entry.term}
                            {entry.hebrew && (
                                <span lang="he" dir="rtl" className="ml-3 text-lg font-normal text-ink-muted">
                                    {entry.hebrew}
                                </span>
                            )}
                        </dt>
                        <dd className="mt-2 text-base leading-relaxed text-ink-muted">{entry.definition}</dd>
                    </div>
                ))}
            </dl>
        </>
    );
}
