import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  advance, assignTroop, build, buildPreview, canContinueDefense, canFortifyWall, canSummonGuardian,
  canUpgradeTower, chooseGuardian, chooseTrait, continueDefense, ENEMIES, forecast, forecastEnemies, forecastWaves, fortifyWall, newGame,
  isExpeditionCheckpoint, nightGoal, population, production, repairGate, ROUTES, routesForNight, startNight, stoneWallBonus, stoneWallCost,
  summonGuardian, terrainAt, TOWER_BRANCHES, towerRange, traitsFor, troopKind, upgradeTower,
} from '../src/model.ts';
import { expeditionRockfalls } from '../src/expedition.ts';
import { redCliffBridgeNight, stoneBridgePoint } from '../src/red-cliff.ts';

test('siege specialists debut on one flank and forecast the same formation as battle', () => {
  const state = newGame(7);
  state.night = 7;
  assert.equal(forecastEnemies(6).includes('siege-effigy'), false);
  assert.equal(forecastEnemies(7).includes('siege-effigy'), true);
  assert.equal(startNight(state), true);
  assert.deepEqual(state.spawns.filter(({ kind }) => kind === 'siege-effigy').map(({ lane }) => lane), ['west']);
  assert.ok(forecastWaves(7).some(({ lane, kinds }) => lane === 'west' && kinds.includes('siege-effigy')));
});

test('tower preview uses the same blocking wall as siege fire in battle', () => {
  const opening = newGame(7);
  opening.night = 7;
  opening.troops = [];
  assert.equal(buildPreview(opening, 'tower', 7, 9).siegeRisk, 'exposed');
  const shielded = structuredClone(opening);
  assert.equal(build(shielded, 'palisade', 7, 10), true);
  assert.equal(buildPreview(shielded, 'tower', 7, 9).siegeRisk, 'protected');
  for (const state of [opening, shielded]) {
    assert.equal(build(state, 'tower', 7, 9), true);
    const tower = state.buildings.at(-1)!;
    const pathIndex = ROUTES.west.findIndex(({ x, y }) => x === 6 && y === 10);
    state.phase = 'battle';
    state.battle.total = 1;
    state.battle.spawned = 1;
    state.enemies = [{ ...ROUTES.west[pathIndex], id: 100, lane: 'west', kind: 'siege-effigy', hp: 100, maxHp: 100,
      cooldown: 0, progress: pathIndex }];
    tower.cooldown = 2000;
    advance(state, 200);
    assert.equal(tower.hp < tower.maxHp, state === opening);
  }
});

test('boss impact hurts towers inside the warning and dawn repairs surviving towers', () => {
  for (const [night, kind, warningKind] of [[12, 'black-tiger', undefined], [24, 'goblin-king', 'smash']] as const) {
    const state = newGame(7);
    state.night = night;
    assert.equal(build(state, 'tower', 7, 9), true);
    assert.equal(build(state, 'tower', 7, 7), true);
    const nearby = state.buildings.at(-2)!;
    const distant = state.buildings.at(-1)!;
    state.phase = 'battle';
    state.battle.total = 1;
    state.battle.spawned = 1;
    state.enemies = [{ ...ROUTES.west[0], id: 100, lane: 'west', kind, hp: 100, maxHp: 100,
      cooldown: 0, progress: 0 }];
    state.bossWarning = { x: 7, y: 10, bossId: 100, lane: 'west', remaining: 100, total: 100, kind: warningKind };
    advance(state, 100);
    assert.ok(nearby.hp < nearby.maxHp);
    assert.equal(distant.hp, distant.maxHp);
    const damaged = nearby.hp;
    state.enemies[0].hp = 0;
    advance(state, 100);
    assert.equal(state.phase, 'victory');
    if (night === 24) continue;
    assert.equal(continueDefense(state), true);
    assert.ok(nearby.hp > damaged && nearby.hp <= nearby.maxHp);
    assert.equal(state.report!.towerRepaired, nearby.hp - damaged);
  }
});

test('a twelfth-night victory settles the intermission once with recovery floors', () => {
  const old = newGame(7);
  old.night = 12;
  old.phase = 'victory';
  old.resources.wood = 0;
  const gate = old.buildings.find(({ kind }) => kind === 'gate')!;
  gate.hp = 1;
  old.history.push({ night: 12, earned: { grain: 0, wood: 0, coin: 0 }, spentGrain: 0, recruited: 0, repaired: 0, defeated: 30 });
  const restored = JSON.parse(JSON.stringify(old)) as typeof old;
  assert.equal(continueDefense(restored), true);
  assert.equal(restored.night, 13);
  assert.equal(restored.resources.wood, 12);
  assert.equal(restored.buildings[0].hp, 60);
  assert.equal(continueDefense(restored), false);
  assert.equal(restored.resources.wood, 12);
  assert.equal(restored.history[0].earned.wood, 12);
});

function completedOpening(seed = 1159) {
  const state = newGame(seed);
  assert.equal(build(state, 'farm', 9, 12), true);
  assert.equal(build(state, 'well', 9, 13), true);
  assert.equal(build(state, 'barracks', 11, 8), true);
  assignTroop(state, state.troops[1].id, 'west');
  assert.equal(startNight(state), true);
  advance(state, 120_000);
  assert.equal(build(state, 'tower', 7, 8), true);
  assert.equal(startNight(state), true);
  advance(state, 120_000);
  assert.equal(chooseTrait(state, 'stronghold'), true);
  assert.equal(build(state, 'palisade', 7, 10), true);
  assert.equal(build(state, 'palisade', 17, 10), true);
  for (const [index, troop] of state.troops.entries()) assignTroop(state, troop.id, index === 0 ? 'west' : 'east');
  assert.equal(startNight(state), true);
  advance(state, 120_000);
  assert.equal(state.phase, 'victory');
  return state;
}

test('routes are contiguous, pass over a bridge and converge at the gate', () => {
  for (const route of Object.values(ROUTES)) {
    assert.deepEqual(route.at(-1), { x: 12, y: 9 });
    for (let i = 1; i < route.length; i++) {
      const previous = route[i - 1];
      assert.equal(Math.abs(route[i].x - previous.x) + Math.abs(route[i].y - previous.y), 1);
    }
  }
  assert.equal(ROUTES.west.filter(({ x, y }) => terrainAt(x, y) === 'bridge').length, 1);
  assert.equal(towerRange({ x: 7, y: 8 }), 4);
  assert.equal(towerRange({ x: 17, y: 8 }), 3);
});

test('placement applies edge combinations once and rejects invalid or duplicate purchases', () => {
  const state = newGame(7);
  assert.deepEqual(state.resources, { grain: 3, wood: 32, coin: 12 });
  assert.equal(build(state, 'farm', 9, 12), true);
  assert.equal(build(state, 'well', 10, 13), true);
  assert.equal(production(state).grain, 6);
  const preview = buildPreview(state, 'well', 9, 13);
  assert.equal(preview.ok, true);
  assert.match(preview.bonuses[0].label, /\+4 → \+6/);
  assert.equal(build(state, 'well', 9, 13), true);
  assert.equal(build(state, 'well', 8, 12), true);
  assert.equal(production(state).grain, 8);
  assert.equal(build(state, 'well', 9, 13), false);
  assert.equal(build(state, 'tower', 7, 10), false);
  assert.equal(build(state, 'palisade', 9, 11), false);
  assert.equal(state.resources.wood, 9);
});

test('a well adjacent to the starting house expands the population cap', () => {
  const state = newGame(7);
  assert.deepEqual(population(state), { used: 1, limit: 3 });
  assert.equal(build(state, 'well', 10, 7), true);
  assert.deepEqual(population(state), { used: 1, limit: 4 });
  assert.equal(build(state, 'well', 11, 6), true);
  assert.deepEqual(population(state), { used: 1, limit: 4 });
});

test('recruitment fills open slots once and two-lane defense can win at equal cost', () => {
  const state = newGame();
  assert.equal(build(state, 'farm', 9, 12), true);
  assert.equal(build(state, 'well', 9, 13), true);
  assert.equal(build(state, 'barracks', 11, 8), true);
  assert.equal(assignTroop(state, state.troops[1].id, 'west'), true);
  assert.equal(startNight(state), true);
  advance(state, 120_000);
  assert.equal(state.phase, 'day');
  assert.equal(state.night, 2);
  assert.equal(state.report?.night, 1);
  assert.equal(state.report?.recruited, 1);
  assert.equal(state.report?.earned.grain, 8);
  assert.equal(state.report?.spentGrain, 6);
  assert.equal(build(state, 'tower', 7, 8), true);
  assert.equal(startNight(state), true);
  advance(state, 120_000);
  assert.equal(state.phase, 'trait');
  assert.equal(chooseTrait(state, 'stronghold'), true);
  assert.equal(chooseTrait(state, 'harvest'), false);
  assert.equal(build(state, 'palisade', 7, 10), true);
  assert.equal(build(state, 'palisade', 17, 10), true);
  const concentrated = structuredClone(state);
  for (const [index, troop] of state.troops.entries()) assignTroop(state, troop.id, index === 0 ? 'west' : 'east');
  for (const troop of concentrated.troops) assignTroop(concentrated, troop.id, 'west');
  assert.equal(startNight(state), true);
  advance(state, 120_000);
  assert.equal(state.phase, 'victory');
  assert.equal(state.history.length, 3);
  assert.equal(state.buildings.find(({ kind }) => kind === 'gate')?.hp, 100);
  assert.equal(startNight(concentrated), true);
  advance(concentrated, 120_000);
  assert.equal(concentrated.phase, 'defeat');
});

test('idle play is defeated and a dead gate takes priority over wave completion', () => {
  const idle = newGame(7);
  assert.equal(startNight(idle), true);
  advance(idle, 120_000);
  assert.equal(idle.phase, 'defeat');
  assert.equal(idle.buildings.find(({ kind }) => kind === 'gate')?.hp, 0);

  const simultaneous = newGame();
  startNight(simultaneous);
  advance(simultaneous, 1400);
  simultaneous.battle.spawned = simultaneous.battle.total;
  simultaneous.buildings[0].hp = 0;
  advance(simultaneous, 100);
  assert.equal(simultaneous.phase, 'defeat');
});

test('gate repair charges only a possible daytime repair and caps health at maximum', () => {
  const state = newGame();
  assert.equal(repairGate(state), false);
  assert.equal(state.resources.wood, 32);
  const gate = state.buildings[0];
  gate.hp = 95;
  assert.equal(repairGate(state), true);
  assert.equal(gate.hp, 100);
  assert.equal(state.resources.wood, 28);
  gate.hp = 70;
  startNight(state);
  assert.equal(repairGate(state), false);
  assert.equal(state.resources.wood, 28);
});

test('harvest pays for immediate recruitment and remains used after a reload', () => {
  const state = newGame();
  assert.equal(build(state, 'barracks', 11, 8), true);
  state.night = 3;
  state.phase = 'trait';
  assert.equal(chooseTrait(state, 'harvest'), true);
  assert.deepEqual(population(state), { used: 3, limit: 3 });
  assert.equal(state.resources.grain, 3);
  const reloaded = JSON.parse(JSON.stringify(state)) as typeof state;
  assert.equal(chooseTrait(reloaded, 'harvest'), false);
  assert.deepEqual(reloaded, state);
});

test('volley fires when an enemy reaches the gate approach and can only fire once', () => {
  const state = newGame();
  state.night = 3;
  state.phase = 'trait';
  assert.equal(chooseTrait(state, 'volley'), true);
  assert.equal(startNight(state), true);
  assert.equal(state.volleyReady, true);
  let volleyFired = false;
  for (let tick = 0; tick < 500 && state.volleyReady; tick++) {
    advance(state, 100);
    if (state.effects.some((effect) => effect.kind === 'arrow' && effect.x === 12 && effect.y === 9)) {
      volleyFired = true;
    }
  }
  assert.equal(volleyFired, true);
  assert.equal(state.volleyReady, false);
  advance(state, 120_000);
  assert.equal(state.volleyReady, false);
});

test('snapshots and different advance chunking preserve a seeded night, including pause', () => {
  const state = newGame(7);
  assert.equal(build(state, 'tower', 7, 8), true);
  assert.equal(startNight(state), true);
  const reloaded = JSON.parse(JSON.stringify(state)) as typeof state;
  state.paused = true;
  advance(state, 8_000);
  assert.equal(state.phase, 'evening');
  state.paused = false;
  advance(state, 42_000);
  for (let i = 0; i < 1500; i++) advance(reloaded, 28);
  assert.deepEqual(reloaded, state);
});

test('a saved third-night victory settles dawn exactly once when the player continues', () => {
  const state = JSON.parse(JSON.stringify(completedOpening())) as ReturnType<typeof newGame>;
  const previousWood = state.resources.wood;
  const earnedWood = production(state).wood + 14;
  const defeated = state.history[2].defeated;
  assert.notEqual(state.report, state.history.at(-1));
  assert.equal(nightGoal(state), 3);
  assert.equal(canContinueDefense(state), true);
  assert.equal(continueDefense(state), true);
  assert.equal(state.phase, 'day');
  assert.equal(state.night, 4);
  assert.equal(nightGoal(state), 6);
  assert.equal(state.resources.wood, previousWood + earnedWood);
  assert.equal(state.history.length, 3);
  assert.equal(state.history[2].earned.wood, earnedWood);
  assert.equal(state.history[2].defeated, defeated);
  assert.deepEqual(state.report, state.history.at(-1));
  const once = structuredClone(state);
  assert.equal(continueDefense(state), false);
  assert.deepEqual(state, once);
});

test('ammunition branches can only be bought once per daytime tower after the opening', () => {
  const state = completedOpening();
  const tower = state.buildings.find(({ kind }) => kind === 'tower')!;
  assert.equal(upgradeTower(state, tower.id, 'marksman'), false);
  assert.equal(continueDefense(state), true);
  const before = { ...state.resources };
  const cost = TOWER_BRANCHES.marksman.cost;
  assert.equal(canUpgradeTower(state, tower.id, 'marksman'), true);
  assert.equal(upgradeTower(state, tower.id, 'marksman'), true);
  assert.equal(tower.branch, 'marksman');
  assert.equal(towerRange(tower), 5);
  assert.equal(state.resources.wood, before.wood - (cost.wood ?? 0));
  assert.equal(state.resources.coin, before.coin - (cost.coin ?? 0));
  const after = { ...state.resources };
  assert.equal(upgradeTower(state, tower.id, 'flame'), false);
  assert.equal(upgradeTower(state, state.buildings[0].id, 'exorcist'), false);
  assert.deepEqual(state.resources, after);
});

test('night-five traits have their own single saved choice and the opening choice persists', () => {
  const state = completedOpening();
  continueDefense(state);
  state.night = 5;
  state.phase = 'trait';
  const before = { ...state.resources };
  assert.deepEqual(traitsFor(state).map(({ id }) => id), ['resupply', 'rampart', 'sentries']);
  assert.equal(chooseTrait(state, 'harvest'), false);
  assert.equal(chooseTrait(state, 'resupply'), true);
  assert.equal(state.resources.wood, before.wood + 10);
  assert.equal(state.resources.coin, before.coin + 6);
  assert.equal(state.selectedTrait, 'stronghold');
  assert.equal(state.laterTrait, 'resupply');
  const reloaded = JSON.parse(JSON.stringify(state)) as typeof state;
  assert.equal(chooseTrait(reloaded, 'resupply'), false);
  assert.deepEqual(reloaded, state);
});

test('exorcist arrows overcome specter resistance while ordinary arrows deal half damage', () => {
  const ordinary = newGame();
  ordinary.night = 5;
  ordinary.troops = [];
  assert.equal(build(ordinary, 'tower', 7, 8), true);
  const tower = ordinary.buildings.at(-1)!;
  const exorcist = structuredClone(ordinary);
  assert.equal(upgradeTower(exorcist, tower.id, 'exorcist'), false);
  exorcist.resources.coin++;
  assert.equal(upgradeTower(exorcist, tower.id, 'exorcist'), true);

  for (const state of [ordinary, exorcist]) {
    assert.equal(startNight(state), true);
    assert.equal(upgradeTower(state, tower.id, 'flame'), false);
    advance(state, 1_400);
    state.enemies.push({
      kind: 'specter', lane: 'west', x: 7, y: 10, progress: 6,
      hp: 42, maxHp: 42, cooldown: 0, id: state.nextId++,
    });
    advance(state, 100);
  }

  assert.equal(ordinary.enemies[0].hp, 32);
  assert.equal(exorcist.enemies.length, 0);
  assert.equal(exorcist.effects.find(({ kind }) => kind === 'arrow')?.branch, 'exorcist');
});

function completedMiddle() {
  const state = completedOpening(7);
  assert.equal(continueDefense(state), true);
  assert.equal(state.resources.wood, 21);
  const west = state.buildings.find(({ kind }) => kind === 'tower')!;
  assert.equal(upgradeTower(state, west.id, 'flame'), true);
  assert.equal(build(state, 'tower', 17, 8), true);
  assert.deepEqual(forecast(4), ['west', 'east']);
  assert.ok(forecastEnemies(4).includes('goblin'));
  assert.ok(forecastEnemies(5).includes('specter'));
  assert.equal(startNight(state), true);
  advance(state, 120_000);
  assert.equal(state.phase, 'trait');
  assert.equal(state.night, 5);
  assert.equal(chooseTrait(state, 'resupply'), true);
  const east = state.buildings.find(({ kind, x }) => kind === 'tower' && x === 17)!;
  assert.equal(upgradeTower(state, east.id, 'exorcist'), true);
  assert.equal(build(state, 'palisade', 17, 10), true);
  assert.equal(startNight(state), true);
  advance(state, 120_000);
  assert.equal(state.phase, 'day');
  assert.equal(state.night, 6);
  assert.equal(startNight(state), true);
  advance(state, 120_000);
  assert.equal(state.phase, 'victory');
  assert.deepEqual(state.history.map(({ night }) => night), [1, 2, 3, 4, 5, 6]);
  assert.equal(state.buildings[0].hp, 100);
  return state;
}

test('a continued game forecasts goblins and specters and can finish all six nights', () => {
  const state = completedMiddle();
  assert.equal(nightGoal(state), 6);
  assert.equal(canContinueDefense(state), true);
});

test('a saved sixth-night victory opens night seven with one correctly settled report', () => {
  const state = JSON.parse(JSON.stringify(completedMiddle())) as ReturnType<typeof newGame>;
  const before = structuredClone(state.resources);
  const defeated = state.history[5].defeated;
  assert.equal(continueDefense(state), true);
  assert.equal(state.phase, 'guardian');
  assert.equal(state.night, 7);
  assert.equal(nightGoal(state), 12);
  assert.equal(state.history.length, 6);
  assert.equal(state.history[5].defeated, defeated);
  assert.equal(state.resources.wood, before.wood + state.history[5].earned.wood);
  assert.deepEqual(state.history[5], state.report);
  const once = structuredClone(state);
  assert.equal(continueDefense(state), false);
  assert.deepEqual(state, once);
});

function openingFrontier(guardian: 'white-tiger' | 'black-tortoise' = 'white-tiger') {
  const state = completedMiddle();
  assert.equal(continueDefense(state), true);
  assert.equal(startNight(state), false);
  assert.equal(chooseGuardian(state, guardian), true);
  assert.equal(state.phase, 'trait');
  assert.equal(chooseGuardian(state, guardian), false);
  const saved = JSON.parse(JSON.stringify(state)) as typeof state;
  assert.deepEqual(traitsFor(saved), traitsFor(state));
  assert.equal(chooseTrait(state, 'route-supply'), true);
  assert.equal(state.frontierTraits?.[7], 'route-supply');
  return state;
}

test('frontier buildings unlock on day seven and add their placement and production bonuses', () => {
  const early = newGame();
  assert.equal(buildPreview(early, 'market', 12, 7).ok, false);
  const state = openingFrontier();
  const base = production(state);
  assert.equal(build(state, 'market', 12, 7), true);
  assert.equal(production(state).coin, base.coin + 4);
  const shrine = buildPreview(state, 'shrine', 19, 7);
  assert.equal(shrine.ok, true);
  assert.deepEqual(shrine.bonuses, [{ x: 20, y: 7, label: '적 격퇴 시 영물 기운 +2' }]);
  assert.equal(buildPreview(state, 'temple', 18, 8).bonuses[0].label, '원혼 대상 화살 피해 +50%');
  assert.equal(buildPreview(state, 'workshop', 7, 9).bonuses[0].label, '아침 방어벽 복구 +12');
});

test('a stone wall keeps prior damage, pays its cost once, and has one upgrade', () => {
  const early = completedMiddle();
  const oldWall = early.buildings.find(({ kind }) => kind === 'palisade')!;
  assert.equal(canFortifyWall(early, oldWall.id), false);
  const state = openingFrontier();
  const wall = state.buildings.find(({ kind, x }) => kind === 'palisade' && x === 17)!;
  const { hp, maxHp } = wall;
  const before = { ...state.resources };
  assert.equal(canFortifyWall(state, wall.id), true);
  assert.equal(fortifyWall(state, wall.id), true);
  assert.equal(wall.fortified, true);
  assert.equal(wall.hp, hp + stoneWallBonus);
  assert.equal(wall.maxHp, maxHp + stoneWallBonus);
  assert.equal(state.resources.wood, before.wood - (stoneWallCost.wood ?? 0));
  assert.equal(state.resources.coin, before.coin - (stoneWallCost.coin ?? 0));
  assert.equal(fortifyWall(state, wall.id), false);
});

test('white tiger attacks only the nearest threat lane when ready', () => {
  const state = openingFrontier();
  assert.equal(state.guardian, 'white-tiger');
  assert.equal(startNight(state), true);
  advance(state, 1400);
  state.guardianCharge = 100;
  assert.equal(canSummonGuardian(state), false);
  state.enemies.push(
    { kind: 'goblin', lane: 'west', x: 8, y: 10, progress: 7, hp: 62, maxHp: 62, cooldown: 0, id: state.nextId++ },
    { kind: 'specter', lane: 'east', x: 18, y: 10, progress: 6, hp: 42, maxHp: 42, cooldown: 0, id: state.nextId++ },
  );
  assert.equal(canSummonGuardian(state), true);
  assert.equal(summonGuardian(state), true);
  assert.deepEqual(state.enemies.map(({ hp }) => hp), [6, 42]);
  assert.equal(state.guardianCharge, 0);
  assert.equal(state.effects.at(-1)?.guardian, 'white-tiger');
  assert.equal(summonGuardian(state), false);
});

test('black tortoise spends a full gauge once and shields the gate and frontline', () => {
  const state = openingFrontier('black-tortoise');
  state.troops = [];
  assert.equal(startNight(state), true);
  advance(state, 1400);
  state.guardianCharge = 100;
  state.paused = true;
  assert.equal(canSummonGuardian(state), false);
  state.paused = false;
  assert.equal(summonGuardian(state), true);
  assert.equal(summonGuardian(state), false);
  assert.equal(state.gateShield, 45);
  state.enemies.push({
    kind: 'bandit', lane: 'west', x: 12, y: 9, progress: ROUTES.west.length - 1,
    hp: 46, maxHp: 46, cooldown: 0, id: state.nextId++,
  });
  advance(state, 100);
  assert.equal(state.buildings.find(({ kind }) => kind === 'gate')?.hp, 100);
  assert.equal(state.gateShield, 40);
  assert.equal(state.guardianCover, 6900);
});

function completedFirstChapter() {
  const state = openingFrontier();
  const wall = (x: number) => state.buildings.find((entry) => entry.kind === 'palisade' && entry.x === x);
  const tower = (x: number, y: number) => state.buildings.find((entry) => entry.kind === 'tower' && entry.x === x && entry.y === y);
  assert.ok(forecastEnemies(7).includes('spider'));
  assert.ok(forecastEnemies(7).includes('effigy'));
  assert.ok(forecastEnemies(12).includes('black-tiger'));
  assert.equal(fortifyWall(state, wall(7)!.id), true);
  assert.equal(fortifyWall(state, wall(17)!.id), true);
  assert.equal(build(state, 'tower', 8, 9), true);

  let warned = false;
  let impacted = false;
  let summoned = false;
  for (let night = 7; night <= 12; night++) {
    assert.equal(state.night, night);
    if (night === 8) {
      assert.equal(upgradeTower(state, tower(8, 9)!.id, 'flame'), true);
      assert.equal(build(state, 'workshop', 7, 9), true);
    }
    if (night === 9) {
      assert.equal(state.phase, 'trait');
      assert.equal(chooseTrait(state, 'mason-aid'), true);
      assert.equal(build(state, 'tower', 16, 9), true);
      assert.equal(upgradeTower(state, tower(16, 9)!.id, 'exorcist'), true);
    }
    if (night === 11) {
      assert.equal(state.phase, 'trait');
      assert.equal(chooseTrait(state, 'gate-ward'), true);
    }
    if ((night === 8 || night === 10 || night === 11) && !wall(17)) {
      assert.equal(build(state, 'palisade', 17, 10), true);
    }

    assert.equal(startNight(state), true);
    let nightSummoned = false;
    for (let tick = 0; tick < 750 && ['evening', 'battle'].includes(state.phase); tick++) {
      advance(state, 100);
      if (night === 12 && state.bossWarning) warned = true;
      if (night === 12 && state.effects.some(({ kind }) => kind === 'pounce')) impacted = true;
      const timely = night === 7 && state.battle.elapsed >= 20_000 || night === 12 && !!state.bossWarning;
      if (!nightSummoned && timely && canSummonGuardian(state)) {
        assert.equal(summonGuardian(state), true);
        nightSummoned = true;
        if (night === 12) summoned = true;
      }
    }
  }

  assert.equal(warned, true);
  assert.equal(impacted, true);
  assert.equal(summoned, true);
  assert.equal(state.phase, 'victory');
  assert.equal(state.history.length, 12);
  assert.equal(state.battle.defeated, state.battle.total);
  assert.equal(state.enemies.length, 0);
  assert.equal(canContinueDefense(state), true);
  return state;
}

test('the first chapter ends on night twelve after the tiger warns and lands', () => {
  completedFirstChapter();
});

test('the recruit forecast is ordered and new building adjacency upgrades one barracks slot', () => {
  const state = newGame(7);
  state.night = 13;
  state.resources = { grain: 40, wood: 50, coin: 30 };
  assert.equal(buildPreview(state, 'archery', 13, 8).ok, false);
  assert.equal(forecastWaves(14)[0].lane, 'east');
  assert.equal(forecastWaves(14)[1].lane, 'west');
  assert.deepEqual(forecastWaves(16)[0].kinds.slice(0, 2), ['siege-effigy', 'standard-bearer']);
  assert.equal(build(state, 'barracks', 11, 8), true);
  state.night = 14;
  assert.equal(build(state, 'archery', 13, 8), true);
  assert.ok(state.troops.some((troop) => troopKind(state, troop) === 'archer'));
  assert.equal(buildPreview(state, 'smithy', 12, 8).ok, false);
  state.night = 16;
  assert.equal(buildPreview(state, 'smithy', 12, 8).bonuses.length, 2);
  assert.equal(build(state, 'smithy', 12, 8), true);
  assert.equal(state.troops.filter((troop) => troopKind(state, troop) === 'armored').length, 1);
});

test('the king cancels a telegraphed call on defeat and no reinforcements remain in the total', () => {
  const state = newGame(7);
  state.night = 24;
  assert.equal(startNight(state), true);
  advance(state, 1400);
  state.spawns = [{ kind: 'goblin-king', lane: 'west', time: 0 }];
  state.battle.spawned = 1;
  state.battle.total = 1;
  const { hp } = ENEMIES['goblin-king'];
  const king = { ...ROUTES.west[0], id: 500, kind: 'goblin-king' as const, lane: 'west' as const, hp, maxHp: hp, progress: 0, cooldown: 0, nextKingAction: 0 };
  state.enemies.push(king);
  advance(state, 100);
  assert.equal(state.bossWarning?.kind, 'recruit');
  king.hp = 0;
  advance(state, 2700);
  assert.equal(state.bossWarning, null);
  assert.equal(state.battle.total, 1);
  assert.equal(state.battle.defeated, 1);
  assert.equal(state.phase, 'victory');
});

test('only arrived reinforcements remain to be fought if the king falls after a call', () => {
  const state = newGame(7);
  state.night = 24;
  assert.equal(startNight(state), true);
  state.spawns = [{ kind: 'goblin-king', lane: 'west', time: 100 }];
  state.battle.total = 1;
  advance(state, 1400 + 900);
  assert.equal(state.bossWarning?.kind, 'recruit');
  advance(state, 2700);
  assert.equal(state.battle.spawned, 2);
  assert.equal(state.battle.total, 4);
  state.enemies.find(({ kind }) => kind === 'goblin-king')!.hp = 0;
  advance(state, 100);
  assert.equal(state.battle.total, 2);
  assert.equal(state.phase, 'battle');
  state.enemies[0].hp = 0;
  advance(state, 100);
  assert.equal(state.phase, 'victory');
  assert.equal(state.battle.defeated, 2);
});

test('the second chapter continues the recovered roster through both king patterns and night twenty-four', () => {
  const state = completedFirstChapter();
  assert.equal(continueDefense(state), true);
  assert.equal(state.night, 13);
  const warnings = new Set<string>();
  for (let night = 13; night <= 24; night++) {
    if (state.phase === 'trait') assert.equal(chooseTrait(state, traitsFor(state)[0].id), true);
    assert.equal(state.night, night);
    if (night === 14) {
      assert.equal(build(state, 'house', 12, 7), true);
      assert.equal(build(state, 'archery', 13, 8), true);
      const archer = state.troops.find((troop) => troopKind(state, troop) === 'archer')!;
      assert.equal(assignTroop(state, archer.id, 'east'), true);
    }
    if (night === 16) {
      assert.equal(build(state, 'smithy', 12, 8), true);
    }
    assert.equal(startNight(state), true);
    for (let step = 0; step < 900 && ['evening', 'battle'].includes(state.phase); step++) {
      advance(state, 100);
      if (state.bossWarning?.kind) warnings.add(state.bossWarning.kind);
      if (state.bossWarning?.kind === 'smash' && canSummonGuardian(state)) assert.equal(summonGuardian(state), true);
    }
  }
  assert.deepEqual([...warnings].sort(), ['recruit', 'smash']);
  assert.equal(state.phase, 'victory');
  assert.equal(state.history.length, 24);
  assert.equal(state.battle.defeated, state.battle.total);
  assert.equal(canContinueDefense(state), true);
});

test('a boss guard stops guardian damage and breaks only after frontline contact', () => {
  const state = newGame(7);
  state.night = 24;
  state.guardian = 'white-tiger';
  state.guardianCharge = 100;
  assert.equal(build(state, 'palisade', 7, 10), true);
  const wall = state.buildings.at(-1)!;
  assert.equal(fortifyWall(state, wall.id), true);
  assert.equal(startNight(state), true);
  state.spawns = [{ kind: 'goblin-king', lane: 'west', time: 100 }];
  state.battle.total = 1;
  advance(state, 1500);
  const king = state.enemies[0];
  assert.equal(king.guarded, true);
  assert.equal(summonGuardian(state), false);
  assert.equal(king.hp, king.maxHp);
  // Place the live enemy at the stone wall to exercise its frontline contact without changing HP.
  Object.assign(king, { x: wall.x, y: wall.y, progress: ROUTES.west.findIndex(({ x, y }) => x === wall.x && y === wall.y) });
  advance(state, 100);
  assert.equal(king.guarded, false);
  assert.equal(summonGuardian(state), true);
  assert.equal(king.hp, king.maxHp - 56);
});

test('ferry variants reserve their paths and the inner citadel becomes buildable on day 85', () => {
  const state = newGame();
  state.night = 40;
  const routes = routesForNight(40);
  const alternate = routesForNight(40, 1);
  for (const lane of ['west', 'east'] as const) {
    assert.notDeepEqual(routes[lane], alternate[lane]);
    assert.deepEqual(routes[lane].at(-1), ROUTES[lane].at(-1));
    assert.deepEqual(alternate[lane].at(-1), ROUTES[lane].at(-1));
  }
  const bridge = alternate.west.find(({ x, y }) => x === 4 && y === 7)!;
  assert.equal(terrainAt(bridge.x, bridge.y, state.night), 'bridge');
  assert.equal(buildPreview(state, 'tower', bridge.x, bridge.y).ok, false);
  assert.ok(forecastWaves(40).some(({ variant }) => variant === 1));
  state.night = 84;
  assert.match(buildPreview(state, 'tower', 11, 12).reason, /85일차/);
  state.night = 85;
  assert.equal(buildPreview(state, 'tower', 11, 12).ok, true);
});

test('a legacy night 24 victory advances through all six late bosses and retains the outer citadel on day 85', () => {
  const archived = newGame();
  archived.night = 24;
  archived.phase = 'victory';
  archived.guardian = 'white-tiger';
  archived.history.push({ night: 24, earned: { grain: 0, wood: 0, coin: 0 }, spentGrain: 0, recruited: 0, repaired: 0, defeated: 31 });
  const state = JSON.parse(JSON.stringify(archived)) as typeof archived;
  const notices = new Set<string>();
  const towers = [[8, 11, 'flame'], [16, 11, 'exorcist'], [10, 9, 'flame'], [14, 9, 'exorcist'],
    [11, 11, 'marksman'], [13, 11, 'marksman'], [8, 9, 'marksman'], [16, 9, 'marksman'],
    [9, 9, 'flame'], [15, 9, 'exorcist'], [10, 11, 'flame'], [14, 11, 'exorcist'],
    [11, 12, 'marksman'], [13, 12, 'marksman']] as const;

  for (let night = 25; night <= 96; night++) {
    if (state.phase === 'victory') {
      const priorBuildingIds = state.buildings.map(({ id }) => id);
      assert.equal(continueDefense(state), true);
      assert.equal(state.guardian, archived.guardian);
      assert.equal(state.seed, archived.seed);
      assert.deepEqual(state.history[0], archived.history[0]);
      assert.equal(state.buildings.some(({ id }) => priorBuildingIds.includes(id)), night === 85);
    }
    assert.equal(state.night, night);
    assert.equal(nightGoal(state), Math.ceil(night / 12) * 12);
    if (state.phase === 'trait') {
      const offer = traitsFor(state);
      assert.equal(offer.length, 3);
      assert.equal(chooseTrait(state, (offer.find(({ id }) => id === 'mason-mastery' || id === 'mountain-provisions' || id === 'guardian-breath') ?? offer[0]).id), true);
    }
    const gate = state.buildings.find(({ kind }) => kind === 'gate')!;
    while (gate.hp < 80 && repairGate(state)) { /* Spend daytime wood on gate damage. */ }
    for (const x of [7, 17]) build(state, 'palisade', x, 10);
    for (const wall of state.buildings.filter(({ kind, fortified }) => kind === 'palisade' && !fortified)) fortifyWall(state, wall.id);
    build(state, 'barracks', 11, 8);
    for (const x of [7, 17]) build(state, 'workshop', x, 9);
    for (const [x, y, branch] of towers) {
      build(state, 'tower', x, y);
      const tower = state.buildings.find((item) => item.kind === 'tower' && item.x === x && item.y === y);
      if (tower) upgradeTower(state, tower.id, branch);
    }
    for (const [index, troop] of state.troops.entries()) assignTroop(state, troop.id, index % 2 ? 'east' : 'west');
    assert.equal(startNight(state), true);
    for (let step = 0; step < 1500 && ['evening', 'battle'].includes(state.phase); step++) {
      advance(state, 100);
      if (state.bossWarning?.kind) notices.add(state.bossWarning.kind);
    }
    assert.notEqual(state.phase, 'defeat', `night ${night}`);
    assert.equal(state.battle.defeated, state.battle.total, `night ${night}`);
    if (night % 12 === 0) assert.equal(state.phase, 'victory');
  }
  assert.equal(state.history.length, 73);
  assert.equal(canContinueDefense(state), true);
  assert.deepEqual([...notices], ['warden', 'flood', 'charge', 'ward', 'siege', 'flight', 'landing']);
});

test('a saved night 96 victory enters red cliff once and keeps its campaign history and guardian', () => {
  const archive = newGame(1159);
  archive.night = 96;
  archive.phase = 'victory';
  archive.guardian = 'black-tortoise';
  archive.guardianCharge = 29;
  archive.history.push({ night: 96, earned: { grain: 0, wood: 0, coin: 0 }, spentGrain: 0, recruited: 0, repaired: 0, defeated: 26 });
  const loaded = structuredClone(archive);
  assert.equal(nightGoal(loaded), 96);
  assert.equal(continueDefense(loaded), true);
  assert.equal(loaded.night, 97);
  assert.equal(nightGoal(loaded), 112);
  assert.equal(loaded.phase, 'day');
  assert.deepEqual(loaded.history, archive.history);
  assert.deepEqual(loaded.resources, { grain: 42, wood: 66, coin: 44 });
  assert.equal(loaded.guardian, archive.guardian);
  assert.equal(loaded.guardianCharge, 60);
  assert.equal(loaded.buildings.filter(({ kind, branch }) => kind === 'tower' && !branch).length, 2);
  assert.equal(loaded.buildings.filter(({ kind, fortified }) => kind === 'palisade' && !fortified).length, 2);
  assert.equal(continueDefense(loaded), false);
  assert.deepEqual(loaded.resources, { grain: 42, wood: 66, coin: 44 });
  assert.deepEqual(Array.from({ length: 16 }, (_, n) => 97 + n).filter(isExpeditionCheckpoint), [97, 105]);
});

test('red cliff publishes the planned formations and puts the guarded warden in the final wave', () => {
  const totals = [10, 10, 16, 11, 15, 16, 21, 21, 11, 16, 21, 21, 20, 26, 16, 27];
  for (const [index, expected] of totals.entries()) {
    const state = newGame();
    state.night = 97 + index;
    assert.equal(startNight(state), true);
    assert.equal(state.spawns.length, expected);
    assert.equal(nightGoal(state), 112);
    assert.equal(state.spawns.some(({ kind }) => kind === 'red-cliff-warden'), state.night === 112);
  }
  const bossNight = newGame();
  bossNight.night = 112;
  assert.equal(startNight(bossNight), true);
  advance(bossNight, 15_400);
  const warden = bossNight.enemies.find(({ kind }) => kind === 'red-cliff-warden')!;
  assert.equal(warden.hp, 900);
  assert.equal(warden.guarded, true);
  advance(bossNight, 5000);
  assert.equal(bossNight.bossWarning?.kind, 'rockfall');
  assert.equal(bossNight.bossWarning?.bossId, warden.id);
  assert.equal(bossNight.bossWarning?.total, 3200);
});

test('the forecasted red cliff rockfall hits its marked tile and leaves the adjacent tile untouched', () => {
  const state = newGame();
  state.night = 100;
  const [event] = expeditionRockfalls(state.night);
  assert.deepEqual(event.point, { x: 6, y: 9 });
  assert.equal(buildPreview(state, 'tower', 6, 9).rockfallRisk, true);
  assert.equal(buildPreview(state, 'tower', 7, 9).rockfallRisk, undefined);
  assert.equal(build(state, 'tower', 6, 9), true);
  assert.equal(build(state, 'tower', 7, 9), true);
  const [target, neighbor] = state.buildings.slice(-2);
  assert.equal(startNight(state), true);
  state.spawns = [{ lane: 'west', kind: 'bandit', time: 90_000 }];
  state.battle.total = 1;
  advance(state, 16_200);
  assert.deepEqual(state.bossWarning, { ...event.point, lane: event.lane, bossId: 0, kind: 'rockfall', remaining: 3200, total: 3200 });
  advance(state, 3200);
  assert.equal(target.hp, target.maxHp - 22);
  assert.equal(neighbor.hp, neighbor.maxHp);
  assert.equal(state.bossWarning, null);
});

test('a wall ram hits an exposed tower only once and recognizes a fortified wall', () => {
  const state = newGame();
  state.night = 101;
  state.resources = { grain: 10, wood: 60, coin: 30 };
  assert.equal(build(state, 'palisade', 7, 10), true);
  assert.equal(fortifyWall(state, state.buildings.at(-1)!.id), true);
  assert.equal(build(state, 'tower', 7, 9), true);
  assert.equal(buildPreview(state, 'tower', 6, 9).siegeRisk, 'exposed');
  assert.equal(build(state, 'tower', 6, 9), true);
  const [covered, exposed] = state.buildings.slice(-2);
  assert.equal(startNight(state), true);
  state.spawns = [{ kind: 'wall-ram', lane: 'west', time: 100 }];
  state.battle.total = 1;
  advance(state, 1500);
  const enemy = state.enemies[0];
  const progress = routesForNight(101).west.findIndex(({ x, y }) => x === 6 && y === 10);
  Object.assign(enemy, { x: 6, y: 10, progress });
  advance(state, 100);
  assert.equal(exposed.hp, exposed.maxHp - 26);
  assert.equal(covered.hp, covered.maxHp);
  assert.equal(enemy.siegeFired, true);
  advance(state, 500);
  assert.equal(exposed.hp, exposed.maxHp - 26);
});

test('the archived 112 result enters the second cliff chapter and settles dawn once without replacing defenses', () => {
  const state = newGame(7);
  state.night = 112;
  state.guardian = 'black-tortoise';
  state.guardianCharge = 49;
  state.resources = { grain: 20, wood: 40, coin: 15 };
  assert.equal(build(state, 'tower', 17, 8), true);
  assert.equal(build(state, 'barracks', 11, 8), true);
  const tower = state.buildings.find(({ kind }) => kind === 'tower')!;
  tower.hp -= 12;
  const layout = state.buildings.map(({ id, kind, x, y }) => ({ id, kind, x, y }));
  const reserve = { ...state.resources };
  const income = production(state);
  state.phase = 'victory';
  state.history.push({ night: 112, earned: { grain: 0, wood: 0, coin: 0 }, spentGrain: 0, recruited: 0, repaired: 0, defeated: 27 });
  assert.equal(continueDefense(state), true);
  assert.equal(state.night, redCliffBridgeNight);
  assert.equal(state.phase, 'day');
  assert.equal(nightGoal(state), 128);
  assert.equal(state.guardian, 'black-tortoise');
  assert.equal(state.guardianCharge, 49);
  assert.deepEqual(state.buildings.map(({ id, kind, x, y }) => ({ id, kind, x, y })), layout);
  assert.equal(tower.hp, tower.maxHp - 6);
  assert.equal(state.resources.wood, reserve.wood + income.wood);
  assert.equal(state.resources.coin, reserve.coin + income.coin + 3);
  assert.equal(continueDefense(state), false);
  assert.deepEqual(Array.from({ length: 16 }, (_, n) => 113 + n).filter(isExpeditionCheckpoint), [113, 121]);
});

test('the bridge variant opens without invalidating an old building site and agrees with the arrival preview', () => {
  assert.deepEqual(routesForNight(112, 1), routesForNight(112));
  assert.notDeepEqual(routesForNight(113, 1).east, routesForNight(113).east);
  assert.deepEqual(routesForNight(113, 1).west, routesForNight(113).west);
  const normal = routesForNight(113).east;
  for (const { x, y } of routesForNight(113, 1).east) {
    if (normal.some((point) => point.x === x && point.y === y)) continue;
    assert.notEqual(terrainAt(x, y, 112), 'grass');
    assert.notEqual(terrainAt(x, y, 112), 'field');
  }
  assert.equal(terrainAt(stoneBridgePoint.x, stoneBridgePoint.y, 112), 'forest');
  assert.equal(terrainAt(stoneBridgePoint.x, stoneBridgePoint.y, 113), 'bridge');
  assert.equal(terrainAt(6, 4, 112), 'rock');
  assert.equal(terrainAt(6, 4, 113), 'grass');
  assert.deepEqual(forecastWaves(113)[0], { lane: 'east', time: 3000, variant: 1, kinds: ['bandit', 'wolf', 'goblin'] });
  const state = newGame();
  state.night = 113;
  assert.equal(startNight(state), true);
  advance(state, 4400);
  const [arrival] = state.enemies;
  assert.equal(arrival.variant, 1);
  assert.equal(arrival.lane, 'east');
  assert.equal(arrival.y, 11);
  assert.ok(arrival.x > 22 && arrival.x <= 23);
  assert.deepEqual(forecastWaves(128).find(({ kinds }) => kinds.includes('red-cliff-giant')),
    { lane: 'east', time: 14_000, variant: 1, kinds: ['red-cliff-giant'] });
});

test('the stone bridge giant telegraphs a two-tile strike six seconds after frontline contact', () => {
  const state = newGame(7);
  state.night = 128;
  state.resources = { grain: 10, wood: 60, coin: 30 };
  assert.equal(build(state, 'palisade', 17, 10), true);
  assert.equal(fortifyWall(state, state.buildings.at(-1)!.id), true);
  assert.equal(buildPreview(state, 'tower', 17, 8).giantSmashRisk, true);
  assert.equal(buildPreview(state, 'tower', 17, 7).giantSmashRisk, undefined);
  assert.equal(build(state, 'tower', 17, 8), true);
  assert.equal(build(state, 'tower', 17, 7), true);
  const [inside, outside] = state.buildings.slice(-2);
  assert.equal(startNight(state), true);
  assert.equal(state.battle.total, 27);
  state.spawns = [{ kind: 'red-cliff-giant', lane: 'east', variant: 1, time: 100 }];
  state.battle.total = 1;
  advance(state, 1500);
  const giant = state.enemies[0];
  assert.equal(giant.guarded, true);
  assert.equal(giant.maxHp, 1210);
  assert.equal(state.bossWarning, null);
  const progress = routesForNight(128, 1).east.findIndex(({ x, y }) => x === 18 && y === 10);
  Object.assign(giant, { x: 18, y: 10, progress });
  advance(state, 6000);
  assert.equal(giant.guarded, false);
  assert.equal(state.bossWarning, null);
  advance(state, 100);
  assert.deepEqual(state.bossWarning,
    { x: 17, y: 10, lane: 'east', bossId: giant.id, kind: 'giant-smash', remaining: 3200, total: 3200 });
  advance(state, 3200);
  const smash = state.effects.find(({ kind, figure }) => kind === 'smash' && figure === 'red-cliff-giant');
  assert.deepEqual([smash?.toX, smash?.toY], [17, 10]);
  assert.equal(inside.hp, inside.maxHp - 30);
  assert.equal(outside.hp, outside.maxHp);
  const gate = state.buildings.find(({ kind }) => kind === 'gate')!;
  const gateHp = gate.hp;
  advance(state, 500);
  assert.deepEqual(state.bossWarning,
    { x: gate.x, y: gate.y, lane: 'east', bossId: giant.id, kind: 'giant-smash', remaining: 3200, total: 3200 });
  advance(state, 3200);
  assert.equal(gate.hp, gateHp - 26);
});
