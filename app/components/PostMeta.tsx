import { formatDate } from "./formatDate";

// Frontmatter dates are YYYY/M/D; emit zero-padded ISO YYYY-MM-DD, or undefined when unparseable.
const toIsoDate = (date: string): string | undefined => {
    const m = /^\s*(\d{4})[/-](\d{1,2})[/-](\d{1,2})\s*$/.exec(String(date));
    if (!m) return undefined;
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]); const dt = new Date(y, mo - 1, d); if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return undefined;
    return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
};

export default function PostMeta({ date, readingTime, className }: { date: string; readingTime?: string; className?: string }) {
    return (
        <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-subtle${className ? ` ${className}` : ""}`}>
            <div className="flex items-center gap-1.5">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="h-4 w-4" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
                </svg>
                <time dateTime={toIsoDate(date)}>{formatDate(date)}</time>
            </div>
            {readingTime && (
                <>
                    <span aria-hidden="true">|</span>
                    <div className="flex items-center gap-1.5">
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="h-4 w-4" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        <span>{readingTime}</span>
                    </div>
                </>
            )}
        </div>
    );
}
