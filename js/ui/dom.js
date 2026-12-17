/* =====================================================================
   UI HELPERS  (js/ui/dom.js)
   Small functions shared by all the UI files.
   ===================================================================== */

window.MLBB = window.MLBB || {};

(function () {
  // Settings you can change
  const CONFIG = {
    // Portraits live in images/heroes/ named like "gusion.png", "yi-sun-shin.png".
    // Download them with tools\fetch-hero-images.ps1. Set to false to show letter tiles.
    // If an image is missing, the letter tile underneath is shown instead.
    useHeroImages: true,
    imageExtension: ".png"
  };

  // Colours for each role (used for the portrait tiles)
  const ROLE_COLORS = {
    Tank: ["#3a6ea5", "#1c3557"],
    Fighter: ["#c4632d", "#5a2a12"],
    Assassin: ["#8e44ad", "#3d1450"],
    Mage: ["#d04a9a", "#4f1740"],
    Marksman: ["#d4a017", "#5c4300"],
    Support: ["#1fa59a", "#0b4a44"]
  };

  // Protects against HTML injection when showing text typed by users
  function escapeHtml(text) {
    return String(text == null ? "" : text)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  // "Yi Sun-shin" -> "yi-sun-shin" (used for image file names)
  function slug(name) {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  }

  // "Popol and Kupa" -> "PK",  "Gusion" -> "GU"
  function initials(name) {
    const words = name.replace(/[^A-Za-z ]/g, " ").split(" ").filter(Boolean)
      .filter(function (w) { return w.toLowerCase() !== "and"; });
    if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
    return name.replace(/[^A-Za-z]/g, "").slice(0, 2).toUpperCase();
  }

  /* HTML for a hero portrait. size: "sm" | "md" | "lg"                 */
  function avatar(hero, size) {
    if (!hero) return '<div class="avatar avatar-' + (size || "md") + ' avatar-empty"></div>';
    const c = ROLE_COLORS[hero.roles[0]] || ["#555", "#222"];
    const style = "background: linear-gradient(135deg," + c[0] + "," + c[1] + ")";
    const img = CONFIG.useHeroImages
      ? '<img src="images/heroes/' + slug(hero.name) + CONFIG.imageExtension + '" alt="" loading="lazy" decoding="async" onerror="this.remove()">'
      : "";
    return '<div class="avatar avatar-' + (size || "md") + '" style="' + style + '" title="' + escapeHtml(hero.name) + '">' +
      '<span>' + initials(hero.name) + "</span>" + img + "</div>";
  }

  function scoreBadge(result) {
    if (!result) return "";
    return '<span class="score score-' + result.color + '">' + result.total + "</span>";
  }

  /* Team data choice (Team Mode): pro player games + the team's matches,
     or ONLY the team's own training / scrim matches.
     name = radio group name, usePro = current choice.               */
  function teamDataChoice(name, usePro, label) {
    function opt(value, checked, title, text) {
      return '<label class="data-choice-opt' + (checked ? " active" : "") + '"><input type="radio" name="' + name + '" value="' + value + '"' +
        (checked ? " checked" : "") + "><span><b>" + title + '</b><small class="muted">' + text + "</small></span></label>";
    }
    return '<div class="data-choice"><span class="small"><b>' + (label || "Should suggestions also use pro player data?") + "</b></span>" +
      '<div class="data-choice-opts">' +
        opt("pro", usePro !== false, "🏆 Yes: pro players + our matches", "Pro games plus your scrims. Good when you have few matches yet.") +
        opt("team", usePro === false, "🔒 No: our matches only", "Everything comes ONLY from your training camp / scrim matches.") +
      "</div></div>";
  }

  MLBB.ui = {
    teamDataChoice: teamDataChoice,
    CONFIG: CONFIG,
    escapeHtml: escapeHtml,
    slug: slug,
    initials: initials,
    avatar: avatar,
    scoreBadge: scoreBadge
  };
})();
