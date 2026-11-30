import { h } from './dom';

export interface SegmentedControl<T extends string> {
  el: HTMLElement;
  set(value: T): void;
}

/** A sliding-thumb segmented control (used for difficulty and theme). */
export function segmented<T extends string>(
  label: string,
  options: readonly { value: T; label: string }[],
  initial: T,
  onChange: (value: T) => void,
): SegmentedControl<T> {
  const thumb = h('div', { class: 'thumb' });
  const buttons = options.map((opt) =>
    h(
      'button',
      {
        type: 'button',
        role: 'radio',
        'data-value': opt.value,
        'aria-checked': 'false',
        onClick: () => onChange(opt.value),
      },
      opt.label,
    ),
  );
  const el = h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': label }, thumb, ...buttons);
  el.style.setProperty('--count', String(options.length));
  const set = (value: T): void => {
    const index = Math.max(0, options.findIndex((o) => o.value === value));
    el.style.setProperty('--i', String(index));
    buttons.forEach((b, i) => b.setAttribute('aria-checked', i === index ? 'true' : 'false'));
  };
  set(initial);
  return { el, set };
}

export interface Switch {
  el: HTMLElement;
  set(on: boolean): void;
}

/** An on/off switch row with a title and a one-line explanation. */
export function switchRow(name: string, description: string, initial: boolean, onChange: (on: boolean) => void): Switch {
  let on = initial;
  const sw = h('button', { type: 'button', role: 'switch', class: 'switch', 'aria-checked': String(on), 'aria-label': name });
  sw.addEventListener('click', () => {
    on = !on;
    sw.setAttribute('aria-checked', String(on));
    onChange(on);
  });
  const el = h(
    'div',
    { class: 'row' },
    h('div', null, h('div', { class: 'name' }, name), h('div', { class: 'desc' }, description)),
    sw,
  );
  return {
    el,
    set(value: boolean) {
      on = value;
      sw.setAttribute('aria-checked', String(on));
    },
  };
}

export interface SheetHandle {
  close(): void;
}

/** A bottom sheet over `host`. Closes on backdrop tap, Escape, or close(). */
export function openSheet(host: HTMLElement, content: HTMLElement[], onClose?: () => void): SheetHandle {
  const backdrop = h('div', { class: 'backdrop' });
  const sheet = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true' }, h('div', { class: 'grab' }), ...content);
  const layer = h('div', { class: 'layer' }, backdrop, sheet);
  host.append(layer);
  let closed = false;
  const close = (): void => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    layer.classList.remove('open');
    setTimeout(() => layer.remove(), 320);
    onClose?.();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);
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
export function confirmSheet(host: HTMLElement, opts: ConfirmOptions): Promise<boolean> {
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
        h('h2', null, opts.title),
        h('p', null, opts.body),
        h(
          'div',
          { class: 'stack' },
          h('button', { type: 'button', class: opts.danger ? 'btn-danger' : 'btn-primary', onClick: () => answer(true) }, opts.confirmLabel),
          h('button', { type: 'button', class: 'btn-quiet', onClick: () => answer(false) }, opts.cancelLabel ?? 'Cancel'),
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
