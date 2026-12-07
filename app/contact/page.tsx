import type { Metadata } from "next";
import { absoluteUrl, pageMetadata } from "../lib/seo/seo.mjs";
import JsonLd from "../components/JsonLd";
import PageHero from "../components/PageHero";
import ContactForm from "../components/contact/ContactForm";
import SubscribeForm from "../components/contact/SubscribeForm";
import { TOPICS } from "../../api/src/shared/contract.mjs";

const DESCRIPTION = "Write to Moedim.dev with a question, a prayer request or a speaking invitation, or subscribe to get new articles by email.";

export const metadata: Metadata = {
    ...pageMetadata({ path: "/contact" }),
    title: "Contact",
    description: DESCRIPTION,
};

export default function ContactPage() {
    return (
        <>
            <JsonLd data={{ "@context": "https://schema.org", "@type": "ContactPage", name: "Contact", url: absoluteUrl("/contact"), description: DESCRIPTION }} />
            <PageHero
                title="Contact"
                description="Questions and feedback are welcome, as are prayer requests and invitations to speak or teach."
            />
            <section aria-labelledby="contact-intro" className="mb-10">
                <h2 id="contact-intro" className="font-serif text-2xl font-bold text-ink">Write to us</h2>
                <p className="mt-3 text-base leading-relaxed text-ink-muted">You can write about:</p>
                <ul className="mt-2 list-disc space-y-1 pl-6 text-base text-ink-muted">
                    {TOPICS.map((topic) => (
                        <li key={topic.id}>{topic.label}</li>
                    ))}
                </ul>
            </section>
            <section aria-labelledby="contact-form-heading" className="mb-12">
                <h2 id="contact-form-heading" className="mb-4 font-serif text-2xl font-bold text-ink">Send a message</h2>
                <ContactForm />
            </section>
            <section id="subscribe" aria-labelledby="subscribe-heading" className="mb-12 scroll-mt-24">
                <h2 id="subscribe-heading" className="mb-4 font-serif text-2xl font-bold text-ink">Get new articles by email</h2>
                <SubscribeForm />
            </section>
            <section aria-labelledby="privacy-heading" className="mb-12">
                <h2 id="privacy-heading" className="font-serif text-2xl font-bold text-ink">Privacy</h2>
                <p className="mt-3 text-base leading-relaxed text-ink-muted">
                    Messages are sent to the author by email and are not stored on the site. A subscription keeps your email address and
                    the dates you subscribed and confirmed until you unsubscribe; every newsletter email has an unsubscribe link. Unconfirmed
                    sign-ups are deleted after about 7 days. The subscription also keeps a one-way code from your confirmation link and its expiry date. To limit abuse, a one-way salted hash of your IP address is deleted within
                    about three hours. After you unsubscribe, a record of which articles were emailed to a one-way code derived from
                    your address is kept, so re-subscribing never repeats an article.
                </p>
            </section>
        </>
    );
}
