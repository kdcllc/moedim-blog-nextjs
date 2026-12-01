export default function PostLicense() {
    return (
        <div className="mt-12 pt-8 border-t border-line">
            <div className="bg-surface-muted rounded-lg p-6 border border-line">
                <div className="flex flex-col md:flex-row items-start md:items-center gap-4 text-sm text-ink-muted">
                    <a
                        rel="license noopener noreferrer"
                        href="http://creativecommons.org/licenses/by-nc-nd/4.0/"
                        target="_blank"
                        className="flex-shrink-0"
                    >
                        <span className="inline-block rounded border border-line px-2 py-1 font-mono text-xs font-semibold uppercase tracking-wide text-ink">
                            CC BY-NC-ND 4.0
                        </span>
                    </a>
                    <p className="leading-relaxed">
                        This work is licensed under a{" "}
                        <a
                            rel="license noopener noreferrer"
                            href="http://creativecommons.org/licenses/by-nc-nd/4.0/"
                            target="_blank"
                            className="text-accent underline underline-offset-2 hover:decoration-2 transition-colors"
                        >
                            Creative Commons Attribution-NonCommercial-NoDerivatives 4.0 International License
                        </a>.
                    </p>
                </div>
            </div>
        </div>
    );
}
