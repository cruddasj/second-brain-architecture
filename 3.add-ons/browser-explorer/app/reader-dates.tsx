import type { ReactNode } from "react";

// Only standalone calendar dates, never timestamps, paths or identifiers.
const isoDate = /(?<![\w/\\-])(\d{4})-(\d{2})-(\d{2})(?![\w/\\-]|\.\w)/g;

export function readerDates(text: string): ReactNode {
  if (!text.includes("-")) return text;
  const parts: ReactNode[] = [];
  let start = 0;
  for (const match of text.matchAll(isoDate)) {
    const [iso, year, month, day] = match;
    // Round-trip in UTC to reject rolled-over dates without shifting the day.
    const date = new Date(iso);
    if (year === "0000" || !Number.isFinite(date.valueOf()) || !date.toISOString().startsWith(iso)) continue;
    parts.push(text.slice(start, match.index));
    parts.push(
      <time key={match.index} dateTime={iso} title={iso}>
        <i className="fa-regular fa-calendar-days" aria-hidden="true" />
        {`${day}/${month}/${year}`}
      </time>,
    );
    start = match.index + iso.length;
  }
  return start ? [...parts, text.slice(start)] : text;
}
