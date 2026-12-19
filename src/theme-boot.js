/* theme-boot.js - stamps the stored theme before first paint to avoid a
 * light-to-dark flash. Loaded as a blocking script in <head>; the app applies
 * the theme properly on boot.
 */
(function () {
  try {
    const s = JSON.parse(localStorage.getItem("mtt.v1") || "{}");
    let t = s && s.settings && s.settings.theme;
    if (t === "system" || !t) {
      t = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    document.documentElement.setAttribute("data-theme", t);
  } catch { /* first run / storage blocked - app applies theme on boot */ }
})();
