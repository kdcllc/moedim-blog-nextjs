import Link from "next/link";
import { Fragment } from "react";
import type { ReactNode } from "react";
import Markdown, { RuleType } from "markdown-to-jsx";
import { findScriptureRefs } from "../lib/scripture/scripture.mjs";
import { GLOSSARY, findGlossaryTerms } from "../lib/glossary/glossary.mjs";

const DEFINITIONS = new Map(GLOSSARY.map((entry) => [entry.id, entry.definition]));

interface Span {
    start: number;
    end: number;
    node: (key: string) => ReactNode;
}

/** Splits plain text into Scripture links and first-occurrence glossary links; Scripture wins overlaps. */
function annotate(text: string, seen: Set<string>): ReactNode[] | null {
    const spans: Span[] = findScriptureRefs(text).map((ref) => ({
        start: ref.start,
        end: ref.end,
        node: (key) => (
            <a key={key} href={ref.url} target="_blank" rel="noopener noreferrer" title={`Read ${ref.text} (TLV) on Bible Gateway`} className="underline underline-offset-2 hover:text-ink">
                {ref.text}
            </a>
        ),
    }));
    const overlapsScripture = (start: number, end: number) => spans.some((s) => start < s.end && end > s.start);
    // Terms overlapping a Scripture span are discarded before any term claims its once-per-post slot.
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
    let skip = 0;
    return (
        <Markdown
            options={{
                renderRule(next, node, _render, state) {
                    if (node.type === RuleType.heading || node.type === RuleType.link || (node.type === RuleType.htmlBlock && /^(a|h[1-6]|pre|code)$/i.test(node.tag))) {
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
