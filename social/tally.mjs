// Counts the Draft (round one) comments: "comment the three Democrats you want to see run".
//
//   node social/tally.mjs <comments.csv> --day 2026-12-15 [--write]
//
// comments.csv has a header row with at least `username` and `comment` (any export tool, or pasted by hand).
// Rules, same as the site's rules page:
//   - one account counts once per name, and at most 3 names per account (the first 3 it names, in order,
//     across all of its comments on the Election Madness post);
//   - names match the 100 in data/candidates.csv by full name, or by an alias in data/aliases.csv;
//   - anything that matches no one is listed for review. Add an alias and run again; never guess.
// The tally is cumulative: run it on every comment so far, once a day. With --write it replaces that day's rows in
// data/draft.csv, which the Draft board graphics read.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--'));
const day = (args[args.indexOf('--day') + 1] || '').match(/^\d{4}-\d{2}-\d{2}$/)?.[0];
if (!file || !day) { console.error('usage: node social/tally.mjs <comments.csv> --day YYYY-MM-DD [--write]'); process.exit(2); }

// Small CSV reader that handles quoted fields with commas and newlines.
function parseCsv(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  const [h, ...r] = rows.filter(x => x.some(v => v.trim() !== ''));
  const cols = h.map(x => x.trim().toLowerCase());
  return r.map(x => Object.fromEntries(cols.map((k, i) => [k, (x[i] || '').trim()])));
}
const norm = s => ' ' + s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, "'").replace(/[^a-z0-9' -]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';

const cands = parseCsv(fs.readFileSync(path.join(root, 'data/candidates.csv'), 'utf8')).filter(c => c.party === 'blue' && !c.id.startsWith('writein'));
const byId = Object.fromEntries(cands.map(c => [c.id, c]));
const aliases = [];
for (const c of cands) aliases.push([norm(c.name).trim(), c.id], [norm(c.name.replace(/\./g, '')).trim(), c.id]);
for (const a of parseCsv(fs.readFileSync(path.join(root, 'data/aliases.csv'), 'utf8'))) {
  if (!byId[a.candidate_id]) { console.error('aliases.csv: unknown candidate ' + a.candidate_id); process.exit(1); }
  aliases.push([norm(a.alias).trim(), a.candidate_id]);
}
aliases.sort((a, b) => b[0].length - a[0].length); // longest first, so "chris murphy" wins over "murphy"

function namesIn(text) {
  let t = norm(text); const found = [];
  for (const [al, id] of aliases) {
    let i = t.indexOf(' ' + al + ' ');
    while (i !== -1) { found.push([i, id]); t = t.slice(0, i + 1) + ' '.repeat(al.length) + t.slice(i + 1 + al.length); i = t.indexOf(' ' + al + ' '); }
  }
  return found.sort((a, b) => a[0] - b[0]).map(x => x[1]);
}

const comments = parseCsv(fs.readFileSync(file, 'utf8'));
if (!comments.length || !('username' in comments[0]) || !('comment' in comments[0])) { console.error('the file needs username and comment columns'); process.exit(2); }
const picks = new Map(); const review = [];
for (const { username, comment } of comments) {
  const u = username.toLowerCase().replace(/^@/, ''); if (!u) continue;
  const ids = namesIn(comment);
  if (!ids.length) { review.push(`@${u}: ${comment.slice(0, 90)}`); continue; }
  const mine = picks.get(u) || [];
  for (const id of ids) if (mine.length < 3 && !mine.includes(id)) mine.push(id);
  picks.set(u, mine);
}
const counts = {};
for (const ids of picks.values()) for (const id of ids) counts[id] = (counts[id] || 0) + 1;
const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1] || byId[a[0]].name.localeCompare(byId[b[0]].name));

console.log(`Draft tally for ${day}: ${comments.length} comments, ${picks.size} accounts counted, ${ranked.reduce((s, x) => s + x[1], 0)} nominations`);
ranked.slice(0, 20).forEach(([id, n], i) => console.log(String(i + 1).padStart(2) + '. ' + byId[id].name.padEnd(26) + n));
if (review.length) { console.log(`\n${review.length} comments named no one on the list (add an alias if a name was missed):`); review.slice(0, 40).forEach(r => console.log('  ' + r)); }

if (args.includes('--write')) {
  const out = path.join(root, 'data/draft.csv');
  const keep = fs.readFileSync(out, 'utf8').trim().split('\n').filter((l, i) => i === 0 || !l.startsWith(day + ','));
  const add = [`${day},_accounts,Accounts counted,${picks.size}`, ...ranked.map(([id, n]) => `${day},${id},${byId[id].name},${n}`)];
  fs.writeFileSync(out, [...keep, ...add].join('\n') + '\n');
  console.log(`\nwrote ${add.length - 1} names for ${day} to data/draft.csv`);
}
