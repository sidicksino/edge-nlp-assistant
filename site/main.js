// SINO Edge landing page: point the buttons at the newest installers and show the
// visitor's computer first. Works without this script too (links fall back to GitHub).
const REPO = "sidicksino/edge-nlp-assistant";
const LATEST = `https://github.com/${REPO}/releases/latest/download`;
const FILES = {
  mac: { file: "SINO-Edge-macOS-arm64.dmg", label: "Download for Mac", sub: "Apple Silicon · .dmg" },
  windows: { file: "SINO-Edge-Windows-x64-setup.exe", label: "Download for Windows", sub: "Windows 10 / 11 · .exe" },
};

function detectOS() {
  const p = (navigator.userAgentData?.platform || navigator.platform || navigator.userAgent).toLowerCase();
  if (p.includes("win")) return "windows";
  return "mac"; // macOS, and the default for everything else (Linux is not supported yet)
}

function fill(id, os, size) {
  const a = document.getElementById(id);
  const f = FILES[os];
  a.dataset.os = os;
  a.href = `${LATEST}/${f.file}`;
  a.setAttribute("download", f.file);
  document.getElementById(`${id}-label`).textContent = f.label;
  document.getElementById(`${id}-sub`).textContent = size ? `${f.sub} · ${size}` : f.sub;
}

const first = detectOS();
const second = first === "mac" ? "windows" : "mac";
fill("dl-primary", first);
fill("dl-secondary", second);
document.getElementById("releases-link").href = `https://github.com/${REPO}/releases`;

// Newest version number and installer sizes (public GitHub API, no sign-in).
fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: "application/vnd.github+json" } })
  .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
  .then((release) => {
    document.getElementById("version").textContent = release.tag_name.replace(/^v/, "");
    const size = (os) => {
      const asset = release.assets.find((x) => x.name === FILES[os].file);
      return asset ? `${Math.round(asset.size / 1e6)} MB` : null;
    };
    fill("dl-primary", first, size(first));
    fill("dl-secondary", second, size(second));
  })
  .catch(() => {}); // no release yet or offline: keep the defaults

// "Opening it the first time" tabs, starting on the visitor's system.
const tabs = document.querySelectorAll("[data-tab]");
function showTab(name) {
  tabs.forEach((t) => t.setAttribute("aria-selected", String(t.dataset.tab === name)));
  document.querySelectorAll("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== name));
}
tabs.forEach((t) => t.addEventListener("click", () => showTab(t.dataset.tab)));
showTab(first);
