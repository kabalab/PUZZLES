var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
import { h as createElement, I as ICONS, j as createSegmentedControl, u as siteTheme, w as createSwitchRow } from "./index-DHexBx0l.js";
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
function createDailyList(onOpen) {
  const element = createElement("div", { class: "group entries daily-list", role: "list", "aria-label": "Daily puzzles" });
  const rows = /* @__PURE__ */ new Map();
  return {
    element,
    update(items) {
      for (const item of items) {
        let row = rows.get(item.difficulty);
        if (!row) {
          const icon = createElement("span", { class: "ico" });
          const subtitle = createElement("span", { class: "daily-sub" });
          const chip = createElement("span", { class: "chip" });
          const button = createElement(
            "button",
            { type: "button", class: "entry daily-row", role: "listitem", "data-difficulty": item.difficulty, onClick: () => onOpen(item.difficulty) },
            icon,
            createElement("span", { class: "name" }, createElement("span", { class: "daily-name" }, item.label), subtitle),
            chip
          );
          element.append(button);
          row = { button, icon, subtitle, chip };
          rows.set(item.difficulty, row);
        }
        const opening = !!item.opening;
        row.button.dataset.status = opening ? "opening" : item.status;
        row.button.disabled = opening;
        row.button.setAttribute("aria-label", opening ? `Opening ${item.label} daily puzzle` : `${item.label} daily puzzle`);
        row.button.setAttribute("aria-busy", opening ? "true" : "false");
        row.icon.innerHTML = item.status === "done" && !opening ? ICONS.check : ICONS.calendar;
        const elapsedText = item.status === "none" ? "" : formatDuration(item.elapsedMs);
        row.subtitle.textContent = opening ? "Opening…" : item.status === "none" ? item.detail ?? "Not started" : item.status === "playing" ? `In progress · ${elapsedText}` : `Solved in ${elapsedText}${item.noHints ? " · no hints" : ""}`;
        row.chip.textContent = opening ? "…" : item.status === "none" ? "Play" : item.status === "playing" ? "Resume" : "View";
      }
    }
  };
}
function createStreakBanner() {
  const count = createElement("span", { class: "streak-count" }, "0");
  const label = createElement("span", { class: "streak-label" }, "day streak");
  const note = createElement("span", { class: "streak-note" });
  const element = createElement(
    "div",
    { class: "streak-banner", role: "status" },
    createElement("span", { class: "streak-flame", html: ICONS.flame }),
    createElement("span", { class: "streak-text" }, createElement("span", { class: "streak-main" }, count, label), note)
  );
  return {
    element,
    update(current, best, solvedToday, total) {
      count.textContent = String(current);
      element.classList.toggle("lit", current > 0);
      const left = total - solvedToday;
      const todayText = left === 0 ? "Today is done." : `Solve ${left === total ? total === 4 ? "all four" : `all ${total}` : `the other ${left}`} today to ${current > 0 ? "keep it going" : "start one"}.`;
      note.textContent = best > 0 ? `${todayText} Best: ${best} ${best === 1 ? "day" : "days"}.` : todayText;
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
function createTutorialScreen(options) {
  let steps = [];
  let index = 0;
  let open = false;
  const player = options.createPlayer(() => refreshTask());
  const stepLabel = createElement("div", { class: "sub" }, "");
  const dots = createElement("div", { class: "tutorial-dots", "aria-hidden": "true" });
  const boardArea = createElement("div", { class: "tutorial-board" }, player.element);
  const titleText = createElement("h2", null, "");
  const bodyText = createElement("p", { class: "tutorial-text" }, "");
  const taskText = createElement("p", { class: "tutorial-task", role: "status", "aria-live": "polite" });
  const card = createElement("div", { class: "tutorial-card" }, titleText, bodyText, taskText);
  const backButton = createElement("button", { type: "button", class: "btn-quiet", onClick: () => go(index - 1) }, "Back");
  const nextButton = createElement("button", { type: "button", class: "btn-primary", onClick: () => index >= steps.length - 1 ? options.close() : go(index + 1) }, "Next");
  const skipButton = createElement("button", { type: "button", class: "tutorial-skip", onClick: () => options.close() }, "Skip tutorial");
  const element = createElement(
    "section",
    { class: "tutorial", "aria-label": `How to play ${options.gameName}` },
    createElement(
      "header",
      { class: "topbar" },
      createElement("button", { type: "button", class: "icon-btn", "aria-label": "Close tutorial", html: ICONS.close, onClick: () => options.close() }),
      createElement("div", { class: "title" }, createElement("div", { class: "level" }, `How to play ${options.gameName}`), stepLabel),
      skipButton
    ),
    createElement("main", { class: "tutorial-main" }, dots, boardArea, card),
    createElement("nav", { class: "tutorial-nav" }, backButton, nextButton)
  );
  const fitBoard = () => {
    const width = boardArea.clientWidth;
    const height = boardArea.clientHeight;
    if (width > 0 && height > 0) player.resize(width, height);
  };
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(fitBoard).observe(boardArea);
  function refreshTask() {
    const step = steps[index];
    if (!step) return;
    const done = !!step.task && !!step.stage && player.done(step.stage);
    taskText.hidden = !step.task;
    taskText.classList.toggle("done", done);
    taskText.replaceChildren(createElement("span", { class: "tutorial-task-icon", html: done ? ICONS.check : ICONS.play }), createElement("span", null, done ? step.doneText ?? "Well done!" : step.task ?? ""));
    nextButton.classList.toggle("ready", done);
  }
  function go(to) {
    if (steps.length === 0) return;
    index = Math.max(0, Math.min(steps.length - 1, to));
    const step = steps[index];
    stepLabel.textContent = `Step ${index + 1} of ${steps.length}`;
    titleText.textContent = step.title;
    bodyText.textContent = step.text;
    boardArea.hidden = !step.stage;
    element.classList.toggle("text-only", !step.stage);
    if (step.stage) player.load(step.stage);
    refreshTask();
    backButton.disabled = index === 0;
    nextButton.textContent = index === steps.length - 1 ? "Finish" : "Next";
    dots.replaceChildren(...steps.map((_, i) => createElement("span", { class: i === index ? "on" : i < index ? "past" : "" })));
    requestAnimationFrame(() => fitBoard());
  }
  return {
    element,
    // the tutorial's boards are its own, so nothing in the store changes what it shows
    update() {
    },
    onShow() {
      if (open) return;
      open = true;
      steps = options.steps();
      options.onOpen?.();
      go(0);
    },
    onHide() {
      open = false;
    }
  };
}
export {
  SeededRandom as S,
  Stopwatch as a,
  createDailyList as b,
  createStreakBanner as c,
  createPickerRow as d,
  buildSettingsScreen as e,
  formatDuration as f,
  createToggleRow as g,
  hapticTap as h,
  createTutorialScreen as i,
  randomSeed as r,
  webStorage as w
};
