// Builds site/draft.json from data/draft.csv: the latest Draft board (round one), with yesterday's counts for the deltas.
import fs from 'node:fs';
const csv = f => { const [h, ...r] = fs.readFileSync('data/' + f, 'utf8').trim().split('\n'); const c = h.split(','); return r.map(x => Object.fromEntries(x.split(',').map((v, i) => [c[i], v]))); };
const cands = Object.fromEntries(csv('candidates.csv').map(c => [c.id, c]));
const all = csv('draft.csv');
const days = [...new Set(all.map(r => r.day))].sort();
const day = days[days.length - 1], prevDay = days[days.length - 2];
if (!day) { console.log(JSON.stringify({ day: null, accounts: 0, rows: [] })); process.exit(0); }
const pick = d => all.filter(r => r.day === d && r.candidate_id !== '_accounts');
const prev = Object.fromEntries(pick(prevDay).map(r => [r.candidate_id, +r.count]));
for (const r of pick(day)) if (!cands[r.candidate_id]) { console.error('draft.csv: unknown candidate ' + r.candidate_id); process.exit(1); }
const rows = pick(day).map(r => ({ id: r.candidate_id, name: cands[r.candidate_id].name, title: cands[r.candidate_id].title.replace(/ · /g, ', '), count: +r.count, prev: prev[r.candidate_id] || 0 }))
  .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 16);
const accounts = +(all.find(r => r.day === day && r.candidate_id === '_accounts')?.count || 0);
console.log(JSON.stringify({ day, accounts, rows }));
