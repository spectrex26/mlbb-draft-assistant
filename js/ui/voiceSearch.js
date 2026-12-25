/* =====================================================================
   VOICE SEARCH  (js/ui/voiceSearch.js)
   ---------------------------------------------------------------------
   Tap the 🎤 button and say a hero name ("Fredrinn", "Yu Zhong"...).
   - "Lancelot"       -> the hero is found and selected
   - "Ban Lancelot"   -> banned immediately (in a ban turn)
   - "Pick Lancelot"  -> picked immediately (in a pick turn)

   Uses the browser's own speech recognition (Chrome / Edge / Android,
   Safari on iPhone). Free, nothing to install. Browsers without it
   (e.g. Firefox) simply don't show the button.

   match(text) turns what was heard into a hero id. Speech engines often
   spell names differently ("fredrin", "you zhong", "ex borg"), so it
   compares sounds-alike spellings instead of exact text.

   understand(alternatives) reads everything the speech engine offers and
   returns the action, the hero, how sure it is, and other possible heroes.

   learn(heard, heroId): when the player corrects a wrong word once, it is
   remembered on this device (localStorage) and used first next time.
   ===================================================================== */

(function () {
  function engine() { return window.SpeechRecognition || window.webkitSpeechRecognition; }

  // How speech engines often write hero names -> real name
  const HEARD_AS = {
    "fredrin": "Fredrinn", "fred": "Fredrinn", "fredrick": "Fredrinn",
    "youzhong": "Yu Zhong", "yuzong": "Yu Zhong", "yousung": "Yu Zhong",
    "exborg": "X.Borg", "xborg": "X.Borg",
    "change": "Chang'e", "changey": "Chang'e", "changer": "Chang'e",
    "yisunshin": "Yi Sun-shin", "yss": "Yi Sun-shin", "lapu": "Lapu-Lapu", "lapulapu": "Lapu-Lapu",
    "lesly": "Lesley", "leslie": "Lesley", "fusion": "Gusion", "gushion": "Gusion", "goosion": "Gusion",
    "hey abuser": "Hayabusa", "hayabuza": "Hayabusa", "lolly": "Lolita", "lolipop": "Lolita",
    "kagoura": "Kagura", "valley": "Valir", "valor": "Valir",
    "atlas": "Atlas", "hilda": "Hilda", "joy": "Joy", "ling": "Ling", "lin": "Ling",
    // Short names are the hardest: speech engines turn them into normal words
    "link": "Ling", "links": "Ling", "lyn": "Ling", "lynn": "Ling", "leng": "Ling", "lingo": "Ling", "lean": "Ling", "laying": "Ling",
    "chow": "Chou", "chew": "Chou", "show": "Chou", "shoe": "Chou", "shows": "Chou", "chu": "Chou", "choo": "Chou",
    "chou": "Chou", "chao": "Chou", "chop": "Chou", "zhou": "Chou",
    "cho": "Chou", "chau": "Chou", "cow": "Chou", "ciao": "Chou", "tchau": "Chou", "joe": "Chou", "jo": "Chou",
    "choose": "Chou", "chose": "Chou", "choke": "Chou", "throw": "Chou",
    "line": "Ling", "ring": "Ling", "wing": "Ling", "bling": "Ling", "lang": "Ling", "liang": "Ling", "lynx": "Ling", "linked": "Ling", "linkedin": "Ling",
    "son": "Sun", "sunny": "Sun", "yen": "Yin", "yeen": "Yin", "jean": "Yin",
    "bain": "Bane", "bein": "Bane", "joey": "Joy", "gourd": "Gord",
    "veil": "Vale", "vail": "Vale", "kaya": "Kaja", "kaia": "Kaja", "eve": "Yve", "yves": "Yve",
    "nana": "Nana", "mia": "Miya", "maya": "Miya",
    "zilong": "Zilong", "silong": "Zilong", "harith": "Harith", "harris": "Harith",
    "beatrice": "Beatrix", "nathalia": "Natalia", "kimmie": "Kimmy", "kimi": "Kimmy",
    "masha": "Masha", "marsha": "Masha", "grok": "Grock",
    "terisla": "Terizla", "terizla": "Terizla", "paquito": "Paquito", "pakito": "Paquito",
    "hylos": "Hylos", "hilos": "Hylos", "high loss": "Hylos", "khufra": "Khufra", "kufra": "Khufra",
    "minotaur": "Minotaur", "estes": "Estes", "estis": "Estes", "angela": "Angela", "angel": "Angela"
  };

  // Words people add around the name ("ban Fredrinn please")
  const IGNORE = ["ban", "banned", "bans", "pick", "picked", "picks", "please", "hero", "the", "a", "i", "want", "take", "lock", "in", "and", "now", "for", "to",
    "okay", "ok", "yes", "no", "yeah", "good", "nice", "sorry", "wait", "next", "me", "my", "lane", "gold", "mid", "exp", "jungle", "roam", "go", "hey", "hi", "hello"];

  // "Ban" / "Pick" at the start of what was said = do it now.
  // LOOSE = other words speech engines write for "ban" / "pick" ("Van Ling", "big Chou");
  // they only count when a hero name follows.
  const COMMAND = { ban: "ban", bans: "ban", banned: "ban", pick: "pick", picks: "pick", picked: "pick" };
  const LOOSE = { bang: "ban", band: "ban", bend: "ban", van: "ban", ben: "ban", bun: "ban", bam: "ban", been: "ban", pan: "ban",
    peak: "pick", peek: "pick", pig: "pick", big: "pick", pic: "pick", pics: "pick", pink: "pick", pitch: "pick", peck: "pick" };
  // Common words that mean Chou only right after "ban" / "pick" ("pick two")
  const AFTER_COMMAND = { two: "Chou", too: "Chou", to: "Chou", true: "Chou", you: "Chou" };
  // Command and name written as one word
  const GLUED = { pikachu: ["pick", "Chou"], picachu: ["pick", "Chou"], picture: ["pick", "Chou"], pictures: ["pick", "Chou"],
    banjo: ["ban", "Chou"], bancho: ["ban", "Chou"], banning: ["ban", "Ling"], pickling: ["pick", "Ling"] };

  const SURE = 0.8;         // ban / pick at once only from this score up
  const LEARN_KEY = "mlbbDraft.voiceWords.v1";

  function key(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }

  // Edit distance (letters to add / remove / change)
  function distance(a, b) {
    const row = [];
    for (let j = 0; j <= b.length; j++) row[j] = j;
    for (let i = 1; i <= a.length; i++) {
      let prev = row[0];
      row[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const tmp = row[j];
        row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = tmp;
      }
    }
    return row[b.length];
  }

  // 0..1, how alike two spellings are
  function similarity(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    let s = 1 - distance(a, b) / Math.max(a.length, b.length);
    if (a[0] === b[0]) s += 0.08;                         // same first sound
    if (b.indexOf(a) === 0 && a.length >= 4) s += 0.15;   // said the start of the name
    return Math.min(s, 0.99);
  }

  /* How a word SOUNDS, roughly: "ling" and "link" -> "lank"/"lang",
     "chou" and "show" -> "ca". sh/ch/zh sound alike, c/k/q too, and all
     vowels count as one sound. Used for short names the engine mishears. */
  function soundKey(s) {
    return key(s)
      .replace(/sh|ch|zh/g, "C").replace(/ph/g, "f").replace(/ck|q|c/g, "k").replace(/z/g, "s")
      .replace(/[wh]/g, "").replace(/[aeiouy]+/g, "a").replace(/(.)\1+/g, "$1").toLowerCase();
  }

  function heroIdByName(name) {
    const h = MLBB.heroes.find(function (x) { return x.name === name; });
    return h ? h.id : null;
  }

  /* ---------- Words the player corrected: { heard: heroId } ---------- */
  function learnedWords() {
    try { return JSON.parse(localStorage.getItem(LEARN_KEY) || "{}") || {}; } catch (e) { return {}; }
  }
  function learn(heard, heroId) {
    const k = key(splitCommand(heard).rest);
    // Never let a correction take over another hero's real name
    if (k.length < 2 || !MLBB.heroById[heroId] || MLBB.heroes.some(function (h) { return key(h.name) === k; })) return false;
    const words = learnedWords();
    words[k] = heroId;
    try { localStorage.setItem(LEARN_KEY, JSON.stringify(words)); } catch (e) { return false; }
    return true;
  }

  let byKey = null;
  function heroKeys() {
    if (byKey) return byKey;
    byKey = {};
    MLBB.heroes.forEach(function (h) { byKey[key(h.name)] = h.id; });
    Object.keys(HEARD_AS).forEach(function (k) {
      const h = MLBB.heroes.find(function (x) { return x.name === HEARD_AS[k]; });
      if (h) byKey[key(k)] = h.id;
    });
    return byKey;
  }

  /* What was heard -> { heroId: best score } for every hero.
     Tries the whole phrase, every word, and every 2-3 words together
     (so "ban Yu Zhong please" still finds Yu Zhong).                  */
  function scores(text) {
    const keys = heroKeys();
    const words = String(text || "").toLowerCase().split(/[^a-z0-9']+/)
      .filter(function (w) { return w && IGNORE.indexOf(w) === -1; });
    const pieces = [key(words.join(""))];
    for (let i = 0; i < words.length; i++) {
      for (let n = 1; n <= 3 && i + n <= words.length; n++) pieces.push(key(words.slice(i, i + n).join("")));
    }
    const best = {};
    function consider(heroId, s) { if (!(best[heroId] >= s)) best[heroId] = s; }
    pieces.forEach(function (p) {
      if (p.length < 2) return;
      const ps = soundKey(p);
      Object.keys(keys).forEach(function (k) {
        consider(keys[k], similarity(p, k) + p.length * 0.002);   // longer match wins a tie ("Yi Sun-shin", not "Sun")
        // Sounds the same ("show" = Chou). Short names (4 letters or less) may
        // also be one sound off ("lean" ~ Ling), longer ones must sound the same.
        if (p.length >= 3) {
          const ks = soundKey(k);
          if (ps === ks) consider(keys[k], 0.9);
          else if (k.length <= 4 && distance(ps, ks) <= 1) {
            // ...but only with the same first consonant and 2+ consonants ("link" ~ Ling, not "hello" ~ Akai)
            const pc = ps.replace(/a/g, ""), kc = ks.replace(/a/g, "");
            if (pc.length >= 2 && kc.length >= 2 && pc[0] === kc[0]) consider(keys[k], 0.72);
          }
        }
      });
    });
    const taught = learnedWords()[key(text)];
    if (MLBB.heroById[taught]) best[taught] = 1.1;       // the player's own correction wins
    return best;
  }

  // { heroId: score } -> [{ heroId, score }], best first
  function ranked(map) {
    return Object.keys(map).map(function (id) { return { heroId: Number(id), score: map[id] }; })
      .sort(function (a, b) { return b.score - a.score; });
  }

  // What was heard -> { heroId, score } or null
  function match(text) {
    const top = ranked(scores(text))[0];
    return top && top.score >= 0.7 ? top : null;
  }

  // "ban Yu Zhong" -> { action: "ban", rest: "yu zhong" }; no command -> action null
  function splitCommand(text) {
    const all = String(text || "").toLowerCase().trim();
    const m = all.match(/^([a-z]+)[^a-z0-9]+(.+)$/);
    if (!m) return { action: COMMAND[all] || null, rest: COMMAND[all] ? "" : all };
    if (COMMAND[m[1]]) return { action: COMMAND[m[1]], rest: m[2] };
    if (LOOSE[m[1]]) {
      const whole = match(all), rest = match(m[2]);
      if (rest && (!whole || rest.score >= whole.score)) return { action: LOOSE[m[1]], rest: m[2] };
    }
    return { action: null, rest: all };
  }

  // One heard sentence -> { action, map: { heroId: score } }
  function read(text) {
    const cmd = splitCommand(text);
    const word = key(cmd.rest);
    if (!cmd.action) {
      const taught = MLBB.heroById[learnedWords()[word]];
      if (!taught && GLUED[word]) {
        const only = {};
        only[heroIdByName(GLUED[word][1])] = 0.97;
        return { action: GLUED[word][0], map: only };
      }
      const g = word.match(/^(ban|pick|pic|pik)(.{3,})$/);     // "banling"
      if (!taught && g && /^[a-z]+$/.test(cmd.rest)) {
        const whole = match(word), rest = match(g[2]);
        if (rest && rest.score >= 0.9 && !(whole && whole.score >= 0.9)) return { action: g[1] === "ban" ? "ban" : "pick", map: scores(g[2]) };
      }
    }
    const map = scores(cmd.rest);
    const extra = cmd.action && AFTER_COMMAND[word] ? heroIdByName(AFTER_COMMAND[word]) : null;
    if (extra !== null && !(map[extra] >= 0.95)) map[extra] = 0.95;
    return { action: cmd.action, map: map };
  }

  /* All alternatives of the speech engine (its best guess first) ->
     { action: "ban" | "pick" | null, heroId or null, sure, heard, others: [heroId...] }
     sure = false: too uncertain (or two heroes equally likely) to ban / pick at once. */
  function understand(alternatives) {
    const total = {}, from = {};
    let action = null;
    alternatives.forEach(function (text, i) {
      const r = read(text);
      if (!action) action = r.action;
      Object.keys(r.map).forEach(function (id) {
        const s = r.map[id] - i * 0.02;                  // the engine's first guess counts a little more
        if (!(total[id] >= s)) { total[id] = s; from[id] = text; }
      });
    });
    const list = ranked(total);
    const top = list[0] && list[0].score >= 0.7 ? list[0] : null;
    const tie = top && top.score < 0.95 && list[1] && top.score - list[1].score < 0.05;
    return {
      action: action,
      heroId: top ? top.heroId : null,
      sure: !!top && top.score >= SURE && !tie,
      heard: (top ? from[top.heroId] : alternatives[0]) || "",
      others: list.filter(function (x) { return x !== top && x.score >= 0.3; }).slice(0, 4).map(function (x) { return x.heroId; })
    };
  }

  /* Put a 🎤 button after the search box.
     onResult(understood) gets the answer of understand();
     onFail(reason) when there was nothing to read ("" = no speech,
     "__blocked" = microphone not allowed).                            */
  function attach(input, onResult, onFail) {
    if (!engine() || !input) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "voiceBtn";
    btn.className = "voice-btn";
    btn.title = "Say a hero name, or “Ban …” / “Pick …”";
    btn.setAttribute("aria-label", "Search a hero by voice");
    btn.textContent = "🎤";
    input.insertAdjacentElement("afterend", btn);

    let rec = null;
    function stop() { btn.classList.remove("listening"); rec = null; }

    btn.addEventListener("click", function () {
      if (rec) { rec.abort(); stop(); return; }
      rec = new (engine())();
      rec.lang = "en-US";
      rec.interimResults = false;
      rec.maxAlternatives = 5;
      btn.classList.add("listening");
      let handled = false;
      rec.onresult = function (e) {
        if (handled) return;                             // one answer per tap, never ban twice
        const alts = Array.prototype.map.call(e.results[0], function (a) { return a.transcript.trim(); })
          .filter(function (t) { return t; });
        if (!alts.length) return;                        // onend reports "didn't hear anything"
        handled = true;
        onResult(understand(alts));
      };
      rec.onerror = function (e) {
        if (handled) return;
        handled = true;
        onFail(e.error === "not-allowed" || e.error === "service-not-allowed" ? "__blocked" : "");
      };
      rec.onend = function () { if (!handled) onFail(""); stop(); };
      try { rec.start(); } catch (err) { stop(); }
    });
  }

  window.MLBB = window.MLBB || {};
  MLBB.voiceSearch = { supported: !!engine(), match: match, understand: understand, learn: learn, attach: attach };
})();
