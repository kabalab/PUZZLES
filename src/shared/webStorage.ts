import type { KeyValueStore } from './storage';

/**
 * Browser persistence via localStorage. Saves are tiny JSON documents; failures
 * (private mode, quota) are treated as empty/unavailable storage.
 */
export const webStorage: KeyValueStore = {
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
      /* storage unavailable */
    }
  },
  async remove(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* storage unavailable */
    }
  },
};
