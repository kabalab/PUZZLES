import { createElement } from './dom';

export interface SegmentedControl<T extends string> {
  element: HTMLElement;
  setValue(value: T): void;
}

/** A sliding-thumb segmented control (used for difficulty and theme). */
export function createSegmentedControl<T extends string>(
  label: string,
  options: readonly { value: T; label: string }[],
  initial: T,
  onChange: (value: T) => void,
): SegmentedControl<T> {
  const thumb = createElement('div', { class: 'thumb' });
  const buttons: HTMLButtonElement[] = [];
  const element = createElement('div', { class: 'segmented', role: 'radiogroup', 'aria-label': label }, thumb);
  element.style.setProperty('--count', String(options.length));
  const setValue = (value: T): void => {
    const index = Math.max(0, options.findIndex((option) => option.value === value));
    element.style.setProperty('--i', String(index));
    buttons.forEach((button, i) => button.setAttribute('aria-checked', i === index ? 'true' : 'false'));
  };
  for (const option of options) {
    const button = createElement(
      'button',
      {
        type: 'button',
        role: 'radio',
        'data-value': option.value,
        'aria-checked': 'false',
        onClick: () => {
          setValue(option.value);
          onChange(option.value);
        },
      },
      option.label,
    );
    buttons.push(button);
    element.append(button);
  }
  setValue(initial);
  return { element, setValue };
}

export interface SwitchControl {
  element: HTMLElement;
  setOn(on: boolean): void;
}

/** An on/off switch row with a title and a one-line explanation. */
export function createSwitchRow(name: string, description: string, initial: boolean, onChange: (on: boolean) => void): SwitchControl {
  let isOn = initial;
  const switchButton = createElement('button', { type: 'button', role: 'switch', class: 'switch', 'aria-checked': String(isOn), 'aria-label': name });
  switchButton.addEventListener('click', () => {
    isOn = !isOn;
    switchButton.setAttribute('aria-checked', String(isOn));
    onChange(isOn);
  });
  const element = createElement(
    'div',
    { class: 'row' },
    createElement('div', null, createElement('div', { class: 'name' }, name), createElement('div', { class: 'desc' }, description)),
    switchButton,
  );
  return {
    element,
    setOn(value: boolean) {
      isOn = value;
      switchButton.setAttribute('aria-checked', String(isOn));
    },
  };
}

/**
 * A card that appears under a finger (the tap that solved a puzzle) must not take that tap as a
 * click on one of its buttons. Clicks are ignored for a moment after it appears, and a pointer
 * click only counts when the press itself started on the card.
 */
export function guardTapThrough(element: HTMLElement, quietMs = 450): void {
  const shownAt = performance.now();
  let pressedInside = false;
  element.addEventListener(
    'pointerdown',
    () => {
      pressedInside = performance.now() - shownAt >= quietMs;
    },
    true,
  );
  element.addEventListener(
    'click',
    (event) => {
      const fromKeyboard = event.detail === 0;
      const allowed = performance.now() - shownAt >= quietMs && (fromKeyboard || pressedInside);
      pressedInside = false;
      if (allowed) return;
      event.stopPropagation();
      event.preventDefault();
    },
    true,
  );
}

export interface SheetHandle {
  close(): void;
}

/** A bottom sheet over `host`. Closes on backdrop tap, Escape, or close(). */
export function openSheet(host: HTMLElement, content: HTMLElement[], onClose?: () => void): SheetHandle {
  const backdrop = createElement('div', { class: 'backdrop' });
  const sheet = createElement('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true' }, createElement('div', { class: 'grab' }), ...content);
  const layer = createElement('div', { class: 'layer' }, backdrop, sheet);
  host.append(layer);
  let closed = false;
  const close = (): void => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKeyDown);
    layer.classList.remove('open');
    setTimeout(() => layer.remove(), 320);
    onClose?.();
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKeyDown);
  backdrop.addEventListener('click', close);
  requestAnimationFrame(() => requestAnimationFrame(() => layer.classList.add('open')));
  return { close };
}

export interface ConfirmOptions {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
}

/** Ask for confirmation in a bottom sheet. Resolves false if dismissed. */
export function confirmSheet(host: HTMLElement, options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    let answered = false;
    const answer = (value: boolean): void => {
      if (answered) return;
      answered = true;
      resolve(value);
      handle.close();
    };
    const handle = openSheet(
      host,
      [
        createElement('h2', null, options.title),
        createElement('p', null, options.body),
        createElement(
          'div',
          { class: 'stack' },
          createElement('button', { type: 'button', class: options.danger ? 'btn-danger' : 'btn-primary', onClick: () => answer(true) }, options.confirmLabel),
          createElement('button', { type: 'button', class: 'btn-quiet', onClick: () => answer(false) }, options.cancelLabel ?? 'Cancel'),
        ),
      ],
      () => {
        if (!answered) {
          answered = true;
          resolve(false);
        }
      },
    );
  });
}
