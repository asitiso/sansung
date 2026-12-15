import { AUTO, BlendModes, Game, Scale, Scene, Textures } from 'phaser';
import type { GameObjects } from 'phaser';
import {
  BARRIER_POINTS, BUILDINGS, DEFENSE_POINTS, ENEMIES, GATE, GUARDIANS, HEIGHT, TOWER_BRANCHES, TROOPS, WIDTH, chapterNight, forecast,
  forecastWaves, kingSmashRadius, routesForNight, soulProtectionRadius, standardBearerRadius, terrainAt, towerRange, troopKind,
} from './model.ts';
import type { BuildKind, EnemyKind, GameState, Point, TowerBranch } from './model.ts';
import { expeditionBoss, expeditionRegion, expeditionRockfalls, expeditionSieges, expeditionWind, isCitadelInner } from './expedition.ts';
import type { ExpeditionRegionId } from './expedition.ts';
import { giantSmashRadius, redCliffBridgeNight, redCliffLastNight, rockfallPoints, stoneBridgePoint } from './red-cliff.ts';
import { illustrated128Files, illustrated128Style, illustrated128Texture } from './illustrated-128.ts';

const halfWidth = 32;
const halfHeight = 16;
const colors = { teal: 0xb4e1b1, gold: 0xffd482, red: 0xeb8e67, dust: 0xfaf0c3 };
const smashInk = 0x2c1a18;
const smashFill = 0xa14919;
const smashHatch = 0xffc75a;
const glowColors = {
  ember: { core: '#fff4d0', middle: '#ffaf527d', edge: '#ff723000' },
  spirit: { core: '#d3fff2', middle: '#64f6ca73', edge: '#45edbd00' },
  frost: { core: '#e3faff', middle: '#7bdaf882', edge: '#659fff00' },
};
type Glow = keyof typeof glowColors;
const buildingWidths: Record<BuildKind, number> = {
  gate: 99, house: 66, farm: 59, well: 38, sawmill: 64, barracks: 67, tower: 42, palisade: 52,
  market: 66, shrine: 52, temple: 66, workshop: 56,
  archery: 68, smithy: 66,
};
const upgradeWidths: Record<TowerBranch, number> = { flame: 55, marksman: 41, exorcist: 49 };
const branchColors: Record<TowerBranch, number> = { flame: 0xffac50, marksman: 0xc5eaff, exorcist: 0x98ffdb };
const enemyAppearance: Record<EnemyKind, { width: number; healthOffset: number }> = {
  wolf: { width: 59, healthOffset: 29 }, bandit: { width: 61, healthOffset: 39 },
  specter: { width: 61, healthOffset: 39 }, goblin: { width: 70, healthOffset: 45 },
  spider: { width: 62, healthOffset: 29 }, effigy: { width: 75, healthOffset: 45 },
  'siege-effigy': { width: 87, healthOffset: 50 },
  'black-tiger': { width: 123, healthOffset: 0 },
  'standard-bearer': { width: 77, healthOffset: 53 }, 'goblin-king': { width: 133, healthOffset: 0 },
  'jangseung-warden': { width: 108, healthOffset: 0 }, imugi: { width: 137, healthOffset: 0 },
  'frost-demon': { width: 112, healthOffset: 0 }, 'soul-stone': { width: 28, healthOffset: 37 },
  'wraith-general': { width: 129, healthOffset: 0 }, 'cursed-warden': { width: 120, healthOffset: 0 },
  'black-dragon': { width: 163, healthOffset: 0 },
  'wall-ram': { width: 86, healthOffset: 52 }, 'red-cliff-warden': { width: 133, healthOffset: 0 },
  'red-cliff-giant': { width: 154, healthOffset: 0 },
};
const troopWidths = { spearman: 61, archer: 66, armored: 68 };
const artPath = `${import.meta.env.BASE_URL}art/`;
const poses = ['idle', 'move', 'attack', 'fall'];
const keys = [
  'grass', 'grass-warm', 'grass-herbs', 'path', 'rock', 'water', 'forest', 'field',
  'pine', 'boulder', 'lantern', 'bridge-sprite', 'danger', 'stonewall', 'boss-paw', 'boss-banner', 'boss-smash', ...Object.keys(BUILDINGS),
  'tile-valley', 'tile-ferry', 'tile-snow', 'tile-spirits', 'tile-citadel', 'soul-stone',
  'tile-red-cliff', 'red-cliff-grass-alt', 'red-cliff-path', 'red-cliff-rock', 'red-cliff-water',
  'red-cliff-forest', 'red-cliff-field', 'red-cliff-paving', 'rockfall', 'red-cliff-stone-bridge', 'route-split',
  ...Object.keys(TOWER_BRANCHES).map((branch) => `tower-${branch}`),
  ...Object.keys(GUARDIANS).map((guardian) => `spirit-${guardian}`),
  ...[...Object.keys(TROOPS), ...Object.keys(ENEMIES)]
    .filter((unit) => unit !== 'soul-stone')
    .flatMap((unit) => poses.map((pose) => `${unit}-${pose}`)),
];

export function project(point: Point): Point {
  return { x: (point.x - point.y) * halfWidth, y: (point.x + point.y) * halfHeight };
}

function tileAtPosition(position: Point): Point {
  return {
    x: Math.round((position.y / halfHeight + position.x / halfWidth) / 2),
    y: Math.round((position.y / halfHeight - position.x / halfWidth) / 2),
  };
}

export type Placement = Point & {
  kind: BuildKind; ok: boolean; reason: string; bonuses: (Point & { label: string })[];
  siegeRisk?: 'exposed' | 'protected'; rockfallRisk?: boolean; giantSmashRisk?: boolean;
};

type WorldView = {
  placement: Placement | null;
  options: Point[];
  selection: Point | null;
};

type Hooks = {
  state: () => GameState | null;
  view: () => WorldView;
  tap: (tile: Point, buildingId?: number) => void;
  tick: (milliseconds: number) => void;
  cameraChanged: () => void;
  ready: (error?: string) => void;
  illustrationsChanged: (failed: boolean) => void;
};

type IllustrationsStatus = 'idle' | 'loading' | 'ready' | 'failed';

export class VillageWorld {
  private scene?: VillageScene;
  private center = project({ x: 12, y: 10 });
  private zoom = 1;
  private fitted = false;
  private pointers = new Map<number, Point>();
  private firstPointer?: Point;
  private gesture = false;

  constructor(private element: HTMLElement, private hooks: Hooks) {
    const attach = (scene: VillageScene) => {
      this.scene = scene;
      this.resize();
    };
    new Game({
      type: AUTO, parent: element, pixelArt: true, transparent: true,
      scale: { mode: Scale.RESIZE, width: element.clientWidth, height: element.clientHeight },
      audio: { noAudio: true }, banner: false,
      scene: new VillageScene(hooks, attach),
    });
    element.addEventListener('pointerdown', this.pointerDown);
    element.addEventListener('pointermove', this.pointerMove);
    element.addEventListener('pointerup', this.pointerUp);
    element.addEventListener('pointercancel', this.pointerCancel);
    element.addEventListener('lostpointercapture', this.pointerCancel);
    window.addEventListener('resize', this.resize);
  }

  get camera() { return { ...this.center, zoom: this.zoom }; }

  get illustrationsStatus() { return this.scene?.illustrationsStatus ?? 'idle'; }

  get art() { return this.scene?.art; }

  reset() {
    const bridgeChapter = (this.hooks.state()?.night ?? 0) >= redCliffBridgeNight;
    this.center = project(bridgeChapter ? { x: 13.3, y: 11.3 } : { x: 11.9, y: 9.9 });
    this.fitted = false;
    this.resize();
  }

  screen(point: Point): Point {
    const projected = project(point);
    const rect = this.element.getBoundingClientRect();
    return {
      x: rect.left + rect.width / 2 + (projected.x - this.center.x) * this.zoom,
      y: rect.top + rect.height / 2 + (projected.y - this.center.y) * this.zoom,
    };
  }

  refresh() { this.scene?.paint(); }

  private resize = () => {
    if (!this.fitted && this.element.clientWidth >= this.element.clientHeight) {
      this.zoom = PhaserClamp(Math.min(this.element.clientWidth / 870, this.element.clientHeight / 430), 0.58, 1.42);
      this.fitted = true;
    }
    this.applyCamera();
  };

  private applyCamera() {
    if (!this.scene) return;
    this.scene.cameras.main.setZoom(this.zoom).centerOn(this.center.x, this.center.y);
    this.hooks.cameraChanged();
  }

  private local(event: PointerEvent): Point {
    const rect = this.element.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  private gamePosition(local: Point): Point {
    return {
      x: this.center.x + (local.x - this.element.clientWidth / 2) / this.zoom,
      y: this.center.y + (local.y - this.element.clientHeight / 2) / this.zoom,
    };
  }

  private pointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const position = this.local(event);
    if (this.pointers.size === 0) {
      this.firstPointer = position;
      this.gesture = false;
    } else this.gesture = true;
    this.pointers.set(event.pointerId, position);
    this.element.setPointerCapture(event.pointerId);
  };

  private pointerMove = (event: PointerEvent) => {
    const previous = this.pointers.get(event.pointerId);
    if (!previous) return;
    const position = this.local(event);
    this.pointers.set(event.pointerId, position);
    const other = [...this.pointers].find(([id]) => id !== event.pointerId)?.[1];
    if (other) {
      const before = midpoint(other, previous);
      const anchor = this.gamePosition(before);
      const after = midpoint(other, position);
      this.zoom = PhaserClamp(this.zoom * distance(other, position) / Math.max(1, distance(other, previous)), 0.43, 2);
      const moved = this.gamePosition(after);
      this.center.x += anchor.x - moved.x;
      this.center.y += anchor.y - moved.y;
    } else {
      if (!this.gesture && this.firstPointer && distance(position, this.firstPointer) < 8) return;
      this.gesture = true;
      this.center.x -= (position.x - previous.x) / this.zoom;
      this.center.y -= (position.y - previous.y) / this.zoom;
    }
    this.center.x = PhaserClamp(this.center.x, -490, 650);
    this.center.y = PhaserClamp(this.center.y, 90, 575);
    this.applyCamera();
  };

  private pointerUp = (event: PointerEvent) => {
    if (!this.pointers.delete(event.pointerId)) return;
    const position = this.local(event);
    if (this.pointers.size > 0 || this.gesture || !this.firstPointer || distance(position, this.firstPointer) >= 8) return;
    const projected = this.gamePosition(position);
    this.hooks.tap(tileAtPosition(projected), this.scene?.buildingAt(projected));
  };

  private pointerCancel = (event: PointerEvent) => {
    if (!this.pointers.delete(event.pointerId)) return;
    this.gesture = true;
  };
}

const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const PhaserClamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

class VillageScene extends Scene {
  illustrationsStatus: IllustrationsStatus = 'idle';
  private illustrated = false;
  private warningTiles: Point[] = [];
  private terrain: GameObjects.Image[] = [];
  private terrainKey = '';
  private forecastNight = 0;
  private approaches: { id: string; point: Point; bridge?: boolean }[] = [];
  private worldObjects = new Map<string, GameObjects.Image>();
  private activeObjects = new Set<string>();
  private ground?: GameObjects.Graphics;
  private marks?: GameObjects.Graphics;
  private effects?: GameObjects.Graphics;
  private failures: string[] = [];
  private terrainTint?: number;
  private mist = false;
  private clock = 0;
  private reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(private hooks: Hooks, private attach: (scene: VillageScene) => void) { super('cheongsol'); }

  get art() {
    return {
      style: this.illustrated ? illustrated128Style : '',
      warningTiles: this.warningTiles,
      assets: [...new Set([...this.terrain, ...this.worldObjects.values()].map((image) => image.texture.key))]
        .filter((key) => key.startsWith(`${illustrated128Style}-`)).sort(),
    };
  }

  preload() {
    this.load.on('loaderror', this.recordLoadError);
    for (const key of keys) this.load.image(key, `${artPath}${key}.png`);
  }

  create() {
    this.load.off('loaderror', this.recordLoadError);
    if (this.failures.length) {
      this.hooks.ready(`지도 이미지를 불러오지 못했습니다. (${this.failures.join(', ')})`);
      return;
    }
    for (const [key, colors] of Object.entries(glowColors)) {
      const texture = this.textures.createCanvas(`glow-${key}`, 96, 96);
      if (!texture) continue;
      const context = texture.getContext();
      const gradient = context.createRadialGradient(48, 48, 0, 48, 48, 48);
      gradient.addColorStop(0, colors.core);
      gradient.addColorStop(0.32, colors.middle);
      gradient.addColorStop(1, colors.edge);
      context.fillStyle = gradient;
      context.fillRect(0, 0, 96, 96);
      texture.refresh();
    }
    this.ground = this.add.graphics().setDepth(100);
    this.marks = this.add.graphics().setDepth(4000);
    this.effects = this.add.graphics().setDepth(5000);
    this.attach(this);
    this.scale.on('resize', () => this.attach(this));
    this.hooks.ready();
    this.paint();
  }

  private recordLoadError = (file: { key: string }) => this.failures.push(file.key);

  private loadIllustrations() {
    this.illustrationsStatus = 'loading';
    for (const { key, url } of illustrated128Files) this.load.image(key, url);
    this.load.once('complete', () => {
      const failed = illustrated128Files.some(({ key }) => !this.textures.exists(key));
      this.illustrationsStatus = failed ? 'failed' : 'ready';
      if (!failed) {
        for (const { key } of illustrated128Files) this.textures.get(key).setFilter(Textures.FilterMode.LINEAR);
      }
      this.hooks.illustrationsChanged(failed);
    });
    this.load.start();
  }

  update(_: number, delta: number) {
    if (!this.ground) return;
    this.clock += delta;
    this.hooks.tick(delta);
    this.paint();
  }

  private tile(point: Point, night: number, region?: ExpeditionRegionId) {
    const { x, y } = point;
    const p = project(point);
    const terrain = terrainAt(x, y, night);
    const sample = (x * 7351 + y * 9467 + x * y * 97) % 109;
    const grass = region ? `tile-${region}` : sample % 9 < 6 ? 'grass' : sample % 9 < 8 ? 'grass-warm' : 'grass-herbs';
    const ground = terrain === 'bridge' ? 'water' : terrain;
    const key = region !== 'red-cliff' ? ground === 'grass' ? grass : ground
      : ground === 'grass' ? x === GATE.x && y === GATE.y ? 'red-cliff-paving' : sample % 3 ? grass : 'red-cliff-grass-alt'
        : `red-cliff-${ground}`;
    const tile = this.add.image(p.x, p.y, this.texture(key)).setDisplaySize(65.5, 33).setDepth(y + x);
    this.terrain.push(tile);

    const undergrowth = terrain === 'grass' && (x < 6 || y > 14 || y < 3) && sample % 8 === 0;
    const forestPine = terrain === 'forest' && sample % 5 < (this.illustrated ? 2 : 3);
    const decor = terrain === 'bridge' ? region === 'red-cliff' ? 'red-cliff-stone-bridge' : 'bridge-sprite'
      : forestPine || undergrowth ? 'pine'
      : terrain === 'rock' && (sample % 5 < 2) ? 'boulder' : null;
    if (decor) {
      const size = undergrowth ? 18 + sample % 12 : decor === 'pine' ? 50 + sample % 21 : decor === 'boulder' ? 32 + sample % 28 : 59;
      const sprite = this.add.image(p.x + (sample % 5 - 2) * 2, p.y + 9, this.texture(decor)).setOrigin(0.5, 1);
      sprite.setScale(size / sprite.width).setDepth(p.y * 2 + 990);
      this.terrain.push(sprite);
    }
  }

  private texture(key: string) { return this.illustrated ? illustrated128Texture(key) : key; }

  buildingAt(position: Point): number | undefined {
    const state = this.hooks.state();
    if (!state) return;
    const hits = state.buildings.filter((building) => {
      const image = this.worldObjects.get(`building-${building.id}`);
      if (!image || !image.visible) return false;
      const bounds = image.getBounds();
      return position.x >= bounds.left + bounds.width * 0.1 && position.x <= bounds.right - bounds.width * 0.1
        && position.y >= bounds.top + bounds.height * 0.08 && position.y <= bounds.bottom;
    });
    return hits.sort((a, b) => b.x + b.y - a.x - a.y)[0]?.id;
  }

  private image(id: string, key: string, p: Point, width: number, depth: number, tint = 0xffffff) {
    const texture = this.texture(key);
    let image = this.worldObjects.get(id);
    if (!image) {
      image = this.add.image(p.x, p.y, texture).setOrigin(0.5, 1);
      this.worldObjects.set(id, image);
    }
    if (image.texture.key !== texture) image.setTexture(texture);
    image.setPosition(p.x, p.y).setScale(width / image.width).setDepth(depth).setTint(tint).setAlpha(1).setFlipX(false);
    this.activeObjects.add(id);
    return image;
  }

  private glow(id: string, kind: Glow, point: Point, width: number, height: number, brightness: number, depth = 3900) {
    if (brightness <= 0) return;
    this.image(`glow-${id}`, `glow-${kind}`, point, width, depth).setOrigin(0.5)
      .setDisplaySize(width, height).setBlendMode(BlendModes.ADD).setAlpha(brightness);
  }

  private diamond(graphic: GameObjects.Graphics, tile: Point, color: number, opacity: number, line = 1) {
    const { x, y } = project(tile);
    graphic.fillStyle(color, opacity).lineStyle(line, color, Math.min(1, opacity + 0.42));
    graphic.beginPath().moveTo(x, y - 15).lineTo(x + 30, y).lineTo(x, y + 15).lineTo(x - 30, y).closePath();
    graphic.fillPath().strokePath();
  }

  private markArea(graphic: GameObjects.Graphics, center: Point, radius: number, color: number, opacity: number) {
    for (let x = -radius; x <= radius; x++) {
      for (let y = -radius; y <= radius; y++) {
        const distance = Math.abs(x) + Math.abs(y);
        if (distance > 0 && distance <= radius) this.diamond(graphic, { x: center.x + x, y: center.y + y }, color, opacity);
      }
    }
  }

  private markGiantSmash(graphic: GameObjects.Graphics, center: Point, preparing: boolean) {
    for (let x = center.x - giantSmashRadius; x <= center.x + giantSmashRadius; x++) {
      for (let y = center.y - giantSmashRadius; y <= center.y + giantSmashRadius; y++) {
        if (Math.abs(x - center.x) + Math.abs(y - center.y) > giantSmashRadius) continue;
        if (x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT) continue;
        if (!preparing) this.warningTiles.push({ x, y });
        const p = project({ x, y });
        const width = halfWidth - 3;
        const height = halfHeight - 2;
        graphic.fillStyle(smashFill, preparing ? 0.25 : 0.68).lineStyle(3.5, smashInk, preparing ? 0.55 : 0.98);
        graphic.beginPath().moveTo(p.x, p.y - height).lineTo(p.x + width, p.y)
          .lineTo(p.x, p.y + height).lineTo(p.x - width, p.y).closePath();
        graphic.fillPath().strokePath();
        graphic.lineStyle(1.6, smashHatch, preparing ? 0.56 : 0.97).strokePath();
        graphic.lineStyle(1.65, smashHatch, preparing ? 0.34 : 0.89);
        for (const stripe of [0.18, 0.4, 0.62, 0.84]) {
          graphic.lineBetween(p.x + stripe * width, p.y - (1 - stripe) * height,
            p.x - (1 - stripe) * width, p.y + stripe * height);
        }
      }
    }
  }

  private markGiantSmashCenter(graphic: GameObjects.Graphics, p: Point) {
    graphic.fillStyle(smashInk, 0.97).lineStyle(2, smashHatch, 1);
    graphic.beginPath().moveTo(p.x, p.y - 24).lineTo(p.x + 14, p.y - 10)
      .lineTo(p.x, p.y + 4).lineTo(p.x - 14, p.y - 10).closePath();
    graphic.fillPath().strokePath();
    graphic.fillStyle(0xffefb0, 1).fillRect(p.x - 2, p.y - 18, 4, 8).fillCircle(p.x, p.y - 6, 2);
  }

  private sideMarker(graphic: GameObjects.Graphics, p: Point, width: number, color: number) {
    graphic.fillStyle(0x171b25, 0.82).fillEllipse(p.x, p.y + 2, width + 4, width / 2 + 3);
    graphic.lineStyle(2, color, 0.94).strokeEllipse(p.x, p.y + 2, width, width / 2);
  }

  paint() {
    const ground = this.ground;
    const marks = this.marks;
    const effects = this.effects;
    if (!ground || !marks || !effects) return;
    ground.clear();
    marks.clear();
    effects.clear();
    this.warningTiles = [];
    this.activeObjects.clear();
    const state = this.hooks.state();
    const view = this.hooks.view();
    const night = state?.phase === 'battle' || state?.phase === 'evening' || state?.phase === 'defeat';
    const day = state?.night ?? 1;
    if (day === redCliffLastNight && this.illustrationsStatus === 'idle') this.loadIllustrations();
    this.illustrated = day === redCliffLastNight && this.illustrationsStatus === 'ready';
    const region = expeditionRegion(day);
    const bridgeChapter = region?.id === 'red-cliff' && day >= redCliffBridgeNight;
    const terrainKey = this.illustrated ? illustrated128Style : bridgeChapter ? 'red-cliff-bridge' : region?.id ?? 'cheongsol';
    if (this.terrainKey !== terrainKey) {
      for (const object of this.terrain) object.destroy();
      this.terrain = [];
      for (let y = 0; y < HEIGHT; y++) {
        for (let x = 0; x < WIDTH; x++) this.tile({ x, y }, day, region?.id);
      }
      this.terrainKey = terrainKey;
      this.terrainTint = undefined;
    }
    const mist = (region?.id === 'valley' || (!region && day > chapterNight)) && night;
    if (this.mist !== mist) {
      this.mist = mist;
      this.game.canvas.parentElement?.classList.toggle('valley-mist', mist);
    }
    const terrainTint = this.illustrated ? night ? 0xbac6e1 : 0xffffff
      : night ? region?.nightTint ?? 0x8393b3 : region?.dayTint ?? 0xffffff;
    if (this.terrainTint !== terrainTint) {
      for (const object of this.terrain) object.setTint(terrainTint);
      this.terrainTint = terrainTint;
    }
    const objectTint = night ? this.illustrated ? 0xe2e9fa : 0xa7b4d3 : 0xffffff;

    if (state) {
      const giantSmashWarning = this.illustrated && state.bossWarning?.kind === 'giant-smash' ? state.bossWarning : null;
      if (this.forecastNight !== day) {
        this.forecastNight = day;
        this.approaches = region?.id === 'ferry' || bridgeChapter ? [] : forecast(day).map((lane) => {
          const route = routesForNight(day)[lane];
          return { id: lane, point: route[Math.max(1, route.length - (region ? 14 : 8))] };
        });
        if (region?.id === 'ferry' || bridgeChapter) {
          const passes = new Map<string, { point: Point; bridge?: boolean }>();
          for (const { lane, variant = 0 } of forecastWaves(day)) {
            const route = routesForNight(day, variant)[lane];
            const bridge = bridgeChapter && variant === 1;
            const point = bridge ? stoneBridgePoint : route[bridgeChapter ? Math.max(1, route.length - 14) : 3];
            passes.set(`${lane}-${variant}`, { point, bridge });
          }
          this.approaches = [...passes].map(([id, entry]) => ({ id, ...entry }));
        }
      }
      for (const tile of view.options) {
        if (view.options.length < 28) this.diamond(ground, tile, colors.teal, 0.18);
        else {
          const p = project(tile);
          ground.fillStyle(colors.teal, 0.54).fillRect(p.x - 2, p.y - 1, 4, 2);
        }
      }
      if (region?.id === 'citadel' && day < 85 && !night) {
        for (let y = 12; y <= 13; y++) {
          for (let x = 10; x <= 14; x++) {
            if (isCitadelInner({ x, y })) this.diamond(ground, { x, y }, 0x9e777e, 0.14);
          }
        }
      }
      for (const { id, point, bridge } of this.approaches) {
        const arrow = project(point);
        this.image(`danger-${id}`, bridge ? 'route-split' : 'danger', { x: arrow.x, y: arrow.y - 9 + Math.sin(this.clock / 360) * 3 }, 25, 4050);
      }
      if (!night) {
        const wind = expeditionWind(day);
        if (wind) {
          const p = project(DEFENSE_POINTS[wind]);
          for (let index = 0; index < 3; index++) {
            const drift = Math.sin(this.clock / 310 + index) * 8;
            marks.lineStyle(2, 0xb8e7fa, 0.57).lineBetween(p.x - 39 + drift, p.y - 23 + index * 6, p.x - 9 + drift, p.y - 25 + index * 6);
          }
        }
        for (const lane of new Set(expeditionSieges(day).map((siege) => siege.lane))) {
          this.diamond(ground, BARRIER_POINTS[lane], colors.red, 0.11);
        }
        const rockfallSites = expeditionRockfalls(day).map(({ point }) => point);
        if (expeditionBoss(day) === 'red-cliff-warden') rockfallSites.push(rockfallPoints.west);
        for (const point of rockfallSites) {
          this.diamond(ground, point, 0xffb848, 0.27, 2);
          const anchor = project(point);
          this.image(`rockfall-${point.x}-${point.y}`, 'rockfall', { x: anchor.x, y: anchor.y + 7 }, 25, 3920);
        }
        if (expeditionBoss(day) === 'red-cliff-giant') {
          for (const point of [BARRIER_POINTS.east, GATE]) {
            if (this.illustrated) this.markGiantSmash(ground, point, true);
            else {
              this.markArea(ground, point, giantSmashRadius, 0xff985c, 0.08);
              this.diamond(ground, point, 0xff985c, 0.22, 2);
            }
          }
        }
      }
      for (const [lane, point] of Object.entries(DEFENSE_POINTS)) {
        this.diamond(ground, point, lane === 'east' ? 0x9ad4d8 : colors.gold, 0.12);
      }
      if (giantSmashWarning) this.markGiantSmash(ground, giantSmashWarning, false);

      for (const building of state.buildings) {
        if (building.hp <= 0 && building.kind !== 'gate') continue;
        const p = project(building);
        const width = building.fortified ? 59 : building.branch ? upgradeWidths[building.branch] : buildingWidths[building.kind];
        const texture = building.fortified ? 'stonewall' : building.branch ? `tower-${building.branch}` : building.kind;
        const image = this.image(`building-${building.id}`, texture, { x: p.x, y: p.y + 11 }, width, p.y * 2 + 1000, objectTint);
        if (building.hp <= 0) image.setTint(0x685d64).setAlpha(0.66);
        if (night && building.branch === 'flame') {
          this.glow(`tower-${building.id}`, 'ember', { x: p.x, y: p.y - image.displayHeight * 0.64 }, 83, 74,
            this.illustrated ? 0.16 : 0.25, this.illustrated ? 110 : 3900);
        }
        if (night && building.hp < building.maxHp && building.hp > 0) {
          this.bar(marks, p.x, p.y + 7 - image.displayHeight, Math.min(48, width - 5), building.hp / building.maxHp, colors.gold);
        }
      }
      for (const [index, tile] of [{ x: 11, y: 9 }, { x: 13, y: 9 }].entries()) {
        const p = project(tile);
        this.image(`lantern-${index}`, 'lantern', { x: p.x + 6, y: p.y + 6 }, 17, p.y * 2 + 980, night ? 0xffe0aa : 0xd4b6a1);
        if (night) {
          const flicker = this.reducedMotion.matches ? 0 : 0.035 * Math.sin(this.clock / 460 + index * 1.7);
          this.glow(`lantern-pool-${index}`, 'ember', { x: p.x + 6, y: p.y + 3 }, 157, 87, 0.51 + flicker,
            this.illustrated ? 110 : 3900);
          this.glow(`lantern-flame-${index}`, 'ember', { x: p.x + 6, y: p.y - 12 }, 50, 47,
            (this.illustrated ? 0.28 : 0.60) + flicker);
        }
      }

      for (const troop of state.troops) {
        if (troop.hp <= 0) continue;
        const p = project(troop);
        const kind = troopKind(state, troop);
        const attacking = state.effects.some((effect) => (effect.kind === 'melee' || (kind === 'archer' && effect.kind === 'arrow'))
          && distance(effect, troop) < 0.22);
        const pose = attacking ? 'attack' : night && Math.floor(state.battle.elapsed / 280 + troop.id) % 2 === 0 ? 'move' : 'idle';
        if (this.illustrated) this.sideMarker(ground, p, 26, 0x9ef1da);
        this.spriteUnit(`troop-${troop.id}`, `${kind}-${pose}`, p, troopWidths[kind], troop.lane === 'west', objectTint);
        if (night && troop.hp < troop.maxHp) this.bar(marks, p.x, p.y - 36, 23, troop.hp / troop.maxHp, colors.teal);
      }
      const banners = state.enemies.filter((enemy) => enemy.kind === 'standard-bearer' && enemy.hp > 0);
      const soulStones = state.enemies.filter(({ kind, hp }) => kind === 'soul-stone' && hp > 0);
      const regionalBoss = expeditionBoss(day);
      for (const enemy of state.enemies) {
        const p = project(enemy);
        const boss = enemy.kind === 'black-tiger' || enemy.kind === 'goblin-king' || enemy.kind === regionalBoss;
        const signature = state.effects.find((effect) => (effect.figure === enemy.kind || (enemy.kind === 'black-tiger' && effect.kind === 'pounce')
          || (enemy.kind === 'goblin-king' && (effect.kind === 'smash' || effect.kind === 'recruit')))
          && (effect.kind === 'pounce' || effect.kind === 'smash' || effect.kind === 'recruit'));
        const attacking = signature || state.effects.some((effect) => (effect.kind === 'melee'
          || (effect.kind === 'arrow' && effect.figure === enemy.kind)) && distance(effect, enemy) < 0.22);
        const pose = attacking ? 'attack' : Math.floor(state.battle.elapsed / 160 + enemy.id) % 2 ? 'move' : 'idle';
        const flying = enemy.kind === 'black-dragon' && state.bossWarning?.kind === 'flight';
        const floating = flying ? -24 + Math.sin(state.battle.elapsed / 160) * 4
          : enemy.kind === 'specter' ? Math.sin(state.battle.elapsed / 240 + enemy.id) * 2 - 3 : 0;
        const appearance = enemyAppearance[enemy.kind];
        const leap = signature?.kind === 'pounce' ? signature : undefined;
        let pictured = p;
        if (leap && leap.toX !== undefined && leap.toY !== undefined && leap.age < 360) {
          const start = project(leap);
          const destination = project({ x: leap.toX, y: leap.toY });
          const time = leap.age / 360;
          pictured = {
            x: start.x + (destination.x - start.x) * time,
            y: start.y + (destination.y - start.y) * time - Math.sin(Math.PI * time) * 41,
          };
        }
        if (boss) {
          ground.fillStyle(0x883836, 0.34).fillEllipse(p.x, p.y, 83, 34);
          const guardPulse = 0.66 + Math.sin(this.clock / 180) * 0.18;
          ground.lineStyle(2, enemy.guarded ? 0x92eaf7 : 0xe88956, enemy.guarded ? guardPulse : 0.64).strokeEllipse(p.x, p.y, 78, 30);
        }
        if (enemy.kind === 'standard-bearer') {
          ground.fillStyle(0xc28336, 0.18).fillEllipse(p.x, p.y, 66, 29);
          ground.lineStyle(1, 0xffc478, 0.65).strokeEllipse(p.x, p.y, 62, 27);
        } else if (banners.some((banner) => banner.lane === enemy.lane
          && Math.abs(banner.x - enemy.x) + Math.abs(banner.y - enemy.y) <= standardBearerRadius)) {
          ground.lineStyle(1, 0xffc478, 0.52).strokeEllipse(p.x, p.y, 19, 9);
        }
        if (enemy.kind === 'soul-stone') {
          ground.fillStyle(0x6bdbe1, 0.13).fillEllipse(p.x, p.y, 130, 58);
          ground.lineStyle(1, 0x8ef5eb, 0.45).strokeEllipse(p.x, p.y, 130, 58);
        } else if (enemy.kind === 'specter') {
          const source = soulStones.find((stone) => stone.lane === enemy.lane
            && Math.abs(stone.x - enemy.x) + Math.abs(stone.y - enemy.y) <= soulProtectionRadius);
          if (source) {
            const anchor = project(source);
            ground.lineStyle(1, 0x8ef5eb, 0.58).lineBetween(anchor.x, anchor.y, p.x, p.y);
            ground.lineStyle(2, 0x8ef5eb, 0.72).strokeEllipse(p.x, p.y, 26, 13);
          }
        }
        const tint = this.illustrated ? 0xffffff : enemy.kind === 'siege-effigy' ? 0xffaa86 : boss
          ? 0xffffff : enemy.kind === 'specter' ? 0xe5ffff : 0xc8cee1;
        if (this.illustrated && !boss) this.sideMarker(ground, p, 25, 0xffa079);
        if (enemy.kind === 'siege-effigy' || enemy.kind === 'wall-ram') ground.lineStyle(2, 0xff985c, 0.8).strokeEllipse(p.x, p.y, 39, 17);
        const texture = enemy.kind === 'soul-stone' ? enemy.kind : `${enemy.kind}-${pose}`;
        this.spriteUnit(`enemy-${enemy.id}`, texture, { x: pictured.x, y: pictured.y + floating }, appearance.width,
          enemy.lane === 'east', tint);
        if (appearance.healthOffset) this.bar(marks, p.x, p.y + floating - appearance.healthOffset, 21, enemy.hp / enemy.maxHp, colors.red);
      }

      if (giantSmashWarning) {
        this.markGiantSmashCenter(marks, project(giantSmashWarning));
      } else if (state.bossWarning) {
        const warning = state.bossWarning;
        const p = project(warning);
        const pulse = 0.30 + 0.18 * Math.sin(state.battle.elapsed / 110);
        const kind = warning.kind;
        const support = kind === 'recruit' || kind === 'ward';
        const smash = kind === 'smash' || kind === 'siege' || kind === 'landing' || kind === 'warden' || kind === 'giant-smash';
        const indicator = kind === 'rockfall' ? 'rockfall' : support ? 'boss-banner' : smash ? 'boss-smash' : 'boss-paw';
        const color = support || kind === 'rockfall' ? 0xffbb63 : kind === 'flood' || kind === 'flight' ? 0x8bcfde : 0xff6350;
        const chargeGlow = kind === 'flood' || kind === 'flight' || kind === 'charge' ? 'frost' : kind === 'ward' ? 'spirit' : 'ember';
        this.glow('warning', chargeGlow, p, 116, 71, 0.22 + 0.13 * (1 - warning.remaining / warning.total));
        if (!support && kind !== 'rockfall') {
          const wide = kind === 'flood' || kind === 'charge' || kind === 'landing';
          const radius = kind === 'giant-smash' ? giantSmashRadius : wide ? 2 : Math.floor(smash ? kingSmashRadius : 1.6);
          for (const center of warning.from ? [warning, warning.from] : [warning]) {
            this.markArea(ground, center, radius, color, pulse * 0.22);
          }
        }
        this.diamond(ground, warning, color, pulse, 3);
        if (warning.from) {
          const departure = project(warning.from);
          this.glow('warning-origin', chargeGlow, departure, 116, 71, 0.28);
          this.diamond(ground, warning.from, color, pulse, 3);
          ground.lineStyle(4, color, pulse).lineBetween(departure.x, departure.y, p.x, p.y);
        }
        this.image('boss-marker', indicator, { x: p.x, y: p.y + 8 }, support ? 22 : 33, 4100).setAlpha(0.72 + pulse / 2);
      }
      if (view.selection) this.diamond(ground, view.selection, colors.gold, 0.19, 2);
      if (view.placement) this.drawPlacement(view.placement, ground, marks);
      for (const effect of state.effects) this.drawEffect(effect, effects);
    }

    for (const [id, image] of this.worldObjects) {
      if (this.activeObjects.has(id)) continue;
      image.destroy();
      this.worldObjects.delete(id);
    }
  }

  private spriteUnit(id: string, key: string, point: Point, width: number, flip: boolean, tint: number) {
    this.image(id, key, { x: point.x, y: point.y + 4 }, width, point.y * 2 + 1020, tint).setOrigin(0.5, 62 / 64).setFlipX(flip);
  }

  private drawPlacement(placement: Placement, ground: GameObjects.Graphics, marks: GameObjects.Graphics) {
    const p = project(placement);
    const color = placement.ok ? colors.teal : colors.red;
    if (placement.kind === 'tower' && placement.ok) {
      const range = towerRange(placement);
      for (let x = -range; x <= range; x++) {
        for (let y = -range; y <= range; y++) {
          if (Math.abs(x) + Math.abs(y) <= range) this.diamond(ground, { x: placement.x + x, y: placement.y + y }, color, 0.07);
        }
      }
    }
    this.diamond(ground, placement, color, 0.28, 3);
    if (placement.ok && (placement.siegeRisk === 'exposed' || placement.rockfallRisk || placement.giantSmashRisk)) {
      this.diamond(marks, placement, colors.gold, 0.12, 2);
    }
    const preview = this.image('preview', placement.kind, { x: p.x, y: p.y + 11 }, buildingWidths[placement.kind], p.y * 2 + 1001, color);
    preview.setAlpha(placement.ok ? 0.72 : 0.37);
    for (const neighbor of placement.bonuses) {
      const b = project(neighbor);
      this.diamond(ground, neighbor, colors.gold, 0.2, 2);
      marks.lineStyle(2, colors.dust, 0.92);
      for (let n = 0; n < 4; n++) {
        const from = n / 4;
        const to = from + 0.13;
        marks.lineBetween(p.x + (b.x - p.x) * from, p.y + (b.y - p.y) * from,
          p.x + (b.x - p.x) * to, p.y + (b.y - p.y) * to);
      }
    }
  }

  private bar(graphic: GameObjects.Graphics, x: number, y: number, width: number, value: number, color: number) {
    graphic.fillStyle(0x20232b, 0.92).fillRect(x - width / 2 - 1, y - 1, width + 2, 5);
    graphic.fillStyle(color).fillRect(x - width / 2, y, Math.min(1, Math.max(0, value)) * width, 3);
  }

  private drawEffect(effect: GameState['effects'][number], graphic: GameObjects.Graphics) {
    const from = project(effect);
    const opacity = Math.max(0, 1 - effect.age / 360);
    if (this.illustrated && effect.kind === 'smash' && effect.figure === 'red-cliff-giant') {
      const impact = project({ x: effect.toX ?? effect.x, y: effect.toY ?? effect.y });
      const progress = Math.min(1, effect.age / 600);
      const fade = 1 - progress;
      const expansion = this.reducedMotion.matches ? 0 : 1 - (1 - progress) ** 3;
      const width = 145 + expansion * 38;
      this.glow(`impact-${effect.id}`, 'ember', impact, width + 20, 76, 0.70 * fade, 115);
      graphic.lineStyle(3.8, smashInk, fade).strokeEllipse(impact.x, impact.y, width, width / 2);
      graphic.lineStyle(2.2, smashHatch, fade).strokeEllipse(impact.x, impact.y, width, width / 2);
      this.image(`impact-art-${effect.id}`, 'fx-smash', impact, width, 4900)
        .setOrigin(0.5, 0.72).setAlpha(Math.min(1, fade * 1.35));
      return;
    }
    if (effect.kind === 'smash' || effect.kind === 'recruit') {
      const impact = project({ x: effect.toX ?? effect.x, y: effect.toY ?? effect.y });
      const recruit = effect.kind === 'recruit';
      const radius = 16 + effect.age / 13;
      const fade = Math.max(0, 1 - effect.age / 650);
      const hue = effect.figure === 'imugi' ? 'frost' : effect.figure === 'wraith-general' ? 'spirit' : 'ember';
      this.glow(`impact-${effect.id}`, hue, impact, 96 + radius, 53 + radius / 2, 0.65 * fade * fade);
      graphic.lineStyle(3, recruit ? 0xffd385 : 0xff865c, fade).strokeEllipse(impact.x, impact.y, radius * 2, radius);
      return;
    }
    if (effect.kind === 'guardian' && effect.guardian) {
      const fade = Math.max(0, 1 - effect.age / 1400);
      this.glow(`guardian-${effect.id}`, 'spirit', { x: from.x, y: from.y - 16 }, 157, 120, 0.72 * fade);
      graphic.fillStyle(0xa7ffdc, fade * 0.32).fillEllipse(from.x, from.y, 100 + effect.age / 8, 36 + effect.age / 15);
      this.image(`guardian-${effect.id}`, `spirit-${effect.guardian}`, { x: from.x, y: from.y + 10 }, 96, 4200)
        .setAlpha(fade);
      return;
    }
    if (effect.kind === 'pounce') {
      if (effect.age < 360) return;
      const landing = project({ x: effect.toX ?? effect.x, y: effect.toY ?? effect.y });
      const impactAge = effect.age - 360;
      const radius = 17 + impactAge / 12;
      const intensity = Math.max(0, 1 - impactAge / 550);
      this.glow(`landing-${effect.id}`, effect.figure === 'frost-demon' ? 'frost' : 'ember', landing,
        126 + radius, 67 + radius / 2, 0.78 * intensity * intensity);
      graphic.lineStyle(3, 0xff985c, intensity).strokeEllipse(landing.x, landing.y, radius * 2, radius);
      graphic.fillStyle(0xec6947, intensity * 0.4).fillEllipse(landing.x, landing.y, radius * 2, radius);
      return;
    }
    if (effect.kind === 'fall') {
      graphic.fillStyle(0xd0ad89, opacity * 0.65).fillEllipse(from.x, from.y, 18, 6);
      if (effect.figure) {
        const width = effect.figure === 'spearman' || effect.figure === 'archer' || effect.figure === 'armored'
          ? troopWidths[effect.figure] : enemyAppearance[effect.figure].width;
        const key = effect.figure === 'soul-stone' ? effect.figure : `${effect.figure}-fall`;
        this.image(`fall-${effect.id}`, key, { x: from.x, y: from.y + 4 }, width, from.y * 2 + 1015, 0xb0acc0)
          .setOrigin(0.5, 62 / 64).setAlpha(opacity);
      }
      return;
    }
    if (effect.kind === 'arrow' && effect.toX !== undefined && effect.toY !== undefined) {
      const to = project({ x: effect.toX, y: effect.toY });
      const t = Math.min(1, effect.age / 210);
      const fly = (portion: number) => ({
        x: from.x + (to.x - from.x) * portion,
        y: from.y - 37 + (to.y - from.y + 27) * portion - Math.sin(portion * Math.PI) * 26,
      });
      const a = fly(Math.max(0, t - 0.22));
      const b = fly(t);
      if (effect.figure === 'siege-effigy' || effect.figure === 'wall-ram') {
        this.glow(`shot-${effect.id}`, 'ember', b, t < 1 ? 50 : 88, t < 1 ? 47 : 60, 0.82 * opacity);
        graphic.fillStyle(0xffd791, opacity).fillCircle(b.x, b.y, 5);
        graphic.lineStyle(2, 0xc97142, opacity).lineBetween(a.x, a.y, b.x, b.y);
        return;
      }
      const color = effect.branch ? branchColors[effect.branch] : colors.dust;
      const flame = effect.branch === 'flame';
      graphic.lineStyle(flame ? 3 : 2, color, opacity).lineBetween(a.x, a.y, b.x, b.y);
      if (flame) {
        const hit = t >= 0.8;
        this.glow(`shot-${effect.id}`, 'ember', b, hit ? 73 : 44, hit ? 50 : 40, 0.72 * opacity);
        graphic.fillStyle(0xffe9ba, opacity).fillCircle(b.x, b.y, hit ? 3 : 2);
      }
      return;
    }
    const length = 5 + effect.age / 36;
    graphic.lineStyle(2, colors.gold, opacity);
    graphic.lineBetween(from.x - length, from.y - 6, from.x + length, from.y - 18);
    graphic.lineBetween(from.x - 4, from.y - 15, from.x + 5, from.y - 7);
  }
}
