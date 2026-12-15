import type { EnemyKind, Lane, Point } from './model.ts';
import { redCliffBridgeNight, redCliffFirstNight, redCliffGroups, redCliffLastNight, redCliffWardenNight, stoneBridgePoint } from './red-cliff.ts';
export { expeditionRockfalls, rockfallRadius, rockfallWarningMs } from './red-cliff.ts';

export type ExpeditionEnemy = 'jangseung-warden' | 'imugi' | 'frost-demon' | 'soul-stone'
  | 'wraith-general' | 'cursed-warden' | 'black-dragon' | 'wall-ram' | 'red-cliff-warden' | 'red-cliff-giant';

type EnemyDefinition = { name: string; hp: number; speed: number; damage: number; cooldown: number };

export const EXPEDITION_ENEMIES: Record<ExpeditionEnemy, EnemyDefinition> = {
  'jangseung-warden': { name: '장승 파수꾼', hp: 360, speed: 0.44, damage: 22, cooldown: 1600 },
  imugi: { name: '천년 이무기', hp: 485, speed: 0.48, damage: 24, cooldown: 1550 },
  'frost-demon': { name: '설령 산귀', hp: 535, speed: 0.58, damage: 23, cooldown: 1400 },
  'soul-stone': { name: '봉혼석', hp: 74, speed: 0.47, damage: 8, cooldown: 1400 },
  'wraith-general': { name: '원혼 대장군', hp: 605, speed: 0.46, damage: 26, cooldown: 1670 },
  'cursed-warden': { name: '저주받은 수문장', hp: 690, speed: 0.40, damage: 28, cooldown: 1850 },
  'black-dragon': { name: '흑룡', hp: 960, speed: 0.44, damage: 30, cooldown: 1800 },
  'wall-ram': { name: '벽추 목각', hp: 112, speed: 0.4, damage: 16, cooldown: 1400 },
  'red-cliff-warden': { name: '홍암 파수꾼', hp: 900, speed: 0.42, damage: 24, cooldown: 1700 },
  'red-cliff-giant': { name: '적석 거인', hp: 1210, speed: 0.40, damage: 26, cooldown: 1700 },
};

export type ExpeditionRegionId = 'valley' | 'ferry' | 'snow' | 'spirits' | 'citadel' | 'red-cliff';

type Region = {
  id: ExpeditionRegionId;
  name: string;
  firstNight: number;
  lastNight: number;
  lanes: Record<Lane, string>;
  dayTint: number;
  nightTint: number;
};

const regions: readonly Region[] = [
  { id: 'valley', name: '안개 계곡', firstNight: 25, lastNight: 36, lanes: { west: '서쪽 돌고개', east: '동쪽 숲길' }, dayTint: 0xc7dbcb, nightTint: 0x819fa9 },
  { id: 'ferry', name: '달빛 나루', firstNight: 37, lastNight: 48, lanes: { west: '북쪽 나루', east: '남쪽 여울' }, dayTint: 0xc1d7de, nightTint: 0x779bc0 },
  { id: 'snow', name: '설령산성', firstNight: 49, lastNight: 60, lanes: { west: '서쪽 설벽', east: '동쪽 골짜기' }, dayTint: 0xe0eef9, nightTint: 0x99b2d0 },
  { id: 'spirits', name: '귀곡령', firstNight: 61, lastNight: 72, lanes: { west: '서쪽 고분길', east: '동쪽 사찰길' }, dayTint: 0xc5b9d9, nightTint: 0x907ea9 },
  { id: 'citadel', name: '검은 도성', firstNight: 73, lastNight: 96, lanes: { west: '서쪽 공성로', east: '동쪽 공성로' }, dayTint: 0xbebbc5, nightTint: 0x938aa0 },
  { id: 'red-cliff', name: '적석 협곡', firstNight: redCliffFirstNight, lastNight: redCliffLastNight, lanes: { west: '서쪽 비탈', east: '동쪽 골짜기' }, dayTint: 0xf1c2a6, nightTint: 0xb8a0aa },
];

export function expeditionRegion(night: number): Region | null {
  return regions.find(({ firstNight, lastNight }) => night >= firstNight && night <= lastNight) ?? null;
}

function waypoints(lane: Lane, pairs: readonly [number, number][]): readonly Point[] {
  return [
    ...pairs.map(([x, y]) => ({ x, y })),
    { x: lane === 'west' ? 7 : 17, y: 10 }, { x: 12, y: 10 }, { x: 12, y: 9 },
  ];
}

const routes: Record<ExpeditionRegionId, Record<Lane, readonly Point[]>> = {
  valley: {
    west: waypoints('west', [[1, 4], [4, 4], [4, 10]]),
    east: waypoints('east', [[22, 13], [20, 13], [20, 10]]),
  },
  ferry: {
    west: waypoints('west', [[1, 5], [3, 5], [3, 10]]),
    east: waypoints('east', [[23, 15], [21, 15], [21, 10]]),
  },
  snow: {
    west: waypoints('west', [[2, 15], [6, 15], [6, 10]]),
    east: waypoints('east', [[23, 5], [19, 5], [19, 10]]),
  },
  spirits: {
    west: waypoints('west', [[1, 13], [3, 13], [3, 11], [5, 11], [5, 10]]),
    east: waypoints('east', [[23, 6], [22, 6], [22, 9], [19, 9], [19, 10]]),
  },
  citadel: {
    west: waypoints('west', [[1, 9], [5, 9], [5, 10]]),
    east: waypoints('east', [[23, 11], [20, 11], [20, 10]]),
  },
  'red-cliff': {
    west: waypoints('west', [[1, 5], [5, 5], [5, 10]]),
    east: waypoints('east', [[22, 14], [21, 14], [21, 10]]),
  },
};

const ferryAlternates: Record<Lane, readonly Point[]> = {
  west: waypoints('west', [[1, 7], [5, 7], [5, 10]]),
  east: waypoints('east', [[23, 12], [19, 12], [19, 10]]),
};

const stoneBridgeApproach = waypoints('east', [[23, stoneBridgePoint.y], [stoneBridgePoint.x, stoneBridgePoint.y],
  [stoneBridgePoint.x, 10], [21, 10]]);

export function expeditionRouteWaypoints(night: number, lane: Lane, variant = 0): readonly Point[] | null {
  const region = expeditionRegion(night);
  if (!region) return null;
  if (region.id === 'red-cliff' && night >= redCliffBridgeNight && lane === 'east' && variant === 1) return stoneBridgeApproach;
  return region.id === 'ferry' && variant === 1 ? ferryAlternates[lane] : routes[region.id][lane];
}

export function isCitadelInner({ x, y }: Point): boolean {
  return x >= 10 && x <= 14 && y >= 12 && y <= 13;
}

const bosses: Readonly<Partial<Record<number, ExpeditionEnemy>>> = {
  36: 'jangseung-warden', 48: 'imugi', 60: 'frost-demon', 72: 'wraith-general', 84: 'cursed-warden', 96: 'black-dragon',
  [redCliffWardenNight]: 'red-cliff-warden', [redCliffLastNight]: 'red-cliff-giant',
};

export function expeditionBoss(night: number): ExpeditionEnemy | undefined {
  return bosses[night];
}

const winds: Readonly<Partial<Record<number, Lane>>> = {
  50: 'west', 51: 'east', 52: 'west', 53: 'east', 54: 'west', 56: 'west',
  57: 'east', 58: 'east', 59: 'west', 60: 'east',
};

export function expeditionWind(night: number): Lane | undefined {
  return winds[night];
}

type Siege = { lane: Lane; time: number };
const strikes: Readonly<Partial<Record<number, readonly Siege[]>>> = {
  75: [{ lane: 'west', time: 10_500 }],
  76: [{ lane: 'east', time: 14_000 }],
  77: [{ lane: 'east', time: 17_000 }],
  78: [{ lane: 'west', time: 12_000 }, { lane: 'east', time: 25_000 }],
  79: [{ lane: 'west', time: 10_000 }, { lane: 'west', time: 28_000 }],
  82: [{ lane: 'east', time: 12_000 }, { lane: 'west', time: 28_000 }],
  86: [{ lane: 'west', time: 14_000 }],
  89: [{ lane: 'west', time: 13_000 }],
  92: [{ lane: 'east', time: 17_000 }],
  95: [{ lane: 'west', time: 11_000 }, { lane: 'east', time: 26_000 }],
};

export function expeditionSieges(night: number): readonly Siege[] {
  return strikes[night] ?? [];
}

const formations = {
  scouts: { interval: 900, kinds: ['bandit', 'bandit', 'wolf', 'goblin', 'bandit', 'spider'] },
  raiders: { interval: 760, kinds: ['goblin', 'goblin', 'bandit', 'wolf', 'goblin', 'spider'] },
  wolves: { interval: 680, kinds: ['wolf', 'wolf', 'wolf', 'spider', 'wolf', 'spider'] },
  spiders: { interval: 630, kinds: ['spider', 'spider', 'wolf', 'spider', 'goblin', 'spider'] },
  heavy: { interval: 1050, kinds: ['effigy', 'effigy', 'goblin', 'spider', 'effigy', 'goblin'] },
  sappers: { interval: 950, kinds: ['effigy', 'siege-effigy', 'goblin', 'effigy', 'spider', 'goblin'] },
  vanguard: { interval: 780, kinds: ['effigy', 'standard-bearer', 'wolf', 'wolf', 'spider', 'goblin'] },
  ghosts: { interval: 840, kinds: ['specter', 'specter', 'spider', 'specter', 'goblin', 'specter'] },
  warded: { interval: 920, kinds: ['specter', 'soul-stone', 'specter', 'specter', 'effigy', 'specter'] },
  wardedRear: { interval: 820, kinds: ['effigy', 'specter', 'specter', 'soul-stone', 'specter', 'spider'] },
  escort: { interval: 870, kinds: ['effigy', 'standard-bearer', 'goblin', 'specter', 'spider', 'effigy'] },
} satisfies Record<string, { interval: number; kinds: EnemyKind[] }>;

type Formation = keyof typeof formations;
type Arrival = { lane: Lane; interval: number; kinds: EnemyKind[]; variant?: 0 | 1 };
type Group = Arrival & { time: number };

function group(lane: Lane, formation: Formation, amount: number, variant?: 0 | 1): Arrival {
  const { interval, kinds } = formations[formation];
  return { lane, interval, kinds: kinds.slice(0, amount), variant };
}

const west = (kind: Formation, count: number, variant?: 0 | 1) => group('west', kind, count, variant);
const east = (kind: Formation, count: number, variant?: 0 | 1) => group('east', kind, count, variant);
const leader = (lane: Lane, kind: ExpeditionEnemy): Arrival => ({ lane, interval: 900, kinds: [kind] });

const nights: Readonly<Partial<Record<number, readonly Arrival[]>>> = {
  25: [west('scouts', 4), east('wolves', 3), west('raiders', 4), west('scouts', 3)],
  26: [east('wolves', 5), west('scouts', 3), east('wolves', 4), east('spiders', 4)],
  27: [west('scouts', 5), west('scouts', 5), east('wolves', 3), west('raiders', 5)],
  28: [east('ghosts', 4), west('raiders', 4), east('ghosts', 4), west('scouts', 5)],
  29: [east('vanguard', 4), west('scouts', 4), east('wolves', 5), west('heavy', 5)],
  30: [west('heavy', 5), east('spiders', 4), west('raiders', 5), east('vanguard', 5), west('sappers', 4)],
  31: [east('spiders', 5), west('heavy', 5), east('vanguard', 5), west('scouts', 4), east('ghosts', 5)],
  32: [west('heavy', 5), west('spiders', 5), east('ghosts', 4), west('sappers', 5), east('wolves', 4)],
  33: [west('scouts', 3), east('vanguard', 6), east('spiders', 6), west('heavy', 4), east('ghosts', 5)],
  34: [west('vanguard', 5), east('vanguard', 5), west('heavy', 5), east('wolves', 6), west('raiders', 5)],
  35: [west('sappers', 6), east('ghosts', 5), west('heavy', 5), east('ghosts', 5), west('raiders', 6)],
  36: [west('sappers', 4), west('heavy', 4), leader('west', 'jangseung-warden'), east('spiders', 6), west('raiders', 5), east('ghosts', 5)],

  37: [west('scouts', 4), west('raiders', 5), west('heavy', 4), west('scouts', 3)],
  38: [east('wolves', 5), east('wolves', 5), west('scouts', 3), east('spiders', 4)],
  39: [west('scouts', 4), east('wolves', 5, 1), west('heavy', 4), east('ghosts', 5, 1)],
  40: [east('vanguard', 5, 1), west('raiders', 4), east('spiders', 5, 1), west('scouts', 4)],
  41: [west('heavy', 5), east('ghosts', 4), west('sappers', 5, 1), east('ghosts', 4, 1)],
  42: [west('raiders', 5), east('ghosts', 5, 1), west('heavy', 4, 1), east('vanguard', 5), west('sappers', 4)],
  43: [east('spiders', 5, 1), west('heavy', 4), east('wolves', 6), west('raiders', 5, 1), east('ghosts', 5)],
  44: [west('vanguard', 5), east('vanguard', 5, 1), west('heavy', 5, 1), east('wolves', 5), west('ghosts', 5)],
  45: [west('raiders', 6), east('ghosts', 5, 1), west('sappers', 5, 1), east('ghosts', 5), west('heavy', 5)],
  46: [east('wolves', 6), east('ghosts', 5, 1), west('raiders', 4), east('vanguard', 5), west('sappers', 5, 1)],
  47: [west('heavy', 6, 1), east('ghosts', 5), west('sappers', 5), east('vanguard', 5, 1), west('raiders', 5)],
  48: [west('sappers', 5), east('ghosts', 5, 1), leader('west', 'imugi'), east('vanguard', 5), west('heavy', 5, 1), east('ghosts', 5, 1)],

  49: [west('scouts', 4), east('wolves', 4), west('heavy', 4), east('spiders', 4)],
  50: [east('wolves', 5), west('heavy', 4), east('spiders', 5), west('scouts', 4)],
  51: [west('raiders', 5), east('wolves', 5), west('heavy', 5), east('spiders', 4)],
  52: [west('heavy', 5), east('raiders', 5), west('sappers', 4), east('raiders', 5)],
  53: [east('vanguard', 5), west('scouts', 4), east('wolves', 6), west('heavy', 5)],
  54: [west('raiders', 5), east('ghosts', 5), west('sappers', 5), east('vanguard', 4), west('heavy', 5)],
  55: [east('wolves', 6), west('scouts', 4), east('spiders', 5), west('heavy', 5), east('wolves', 5)],
  56: [west('heavy', 5), east('ghosts', 6), west('raiders', 5), east('ghosts', 5), west('sappers', 5)],
  57: [east('wolves', 5), west('sappers', 5), west('heavy', 6), east('vanguard', 5), west('raiders', 5)],
  58: [west('vanguard', 5), east('spiders', 5), west('sappers', 6), east('ghosts', 5), west('heavy', 5)],
  59: [west('raiders', 6), east('vanguard', 5), west('sappers', 6), east('heavy', 5), west('raiders', 5)],
  60: [east('wolves', 5), west('sappers', 5), leader('east', 'frost-demon'), west('heavy', 5), east('raiders', 5), west('ghosts', 5)],

  61: [west('ghosts', 4), west('ghosts', 4), east('scouts', 3), west('ghosts', 4)],
  62: [east('spiders', 5), west('ghosts', 4), east('spiders', 4), west('raiders', 4)],
  63: [west('warded', 4), east('wolves', 4), west('ghosts', 5), east('spiders', 4)],
  64: [east('wardedRear', 5), west('heavy', 4), east('ghosts', 5), west('raiders', 4)],
  65: [west('raiders', 5), east('warded', 5), west('sappers', 4), east('ghosts', 5)],
  66: [west('warded', 5), east('wardedRear', 5), west('ghosts', 5), east('wolves', 4), west('heavy', 5)],
  67: [east('warded', 5), west('wolves', 6), east('ghosts', 5), west('spiders', 5), east('heavy', 4)],
  68: [west('warded', 5), west('vanguard', 5), east('ghosts', 5), west('raiders', 5), east('spiders', 6)],
  69: [east('wardedRear', 6), west('heavy', 5), east('ghosts', 5), west('vanguard', 5), east('sappers', 5)],
  70: [west('warded', 5), east('wardedRear', 5), west('raiders', 5), east('ghosts', 6), west('sappers', 5)],
  71: [east('wardedRear', 6), west('ghosts', 6), east('warded', 5), west('raiders', 5), east('heavy', 5)],
  72: [east('warded', 5), west('ghosts', 5), leader('east', 'wraith-general'), west('sappers', 5), east('wardedRear', 5), west('vanguard', 5)],

  73: [west('sappers', 4), east('scouts', 4), west('heavy', 4), east('wolves', 4)],
  74: [west('scouts', 4), east('vanguard', 5), west('raiders', 5), east('wolves', 4)],
  75: [west('sappers', 5), east('scouts', 4), west('heavy', 5), east('spiders', 4)],
  76: [west('warded', 5), east('sappers', 5), west('ghosts', 5), east('raiders', 4)],
  77: [west('vanguard', 5), east('sappers', 5), west('escort', 5), east('wolves', 5)],
  78: [west('sappers', 5), east('heavy', 5), west('raiders', 5), east('sappers', 5), west('ghosts', 4)],
  79: [east('wolves', 4), west('sappers', 5), east('ghosts', 5), west('heavy', 6), west('raiders', 5)],
  80: [west('escort', 6), east('ghosts', 5), west('heavy', 6), east('wolves', 5), west('sappers', 5)],
  81: [west('raiders', 6), east('warded', 5), west('sappers', 5), east('ghosts', 5), west('heavy', 5)],
  82: [east('sappers', 5), west('vanguard', 5), east('ghosts', 5), west('sappers', 6), east('raiders', 5)],
  83: [west('heavy', 6), east('escort', 6), west('sappers', 5), east('ghosts', 5), west('vanguard', 5)],
  84: [west('sappers', 5), east('ghosts', 5), leader('west', 'cursed-warden'), east('escort', 5), west('heavy', 5), east('wolves', 5)],

  85: [east('scouts', 4), west('raiders', 4), east('wolves', 5), west('heavy', 5)],
  86: [east('wolves', 5), west('sappers', 5), east('spiders', 5), west('heavy', 5), east('ghosts', 4)],
  87: [west('vanguard', 5), east('warded', 5), west('escort', 5), east('ghosts', 5), west('heavy', 5)],
  88: [east('heavy', 6), west('wolves', 5), east('sappers', 5), west('spiders', 5), east('ghosts', 5)],
  89: [west('sappers', 6), east('vanguard', 5), west('heavy', 5), east('escort', 5), west('raiders', 5)],
  90: [east('escort', 5), west('heavy', 6), east('warded', 5), west('sappers', 5), east('ghosts', 5)],
  91: [west('vanguard', 5), east('wolves', 5), west('sappers', 5), east('warded', 5), west('heavy', 5)],
  92: [west('warded', 6), east('sappers', 5), west('ghosts', 6), east('heavy', 5), west('raiders', 5)],
  93: [east('wolves', 6), west('spiders', 5), east('heavy', 5), west('sappers', 6), east('escort', 5)],
  94: [west('vanguard', 6), east('wardedRear', 6), west('escort', 5), east('ghosts', 5), west('heavy', 5)],
  95: [west('sappers', 5), east('raiders', 6), west('heavy', 6), east('warded', 5), west('escort', 5), east('wolves', 4)],
  96: [west('escort', 5), east('warded', 5), leader('west', 'black-dragon'), east('ghosts', 5), west('sappers', 5), east('heavy', 5)],
};

const arrivalTimes = [1200, 6300, 13_200, 21_600, 30_900, 40_600];
const snowPressureTimes: Readonly<Partial<Record<number, readonly number[]>>> = {
  54: [1200, 3100, 5400, 8500, 11_600],
  56: [1440, 3350, 5640, 8700, 11_840],
};

export function expeditionGroups(night: number): Group[] {
  if (night >= redCliffFirstNight) return redCliffGroups(night);
  return (nights[night] ?? []).map((arrival, index) => ({
    ...arrival,
    time: snowPressureTimes[night]?.[index] ?? arrivalTimes[index] + ((night + index * 3) % 6) * 120,
  }));
}
