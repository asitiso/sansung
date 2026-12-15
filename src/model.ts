import { campaignGroups } from './campaign.ts';
import {
  EXPEDITION_ENEMIES, expeditionBoss, expeditionGroups, expeditionRegion, expeditionRockfalls, expeditionRouteWaypoints,
  expeditionSieges, expeditionWind, isCitadelInner, rockfallRadius, rockfallWarningMs,
} from './expedition.ts';
import type { ExpeditionEnemy } from './expedition.ts';
import { giantSmashRadius, redCliffBridgeNight, redCliffFirstNight, redCliffLastNight, redCliffWardenNight, rockfallPoints, stoneBridgePoint } from './red-cliff.ts';

export type Point = { x: number; y: number };
export type Lane = 'west' | 'east';
export type BuildKind = 'gate' | 'house' | 'farm' | 'well' | 'sawmill' | 'barracks' | 'tower' | 'palisade'
  | 'market' | 'shrine' | 'temple' | 'workshop' | 'archery' | 'smithy';
export type EnemyKind = 'bandit' | 'wolf' | 'goblin' | 'specter' | 'spider' | 'effigy' | 'black-tiger'
  | 'standard-bearer' | 'goblin-king' | 'siege-effigy' | ExpeditionEnemy;
export type TroopKind = 'spearman' | 'archer' | 'armored';
export type Terrain = 'grass' | 'field' | 'forest' | 'rock' | 'water' | 'bridge' | 'path';
type OpeningTraitId = 'harvest' | 'volley' | 'stronghold';
type LaterTraitId = 'resupply' | 'rampart' | 'sentries';
export type FrontierTraitId = 'granary-reserve' | 'mason-aid' | 'spirit-bond' | 'gate-ward' | 'route-supply' | 'arrow-stock';
type CampaignTraitId = 'mountain-provisions' | 'mason-mastery' | 'flame-spread' | 'eagle-eye' | 'temple-rite' | 'guardian-breath';
export type TraitId = OpeningTraitId | LaterTraitId | FrontierTraitId | CampaignTraitId;
export type TowerBranch = 'flame' | 'marksman' | 'exorcist';
export type GuardianId = 'white-tiger' | 'black-tortoise';
export type Phase = 'day' | 'evening' | 'battle' | 'guardian' | 'trait' | 'victory' | 'defeat';
export type Resources = { grain: number; wood: number; coin: number };
export type Building = Point & {
  id: number; kind: BuildKind; hp: number; maxHp: number; cooldown: number; branch?: TowerBranch; fortified?: boolean;
};
export type Troop = Point & {
  id: number; lane: Lane; hp: number; maxHp: number; homeId: number; cooldown: number; kind?: TroopKind;
};
export type Enemy = Point & {
  id: number; kind: EnemyKind; lane: Lane; hp: number; maxHp: number; progress: number; cooldown: number;
  nextPounce?: number; nextKingAction?: number; summons?: number; siegeFired?: boolean;
  variant?: 0 | 1; expeditionActions?: number; guarded?: boolean; landed?: boolean; wardenGateRockfall?: boolean;
};
export type Effect = Point & {
  id: number; kind: 'arrow' | 'hit' | 'melee' | 'fall' | 'guardian' | 'pounce' | 'smash' | 'recruit';
  toX?: number; toY?: number; age: number;
  figure?: EnemyKind | TroopKind; branch?: TowerBranch; guardian?: GuardianId;
};
type FrontierDay = 7 | 9 | 11;
type CampaignTraitDay = 15 | 19 | 23 | 31 | 43 | 55 | 67 | 79 | 91;
export type Report = {
  night: number; earned: Resources; spentGrain: number; recruited: number; repaired: number; defeated: number;
  support?: { wood: number; gateHp: number };
  towerRepaired?: number;
};
type Spawn = { time: number; kind: EnemyKind; lane: Lane; summoned?: boolean; variant?: 0 | 1 };
export type BossWarningKind = 'recruit' | 'smash' | 'warden' | 'flood' | 'charge' | 'ward' | 'siege' | 'flight' | 'landing' | 'rockfall' | 'giant-smash';

export type GameState = {
  phase: Phase;
  night: number;
  resources: Resources;
  buildings: Building[];
  troops: Troop[];
  enemies: Enemy[];
  speed: 1 | 2 | 3;
  paused: boolean;
  battle: { elapsed: number; spawned: number; total: number; defeated: number };
  selectedTrait: OpeningTraitId | null;
  laterTrait?: LaterTraitId;
  frontierTraits?: Partial<Record<FrontierDay, FrontierTraitId>>;
  campaignTraits?: Partial<Record<CampaignTraitDay, CampaignTraitId>>;
  guardian?: GuardianId;
  guardianCharge?: number;
  guardianCover?: number;
  bossWarning?: Point & { bossId: number; lane: Lane; remaining: number; total: number; kind?: BossWarningKind; from?: Point } | null;
  expeditionSiegeIndex?: number;
  report: Report | null;
  history: Report[];
  seed: number;
  effects: Effect[];
  gateShield: number;
  volleyReady: boolean;
  eveningElapsed: number;
  pendingMs: number;
  nextId: number;
  spawns: Spawn[];
};

type BuildingDefinition = { name: string; description: string; cost: Partial<Resources>; maxHp: number; unlockDay?: number };
type TraitDefinition<Id extends TraitId = TraitId> = { id: Id; name: string; description: string };
type TowerDefinition = Omit<BuildingDefinition, 'maxHp'> & { damage: number; cooldown: number };
type Bonus = Point & { label: string };
export type BuildPreview = {
  ok: boolean; reason: string; bonuses: Bonus[]; siegeRisk?: 'exposed' | 'protected'; rockfallRisk?: boolean; giantSmashRisk?: boolean;
};

export const BUILDINGS: Record<BuildKind, BuildingDefinition> = {
  gate: { name: '성문', description: '함락되면 청솔 고을을 잃습니다.', cost: {}, maxHp: 100 },
  house: { name: '초가집', description: '인구 한도 +3 · 우물과 이웃하면 +4.', cost: { wood: 8 }, maxHp: 50 },
  farm: { name: '논밭', description: '아침 곡식 +4 · 우물과 이웃하면 +6.', cost: { wood: 8 }, maxHp: 24 },
  well: { name: '우물', description: '이웃한 논밭과 초가집에 보너스를 줍니다.', cost: { wood: 5 }, maxHp: 36 },
  sawmill: { name: '벌목소', description: '숲 가장자리에서 아침마다 목재 +4.', cost: { wood: 8 }, maxHp: 46 },
  barracks: {
    name: '병영', description: '인구 여유가 있으면 창병 한 명을 즉시 배치합니다. 편제 두 자리.',
    cost: { wood: 10, coin: 4 }, maxHp: 62,
  },
  tower: { name: '망루', description: '사거리 안의 적을 활로 저지하며, 아침에 내구력을 최대 6 복구합니다.', cost: { wood: 12, coin: 6 }, maxHp: 65 },
  palisade: { name: '목책', description: '지정된 방어 칸에서 적의 진격을 막습니다.', cost: { wood: 4 }, maxHp: 56 },
  market: { name: '장터', description: '아침마다 재화 +4.', cost: { wood: 9, coin: 2 }, maxHp: 48 },
  shrine: { name: '신당', description: '숲과 맞닿으면 적을 격퇴할 때 얻는 영물 기운 +2.', cost: { wood: 8, coin: 4 }, maxHp: 36 },
  temple: { name: '사찰', description: '변이 닿는 망루가 원혼에게 주는 화살 피해 +50%.', cost: { wood: 10, coin: 6 }, maxHp: 54 },
  workshop: { name: '공방', description: '변이 닿는 목책과 석성의 아침 복구량 +12.', cost: { wood: 7, coin: 4 }, maxHp: 44 },
  archery: { name: '활터', description: '인구 여유가 있으면 궁수 한 명을 즉시 배치합니다. 편제 두 자리.', cost: { wood: 11, coin: 6 }, maxHp: 46, unlockDay: 14 },
  smithy: { name: '대장간', description: '인접한 병영의 창병 한 명을 철갑 무사로 바꾸고 활터 궁수의 화살을 강화합니다.', cost: { wood: 11, coin: 7 }, maxHp: 62, unlockDay: 16 },
};

export const TROOPS: Record<TroopKind, { name: string; maxHp: number }> = {
  spearman: { name: '창병', maxHp: 65 }, archer: { name: '궁수', maxHp: 44 }, armored: { name: '철갑 무사', maxHp: 108 },
};

export const TRAITS: readonly TraitDefinition<OpeningTraitId>[] = [
  { id: 'harvest', name: '풍년', description: '곡식 6을 받고 빈 창병 편제를 즉시 충원합니다.' },
  { id: 'volley', name: '화살비', description: '3밤에 성문 사거리로 들어온 적에게 한 차례 화살을 쏩니다.' },
  { id: 'stronghold', name: '불락산성', description: '3밤의 성문이 처음 받는 피해 20을 막습니다.' },
];

const laterTraits: readonly TraitDefinition<LaterTraitId>[] = [
  { id: 'resupply', name: '산길 수송', description: '목재 10과 재화 6을 즉시 받습니다.' },
  { id: 'rampart', name: '돌벽 보강', description: '성문을 30 수리하고 5·6밤마다 첫 피해 12를 막습니다.' },
  { id: 'sentries', name: '야간 경계', description: '5·6밤에 모든 망루의 발사 간격이 20% 짧아집니다.' },
];

const frontierTraits: readonly TraitDefinition<FrontierTraitId>[] = [
  { id: 'granary-reserve', name: '군량 비축', description: '곡식 18을 받아 비어 있는 창병 편제를 즉시 충원합니다.' },
  { id: 'mason-aid', name: '석공의 손길', description: '목재 10을 받고 성문과 방어벽 내구력을 각각 30 복구합니다.' },
  { id: 'spirit-bond', name: '산신의 언약', description: '영물 기운을 즉시 45 채웁니다.' },
  { id: 'gate-ward', name: '수문 부적', description: '이후 매일 밤 성문이 처음 받는 피해 20을 막습니다.' },
  { id: 'route-supply', name: '고갯길 보급', description: '목재 12와 재화 8을 즉시 받습니다.' },
  { id: 'arrow-stock', name: '화살 비축', description: '이후 모든 망루의 발사 간격이 15% 짧아집니다.' },
];

const campaignTraits: readonly TraitDefinition<CampaignTraitId>[] = [
  { id: 'mountain-provisions', name: '산길 군량', description: '목재 15·재화 9·곡식 12를 받고 빈 병력을 충원합니다.' },
  { id: 'mason-mastery', name: '석공의 솜씨', description: '성문과 방어벽을 30 수리하고 벽의 아침 복구량을 6 늘립니다.' },
  { id: 'flame-spread', name: '번지는 불씨', description: '화염 망루의 불길이 사방으로 0.5칸 더 번집니다.' },
  { id: 'eagle-eye', name: '매의 눈', description: '신궁 망루가 군기수와 도깨비왕에게 주는 피해가 30% 높아집니다.' },
  { id: 'temple-rite', name: '산사의 정화', description: '사찰과 맞닿은 망루의 원혼 피해 증가량이 50%에서 80%로 오릅니다.' },
  { id: 'guardian-breath', name: '영물의 숨결', description: '영물 기운을 즉시 40 채우고 이후 밤 시작 시 기운을 최소 40으로 올립니다.' },
];

export const GUARDIANS: Record<GuardianId, { name: string; description: string }> = {
  'white-tiger': { name: '백호', description: '성문에 가장 가까운 적이 있는 길을 덮쳐 그 길의 적에게 피해 56을 줍니다.' },
  'black-tortoise': { name: '현무', description: '성문 피해를 최대 45 막고 7초 동안 성문·방어벽·병력이 받는 피해를 절반으로 줄입니다.' },
};

export const TOWER_BRANCHES: Record<TowerBranch, TowerDefinition> = {
  flame: { name: '화염 망루', description: '화염 화살이 맞은 적 주변에도 피해를 줍니다.', cost: { wood: 9, coin: 5 }, damage: 24, cooldown: 1000 },
  marksman: { name: '신궁 망루', description: '사거리 +1칸. 한 적에게 더 강한 화살을 쏩니다.', cost: { wood: 10, coin: 6 }, damage: 34, cooldown: 1100 },
  exorcist: { name: '퇴마 망루', description: '부적 화살이 원혼의 피해 저항을 뚫습니다.', cost: { wood: 9, coin: 7 }, damage: 23, cooldown: 1100 },
};

export const ENEMIES: Record<EnemyKind, { name: string; hp: number; speed: number; damage: number; cooldown: number }> = {
  bandit: { name: '산적', hp: 46, speed: 0.56, damage: 10, cooldown: 1050 },
  wolf: { name: '검은 늑대', hp: 30, speed: 0.88, damage: 8, cooldown: 800 },
  goblin: { name: '도깨비', hp: 62, speed: 0.57, damage: 12, cooldown: 1000 },
  specter: { name: '원혼', hp: 42, speed: 0.63, damage: 10, cooldown: 900 },
  spider: { name: '독거미', hp: 33, speed: 1.1, damage: 7, cooldown: 700 },
  effigy: { name: '목각 요괴', hp: 82, speed: 0.46, damage: 15, cooldown: 1250 },
  'siege-effigy': { name: '공성 목각 요괴', hp: 82, speed: 0.46, damage: 15, cooldown: 1250 },
  'black-tiger': { name: '흑호', hp: 255, speed: 0.58, damage: 18, cooldown: 1650 },
  'standard-bearer': { name: '도깨비 군기수', hp: 105, speed: 0.54, damage: 11, cooldown: 1150 },
  'goblin-king': { name: '도깨비왕', hp: 620, speed: 0.41, damage: 26, cooldown: 1900 },
  ...EXPEDITION_ENEMIES,
};

export const WIDTH = 24;
export const HEIGHT = 18;
export const openingNights = 3;
export const midpointNight = 6;
export const chapterNight = 12;
export const secondChapterNight = 24;
export const blackDragonNight = 96;
export const maxNight = redCliffLastNight;
export const campaignTargetNight = 256;
export const guardianMaxCharge = 100;
export const standardBearerRadius = 2.4;
export const kingSmashRadius = 1.8;
export const siegeRange = 2;
export const soulProtectionRadius = 2.4;
export const stoneWallCost: Partial<Resources> = { wood: 10, coin: 6 };
export const stoneWallBonus = 64;
export const gateRepairCost = 4;
export const gateRepairAmount = 20;
export const GATE: Point = { x: 12, y: 9 };
export const DEFENSE_POINTS: Record<Lane, Point> = { west: { x: 8, y: 9 }, east: { x: 16, y: 9 } };
export const BARRIER_POINTS: Record<Lane, Point> = { west: { x: 7, y: 10 }, east: { x: 17, y: 10 } };

const fork = { x: 12, y: 10 };
const highGround = { x: 7, y: 8 };
const stepMs = 100;
const eveningMs = 1400;
const openingVictorySupply = 14;
const midVictorySupply = 24;
const siegeShotDamage = 24;
const bossTowerDamage = 24;
const frontierBuildings: readonly BuildKind[] = ['market', 'shrine', 'temple', 'workshop'];
const resourceKeys: (keyof Resources)[] = ['grain', 'wood', 'coin'];
const lanes: Lane[] = ['west', 'east'];
const emptyResources = (): Resources => ({ grain: 0, wood: 0, coin: 0 });
const distance = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const samePoint = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

function routeThrough(points: readonly Point[]): Point[] {
  const route = [points[0]];
  for (const end of points.slice(1)) {
    let point = route[route.length - 1];
    while (!samePoint(point, end)) {
      point = {
        x: point.x + Math.sign(end.x - point.x),
        y: point.x === end.x ? point.y + Math.sign(end.y - point.y) : point.y,
      };
      route.push(point);
    }
  }
  return route;
}

export const ROUTES: Record<Lane, Point[]> = {
  west: routeThrough([{ x: 2, y: 11 }, { x: 4, y: 11 }, { x: 4, y: 10 }, fork, GATE]),
  east: routeThrough([{ x: 22, y: 8 }, { x: 20, y: 8 }, { x: 20, y: 10 }, fork, GATE]),
};

const expeditionRoutes = new Map<string, Record<Lane, Point[]>>();

function routeMapKey(night: number, region?: ReturnType<typeof expeditionRegion>): string {
  const id = region?.id ?? 'cheongsol';
  return id === 'red-cliff' && night >= redCliffBridgeNight ? `${id}-stone-bridge` : id;
}

export function routesForNight(night: number, variant: 0 | 1 = 0): Record<Lane, Point[]> {
  const region = expeditionRegion(night);
  if (!region) return ROUTES;
  const key = `${routeMapKey(night, region)}:${variant}`;
  let routes = expeditionRoutes.get(key);
  if (!routes) {
    const west = expeditionRouteWaypoints(night, 'west', variant);
    const east = expeditionRouteWaypoints(night, 'east', variant);
    routes = { west: west ? routeThrough(west) : ROUTES.west, east: east ? routeThrough(east) : ROUTES.east };
    expeditionRoutes.set(key, routes);
  }
  return routes;
}

function laneWall(state: GameState, lane: Lane): Building | undefined {
  return state.buildings.find((building) => (
    building.kind === 'palisade' && building.hp > 0 && samePoint(building, BARRIER_POINTS[lane])
  ));
}

function towerBehindWall(tower: Point, wall: Point, lane: Lane): boolean {
  return lane === 'west' ? tower.x >= wall.x : tower.x <= wall.x;
}

function siegeRiskAt(state: GameState, site: Point): BuildPreview['siegeRisk'] {
  const routes = routesForNight(state.night);
  const alternate = routesForNight(state.night, 1);
  const threats = siegeLanes(state.night).filter((lane) => [routes[lane], alternate[lane]]
    .some((route) => route.some((point) => distance(point, site) <= siegeRange)));
  if (!threats.length) return;
  return threats.every((lane) => {
    const wall = laneWall(state, lane);
    return wall && (state.night <= blackDragonNight || wall.fortified) && towerBehindWall(site, wall, lane);
  }) ? 'protected' : 'exposed';
}

const pathCells = new Map<string, Set<number>>();

function routeCellsForNight(night: number): Set<number> {
  const key = routeMapKey(night, expeditionRegion(night));
  let cells = pathCells.get(key);
  if (!cells) {
    const normal = routesForNight(night);
    const alternate = routesForNight(night, 1);
    cells = new Set([...normal.west, ...normal.east, ...alternate.west, ...alternate.east].map(({ x, y }) => y * WIDTH + x));
    pathCells.set(key, cells);
  }
  return cells;
}

export function terrainAt(x: number, y: number, night = 1): Terrain {
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) return 'rock';
  if (night <= secondChapterNight && x === 3 && y === 11) return 'bridge';
  if (night >= 37 && night <= 48 && ((x === 3 && y === 10) || (x === 4 && y === 7)
    || (x === 21 && y === 14) || (x === 19 && y === 11))) return 'bridge';
  if (night >= redCliffBridgeNight && night <= redCliffLastNight) {
    if (x === stoneBridgePoint.x && y === stoneBridgePoint.y) return 'bridge';
    if (y === 4 && (x === 6 || x === 7)) return 'grass';
  }
  if (samePoint({ x, y }, GATE)) return 'grass';
  if (routeCellsForNight(night).has(y * WIDTH + x)) return 'path';
  const streamX = 3 + Math.floor(Math.abs(11 - y) / 4);
  if (x === streamX || (y % 4 === 2 && Math.abs(11 - y) > 4 && x === streamX - 1)) return 'water';
  if (x === 0 || y === 0 || (y < 5 && x < 8) || (y >= 16 && x < 7) || (x === 23 && y > 11)) return 'rock';
  if (x >= 20 || (x >= 15 && y < 4) || (x < 3 && y < 10) || (y >= 16 && x >= 15)) return 'forest';
  if (x >= 7 && x <= 14 && y >= 11 && y <= 15 && (x + y) % 7 !== 6) return 'field';
  return 'grass';
}

export function towerRange(point: Point & { branch?: TowerBranch }): number {
  return (samePoint(point, highGround) ? 4 : 3) + (point.branch === 'marksman' ? 1 : 0);
}

const wave1: Spawn[] = [1200, 8200, 17_000, 27_000]
  .map((time) => ({ time, kind: 'bandit', lane: 'west' }));
const wave2: Spawn[] = [1000, 5100, 9000, 13_000, 17_200, 22_000, 27_000]
  .map((time) => ({ time, kind: 'wolf', lane: 'east' }));
const wave3: Spawn[] = [
  { time: 1200, lane: 'west', kind: 'bandit' }, { time: 2100, lane: 'east', kind: 'wolf' },
  { time: 4700, lane: 'west', kind: 'bandit' }, { time: 6000, lane: 'east', kind: 'wolf' },
  { time: 8500, lane: 'west', kind: 'wolf' }, { time: 9900, lane: 'east', kind: 'bandit' },
  { time: 12_000, lane: 'west', kind: 'bandit' }, { time: 14_000, lane: 'east', kind: 'wolf' },
  { time: 17_000, lane: 'west', kind: 'bandit' }, { time: 18_500, lane: 'east', kind: 'bandit' },
  { time: 22_000, lane: 'west', kind: 'bandit' }, { time: 23_500, lane: 'east', kind: 'wolf' },
  { time: 27_000, lane: 'west', kind: 'wolf' }, { time: 29_000, lane: 'east', kind: 'wolf' },
];

type LaneWave = readonly [time: number, kind: EnemyKind][];

function twoLaneWave(west: LaneWave, east: LaneWave): Spawn[] {
  return [
    ...west.map(([time, kind]): Spawn => ({ time, kind, lane: 'west' })),
    ...east.map(([time, kind]): Spawn => ({ time, kind, lane: 'east' })),
  ].sort((a, b) => a.time - b.time);
}

const wave4 = twoLaneWave([
  [1200, 'goblin'], [2100, 'goblin'], [3000, 'goblin'], [12_000, 'bandit'],
  [13_000, 'goblin'], [23_000, 'goblin'], [24_000, 'goblin'],
], [
  [4800, 'wolf'], [6000, 'wolf'], [9000, 'bandit'], [16_000, 'goblin'],
  [19_000, 'wolf'], [27_000, 'bandit'], [29_000, 'wolf'],
]);

const wave5 = twoLaneWave([
  [1200, 'goblin'], [2500, 'goblin'], [8800, 'bandit'], [9800, 'bandit'],
  [17_500, 'wolf'], [21_500, 'goblin'], [24_000, 'goblin'], [28_000, 'goblin'],
], [
  [3100, 'specter'], [4900, 'specter'], [11_100, 'wolf'], [12_400, 'specter'],
  [14_800, 'specter'], [19_900, 'goblin'], [25_300, 'specter'], [29_500, 'specter'],
]);

const wave6 = twoLaneWave([
  [1200, 'goblin'], [1900, 'goblin'], [2700, 'goblin'], [8200, 'specter'],
  [10_500, 'goblin'], [11_800, 'wolf'], [19_000, 'goblin'], [20_200, 'specter'],
  [21_000, 'goblin'], [29_000, 'goblin'], [30_500, 'wolf'],
], [
  [4000, 'specter'], [5300, 'specter'], [9500, 'wolf'], [13_000, 'specter'],
  [14_000, 'specter'], [16_600, 'goblin'], [23_600, 'specter'], [24_600, 'specter'],
  [26_000, 'goblin'], [31_400, 'specter'], [32_600, 'wolf'],
]);

// The later nights send packs in bursts so there is a visible pause before the other lane attacks.
function pack(start: number, interval: number, kinds: EnemyKind[]): LaneWave {
  return kinds.map((kind, index) => [start + interval * index, kind]);
}

const wave7 = twoLaneWave([
  ...pack(1500, 850, ['effigy', 'spider', 'spider', 'goblin']),
  ...pack(12_400, 1100, ['effigy', 'bandit', 'spider', 'spider']),
  ...pack(25_500, 1050, ['effigy', 'goblin', 'spider', 'wolf']),
], [
  ...pack(4200, 1200, ['spider', 'specter', 'spider']),
  ...pack(16_000, 1400, ['goblin', 'effigy', 'specter', 'wolf']),
  ...pack(28_400, 1300, ['spider', 'specter', 'spider', 'effigy']),
]);

const wave8 = twoLaneWave([
  ...pack(2200, 1050, ['spider', 'spider', 'effigy', 'goblin']),
  ...pack(11_900, 900, ['wolf', 'effigy', 'spider', 'goblin', 'spider']),
  ...pack(25_300, 1000, ['goblin', 'effigy', 'effigy', 'spider', 'wolf']),
], [
  ...pack(1600, 1000, ['specter', 'effigy', 'specter', 'spider']),
  ...pack(14_500, 990, ['wolf', 'specter', 'effigy', 'spider']),
  ...pack(26_500, 1100, ['specter', 'goblin', 'spider', 'effigy']),
]);

const wave9 = twoLaneWave([
  ...pack(1200, 850, ['effigy', 'effigy', 'spider', 'spider', 'goblin']),
  ...pack(12_500, 900, ['effigy', 'wolf', 'goblin', 'spider', 'spider']),
  ...pack(25_700, 800, ['effigy', 'goblin', 'effigy', 'spider', 'spider']),
], [
  ...pack(5200, 1100, ['specter', 'spider', 'specter', 'effigy']),
  ...pack(15_500, 900, ['spider', 'effigy', 'specter', 'wolf', 'specter']),
  ...pack(29_300, 820, ['spider', 'specter', 'effigy', 'specter', 'goblin']),
]);

const wave10 = twoLaneWave([
  ...pack(1300, 740, ['effigy', 'goblin', 'effigy', 'spider', 'spider', 'bandit']),
  ...pack(18_000, 810, ['goblin', 'effigy', 'goblin', 'spider', 'wolf', 'effigy']),
  ...pack(32_600, 950, ['effigy', 'goblin', 'spider', 'spider']),
], [
  ...pack(7600, 800, ['spider', 'specter', 'effigy', 'spider', 'specter']),
  ...pack(21_800, 850, ['specter', 'specter', 'goblin', 'spider', 'effigy']),
  ...pack(31_500, 980, ['spider', 'specter', 'spider', 'effigy']),
]);

const wave11 = twoLaneWave([
  ...pack(6600, 870, ['effigy', 'spider', 'goblin', 'effigy', 'bandit']),
  ...pack(17_500, 760, ['goblin', 'effigy', 'effigy', 'spider', 'spider', 'goblin']),
  ...pack(31_300, 760, ['effigy', 'spider', 'goblin', 'effigy', 'spider']),
], [
  ...pack(1400, 800, ['spider', 'specter', 'spider', 'effigy', 'specter']),
  ...pack(12_600, 880, ['effigy', 'specter', 'goblin', 'specter', 'spider']),
  ...pack(24_100, 780, ['specter', 'spider', 'effigy', 'specter', 'spider', 'specter']),
]);

const wave12 = twoLaneWave([
  ...pack(1500, 850, ['effigy', 'goblin', 'spider', 'effigy', 'spider']),
  ...pack(13_600, 1000, ['goblin', 'effigy', 'black-tiger', 'spider', 'goblin']),
  ...pack(30_300, 850, ['effigy', 'spider', 'wolf', 'goblin', 'spider']),
], [
  ...pack(3900, 1030, ['specter', 'effigy', 'spider', 'specter', 'spider']),
  ...pack(16_800, 1000, ['specter', 'specter', 'effigy', 'spider', 'goblin']),
  ...pack(28_000, 940, ['effigy', 'specter', 'spider', 'specter', 'spider']),
]);

const waves = [wave1, wave2, wave3, wave4, wave5, wave6, wave7, wave8, wave9, wave10, wave11, wave12];

function campaignWave(night: number): readonly { lane: Lane; time: number; interval: number; kinds: readonly EnemyKind[]; variant?: 0 | 1 }[] | undefined {
  return night > secondChapterNight ? expeditionGroups(night) : campaignGroups[night];
}

export function forecastWaves(night: number): { lane: Lane; time: number; kinds: EnemyKind[]; variant?: 0 | 1 }[] {
  const campaign = campaignWave(night);
  const wave = waveFor(night);
  if (campaign) {
    const siegeStarts = new Set(wave.filter(({ kind }) => kind === 'siege-effigy').map(({ lane, time }) => `${lane}:${time}`));
    return campaign.map((group) => ({
      lane: group.lane, time: group.time, ...(group.variant === undefined ? {} : { variant: group.variant }),
      kinds: [...new Set(group.kinds.map((kind, index) => (
        siegeStarts.has(`${group.lane}:${group.time + index * group.interval}`) ? 'siege-effigy' : kind
      )))],
    }));
  }
  return lanes.flatMap((lane) => {
    const raids = wave.filter((spawn) => spawn.lane === lane);
    return raids.length ? [{ lane, time: raids[0].time, kinds: [...new Set(raids.map(({ kind }) => kind))] }] : [];
  }).sort((a, b) => a.time - b.time);
}

function waveFor(night: number): Spawn[] {
  const campaign = campaignWave(night);
  const raid: Spawn[] = campaign ? campaign.flatMap((group) => group.kinds.map((kind, at) => ({
      lane: group.lane, kind, time: group.time + at * group.interval,
      ...(group.variant === undefined ? {} : { variant: group.variant }),
    }))).sort((a, b) => a.time - b.time) : waves[night - 1] ?? [];
  if (night < 7 || night >= redCliffFirstNight) return raid;
  const assigned = new Set<Lane>();
  return raid.map((spawn) => {
    if (spawn.kind !== 'effigy' || assigned.has(spawn.lane)
      || (night < 10 && spawn.lane !== (night === 8 ? 'east' : 'west'))) return spawn;
    assigned.add(spawn.lane);
    return { ...spawn, kind: 'siege-effigy' };
  });
}

const siegeLanesByNight = new Map<number, Lane[]>();

function siegeLanes(night: number): Lane[] {
  let threats = siegeLanesByNight.get(night);
  if (!threats) {
    threats = [...new Set(waveFor(night).filter(({ kind }) => kind === 'siege-effigy' || kind === 'wall-ram').map(({ lane }) => lane))];
    siegeLanesByNight.set(night, threats);
  }
  return threats;
}

export function forecast(night: number): Lane[] {
  const wave = waveFor(night);
  return lanes.filter((lane) => wave.some((spawn) => spawn.lane === lane));
}

export function forecastEnemies(night: number): EnemyKind[] {
  return [...new Set(waveFor(night).map(({ kind }) => kind))];
}

export function nightGoal(state: GameState): number {
  if (state.night <= openingNights) return openingNights;
  if (state.night <= midpointNight) return midpointNight;
  if (state.night >= redCliffBridgeNight) return redCliffLastNight;
  if (state.night >= redCliffFirstNight) return redCliffWardenNight;
  return Math.ceil(state.night / 12) * 12;
}

export function isExpeditionCheckpoint(night: number): boolean {
  if (night >= redCliffFirstNight) return night <= maxNight && (night - redCliffFirstNight) % 8 === 0;
  return night > secondChapterNight && night % 6 === 1;
}

function addBuilding(state: GameState, kind: BuildKind, x: number, y: number): Building {
  const maxHp = BUILDINGS[kind].maxHp;
  const building = { id: state.nextId++, kind, x, y, hp: maxHp, maxHp, cooldown: 0 };
  state.buildings.push(building);
  return building;
}

export function troopKind(state: Pick<GameState, 'buildings'>, troop: Troop): TroopKind {
  return troop.kind ?? (state.buildings.some(({ id, kind }) => id === troop.homeId && kind === 'archery') ? 'archer' : 'spearman');
}

function trainArmored(state: GameState): void {
  for (const home of state.buildings) {
    if (home.kind !== 'barracks' || !hasNeighbor(state, home, 'smithy')) continue;
    const residents = state.troops.filter(({ homeId }) => homeId === home.id);
    if (residents.some(({ kind }) => kind === 'armored')) continue;
    const upgrade = residents[0];
    if (upgrade) {
      const maxHp = TROOPS.armored.maxHp;
      upgrade.hp += maxHp - upgrade.maxHp;
      upgrade.maxHp = maxHp;
      upgrade.kind = 'armored';
    }
  }
}

function addTroop(state: GameState, homeId: number, lane: Lane, kind: TroopKind = 'spearman'): void {
  const maxHp = TROOPS[kind].maxHp;
  const troop: Troop = { ...DEFENSE_POINTS[lane], id: state.nextId++, lane, hp: maxHp, maxHp, homeId, cooldown: 0 };
  if (kind !== 'spearman') troop.kind = kind;
  state.troops.push(troop);
  Object.assign(troop, formationPoint(state, troop));
}

export function newGame(seed = 1159): GameState {
  const state: GameState = {
    phase: 'day', night: 1, resources: { grain: 3, wood: 32, coin: 12 }, buildings: [], troops: [], enemies: [],
    speed: 1, paused: false, battle: { elapsed: 0, spawned: 0, total: wave1.length, defeated: 0 },
    selectedTrait: null, report: null, history: [], seed: seed >>> 0, effects: [], gateShield: 0, volleyReady: false,
    eveningElapsed: 0, pendingMs: 0, nextId: 1, spawns: [],
  };
  const gate = addBuilding(state, 'gate', GATE.x, GATE.y);
  addBuilding(state, 'house', 11, 7);
  addTroop(state, gate.id, 'west');
  return state;
}

function hasNeighbor(state: GameState, point: Point, kind: BuildKind): boolean {
  return state.buildings.some((building) => building.kind === kind && distance(point, building) === 1);
}

export function production(state: GameState): Resources {
  const result = { grain: 2, wood: 6, coin: 4 };
  for (const building of state.buildings) {
    if (building.kind === 'farm') result.grain += hasNeighbor(state, building, 'well') ? 6 : 4;
    if (building.kind === 'sawmill') result.wood += 4;
    if (building.kind === 'market') result.coin += 4;
  }
  return result;
}

export function population(state: GameState): { used: number; limit: number } {
  const houses = state.buildings.filter((building) => building.kind === 'house');
  const limit = houses.reduce((total, house) => total + (hasNeighbor(state, house, 'well') ? 4 : 3), 0);
  return { used: state.troops.length, limit };
}

function forestNeighbor(x: number, y: number, night: number): Point | undefined {
  return [{ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 }]
    .find((point) => terrainAt(point.x, point.y, night) === 'forest');
}

function adjacencyBonuses(state: GameState, kind: BuildKind, point: Point): Bonus[] {
  const grain = '곡식 +4 → +6 · 다음 아침';
  const populationLabel = '인구 한도 +3 → +4';
  if (kind === 'well') {
    return state.buildings.filter((building) => (
      (building.kind === 'farm' || building.kind === 'house')
      && distance(point, building) === 1 && !hasNeighbor(state, building, 'well')
    )).map(({ x, y, kind: neighborKind }) => ({ x, y, label: neighborKind === 'farm' ? grain : populationLabel }));
  }
  if (kind === 'farm' || kind === 'house') {
    const well = state.buildings.find((building) => building.kind === 'well' && distance(point, building) === 1);
    if (well) return [{ x: well.x, y: well.y, label: kind === 'farm' ? grain : populationLabel }];
  }
  if (kind === 'shrine') {
    const neighbor = forestNeighbor(point.x, point.y, state.night);
    return neighbor ? [{ ...neighbor, label: '적 격퇴 시 영물 기운 +2' }] : [];
  }
  if (kind === 'temple' || kind === 'workshop') {
    const target = kind === 'temple' ? 'tower' : 'palisade';
    const label = kind === 'temple' ? '원혼 대상 화살 피해 +50%' : '아침 방어벽 복구 +12';
    return state.buildings.filter((building) => (
      building.kind === target && distance(point, building) === 1 && !hasNeighbor(state, building, kind)
    )).map(({ x, y }) => ({ x, y, label }));
  }
  if (kind === 'tower' || kind === 'palisade') {
    const nearbyKind = kind === 'tower' ? 'temple' : 'workshop';
    const neighbor = state.buildings.find((building) => building.kind === nearbyKind && distance(point, building) === 1);
    const label = kind === 'tower' ? '원혼 대상 화살 피해 +50%' : '아침 방어벽 복구 +12';
    if (neighbor) return [{ x: neighbor.x, y: neighbor.y, label }];
  }
  if (kind === 'smithy') {
    return state.buildings.filter((building) => (
      (building.kind === 'archery' || building.kind === 'barracks') && distance(point, building) === 1
        && !hasNeighbor(state, building, 'smithy')
    )).map(({ x, y, kind: neighborKind }) => ({ x, y, label: neighborKind === 'barracks' ? '철갑 무사 편제 +1' : '궁수 화살 피해 +6' }));
  }
  if (kind === 'archery' || kind === 'barracks') {
    const neighbor = state.buildings.find((building) => building.kind === 'smithy' && distance(point, building) === 1);
    if (neighbor) return [{ x: neighbor.x, y: neighbor.y, label: kind === 'barracks' ? '철갑 무사 편제 +1' : '궁수 화살 피해 +6' }];
  }
  return [];
}

function canAfford(state: GameState, cost: Partial<Resources>): boolean {
  return resourceKeys.every((key) => state.resources[key] >= (cost[key] ?? 0));
}

function pay(state: GameState, cost: Partial<Resources>): void {
  for (const key of resourceKeys) state.resources[key] -= cost[key] ?? 0;
}

export function buildPreview(state: GameState, kind: BuildKind, x: number, y: number): BuildPreview {
  const reject = (reason: string): BuildPreview => ({ ok: false, reason, bonuses: [] });
  if (state.phase !== 'day') return reject('낮에만 지을 수 있습니다.');
  if (kind === 'gate') return reject('성문은 처음에 배치됩니다.');
  const unlockDay = BUILDINGS[kind].unlockDay ?? (frontierBuildings.includes(kind) ? midpointNight + 1 : 1);
  if (state.night < unlockDay) return reject(`${unlockDay}일차부터 지을 수 있습니다.`);
  const point = { x, y };
  if (state.night >= 73 && state.night < 85 && isCitadelInner(point)) return reject('85일차에 내성 건설 칸이 열립니다.');
  if (state.buildings.some((building) => samePoint(point, building))) return reject('이미 건물이 있습니다.');

  const terrain = terrainAt(x, y, state.night);
  if (kind === 'palisade') {
    if (!lanes.some((lane) => samePoint(BARRIER_POINTS[lane], point))) {
      return reject('침공로에 표시된 방어 칸에 지으세요.');
    }
  } else if (terrain !== 'grass' && terrain !== 'field') {
    return reject('이곳에는 지을 수 없습니다.');
  } else if (kind === 'farm' && terrain !== 'field') {
    return reject('하천 가까이의 경작지에 지으세요.');
  } else if (kind === 'sawmill' && !forestNeighbor(x, y, state.night)) {
    return reject('숲과 변이 닿는 자리에 지으세요.');
  }

  const bonuses = adjacencyBonuses(state, kind, point);
  const cost = BUILDINGS[kind].cost;
  const canPay = canAfford(state, cost);
  const siegeRisk = kind === 'tower' ? siegeRiskAt(state, point) : undefined;
  const rockfallRisk = expeditionRockfalls(state.night).some((event) => samePoint(event.point, point))
    || (expeditionBoss(state.night) === 'red-cliff-warden' && samePoint(rockfallPoints.west, point));
  const giantSmashRisk = expeditionBoss(state.night) === 'red-cliff-giant'
    && (distance(BARRIER_POINTS.east, point) <= giantSmashRadius || distance(GATE, point) <= giantSmashRadius);
  return { ok: canPay, reason: canPay ? '' : '자원이 부족합니다.', bonuses,
    ...(siegeRisk ? { siegeRisk } : {}), ...(rockfallRisk ? { rockfallRisk } : {}), ...(giantSmashRisk ? { giantSmashRisk } : {}) };
}

function preferredLane(state: GameState): Lane {
  const west = state.troops.filter(({ lane }) => lane === 'west').length;
  const east = state.troops.length - west;
  if (west === east) return forecast(state.night)[0] ?? 'west';
  return west < east ? 'west' : 'east';
}

export function build(state: GameState, kind: BuildKind, x: number, y: number): boolean {
  if (!buildPreview(state, kind, x, y).ok) return false;
  const { cost } = BUILDINGS[kind];
  pay(state, cost);
  const building = addBuilding(state, kind, x, y);
  const { used, limit } = population(state);
  if ((kind === 'barracks' || kind === 'archery') && used < limit) {
    addTroop(state, building.id, preferredLane(state), kind === 'archery' ? 'archer' : 'spearman');
  }
  if (kind === 'smithy' || kind === 'barracks' && state.night >= 16) trainArmored(state);
  return true;
}

function upgradeTarget(state: GameState, id: number, branch: TowerBranch): Building | undefined {
  const cost = TOWER_BRANCHES[branch]?.cost;
  if (state.phase !== 'day' || state.night <= openingNights || !cost || !canAfford(state, cost)) return;
  return state.buildings.find((building) => building.id === id && building.kind === 'tower' && !building.branch);
}

export function canUpgradeTower(state: GameState, id: number, branch: TowerBranch): boolean {
  return Boolean(upgradeTarget(state, id, branch));
}

export function upgradeTower(state: GameState, id: number, branch: TowerBranch): boolean {
  const tower = upgradeTarget(state, id, branch);
  if (!tower) return false;
  pay(state, TOWER_BRANCHES[branch].cost);
  tower.branch = branch;
  return true;
}

function fortificationTarget(state: GameState, id: number): Building | undefined {
  if (state.phase !== 'day' || state.night <= midpointNight || !canAfford(state, stoneWallCost)) return;
  return state.buildings.find((building) => building.id === id && building.kind === 'palisade' && !building.fortified);
}

export function canFortifyWall(state: GameState, id: number): boolean {
  return Boolean(fortificationTarget(state, id));
}

export function fortifyWall(state: GameState, id: number): boolean {
  const wall = fortificationTarget(state, id);
  if (!wall) return false;
  pay(state, stoneWallCost);
  wall.fortified = true;
  wall.maxHp += stoneWallBonus;
  wall.hp += stoneWallBonus;
  return true;
}

export function repairGate(state: GameState): boolean {
  if (state.phase !== 'day' || state.resources.wood < gateRepairCost) return false;
  const gate = state.buildings.find(({ kind }) => kind === 'gate');
  if (!gate || gate.hp === gate.maxHp) return false;
  state.resources.wood -= gateRepairCost;
  gate.hp = Math.min(gate.maxHp, gate.hp + gateRepairAmount);
  return true;
}

function formationPoint(state: GameState, troop: Troop): Point {
  const formation = state.troops.filter(({ lane }) => lane === troop.lane);
  const index = formation.indexOf(troop);
  const anchor = DEFENSE_POINTS[troop.lane];
  const offset = index === 0 ? 0 : Math.ceil(index / 2) * (index % 2 === 0 ? -0.42 : 0.42);
  return { x: anchor.x + offset, y: anchor.y - Math.floor(index / 3) * 0.3 };
}

export function assignTroop(state: GameState, id: number, lane: Lane): boolean {
  if (state.phase !== 'day' || !lanes.includes(lane)) return false;
  const troop = state.troops.find((member) => member.id === id);
  if (!troop) return false;
  troop.lane = lane;
  for (const member of state.troops) Object.assign(member, formationPoint(state, member));
  return true;
}

function muster(state: GameState): { recruited: number; spentGrain: number } {
  const { used, limit } = population(state);
  let freePopulation = limit - used;
  let recruited = 0;
  for (const building of state.buildings) {
    if (building.kind !== 'gate' && building.kind !== 'barracks' && building.kind !== 'archery') continue;
    const capacity = building.kind === 'gate' ? 1 : 2;
    const present = state.troops.filter(({ homeId }) => homeId === building.id).length;
    for (let slot = present; slot < capacity && state.resources.grain >= 6 && freePopulation > 0; slot++) {
      addTroop(state, building.id, preferredLane(state), building.kind === 'archery' ? 'archer' : 'spearman');
      state.resources.grain -= 6;
      freePopulation--;
      recruited++;
    }
  }
  if (state.night >= 16) trainArmored(state);
  return { recruited, spentGrain: recruited * 6 };
}

function frontierTraitDay(night: number): night is FrontierDay {
  return night === 7 || night === 9 || night === 11;
}

function campaignTraitDay(night: number): night is CampaignTraitDay {
  return [15, 19, 23, 31, 43, 55, 67, 79, 91].includes(night);
}

export function traitsFor(state: GameState): readonly TraitDefinition[] {
  if (state.night <= openingNights) return TRAITS;
  if (state.night <= midpointNight) return laterTraits;
  const campaign = state.night > chapterNight;
  const selected: TraitId[] = Object.values((campaign ? state.campaignTraits : state.frontierTraits) ?? {});
  const source: readonly TraitDefinition[] = campaign ? campaignTraits : frontierTraits;
  const pool = source.filter(({ id }) => !selected.includes(id));
  // Offers are part of the seeded run and survive reloads without storing redundant state.
  let random = (state.seed + Math.imul(state.night, 0x517cc1b7)) >>> 0;
  for (let index = pool.length - 1; index > 0; index--) {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    const swap = random % (index + 1);
    [pool[index], pool[swap]] = [pool[swap], pool[index]];
  }
  const offer = pool.slice(0, 3);
  if (!campaign) return offer;
  const useful = ({ id }: TraitDefinition) => (
    id === 'mountain-provisions' || id === 'mason-mastery'
    || id === 'guardian-breath' && Boolean(state.guardian)
    || id === 'flame-spread' && state.buildings.some(({ branch }) => branch === 'flame')
    || id === 'eagle-eye' && state.buildings.some(({ branch }) => branch === 'marksman')
    || id === 'temple-rite' && state.buildings.some((item) => item.kind === 'tower' && hasNeighbor(state, item, 'temple'))
  );
  const option = pool.find(useful);
  if (option && !offer.some(useful)) offer[2] = option;
  return offer;
}

function addGuardianCharge(state: GameState, amount: number): void {
  state.guardianCharge = Math.min(guardianMaxCharge, (state.guardianCharge ?? 0) + amount);
}

function hasFrontierTrait(state: GameState, trait: FrontierTraitId): boolean {
  return Object.values(state.frontierTraits ?? {}).includes(trait);
}

function hasCampaignTrait(state: GameState, trait: CampaignTraitId): boolean {
  return Object.values(state.campaignTraits ?? {}).includes(trait);
}

export function chooseGuardian(state: GameState, id: GuardianId): boolean {
  if (state.phase !== 'guardian' || state.night !== midpointNight + 1 || state.guardian
    || !Object.hasOwn(GUARDIANS, id)) return false;
  state.guardian = id;
  state.guardianCharge = 75;
  state.phase = 'trait';
  return true;
}

export function chooseTrait(state: GameState, id: TraitId): boolean {
  if (state.phase !== 'trait') return false;
  if (state.night === openingNights) {
    const choice = TRAITS.find((trait) => trait.id === id);
    if (!choice || state.selectedTrait !== null) return false;
    state.selectedTrait = choice.id;
    if (id === 'harvest') {
      state.resources.grain += 6;
      muster(state);
    }
  } else if (state.night === 5) {
    const choice = laterTraits.find((trait) => trait.id === id);
    if (!choice || state.laterTrait) return false;
    state.laterTrait = choice.id;
    if (id === 'resupply') {
      state.resources.wood += 10;
      state.resources.coin += 6;
    }
    if (id === 'rampart') {
      const gate = state.buildings.find(({ kind }) => kind === 'gate');
      if (gate) gate.hp = Math.min(gate.maxHp, gate.hp + 30);
    }
  } else if (frontierTraitDay(state.night)) {
    const choice = frontierTraits.find((trait) => trait.id === id);
    if (!choice || !traitsFor(state).includes(choice) || state.frontierTraits?.[state.night]) return false;
    state.frontierTraits = { ...state.frontierTraits, [state.night]: choice.id };
    switch (choice.id) {
      case 'granary-reserve':
        state.resources.grain += 18;
        muster(state);
        break;
      case 'mason-aid':
        state.resources.wood += 10;
        for (const building of state.buildings) {
          if (building.kind === 'gate' || building.kind === 'palisade') {
            building.hp = Math.min(building.maxHp, building.hp + 30);
          }
        }
        break;
      case 'spirit-bond':
        addGuardianCharge(state, 45);
        break;
      case 'route-supply':
        state.resources.wood += 12;
        state.resources.coin += 8;
        break;
    }
  } else if (campaignTraitDay(state.night)) {
    const choice = campaignTraits.find((trait) => trait.id === id);
    if (!choice || !traitsFor(state).includes(choice) || state.campaignTraits?.[state.night]) return false;
    state.campaignTraits = { ...state.campaignTraits, [state.night]: choice.id };
    if (choice.id === 'mountain-provisions') {
      state.resources.wood += 15;
      state.resources.coin += 9;
      state.resources.grain += 12;
      muster(state);
    } else if (choice.id === 'mason-mastery') {
      for (const building of state.buildings) {
        if (building.kind === 'gate' || building.kind === 'palisade') {
          building.hp = Math.min(building.maxHp, building.hp + 30);
        }
      }
    } else if (choice.id === 'guardian-breath') {
      addGuardianCharge(state, 40);
    }
  } else {
    return false;
  }
  state.phase = 'day';
  return true;
}

function stagedSpawns(seed: number, night: number): Spawn[] {
  // The forecast and resolution use the same timings for the second chapter.
  if (night > chapterNight) return waveFor(night);
  let random = (seed + Math.imul(night, 0x9e3779b9)) >>> 0;
  return waveFor(night).map((entry) => {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    return { ...entry, time: entry.time + ((random >>> 24) % 5) * 100 };
  });
}

export function startNight(state: GameState): boolean {
  if (state.phase !== 'day') return false;
  state.spawns = stagedSpawns(state.seed, state.night);
  state.battle = { elapsed: 0, spawned: 0, total: state.spawns.length, defeated: 0 };
  state.phase = 'evening';
  state.paused = false;
  state.enemies = [];
  state.effects = [];
  state.eveningElapsed = 0;
  state.pendingMs = 0;
  state.gateShield = state.night === openingNights && state.selectedTrait === 'stronghold' ? 20
    : state.night > openingNights && state.night <= midpointNight && state.laterTrait === 'rampart' ? 12
      : hasFrontierTrait(state, 'gate-ward') ? 20 : 0;
  state.volleyReady = state.night === openingNights && state.selectedTrait === 'volley';
  if (state.night > midpointNight) {
    state.guardianCover = 0;
    state.bossWarning = null;
  }
  if (state.night >= 73) state.expeditionSiegeIndex = 0;
  if (state.guardian && hasCampaignTrait(state, 'guardian-breath')) {
    state.guardianCharge = Math.max(40, state.guardianCharge ?? 0);
  }
  for (const building of state.buildings) building.cooldown = 0;
  for (const troop of state.troops) {
    troop.cooldown = 0;
    Object.assign(troop, formationPoint(state, troop));
  }
  return true;
}

function addEffect(
  state: GameState, kind: Effect['kind'], at: Point, target?: Point,
  style: Pick<Effect, 'figure' | 'branch' | 'guardian'> = {},
): void {
  state.effects.push({
    id: state.nextId++, kind, age: 0, x: at.x, y: at.y,
    ...(target ? { toX: target.x, toY: target.y } : {}),
    ...style,
  });
}

function spawnEnemies(state: GameState): void {
  for (let spawn = state.spawns[state.battle.spawned]; spawn?.time <= state.battle.elapsed;
    spawn = state.spawns[state.battle.spawned]) {
    const maxHp = ENEMIES[spawn.kind].hp;
    const regionalBoss = spawn.kind === expeditionBoss(state.night);
    const guarded = regionalBoss || spawn.kind === 'black-tiger' || spawn.kind === 'goblin-king';
    state.enemies.push({
      ...routesForNight(state.night, spawn.variant)[spawn.lane][0], id: state.nextId++, kind: spawn.kind, lane: spawn.lane,
      progress: 0, cooldown: 0, hp: maxHp, maxHp,
      ...(spawn.variant === undefined ? {} : { variant: spawn.variant }),
      ...(guarded ? { guarded: true } : {}),
      ...(spawn.kind === 'black-tiger' ? { nextPounce: state.battle.elapsed + 1000 } : {}),
      ...(spawn.kind === 'goblin-king' ? { nextKingAction: state.battle.elapsed + 800 }
        : regionalBoss && spawn.kind !== 'red-cliff-giant'
          ? { nextKingAction: state.battle.elapsed + (spawn.kind === 'red-cliff-warden' ? 5000 : 2000) } : {}),
    });
    state.battle.spawned++;
  }
}

function nearest<T extends Point & { hp: number }>(point: Point, choices: T[], radius: number): T | undefined {
  let closest: T | undefined;
  let best = radius;
  for (const choice of choices) {
    const dist = distance(point, choice);
    if (choice.hp > 0 && dist <= best) {
      closest = choice;
      best = dist;
    }
  }
  return closest;
}

function dealEnemyDamage(state: GameState, enemy: Enemy, damage: number): void {
  if (enemy.guarded) return;
  const airborne = state.bossWarning?.kind === 'flight' && state.bossWarning.bossId === enemy.id;
  const floor = enemy.kind === 'black-dragon' && !enemy.landed ? Math.floor(enemy.maxHp / 2) : 0;
  enemy.hp = Math.max(floor, enemy.hp - (airborne ? Math.ceil(damage / 2) : damage));
}

function applyDamage(state: GameState, enemy: Enemy, damage: number, branch?: TowerBranch, temple = false): void {
  let adjusted = damage;
  if (enemy.kind === 'specter') adjusted = branch === 'exorcist' ? 2 * damage : Math.floor(damage / 2);
  if (enemy.kind === 'effigy') adjusted = Math.floor(damage * (branch === 'flame' ? 1.35 : 0.75));
  if (enemy.kind === 'specter' && branch !== 'exorcist' && !temple && state.night >= 61
    && state.enemies.some((stone) => stone.kind === 'soul-stone' && stone.lane === enemy.lane
      && stone.hp > 0 && distance(enemy, stone) <= soulProtectionRadius)) adjusted = Math.ceil(adjusted / 2);
  dealEnemyDamage(state, enemy, adjusted);
}

function arrow(state: GameState, origin: Point, target: Enemy, damage: number, branch?: TowerBranch, temple = false): void {
  addEffect(state, 'arrow', origin, target, branch ? { branch } : undefined);
  applyDamage(state, target, damage, branch, temple);
}

export function canSummonGuardian(state: GameState): boolean {
  return state.phase === 'battle' && !state.paused && !!state.guardian && (state.guardianCharge ?? 0) >= guardianMaxCharge
    && (state.guardian === 'black-tortoise' || state.enemies.some(({ hp, guarded }) => hp > 0 && !guarded));
}

export function summonGuardian(state: GameState): boolean {
  if (!canSummonGuardian(state) || !state.guardian) return false;
  if (state.guardian === 'white-tiger') {
    const target = nearest(GATE, state.enemies.filter(({ guarded }) => !guarded), Infinity);
    if (!target) return false;
    addEffect(state, 'guardian', target, undefined, { guardian: state.guardian });
    for (const enemy of state.enemies) {
      if (enemy.lane === target.lane) dealEnemyDamage(state, enemy, 56);
    }
  } else {
    state.gateShield += 45;
    state.guardianCover = 7000;
    addEffect(state, 'guardian', GATE, undefined, { guardian: state.guardian });
  }
  state.guardianCharge = 0;
  return true;
}

export function windSheltered(state: Pick<GameState, 'buildings'>, point: Point): boolean {
  return state.buildings.some((wall) => wall.kind === 'palisade' && wall.hp > 0 && distance(wall, point) <= 2);
}

function windDelay(state: GameState, point: Point, lane?: Lane): number {
  const side = lane ?? (point.x < GATE.x ? 'west' : point.x > GATE.x ? 'east' : undefined);
  return side && side === expeditionWind(state.night) && !windSheltered(state, point) ? 1.35 : 1;
}

function towerAttacks(state: GameState, gate: Building): void {
  const targets = state.enemies.filter(({ guarded }) => !guarded);
  for (const tower of state.buildings) {
    if (tower.kind !== 'tower' || tower.hp === 0) continue;
    tower.cooldown = Math.max(0, tower.cooldown - stepMs);
    if (tower.cooldown > 0) continue;
    const branch = tower.branch;
    const range = towerRange(tower);
    const priority = branch === 'marksman' && state.night > chapterNight
      ? nearest(tower, targets.filter(({ kind }) => kind === 'standard-bearer'), range) : undefined;
    const target = priority ?? nearest(tower, targets, range);
    if (!target) continue;
    const upgrade = branch ? TOWER_BRANCHES[branch] : undefined;
    const attackInterval = state.night <= midpointNight && state.laterTrait === 'sentries' ? 0.8
      : hasFrontierTrait(state, 'arrow-stock') ? 0.85 : 1;
    tower.cooldown = (upgrade?.cooldown ?? 1000) * attackInterval * windDelay(state, tower);
    const damage = upgrade?.damage ?? 21;
    const templeBonus = target.kind === 'specter' && hasNeighbor(state, tower, 'temple');
    const eagleEye = branch === 'marksman' && hasCampaignTrait(state, 'eagle-eye')
      && (target.kind === 'standard-bearer' || target.kind === 'goblin-king');
    const multiplier = templeBonus ? hasCampaignTrait(state, 'temple-rite') ? 1.8 : 1.5 : eagleEye ? 1.3 : 1;
    arrow(state, tower, target, Math.ceil(damage * multiplier), branch, templeBonus);
    if (branch === 'flame') {
      const radius = hasCampaignTrait(state, 'flame-spread') ? 1.85 : 1.35;
      for (const enemy of state.enemies) {
        if (enemy !== target && enemy.hp > 0 && distance(target, enemy) <= radius) {
          applyDamage(state, enemy, 15, branch, hasNeighbor(state, tower, 'temple'));
          addEffect(state, 'hit', enemy, undefined, { branch });
        }
      }
    }
  }

  if (state.volleyReady && nearest(gate, state.enemies, 4)) {
    state.volleyReady = false;
    for (const target of state.enemies.filter((enemy) => enemy.hp > 0 && distance(gate, enemy) <= 4)) {
      arrow(state, gate, target, 44);
    }
  }
}

function walk(point: Point, destination: Point, amount: number): void {
  const span = distance(point, destination);
  if (span === 0) return;
  const fraction = Math.min(1, amount / span);
  point.x += (destination.x - point.x) * fraction;
  point.y += (destination.y - point.y) * fraction;
}

function troopAttacks(state: GameState): void {
  const atGate = state.enemies.filter((enemy) => distance(fork, enemy) <= 2.5);
  for (const troop of state.troops) {
    if (troop.hp === 0) continue;
    troop.cooldown = Math.max(0, troop.cooldown - stepMs);
    const formation = formationPoint(state, troop);
    const atLane = state.enemies.filter((enemy) => enemy.lane === troop.lane);
    const kind = troopKind(state, troop);
    if (kind === 'archer') {
      walk(troop, formation, 0.16);
      if (troop.cooldown > 0) continue;
      const target = nearest(troop, atLane, 3.8) ?? nearest(troop, atGate, 3.8);
      if (!target) continue;
      const home = state.buildings.find(({ id }) => id === troop.homeId);
      troop.cooldown = 950 * windDelay(state, troop, troop.lane);
      arrow(state, troop, target, home && hasNeighbor(state, home, 'smithy') ? 21 : 15);
      continue;
    }
    const target = nearest(formation, atLane, 3.1) ?? nearest(fork, atGate, 2.5);
    if (!target) {
      walk(troop, formation, 0.16);
    } else if (distance(troop, target) > 0.94) {
      walk(troop, target, 0.18);
    } else if (troop.cooldown === 0) {
      troop.cooldown = 1150;
      applyDamage(state, target, kind === 'armored' ? 23 : 18);
      addEffect(state, 'melee', troop, target);
    }
  }
}

function placeEnemy(enemy: Enemy, progress: number, night = 1): void {
  const route = routesForNight(night, enemy.variant)[enemy.lane];
  const start = route[Math.floor(progress)];
  const end = route[Math.ceil(progress)];
  const fraction = progress - Math.floor(progress);
  enemy.x = start.x + (end.x - start.x) * fraction;
  enemy.y = start.y + (end.y - start.y) * fraction;
  enemy.progress = progress;
}

function defendAgainstHit(state: GameState, target: Building | Troop, damage: number): void {
  const protectedDamage = state.guardianCover ? Math.ceil(damage / 2) : damage;
  const defended = 'homeId' in target && troopKind(state, target) === 'armored' ? Math.ceil(protectedDamage * 0.75) : protectedDamage;
  const gate = 'kind' in target && target.kind === 'gate';
  const shield = gate ? Math.min(state.gateShield, defended) : 0;
  state.gateShield -= shield;
  target.hp = Math.max(0, target.hp - defended + shield);
  addEffect(state, 'hit', target);
  if (target.hp === 0 && 'homeId' in target) addEffect(state, 'fall', target, undefined, { figure: troopKind(state, target) });
  else if (target.hp === 0) addEffect(state, 'fall', target);
}

function bossPounce(state: GameState, gate: Building): void {
  const boss = state.enemies.find((enemy) => enemy.kind === 'black-tiger' && enemy.hp > 0);
  if (!boss) {
    if (state.bossWarning) state.bossWarning = null;
    return;
  }

  const warning = state.bossWarning;
  if (warning) {
    warning.remaining -= stepMs;
    if (warning.remaining > 0) return;
    state.bossWarning = null;
    boss.nextPounce = state.battle.elapsed + 9800;
    addEffect(state, 'pounce', boss, warning, { figure: boss.kind });
    const route = ROUTES[boss.lane];
    const landing = route.findIndex((point) => samePoint(point, warning));
    if (landing > boss.progress) placeEnemy(boss, landing);
    boss.cooldown = 1200;
    const nearby = (target: Point & { hp: number }) => target.hp > 0 && distance(target, warning) <= 1.6;
    for (const troop of state.troops.filter(nearby)) defendAgainstHit(state, troop, 35);
    for (const wall of state.buildings.filter((building) => building.kind === 'palisade' && nearby(building))) {
      defendAgainstHit(state, wall, 48);
    }
    for (const tower of state.buildings.filter((building) => building.kind === 'tower' && nearby(building))) {
      defendAgainstHit(state, tower, bossTowerDamage);
    }
    if (nearby(gate)) defendAgainstHit(state, gate, 40);
    return;
  }

  if (state.battle.elapsed >= (boss.nextPounce ?? Infinity)) {
    const route = ROUTES[boss.lane];
    const barrier = route.findIndex((point) => samePoint(point, BARRIER_POINTS[boss.lane]));
    const landing = route[Math.max(barrier, Math.min(route.length - 1, Math.floor(boss.progress + 2)))];
    state.bossWarning = { ...landing, bossId: boss.id, lane: boss.lane, remaining: 2600, total: 2600 };
  }
}

function goblinKingActions(state: GameState, gate: Building): void {
  const king = state.enemies.find(({ kind, hp }) => kind === 'goblin-king' && hp > 0);
  if (!king) {
    state.bossWarning = null;
    if (state.spawns.some((spawn, index) => index >= state.battle.spawned && spawn.summoned)) {
      state.spawns = state.spawns.filter((spawn, index) => index < state.battle.spawned || !spawn.summoned);
      state.battle.total = state.spawns.length;
    }
    return;
  }

  const warning = state.bossWarning;
  if (warning) {
    warning.remaining -= stepMs;
    if (warning.remaining > 0) return;
    state.bossWarning = null;
    king.nextKingAction = state.battle.elapsed + 6400;
    if (warning.kind === 'recruit') {
      const firstArrival = state.battle.elapsed + stepMs;
      const formation: EnemyKind[] = ['goblin', 'standard-bearer', 'effigy'];
      const recruits = formation.map((kind, index) => ({ lane: warning.lane, kind, time: firstArrival + 500 * index, summoned: true }));
      state.spawns.splice(state.battle.spawned, state.spawns.length - state.battle.spawned,
        ...[...state.spawns.slice(state.battle.spawned), ...recruits].sort((a, b) => a.time - b.time));
      state.battle.total = state.spawns.length;
      king.summons = (king.summons ?? 0) + 1;
      addEffect(state, 'recruit', warning, undefined, { figure: king.kind });
    } else if (warning.kind === 'smash') {
      addEffect(state, 'smash', warning, undefined, { figure: king.kind });
      const nearImpact = (target: Point & { hp: number }) => target.hp > 0 && distance(target, warning) <= kingSmashRadius;
      for (const troop of state.troops.filter(nearImpact)) defendAgainstHit(state, troop, 39);
      for (const wall of state.buildings.filter((building) => building.kind === 'palisade' && nearImpact(building))) {
        defendAgainstHit(state, wall, 48);
      }
      for (const tower of state.buildings.filter((building) => building.kind === 'tower' && nearImpact(building))) {
        defendAgainstHit(state, tower, bossTowerDamage);
      }
      if (nearImpact(gate)) defendAgainstHit(state, gate, 46);
    }
    return;
  }

  if (state.battle.elapsed < (king.nextKingAction ?? Infinity)) return;
  if (king.hp <= king.maxHp / 2) {
    const target = distance(king, gate) <= 1.8 ? GATE : BARRIER_POINTS[king.lane];
    state.bossWarning = { ...target, bossId: king.id, lane: king.lane, kind: 'smash', remaining: 2600, total: 2600 };
  } else if ((king.summons ?? 0) < 2) {
    const lane = king.summons ? king.lane : king.lane === 'west' ? 'east' : 'west';
    const target = ROUTES[lane][2];
    state.bossWarning = { ...target, bossId: king.id, lane, kind: 'recruit', remaining: 2600, total: 2600 };
  }
}

function frontlineBreaksGuard(state: GameState, boss: Enemy): boolean {
  const wall = laneWall(state, boss.lane);
  if (wall?.fortified && distance(boss, wall) <= 1.3) return true;
  return meetsBarracksMelee(state, boss);
}

function meetsBarracksMelee(state: GameState, enemy: Enemy): boolean {
  return state.troops.some((troop) => troop.hp > 0 && troop.lane === enemy.lane && distance(enemy, troop) <= 1.15
    && troopKind(state, troop) !== 'archer'
    && state.buildings.some((home) => home.id === troop.homeId && home.hp > 0 && home.kind === 'barracks'));
}

const expeditionBossMoves: Partial<Record<ExpeditionEnemy, BossWarningKind>> = {
  'jangseung-warden': 'warden', imugi: 'flood', 'frost-demon': 'charge', 'wraith-general': 'ward',
  'cursed-warden': 'warden', 'black-dragon': 'flight', 'red-cliff-warden': 'rockfall',
  'red-cliff-giant': 'giant-smash',
};

function expeditionImpact(state: GameState, warning: NonNullable<GameState['bossWarning']>, boss?: Enemy): void {
  const { kind, lane } = warning;
  if (kind === 'rockfall') {
    addEffect(state, 'smash', warning, undefined, { figure: boss?.kind });
    for (const building of state.buildings) {
      if (building.hp <= 0 || distance(building, warning) >= rockfallRadius) continue;
      const damage = boss ? building.kind === 'tower' ? 26 : building.kind === 'palisade' ? 24 : 22 : 22;
      defendAgainstHit(state, building, damage);
    }
    for (const troop of state.troops) {
      if (troop.hp > 0 && troopKind(state, troop) !== 'archer' && distance(troop, warning) < rockfallRadius) {
        defendAgainstHit(state, troop, 16);
      }
    }
    return;
  }
  if (kind === 'ward' && boss) {
    const route = routesForNight(state.night, boss.variant)[boss.lane];
    const maxHp = ENEMIES['soul-stone'].hp;
    const progress = Math.max(0, Math.floor(boss.progress - 1));
    state.enemies.push({ ...route[progress], id: state.nextId++, kind: 'soul-stone', lane: boss.lane,
      progress, hp: maxHp, maxHp, cooldown: 0, variant: boss.variant });
    state.battle.total++;
    state.battle.spawned++;
    // The immediately summoned foe occupies a consumed slot so scripted spawns retain their indices.
    state.spawns.splice(state.battle.spawned - 1, 0, { kind: 'soul-stone', lane: boss.lane, time: state.battle.elapsed, variant: boss.variant });
    addEffect(state, 'recruit', warning, undefined, { figure: boss.kind });
    return;
  }

  const heavy = kind === 'landing' || kind === 'charge';
  const moving = heavy || kind === 'flight';
  const giantSmash = kind === 'giant-smash';
  const radius = giantSmash ? giantSmashRadius : kind === 'flood' || heavy ? 2.4 : 1.8;
  const victims = [...state.buildings.filter(({ kind: buildingKind }) => buildingKind === 'gate'
    || buildingKind === 'tower' || buildingKind === 'palisade'), ...state.troops];
  addEffect(state, moving ? 'pounce' : 'smash', boss ?? warning, moving || giantSmash ? warning : undefined, { figure: boss?.kind });
  for (const target of victims) {
    if (target.hp === 0 || (distance(target, warning) > radius && (!warning.from || distance(target, warning.from) > radius))) continue;
    const damage = giantSmash
      ? 'homeId' in target ? 28 : target.kind === 'tower' ? 30 : target.kind === 'palisade' ? 36 : 26
      : 'homeId' in target ? heavy ? 34 : 22 : target.kind === 'tower' ? heavy ? 30 : 24
        : target.kind === 'palisade' ? heavy ? 38 : 30 : heavy ? 36 : 24;
    defendAgainstHit(state, target, damage);
  }
  if (!boss) return;
  if (kind === 'flight') {
    const routes = routesForNight(state.night, boss.variant);
    const departing = routes[boss.lane].findIndex((point) => samePoint(point, BARRIER_POINTS[boss.lane]));
    const arriving = routes[lane].findIndex((point) => samePoint(point, BARRIER_POINTS[lane]));
    const approach = Math.max(0, arriving - Math.max(1, departing - boss.progress));
    boss.lane = lane;
    placeEnemy(boss, approach, state.night);
  } else if (kind === 'flood' && boss.progress < routesForNight(state.night, boss.variant)[boss.lane].length - 8) {
    boss.lane = lane;
    boss.variant = boss.variant === 1 ? 0 : 1;
    const route = routesForNight(state.night, boss.variant)[boss.lane];
    placeEnemy(boss, Math.min(boss.progress, route.length - 8), state.night);
  } else if (heavy) {
    const route = routesForNight(state.night, boss.variant)[boss.lane];
    const landing = route.findIndex((point) => samePoint(point, warning));
    if (landing > boss.progress) placeEnemy(boss, landing, state.night);
  }
  if (kind === 'landing') boss.landed = true;
  boss.cooldown = Math.max(boss.cooldown, 1200);
}

function expeditionActions(state: GameState): void {
  const bossKind = expeditionBoss(state.night);
  const boss = bossKind && state.enemies.find(({ kind, hp }) => kind === bossKind && hp > 0) || undefined;
  const warning = state.bossWarning;
  if (warning) {
    if (warning.bossId !== 0 && boss?.id !== warning.bossId) state.bossWarning = null;
    else {
      warning.remaining -= stepMs;
      if (warning.remaining > 0) return;
      state.bossWarning = null;
      expeditionImpact(state, warning, warning.bossId === 0 ? undefined : boss);
      if (boss && warning.bossId === boss.id) {
        boss.expeditionActions = (boss.expeditionActions ?? 0) + 1;
        const recovery = boss.kind === 'red-cliff-giant' ? (boss.expeditionActions === 1 ? 3700 : 11_000) - rockfallWarningMs
          : boss.kind === 'red-cliff-warden' ? 9000 : 8500;
        boss.nextKingAction = state.battle.elapsed + recovery;
      }
    }
    return;
  }

  const siegeIndex = state.expeditionSiegeIndex ?? 0;
  const siege = expeditionSieges(state.night)[siegeIndex];
  const rockfall = expeditionRockfalls(state.night)[siegeIndex];
  if (rockfall && rockfall.time - rockfallWarningMs <= state.battle.elapsed) {
    state.expeditionSiegeIndex = siegeIndex + 1;
    state.bossWarning = { ...rockfall.point, bossId: 0, lane: rockfall.lane, kind: 'rockfall',
      total: rockfallWarningMs, remaining: rockfallWarningMs };
    return;
  }
  if (siege && siege.time <= state.battle.elapsed) {
    state.expeditionSiegeIndex = siegeIndex + 1;
    state.bossWarning = { ...BARRIER_POINTS[siege.lane], bossId: 0, lane: siege.lane, kind: 'siege', total: 2600, remaining: 2600 };
    return;
  }

  if (!bossKind || !boss) return;
  const dragonLanding = bossKind === 'black-dragon' && boss.hp <= boss.maxHp / 2;
  if ((!dragonLanding || boss.landed) && state.battle.elapsed < (boss.nextKingAction ?? Infinity)) return;
  let kind = expeditionBossMoves[bossKind];
  if (kind === 'ward' && (boss.expeditionActions ?? 0) >= 2) return;
  if (dragonLanding) kind = 'landing';
  const lane = kind === 'flood' || kind === 'flight' ? boss.lane === 'west' ? 'east' : 'west' : boss.lane;
  const route = routesForNight(state.night, boss.variant)[boss.lane];
  const wall = BARRIER_POINTS[lane];
  const next = route[Math.min(route.length - 1, Math.floor(boss.progress + 2))];
  const wardenTargetsGate = boss.kind === 'red-cliff-warden' && !boss.wardenGateRockfall
    && (boss.expeditionActions ?? 0) > 0 && boss.hp < boss.maxHp;
  const giantTargetsGate = kind === 'giant-smash' && boss.expeditionActions === 1;
  const target = kind === 'charge' || kind === 'landing' ? next
    : kind === 'ward' ? boss : wardenTargetsGate || giantTargetsGate || distance(boss, GATE) <= 1.6 && lane === boss.lane ? GATE
      : kind === 'rockfall' ? rockfallPoints[lane] : wall;
  const total = kind === 'rockfall' || kind === 'giant-smash' ? rockfallWarningMs : 2600;
  if (wardenTargetsGate) boss.wardenGateRockfall = true;
  state.bossWarning = { x: target.x, y: target.y, bossId: boss.id, lane, kind, remaining: total, total,
    ...(kind === 'flight' ? { from: BARRIER_POINTS[boss.lane] } : {}) };
}

function fireAtExposedTower(state: GameState, enemy: Enemy): void {
  const ram = enemy.kind === 'wall-ram';
  if ((!ram && enemy.kind !== 'siege-effigy') || enemy.siegeFired) return;
  if (ram && meetsBarracksMelee(state, enemy)) {
    enemy.siegeFired = true;
    return;
  }
  const wall = laneWall(state, enemy.lane);
  const wallIndex = routesForNight(state.night, enemy.variant)[enemy.lane]
    .findIndex((point) => samePoint(point, BARRIER_POINTS[enemy.lane]));
  const target = nearest(enemy, state.buildings.filter((building) => building.kind === 'tower'
    && !(wall && (!ram || wall.fortified) && enemy.progress <= wallIndex && towerBehindWall(building, wall, enemy.lane))), siegeRange);
  if (!target) return;
  enemy.siegeFired = true;
  addEffect(state, 'arrow', enemy, target, { figure: enemy.kind });
  defendAgainstHit(state, target, ram ? 26 : siegeShotDamage);
}

function enemyAttacks(state: GameState, gate: Building): void {
  const standards = state.enemies.filter(({ kind, hp }) => kind === 'standard-bearer' && hp > 0);
  for (const enemy of state.enemies) {
    if (enemy.hp === 0 || state.bossWarning?.bossId === enemy.id) continue;
    const { speed, damage, cooldown } = ENEMIES[enemy.kind];
    enemy.cooldown = Math.max(0, enemy.cooldown - stepMs);
    const route = routesForNight(state.night, enemy.variant)[enemy.lane];
    const wall = laneWall(state, enemy.lane);
    const barrier = wall && distance(enemy, wall) <= 0.55 ? wall : undefined;
    const target = barrier ?? nearest(enemy, state.troops, 0.94)
      ?? (enemy.progress === route.length - 1 ? gate : undefined);
    if (!target || enemy.kind === 'wall-ram') fireAtExposedTower(state, enemy);
    if (!target) {
      const inspired = standards.some((standard) => standard !== enemy && standard.lane === enemy.lane && distance(standard, enemy) <= standardBearerRadius);
      const pace = speed * (inspired ? 1.23 : 1);
      placeEnemy(enemy, Math.min(route.length - 1, enemy.progress + pace * stepMs / 1000), state.night);
      continue;
    }
    if (enemy.cooldown > 0) continue;
    enemy.cooldown = cooldown;
    const dealt = barrier && enemy.kind === 'goblin' ? damage + 6 : damage;
    defendAgainstHit(state, target, dealt);
    if (enemy.kind === 'spider' && 'homeId' in target) target.cooldown = Math.max(target.cooldown, 500);
  }
}

function completeNight(state: GameState, defeated: boolean): void {
  const report: Report = {
    night: state.night, earned: emptyResources(), spentGrain: 0, recruited: 0, repaired: 0,
    defeated: state.battle.defeated,
  };
  state.report = report;
  if (state.bossWarning) state.bossWarning = null;
  if (defeated) {
    state.phase = 'defeat';
    return;
  }
  state.history.push(report);
  if (state.night === nightGoal(state)) {
    state.phase = 'victory';
    return;
  }

  settleDawn(state, report);
}

function settleDawn(state: GameState, report: Report): void {
  report.earned = production(state);
  if (state.night === openingNights) report.earned.wood += openingVictorySupply;
  if (state.night === midpointNight) report.earned.wood += midVictorySupply;
  report.earned.coin += state.night === 1 ? 2 : 3;
  for (const key of resourceKeys) state.resources[key] += report.earned[key];
  for (const building of state.buildings) {
    if (building.hp <= 0 || (building.kind !== 'gate' && building.kind !== 'palisade' && building.kind !== 'tower')) continue;
    const workshop = building.kind === 'palisade' && hasNeighbor(state, building, 'workshop');
    const mastery = building.kind === 'palisade' && hasCampaignTrait(state, 'mason-mastery');
    const recovered = Math.min(building.maxHp - building.hp, (workshop ? 18 : 6) + (mastery ? 6 : 0));
    building.hp += recovered;
    report.repaired += recovered;
    if (building.kind === 'tower' && recovered > 0) report.towerRepaired = (report.towerRepaired ?? 0) + recovered;
  }
  if (state.night === chapterNight) {
    const gate = state.buildings.find(({ kind }) => kind === 'gate');
    const wood = Math.max(0, 12 - state.resources.wood);
    const gateHp = gate ? Math.max(0, Math.min(60, gate.maxHp) - gate.hp) : 0;
    state.resources.wood += wood;
    report.earned.wood += wood;
    if (gate) gate.hp += gateHp;
    report.repaired += gateHp;
    report.support = { wood, gateHp };
  }
  state.night++;
  Object.assign(report, muster(state));
  for (const troop of state.troops) Object.assign(troop, formationPoint(state, troop));
  if (state.night === midpointNight + 1 && !state.guardian) state.phase = 'guardian';
  else if (state.night === openingNights || state.night === 5 || frontierTraitDay(state.night) || campaignTraitDay(state.night)) state.phase = 'trait';
  else state.phase = 'day';
  state.effects = [];
}

export function canContinueDefense(state: GameState): boolean {
  return state.phase === 'victory' && state.night < maxNight && state.night === nightGoal(state)
    && state.history.at(-1)?.night === state.night;
}

function startExpeditionRegion(state: GameState): void {
  state.night++;
  state.phase = 'day';
  const redCliff = state.night === redCliffFirstNight;
  state.resources = redCliff ? { grain: 42, wood: 66, coin: 44 } : { grain: 36, wood: 66, coin: 40 };
  state.buildings = [];
  state.troops = [];
  state.enemies = [];
  state.effects = [];
  state.spawns = [];
  state.battle = { elapsed: 0, spawned: 0, total: 0, defeated: 0 };
  state.frontierTraits = {};
  state.campaignTraits = {};
  state.guardianCharge = state.guardian ? 60 : 0;
  state.guardianCover = 0;
  state.gateShield = 0;
  state.bossWarning = null;
  state.paused = false;
  state.eveningElapsed = 0;
  state.pendingMs = 0;
  const gate = addBuilding(state, 'gate', GATE.x, GATE.y);
  addBuilding(state, 'house', 11, 7);
  addBuilding(state, 'house', 12, 7);
  addBuilding(state, 'farm', 9, 12);
  addBuilding(state, 'well', 9, 13);
  for (const x of [7, 17]) {
    const tower = addBuilding(state, 'tower', x, 8);
    if (!redCliff) tower.branch = 'marksman';
  }
  for (const lane of lanes) {
    const barrier = BARRIER_POINTS[lane];
    addBuilding(state, 'palisade', barrier.x, barrier.y);
  }
  addTroop(state, gate.id, 'west');
}

export function continueDefense(state: GameState): boolean {
  const report = state.history.at(-1);
  if (!canContinueDefense(state) || !report) return false;
  state.report = report;
  const nextRegion = expeditionRegion(state.night + 1);
  if (nextRegion && nextRegion.id !== expeditionRegion(state.night)?.id) startExpeditionRegion(state);
  else settleDawn(state, report);
  return true;
}

function battleStep(state: GameState): void {
  const gate = state.buildings.find(({ kind }) => kind === 'gate');
  if (!gate || gate.hp === 0) {
    completeNight(state, true);
    return;
  }

  state.battle.elapsed += stepMs;
  if (state.guardianCover) state.guardianCover = Math.max(0, state.guardianCover - stepMs);
  for (const effect of state.effects) effect.age += stepMs;
  state.effects = state.effects.filter(({ age, kind }) => age < (kind === 'guardian' ? 1400 : kind === 'pounce' ? 950 : 600));
  spawnEnemies(state);
  for (const enemy of state.enemies) {
    if (enemy.guarded && frontlineBreaksGuard(state, enemy)) {
      enemy.guarded = false;
      if (enemy.kind === 'red-cliff-giant') enemy.nextKingAction = state.battle.elapsed + 6000;
    }
  }
  towerAttacks(state, gate);
  troopAttacks(state);
  if (state.night === chapterNight) bossPounce(state, gate);
  if (state.night === secondChapterNight) goblinKingActions(state, gate);
  if (state.night > secondChapterNight) expeditionActions(state);
  enemyAttacks(state, gate);

  let defeatedNow = 0;
  for (const enemy of state.enemies) {
    if (enemy.hp > 0) continue;
    addEffect(state, 'fall', enemy, undefined, { figure: enemy.kind });
    defeatedNow++;
  }
  state.battle.defeated += defeatedNow;
  if (state.guardian && defeatedNow > 0) {
    const forestShrine = state.buildings.some((building) => building.kind === 'shrine' && !!forestNeighbor(building.x, building.y, state.night));
    addGuardianCharge(state, defeatedNow * (forestShrine ? 7 : 5));
  }
  state.enemies = state.enemies.filter(({ hp }) => hp > 0);
  state.troops = state.troops.filter(({ hp }) => hp > 0);
  state.buildings = state.buildings.filter(({ kind, hp }) => kind === 'gate' || hp > 0);

  if (gate.hp === 0) {
    completeNight(state, true);
  } else if (state.battle.spawned === state.battle.total && state.enemies.length === 0) {
    completeNight(state, false);
  }
}

function battleInProgress(state: GameState): boolean {
  return state.phase === 'evening' || state.phase === 'battle';
}

export function advance(state: GameState, ms: number): void {
  if (state.paused || !battleInProgress(state) || !Number.isFinite(ms) || ms <= 0) return;
  state.pendingMs += ms;
  while (state.pendingMs >= stepMs && battleInProgress(state)) {
    state.pendingMs -= stepMs;
    if (state.phase === 'evening') {
      state.eveningElapsed += stepMs;
      if (state.eveningElapsed >= eveningMs) state.phase = 'battle';
    } else {
      battleStep(state);
    }
  }
  if (!battleInProgress(state)) state.pendingMs = 0;
}
