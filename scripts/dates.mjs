// Prints the season schedule from data/rounds.csv. Group months come straight from the g* rows (groups that
// share an opening date are one month); the wildcard, bracket and title months follow the last group month.
// The dates in site/index.html are copied from this output, so change rounds.csv, rerun, then fix the html.
// Run: node scripts/dates.mjs
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const [head, ...rows] = fs.readFileSync(path.join(root, 'data/rounds.csv'), 'utf8').trim().split('\n');
const cols = head.split(',');
const rounds = rows.map(r => Object.fromEntries(r.split(',').map((v, i) => [cols[i], v])));
const groups = rounds.filter(r => /^g\d+$/.test(r.id)).sort((a, b) => +a.sort - +b.sort);
if (!groups.length) { console.error('no g* rows in data/rounds.csv'); process.exit(1); }

// Calendar days only. The time of day is fixed by the rules (Mon 10 AM CT to Sun 9 PM CT).
const day = (iso) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)));
const plus = (d, n) => new Date(d.getTime() + n * 864e5);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const md = (d) => MON[d.getUTCMonth()] + ' ' + d.getUTCDate();
const mdy = (d) => md(d) + ', ' + d.getUTCFullYear();
const dmdy = (d) => DOW[d.getUTCDay()] + ' ' + mdy(d);
// "Nov 9 – 15", "Nov 30 – Dec 6", "Nov 9, 2026 – Jan 31, 2027"; with year: "Nov 5 – 8, 2026".
const span = (a, b, year) => {
  if (year && a.getUTCFullYear() !== b.getUTCFullYear()) return mdy(a) + ' – ' + mdy(b);
  const end = a.getUTCMonth() === b.getUTCMonth() ? String(b.getUTCDate()) : md(b);
  return md(a) + ' – ' + end + (year ? ', ' + b.getUTCFullYear() : '');
};
// ISO timestamp for 7 PM Central on a calendar day, with the right DST offset.
const ct7pm = (d) => {
  const ymd = d.toISOString().slice(0, 10);
  for (const off of ['-05:00', '-06:00']) {
    const h = new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: 'America/Chicago' }).format(new Date(ymd + 'T19:00:00' + off));
    if (+h === 19) return ymd + 'T19:00:00' + off;
  }
  throw new Error('no CT offset for ' + ymd);
};

// Groups open a month at a time; every group sharing an opening date is one month.
const months = [...new Set(groups.map(g => g.opens_at))].map(o => groups.filter(g => g.opens_at === o));
const first = day(months[0][0].opens_at), last = day(months[months.length - 1][0].closes_at);
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const out = [];
const line = (k, v) => out.push(k.padEnd(26) + v);
line('Launch', dmdy(first));
line('Group stage', span(first, last, true));
months.forEach((m, i) => line('  ' + MONTH[day(m[0].opens_at).getUTCMonth()] + ' (groups ' + m[0].sort + '-' + m[m.length - 1].sort + ')', span(day(m[0].opens_at), day(m[0].closes_at))));
line('First results', 'after ' + dmdy(day(months[0][0].closes_at)));
// Later phases run by calendar month and get exact dates when each month opens.
const next = (n) => { const d = new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth() + n, 1)); return MONTH[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); };
line('Wildcard month', next(1));
line('Bracket (R16, QF)', next(2));
line('Final Four and title', next(3) + ', Blue title the week of the first DNC debate (date set by the DNC in Jan 2027)');
console.log(out.join('\n'));
