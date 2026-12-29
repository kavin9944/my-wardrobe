import { assertSafeExternalUrl } from '../security.js';
import { getLocalDateStr, isCasualOutfitDay } from '../../../shared/styles.js';

// Maps event keywords locally to dress-code hints so raw event titles never leave the server.
const KEYWORD_RULES = [
  { label: 'Client meeting', words: ['client', 'board', 'boardroom', 'pitch', 'interview', 'presentation', 'exec', 'executive', 'investor', 'corporate', 'keynote'] },
  { label: 'Formal dinner', words: ['black tie', 'formal dinner', 'formal event', 'banquet', 'awards', 'gala'] },
  { label: 'Filming today', words: ['film', 'filming', 'shoot', 'recording', 'podcast', 'camera', 'video', 'youtube'] },
  { label: 'Evening dinner', words: ['dinner', 'date', 'bistro', 'restaurant', 'drinks', 'cocktails'] },
  { label: 'Festive event', words: ['wedding', 'sangeet', 'diwali', 'pongal', 'eid', 'party', 'ceremony', 'reception'] },
  { label: 'Workout', words: ['gym', 'run', 'yoga', 'pilates', 'tennis', 'football', 'workout', 'hike'] },
  { label: 'Travel day', words: ['flight', 'train', 'airport', 'commute', 'drive to'] },
];

export function unfoldIcs(text) {
  return String(text || '').replace(/\r?\n[ \t]/g, '');
}

function parseIcsDate(val) {
  const clean = String(val || '').replace(/[^0-9]/g, '');
  if (clean.length < 8) return null;
  return `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`;
}

export function extractTodayHints(icsText, todayStr = getLocalDateStr()) {
  const unfolded = unfoldIcs(icsText);
  const blocks = unfolded.split(/BEGIN:VEVENT/i).slice(1);
  const hints = new Set();
  if (isCasualOutfitDay(todayStr)) {
    hints.add('Casual day');
  }
  let todayEventsCount = 0;

  for (const block of blocks) {
    const endIdx = block.search(/END:VEVENT/i);
    const body = endIdx >= 0 ? block.slice(0, endIdx) : block;
    const dtMatch = body.match(/DTSTART(?:;[^:]*)?:([^\r\n]+)/i);
    if (!dtMatch) continue;
    const eventDate = parseIcsDate(dtMatch[1]);
    if (eventDate !== todayStr) continue;

    todayEventsCount += 1;
    const summaryMatch = body.match(/SUMMARY(?:;[^:]*)?:([^\r\n]+)/i);
    const summary = (summaryMatch?.[1] || '').toLowerCase();
    for (const rule of KEYWORD_RULES) {
      if (rule.words.some((w) => summary.includes(w))) {
        hints.add(rule.label);
      }
    }
  }

  return {
    todayEventsCount,
    hints: Array.from(hints),
  };
}

export async function syncCalendarUrl(rawUrl) {
  const parsed = await assertSafeExternalUrl(rawUrl);
  const res = await fetch(parsed.toString(), {
    headers: { Accept: 'text/calendar, text/plain' },
    redirect: 'manual',
    signal: AbortSignal.timeout(7000),
  });
  if (res.status >= 300 && res.status < 400) {
    throw new Error('Calendar link redirected. Please paste the direct .ics URL.');
  }
  if (!res.ok) {
    throw new Error(`Calendar feed returned HTTP ${res.status}.`);
  }
  const text = await res.text();
  if (text.length > 5 * 1024 * 1024) {
    throw new Error('Calendar feed is too large (max 5 MB).');
  }
  if (!text.includes('BEGIN:VCALENDAR')) {
    throw new Error('That link did not return a valid iCal (.ics) calendar.');
  }
  return extractTodayHints(text);
}
