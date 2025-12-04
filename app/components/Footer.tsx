export default function Footer() {
    return (
        <footer className="mt-16 border-t border-stone-200 dark:border-stone-800">
            <div className="site-container py-8 flex items-center justify-between text-sm text-stone-500 dark:text-stone-400">
                <p>© {new Date().getFullYear()} Moedim.dev</p>
                <p>
                    <a className="hover:text-amber-700 dark:hover:text-amber-400 transition-colors" href="https://kingdavidconsulting.com" target="_blank" rel="noreferrer">
                        King David Consulting LLC
                    </a>
                </p>
            </div>
        </footer>
    );
}