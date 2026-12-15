const path = `${import.meta.env.BASE_URL}art/illustrated-128/`;

const buildings = [
  'gate', 'house', 'farm', 'well', 'sawmill', 'barracks', 'tower', 'palisade',
  'market', 'shrine', 'temple', 'workshop', 'archery', 'smithy', 'stonewall',
  'tower-flame', 'tower-marksman', 'tower-exorcist',
];
const landscape = [
  'tile-red-cliff', 'red-cliff-grass-alt', 'red-cliff-path', 'red-cliff-rock',
  'red-cliff-water', 'red-cliff-forest', 'red-cliff-field', 'red-cliff-paving',
  'pine', 'boulder', 'lantern', 'red-cliff-stone-bridge',
];
const units = [
  'spearman', 'archer', 'armored', 'goblin', 'effigy', 'spider', 'wolf',
  'bandit', 'standard-bearer', 'wall-ram', 'red-cliff-giant',
];
const poses = ['idle', 'move', 'attack', 'fall'];
const spriteKeys = new Set([
  ...buildings, ...landscape, ...units.flatMap((unit) => poses.map((pose) => `${unit}-${pose}`)),
  'fx-smash',
]);

export const illustrated128Style = 'illustrated-128';
const texture = (key: string) => `${illustrated128Style}-${key}`;
const spriteURL = (key: string) => `${path}${key}.png`;

export const illustrated128Files = [
  ...[...spriteKeys].map((key) => ({ key: texture(key), url: spriteURL(key) })),
  { key: texture('background'), url: `${path}background.webp` },
];
export const illustrated128Texture = (key: string) => spriteKeys.has(key) ? texture(key) : key;
export const illustrated128SpriteURL = (key: string) => spriteKeys.has(key) ? spriteURL(key) : undefined;
