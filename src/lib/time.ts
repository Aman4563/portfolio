const TZ = "Asia/Kolkata";
/** Gurugram (IST, no DST) is UTC+5:30. */
export const GURUGRAM_OFFSET_MIN = 330;

const clockFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: TZ,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** Gurugram minus visitor, in minutes. */
export function formatGap(diffMinutes: number): string {
  if (diffMinutes === 0) return "same time as you";
  const a = Math.abs(diffMinutes);
  const h = Math.floor(a / 60);
  const m = a % 60;
  const span = m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}m`;
  return `${span} ${diffMinutes > 0 ? "ahead of" : "behind"} you`;
}

/** HH:mm, 24-hour, in Gurugram. */
export function gurugramTime(now: Date): string {
  const parts = clockFmt.formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  const h = get("hour") === "24" ? "00" : get("hour");
  return `${h}:${get("minute")}`;
}

/** Gap for the visitor's current offset; getTimezoneOffset is DST-aware for `now`. */
export function gapNow(now: Date): string {
  const visitorOffset = -now.getTimezoneOffset();
  return formatGap(GURUGRAM_OFFSET_MIN - visitorOffset);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "21 Dec 2026" (d MMM yyyy) in Asia/Kolkata, independent of ICU month spellings. */
export function formatDate(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    day: "numeric",
    month: "numeric",
    year: "numeric",
  }).formatToParts(new Date(iso));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return `${get("day")} ${MONTHS[get("month") - 1]} ${get("year")}`;
}
