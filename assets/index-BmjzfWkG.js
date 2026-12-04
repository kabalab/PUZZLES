const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./kings-CUm2hRX1.js","./tutorialScreen-Bhuley7U.js","./tutorialScreen-CsGgK9Vk.css","./kings-CglNpY8T.css","./inkflow-CnKQU4mS.js","./mountGame-DNGAtQ-w.js","./inkflow-Ccjcdq4t.css","./fields-B1_NDy9c.js","./fields-ad7wpdm8.css","./loopyRiver-DIop_e4U.js","./loopyRiver-Cv8HjZOc.css","./mambo-CsmIRI1N.js","./mambo-Boc5dkAq.css","./atoms-DRMEg_zo.js","./atoms-BDzhaVIX.css"])))=>i.map(i=>d[i]);
(function polyfill() {
  const relList = document.createElement("link").relList;
  if (relList && relList.supports && relList.supports("modulepreload")) return;
  for (const link of document.querySelectorAll('link[rel="modulepreload"]')) processPreload(link);
  new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type !== "childList") continue;
      for (const node of mutation.addedNodes) if (node.tagName === "LINK" && node.rel === "modulepreload") processPreload(node);
    }
  }).observe(document, {
    childList: true,
    subtree: true
  });
  function getFetchOpts(link) {
    const fetchOpts = {};
    if (link.integrity) fetchOpts.integrity = link.integrity;
    if (link.referrerPolicy) fetchOpts.referrerPolicy = link.referrerPolicy;
    if (link.crossOrigin === "use-credentials") fetchOpts.credentials = "include";
    else if (link.crossOrigin === "anonymous") fetchOpts.credentials = "omit";
    else fetchOpts.credentials = "same-origin";
    return fetchOpts;
  }
  function processPreload(link) {
    if (link.ep) return;
    link.ep = true;
    const fetchOpts = getFetchOpts(link);
    fetch(link.href, fetchOpts);
  }
})();
const THEME_COLORS = {
  dark: {
    background: "#0E1014",
    surface: "#171A21",
    surface2: "#232834",
    text: "#F2F4F8",
    textDim: "#9BA3B2",
    accent: "#F2C14E",
    onAccent: "#14110A",
    danger: "#FF6B6B",
    good: "#5BD39C",
    border: "#06070A",
    cellLine: "rgba(0,0,0,0.30)",
    hairline: "rgba(242,244,248,0.08)",
    hairlineStrong: "rgba(242,244,248,0.12)",
    accentGlow: "rgba(242,193,78,0.30)",
    onAccentFaint: "rgba(20,17,10,0.25)",
    switchOff: "rgba(242,244,248,0.24)",
    grab: "rgba(242,244,248,0.24)",
    scrim: "rgba(14,16,20,0.62)"
  },
  light: {
    background: "#F4F5F8",
    surface: "#FFFFFF",
    surface2: "#E8EBF1",
    text: "#12141A",
    textDim: "#545C6B",
    accent: "#E4AA1F",
    onAccent: "#1B1405",
    danger: "#C62828",
    good: "#12805A",
    border: "#14161C",
    cellLine: "rgba(20,22,28,0.22)",
    hairline: "rgba(18,20,26,0.09)",
    hairlineStrong: "rgba(18,20,26,0.13)",
    accentGlow: "rgba(228,170,31,0.32)",
    onAccentFaint: "rgba(27,20,5,0.25)",
    switchOff: "rgba(18,20,26,0.20)",
    grab: "rgba(18,20,26,0.22)",
    scrim: "rgba(244,245,248,0.66)"
  }
};
const themeExtensions = [];
function registerThemeExtension(extension) {
  if (!themeExtensions.includes(extension)) themeExtensions.push(extension);
}
function baseCssVariables(theme) {
  const colors = THEME_COLORS[theme];
  return {
    "--bg": colors.background,
    "--surface": colors.surface,
    "--surface-2": colors.surface2,
    "--text": colors.text,
    "--text-dim": colors.textDim,
    "--accent": colors.accent,
    "--on-accent": colors.onAccent,
    "--danger": colors.danger,
    "--good": colors.good,
    "--region-border": colors.border,
    "--cell-line": colors.cellLine,
    "--hairline": colors.hairline,
    "--hairline-strong": colors.hairlineStrong,
    "--accent-glow": colors.accentGlow,
    "--on-accent-faint": colors.onAccentFaint,
    "--switch-off": colors.switchOff,
    "--grab": colors.grab,
    "--scrim": colors.scrim
  };
}
function cssVariablesFor(theme) {
  const variables = baseCssVariables(theme);
  for (const extension of themeExtensions) Object.assign(variables, extension(theme));
  return variables;
}
function applyTheme(theme) {
  const root2 = document.documentElement;
  root2.dataset.theme = theme;
  root2.style.colorScheme = theme;
  for (const [name, value] of Object.entries(cssVariablesFor(theme))) root2.style.setProperty(name, value);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLORS[theme].background);
}
const THEME_STORAGE_KEY = "puzzles.theme";
const LEGACY_THEME_STORAGE_KEY = "kings.theme";
function readStoredTheme() {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === "light" || stored === "dark") return stored;
    if (localStorage.getItem(LEGACY_THEME_STORAGE_KEY) === "light") return "light";
  } catch {
  }
  return "dark";
}
function writeStoredTheme(theme) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
    if (theme === "light") localStorage.setItem(LEGACY_THEME_STORAGE_KEY, "light");
    else localStorage.removeItem(LEGACY_THEME_STORAGE_KEY);
  } catch {
  }
}
const listeners = /* @__PURE__ */ new Set();
let currentTheme = "dark";
const siteTheme = {
  init() {
    currentTheme = readStoredTheme();
    applyTheme(currentTheme);
  },
  get() {
    return currentTheme;
  },
  set(theme) {
    if (theme === currentTheme) return;
    currentTheme = theme;
    writeStoredTheme(theme);
    applyTheme(theme);
    for (const listener of Array.from(listeners)) listener(theme);
  },
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }
};
function createElement(tag, props, ...children) {
  const element = document.createElement(tag);
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value === void 0 || value === null || value === false) continue;
      if (key === "class") element.className = String(value);
      else if (key === "html") element.innerHTML = String(value);
      else if (key === "style" && typeof value === "object") Object.assign(element.style, value);
      else if (key.startsWith("on") && typeof value === "function") {
        element.addEventListener(key.slice(2).toLowerCase(), value);
      } else element.setAttribute(key, value === true ? "" : String(value));
    }
  }
  for (const child of children) {
    if (child === null || child === void 0 || child === false) continue;
    element.append(typeof child === "number" ? String(child) : child);
  }
  return element;
}
const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);
function hashString(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 2246822507);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 3266489909);
  hash ^= hash >>> 16;
  return hash >>> 0;
}
function mixSeed(...parts) {
  return hashString(parts.join("|"));
}
const DAILY_DIFFICULTIES = ["easy", "medium", "hard", "expert"];
const GENERATOR_VERSION = {
  kings: 1,
  inkflow: 2,
  fields: 1,
  loopyriver: 1,
  mambo: 1,
  atoms: 4
};
const padTwoDigits = (value) => String(value).padStart(2, "0");
function dateKey(date = /* @__PURE__ */ new Date()) {
  return `${date.getFullYear()}-${padTwoDigits(date.getMonth() + 1)}-${padTwoDigits(date.getDate())}`;
}
function isDateKey(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}
function shiftDate(key, dayOffset) {
  const [year, month, day] = key.split("-").map(Number);
  return dateKey(new Date(year, month - 1, day + dayOffset));
}
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function formatDate(key) {
  const [year, month, day] = key.split("-").map(Number);
  return `${MONTH_NAMES[month - 1]} ${day}, ${year}`;
}
function dailySeed(game, difficulty, date, variant = "") {
  const version = GENERATOR_VERSION[game] ?? 1;
  return mixSeed("daily", game, `v${version}`, variant, difficulty, date);
}
const dailyKey = (date, difficulty, variant = "") => variant ? `${date}|${difficulty}|${variant}` : `${date}|${difficulty}`;
function peekDailyProgress(storageKey, date = dateKey(), total = DAILY_DIFFICULTIES.length) {
  try {
    const savedText = localStorage.getItem(storageKey);
    if (!savedText) return { done: 0, playing: 0, total };
    const saveDocument = JSON.parse(savedText);
    let done = 0;
    let playing = 0;
    for (const entry of Object.values(saveDocument.dailies ?? {})) {
      if (!entry || entry.date !== date) continue;
      if (entry.status === "done") done++;
      else if (entry.status === "playing") playing++;
    }
    return { done, playing, total };
  } catch {
    return { done: 0, playing: 0, total };
  }
}
function createSegmentedControl(label, options, initial, onChange) {
  const thumb = createElement("div", { class: "thumb" });
  const buttons = [];
  const element = createElement("div", { class: "segmented", role: "radiogroup", "aria-label": label }, thumb);
  element.style.setProperty("--count", String(options.length));
  const setValue = (value) => {
    const index = Math.max(0, options.findIndex((option) => option.value === value));
    element.style.setProperty("--i", String(index));
    buttons.forEach((button, i) => button.setAttribute("aria-checked", i === index ? "true" : "false"));
  };
  for (const option of options) {
    const button = createElement(
      "button",
      {
        type: "button",
        role: "radio",
        "data-value": option.value,
        "aria-checked": "false",
        onClick: () => {
          setValue(option.value);
          onChange(option.value);
        }
      },
      option.label
    );
    buttons.push(button);
    element.append(button);
  }
  setValue(initial);
  return { element, setValue };
}
function createSwitchRow(name, description, initial, onChange) {
  let isOn = initial;
  const switchButton = createElement("button", { type: "button", role: "switch", class: "switch", "aria-checked": String(isOn), "aria-label": name });
  switchButton.addEventListener("click", () => {
    isOn = !isOn;
    switchButton.setAttribute("aria-checked", String(isOn));
    onChange(isOn);
  });
  const element = createElement(
    "div",
    { class: "row" },
    createElement("div", null, createElement("div", { class: "name" }, name), createElement("div", { class: "desc" }, description)),
    switchButton
  );
  return {
    element,
    setOn(value) {
      isOn = value;
      switchButton.setAttribute("aria-checked", String(isOn));
    }
  };
}
function guardTapThrough(element, quietMs = 450) {
  const shownAt = performance.now();
  let pressedInside = false;
  element.addEventListener(
    "pointerdown",
    () => {
      pressedInside = performance.now() - shownAt >= quietMs;
    },
    true
  );
  element.addEventListener(
    "click",
    (event) => {
      const fromKeyboard = event.detail === 0;
      const allowed = performance.now() - shownAt >= quietMs && (fromKeyboard || pressedInside);
      pressedInside = false;
      if (allowed) return;
      event.stopPropagation();
      event.preventDefault();
    },
    true
  );
}
function openSheet(host, content, onClose) {
  const backdrop = createElement("div", { class: "backdrop" });
  const sheet = createElement("div", { class: "sheet", role: "dialog", "aria-modal": "true" }, createElement("div", { class: "grab" }), ...content);
  const layer = createElement("div", { class: "layer" }, backdrop, sheet);
  host.append(layer);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener("keydown", onKeyDown);
    layer.classList.remove("open");
    setTimeout(() => layer.remove(), 320);
    onClose?.();
  };
  const onKeyDown = (event) => {
    if (event.key === "Escape") close();
  };
  document.addEventListener("keydown", onKeyDown);
  backdrop.addEventListener("click", close);
  requestAnimationFrame(() => requestAnimationFrame(() => layer.classList.add("open")));
  return { close };
}
function confirmSheet(host, options) {
  return new Promise((resolve) => {
    let answered = false;
    const answer = (value) => {
      if (answered) return;
      answered = true;
      resolve(value);
      handle.close();
    };
    const handle = openSheet(
      host,
      [
        createElement("h2", null, options.title),
        createElement("p", null, options.body),
        createElement(
          "div",
          { class: "stack" },
          createElement("button", { type: "button", class: options.danger ? "btn-danger" : "btn-primary", onClick: () => answer(true) }, options.confirmLabel),
          createElement("button", { type: "button", class: "btn-quiet", onClick: () => answer(false) }, options.cancelLabel ?? "Cancel")
        )
      ],
      () => {
        if (!answered) {
          answered = true;
          resolve(false);
        }
      }
    );
  });
}
const icon = (body) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const ICONS = {
  hint: icon('<path d="M9.2 18h5.6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.7 10.7c.7.6 1.1 1.4 1.1 2.3v.1h5.2V16c0-.9.4-1.7 1.1-2.3A6 6 0 0 0 12 3z"/>'),
  reveal: icon('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>'),
  restart: icon('<path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 4.5V9h4.5"/>'),
  back: icon('<path d="m14.5 5-7 7 7 7"/>'),
  menu: icon('<circle cx="5.5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18.5" cy="12" r="1.2"/>'),
  settings: icon('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.1"/><circle cx="9" cy="17" r="2.1"/>'),
  stats: icon('<path d="M5.5 20v-8M12 20V4M18.5 20v-5"/>'),
  close: icon('<path d="m6 6 12 12M18 6 6 18"/>'),
  grid: icon('<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/>'),
  chevron: icon('<path d="m9.5 5 7 7-7 7"/>'),
  warn: icon('<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2h.01"/>'),
  rules: icon(
    '<path d="M6 4.5h9.5A2.5 2.5 0 0 1 18 7v13.2H8.2A2.2 2.2 0 0 0 6 22.4V4.5z"/><path d="M6 4.5A2.2 2.2 0 0 0 3.8 6.7V19"/><path d="M9.5 9.5h5.5M9.5 13h5.5M9.5 16.5h3.5"/>'
  ),
  undo: icon('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  redo: icon('<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>'),
  calendar: icon('<rect x="4" y="5.5" width="16" height="14.5" rx="2.6"/><path d="M4 10.5h16M8.5 3.5v4M15.5 3.5v4"/>'),
  check: icon('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  ribbon: icon('<path d="M4 8c4-4 6 4 10 0s4-2 6 0M4 16c4-4 6 4 10 0s4-2 6 0"/>'),
  flame: icon('<path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.3 2.4-5.4 3.6-8.3.4 1.6 1.2 2.8 2.4 3.4.2-2.6 1.4-4.9 3.4-6.4-.2 2.9 3.6 5.4 3.6 10.4 0 4.1-2.8 7.1-6.5 7.1z"/><path d="M12 21c-1.6 0-2.8-1.1-2.8-2.7 0-1.8 1.5-2.6 2.2-4.1.9 1.1 3.4 2 3.4 4.2 0 1.5-1.2 2.6-2.8 2.6z"/>'),
  play: icon('<path d="M7 4.8v14.4L19 12z"/>'),
  tutorial: icon('<path d="M2.5 9.5 12 5l9.5 4.5L12 14z"/><path d="M6.5 11.6v4.2c1.6 1.5 3.4 2.2 5.5 2.2s3.9-.7 5.5-2.2v-4.2M21.5 9.5v5"/>')
};
const isIntegerInRange = (value, min, max) => typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
const isPlainObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const emptyStreak = () => ({ current: 0, best: 0, lastDate: null });
function parseStreak(raw) {
  if (!isPlainObject(raw)) return emptyStreak();
  const current = isIntegerInRange(raw.current, 0, 1e6) ? raw.current : 0;
  const best = isIntegerInRange(raw.best, 0, 1e6) ? Math.max(raw.best, current) : current;
  const lastDate = isDateKey(raw.lastDate) ? raw.lastDate : null;
  return { current: lastDate ? current : 0, best, lastDate };
}
function recordFullDay(streak, date, today = dateKey()) {
  if (date !== today || streak.lastDate === date) return false;
  streak.current = streak.lastDate === shiftDate(date, -1) ? streak.current + 1 : 1;
  streak.best = Math.max(streak.best, streak.current);
  streak.lastDate = date;
  return true;
}
function liveStreak(streak, today = dateKey()) {
  if (!streak.lastDate) return 0;
  return streak.lastDate === today || streak.lastDate === shiftDate(today, -1) ? streak.current : 0;
}
function peekStreak(storageKey, today = dateKey()) {
  try {
    const text = localStorage.getItem(storageKey);
    if (!text) return 0;
    const saved = JSON.parse(text);
    return liveStreak(parseStreak(saved.streak), today);
  } catch {
    return 0;
  }
}
const scriptRel = "modulepreload";
const assetsURL = function(dep, importerUrl) {
  return new URL(dep, importerUrl).href;
};
const seen = {};
const __vitePreload = function preload(baseModule, deps, importerUrl) {
  let promise = Promise.resolve();
  if (deps && deps.length > 0) {
    let allSettled = function(promises$2) {
      return Promise.all(promises$2.map((p) => Promise.resolve(p).then((value$1) => ({
        status: "fulfilled",
        value: value$1
      }), (reason) => ({
        status: "rejected",
        reason
      }))));
    };
    const links = document.getElementsByTagName("link");
    const cspNonceMeta = document.querySelector("meta[property=csp-nonce]");
    const cspNonce = cspNonceMeta?.nonce || cspNonceMeta?.getAttribute("nonce");
    promise = allSettled(deps.map((dep) => {
      dep = assetsURL(dep, importerUrl);
      if (dep in seen) return;
      seen[dep] = true;
      const isCss = dep.endsWith(".css");
      const cssSelector = isCss ? '[rel="stylesheet"]' : "";
      if (!!importerUrl) for (let i$1 = links.length - 1; i$1 >= 0; i$1--) {
        const link$1 = links[i$1];
        if (link$1.href === dep && (!isCss || link$1.rel === "stylesheet")) return;
      }
      else if (document.querySelector(`link[href="${dep}"]${cssSelector}`)) return;
      const link = document.createElement("link");
      link.rel = isCss ? "stylesheet" : scriptRel;
      if (!isCss) link.as = "script";
      link.crossOrigin = "";
      link.href = dep;
      if (cspNonce) link.setAttribute("nonce", cspNonce);
      document.head.appendChild(link);
      if (isCss) return new Promise((res, rej) => {
        link.addEventListener("load", res);
        link.addEventListener("error", () => rej(/* @__PURE__ */ new Error(`Unable to preload CSS for ${dep}`)));
      });
    }));
  }
  function handlePreloadError(err$2) {
    const e$1 = new Event("vite:preloadError", { cancelable: true });
    e$1.payload = err$2;
    window.dispatchEvent(e$1);
    if (!e$1.defaultPrevented) throw err$2;
  }
  return promise.then((res) => {
    for (const item of res || []) {
      if (item.status !== "rejected") continue;
      handlePreloadError(item.reason);
    }
    return baseModule().catch(handlePreloadError);
  });
};
const wrap = (body) => `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const KINGS_ICON = wrap(
  '<path d="M9 35 6.5 16l9.5 7.5L24 10l8 13.5 9.5-7.5L39 35z" fill="currentColor" fill-opacity=".18"/><path d="M9 40h30"/>'
);
const INKFLOW_ICON = wrap(
  '<rect x="7" y="7" width="34" height="34" rx="6" stroke-opacity=".35"/><path d="M14 14v10h10v10h10" stroke-width="5.5"/><circle cx="14" cy="14" r="2.2" fill="currentColor"/><circle cx="34" cy="34" r="2.2" fill="currentColor"/>'
);
const FIELDS_ICON = wrap(
  '<rect x="7" y="7" width="34" height="34" rx="6"/><path d="M7 24h17V7M24 24v17"/><rect x="8.5" y="8.5" width="14" height="14" rx="3" fill="currentColor" fill-opacity=".5" stroke="none"/><rect x="25.5" y="25.5" width="14" height="14" rx="3" fill="currentColor" fill-opacity=".5" stroke="none"/>'
);
const LOOPY_ICON = wrap(
  '<path d="M12 12h14v8h10v14H22v-8H12z" stroke-width="4.2"/><circle cx="12" cy="12" r="2" fill="currentColor"/>'
);
const MAMBO_ICON = wrap(
  '<rect x="7" y="7" width="34" height="34" rx="6" stroke-opacity=".35"/><rect x="11" y="11" width="11" height="11" rx="2" fill="currentColor" fill-opacity=".55" stroke="none"/><rect x="26" y="11" width="11" height="11" rx="2" fill="currentColor" fill-opacity=".2" stroke="none"/><rect x="11" y="26" width="11" height="11" rx="2" fill="currentColor" fill-opacity=".2" stroke="none"/><rect x="26" y="26" width="11" height="11" rx="2" fill="currentColor" fill-opacity=".55" stroke="none"/>'
);
const ATOMS_ICON = wrap(
  '<circle cx="14" cy="16" r="5.5" fill="currentColor" fill-opacity=".35"/><circle cx="34" cy="16" r="5.5" fill="currentColor" fill-opacity=".35"/><circle cx="24" cy="34" r="5.5" fill="currentColor" fill-opacity=".35"/><path d="M19.5 16h9M16.5 20.5 21.5 30M31.5 20.5 26.5 30" stroke-width="2.4"/>'
);
const GAMES = [
  {
    id: "kings",
    name: "Kings",
    tagline: "One king in every row, column and colour.",
    icon: KINGS_ICON,
    storageKey: "kings.save.v1",
    load: () => __vitePreload(() => import("./kings-CUm2hRX1.js"), true ? __vite__mapDeps([0,1,2,3]) : void 0, import.meta.url)
  },
  {
    id: "inkflow",
    name: "Inkflow",
    tagline: "Draw one flowing shape in ink.",
    icon: INKFLOW_ICON,
    storageKey: "inkflow.save.v1",
    dailyCount: 8,
    load: () => __vitePreload(() => import("./inkflow-CnKQU4mS.js"), true ? __vite__mapDeps([4,5,1,2,6]) : void 0, import.meta.url)
  },
  {
    id: "fields",
    name: "Fields",
    tagline: "Split the board into light and shadow fields.",
    icon: FIELDS_ICON,
    storageKey: "fields.save.v1",
    load: () => __vitePreload(() => import("./fields-B1_NDy9c.js"), true ? __vite__mapDeps([7,5,1,2,8]) : void 0, import.meta.url)
  },
  {
    id: "loopy",
    name: "Loopy River",
    tagline: "Draw one loop through every cell.",
    icon: LOOPY_ICON,
    storageKey: "loopy.save.v1",
    load: () => __vitePreload(() => import("./loopyRiver-DIop_e4U.js"), true ? __vite__mapDeps([9,5,1,2,10]) : void 0, import.meta.url)
  },
  {
    id: "mambo",
    name: "Mambo",
    tagline: "Fill the grid with two colours. Balance, never three in a row.",
    icon: MAMBO_ICON,
    storageKey: "mambo.save.v1",
    load: () => __vitePreload(() => import("./mambo-CsmIRI1N.js"), true ? __vite__mapDeps([11,5,1,2,12]) : void 0, import.meta.url)
  },
  {
    id: "atoms",
    name: "Atoms",
    tagline: "Link atoms with bridges into one network.",
    icon: ATOMS_ICON,
    storageKey: "atoms.save.v1",
    load: () => __vitePreload(() => import("./atoms-DRMEg_zo.js"), true ? __vite__mapDeps([13,5,1,2,14]) : void 0, import.meta.url)
  }
];
const gameById = (id) => GAMES.find((game) => game.id === id);
const SETTINGS_ICON = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.1"/><circle cx="9" cy="17" r="2.1"/></svg>';
const CHEVRON_ICON = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m9.5 5 7 7-7 7"/></svg>';
function allSiteStorageKeys() {
  const keys = /* @__PURE__ */ new Set(["puzzles.theme", "kings.theme"]);
  for (const game of GAMES) keys.add(game.storageKey);
  return Array.from(keys);
}
function createHubScreen(host) {
  const dateLine = createElement("p", { class: "hub-date" });
  const cards = GAMES.map((game) => {
    const badge = createElement("span", { class: "chip hub-badge" });
    const streakCount = createElement("span", null, "0");
    const streak = createElement("span", { class: "chip chip-streak hub-streak" }, createElement("span", { html: ICONS.flame }), streakCount);
    const link = createElement(
      "a",
      { class: "hub-card", href: `#/${game.id}`, "data-game": game.id, "aria-label": `${game.name}: ${game.tagline}` },
      createElement("span", { class: "hub-icon", html: game.icon }),
      createElement(
        "span",
        { class: "hub-text" },
        createElement("span", { class: "hub-name" }, game.name),
        createElement("span", { class: "hub-tag" }, game.tagline),
        createElement("span", { class: "hub-chips" }, badge, streak)
      ),
      createElement("span", { class: "chev", html: CHEVRON_ICON })
    );
    return { game, link, badge, streak, streakCount };
  });
  const openSettings = () => {
    const themeControl = createSegmentedControl(
      "Theme",
      [
        { value: "dark", label: "Dark" },
        { value: "light", label: "Light" }
      ],
      siteTheme.get(),
      (value) => siteTheme.set(value)
    );
    const sheet = openSheet(host, [
      createElement("h2", null, "Site settings"),
      createElement("div", { class: "field-label" }, "Theme"),
      themeControl.element,
      createElement(
        "p",
        { class: "fine hub-fine" },
        "Each game has its own settings, statistics and daily records, kept in this browser. Everything works offline, with no ads, accounts or tracking."
      ),
      createElement(
        "div",
        { class: "stack" },
        createElement(
          "button",
          {
            type: "button",
            class: "btn-quiet danger",
            "aria-label": "Delete all data",
            onClick: async () => {
              const confirmed = await confirmSheet(host, {
                title: "Delete all data?",
                body: "This erases the progress, statistics, daily records and settings of every game on this device. It cannot be undone.",
                confirmLabel: "Delete everything",
                danger: true
              });
              if (!confirmed) return;
              try {
                for (const key of allSiteStorageKeys()) localStorage.removeItem(key);
              } catch {
              }
              sheet.close();
              location.hash = "#/";
              location.reload();
            }
          },
          "Delete all data"
        ),
        createElement("button", { type: "button", class: "btn-quiet", onClick: () => sheet.close() }, "Done")
      )
    ]);
  };
  const element = createElement(
    "section",
    { class: "hub", "aria-label": "Puzzles" },
    createElement(
      "header",
      { class: "topbar" },
      createElement("span"),
      createElement("button", { type: "button", class: "icon-btn", "aria-label": "Site settings", html: SETTINGS_ICON, onClick: openSettings })
    ),
    createElement(
      "main",
      { class: "hub-main" },
      createElement("div", { class: "hub-title" }, createElement("h1", null, "PUZZLES"), createElement("p", null, "Daily and endless logic puzzles. Offline, free, no accounts."), dateLine),
      createElement("nav", { class: "hub-list", "aria-label": "Games" }, ...cards.map((card) => card.link))
    )
  );
  return {
    element,
    refresh() {
      dateLine.textContent = `Today · ${formatDate(dateKey())}`;
      for (const { game, badge, streak, streakCount } of cards) {
        const progress = peekDailyProgress(game.storageKey, dateKey(), game.dailyCount);
        badge.hidden = false;
        badge.dataset.state = progress.done === progress.total ? "done" : progress.done + progress.playing > 0 ? "some" : "none";
        badge.textContent = progress.done === progress.total ? "Daily complete" : `Daily ${progress.done}/${progress.total}`;
        const days = peekStreak(game.storageKey);
        streakCount.textContent = String(days);
        streak.classList.toggle("lit", days > 0);
        streak.setAttribute("aria-label", `${days}-day daily streak`);
      }
    }
  };
}
function routeFromHash(hash) {
  return hash.replace(/^#\/?/, "").split(/[/?]/)[0] ?? "";
}
function startRouter(root2) {
  siteTheme.init();
  const hubScreen = createHubScreen(root2);
  hubScreen.element.classList.add("hub-screen");
  root2.append(hubScreen.element);
  hubScreen.refresh();
  const shell = {
    exit: () => {
      if (routeFromHash(location.hash) === "") return;
      location.hash = "#/";
    }
  };
  let activeGame = null;
  let lastLoadToken = 0;
  const showHub = (visible) => {
    hubScreen.element.toggleAttribute("inert", !visible);
    hubScreen.element.setAttribute("aria-hidden", visible ? "false" : "true");
    hubScreen.element.dataset.pos = visible ? "active" : "under";
  };
  async function leaveActiveGame() {
    const current = activeGame;
    if (!current) return;
    activeGame = null;
    const { host, instance } = current;
    host.dataset.pos = "right";
    try {
      await instance?.destroy();
    } catch {
    }
    setTimeout(() => host.remove(), 400);
  }
  async function enterGame(gameInfo) {
    const loadToken = ++lastLoadToken;
    const host = createElement("div", { class: "game-host", "data-game": gameInfo.id, "data-pos": "right" });
    const loading = createElement("div", { class: "game-loading", role: "status", "aria-label": `Loading ${gameInfo.name}` }, createElement("span", { class: "spinner" }));
    host.append(loading);
    root2.append(host);
    activeGame = { gameInfo, host, instance: null, token: loadToken };
    requestAnimationFrame(() => requestAnimationFrame(() => host.dataset.pos = "active"));
    try {
      const gameModule = await gameInfo.load();
      if (activeGame?.token !== loadToken) return;
      const instance = await gameModule.mount(host, shell);
      if (activeGame?.token !== loadToken) {
        await instance.destroy();
        return;
      }
      activeGame.instance = instance;
      loading.remove();
    } catch (error) {
      if (activeGame?.token !== loadToken) return;
      loading.replaceChildren(
        createElement("p", { class: "game-error" }, `${gameInfo.name} could not start: ${error instanceof Error ? error.message : String(error)}`),
        createElement("a", { class: "btn-quiet", href: "#/" }, "Back")
      );
    }
  }
  async function onRouteChange() {
    const id = routeFromHash(location.hash);
    const gameInfo = id ? gameById(id) : void 0;
    if (!gameInfo) {
      if (id) {
        location.replace("#/");
        return;
      }
      showHub(true);
      hubScreen.refresh();
      await leaveActiveGame();
      return;
    }
    if (activeGame?.gameInfo.id === gameInfo.id) return;
    await leaveActiveGame();
    showHub(false);
    await enterGame(gameInfo);
  }
  window.addEventListener("hashchange", () => void onRouteChange());
  void onRouteChange();
  const saveActiveGame = () => {
    document.dispatchEvent(new CustomEvent("puzzles:flush"));
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") saveActiveGame();
  });
  window.addEventListener("pagehide", saveActiveGame);
}
const root = document.getElementById("app");
if (!root) throw new Error("missing #app");
try {
  startRouter(root);
} catch (error) {
  root.textContent = `Puzzles could not start: ${error instanceof Error ? error.message : String(error)}`;
  root.setAttribute("style", "padding:24px;color:#f2f4f8;font:16px system-ui");
}
export {
  DAILY_DIFFICULTIES as D,
  ICONS as I,
  isIntegerInRange as a,
  isDateKey as b,
  dateKey as c,
  dailyKey as d,
  emptyStreak as e,
  dailySeed as f,
  registerThemeExtension as g,
  createElement as h,
  isPlainObject as i,
  createSegmentedControl as j,
  capitalize as k,
  liveStreak as l,
  formatDate as m,
  guardTapThrough as n,
  confirmSheet as o,
  parseStreak as p,
  openSheet as q,
  recordFullDay as r,
  shiftDate as s,
  applyTheme as t,
  siteTheme as u,
  mixSeed as v,
  createSwitchRow as w
};
