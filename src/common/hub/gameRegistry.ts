import { ATOMS_ICON, FIELDS_ICON, INKFLOW_ICON, KINGS_ICON, LOOPY_ICON, MAMBO_ICON } from './gameIcons';
import type { GameInfo } from './gameModule';

/** Every game on the site. Each is code-split: it downloads only when opened. */
export const GAMES: readonly GameInfo[] = [
  {
    id: 'kings',
    name: 'Kings',
    tagline: 'One king in every row, column and colour.',
    icon: KINGS_ICON,
    storageKey: 'kings.save.v1',
    load: () => import('../../kings'),
  },
  {
    id: 'inkflow',
    name: 'Inkflow',
    tagline: 'Draw one flowing shape in ink.',
    icon: INKFLOW_ICON,
    storageKey: 'inkflow.save.v1',
    dailyCount: 8,
    load: () => import('../../inkflow'),
  },
  {
    id: 'fields',
    name: 'Fields',
    tagline: 'Split the board into light and shadow fields.',
    icon: FIELDS_ICON,
    storageKey: 'fields.save.v1',
    load: () => import('../../fields'),
  },
  {
    id: 'loopy',
    name: 'Loopy River',
    tagline: 'Draw one loop through every cell.',
    icon: LOOPY_ICON,
    storageKey: 'loopy.save.v1',
    load: () => import('../../loopyRiver'),
  },
  {
    id: 'mambo',
    name: 'Mambo',
    tagline: 'Fill the grid with two colours. Balance, never three in a row.',
    icon: MAMBO_ICON,
    storageKey: 'mambo.save.v1',
    load: () => import('../../mambo'),
  },
  {
    id: 'atoms',
    name: 'Atoms',
    tagline: 'Link atoms with bridges into one network.',
    icon: ATOMS_ICON,
    storageKey: 'atoms.save.v1',
    load: () => import('../../atoms'),
  },
];

export const gameById = (id: string): GameInfo | undefined => GAMES.find((game) => game.id === id);
