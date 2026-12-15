import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  advance, assignTroop, build, chooseTrait, continueDefense, fortifyWall,
  repairGate, startNight, traitsFor, troopKind, upgradeTower,
} from '../src/model.ts';
import { expeditionGroups } from '../src/expedition.ts';

const archive = new URL('./fixtures/citadel-96-victory-v1.json', import.meta.url);

const towerSpam = [[7, 8, 'flame'], [17, 8, 'marksman'], [8, 11, 'flame'], [16, 11, 'marksman'],
  [11, 11, 'marksman'], [13, 11, 'marksman'], [8, 9, 'flame'], [16, 9, 'flame'], [10, 9, 'flame'], [14, 9, 'flame']];
const fortifiedTowers = [[7, 8, 'flame'], [17, 8, 'marksman'], [8, 11, 'marksman'], [16, 11, 'exorcist'],
  [11, 11, 'marksman'], [13, 11, 'marksman']];
const troopTowers = [[7, 8, 'marksman'], [17, 8, 'marksman'], [8, 11, 'marksman'], [16, 11, 'marksman'],
  [11, 11, 'marksman'], [13, 11, 'marksman']];

function at(state, x, y) {
  return state.buildings.find((building) => building.x === x && building.y === y);
}

function fortify(state, x) {
  if (!at(state, x, 10)) build(state, 'palisade', x, 10);
  const wall = at(state, x, 10);
  if (wall && !wall.fortified) fortifyWall(state, wall.id);
}

function buyTowers(state, sites) {
  for (const [x, y, branch] of sites) {
    if (!at(state, x, y)) build(state, 'tower', x, y);
    const tower = at(state, x, y);
    if (tower?.kind === 'tower' && !tower.branch) upgradeTower(state, tower.id, branch);
  }
}

function deploy(state) {
  const homes = new Map(state.buildings.map(({ id, kind }) => [id, kind]));
  const melee = state.troops.filter(({ homeId }) => homes.get(homeId) === 'barracks');
  const ranged = state.troops.filter(({ homeId }) => homes.get(homeId) === 'archery');
  for (const troops of [melee, ranged]) {
    for (const [index, unit] of troops.entries()) assignTroop(state, unit.id, index % 2 === 0 ? 'west' : 'east');
  }
}

const strategies = {
  towers(state) {
    buyTowers(state, towerSpam);
  },
  stoneAndFire(state) {
    for (const x of [7, 17]) fortify(state, x);
    if (!at(state, 11, 8)) build(state, 'barracks', 11, 8);
    if (state.night >= 103) {
      for (const x of [7, 17]) {
        if (!at(state, x, 9)) build(state, 'workshop', x, 9);
      }
    }
    buyTowers(state, state.night < 103 ? fortifiedTowers.slice(0, 4) : fortifiedTowers);
    deploy(state);
  },
  armoredAndArchers(state) {
    for (const x of [11, 13]) {
      if (!at(state, x, 8)) build(state, 'barracks', x, 8);
    }
    if (!at(state, 12, 8)) build(state, 'smithy', 12, 8);
    if (!at(state, 13, 7)) build(state, 'archery', 13, 7);
    buyTowers(state, troopTowers);
    deploy(state);
  },
};

function snapshot(state) {
  const countBuilding = (kind) => state.buildings.filter((building) => building.kind === kind).length;
  return {
    gate: state.buildings.find(({ kind }) => kind === 'gate').hp,
    fortifiedWalls: state.buildings.filter(({ fortified }) => fortified).length,
    workshops: countBuilding('workshop'),
    towers: countBuilding('tower'),
    soldiers: state.troops.filter((troop) => troopKind(state, troop) === 'armored').length,
    archers: state.troops.filter((troop) => troopKind(state, troop) === 'archer').length,
  };
}

function perturbOpeningTimes(state) {
  // Seeds 7 and 1159 reproduce the table as shipped. The other seeds stress timing only.
  if (state.seed === 7 || state.seed === 1159) return;
  let random = (state.seed + Math.imul(state.night, 0x9e3779b9)) >>> 0;
  const offsets = new Map();
  for (const group of expeditionGroups(state.night)) {
    if (group.kinds.includes('red-cliff-warden')) continue;
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    const offset = (random % 7 - 3) * 100;
    for (const [index] of group.kinds.entries()) {
      offsets.set(`${group.lane}:${group.time + index * group.interval}`, offset);
    }
  }
  state.spawns = state.spawns.map((spawn) => ({
    ...spawn, time: spawn.time + (offsets.get(`${spawn.lane}:${spawn.time}`) ?? 0),
  })).sort((a, b) => a.time - b.time);
}

function run(victory, seed, prepare) {
  const state = structuredClone(victory);
  state.seed = seed;
  state.speed = 1;
  assert.equal(continueDefense(state), true, 'archived night 96 accepts 97밤 준비');
  assert.deepEqual(state.resources, { grain: 42, wood: 66, coin: 44 });
  const deposits = [{ ...state.resources }];
  const waves = [];
  const towersBuilt = new Set();
  const towersLost = new Set();
  const troopsLost = new Set();
  let sawFirstRam = false;
  let lowestGate = 100;
  let firstBossGuard;
  let gateRockfall = false;
  let exposed;
  let duration;
  let deployment;

  for (let night = 97; night <= 112; night++) {
    assert.equal(state.night, night);
    if (night > 97) deposits.push({ ...state.report.earned });
    if (state.phase === 'trait') assert.equal(chooseTrait(state, traitsFor(state)[0].id), true);
    repairGate(state);
    prepare(state);
    if (night === 112) deployment = snapshot(state);
    for (const tower of state.buildings.filter(({ kind }) => kind === 'tower')) towersBuilt.add(tower.id);
    const troopIds = state.troops.map(({ id }) => id);
    assert.equal(startNight(state), true);
    perturbOpeningTimes(state);
    waves.push(structuredClone(state.spawns));
    let turns = 0;
    while (state.phase === 'evening' || state.phase === 'battle') {
      advance(state, 100);
      lowestGate = Math.min(lowestGate, state.buildings.find(({ kind }) => kind === 'gate').hp);
      if (night === 101) {
        sawFirstRam ||= state.enemies.some(({ kind }) => kind === 'wall-ram');
      }
      const boss = state.enemies.find(({ kind }) => kind === 'red-cliff-warden');
      if (boss) {
        firstBossGuard ??= boss.guarded;
        if (boss.guarded === false) exposed = true;
        const warning = state.bossWarning;
        const gate = state.buildings.find(({ kind }) => kind === 'gate');
        gateRockfall ||= warning?.kind === 'rockfall' && warning.bossId === boss.id
          && warning.x === gate.x && warning.y === gate.y;
      }
      assert.ok(++turns < 2000, `night ${night} timed out`);
    }
    if (night === 112) duration = state.battle.elapsed;
    const remaining = new Set(state.buildings.map(({ id }) => id));
    for (const id of towersBuilt) if (!remaining.has(id)) towersLost.add(id);
    const survivingTroops = new Set(state.troops.map(({ id }) => id));
    for (const id of troopIds) if (!survivingTroops.has(id)) troopsLost.add(id);
    if (state.phase === 'defeat' || state.phase === 'victory') break;
  }
  const spent = Object.fromEntries(Object.keys(state.resources).map((resource) => [resource,
    deposits.reduce((total, incoming) => total + incoming[resource], 0) - state.resources[resource],
  ]));
  return {
    deposits, waves, night: state.night, result: state.phase, gate: snapshot(state).gate, lowestGate, duration, sawFirstRam, spent,
    firstBossGuard, exposed: exposed ?? false, gateRockfall, deployment, towersLost: towersLost.size, troopsLost: troopsLost.size,
  };
}

const imported = JSON.parse(await readFile(archive, 'utf8'));
assert.equal(imported.phase, 'victory');
assert.equal(imported.night, 96);
assert.equal(imported.history.at(-1)?.night, 96);
for (const seed of [7, 42, 123, 389, 521, 847, 1159, 2027]) {
  let reference;
  for (const [plan, prepare] of Object.entries(strategies)) {
    const { deposits, waves, ...result } = run(imported, seed, prepare);
    console.log(JSON.stringify({ source: 'archived-96', seed, plan, ...result }));
    if (!reference) reference = { deposits, waves };
    else {
      assert.equal(deposits.length, reference.deposits.length, `${plan} reached a different night on seed ${seed}`);
      assert.deepEqual(deposits, reference.deposits, `${plan} has equal starting and dawn resources on seed ${seed}`);
      for (const [index, wave] of waves.entries()) {
        assert.deepEqual(wave, reference.waves[index], `night ${97 + index} has equal invasion order on seed ${seed}`);
      }
    }
    assert.equal(result.night, 112, `${plan} reaches the boss on seed ${seed}`);
    assert.equal(result.sawFirstRam, true, `${plan} sees the wall ram on night 101`);
    assert.equal(result.firstBossGuard, true, `${plan} sees the boss ward on seed ${seed}`);
    assert.equal(result.result, plan === 'towers' ? 'defeat' : 'victory', `${plan} outcome on seed ${seed}`);
    assert.equal(result.exposed, plan !== 'towers', `${plan} guard outcome on seed ${seed}`);
    if (plan !== 'towers') {
      assert.equal(result.gateRockfall, true, `${plan} sees the announced gate strike on seed ${seed}`);
      assert.ok(result.gate >= 30 && result.gate <= 80, `${plan} gate stress on seed ${seed}: ${result.gate}`);
      assert.ok(result.duration >= 70_000 && result.duration <= 100_000, `${plan} boss time on seed ${seed}: ${result.duration}`);
    }
    if (plan === 'stoneAndFire') {
      assert.equal(result.deployment.fortifiedWalls, 2);
      assert.equal(result.deployment.workshops, 2);
    } else if (plan === 'armoredAndArchers') {
      assert.ok(result.deployment.soldiers >= 2 && result.deployment.archers >= 1);
      assert.equal(result.deployment.fortifiedWalls, 0);
    }
  }
}
