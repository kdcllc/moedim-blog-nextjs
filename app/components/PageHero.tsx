import type { ReactNode } from "react";

export default function PageHero({ title, description, eyebrow, children }: { title: ReactNode; description?: ReactNode; eyebrow?: ReactNode; children?: ReactNode }) {
    return (
        <section className="page-hero mb-12">
            {eyebrow && <p className="mb-3 text-sm font-medium uppercase tracking-widest text-accent">{eyebrow}</p>}
            <h1 className="font-serif text-3xl font-bold text-ink md:text-4xl">{title}</h1>
            {description && <p className="mt-4 text-lg leading-relaxed text-ink-muted">{description}</p>}
            {children && <div className="mt-8 flex flex-wrap gap-4">{children}</div>}
        </section>
    );
}
