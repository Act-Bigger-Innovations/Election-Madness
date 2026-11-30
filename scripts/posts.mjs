// Generate the social posting plan from data/rounds.csv: one month of groups at a time, Dec 8 to Mar 31.
// Run: node scripts/posts.mjs > data/posts.csv
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const [head, ...rows] = fs.readFileSync(path.join(root, 'data/rounds.csv'), 'utf8').trim().split('\n');
const cols = head.split(',');
const rounds = rows.map(r => Object.fromEntries(r.split(',').map((v, i) => [cols[i], v])));

// Parse date from ISO format string (YYYY-MM-DD part)
const day = (iso) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

// Add days to a date
const plus = (d, n) => new Date(d.getTime() + n * 864e5);

// Format date as YYYY-MM-DD
const formatDate = (d) => d.toISOString().slice(0, 10);

// Group rounds open a month at a time (groups sharing an opening date are one month).
const groups = rounds.filter(r => /^g\d+$/.test(r.id)).sort((a, b) => +a.sort - +b.sort);
const months = [...new Set(groups.map(g => g.opens_at))].map(o => groups.filter(g => g.opens_at === o));
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const posts = [];
const addPost = (date, time, platform, format, groupOrWeek, title, caption) => {
  posts.push({ date: formatDate(date), time, platform, format, group_or_week: groupOrWeek, title, caption, status: 'planned' });
};

months.forEach((m, mi) => {
  const opens = day(m[0].opens_at), closes = day(m[0].closes_at);
  const name = MONTH[opens.getUTCMonth()];
  const label = name + ' groups ' + m[0].sort + '-' + m[m.length - 1].sort;
  // Opening day: one carousel per group (the comment section is the ballot), plus a hook reel.
  m.forEach(g => addPost(opens, '10:00 AM', 'Instagram', 'carousel', g.name, g.name + ': Blue and Red', 'Comment one name and why. Counts until ' + formatDate(closes) + ' 9 PM CT'));
  addPost(opens, '5:00 PM', 'Instagram', 'reel', label, name + ' is open', 'Six groups, one survivor each. Pick yours');
  if (mi === 0) addPost(opens, '7:00 PM', 'Instagram', 'story', 'write-ins', 'Write-ins open', 'Comment a name not in the 100. Top two per side join in April');
  // Each week after the open: a spotlight on one group in turn, then a standings tease three days later.
  let k = 0;
  for (let d = plus(opens, 7); d < plus(closes, -2); d = plus(d, 7)) {
    const g = m[k % m.length]; k++;
    addPost(d, '12:00 PM', 'Instagram', 'story', g.name, 'Spotlight: ' + g.name, 'Best argument so far. Comments still count');
    addPost(plus(d, 3), '12:00 PM', 'Instagram', 'story', label, 'Too close to call', 'Where the six groups stand');
  }
  addPost(plus(closes, -2), '10:00 AM', 'Instagram', 'story', label, 'Last call', 'Comments count until ' + formatDate(closes) + ' 9 PM CT');
  addPost(closes, '9:00 PM', 'Instagram', 'story', label, 'Closed', 'Counting now. Results this week');
});

// Generate CSV output
const header = 'date,time,platform,format,group_or_week,title,caption,status';
const rows_csv = posts.map(p =>
  [p.date, p.time, p.platform, p.format, p.group_or_week, p.title, p.caption, p.status]
    .map(v => `"${v}"`)
    .join(',')
);

console.log([header, ...rows_csv].join('\n'));
