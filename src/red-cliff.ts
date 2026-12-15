import type { EnemyKind, Lane, Point } from './model.ts';

export const redCliffFirstNight = 97;
export const redCliffWardenNight = 112;
export const redCliffBridgeNight = 113;
export const redCliffLastNight = 128;
export const stoneBridgePoint = { x: 22, y: 11 } as const;
export const giantSmashRadius = 2;

const formations = {
  K: { interval: 700, kinds: ['wolf', 'wolf', 'spider', 'wolf', 'spider'] },
  R: { interval: 900, kinds: ['bandit', 'bandit', 'wolf', 'goblin', 'bandit'] },
  M: { interval: 950, kinds: ['goblin', 'effigy', 'goblin', 'effigy', 'spider', 'goblin'] },
  W: { interval: 1000, kinds: ['goblin', 'wall-ram', 'bandit', 'effigy', 'spider'] },
  F: { interval: 850, kinds: ['goblin', 'standard-bearer', 'wolf', 'goblin', 'effigy'] },
} satisfies Record<string, { interval: number; kinds: EnemyKind[] }>;

const timings = {
  introduction: [3000, 16_000],
  regular: [2000, 11_000, 24_000],
  crossing: [2000, 8000, 17_000, 27_000],
  pressure: [2000, 7000, 13_000, 21_000, 29_000],
  warden: [2000, 9000, 21_000, 30_000, 54_000],
  boss: [2000, 9000, 21_000, 30_000, 37_000],
} as const;

type Formation = keyof typeof formations;
type Approach = [lane: 'A' | 'B' | 'b', formation: Formation];
type Wave = [timing: keyof typeof timings, ...approaches: Approach[]];

const nights: Readonly<Partial<Record<number, Wave>>> = {
  97: ['introduction', ['A', 'R'], ['B', 'K']],
  98: ['introduction', ['B', 'K'], ['A', 'R']],
  99: ['regular', ['A', 'R'], ['A', 'M'], ['B', 'K']],
  100: ['introduction', ['A', 'R'], ['B', 'M']],
  101: ['regular', ['A', 'W'], ['B', 'K'], ['A', 'R']],
  102: ['regular', ['B', 'F'], ['B', 'R'], ['A', 'M']],
  103: ['crossing', ['A', 'M'], ['B', 'K'], ['A', 'R'], ['B', 'F']],
  104: ['crossing', ['B', 'R'], ['A', 'W'], ['B', 'K'], ['A', 'M']],
  105: ['introduction', ['B', 'R'], ['A', 'M']],
  106: ['regular', ['A', 'M'], ['B', 'K'], ['B', 'W']],
  107: ['crossing', ['B', 'K'], ['A', 'R'], ['A', 'F'], ['B', 'M']],
  108: ['crossing', ['A', 'W'], ['B', 'R'], ['B', 'M'], ['A', 'K']],
  109: ['crossing', ['B', 'W'], ['A', 'F'], ['B', 'R'], ['B', 'K']],
  110: ['pressure', ['A', 'R'], ['B', 'K'], ['A', 'W'], ['B', 'F'], ['A', 'M']],
  111: ['regular', ['A', 'W'], ['B', 'K'], ['A', 'M']],
  112: ['warden', ['A', 'M'], ['B', 'K'], ['A', 'W'], ['B', 'R'], ['A', 'F']],
  113: ['introduction', ['b', 'R'], ['A', 'K']],
  114: ['regular', ['B', 'K'], ['b', 'R'], ['A', 'M']],
  115: ['regular', ['A', 'F'], ['b', 'W'], ['B', 'K']],
  116: ['crossing', ['b', 'K'], ['A', 'M'], ['b', 'R'], ['B', 'F']],
  117: ['regular', ['b', 'W'], ['A', 'K'], ['A', 'M']],
  118: ['crossing', ['A', 'R'], ['B', 'W'], ['b', 'M'], ['A', 'K']],
  119: ['pressure', ['B', 'K'], ['b', 'M'], ['A', 'R'], ['b', 'W'], ['A', 'F']],
  120: ['crossing', ['A', 'F'], ['b', 'W'], ['B', 'K'], ['A', 'M']],
  121: ['introduction', ['A', 'K'], ['b', 'R']],
  122: ['regular', ['b', 'K'], ['b', 'W'], ['A', 'M']],
  123: ['crossing', ['B', 'F'], ['A', 'R'], ['b', 'M'], ['B', 'W']],
  124: ['crossing', ['A', 'W'], ['b', 'F'], ['A', 'R'], ['B', 'K']],
  125: ['pressure', ['b', 'W'], ['A', 'M'], ['B', 'K'], ['A', 'F'], ['b', 'R']],
  126: ['crossing', ['B', 'W'], ['b', 'M'], ['A', 'R'], ['B', 'K']],
  127: ['regular', ['b', 'M'], ['A', 'W'], ['B', 'K']],
  128: ['boss', ['b', 'M'], ['A', 'K'], ['B', 'W'], ['A', 'R'], ['b', 'F']],
};

type Group = { lane: Lane; time: number; interval: number; kinds: EnemyKind[]; variant?: 1 };

export function redCliffGroups(night: number): Group[] {
  const wave = nights[night];
  if (!wave) return [];
  const [profile, ...approaches] = wave;
  const groups = approaches.map<Group>(([approach, formation], index) => ({
    lane: approach === 'A' ? 'west' as const : 'east' as const,
    time: timings[profile][index],
    ...(approach === 'b' ? { variant: 1 } : {}),
    ...formations[formation],
  }));
  if (profile === 'warden') groups.splice(2, 0, { lane: 'west', time: 14_000, interval: 900, kinds: ['red-cliff-warden'] });
  if (profile === 'boss') groups.splice(2, 0, { lane: 'east', variant: 1, time: 14_000, interval: 900, kinds: ['red-cliff-giant'] });
  return groups;
}

export const rockfallPoints: Record<Lane, Point> = {
  west: { x: 6, y: 9 },
  east: { x: 18, y: 11 },
};
export const rockfallRadius = 0.5;
export const rockfallWarningMs = 3200;

const rockfallLanes: Readonly<Partial<Record<number, Lane>>> = {
  100: 'west', 107: 'west', 109: 'east', 111: 'west', 117: 'west', 120: 'east', 124: 'west', 126: 'east',
};

export function expeditionRockfalls(night: number): readonly { lane: Lane; time: number; point: Point }[] {
  const lane = rockfallLanes[night];
  return lane ? [{ lane, time: 18_000, point: rockfallPoints[lane] }] : [];
}
