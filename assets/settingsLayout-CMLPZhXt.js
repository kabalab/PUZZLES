var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
import { c as createElement, e as createSegmentedControl, k as siteTheme, l as createSwitchRow } from "./index-B_6vTv4Q.js";
class SeededRandom {
  constructor(seed) {
    __publicField(this, "stateA");
    __publicField(this, "stateB");
    __publicField(this, "stateC");
    __publicField(this, "stateD");
    let splitmixState = seed | 0;
    const nextSplitmix = () => {
      splitmixState = splitmixState + 2654435769 | 0;
      let mixed = splitmixState;
      mixed = Math.imul(mixed ^ mixed >>> 16, 2246822507);
      mixed = Math.imul(mixed ^ mixed >>> 13, 3266489909);
      return mixed ^ mixed >>> 16 | 0;
    };
    this.stateA = nextSplitmix();
    this.stateB = nextSplitmix();
    this.stateC = nextSplitmix();
    this.stateD = nextSplitmix();
    for (let i = 0; i < 15; i++) this.nextUint32();
  }
  /** Next unsigned 32-bit integer. */
  nextUint32() {
    const output = (this.stateA + this.stateB | 0) + this.stateD | 0;
    this.stateD = this.stateD + 1 | 0;
    this.stateA = this.stateB ^ this.stateB >>> 9;
    this.stateB = this.stateC + (this.stateC << 3) | 0;
    this.stateC = this.stateC << 21 | this.stateC >>> 11;
    this.stateC = this.stateC + output | 0;
    return output >>> 0;
  }
  /** Float in [0, 1). */
  nextFloat() {
    return this.nextUint32() / 4294967296;
  }
  /** Integer in [0, n). */
  nextInt(limit) {
    return Math.floor(this.nextFloat() * limit);
  }
  /** Float in [lo, hi). */
  nextFloatBetween(min, max) {
    return min + (max - min) * this.nextFloat();
  }
  chance(probability) {
    return this.nextFloat() < probability;
  }
  pickOne(items) {
    return items[this.nextInt(items.length)];
  }
  /** In-place Fisher-Yates shuffle; returns the same array for chaining. */
  shuffle(items) {
    for (let i = items.length - 1; i > 0; i--) {
      const j = this.nextInt(i + 1);
      const swapped = items[i];
      items[i] = items[j];
      items[j] = swapped;
    }
    return items;
  }
  /** Derive an independent child generator (used to give each attempt its own stream). */
  fork() {
    return new SeededRandom(this.nextUint32());
  }
}
function randomSeed() {
  const globalScope = globalThis;
  if (globalScope.crypto?.getRandomValues) {
    const randomValues = new Uint32Array(1);
    globalScope.crypto.getRandomValues(randomValues);
    return randomValues[0];
  }
  return Math.floor(Math.random() * 4294967296) >>> 0;
}
const webStorage = {
  async get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  async set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
    }
  },
  async remove(key) {
    try {
      localStorage.removeItem(key);
    } catch {
    }
  }
};
class Stopwatch {
  constructor(initialMs = 0, now = () => Date.now()) {
    __publicField(this, "now");
    __publicField(this, "accumulatedMs");
    __publicField(this, "startedAt", null);
    this.now = now;
    this.accumulatedMs = Math.max(0, Math.floor(initialMs));
  }
  get running() {
    return this.startedAt !== null;
  }
  elapsedMs() {
    return this.accumulatedMs + (this.startedAt === null ? 0 : Math.max(0, this.now() - this.startedAt));
  }
  start() {
    if (this.startedAt === null) this.startedAt = this.now();
  }
  pause() {
    if (this.startedAt !== null) {
      this.accumulatedMs = this.elapsedMs();
      this.startedAt = null;
    }
  }
  reset(ms = 0) {
    this.accumulatedMs = Math.max(0, Math.floor(ms));
    this.startedAt = null;
  }
}
function formatDuration(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1e3));
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600);
  const twoDigits = (value) => String(value).padStart(2, "0");
  return hours > 0 ? `${hours}:${twoDigits(minutes)}:${twoDigits(seconds)}` : `${minutes}:${twoDigits(seconds)}`;
}
function hapticTap() {
  try {
    navigator.vibrate?.(10);
  } catch {
  }
}
const isIntegerInRange = (value, min, max) => typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
const isPlainObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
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
  ribbon: icon('<path d="M4 8c4-4 6 4 10 0s4-2 6 0M4 16c4-4 6 4 10 0s4-2 6 0"/>')
};
function createDailyList(onOpen) {
  const element = createElement("div", { class: "group entries daily-list", role: "list", "aria-label": "Daily puzzles" });
  const rows = /* @__PURE__ */ new Map();
  return {
    element,
    update(items) {
      for (const item of items) {
        let row = rows.get(item.difficulty);
        if (!row) {
          const icon2 = createElement("span", { class: "ico" });
          const subtitle = createElement("span", { class: "daily-sub" });
          const chip = createElement("span", { class: "chip" });
          const button = createElement(
            "button",
            { type: "button", class: "entry daily-row", role: "listitem", "data-difficulty": item.difficulty, onClick: () => onOpen(item.difficulty) },
            icon2,
            createElement("span", { class: "name" }, createElement("span", { class: "daily-name" }, item.label), subtitle),
            chip
          );
          element.append(button);
          row = { button, icon: icon2, subtitle, chip };
          rows.set(item.difficulty, row);
        }
        row.button.dataset.status = item.status;
        row.button.setAttribute("aria-label", `${item.label} daily puzzle`);
        row.icon.innerHTML = item.status === "done" ? ICONS.check : ICONS.calendar;
        const elapsedText = item.status === "none" ? "" : formatDuration(item.elapsedMs);
        row.subtitle.textContent = item.status === "none" ? item.detail ?? "Not started" : item.status === "playing" ? `In progress · ${elapsedText}` : `Solved in ${elapsedText}${item.noHints ? " · no hints" : ""}`;
        row.chip.textContent = item.status === "none" ? "Play" : item.status === "playing" ? "Resume" : "View";
      }
    }
  };
}
function createToggleRow(name, description, get, set) {
  const switchControl = createSwitchRow(name, description, get(), set);
  return { element: switchControl.element, update: () => switchControl.setOn(get()) };
}
function createPickerRow(label, options, get, set, gridClassName = "glyph-grid") {
  const buttons = options.map(
    (option) => createElement(
      "button",
      {
        type: "button",
        class: "glyph-btn",
        "data-glyph": option.value,
        "aria-label": option.label,
        "aria-pressed": "false",
        onClick: () => set(option.value)
      },
      createElement("span", { class: "glyph-preview", html: option.markup }),
      createElement("span", { class: "glyph-name" }, option.label)
    )
  );
  const element = createElement("div", { class: gridClassName, role: "group", "aria-label": label }, ...buttons);
  const update = () => {
    const current = get();
    for (const button of buttons) {
      const isSelected = button.dataset.glyph === current;
      button.setAttribute("aria-pressed", String(isSelected));
      button.classList.toggle("on", isSelected);
    }
  };
  update();
  return { element, update };
}
function buildSettingsScreen(options) {
  const themeControl = createSegmentedControl(
    "Theme",
    [
      { value: "dark", label: "Dark" },
      { value: "light", label: "Light" }
    ],
    siteTheme.get(),
    (value) => siteTheme.set(value)
  );
  const themeRow = { element: themeControl.element, update: () => themeControl.setValue(siteTheme.get()) };
  const allGroups = [{ label: "Appearance", rows: [themeRow] }, ...options.groups.filter((group) => group.rows.length > 0)];
  const rulesEntry = createElement(
    "button",
    { type: "button", class: "entry", "aria-label": "How to play" },
    createElement("span", { class: "ico", html: ICONS.rules }),
    createElement("span", { class: "name" }, "How to play"),
    createElement("span", { class: "chev", html: ICONS.chevron })
  );
  rulesEntry.addEventListener("click", () => options.onOpenRules());
  const deleteButton = createElement("button", { type: "button", class: "btn-quiet danger", "aria-label": "Delete all data" }, "Delete all data");
  deleteButton.addEventListener("click", async () => {
    const confirmed = await options.confirm({
      title: `Delete all ${options.gameName} data?`,
      body: `This erases ${options.deleteSummary} from this device. It cannot be undone.`,
      confirmLabel: "Delete everything",
      danger: true
    });
    if (!confirmed) return;
    await options.onDelete();
  });
  const body = [createElement("h1", null, "Settings")];
  for (const group of allGroups) {
    body.push(createElement("div", { class: "group-label" }, group.label));
    body.push(createElement("div", { class: group.className ? `group ${group.className}` : "group" }, ...group.rows.map((row) => row.element)));
  }
  body.push(createElement("div", { class: "group-label" }, "Help"), createElement("div", { class: "group entries" }, rulesEntry));
  body.push(
    createElement("div", { class: "group-label" }, "Data"),
    createElement(
      "div",
      { class: "group" },
      createElement(
        "div",
        { class: "row" },
        createElement("div", null, createElement("div", { class: "name" }, "Start over"), createElement("div", { class: "desc" }, `Erases your ${options.gameName} progress, statistics, daily records and settings from this browser, as if you had never played.`))
      ),
      deleteButton
    ),
    createElement("p", { class: "fine" }, `Everything stays in this browser. There are no ads, no accounts and no tracking, and puzzles are generated on your device, so ${options.gameName} works offline.`)
  );
  const element = createElement(
    "section",
    { class: "settings", "aria-label": "Settings" },
    createElement(
      "header",
      { class: "topbar" },
      createElement("button", { type: "button", class: "icon-btn", "aria-label": "Close settings", html: ICONS.close, onClick: () => options.onClose() }),
      createElement("span")
    ),
    createElement("div", { class: "page" }, ...body)
  );
  return {
    element,
    update() {
      for (const group of allGroups) for (const row of group.rows) row.update();
    }
  };
}
export {
  ICONS as I,
  SeededRandom as S,
  isIntegerInRange as a,
  Stopwatch as b,
  createDailyList as c,
  createPickerRow as d,
  buildSettingsScreen as e,
  formatDuration as f,
  createToggleRow as g,
  hapticTap as h,
  isPlainObject as i,
  randomSeed as r,
  webStorage as w
};
