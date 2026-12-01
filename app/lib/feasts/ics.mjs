import { FEASTS, feastOccurrences, startEvening } from "./calendar.mjs";

const DATE_FORMAT = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" });
const DAY_MS = 86400000;

const compact = (date) => date.toISOString().slice(0, 10).replace(/-/g, "");

const escapeText = (value) => String(value).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");

/** Folds a content line to at most 75 octets per physical line, never splitting a character. */
function fold(line) {
    const parts = [];
    let current = "";
    let size = 0;
    let limit = 75;
    for (const char of line) {
        const bytes = Buffer.byteLength(char);
        if (size + bytes > limit) {
            parts.push(current);
            current = "";
            size = 0;
            limit = 74;
        }
        current += char;
        size += bytes;
    }
    parts.push(current);
    return parts.join("\r\n ");
}

/**
 * An iCalendar (RFC 5545) document with one all-day VEVENT per feast occurrence for the Gregorian years fromYear..toYear.
 * @param {number} fromYear
 * @param {number} toYear
 * @returns {string}
 */
export function feastsIcs(fromYear, toYear) {
    const lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//moedim.dev//Feast Calendar//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "X-WR-CALNAME:Moedim Feast Calendar",
    ];
    if (Number.isInteger(fromYear) && Number.isInteger(toYear)) {
        for (let year = fromYear; year <= toYear; year++) {
            for (const item of feastOccurrences(year)) {
                const feast = FEASTS.find((f) => f.id === item.id);
                if (!feast) continue;
                const start = compact(item.start);
                const end = compact(new Date(item.end.getTime() + DAY_MS));
                const lead = feast.id === "passover" ? "Seder at sundown on" : "Begins at sundown on";
                const description = `${lead} ${DATE_FORMAT.format(startEvening(feast.id, item.start))}. ${feast.reference}. ${feast.summary}`;
                lines.push(
                    "BEGIN:VEVENT",
                    `UID:${item.id}-${start}@moedim.dev`,
                    `DTSTAMP:${start}T000000Z`,
                    `DTSTART;VALUE=DATE:${start}`,
                    `DTEND;VALUE=DATE:${end}`,
                    `SUMMARY:${escapeText(feast.name)}`,
                    `DESCRIPTION:${escapeText(description)}`,
                    "URL:https://moedim.dev/feasts",
                    "TRANSP:TRANSPARENT",
                    "END:VEVENT",
                );
            }
        }
    }
    lines.push("END:VCALENDAR");
    return lines.map(fold).join("\r\n") + "\r\n";
}
