/** Small, stable 32-bit hashes (FNV-1a plus a final mix). Used to turn text into seeds. */
export function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Combine several parts into one seed. Order matters; the same parts always give the same seed. */
export function mixSeed(...parts: (string | number)[]): number {
  return hash32(parts.join('|'));
}
