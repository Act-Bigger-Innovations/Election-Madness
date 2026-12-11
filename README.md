# Election Madness 2028

A public, March Madness-style bracket of likely 2028 presidential contenders, run on Instagram comments from Dec 8, 2026 to the first DNC primary debate (expected June 2027; the DNC sets the date in January 2027). Three new groups of four per side each month, one survivor per group. Hypothetical until candidates declare.

- Live site: https://electionmadness.mrearthrebirth.com (Cloudflare Worker `electionmadness2028` serving `site/` as static files; merging to `main` deploys it). On-site voting was retired Nov 29, 2026: votes are Instagram comments only.
- Database: Foundry Supabase project `hbpurggayqtjshwlwmet`, tables `em_candidates`, `em_rounds`, `em_matchups`, `em_votes`, view `em_tallies`
- Social: @ElectionMadness28

## How work happens here

1. Work arrives as a GitHub issue (or a one-line ask in chat).
2. A branch and a pull request carry the change. `scripts/check.sh` runs on every PR; green means mergeable.
3. Andrew merges from the GitHub app on his phone. Nothing else needs approval.
4. `main` deploys to the live site.

No task files, no Drive documents for code. The repo is the record.

## Layout

- `site/index.html`, `style.css`, `join.html`: the live site (the 100, this month's groups, schedule, rules, standings; voting runs on Instagram comments).
- `site/register/index.html`: voter registration info and tracking, one file, no build step. Reads public registration count; anon insert only for registrations.
- `data/*.csv`: candidates, rounds, matchups, posts. Edit these to change the field. `npm run seed` prints idempotent SQL; the owner runs it against the database (never the site).
- `data/groups.csv`: who is in each of the 12 Blue and Red groups (the `week` column is the group number, 1 to 12; side, candidate_id, sort). `data/rounds.csv` gives each group its window: groups that share an opening date form one month (Dec 8 – Jan 3, then January, February, March). `scripts/check.sh` turns both into `site/groups.json`, and the home page shows the month that is open now with its countdown. Every group lists four names per side: the headliner, one Contender and two Long shots. Groups 2 to 12 were drawn at random from the 100 (seeded shuffle, seed 20261124). The check fails if a group is short, a name repeats, a name sits on the wrong side, or a month's groups do not share one window.
- `data/posts.csv`: social posting plan (date, time in CT, platform, format, group, title, caption, status), one month of groups at a time. Run `node scripts/posts.mjs > data/posts.csv` to regenerate from `data/rounds.csv`. `node scripts/dates.mjs` prints the season.
- `db/0002_registrations.sql`: voter registration schema. Apply once per Supabase project.
- `scripts/check.sh`: the one check (secrets, emojis, data integrity, html balance, no links to the retired /vote/, Playwright smoke at phone width).
- `test/smoke.mjs`: renders the home page at fixed dates (before launch and mid-January) and the register page at 390px against a fixture.

## Rules

- Anon key only. No service-role key anywhere in this repo, ever.
- The database decides what a valid vote is (`em_vote_ok`); the site never trusts itself.
- A month's groups open at 10 AM CT on its first day and close at 9 PM CT on its last day. Later phases (wildcards in April, bracket in May, Final Four and title in June) get exact dates when each month opens; the Blue title game is timed to the first DNC debate, the Red one to the first Republican debate once scheduled.
- No emojis in anything shipped.

## Voter registration

`site/register/` offers a voter info and registration page. Users select their state, visit vote.gov per-state links to check or register, and tap "I registered" to self-report and be counted.

The count is self-reported; we cannot verify registrations. One device = one count (enforced by `unique(voter)` in `em_registrations`). Users get a random id in localStorage (same scheme as voting) to prevent re-submission from the same browser.

Apply `db/0002_registrations.sql` to the Supabase project once. The table is insert-only; row-level security prevents reads by the anon key. Results show in the public view `em_registration_count` (total by state, and total overall).

## Results

When a month closes, the comments on its group posts are counted (one counted comment per account per group): copy or export each post's comments to a file and run `node scripts/tally.mjs <group> <blue|red> <file>`. It prints the totals and lists comments a person should look at (two names, no names); add `--write` to append the rows. The result is recorded in a pull request that edits `data/results.csv`, one row per candidate per group (the `week` column is the group number). The site reads that file, computes per-candidate and per-group percentages, and shows them on the home page: each candidate's percentage on the group card and the winner per side in Standings.

## Social kit (round one: the Draft, Dec 14 to 18, 2026)

Round one is the Draft: the launch video asks people to comment the three Democrats they want to see run, on the pinned post. Comments close Friday Dec 18 at 9 PM Central. The most-named make round one (the cut is set when the final board is rendered, `--cut 16` by default) and the groups drop Monday Dec 21.

- `social/kit.html`: every template, styled as a printed office-pool sheet: newsprint, a typed list, highlighter, red and blue marker, tape (Big Shoulders Display, Courier Prime, Permanent Marker; fonts bundled in `social/fonts/`). No photos of candidates: names and titles only.
- `social/tally.mjs comments.csv --day YYYY-MM-DD --write`: counts the comments (one account counts once per name, three names at most), writes the cumulative count for that day to `data/draft.csv`, and lists comments that named no one so an alias can be added to `data/aliases.csv`.
- `social/render.mjs` writes to `social/out/` (not committed):
  - `board --day D`: the Draft board as a feed image, a story image, a 15 second reel with sound, and the caption.
  - `board --day D --final --cut 16`: the closing board.
  - `launch`: launch cover (story and feed) and the intro and outro bumpers for the on-camera launch video.
  - `howto`: the 5-slide How it works carousel.
  - `group --label "Blue · Group 1" --ids a,b,c,d`: a round-one group card.
  - `--sample` stamps made-up numbers with a SAMPLE ribbon; use it only to check a design.
- `social/sound.py`: the music bed is synthesized here (stomp, clap, organ, scoreboard buzzer). Every video is checked for sound before it is written.
- `data/launch-week.csv`: what posts when, Dec 14 to 21, with captions.

Daily loop, 4:30 PM Central: export or paste the launch post's comments into a CSV with `username` and `comment` columns, run the tally with `--write`, render the board, post the reel at 5 PM with the caption file, then the story.

## Running locally

    npm run check        # everything CI runs
    npx serve site       # or open site/index.html

## Status (Nov 29, 2026)

- Not launched. The season restarts Tue Dec 8, 2026 with groups 1 to 3; nothing was counted from the November test weeks.
- The `em_rounds`, `em_matchups` and `em_votes` tables in the database belong to the retired on-site voting page and are no longer read by the site.
- The registration count is self-reported and shows on the home page once it reaches 10.
- Poll worker sign-ups go to Power the Polls; it lists no partner tracking, so clicks are not counted yet.
