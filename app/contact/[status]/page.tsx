import Link from "next/link";
import type { Metadata } from "next";
import PageHero from "../../components/PageHero";
import { STATUS } from "../../../api/src/shared/contract.mjs";

export const dynamicParams = false;

const segment = (path: string) => path.replace(/^\/contact\//, "");
const entries = Object.values(STATUS);

export function generateStaticParams() {
    return entries.map((entry) => ({ status: segment(entry.path) }));
}

const find = (status: string) => entries.find((entry) => segment(entry.path) === status);

export async function generateMetadata({ params }: { params: Promise<{ status: string }> }): Promise<Metadata> {
    const { status } = await params;
    const entry = find(status);
    return { title: entry?.title ?? "Contact", robots: { index: false } };
}

const linkClass =
    "rounded-md text-accent underline underline-offset-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas";

export default async function ContactStatusPage({ params }: { params: Promise<{ status: string }> }) {
    const { status } = await params;
    const entry = find(status);
    if (!entry) return null;
    return (
        <>
            <PageHero title={entry.title} description={entry.body} />
            <p className="text-base text-ink-muted">
                <Link href="/contact" className={linkClass}>Back to Contact</Link>
                {" · "}
                <Link href="/" className={linkClass}>Home</Link>
            </p>
        </>
    );
}
