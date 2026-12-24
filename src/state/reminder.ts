import { appURL, download } from './transfer';

const two = (n: number) => String(n).padStart(2, '0');

/** A calendar file with a check-in every six months. It holds nothing about the plan. */
export function reminderFile(today: Date, url: string): string {
  // The first of the month exists in every month, unlike the 31st.
  const at = new Date(Date.UTC(today.getFullYear(), today.getMonth() + 6, 1));
  const day = `${at.getUTCFullYear()}${two(at.getUTCMonth() + 1)}${two(at.getUTCDate())}`;
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Financial Life Tracker//EN',
    'BEGIN:VEVENT',
    `UID:check-in-${day}@financial-life-tracker`,
    `DTSTAMP:${day}T000000Z`,
    `DTSTART;VALUE=DATE:${day}`,
    'RRULE:FREQ=MONTHLY;INTERVAL=6',
    'SUMMARY:Money check-in',
    `URL:${url}`,
    `DESCRIPTION:Update your numbers and see how far you have come: ${url}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

export const saveReminder = () =>
  download('money-check-in.ics', reminderFile(new Date(), appURL()), 'text/calendar');
