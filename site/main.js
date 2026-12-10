// SINO Edge landing page. The page works without this script (links point to the
// newest installers); the script adds OS detection, live version info and motion.
document.documentElement.classList.add("js");

const REPO = "sidicksino/edge-nlp-assistant";
const LATEST = `https://github.com/${REPO}/releases/latest/download`;
const OS = {
  mac: { file: "SINO-Edge-macOS-arm64.dmg", label: "Download for Mac", sub: "Apple Silicon", icon: "mac" },
  windows: { file: "SINO-Edge-Windows-x64-setup.exe", label: "Download for Windows", sub: "Windows 10 / 11", icon: "win" },
};

// ---------- Light / dark theme (light is the default; see theme.js) ----------
const root = document.documentElement;
const theme = () => (root.dataset.theme === "dark" ? "dark" : "light");
const shot = (name, t = theme()) => `/assets/screens/${name}${t === "light" ? "-light" : ""}.webp`;

function applyTheme() {
  const t = theme();
  const other = t === "light" ? "dark" : "light";
  document.querySelectorAll("img[data-screen]").forEach((img) => (img.src = shot(img.dataset.screen, t)));
  document.querySelectorAll("img[data-screen-opposite]").forEach((img) => (img.src = shot(img.dataset.screenOpposite, other)));
  const title = document.getElementById("theme-tile-title");
  if (title) title.textContent = t === "light" ? "Dark mode too" : "Light mode too";
  const btn = document.getElementById("theme-btn");
  btn.setAttribute("aria-label", t === "light" ? "Switch to dark mode" : "Switch to light mode");
  document.querySelector('meta[name="theme-color"]').content = t === "light" ? "#f7f7f9" : "#08090b";
}
document.getElementById("theme-btn").addEventListener("click", () => {
  root.classList.add("theming");
  root.dataset.theme = theme() === "light" ? "dark" : "light";
  try { localStorage.setItem("sino-site-theme", root.dataset.theme); } catch (e) {}
  applyTheme();
  setTimeout(() => root.classList.remove("theming"), 350);
});
applyTheme();

// ---------- Download buttons: visitor's system first ----------
const platform = (navigator.userAgentData?.platform || navigator.platform || navigator.userAgent).toLowerCase();
const first = platform.includes("win") ? "windows" : "mac";
const second = first === "mac" ? "windows" : "mac";
const sizes = {};

function paint() {
  const slots = { primary: first, secondary: second, mac: "mac", windows: "windows" };
  document.querySelectorAll("a.dl").forEach((a) => {
    const os = slots[a.dataset.slot];
    const o = OS[os];
    a.href = `${LATEST}/${o.file}`;
    a.setAttribute("download", o.file);
    if (a.dataset.slot === "primary" || a.dataset.slot === "secondary") {
      a.querySelector(".os-icon").className = `os-icon ${o.icon}`;
      a.querySelector("b").textContent = o.label;
      a.querySelector("small").textContent = sizes[os] ? `${o.sub} · ${sizes[os]}` : o.sub;
    }
    if (a.classList.contains("dl-card")) a.classList.toggle("suggested", os === first);
  });
  document.querySelectorAll(".size").forEach((s) => (s.textContent = sizes[s.dataset.os] ? `· ${sizes[s.dataset.os]}` : ""));
}
paint();

// Newest version and installer sizes (public GitHub API; keeps the defaults if unavailable).
fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: "application/vnd.github+json" } })
  .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
  .then((rel) => {
    document.querySelectorAll(".version").forEach((v) => (v.textContent = rel.tag_name.replace(/^v/, "")));
    for (const [os, o] of Object.entries(OS)) {
      const asset = rel.assets.find((x) => x.name === o.file);
      if (asset) sizes[os] = `${Math.round(asset.size / 1e6)} MB`;
    }
    paint();
  })
  .catch(() => {});

// ---------- Nav background after scrolling ----------
const nav = document.getElementById("nav");
const onScroll = () => nav.classList.toggle("scrolled", window.scrollY > 10);
addEventListener("scroll", onScroll, { passive: true });
onScroll();

// ---------- Scroll reveal + number count-up ----------
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
function countUp(el) {
  const end = Number(el.dataset.count);
  const prefix = el.dataset.prefix || "";
  const suffix = el.dataset.suffix || "";
  if (reduced || !end) return;
  const t0 = performance.now();
  const step = (t) => {
    const p = Math.min(1, (t - t0) / 1200);
    el.textContent = `${prefix}${Math.round(end * (1 - Math.pow(1 - p, 3)))}${suffix}`;
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
const io = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add("in");
      e.target.querySelectorAll?.("[data-count]").forEach(countUp);
      io.unobserve(e.target);
    }
  },
  { threshold: 0.15, rootMargin: "0px 0px -40px 0px" },
);
document.querySelectorAll(".reveal").forEach((el, i) => {
  el.style.transitionDelay = el.closest(".hero-copy, .numbers, .steps") ? `${(i % 4) * 80}ms` : "0ms";
  io.observe(el);
});

// ---------- Chart bars (How it works page): sizes from data attributes ----------
document.querySelectorAll("[data-w]").forEach((el) => el.style.setProperty("--w", `${el.dataset.w}%`));
document.querySelectorAll("[data-h]").forEach((el) => el.style.setProperty("--h", `${el.dataset.h}%`));

// ---------- Tour: click or auto-play through the screens ----------
const tabs = [...document.querySelectorAll(".tour-tabs [data-shot]")];
const tour = document.querySelector(".tour");
const img = document.getElementById("tour-img");
const title = document.getElementById("tour-title");
let current = 0;
let timer = null;
let userPicked = false;

function show(i) {
  current = i;
  const tab = tabs[i];
  tabs.forEach((t) => {
    t.setAttribute("aria-selected", String(t === tab));
    t.classList.remove("playing");
  });
  img.classList.add("fading");
  const next = new Image();
  next.src = shot(tab.dataset.shot);
  next.onload = () => {
    img.dataset.screen = tab.dataset.shot; // so a theme change keeps the same screen
    img.src = next.src;
    img.alt = `${tab.querySelector("b").textContent} screen`;
    title.textContent = tab.querySelector("b").textContent;
    img.classList.remove("fading");
  };
  if (!userPicked && !reduced) {
    void tab.offsetWidth; // restart the progress bar
    tab.classList.add("playing");
  }
}
function autoplay() {
  clearInterval(timer);
  if (userPicked || reduced) return;
  tabs[current].classList.add("playing");
  timer = setInterval(() => show((current + 1) % tabs.length), 6000);
}
tabs.forEach((t, i) =>
  t.addEventListener("click", () => {
    userPicked = true;
    clearInterval(timer);
    show(i);
  }),
);
// Start auto-play only when the tour is on screen.
if (tour) new IntersectionObserver(([e]) => (e.isIntersecting ? autoplay() : clearInterval(timer)), { threshold: 0.3 }).observe(tour);
// Preload the other screenshots once the page is idle.
(window.requestIdleCallback || setTimeout)(() => tabs.forEach((t) => (new Image().src = shot(t.dataset.shot))));

// ---------- Tiles: soft light that follows the pointer ----------
document.querySelectorAll(".tile").forEach((tile) =>
  tile.addEventListener("pointermove", (e) => {
    const r = tile.getBoundingClientRect();
    tile.style.setProperty("--mx", `${e.clientX - r.left}px`);
    tile.style.setProperty("--my", `${e.clientY - r.top}px`);
  }),
);
