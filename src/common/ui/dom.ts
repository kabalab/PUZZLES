export type ElementChild = Node | string | number | null | undefined | false;

type ElementProps = Record<string, unknown>;

/**
 * Tiny element builder: createElement('div', { class: 'x', onClick: handler }, child, 'text').
 * `class` sets the class name, `html` sets innerHTML, `style` takes an object, `onX` adds an event
 * listener, `true` makes an empty attribute, and null / undefined / false props are skipped.
 */
export function createElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: ElementProps | null,
  ...children: ElementChild[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class') element.className = String(value);
      else if (key === 'html') element.innerHTML = String(value);
      else if (key === 'style' && typeof value === 'object') Object.assign(element.style, value);
      else if (key.startsWith('on') && typeof value === 'function') {
        element.addEventListener(key.slice(2).toLowerCase(), value as EventListener);
      } else element.setAttribute(key, value === true ? '' : String(value));
    }
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    element.append(typeof child === 'number' ? String(child) : child);
  }
  return element;
}

export const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
