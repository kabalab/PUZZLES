import type { Difficulty, Puzzle } from '../engine/types';

export type WorkerRequest =
  | { type: 'generate'; id: number; difficulty: Difficulty; size?: number; seed?: number; avoid: string[] }
  | { type: 'cancel'; id: number };

export type WorkerReply =
  | { type: 'done'; id: number; puzzle: Puzzle }
  | { type: 'cancelled'; id: number }
  | { type: 'error'; id: number; message: string };
