import { rrulestr } from 'rrule';
import type { IsoDate } from './drift';

// Returns the first RRULE occurrence strictly after `after`.
// rrule.js works in milliseconds-since-epoch via JS Date; we adapt to/from
// our calendar-date strings using UTC midnight to dodge DST.
export function nextOccurrenceAfter(
  rrule: string,
  dtstart: IsoDate,
  after: IsoDate,
): IsoDate {
  const rule = rrulestr(`DTSTART:${toRRuleDate(dtstart)}\nRRULE:${rrule}`);
  const next = rule.after(toUtcDate(after), false); // false = strictly after
  if (!next) {
    throw new Error(
      `RRULE "${rrule}" (dtstart ${dtstart}) has no occurrence after ${after}`,
    );
  }
  return fromUtcDate(next);
}

function toUtcDate(iso: IsoDate): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUtcDate(d: Date): IsoDate {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// rrule.js expects DTSTART as YYYYMMDDTHHMMSSZ.
function toRRuleDate(iso: IsoDate): string {
  return iso.replaceAll('-', '') + 'T000000Z';
}
