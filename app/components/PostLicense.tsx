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
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                            alt="Creative Commons License"
                            width={88}
                            height={31}
                            loading="lazy"
                            style={{ borderWidth: 0 }}
                            src="https://i.creativecommons.org/l/by-nc-nd/4.0/88x31.png"
                            className="w-[88px] h-[31px]"
                        />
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
