// Renders Election Madness posts from social/kit.html. Output goes to social/out/ (not committed).
//
//   node social/render.mjs board --day 2026-12-15        Draft board: feed PNG, story PNG, 15s reel with sound
//   node social/render.mjs board --day 2026-12-15 --sample   same, with made-up numbers stamped SAMPLE (design checks only)
//   node social/render.mjs board --day 2026-12-19 --final --cut 16   the closing board after comments close
//   node social/render.mjs launch                        launch cover (story + feed), intro and outro bumpers for the video
//   node social/render.mjs howto                         the 5-slide How it works carousel
//   node social/render.mjs group --label "Blue · Group 1" --ids gavinnewsom,joshshapiro,wesmoore,rokhanna
//
// Every video gets a sound check: ffmpeg volumedetect must report a mean volume, or the render fails.
import { chromium } from 'playwright';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const outDir = path.join(root, 'social/out'); fs.mkdirSync(outDir, { recursive: true });
const args = process.argv.slice(2);
const what = args[0];
const opt = k => { const i = args.indexOf('--' + k); return i > -1 ? args[i + 1] : undefined; };

// Round one ("the Draft") runs Mon Dec 14 to Fri Dec 18, 2026; comments close Friday 9 PM Central.
const DRAFT = { start: '2026-12-14', days: 5, closes: 'Fri Dec 18 · 9 PM CT' };
const FPS = 30;

const csv = f => { const [h, ...r] = fs.readFileSync(path.join(root, 'data', f), 'utf8').trim().split('\n'); const c = h.split(','); return r.map(x => Object.fromEntries(x.split(',').map((v, i) => [c[i], v]))); };
const cands = Object.fromEntries(csv('candidates.csv').map(c => [c.id, c]));
const title = id => (cands[id]?.title || '').replace(/ · /g, ', ');

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
await page.goto('file://' + path.join(root, 'social/kit.html'));
await page.evaluate(() => document.fonts.ready);

async function still(spec, file) {
  const h = spec.format === 'feed' ? 1350 : 1920;
  await page.setViewportSize({ width: 1080, height: h });
  await page.evaluate(s => window.render(s, null), spec);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(outDir, file), clip: { x: 0, y: 0, width: 1080, height: h } });
  console.log('wrote social/out/' + file);
}

async function video(spec, seconds, file, buzz = []) {
  await page.setViewportSize({ width: 1080, height: 1920 });
  const wav = path.join(outDir, file.replace(/\.mp4$/, '.wav'));
  execFileSync('python3', [path.join(root, 'social/sound.py'), wav, String(seconds), ...buzz.map(String)]);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-i', wav,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-af', 'loudnorm=I=-16:TP=-1.5', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', path.join(outDir, file)]);
  const done = new Promise((ok, no) => ff.on('close', c => c === 0 ? ok() : no(new Error('ffmpeg ' + c))));
  const frames = Math.round(seconds * FPS);
  for (let f = 0; f < frames; f++) {
    await page.evaluate(([s, t]) => window.render(s, t), [spec, f / FPS]);
    ff.stdin.write(await page.screenshot({ type: 'jpeg', quality: 92 }));
  }
  ff.stdin.end(); await done; fs.unlinkSync(wav);
  const probe = spawnSyncText(['-i', path.join(outDir, file), '-af', 'volumedetect', '-f', 'null', '-']);
  const mv = probe.match(/mean_volume: (-?[\d.]+) dB/);
  if (!mv || +mv[1] < -45) throw new Error(file + ' has no sound');
  console.log(`wrote social/out/${file} (${seconds}s, mean volume ${mv[1]} dB)`);
}
function spawnSyncText(a) { const r = spawnSync('ffmpeg', a, { encoding: 'utf8' }); return (r.stdout || '') + (r.stderr || ''); }

if (what === 'board') {
  const day = opt('day'); if (!day) throw new Error('--day YYYY-MM-DD');
  const dayNo = Math.round((Date.parse(day) - Date.parse(DRAFT.start)) / 864e5) + 1;
  let rows, accounts, sample = args.includes('--sample');
  if (sample) {
    const ids = ['gavinnewsom', 'alexandriaocasiocortez', 'petebuttigieg', 'joshshapiro', 'andybeshear', 'jasminecrockett', 'wesmoore', 'gretchenwhitmer', 'jbpritzker', 'jonossoff'];
    rows = ids.map((id, i) => ({ id, count: 412 - i * 37 - (i % 3) * 9, prev: 300 - i * 30 })); accounts = 1873;
  } else {
    const all = csv('draft.csv');
    const today = all.filter(r => r.day === day && r.candidate_id !== '_accounts');
    if (!today.length) throw new Error('no rows for ' + day + ' in data/draft.csv: run social/tally.mjs --write first');
    const days = [...new Set(all.map(r => r.day))].sort(); const prevDay = days[days.indexOf(day) - 1];
    const prev = Object.fromEntries(all.filter(r => r.day === prevDay && r.candidate_id !== '_accounts').map(r => [r.candidate_id, +r.count]));
    rows = today.map(r => ({ id: r.candidate_id, count: +r.count, prev: prev[r.candidate_id] || 0 })).sort((a, b) => b.count - a.count).slice(0, 10);
    accounts = +(all.find(r => r.day === day && r.candidate_id === '_accounts')?.count || 0);
  }
  rows = rows.map(r => ({ ...r, name: cands[r.id].name, title: title(r.id) }));
  const final = args.includes('--final'), cut = +(opt('cut') || 16);
  const data = { day, dayNo, days: DRAFT.days, closes: DRAFT.closes, rows, accounts, sample, final, cut };
  const tag = `draft-${day}${final ? '-final' : ''}${sample ? '-sample' : ''}`;
  await still({ type: 'board', format: 'feed', data }, `${tag}-feed.png`);
  await still({ type: 'board', format: 'story', data }, `${tag}-story.png`);
  await video({ type: 'board', format: 'story', data: { ...data, spot: 8.4 } }, final ? 12 : 15, `${tag}-reel.mp4`, [8.4]);
  const r = rows, gap = r[1] ? r[0].count - r[1].count : 0;
  const cap = final
    ? `The Draft is final. ${accounts.toLocaleString()} of you named your three, and ${r[0].name} finished first with ${r[0].count} picks. The top ${cut} make round one. Groups of four drop Monday at 10 AM Central, one survivor each.\n\nRegistered to vote? Check in two minutes at vote.gov (link in bio).\n\n#ElectionMadness #2028Election #Democrats`
    : `Day ${dayNo} of the Draft. ${gap === 0 && r[1] ? `${r[0].name} and ${r[1].name} are tied at ${r[0].count} picks.` : `${r[0].name} leads with ${r[0].count} picks, ${gap} ahead of ${r[1]?.name || 'the field'}.`} ${accounts.toLocaleString()} voters counted so far.\n\nNot on the board yet? Comment your three Democrats on our pinned post. ${dayNo >= DRAFT.days ? 'Comments close tonight at 9 PM Central.' : 'Comments close Friday at 9 PM Central.'}\n\n#ElectionMadness #2028Election #Democrats`;
  fs.writeFileSync(path.join(outDir, `${tag}-caption.txt`), cap + '\n'); console.log('wrote social/out/' + tag + '-caption.txt');
} else if (what === 'launch') {
  const data = { closes: DRAFT.closes };
  await still({ type: 'cover', format: 'story', data }, 'launch-cover-story.png');
  await still({ type: 'cover', format: 'feed', data }, 'launch-cover-feed.png');
  await video({ type: 'cover', format: 'story', data }, 3, 'launch-cover-anim.mp4');
  await video({ type: 'bumperIn', format: 'story', data: { round: 'Round one · The Draft' } }, 2.5, 'bumper-intro.mp4');
  await video({ type: 'bumperOut', format: 'story', data }, 4.5, 'bumper-outro.mp4', [3.6]);
} else if (what === 'howto') {
  for (let s = 1; s <= 5; s++) await still({ type: 'howto', format: 'feed', data: { slide: s } }, `howto-${s}.png`);
} else if (what === 'group') {
  const ids = (opt('ids') || '').split(',').filter(Boolean);
  const data = { label: opt('label') || 'Group', closes: opt('closes'), names: ids.map(id => ({ name: cands[id].name, title: title(id) })) };
  const tag = 'group-' + (opt('label') || 'x').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  await still({ type: 'group', format: 'feed', data }, tag + '-feed.png');
  await still({ type: 'group', format: 'story', data }, tag + '-story.png');
} else {
  console.error('usage: node social/render.mjs board|launch|howto|group ...'); process.exitCode = 2;
}
await browser.close();
