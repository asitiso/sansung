import assert from 'node:assert/strict';
import {
  advance, assignTroop, build, chooseGuardian, continueDefense, fortifyWall, newGame, startNight, upgradeTower,
} from '../src/model.ts';

// Fixed reinforcements isolate static defenses. Live boss summoning has separate model and browser tests.
const rehearsalReinforcements = [
  { time: 23_500, lane: 'east', kind: 'goblin' },
  { time: 24_000, lane: 'east', kind: 'standard-bearer' },
  { time: 24_500, lane: 'east', kind: 'effigy' },
  { time: 31_500, lane: 'west', kind: 'goblin' },
  { time: 32_000, lane: 'west', kind: 'standard-bearer' },
  { time: 32_500, lane: 'west', kind: 'effigy' },
];
const openSites = [[7, 8, 'flame'], [17, 8, 'exorcist'], [8, 11, 'flame'], [16, 11, 'exorcist']];
const earlyTowerSites = [...openSites, [6, 9, 'marksman'], [18, 9, 'marksman']];
const extraTowerSites = [[10, 9, 'flame'], [14, 9, 'exorcist'], [11, 11, 'marksman'], [13, 11, 'marksman']];
const rounds = 24;
const tickMs = 100;

function prepare(state, mixed) {
  if (mixed && state.night >= 7) {
    for (const x of [7, 17]) build(state, 'palisade', x, 10);
    for (const wall of state.buildings.filter(({ kind, fortified }) => kind === 'palisade' && !fortified)) {
      fortifyWall(state, wall.id);
    }
    build(state, 'barracks', 11, 8);
    for (const [index, troop] of state.troops.entries()) assignTroop(state, troop.id, index % 2 ? 'east' : 'west');
  }
  let towersBuilt = 0;
  const towerOrder = mixed && state.night >= 7 ? [...openSites, ...extraTowerSites] : [...earlyTowerSites, ...extraTowerSites];
  for (const [x, y, branch] of towerOrder) {
    if (build(state, 'tower', x, y)) towersBuilt++;
    const tower = state.buildings.find(({ kind, x: bx, y: by }) => kind === 'tower' && bx === x && by === y);
    if (tower && state.night >= 4) upgradeTower(state, tower.id, branch);
  }
  return towersBuilt;
}

function run(seed, mixed, firstNight = 1) {
  const state = newGame(seed);
  if (firstNight === 13) {
    // Both layouts inherit the same chapter-two resources and the same empty defenses.
    state.phase = 'victory';
    state.night = 12;
    state.resources = { grain: 24, wood: 112, coin: 64 };
    state.history.push({ night: 12, earned: { grain: 0, wood: 0, coin: 0 }, spentGrain: 0, recruited: 0, repaired: 0, defeated: 0 });
    assert.equal(continueDefense(state), true);
  }
  const invasionOrders = [];
  const deposits = [];
  let towersBuilt = 0;
  let lowestGate = 100;
  let gateDamage = 0;
  const gate = state.buildings.find(({ kind }) => kind === 'gate');

  for (let night = firstNight; night <= rounds; night++) {
    assert.equal(state.night, night);
    if (night === firstNight) {
      deposits.push({ ...state.resources });
    } else {
      const grant = { ...state.report.earned };
      // Remove the conditional 12→13 catch-up top up so both runs receive identical ordinary deposits.
      const support = state.report.support?.wood ?? 0;
      grant.wood -= support;
      state.resources.wood -= support;
      deposits.push(grant);
    }
    if (state.phase === 'guardian') chooseGuardian(state, 'white-tiger');
    // Omit run-specific traits and active summoning to compare the placements against the same inputs.
    if (state.phase === 'trait') state.phase = 'day';
    towersBuilt += prepare(state, mixed);
    assert.equal(startNight(state), true);
    if (night === rounds) {
      state.spawns = [...state.spawns, ...rehearsalReinforcements].sort((left, right) => left.time - right.time);
      state.battle.total = state.spawns.length;
    }
    invasionOrders.push(JSON.stringify(state.spawns));

    let steps = 0;
    while (state.phase === 'evening' || state.phase === 'battle') {
      const priorHp = gate.hp;
      advance(state, tickMs);
      lowestGate = Math.min(lowestGate, gate.hp);
      gateDamage += Math.max(0, priorHp - gate.hp);
      const king = state.enemies.find(({ kind }) => kind === 'goblin-king');
      if (king) king.summons = 2;
      assert.ok(++steps < 2000, `night ${night} timed out`);
    }
    if (state.phase === 'defeat' || night === rounds) break;
    if (state.phase === 'victory') assert.equal(continueDefense(state), true);
  }

  return {
    deposits, invasionOrders, outcome: state.phase, night: state.night,
    gateDurability: gate.hp, lowestGate, gateDamage, towersBuilt,
    towersLost: towersBuilt - state.buildings.filter(({ kind }) => kind === 'tower').length,
  };
}

for (const firstNight of [1, 13]) {
  for (const seed of [7, 1159]) {
    const towers = run(seed, false, firstNight);
    const mixed = run(seed, true, firstNight);
    const commonNights = Math.min(towers.night, mixed.night) - firstNight + 1;
    assert.deepEqual(towers.deposits.slice(0, commonNights), mixed.deposits.slice(0, commonNights));
    assert.deepEqual(towers.invasionOrders.slice(0, commonNights), mixed.invasionOrders.slice(0, commonNights));
    assert.equal(towers.outcome, 'defeat');
    assert.equal(towers.night, firstNight === 1 ? 12 : 24);
    assert.equal(mixed.outcome, 'victory', `mixed layout failed night ${mixed.night} for seed ${seed}`);
    assert.equal(mixed.night, 24);
    const { deposits: _towerDeposits, invasionOrders: _towerOrders, ...towerResult } = towers;
    const { deposits: _mixedDeposits, invasionOrders: _mixedOrders, ...mixedResult } = mixed;
    console.log(JSON.stringify({ seed, firstNight, commonNights, towers: towerResult, mixed: mixedResult }));
  }
}
