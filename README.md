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

Open `js/data/heroes.js` and add one line at the bottom of the list, with the next unused id:

```js
hero(134, "NewHero", ["Fighter"], ["EXP"], ["Teamfight"], "Physical", "Mid",
     ["Charge", "Crowd Control"], [2, 2, 1, 2, 2, 2, 0, 0, 1], [], true),
```
Never change an existing hero's id (saved matches refer to it). Run the tests afterwards.

## How the score works (out of 100)

| Part | Max | Meaning |
|---|---|---|
| Counter | 25 | matchup vs each enemy pick (lane opponent counts double); blind-pick safety before enemy picks |
| Synergy | 20 | combos with your picks (initiator + burst, peel + late carry, CC chains…) |
| Lane fit | 20 | 20 main lane open · 14 other lane open · 0 no lane |
| Composition | 15 | damage mix 5, frontline 4, CC 3, engage 2, sustain 1 |
| Power spike | 10 | matches team timing (7) + spikes before the enemy (3) |
| Strategy | 10 | Teamfight › Splitpush › Pickoff › Teamfight |
| Match data | ±5 | only after 3+ logged games for that hero |

🟢 70+ strong · 🟡 50–69 situational · 🔴 below 50 weak. Every number is in `js/data/rules.js`.

## Learning from matches

After a draft is complete, open **Log Match Result**, choose the winner and (optionally) duration,
kills, MVP, patch and notes. The app learns hero win rates, which allies win together and which
heroes beat which. Win rates are smoothed (5 imaginary games at 50%) so a few games can't fool it.

Data is saved in your browser only. Use **Export / Import** in *Learning Data* to combine data with
friends. A shared online database for all users is a planned next stage.

## Live website

**https://spectrex26.github.io/mlbb-draft-assistant/** — hosted free on GitHub Pages.

### Publishing an update

After changing files, run these three commands in PowerShell inside this folder.
The website updates about a minute later.

```powershell
git add -A
git commit -m "Describe what you changed"
git push
```
