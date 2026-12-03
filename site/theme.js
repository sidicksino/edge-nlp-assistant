// Runs before the page is drawn: apply the saved theme (light by default) so there is no flash.
(function () {
  var saved = null;
  try { saved = localStorage.getItem("sino-site-theme"); } catch (e) {}
  document.documentElement.setAttribute("data-theme", saved === "dark" ? "dark" : "light");
})();
