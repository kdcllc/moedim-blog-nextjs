import Link from "next/link";

const linkClass =
    "text-accent underline underline-offset-2 hover:decoration-2 transition-colors rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export default function ContactPrompt() {
    return (
        <p className="mt-8 text-sm leading-relaxed text-ink-muted">
            Questions, prayer requests or invitations?{" "}
            <Link href="/contact" className={linkClass}>Contact us</Link>
            <span aria-hidden="true"> · </span>
            <Link href="/contact#subscribe" className={linkClass}>Get new articles by email</Link>
        </p>
    );
}
