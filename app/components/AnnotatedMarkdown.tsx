import Link from "next/link";
import { Fragment } from "react";
import type { ReactNode } from "react";
import Markdown, { RuleType } from "markdown-to-jsx";
import { findPassageRefs } from "../lib/scripture/scripture.mjs";
import { GLOSSARY, findGlossaryTerms } from "../lib/glossary/glossary.mjs";
import { findStrongsRefs, getWord, wordId } from "../lib/words/words.mjs";
import { createSlugger, headingNodeText } from "../lib/toc/toc.mjs";

const DEFINITIONS = new Map(GLOSSARY.map((entry) => [entry.id, entry.definition]));

interface Span {
    start: number;
    end: number;
    node: (key: string) => ReactNode;
}

const LINK_CLASS = "text-accent underline underline-offset-2 hover:text-ink rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas";

/** Splits plain text into Scripture, Strong's and first-occurrence glossary links; precedence is Scripture, Strong's, glossary. */
function annotate(text: string, seen: Set<string>): ReactNode[] | null {
    const spans: Span[] = findPassageRefs(text).map((ref) => ({
        start: ref.start,
        end: ref.end,
        node: (key) => (
            <a key={key} href={ref.url} target="_blank" rel="noopener noreferrer" title={ref.source === "apocrypha" ? `Read ${ref.text} on Bible Gateway` : `Read ${ref.text} in the Hebrew Bible Reader`} className="underline underline-offset-2 hover:text-ink">
                {ref.text}
            </a>
        ),
    }));
    const overlapsScripture = (start: number, end: number) => spans.some((s) => start < s.end && end > s.start);
    for (const ref of findStrongsRefs(text)) {
        if (overlapsScripture(ref.start, ref.end)) continue;
        const id = wordId(ref.strongs);
        const word = getWord(ref.strongs);
        spans.push({
            start: ref.start,
            end: ref.end,
            node: (key) => (
                <a key={key} href={`/words/${id}`} title={word ? `${word.translit} — ${word.gloss}` : undefined} className={LINK_CLASS}>
                    {text.slice(ref.start, ref.end)}
                </a>
            ),
        });
    }
    // Terms overlapping a Scripture or Strong's span are discarded before any term claims its once-per-post slot.
    for (const term of findGlossaryTerms(text)) {
        if (overlapsScripture(term.start, term.end) || seen.has(term.id)) continue;
        seen.add(term.id);
        spans.push({
            start: term.start,
            end: term.end,
            node: (key) => (
                <Link
                    key={key}
                    href={`/glossary#${term.id}`}
                    title={DEFINITIONS.get(term.id)}
                    className="text-inherit underline decoration-dotted underline-offset-4"
                >
                    {term.text}
                </Link>
            ),
        });
    }
    if (spans.length === 0) return null;
    spans.sort((a, b) => a.start - b.start);
    const out: ReactNode[] = [];
    let pos = 0;
    spans.forEach((span, i) => {
        if (span.start > pos) out.push(text.slice(pos, span.start));
        out.push(span.node(`a${i}`));
        pos = span.end;
    });
    if (pos < text.length) out.push(text.slice(pos));
    return out;
}

export default function AnnotatedMarkdown({ children }: { children: string }) {
    const seen = new Set<string>();
    const slug = createSlugger();
    let skip = 0;
    return (
        <Markdown
            options={{
                // Side-effect free: markdown-to-jsx also slugifies footnote labels, which must keep their default ids.
                slugify: (input, defaultFn) => defaultFn(input),
                renderRule(next, node, _render, state) {
                    if (node.type === RuleType.heading) {
                        const Tag = `h${node.level}` as "h1";
                        const plain = headingNodeText(node);
                        const id = slug(plain);
                        skip++;
                        try {
                            return (
                                <Tag key={state.key} id={id} className="group scroll-mt-24">
                                    {_render(node.children, state)}
                                    {node.level >= 2 && node.level <= 4 && plain !== "" && (
                                        <a
                                            href={`#${id}`}
                                            className={`heading-anchor ml-2 no-underline opacity-0 group-hover:opacity-100 focus-visible:opacity-100 ${LINK_CLASS}`}
                                            aria-label={`Link to section: ${plain}`}
                                        >
                                            #
                                        </a>
                                    )}
                                </Tag>
                            );
                        } finally {
                            skip--;
                        }
                    }
                    if (node.type === RuleType.link || (node.type === RuleType.htmlBlock && /^(a|h[1-6]|pre|code)$/i.test(node.tag))) {
                        skip++;
                        try {
                            return next();
                        } finally {
                            skip--;
                        }
                    }
                    if (node.type === RuleType.text && skip === 0) {
                        const parts = annotate(node.text, seen);
                        if (parts) return <Fragment key={state.key}>{parts}</Fragment>;
                    }
                    return next();
                },
            }}
        >
            {children}
        </Markdown>
    );
}
