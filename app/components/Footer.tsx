const appVersion = process.env.NEXT_PUBLIC_APP_VERSION;
const commitSha = process.env.NEXT_PUBLIC_COMMIT_SHA;

export default function Footer() {
    return (
        <footer className="mt-16 border-t border-stone-200 dark:border-stone-800">
            <div className="site-container py-8 flex items-center justify-between text-sm text-stone-500 dark:text-stone-400">
                <p>
                    © {new Date().getFullYear()} Moedim.dev
                    {appVersion && (
                        <span className="ml-2 text-stone-400 dark:text-stone-500" title="Site version">
                            · v{appVersion}{commitSha ? ` · ${commitSha}` : ''}
                        </span>
                    )}
                </p>
                <p>
                    <a className="hover:text-amber-700 dark:hover:text-amber-400 transition-colors" href="https://kingdavidconsulting.com" target="_blank" rel="noreferrer">
                        King David Consulting LLC
                    </a>
                </p>
            </div>
        </footer>
    );
}