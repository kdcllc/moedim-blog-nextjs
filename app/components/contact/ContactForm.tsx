"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ENDPOINTS, HONEYPOT_FIELD, LIMITS, TOPICS, validateContact } from "../../../api/src/shared/contract.mjs";

const fieldClass =
    "block min-h-11 w-full rounded-md border border-line bg-canvas px-3 py-2 text-base text-ink placeholder:text-ink-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas aria-[invalid=true]:border-red-600";
const labelClass = "mb-1 block text-sm font-medium text-ink";
const errorClass = "mt-1 text-sm text-red-700 dark:text-red-400";
const buttonClass =
    "btn disabled:cursor-not-allowed disabled:opacity-60";

const MESSAGES: Record<string, string> = {
    required: "This field is required.",
    too_long: "This is too long.",
    too_short: "This is too short.",
    invalid: "This is not valid.",
};
const describe = (code: string | undefined) => (code ? (MESSAGES[code] ?? MESSAGES.invalid) : undefined);

type Status = { kind: "idle" } | { kind: "sending" } | { kind: "ok" } | { kind: "fail"; text: string };

export default function ContactForm() {
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [status, setStatus] = useState<Status>({ kind: "idle" });
    const [enhanced, setEnhanced] = useState(false);
    const formRef = useRef<HTMLFormElement>(null);

    // Native validation stays on until hydration, so no-JS readers get the browser's own messages.
    useEffect(() => setEnhanced(true), []);

    // Move focus to the first invalid control once the errors are rendered.
    useEffect(() => {
        if (Object.keys(errors).length > 0) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }, [errors]);

    async function onSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = event.currentTarget;
        const data = Object.fromEntries(new FormData(form).entries());
        const checked = validateContact(data);
        if (!checked.ok) {
            setErrors(checked.errors);
            // Clear first, then set on the next frame, so the identical text is announced again on every failed submit.
            setStatus({ kind: "idle" });
            requestAnimationFrame(() => setStatus({ kind: "fail", text: "Please check the highlighted fields." }));
            return;
        }
        setErrors({});
        setStatus({ kind: "sending" });
        try {
            const res = await fetch(ENDPOINTS.contact, {
                method: "POST",
                headers: { "Content-Type": "application/json", Accept: "application/json" },
                body: JSON.stringify(data),
            });
            const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; fields?: Record<string, string> } | null;
            if (body?.ok) {
                form.reset();
                setStatus({ kind: "ok" });
            } else if (body?.error === "rate_limited") {
                setStatus({ kind: "fail", text: "Too many messages; try again later" });
            } else if (body?.error === "invalid") {
                setErrors(body.fields ?? {});
                setStatus({ kind: "fail", text: "Please check the highlighted fields." });
            } else {
                setStatus({ kind: "fail", text: "Could not send — check your connection or try again later" });
            }
        } catch {
            const offline = typeof navigator !== "undefined" && navigator.onLine === false;
            setStatus({
                kind: "fail",
                text: offline ? "You are offline — connect to the internet and try again." : "Could not send — check your connection or try again later",
            });
        }
    }

    const a11y = (name: string) => ({
        "aria-invalid": errors[name] ? true : undefined,
        "aria-describedby": errors[name] ? `contact-${name}-error` : undefined,
    });
    const err = (name: string) =>
        errors[name] ? (
            <p id={`contact-${name}-error`} className={errorClass}>
                {describe(errors[name])}
            </p>
        ) : null;

    return (
        <form method="post" action={ENDPOINTS.contact} ref={formRef} onSubmit={onSubmit} noValidate={enhanced} className="space-y-5 rounded-xl border border-line bg-surface p-6">
            <div>
                <label htmlFor="contact-name" className={labelClass}>Name</label>
                <input id="contact-name" name="name" type="text" autoComplete="name" required maxLength={LIMITS.nameMax} className={fieldClass} {...a11y("name")} />
                {err("name")}
            </div>
            <div>
                <label htmlFor="contact-email" className={labelClass}>Email</label>
                <input id="contact-email" name="email" type="email" autoComplete="email" required maxLength={LIMITS.emailMax} className={fieldClass} {...a11y("email")} />
                {err("email")}
            </div>
            <div>
                <label htmlFor="contact-topic" className={labelClass}>Topic</label>
                <select id="contact-topic" name="topic" defaultValue="question" className={fieldClass} {...a11y("topic")}>
                    {TOPICS.map((t) => (
                        <option key={t.id} value={t.id}>{t.label}</option>
                    ))}
                </select>
                {err("topic")}
            </div>
            <div>
                <label htmlFor="contact-message" className={labelClass}>Message</label>
                <textarea id="contact-message" name="message" rows={7} required minLength={LIMITS.messageMin} maxLength={LIMITS.messageMax} className={fieldClass} {...a11y("message")} />
                {err("message")}
            </div>
            <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
                <label htmlFor="contact-website">Leave this field empty</label>
                <input id="contact-website" name={HONEYPOT_FIELD} type="text" tabIndex={-1} autoComplete="off" />
            </div>
            <div className="flex flex-wrap items-center gap-4">
                <button type="submit" disabled={status.kind === "sending"} className={buttonClass}>
                    {status.kind === "sending" ? "Sending…" : "Send message"}
                </button>
                <p role="status" aria-live="polite" className={status.kind === "ok" ? "text-sm text-ink" : "text-sm text-red-700 dark:text-red-400"}>
                    {status.kind === "ok" && "Thank you. Your message has been sent."}
                    {status.kind === "fail" && status.text}
                </p>
            </div>
        </form>
    );
}
