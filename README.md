# MLBB Draft Pick Assistant

A free web app for Mobile Legends: Bang Bang drafting: simulate Tournament / Rank / Custom drafts,
get scored counter-pick and ban suggestions, analyse both teams, and learn from your logged matches.
Plain HTML + CSS + JavaScript. No frameworks, no API keys, no installs.

## How to open it

**Easiest:** double-click `index.html`. It opens in your browser and works offline
(fonts fall back to system fonts without internet).

**With the local test server** (same as a real website):

```powershell
powershell -ExecutionPolicy Bypass -File start-server.ps1
```
Then open http://localhost:5500 . Stop it with `Ctrl + C`.

**Run the automatic tests:** open `tests/tests.html` (or http://localhost:5500/tests/tests.html).
Every line should be green.

## Folder structure

```
index.html              the page layout
css/style.css           all colours and layout (colour variables at the top)
js/data/heroes.js       ★ the 133 heroes — edit this after patches / new heroes
js/data/draftModes.js   ban/pick order of Tournament, Rank (Mythic/Legend/Epic), Custom
js/data/rules.js        ★ scoring weights, counter rules, synergy rules, learning settings
js/logic/draftEngine.js turns, bans, picks, undo, lanes
js/logic/teamAnalysis.js damage mix, CC, frontline, power curve, weaknesses
js/logic/recommender.js the scoring engine (0-100 + explanations)
js/logic/matchHistory.js saving match results + learning statistics
js/ui/*.js              drawing each part of the screen
js/app.js               connects everything, handles clicks
tests/tests.html        automatic tests
start-server.ps1        tiny local web server
```

The rule: **data** (what heroes are) is separate from **logic** (how to score) and **UI** (how it looks).

## Adding a new hero

New heroes are added **automatically** every day from the official hero list (see *Automatic updates*).
To add or correct one by hand, open `js/data/heroes.js` and add one line at the bottom of the list, with the next unused id:

```js
hero(134, "NewHero", ["Fighter"], ["EXP"], ["Teamfight"], "Physical", "Mid",
     ["Charge", "Crowd Control"], [2, 2, 1, 2, 2, 2, 0, 0, 1], [], true),
```
Never change an existing hero's id (saved matches refer to it). Run the tests afterwards.

## How the score works (out of 100)

| Part | Max | Meaning |
|---|---|---|
| META | 20 | from all recorded games combined: pick + ban rate, win rate, trend, latest patch |
| Counter | 18 | **coverage**: how many of the enemy picks the hero counters (3/3 beats 1/3), lane opponent counts double; blind-pick safety before enemy picks |
| Lane fit | 16 | full if main lane open · 70% other lane open · 0 no lane |
| Synergy | 12 | synergy rules with your picks (initiator + burst, peel + late carry, CC chains…) |
| Composition | 12 | damage mix, frontline, CC, engage, sustain |
| Recorded matchups | 10 | how this hero did against the enemy's picks in recorded games |
| Power spike | 6 | matches team timing + spikes before the enemy |
| Strategy | 6 | Teamfight › Splitpush › Pickoff › Teamfight |

**Bonuses** (total still capped at 0–100):

| Bonus | Points | When |
|---|---|---|
| Combo | −5 to +10 | recorded winning pair/trio with heroes your team already picked |
| Steal pick | 0 to +6 | hero completes a recorded winning combo for the enemy — take it first |
| Ban priority | 0 to +10 | ban suggestions only: how often the hero is banned in recorded games |
| My tier list | −4 to +6 | your own S–F tiers **per lane** (e.g. Fredrinn Jungle A, Roam D), sorted by dragging heroes in the My Heroes tab (S +6, A +4, B +2, C 0, D −2, E −3, F −4). Uses the hero's best tier among the lanes your team still has open |
| Comfort hero | +3 / +6 / +10 | heroes you play well (★ / ★★ / ★★★), your team's picks only; same amount taken off in your ban suggestions |
| Likely enemy pick | 0 to +8 | ban suggestions only: the enemy's most likely next pick (from their bans, combos, open lanes, META) |
| Pre-counter | 0 to +4 | counters one of the enemy's likely next picks |
| Pick timing | −2 | early pick of a hero players usually pick last (from saved matches) |

🟢 70+ strong · 🟡 50–69 situational · 🔴 below 50 weak. Every number is in `js/data/rules.js`.

**Draft phase:** on your first 2 picks META counts more and counters less; on your last picks counters and recorded
matchups count more (`PHASE` in `rules.js`; parts are re-scaled to 100).

### The suggestion box

- **⭐ Best now**: highest total score.
- **🛡 Counter enemy**: heroes that answer the most enemy picks ("Counters 3/3: Gloo, Guinevere, Eudora"); heroes whose lanes are taken are left out.
- **🤝 Fits your team**: synergy, recorded combos, damage mix (warns when the team would be all magic / all physical), frontline, CC,
  power-spike timing and strategy. A coloured line shows what the team still needs.
- **👁 Enemy likely next**: predicted from the enemy's **bans** (teams ban what counters their plan: in pro games, teams that ban
  Khufra pick Fanny about 4× more often), their combos, open lanes and META. Ban suggestions show **🎯 Their likely picks** and
  **🛡 Counters your team**. A warning shows when the enemy bans one of your comfort heroes.
- **👥 Pick 2 together** (when your team picks 2 heroes in a row on one timer): the best **pairs** with why they work
  (one counters, one fits; both counter = how many enemies they cover; recorded pair or trio with a hero you already have;
  damage mix; lanes) and **Pick both**. To check your own pair: tap a hero → **＋ Pair** → tap the 2nd hero → **PICK BOTH**.
  The 2nd hero is scored as if the 1st is already picked.
- **Pick order:** Liquipedia stores pro heroes by **lane** (EXP, Jungle, Mid, Gold, Roam), not by pick order, so pick timing is learned
  from matches saved in the app (each team's picks are saved in order; the mode gives the ban/pick sequence).

## Hero portraits

`images/heroes/` holds the official square portraits from https://www.mobilelegends.com/hero
(© Moonton, used in this fan-made, non-commercial tool). When a new hero is released, add it to
`js/data/heroes.js`, then run:

```powershell
powershell -ExecutionPolicy Bypass -File tools\fetch-hero-images.ps1
```
It only downloads images that are missing and tells you if any hero still has none. A hero without an image
shows its letter tile. To turn portraits off, set `useHeroImages: false` in `js/ui/dom.js`.

## Pro match data & META tier list

The app learns from ~2,300 professional games (MPL Indonesia, Philippines, Malaysia, Singapore,
Cambodia, MENA, MTC Türkiye, M7 and MSC 2026) and 18 patches, all from
[Liquipedia](https://liquipedia.net/mobilelegends) (CC-BY-SA 3.0).

- **Only the latest 5 patches** are used (hotfixes like 2.2.16a are not counted as a patch; change `LATEST_PATCHES` / `COUNT_HOTFIXES` in `js/logic/proAnalysis.js`). Pro games come from the **latest MPL season of every region** plus the **latest international event**.
- **All regions are combined** into one data set, together with the matches you log yourself
  (one logged match counts like 2 pro games). The pattern engine is `js/logic/proAnalysis.js`.
- It finds **winning combos** (pairs and trios on the same team) and **answers** (what enemies pick
  against a hero, and who wins). These become the combo, steal-pick and recorded-matchup scores.
- **META Tier List tab**: S–F tiers per role or lane and the top winning combos. **My Heroes tab**: **My Tier List**
  (your own tiers, which add a bonus to suggestions).
- Recent games count more (half weight every 90 days). Games played before a hero's buff/nerf count less.
- Patch changes **learn from data**: right after a buff/nerf the hero gets a small guess (buff +4, nerf −4, revamp 0) that fades with every game played after the patch and is gone after 15 games. After that only real post-patch data (pick, ban, win) counts, so a buff nobody picks does not raise the hero.

### Refreshing the pro data (e.g. after a new MPL season or patch)

1. To add a new season, edit the `$Tournaments` list at the top of `tools\fetch-pro-matches.ps1`.
2. Run (takes about a minute, it waits 2 s between requests as Liquipedia asks):

```powershell
powershell -ExecutionPolicy Bypass -File tools\fetch-pro-matches.ps1
```
```powershell
powershell -ExecutionPolicy Bypass -File tools\build-pro-data.ps1
```
```powershell
powershell -ExecutionPolicy Bypass -File tools\fetch-patches.ps1
```
3. If the build reports an "unknown hero code", add it to `$Aliases` in `tools\build-pro-data.ps1`.
4. Open `tests/tests.html`, check everything is green, then publish (see below).

## Learning from matches

Every visit opens on the **How are you playing?** screen (Solo / Team). An unfinished draft is kept: tap **↩ Continue last draft** to go back to it.

After a draft is complete, a pop-up asks if it is a real match. Tap **Yes — save the result now**
(or later with **📝 Save result** at the bottom), then tap **Blue team won** or **Red team won**. That's all:
there is no match list to manage, the system keeps the data. The app learns hero win rates, which allies win together and which
heroes beat which. Win rates are smoothed (5 imaginary games at 50%) so a few games can't fool it.

Saved results are uploaded to the shared online database (below), so everyone learns from them. Users
can't delete shared data; only the developer can, in the Supabase dashboard.

**⭐ My Heroes** tab: each player sets their comfort heroes (★ stars) and sorts their own tier list **for each lane** by dragging heroes into S–F (or tap a hero, then a tier). These are
saved on their device and only change their own suggestions.

## Online data (Supabase, free plan)

`js/logic/cloud.js` connects to a free Supabase project (database rules in `supabase/setup.sql`):
- **Solo / public:** every saved match is shared, so META and combos learn from all users.
  Each device can add at most 30 matches a day; the same draft + result is only stored once.
- **Team training:** matches are private to the team. A teammate only needs the **team code** to get
  the same data on their phone. Codes are stored as a hash, and the team tables can't be read directly.
  Each team also shares one answer to "use pro player data?" (`teams.use_pro`, added by `supabase/patch-003-team-pro-data.sql`):
  **No** means suggestions use only the team's own scrim matches.
- Matches older than ~270 days (about 8 patches) are deleted automatically; the app uses the latest 5 patches.
- Offline? The app keeps working with its saved copy and uploads waiting matches later.

The key in `cloud.js` is the **publishable** key (meant to be public). Never put a secret / service_role key
in the website. If you change the database rules, edit `supabase/setup.sql` and run it again in the
Supabase **SQL Editor**. Free projects pause after a week without visits; the daily GitHub update pings it so that doesn't happen.

## Install it like an app (free, no app store)

The website is a PWA (`manifest.webmanifest` + `sw.js`):
- **Android / Chrome / Edge:** open the website and tap **⬇ Install app** at the top
  (or the browser menu → *Install app* / *Add to Home screen*).
- **iPhone / iPad (Safari):** tap **Share** → **Add to Home Screen**. Apple doesn't allow an install pop-up, so on iPhone the
  **⬇ Install app** button shows these steps (and says to open the page in Safari if it was opened in another app).

It opens full-screen with its own icon, works without internet (last saved data), and updates itself
whenever the website is updated. Icons are made by `tools\make-icons.ps1`.

## Automatic updates (nothing to run by hand)

Two parts work together, every day, by themselves:

**A. Your home computer(s)** — Windows Task Scheduler runs `tools\auto-update-local.ps1` at 03:30
(or as soon as the computer is switched on). Liquipedia blocks GitHub's servers, so this part must run at home. It:
1. downloads new **patches** (buffs, nerfs, adjustments, revamps),
2. finds the **latest MPL season** of every region and the **latest international event** by itself and downloads their games
   (new hero nicknames are matched automatically when they clearly fit one hero),
3. checks the data — if it looks broken, nothing is uploaded and the website keeps the last good version,
4. uploads the new data to GitHub. If two computers upload the same day, the second one re-tries on top of the first.

**B. GitHub** (`.github/workflows/auto-update.yml`, 04:00 Malaysia time and after every upload):
1. **adds new heroes** from the official hero list (`tools\sync-heroes.ps1`): name, role, lane, speciality and damage type
   are official; the 0–3 ratings are estimated from the official bars and marked "verify",
2. downloads missing **hero portraits**,
3. pings the Supabase database so the free project never pauses,
4. **publishes the website**.

META, tier lists, combos and suggestion scores are recalculated from the new data automatically. Revamped heroes
need nothing: games before the patch count only 20% for them.

**Nothing needs a person.** The only possible e-mail (a GitHub *Issue*) is an unknown hero nickname in pro data;
only those few games are skipped, so it can be ignored. The issue explains a 2-minute optional fix on github.com.

### Setting up another computer (one time)

On the other Windows PC, open **PowerShell** and paste this one line, then sign in to GitHub when the browser asks:

```powershell
irm https://raw.githubusercontent.com/spectrex26/mlbb-draft-assistant/main/tools/setup-this-pc.ps1 -OutFile "$env:TEMP\mlbb-setup.ps1"; powershell -ExecutionPolicy Bypass -File "$env:TEMP\mlbb-setup.ps1"
```
It installs Git if needed, downloads the project to `C:\Users\<you>\MLBB-Draft-Assistant`, installs the daily task and
runs the update once. To use another folder, add `-Folder "D:\Games\MLBB-Draft-Assistant"` at the end of the command.
To check that the daily update works, double-click `CHECK-UPDATE.bat` (notes in `CHECK-UPDATE.txt`).
To stop the daily task on a computer:
`powershell -ExecutionPolicy Bypass -File tools\install-daily-task.ps1 -Remove`

To run the GitHub part right now: GitHub → *Actions* tab → *Auto-update data and publish* → *Run workflow*.

## Live website

**https://spectrex26.github.io/mlbb-draft-assistant/** — hosted free on GitHub Pages.

- **🎤 Voice search:** tap the microphone next to *Search hero…* and say **"Ban Lancelot"** or
  **"Pick Lancelot"**: it is banned / picked at once for the team on turn (Undo takes it back). The mic mixes up
  "ban" and "pick" ("Bane", "big"), so either word + a hero does what the turn is for. Say only the name to select
  the hero. If the wrong hero was heard, tap the right one in the box under the search; that word is remembered on this device (`js/ui/voiceSearch.js`, uses the browser's own speech recognition —
  Chrome, Edge, Android, iPhone Safari; the button is hidden where it isn't supported). Short names that speech engines turn into
  normal words ("Ling" → "link", "Chou" → "show") are matched by how they sound; filler words ("okay", "gold lane") are ignored.
- **⏭ Skip ban:** when a team doesn't use a ban (or the timer runs out), tap **Skip ban** in the bottom bar. The slot shows "–";
  Undo brings it back. Skipped bans are not saved as banned heroes.
- **Rank bans:** in Rank mode both teams ban at the same time in the real game, so the enemy may ban the same
  hero as you. The app allows that (a team still can't ban one hero twice). Picks stay unique.

### Data check page (developer)

**https://spectrex26.github.io/mlbb-draft-assistant/dev.html** — not linked from the app and hidden from
search engines. Read only (nothing on it can change or delete data). It shows:
- which **patches** are used (latest 5) and which are too old,
- **pro games** per region/event (how many in the file, how many used, first/last game date),
- **public matches** in the online database: total, how many are inside the 5 patches (used), per patch and per mode,
- matches waiting to upload on this device. Team matches are private and are not shown.

### Publishing an update

After changing files, run these three commands in PowerShell inside this folder.
The website updates about a minute later.

```powershell
git add -A
git commit -m "Describe what you changed"
git push
```
