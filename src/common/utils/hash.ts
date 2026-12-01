/** Small, stable 32-bit hashes (FNV-1a plus a final mix). Used to turn text into seeds. */
export function hashString(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return hash >>> 0;
}

/** Combine several parts into one seed. Order matters; the same parts always give the same seed. */
export function mixSeed(...parts: (string | number)[]): number {
  return hashString(parts.join('|'));
}
