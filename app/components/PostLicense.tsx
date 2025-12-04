export default function PostLicense() {
    return (
        <div className="mt-12 pt-8 border-t border-stone-200 dark:border-stone-800">
            <div className="bg-stone-100 dark:bg-stone-900 rounded-lg p-6 border border-stone-200 dark:border-stone-800">
                <div className="flex flex-col md:flex-row items-start md:items-center gap-4 text-sm text-stone-600 dark:text-stone-400">
                    <a
                        rel="license"
                        href="http://creativecommons.org/licenses/by-nc-nd/4.0/"
                        target="_blank"
                        className="flex-shrink-0"
                    >
                        <img
                            alt="Creative Commons License"
                            style={{ borderWidth: 0 }}
                            src="https://i.creativecommons.org/l/by-nc-nd/4.0/88x31.png"
                            className="w-[88px] h-[31px]"
                        />
                    </a>
                    <p className="leading-relaxed">
                        This work is licensed under a{" "}
                        <a
                            rel="license"
                            href="http://creativecommons.org/licenses/by-nc-nd/4.0/"
                            target="_blank"
                            className="text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300 underline transition-colors"
                        >
                            Creative Commons Attribution-NonCommercial-NoDerivatives 4.0 International License
                        </a>.
                    </p>
                </div>
            </div>
        </div>
    );
}
