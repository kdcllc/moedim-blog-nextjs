import type { CompanionApp } from "../lib/apps/apps.d.mts";

const FOCUS =
    "rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas";
const LINK = `text-accent underline underline-offset-2 hover:text-ink ${FOCUS}`;

export default function CompanionApps({ apps }: { apps: readonly CompanionApp[] }) {
    if (apps.length === 0) return null;
    return (
        <aside aria-label="Companion app" className="mb-10 rounded-xl border border-line bg-surface p-4">
            <p className="text-sm font-medium uppercase tracking-widest text-ink-subtle">
                {apps.length > 1 ? "Companion apps" : "Companion app"}
            </p>
            <ul className="mt-2 space-y-4">
                {apps.map((app) => (
                    <li key={app.id}>
                        <p className="font-serif text-lg font-semibold text-ink">
                            <a href={app.url} target="_blank" rel="noopener noreferrer" className={LINK}>
                                {app.name}
                            </a>
                        </p>
                        <p className="text-sm font-medium text-ink-muted">{app.tagline}</p>
                        <p className="mt-1 text-base text-ink-muted">{app.description}</p>
                    </li>
                ))}
            </ul>
        </aside>
    );
}
