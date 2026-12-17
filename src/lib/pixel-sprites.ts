import type { PetSpecies, PixelColorKey, PixelGrid } from './types';

const GRID_SIZE = 16;

export const PIXEL_PALETTE_VARS: Record<
  Exclude<PixelColorKey, 'transparent'>,
  string
> = {
  crab: 'var(--px-crab)',
  bot: 'var(--px-bot)',
  penguin: 'var(--px-penguin)',
  astro: 'var(--px-astro)',
  hermes: 'var(--px-hermes)',
  gold: 'var(--px-gold)',
  pi: 'var(--px-pi)',
  cream: 'var(--px-cream)',
  screen: 'var(--px-screen)',
  dark: 'var(--px-dark)',
  white: 'var(--px-white)',
  green: 'var(--px-green)',
  amber: 'var(--px-amber)',
  red: 'var(--px-red)',
  blue: 'var(--px-blue)',
  pink: 'var(--px-pink)',
};

export const SPECIES_META = {
  claude: {
    label: 'Claude',
    defaultRole: 'Software Architect',
    defaultModel: 'claude-sonnet-4',
    badge: 'CRAB',
  },
  codex: {
    label: 'Codex',
    defaultRole: 'Code Engineer',
    defaultModel: 'gpt-5-codex',
    badge: 'BOT',
  },
  opencode: {
    label: 'OpenCode',
    defaultRole: 'Open Source Engineer',
    defaultModel: 'qwen3-coder',
    badge: 'PENGUIN',
  },
  antigravity: {
    label: 'Antigravity',
    defaultRole: 'Research Engineer',
    defaultModel: 'gemini-2.5-pro',
    badge: 'ASTRO',
  },
  hermes: {
    label: 'Hermes',
    defaultRole: 'Agent Orchestrator',
    defaultModel: 'hermes-3',
    badge: 'HERMES',
  },
  pi: {
    label: 'Pi',
    defaultRole: 'Study Assistant',
    defaultModel: 'gpt-4.1-mini',
    badge: 'PI',
  },
} as const satisfies Record<
  PetSpecies,
  {
    label: string;
    defaultRole: string;
    defaultModel: string;
    badge: string;
  }
>;

const PIXEL_COLOR_KEYS: ReadonlySet<string> = new Set([
  'transparent',
  ...Object.keys(PIXEL_PALETTE_VARS),
]);

/** Create a square grid with independently allocated rows. */
export function createEmptyGrid(size: number = GRID_SIZE): PixelGrid {
  if (!Number.isSafeInteger(size) || size <= 0) {
    throw new RangeError('Grid size must be a positive safe integer.');
  }

  return Array.from({ length: size }, () =>
    Array<PixelColorKey>(size).fill('transparent'),
  );
}

/** Copy every row so editor operations cannot mutate the source grid. */
export function cloneGrid(grid: PixelGrid): PixelGrid {
  return grid.map((row) => [...row]);
}

/** Reflect pixels across the vertical axis without modifying the source. */
export function mirrorGridHorizontal(grid: PixelGrid): PixelGrid {
  return grid.map((row) => [...row].reverse());
}

/**
 * Validate an untrusted 16 × 16 figure, including every individual cell.
 * Indexed traversal deliberately rejects sparse arrays and missing rows.
 */
export function validatePixelGrid(grid: unknown): grid is PixelGrid {
  if (!Array.isArray(grid) || grid.length !== GRID_SIZE) {
    return false;
  }

  for (let rowIndex = 0; rowIndex < GRID_SIZE; rowIndex += 1) {
    const row: unknown = grid[rowIndex];

    if (!Array.isArray(row) || row.length !== GRID_SIZE) {
      return false;
    }

    for (let colIndex = 0; colIndex < GRID_SIZE; colIndex += 1) {
      const pixel: unknown = row[colIndex];

      if (typeof pixel !== 'string' || !PIXEL_COLOR_KEYS.has(pixel)) {
        return false;
      }
    }
  }

  return true;
}

/** One-character palette used only to author the built-in pixel matrices. */
const SPRITE_LEGEND: Readonly<Record<string, PixelColorKey>> = {
  '.': 'transparent',
  C: 'crab',
  B: 'bot',
  P: 'penguin',
  A: 'astro',
  H: 'hermes',
  G: 'gold',
  I: 'pi',
  K: 'cream',
  S: 'screen',
  D: 'dark',
  W: 'white',
  g: 'green',
  a: 'amber',
  r: 'red',
  b: 'blue',
  p: 'pink',
};

type SpriteRows = readonly [
  string, string, string, string,
  string, string, string, string,
  string, string, string, string,
  string, string, string, string,
];

/** Decode and check each built-in sprite once when the module loads. */
function defineSprite(species: PetSpecies, rows: SpriteRows): PixelGrid {
  return rows.map((row, rowIndex) => {
    if (row.length !== GRID_SIZE) {
      throw new Error(
        `Invalid ${species} sprite width at row ${rowIndex}: ${row.length}.`,
      );
    }

    return Array.from(row, (symbol, colIndex): PixelColorKey => {
      const color = SPRITE_LEGEND[symbol];

      if (color === undefined) {
        throw new Error(
          `Unknown ${species} sprite symbol at ${rowIndex},${colIndex}.`,
        );
      }

      return color;
    });
  });
}

export const DEFAULT_SPRITES: Record<PetSpecies, PixelGrid> = {
  // Crab: raised pincers, stalk eyes, rounded shell, and six walking legs.
  claude: defineSprite('claude', [
    '................',
    '..CC........CC..',
    '.CC.C......C.CC.',
    '.CCCC......CCCC.',
    '..CC..CC.CC.CC..',
    '...C..WD.DW.C...',
    '...CCCCCCCCCC...',
    '..CCKCCCCCCKCC..',
    '.CCCCCCCCCCCCCC.',
    'CC.CCCCD DCCC.CC'.replace(' ', 'C'),
    '...CCCCDDCCCC...',
    '.CC.CCCCCCCC.CC.',
    'C..CC.CCCC.CC..C',
    '..CC..C..C..CC..',
    '.CC..CC..CC..CC.',
    '................',
  ]),

  // Robot: signal antenna, blue casing, illuminated visor, and tread feet.
  codex: defineSprite('codex', [
    '.......gg.......',
    '.......gg.......',
    '.......DD.......',
    '....BBBBBBBB....',
    '...BWWBBBBBBB...',
    '..BBSSSSSSSSBB..',
    '.DBBSggSSggSBBD.',
    '.DBBSggSSggSBBD.',
    '..BBSSSggSSSBB..',
    '...BBBBBBBBBB...',
    '.....DDDDDD.....',
    '..BB.BBggBB.BB..',
    '..BB.BBBBBB.BB..',
    '..DD.BBDDBB.DD..',
    '....BBB..BBB....',
    '....DDD..DDD....',
  ]),

  // Penguin: dark hood, pale face, amber beak, flippers, and webbed feet.
  opencode: defineSprite('opencode', [
    '................',
    '......DDDD......',
    '....DDPPPPDD....',
    '...DDPPPPPPDD...',
    '...DPPWWWWPPD...',
    '..DPPWDWWDWPPD..',
    '..DPPWDWWDWPPD..',
    '..DPPWWaaWWPPD..',
    '..DPPWaaaaWPPD..',
    '.DDPPWWWWWWPPDD.',
    '.DPDWWWWWWWWDPD.',
    'DPPDWWWWWWWWDPPD',
    '...DPWWWWWWPD...',
    '....DDPPPPDD....',
    '...aaaa..aaaa...',
    '..aaaaa..aaaaa..',
  ]),

  // Astronaut: orange pressure suit, reflective visor, and twin thrusters.
  antigravity: defineSprite('antigravity', [
    '...........a....',
    '......AAAA.D....',
    '....AAKKKKAA....',
    '...AAWWAAAAAA...',
    '..AAASSSSSSAAA..',
    '..AASWWSSSSSAA..',
    '..AASWSSSSbSAA..',
    '..AASSSSSbbSAA..',
    '...AASSSSSSAA...',
    '....AAAAAAAA....',
    '..AA.KKKKKK.AA..',
    '.AAA.ASgrSA.AAA.',
    '.KK..AAAAAA..KK.',
    '.....AA..AA.....',
    '....KKK..KKK....',
    '.....a....a.....',
  ]),

  // Messenger: gold winged helmet, green cloak, and a sealed letter.
  hermes: defineSprite('hermes', [
    '................',
    '.WW..........WW.',
    '..WW..GGGG..WW..',
    '.WWWWGGGGGGWWWW.',
    '..WWGGGKKGGGWW..',
    '...GGGGGGGGGG...',
    '...HHKKKKKKHH...',
    '...HKDKKKKDKH...',
    '...HKDKKKKDKH...',
    '....HKKDDKKH....',
    '...HHHHGGHHHH...',
    '..HHHWWWWWW HHH..'.replace(' ', ''),
    '..HHHWGWWGWHHH..',
    '.HHHHWWGGWWHHHH.',
    '....HHHHHHHH....',
    '....GG....GG....',
  ]),

  // Violet study familiar: pointed ears, whiskers, curled tail, and Pi crest.
  pi: defineSprite('pi', [
    '................',
    '...I........I...',
    '...II......II...',
    '...IpIIIIIIpI...',
    '..IIIIIIIIIIII..',
    '..IIKKKKKKKKII..',
    '..IIKDDKKDDKII..',
    '..IIKDDKKDDKII..',
    '...IKKKppKKKI...',
    '.IIIKKKDDKKKIII.',
    '....IIIIIIII..II',
    '....IIGGGGII...I',
    '....IIGIIGII..II',
    '....IIGIIGII.II.',
    '....III..IIIII..',
    '...KKK....KKK...',
  ]),
};
