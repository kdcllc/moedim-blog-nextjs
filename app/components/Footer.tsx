import Link from "next/link";
import { COMPANION_APPS } from "../lib/apps/apps.mjs";

const appVersion = process.env.NEXT_PUBLIC_APP_VERSION;
const commitSha = process.env.NEXT_PUBLIC_COMMIT_SHA;

const linkClass = "inline-block py-1.5 rounded transition-colors hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export default function Footer() {
    return (
        <footer className="mt-auto border-t border-line bg-surface">
            <div className="site-container flex flex-col gap-4 py-8 text-sm text-ink-muted sm:flex-row sm:items-center sm:justify-between">
                <p>
                    © {new Date().getFullYear()} Moedim.dev
                    {appVersion && (
                        <span className="ml-2 text-ink-subtle" title="Site version">
                            · v{appVersion}{commitSha ? ` · ${commitSha}` : ''}
                        </span>
                    )}
                </p>
                <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-5 gap-y-2">
                    <a className={linkClass} href="/feed.xml">RSS</a>
                    <Link className={linkClass} href="/about">About</Link>
                    <Link className={linkClass} href="/contact">Contact</Link>
                    <Link className={linkClass} href="/search">Search</Link>
                    <Link className={linkClass} href="/glossary">Glossary</Link>
                    <Link className={linkClass} href="/words">Word studies</Link>
                    <Link className={linkClass} href="/scripture">Scripture index</Link>
                    {COMPANION_APPS.map((app) => (
                        <a key={app.id} className={linkClass} href={app.url} target="_blank" rel="noopener noreferrer">{app.name}</a>
                    ))}
                    <a className={linkClass} href="https://kingdavidconsulting.com" target="_blank" rel="noopener noreferrer">
                        King David Consulting LLC
                    </a>
                </nav>
            </div>
        </footer>
    );
}
