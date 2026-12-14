import Link from "next/link";
import { tagToSlug } from "./PostsService";

const SIZE_CLASS = {
    sm: "px-3 py-1 text-xs font-medium",
    md: "px-4 py-1.5 text-sm font-medium",
} as const;

// Fragment, not ?tag=: crawlers ignore fragments, so tags do not become alternate URLs of /search.
// SearchView turns #tag=<slug> into its ?tag= state.
export default function TagChip({ tag, size = "sm" }: { tag: string; size?: "sm" | "md" }) {
    return (
        <Link href={`/search#tag=${tagToSlug(tag)}`} className={`chip capitalize ${SIZE_CLASS[size]}`}>
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="mr-1 h-3 w-3" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.568 3H5.25A2.25 2.25 0 003 5.25v4.318c0 .597.237 1.17.659 1.591l9.581 9.581c.699.699 1.78.872 2.607.33a18.095 18.095 0 005.223-5.223c.542-.827.369-1.908-.33-2.607L11.16 3.66A2.25 2.25 0 009.568 3z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 6h.008v.008H6V6z" />
            </svg>
            {tag}
        </Link>
    );
}
