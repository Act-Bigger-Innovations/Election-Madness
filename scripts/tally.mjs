// Count Instagram comment votes for one group and one side.
//
//   node scripts/tally.mjs <group> <side> <comments file> [--write] [--date YYYY-MM-DD]
//
// <comments file> is either a CSV with a username column and a text column (any export tool's
// "username/user/author" and "text/comment/body" headers work), or plain text copied from
// Instagram: one "username: comment" per line, or username and comment on alternating lines.
//
// Rule (README, Results): one counted comment per account per group. An account's first comment
// that names exactly one candidate in this group and side is its vote. Comments that name nobody,
// or two or more candidates, are not counted and are reported so a person can look at them.
// --write appends the totals to data/results.csv; without it, nothing is changed.
import fs from 'fs';

const args = process.argv.slice(2);
const write = args.includes('--write');
const di = args.indexOf('--date');
const date = di >= 0 ? args[di + 1] : new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
const [group, side, file] = args.filter((a, i) => !a.startsWith('--') && !(di >= 0 && i === di + 1));
if (!group || !['blue', 'red'].includes(side) || !file) {
  console.error('Usage: node scripts/tally.mjs <group 1-12> <blue|red> <comments file> [--write] [--date YYYY-MM-DD]');
  process.exit(2);
}

function csvRows(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
const table = f => { const [h, ...r] = csvRows(fs.readFileSync(f, 'utf8')); return r.map(v => Object.fromEntries(h.map((k, i) => [k.trim(), (v[i] || '').trim()]))); };

const cands = table('data/candidates.csv');
const ids = table('data/groups.csv').filter(g => g.week === String(group) && g.side === side).map(g => g.candidate_id);
if (!ids.length) { console.error(`No ${side} candidates in group ${group} (data/groups.csv).`); process.exit(2); }
const people = ids.map(id => cands.find(c => c.id === id)).filter(Boolean);

const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[.'’]/g, '').replace(/[^a-z0-9@ ]+/g, ' ').replace(/\s+/g, ' ').trim();
// Names a voter might type: full name, last name and first name when no one else in the group shares them, initials.
const keys = new Map();
for (const p of people) {
  const parts = norm(p.name).split(' ');
  const opts = new Set([parts.join(' '), parts.at(-1), parts[0], parts.map(w => w[0]).join('')]);
  if (parts.length > 2) opts.add(parts[0] + ' ' + parts.at(-1));
  for (const o of opts) if (o.length >= 2) keys.set(o, keys.has(o) ? null : p.id);
}
const named = text => {
  const t = ' ' + norm(text) + ' ';
  const hit = new Set();
  for (const [k, id] of keys) if (id && t.includes(' ' + k + ' ')) hit.add(id);
  return [...hit];
};

// Read comments.
const raw = fs.readFileSync(file, 'utf8');
let comments = [];
const first = raw.split(/\r?\n/)[0].toLowerCase();
if (first.includes(',') && /(user|author)/.test(first) && /(text|comment|body)/.test(first)) {
  for (const r of table(file)) {
    const u = r.username || r.user || r.author || r.owner_username || r['user name'] || '';
    const t = r.text || r.comment || r.body || r.content || '';
    if (u && t) comments.push({ user: u.toLowerCase(), text: t });
  }
} else {
  const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean).filter(l => !/^(reply|like|\d+[smhdw]|see translation|\d+ likes?)$/i.test(l));
  if (lines.every(l => /^@?[\w.]{1,30}:\s+\S/.test(l))) comments = lines.map(l => { const i = l.indexOf(':'); return { user: l.slice(0, i).replace('@', '').toLowerCase(), text: l.slice(i + 1).trim() }; });
  else for (let i = 0; i + 1 < lines.length; i += 2) comments.push({ user: lines[i].replace('@', '').toLowerCase(), text: lines[i + 1] });
}
if (!comments.length) { console.error('No comments found in ' + file); process.exit(2); }

const votes = new Map(), none = [], many = [], repeat = [];
for (const c of comments) {
  if (votes.has(c.user)) { repeat.push(c); continue; }
  const hit = named(c.text);
  if (hit.length === 1) votes.set(c.user, hit[0]);
  else (hit.length ? many : none).push(c);
}
const totals = people.map(p => ({ id: p.id, name: p.name, n: [...votes.values()].filter(v => v === p.id).length })).sort((a, b) => b.n - a.n);
const sum = totals.reduce((a, t) => a + t.n, 0);

console.log(`Group ${group}, ${side}: ${comments.length} comments, ${votes.size} counted votes from ${votes.size} accounts`);
for (const t of totals) console.log(`  ${t.name.padEnd(26)} ${String(t.n).padStart(5)}  ${sum ? Math.round(t.n / sum * 100) : 0}%`);
console.log(`Not counted: ${none.length} named nobody, ${many.length} named two or more, ${repeat.length} repeat comments from an account that already voted.`);
if (many.length) console.log('Check by hand (named two or more):\n' + many.slice(0, 10).map(c => `  ${c.user}: ${c.text.slice(0, 80)}`).join('\n'));
if (totals.length > 1 && totals[0].n === totals[1].n && sum) console.log('TIE at the top: decide by the tiebreak rule before writing.');

if (write) {
  const path = 'data/results.csv';
  const cur = fs.readFileSync(path, 'utf8');
  if (cur.split(/\r?\n/).some(l => l.startsWith(`${group},${side},`))) { console.error(`results.csv already has group ${group} ${side}; remove those rows first.`); process.exit(1); }
  const add = totals.map(t => `${group},${side},${t.id},${t.n},${date}`).join('\n');
  fs.writeFileSync(path, cur.replace(/\s*$/, '\n') + add + '\n');
  console.log(`Wrote ${totals.length} rows to ${path}. Open a pull request with it.`);
}
