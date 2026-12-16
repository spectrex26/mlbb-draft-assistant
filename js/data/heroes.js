/* =====================================================================
   HERO DATABASE  (js/data/heroes.js)
   ---------------------------------------------------------------------
   This is the ONLY file you need to edit when:
     - a new hero is released  -> add one new line at the bottom
     - a hero gets reworked     -> change that hero's line

   HOW TO READ ONE LINE
   hero(id, "Name", [roles], [lanes], [playstyles], "Damage", "Spike",
        [specialities], [cc, tank, sustain, mobility, burst, engage, peel, poke, push],
        [traits])

   id          : unique number. NEVER reuse or change an id (saved matches use it).
   roles       : official in-game role(s): Tank, Fighter, Assassin, Mage, Marksman, Support
   lanes       : lanes the hero is played in. The FIRST lane is the main lane.
   playstyles  : Teamfight, Pickoff, Splitpush   (first = main style)
   Damage      : "Physical", "Magic" or "Mixed"
   Spike       : when the hero is strongest: "Early", "Mid" or "Late"
   specialities: in-game style labels (Burst, Chase, Crowd Control, Initiator, ...)

   The 9 numbers are ratings from 0 (none) to 3 (very strong):
     cc       = crowd control (stun, slow, knock-up, suppress)
     tank     = how hard the hero is to kill (frontline)
     sustain  = healing / regen / shields (self or team)
     mobility = dashes, blinks, speed
     burst    = ability to kill a target quickly
     engage   = ability to START a fight
     peel     = ability to PROTECT allies / disengage
     poke     = long-range damage before a fight
     push     = tower pushing / wave clear

   traits (optional special tags used by the counter rules):
     AntiTank   - deals % HP or true damage (good vs tanky teams)
     AntiHeal   - reduces enemy healing
     AntiDash   - stops dashes / blinks
     Immunity   - can become untargetable or CC-immune
     Global     - can join fights anywhere on the map
     Projectile - can block projectiles (Lolita)

   NOTE: ratings are strategic estimates for drafting, not exact game
   numbers. Balance patches change heroes — update the line when needed.
   Heroes marked with `verify` were released recently; check them in-game.
   ===================================================================== */

window.MLBB = window.MLBB || {};

(function () {
  const STAT_NAMES = ["cc", "tank", "sustain", "mobility", "burst", "engage", "peel", "poke", "push"];

  // Turns one line of data into a clean hero object.
  function hero(id, name, roles, lanes, playstyles, damage, spike, specialities, ratings, traits, verify) {
    const stats = {};
    STAT_NAMES.forEach(function (statName, index) {
      stats[statName] = ratings[index];
    });
    return {
      id: id,
      name: name,
      roles: roles,
      lanes: lanes,
      playstyles: playstyles,
      damage: damage,
      spike: spike,
      specialities: specialities,
      stats: stats,
      traits: traits || [],
      verify: verify || false
    };
  }

  //        id  name              roles                     lanes                     playstyles                   damage      spike    specialities                    cc tk su mo bu en pe po pu   traits
  const HEROES = [
    hero(1,   "Aamon",          ["Assassin"],             ["Jungle"],               ["Pickoff"],                 "Magic",    "Mid",   ["Finisher", "Burst"],            [0, 0, 0, 3, 3, 1, 0, 0, 1], ["Immunity"]),
    hero(2,   "Akai",           ["Tank"],                 ["Roam", "Jungle"],       ["Teamfight"],               "Physical", "Mid",   ["Guard", "Crowd Control"],       [3, 3, 1, 1, 0, 3, 2, 0, 0]),
    hero(3,   "Aldous",         ["Fighter"],              ["EXP"],                  ["Splitpush", "Pickoff"],    "Physical", "Late",  ["Burst", "Charge"],              [1, 2, 1, 3, 3, 1, 0, 0, 2], ["Global"]),
    hero(4,   "Alice",          ["Mage", "Tank"],         ["EXP", "Jungle", "Roam"],["Teamfight"],               "Magic",    "Mid",   ["Charge", "Regen"],              [2, 2, 3, 2, 1, 2, 0, 0, 1]),
    hero(5,   "Alpha",          ["Fighter"],              ["Jungle", "EXP"],        ["Teamfight"],               "Physical", "Early", ["Charge", "Damage"],             [2, 1, 2, 2, 2, 2, 0, 0, 1]),
    hero(6,   "Alucard",        ["Fighter", "Assassin"],  ["Jungle", "EXP"],        ["Splitpush", "Pickoff"],    "Physical", "Mid",   ["Chase", "Damage"],              [0, 1, 3, 2, 2, 1, 0, 0, 2]),
    hero(7,   "Angela",         ["Support"],              ["Roam"],                 ["Teamfight"],               "Magic",    "Mid",   ["Regen", "Guard"],               [1, 0, 3, 2, 0, 0, 3, 1, 0], ["Global"]),
    hero(8,   "Argus",          ["Fighter"],              ["EXP", "Gold"],          ["Splitpush"],               "Physical", "Late",  ["Charge", "Damage"],             [0, 1, 1, 2, 2, 1, 0, 0, 3], ["Immunity"]),
    hero(9,   "Arlott",         ["Fighter", "Assassin"],  ["EXP", "Roam"],          ["Pickoff", "Teamfight"],    "Physical", "Mid",   ["Charge", "Crowd Control"],      [2, 2, 2, 3, 2, 2, 0, 0, 1]),
    hero(10,  "Atlas",          ["Tank"],                 ["Roam"],                 ["Teamfight"],               "Magic",    "Mid",   ["Initiator", "Crowd Control"],   [3, 3, 0, 2, 1, 3, 1, 0, 0]),
    hero(11,  "Aulus",          ["Fighter"],              ["EXP", "Jungle"],        ["Teamfight"],               "Physical", "Late",  ["Damage", "Charge"],             [1, 2, 1, 1, 2, 1, 0, 0, 2]),
    hero(12,  "Aurora",         ["Mage"],                 ["Mid"],                  ["Teamfight", "Pickoff"],    "Magic",    "Mid",   ["Crowd Control", "Burst"],       [3, 0, 0, 0, 3, 1, 1, 1, 1]),
    hero(13,  "Badang",         ["Fighter"],              ["EXP", "Roam"],          ["Pickoff", "Teamfight"],    "Physical", "Mid",   ["Charge", "Crowd Control"],      [3, 1, 1, 2, 3, 2, 1, 0, 1]),
    hero(14,  "Balmond",        ["Fighter"],              ["Jungle", "EXP"],        ["Teamfight"],               "Physical", "Early", ["Damage", "Regen"],              [1, 2, 2, 1, 2, 1, 0, 0, 2], ["AntiTank"]),
    hero(15,  "Bane",           ["Fighter", "Mage"],      ["EXP", "Jungle"],        ["Splitpush", "Teamfight"],  "Mixed",    "Mid",   ["Push", "Poke"],                 [1, 1, 1, 1, 2, 0, 0, 2, 3]),
    hero(16,  "Barats",         ["Tank", "Fighter"],      ["Jungle", "EXP"],        ["Teamfight"],               "Physical", "Mid",   ["Crowd Control", "Charge"],      [2, 3, 1, 1, 1, 2, 1, 0, 1]),
    hero(17,  "Baxia",          ["Tank"],                 ["Jungle", "Roam"],       ["Teamfight", "Pickoff"],    "Magic",    "Early", ["Charge", "Initiator"],          [1, 3, 1, 3, 1, 2, 1, 0, 1], ["AntiHeal"]),
    hero(18,  "Beatrix",        ["Marksman"],             ["Gold"],                 ["Teamfight", "Pickoff"],    "Physical", "Mid",   ["Finisher", "Damage"],           [0, 0, 0, 1, 3, 0, 0, 2, 1]),
    hero(19,  "Belerick",       ["Tank"],                 ["Roam", "EXP"],          ["Teamfight"],               "Magic",    "Mid",   ["Crowd Control", "Regen"],       [2, 3, 2, 0, 0, 1, 3, 0, 0]),
    hero(20,  "Benedetta",      ["Assassin", "Fighter"],  ["EXP", "Jungle"],        ["Splitpush", "Pickoff"],    "Physical", "Mid",   ["Chase", "Burst"],               [1, 1, 1, 3, 2, 1, 0, 0, 3], ["Immunity"]),
    hero(21,  "Brody",          ["Marksman"],             ["Gold"],                 ["Teamfight"],               "Physical", "Early", ["Burst", "Finisher"],            [1, 1, 0, 0, 3, 0, 0, 1, 1]),
    hero(22,  "Bruno",          ["Marksman"],             ["Gold"],                 ["Teamfight"],               "Physical", "Late",  ["Burst", "Finisher"],            [1, 0, 0, 1, 3, 0, 0, 1, 1]),
    hero(23,  "Carmilla",       ["Support", "Tank"],      ["Roam"],                 ["Teamfight"],               "Magic",    "Mid",   ["Crowd Control", "Guard"],       [3, 2, 1, 1, 0, 2, 1, 0, 0]),
    hero(24,  "Cecilion",       ["Mage"],                 ["Mid"],                  ["Teamfight"],               "Magic",    "Late",  ["Poke", "Burst"],                [1, 0, 1, 0, 2, 0, 0, 3, 2]),
    hero(25,  "Chang'e",        ["Mage"],                 ["Mid"],                  ["Teamfight", "Splitpush"],  "Magic",    "Mid",   ["Poke", "Push"],                 [0, 0, 0, 0, 2, 0, 0, 3, 3]),
    hero(26,  "Chip",           ["Support", "Tank"],      ["Roam"],                 ["Teamfight", "Splitpush"],  "Physical", "Mid",   ["Support", "Crowd Control"],     [2, 2, 1, 3, 0, 2, 2, 0, 1], ["Global"]),
    hero(27,  "Chou",           ["Fighter"],              ["EXP", "Roam"],          ["Pickoff"],                 "Physical", "Early", ["Charge", "Crowd Control"],      [3, 1, 0, 3, 2, 3, 1, 0, 0], ["Immunity"]),
    hero(28,  "Cici",           ["Fighter"],              ["EXP"],                  ["Teamfight", "Splitpush"],  "Physical", "Mid",   ["Damage", "Regen"],              [1, 1, 2, 3, 1, 1, 0, 1, 2]),
    hero(29,  "Claude",         ["Marksman"],             ["Gold"],                 ["Teamfight"],               "Physical", "Late",  ["Chase", "Damage"],              [0, 0, 1, 3, 2, 0, 0, 0, 2]),
    hero(30,  "Clint",          ["Marksman"],             ["Gold"],                 ["Pickoff", "Teamfight"],    "Physical", "Early", ["Burst", "Poke"],                [1, 0, 0, 1, 2, 0, 0, 2, 1]),
    hero(31,  "Cyclops",        ["Mage"],                 ["Mid", "Jungle"],        ["Pickoff"],                 "Magic",    "Mid",   ["Burst", "Crowd Control"],       [2, 0, 0, 1, 2, 0, 0, 1, 1]),
    hero(32,  "Diggie",         ["Support"],              ["Roam"],                 ["Teamfight"],               "Magic",    "Mid",   ["Guard", "Poke"],                [1, 0, 0, 1, 0, 0, 3, 1, 0], ["Immunity"]),
    hero(33,  "Dyrroth",        ["Fighter"],              ["EXP"],                  ["Splitpush", "Pickoff"],    "Physical", "Early", ["Charge", "Burst"],              [1, 1, 1, 2, 3, 1, 0, 0, 2]),
    hero(34,  "Edith",          ["Tank", "Marksman"],     ["Roam", "EXP"],          ["Teamfight"],               "Mixed",    "Mid",   ["Crowd Control", "Initiator"],   [3, 3, 1, 1, 1, 3, 1, 0, 0]),
    hero(35,  "Esmeralda",      ["Mage", "Tank"],         ["EXP"],                  ["Teamfight"],               "Magic",    "Mid",   ["Regen", "Charge"],              [1, 3, 3, 2, 1, 1, 0, 0, 1]),
    hero(36,  "Estes",          ["Support"],              ["Roam"],                 ["Teamfight"],               "Magic",    "Mid",   ["Regen", "Guard"],               [1, 0, 3, 0, 0, 0, 3, 0, 0]),
    hero(37,  "Eudora",         ["Mage"],                 ["Mid"],                  ["Pickoff"],                 "Magic",    "Early", ["Burst", "Crowd Control"],       [2, 0, 0, 0, 3, 0, 1, 0, 0]),
    hero(38,  "Fanny",          ["Assassin"],             ["Jungle"],               ["Pickoff", "Splitpush"],    "Physical", "Mid",   ["Chase", "Finisher"],            [0, 0, 0, 3, 3, 1, 0, 0, 1]),
    hero(39,  "Faramis",        ["Support", "Mage"],      ["Mid", "Roam"],          ["Teamfight"],               "Magic",    "Mid",   ["Guard", "Regen"],               [1, 1, 2, 1, 1, 1, 2, 1, 1]),
    hero(40,  "Floryn",         ["Support"],              ["Roam"],                 ["Teamfight"],               "Magic",    "Mid",   ["Regen", "Guard"],               [1, 0, 3, 0, 0, 0, 2, 1, 0], ["Global"]),
    hero(41,  "Franco",         ["Tank"],                 ["Roam"],                 ["Pickoff"],                 "Physical", "Early", ["Initiator", "Crowd Control"],   [3, 3, 0, 1, 1, 3, 1, 1, 0]),
    hero(42,  "Fredrinn",       ["Tank", "Fighter"],      ["Jungle", "EXP"],        ["Teamfight"],               "Physical", "Mid",   ["Crowd Control", "Damage"],      [2, 3, 2, 1, 2, 2, 1, 0, 1]),
    hero(43,  "Freya",          ["Fighter"],              ["EXP", "Jungle"],        ["Teamfight"],               "Physical", "Mid",   ["Damage", "Charge"],             [2, 1, 1, 2, 2, 2, 0, 0, 1]),
    hero(44,  "Gatotkaca",      ["Tank", "Fighter"],      ["Roam", "EXP"],          ["Teamfight"],               "Magic",    "Mid",   ["Initiator", "Crowd Control"],   [3, 3, 1, 2, 1, 3, 1, 0, 0]),
    hero(45,  "Gloo",           ["Tank"],                 ["EXP", "Roam"],          ["Teamfight"],               "Magic",    "Late",  ["Regen", "Crowd Control"],       [2, 3, 3, 1, 1, 2, 0, 0, 1]),
    hero(46,  "Gord",           ["Mage"],                 ["Mid"],                  ["Teamfight"],               "Magic",    "Mid",   ["Poke", "Damage"],               [1, 0, 0, 0, 2, 0, 0, 3, 2]),
    hero(47,  "Granger",        ["Marksman"],             ["Gold", "Jungle"],       ["Pickoff"],                 "Physical", "Mid",   ["Burst", "Finisher"],            [0, 0, 0, 2, 3, 0, 0, 1, 1]),
    hero(48,  "Grock",          ["Tank"],                 ["Roam", "EXP"],          ["Teamfight"],               "Physical", "Early", ["Crowd Control", "Initiator"],   [3, 3, 1, 1, 2, 3, 2, 0, 1]),
    hero(49,  "Guinevere",      ["Fighter"],              ["EXP", "Roam", "Jungle"],["Pickoff", "Teamfight"],    "Magic",    "Mid",   ["Charge", "Crowd Control"],      [3, 1, 1, 3, 3, 3, 0, 0, 0]),
    hero(50,  "Gusion",         ["Assassin"],             ["Jungle", "Mid"],        ["Pickoff"],                 "Magic",    "Mid",   ["Burst", "Chase"],               [0, 0, 0, 3, 3, 1, 0, 0, 0]),
    hero(51,  "Hanabi",         ["Marksman"],             ["Gold"],                 ["Teamfight"],               "Physical", "Late",  ["Damage", "Poke"],               [0, 1, 1, 0, 1, 0, 0, 1, 2], ["Immunity"]),
    hero(52,  "Hanzo",          ["Assassin"],             ["Jungle"],               ["Pickoff", "Splitpush"],    "Physical", "Late",  ["Damage", "Poke"],               [0, 0, 1, 1, 2, 0, 0, 2, 1]),
    hero(53,  "Harith",         ["Mage"],                 ["Gold", "Mid"],          ["Teamfight"],               "Magic",    "Mid",   ["Chase", "Damage"],              [0, 1, 1, 3, 2, 0, 0, 0, 2]),
    hero(54,  "Harley",         ["Assassin", "Mage"],     ["Jungle", "Mid"],        ["Pickoff"],                 "Magic",    "Early", ["Burst", "Chase"],               [0, 0, 0, 3, 3, 1, 0, 1, 0]),
    hero(55,  "Hayabusa",       ["Assassin"],             ["Jungle"],               ["Pickoff", "Splitpush"],    "Physical", "Mid",   ["Chase", "Burst"],               [0, 0, 0, 3, 3, 0, 0, 0, 2], ["Immunity"]),
    hero(56,  "Helcurt",        ["Assassin"],             ["Jungle"],               ["Pickoff"],                 "Physical", "Mid",   ["Burst", "Chase"],               [2, 0, 0, 3, 3, 2, 0, 0, 0]),
    hero(57,  "Hilda",          ["Fighter", "Tank"],      ["Roam", "EXP"],          ["Pickoff"],                 "Physical", "Early", ["Regen", "Charge"],              [1, 2, 2, 1, 2, 2, 0, 0, 1]),
    hero(58,  "Hylos",          ["Tank"],                 ["Roam"],                 ["Teamfight"],               "Magic",    "Mid",   ["Crowd Control", "Regen"],       [3, 3, 2, 1, 0, 2, 1, 0, 0]),
    hero(59,  "Irithel",        ["Marksman"],             ["Gold"],                 ["Teamfight"],               "Physical", "Late",  ["Damage", "Chase"],              [0, 0, 0, 1, 2, 0, 0, 1, 2]),
    hero(60,  "Ixia",           ["Marksman"],             ["Gold"],                 ["Teamfight"],               "Physical", "Late",  ["Damage", "Regen"],              [1, 0, 2, 0, 2, 0, 0, 1, 1]),
    hero(61,  "Jawhead",        ["Fighter"],              ["Roam", "EXP"],          ["Pickoff"],                 "Physical", "Early", ["Charge", "Crowd Control"],      [3, 2, 0, 2, 2, 3, 1, 0, 0]),
    hero(62,  "Johnson",        ["Tank", "Support"],      ["Roam"],                 ["Pickoff", "Teamfight"],    "Magic",    "Mid",   ["Initiator", "Crowd Control"],   [2, 3, 0, 3, 2, 3, 1, 0, 0], ["Global"]),
    hero(63,  "Joy",            ["Assassin"],             ["Jungle"],               ["Pickoff"],                 "Magic",    "Mid",   ["Chase", "Damage"],              [1, 0, 1, 3, 2, 1, 0, 0, 1], ["Immunity"]),
    hero(64,  "Julian",         ["Fighter", "Mage"],      ["Jungle", "EXP"],        ["Teamfight", "Pickoff"],    "Magic",    "Early", ["Burst", "Crowd Control"],       [2, 1, 1, 2, 3, 1, 0, 0, 1]),
    hero(65,  "Kadita",         ["Mage", "Assassin"],     ["Mid", "Roam"],          ["Pickoff", "Teamfight"],    "Magic",    "Mid",   ["Burst", "Initiator"],           [2, 0, 0, 2, 3, 2, 0, 0, 0], ["Immunity"]),
    hero(66,  "Kagura",         ["Mage"],                 ["Mid"],                  ["Pickoff"],                 "Magic",    "Mid",   ["Poke", "Burst"],                [2, 0, 0, 2, 3, 0, 1, 2, 1]),
    hero(67,  "Kaja",           ["Support", "Fighter"],   ["Roam"],                 ["Pickoff"],                 "Magic",    "Mid",   ["Crowd Control", "Charge"],      [3, 2, 0, 2, 1, 3, 1, 0, 0]),
    hero(68,  "Kalea",          ["Support", "Fighter"],   ["Roam", "EXP"],          ["Teamfight"],               "Magic",    "Early", ["Regen", "Crowd Control"],       [2, 2, 2, 1, 1, 2, 1, 0, 0]),
    hero(69,  "Karina",         ["Assassin"],             ["Jungle"],               ["Pickoff"],                 "Magic",    "Mid",   ["Burst", "Finisher"],            [0, 1, 0, 2, 3, 0, 0, 0, 1]),
    hero(70,  "Karrie",         ["Marksman"],             ["Gold"],                 ["Teamfight"],               "Physical", "Late",  ["Damage"],                       [0, 0, 0, 1, 1, 0, 0, 0, 2], ["AntiTank"]),
    hero(71,  "Khaleed",        ["Fighter"],              ["EXP"],                  ["Teamfight"],               "Physical", "Early", ["Damage", "Regen"],              [2, 2, 2, 2, 1, 2, 0, 0, 1]),
    hero(72,  "Khufra",         ["Tank"],                 ["Roam"],                 ["Pickoff", "Teamfight"],    "Physical", "Early", ["Crowd Control", "Initiator"],   [3, 3, 0, 2, 1, 3, 2, 0, 0], ["AntiDash"]),
    hero(73,  "Kimmy",          ["Marksman", "Mage"],     ["Gold", "Mid"],          ["Teamfight"],               "Mixed",    "Mid",   ["Damage", "Poke"],               [0, 0, 0, 1, 1, 0, 0, 2, 2]),
    hero(74,  "Lancelot",       ["Assassin"],             ["Jungle"],               ["Pickoff"],                 "Physical", "Mid",   ["Chase", "Burst"],               [0, 0, 0, 3, 3, 0, 0, 0, 1], ["Immunity"]),
    hero(75,  "Lapu-Lapu",      ["Fighter"],              ["EXP"],                  ["Teamfight"],               "Physical", "Mid",   ["Burst", "Charge"],              [2, 2, 1, 2, 2, 2, 0, 0, 1]),
    hero(76,  "Layla",          ["Marksman"],             ["Gold"],                 ["Teamfight"],               "Physical", "Late",  ["Damage", "Poke"],               [0, 0, 0, 0, 1, 0, 0, 2, 2]),
    hero(77,  "Leomord",        ["Fighter"],              ["Jungle", "EXP"],        ["Teamfight"],               "Physical", "Mid",   ["Chase", "Damage"],              [1, 1, 1, 2, 2, 1, 0, 0, 1]),
    hero(78,  "Lesley",         ["Marksman"],             ["Gold", "Jungle"],       ["Pickoff"],                 "Physical", "Mid",   ["Finisher", "Poke"],             [1, 0, 0, 1, 2, 0, 0, 3, 1]),
    hero(79,  "Ling",           ["Assassin"],             ["Jungle"],               ["Pickoff"],                 "Physical", "Late",  ["Chase", "Finisher"],            [0, 0, 0, 3, 3, 0, 0, 0, 1], ["Immunity"]),
    hero(80,  "Lolita",         ["Tank", "Support"],      ["Roam"],                 ["Teamfight"],               "Physical", "Mid",   ["Guard", "Crowd Control"],       [3, 3, 0, 1, 1, 2, 3, 0, 0], ["Projectile"]),
    hero(81,  "Lukas",          ["Fighter"],              ["EXP", "Jungle"],        ["Teamfight"],               "Physical", "Mid",   ["Regen", "Crowd Control"],       [2, 2, 3, 2, 1, 2, 0, 0, 1]),
    hero(82,  "Lunox",          ["Mage"],                 ["Mid", "Gold"],          ["Teamfight"],               "Magic",    "Late",  ["Burst", "Poke"],                [0, 0, 1, 1, 3, 0, 0, 2, 1], ["Immunity"]),
    hero(83,  "Luo Yi",         ["Mage"],                 ["Mid"],                  ["Teamfight"],               "Magic",    "Mid",   ["Crowd Control", "Poke"],        [3, 0, 0, 2, 1, 2, 0, 2, 2], ["Global"]),
    hero(84,  "Lylia",          ["Mage"],                 ["Mid"],                  ["Teamfight", "Pickoff"],    "Magic",    "Early", ["Poke", "Burst"],                [1, 0, 0, 2, 2, 0, 0, 3, 2]),
    hero(85,  "Martis",         ["Fighter"],              ["EXP", "Jungle"],        ["Teamfight", "Pickoff"],    "Physical", "Early", ["Charge", "Crowd Control"],      [2, 1, 0, 2, 3, 2, 0, 0, 1], ["Immunity"]),
    hero(86,  "Masha",          ["Fighter", "Tank"],      ["EXP"],                  ["Splitpush"],               "Physical", "Mid",   ["Push", "Damage"],               [1, 2, 1, 1, 2, 1, 0, 0, 3], ["AntiTank"]),
    hero(87,  "Mathilda",       ["Support", "Assassin"],  ["Roam"],                 ["Pickoff", "Teamfight"],    "Magic",    "Mid",   ["Guard", "Initiator"],           [1, 1, 1, 3, 1, 2, 2, 1, 0]),
    hero(88,  "Melissa",        ["Marksman"],             ["Gold"],                 ["Teamfight"],               "Physical", "Mid",   ["Damage", "Guard"],              [1, 0, 0, 1, 2, 0, 1, 0, 2]),
    hero(89,  "Minotaur",       ["Tank", "Support"],      ["Roam"],                 ["Teamfight"],               "Physical", "Mid",   ["Crowd Control", "Regen"],       [3, 3, 2, 1, 1, 3, 2, 0, 0]),
    hero(90,  "Minsitthar",     ["Fighter"],              ["EXP", "Roam"],          ["Teamfight"],               "Physical", "Mid",   ["Initiator", "Crowd Control"],   [3, 2, 0, 1, 1, 3, 1, 0, 0], ["AntiDash"]),
    hero(91,  "Miya",           ["Marksman"],             ["Gold"],                 ["Teamfight"],               "Physical", "Late",  ["Damage"],                       [1, 0, 0, 1, 1, 0, 0, 0, 3]),
    hero(92,  "Moskov",         ["Marksman"],             ["Gold"],                 ["Teamfight"],               "Physical", "Late",  ["Damage", "Chase"],              [1, 0, 1, 1, 2, 0, 0, 1, 2]),
    hero(93,  "Nana",           ["Mage"],                 ["Mid", "Roam"],          ["Teamfight"],               "Magic",    "Early", ["Poke", "Crowd Control"],        [2, 0, 0, 0, 2, 0, 2, 2, 1]),
    hero(94,  "Natalia",        ["Assassin"],             ["Roam", "Jungle"],       ["Pickoff"],                 "Physical", "Early", ["Burst", "Chase"],               [1, 0, 0, 2, 2, 1, 0, 0, 1]),
    hero(95,  "Natan",          ["Marksman"],             ["Gold"],                 ["Teamfight"],               "Magic",    "Late",  ["Damage"],                       [1, 0, 1, 1, 2, 0, 0, 1, 1]),
    hero(96,  "Nolan",          ["Assassin"],             ["Jungle"],               ["Pickoff"],                 "Physical", "Mid",   ["Burst", "Chase"],               [0, 0, 0, 3, 3, 0, 0, 0, 1]),
    hero(97,  "Novaria",        ["Mage"],                 ["Mid", "Roam"],          ["Pickoff"],                 "Magic",    "Mid",   ["Poke", "Burst"],                [0, 0, 0, 1, 3, 0, 0, 3, 1]),
    hero(98,  "Odette",         ["Mage"],                 ["Mid"],                  ["Teamfight"],               "Magic",    "Mid",   ["Burst", "Crowd Control"],       [2, 0, 0, 1, 3, 1, 0, 1, 1]),
    hero(99,  "Paquito",        ["Fighter"],              ["EXP"],                  ["Pickoff", "Teamfight"],    "Physical", "Early", ["Burst", "Chase"],               [2, 1, 1, 2, 3, 2, 0, 0, 1]),
    hero(100, "Pharsa",         ["Mage"],                 ["Mid"],                  ["Teamfight"],               "Magic",    "Mid",   ["Poke", "Burst"],                [1, 0, 0, 2, 2, 0, 0, 3, 2]),
    hero(101, "Phoveus",        ["Fighter"],              ["EXP"],                  ["Teamfight"],               "Magic",    "Mid",   ["Burst", "Damage"],              [1, 2, 1, 2, 2, 1, 1, 0, 1], ["AntiDash"]),
    // Revamped in patch 2.2.23 (2026-11-11): rides Kupa (mobility + shield), airborne in Alpha Wolf form, traps immobilize
    hero(102, "Popol and Kupa", ["Marksman"],             ["Gold"],                 ["Pickoff", "Splitpush"],    "Physical", "Early", ["Push", "Crowd Control"],        [3, 0, 1, 2, 1, 1, 2, 1, 3], [], true),
    hero(103, "Rafaela",        ["Support"],              ["Roam"],                 ["Teamfight"],               "Magic",    "Mid",   ["Regen", "Guard"],               [1, 0, 2, 1, 0, 0, 2, 1, 0]),
    hero(104, "Roger",          ["Fighter", "Marksman"],  ["Jungle"],               ["Pickoff"],                 "Physical", "Mid",   ["Chase", "Finisher"],            [1, 1, 1, 2, 3, 0, 0, 0, 1]),
    hero(105, "Ruby",           ["Fighter", "Tank"],      ["EXP", "Roam"],          ["Teamfight"],               "Physical", "Mid",   ["Crowd Control", "Regen"],       [3, 2, 3, 2, 1, 2, 1, 0, 0]),
    hero(106, "Saber",          ["Assassin"],             ["Roam", "Jungle"],       ["Pickoff"],                 "Physical", "Early", ["Chase", "Burst"],               [2, 0, 0, 2, 3, 2, 0, 0, 0]),
    hero(107, "Selena",         ["Assassin", "Mage"],     ["Roam", "Mid"],          ["Pickoff"],                 "Magic",    "Early", ["Crowd Control", "Burst"],       [2, 0, 0, 2, 3, 2, 0, 1, 0]),
    hero(108, "Silvanna",       ["Fighter"],              ["EXP", "Roam"],          ["Pickoff", "Teamfight"],    "Magic",    "Mid",   ["Crowd Control", "Charge"],      [3, 2, 1, 2, 2, 3, 0, 0, 0]),
    hero(109, "Sun",            ["Fighter"],              ["EXP", "Jungle"],        ["Splitpush"],               "Physical", "Late",  ["Damage", "Push"],               [0, 1, 1, 1, 1, 0, 0, 0, 3]),
    hero(110, "Suyou",          ["Assassin", "Fighter"],  ["Jungle", "EXP"],        ["Pickoff"],                 "Physical", "Mid",   ["Chase", "Burst"],               [1, 1, 1, 3, 3, 1, 0, 0, 1]),
    hero(111, "Terizla",        ["Fighter"],              ["EXP"],                  ["Teamfight"],               "Physical", "Mid",   ["Crowd Control", "Damage"],      [3, 2, 1, 0, 2, 2, 1, 0, 1]),
    hero(112, "Thamuz",         ["Fighter"],              ["EXP", "Jungle"],        ["Teamfight", "Splitpush"],  "Physical", "Mid",   ["Charge", "Regen"],              [1, 2, 2, 2, 1, 2, 0, 0, 2], ["AntiTank"]),
    hero(113, "Tigreal",        ["Tank"],                 ["Roam"],                 ["Teamfight"],               "Physical", "Mid",   ["Crowd Control", "Initiator"],   [3, 3, 0, 1, 0, 3, 2, 0, 0]),
    hero(114, "Uranus",         ["Tank"],                 ["EXP"],                  ["Splitpush", "Teamfight"],  "Magic",    "Late",  ["Regen", "Push"],                [1, 3, 3, 1, 0, 1, 0, 0, 2]),
    hero(115, "Vale",           ["Mage"],                 ["Mid"],                  ["Teamfight"],               "Magic",    "Mid",   ["Burst", "Crowd Control"],       [3, 0, 0, 0, 3, 1, 1, 1, 1]),
    hero(116, "Valentina",      ["Mage"],                 ["Mid"],                  ["Teamfight", "Pickoff"],    "Magic",    "Mid",   ["Burst", "Regen"],               [1, 0, 2, 1, 2, 1, 0, 1, 1]),
    hero(117, "Valir",          ["Mage"],                 ["Mid", "Roam"],          ["Teamfight"],               "Magic",    "Early", ["Poke", "Crowd Control"],        [2, 1, 0, 1, 1, 0, 3, 2, 2]),
    hero(118, "Vexana",         ["Mage"],                 ["Mid"],                  ["Teamfight"],               "Magic",    "Mid",   ["Burst", "Crowd Control"],       [2, 0, 0, 0, 3, 0, 1, 2, 1]),
    hero(119, "Wanwan",         ["Marksman"],             ["Gold"],                 ["Pickoff"],                 "Physical", "Late",  ["Chase", "Finisher"],            [0, 0, 0, 3, 2, 0, 0, 0, 1], ["Immunity"]),
    hero(120, "X.Borg",         ["Fighter"],              ["EXP", "Jungle"],        ["Teamfight"],               "Physical", "Early", ["Damage", "Poke"],               [1, 2, 1, 1, 2, 1, 0, 1, 1]),
    hero(121, "Xavier",         ["Mage"],                 ["Mid"],                  ["Teamfight"],               "Magic",    "Late",  ["Poke", "Crowd Control"],        [1, 0, 0, 1, 2, 0, 0, 3, 2]),
    hero(122, "Yi Sun-shin",    ["Assassin", "Marksman"], ["Jungle", "Gold"],       ["Pickoff"],                 "Physical", "Late",  ["Burst", "Poke"],                [0, 0, 0, 1, 2, 0, 0, 2, 1], ["Global"]),
    hero(123, "Yin",            ["Fighter"],              ["Jungle", "EXP"],        ["Pickoff"],                 "Physical", "Mid",   ["Burst", "Crowd Control"],       [2, 1, 1, 1, 3, 2, 0, 0, 0]),
    hero(124, "Yu Zhong",       ["Fighter"],              ["EXP"],                  ["Teamfight"],               "Physical", "Mid",   ["Regen", "Charge"],              [2, 2, 3, 2, 2, 2, 0, 0, 1]),
    hero(125, "Yve",            ["Mage"],                 ["Mid"],                  ["Teamfight"],               "Magic",    "Mid",   ["Poke", "Crowd Control"],        [2, 0, 0, 0, 2, 1, 1, 3, 1]),
    hero(126, "Zetian",         ["Mage"],                 ["Mid"],                  ["Teamfight"],               "Magic",    "Mid",   ["Poke", "Damage"],               [2, 0, 0, 0, 2, 0, 0, 2, 2]),
    hero(127, "Zhask",          ["Mage"],                 ["Mid"],                  ["Splitpush", "Teamfight"],  "Magic",    "Late",  ["Push", "Damage"],               [1, 0, 0, 0, 2, 0, 0, 2, 3]),
    hero(128, "Zhuxin",         ["Mage"],                 ["Mid"],                  ["Teamfight"],               "Magic",    "Mid",   ["Crowd Control", "Damage"],      [3, 1, 1, 1, 2, 2, 1, 0, 1]),
    hero(129, "Zilong",         ["Fighter"],              ["EXP"],                  ["Splitpush"],               "Physical", "Late",  ["Chase", "Damage"],              [0, 1, 1, 2, 2, 0, 0, 0, 3]),

    // ---- Newer heroes (role + damage type checked on the official website) ----
    hero(130, "Obsidia",        ["Marksman"],             ["Gold"],                 ["Teamfight", "Pickoff"],    "Physical", "Late",  ["Damage", "Finisher"],           [0, 0, 0, 2, 2, 0, 0, 1, 2], [], true),
    hero(131, "Sora",           ["Fighter", "Assassin"],  ["EXP", "Jungle"],        ["Teamfight", "Pickoff"],    "Physical", "Mid",   ["Chase", "Crowd Control"],       [2, 2, 1, 3, 2, 2, 0, 1, 1], [], true),
    hero(132, "Marcel",         ["Support"],              ["Roam"],                 ["Teamfight"],               "Physical", "Mid",   ["Crowd Control", "Guard"],       [3, 2, 1, 2, 0, 2, 2, 0, 0], [], true),
    hero(133, "Hirara",         ["Assassin"],             ["Jungle"],               ["Pickoff"],                 "Physical", "Mid",   ["Burst", "Crowd Control"],       [1, 0, 0, 3, 3, 1, 0, 0, 0], [], true),
    // ---- Added automatically from the official hero list (ratings are estimates) ----
    hero(134, "Dori", ["Mage"], ["Mid"], ["Teamfight"], "Magic", "Mid", ["Poke", "Control"], [2, 1, 0, 1, 3, 1, 0, 3, 1], [], true)
  ];

  // Quick lookup: MLBB.heroById[5] -> Alpha
  const byId = {};
  HEROES.forEach(function (h) { byId[h.id] = h; });

  MLBB.heroes = HEROES;
  MLBB.heroById = byId;
  MLBB.STAT_NAMES = STAT_NAMES;
  MLBB.LANES = ["EXP", "Jungle", "Mid", "Gold", "Roam"];
  MLBB.ROLES = ["Tank", "Fighter", "Assassin", "Mage", "Marksman", "Support"];
  MLBB.PLAYSTYLES = ["Teamfight", "Pickoff", "Splitpush"];
})();
