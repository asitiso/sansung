import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import {
  advance, assignTroop, build, chooseGuardian, chooseTrait, continueDefense, ENEMIES, GATE, maxNight,
  fortifyWall, newGame, repairGate, startNight, summonGuardian, traitsFor, upgradeTower,
} from '../src/model.ts';

const bands = [[1,24],[25,36],[37,48],[49,60],[61,72],[73,96],[97,128]];
const towerSites = [[7,8,'flame'],[17,8,'exorcist'],[8,11,'flame'],[16,11,'exorcist'],
  [11,11,'marksman'],[13,11,'marksman'],[8,9,'marksman'],[16,9,'marksman'],
  [10,9,'flame'],[14,9,'exorcist'],[11,12,'marksman'],[13,12,'marksman']];
const cliffSites = [[7,8,'flame'],[17,8,'marksman'],[8,11,'marksman'],[16,11,'exorcist'],
  [11,11,'marksman'],[13,11,'marksman']];
const base = { name: 'live', gap: 1, hp: 1 };
const stress = [base,{ name: 'gap50', gap: 0.5, hp: 1 },{ name: 'hp150', gap: 1, hp: 1.5 },
  { name: 'both150', gap: 0.5, hp: 1.5 },{ name: 'both200', gap: 0.5, hp: 2 }];
const traitPreference = ['stronghold','resupply','route-supply','mason-aid','gate-ward','mountain-provisions','mason-mastery','guardian-breath'];
const at = (state, x, y) => state.buildings.find((item) => item.x === x && item.y === y);
const gateOf = (state) => state.buildings.find(({ kind }) => kind === 'gate');

function ready(state) {
  if (state.phase === 'victory') assert.ok(continueDefense(state));
  if (state.phase === 'guardian') assert.ok(chooseGuardian(state, 'white-tiger'));
  if (state.phase === 'trait') {
    const offers = traitsFor(state);
    const preferred = traitPreference.find((id) => offers.some((offer) => offer.id === id));
    assert.ok(chooseTrait(state, preferred ?? offers[0].id));
  }
  assert.equal(state.phase, 'day');
}

function tower(state, x, y, branch) {
  if (!at(state,x,y)) build(state,'tower',x,y);
  const item = at(state,x,y);
  if (item?.kind === 'tower' && !item.branch && branch) upgradeTower(state,item.id,branch);
}

function prepare(state, limit) {
  const { night } = state;
  if (night === 1) {
    for (const [kind,x,y] of [['farm',9,12],['well',9,13],['barracks',11,8]]) assert.ok(build(state,kind,x,y));
  } else if (night === 2) {
    tower(state,7,8);
  } else if (night === 3) {
    for (const x of [7,17]) build(state,'palisade',x,10);
  } else if (night === 4) {
    tower(state,7,8,'flame');
    tower(state,17,8);
  } else if (night === 5) {
    tower(state,17,8,'exorcist');
    build(state,'palisade',17,10);
  } else if (night === 7) {
    for (const wall of state.buildings.filter(({ kind }) => kind === 'palisade')) fortifyWall(state,wall.id);
    tower(state,8,9);
  } else if (night === 8) {
    tower(state,8,9,'flame');
    build(state,'workshop',7,9);
  } else if (night === 9) {
    tower(state,16,9,'exorcist');
  } else if (night === 14) {
    build(state,'house',12,7);
    if (build(state,'archery',13,8)) {
      const home = at(state,13,8);
      const archer = state.troops.find(({ homeId }) => homeId === home.id);
      if (archer) assignTroop(state,archer.id,'east');
    }
  } else if (night === 16) {
    build(state,'smithy',12,8);
  } else if (night >= 25) {
    while (gateOf(state).hp < 81 && repairGate(state)) { /* Restore damaged defenses with available wood. */ }
    for (const x of [7,17]) {
      if (!at(state,x,10)) build(state,'palisade',x,10);
      const wall = at(state,x,10);
      if (wall?.kind === 'palisade' && !wall.fortified) fortifyWall(state,wall.id);
    }
    build(state,'barracks',11,8);
    if (night < 97 || night >= 103) for (const x of [7,17]) build(state,'workshop',x,9);
    const sites = night >= 97 ? cliffSites : towerSites;
    const count = night >= 97 && night < 103 ? 4 : night >= 85 && night <= 96 ? limit + 2 : limit;
    for (const [x,y,branch] of sites.slice(0,count)) tower(state,x,y,branch);
  }
  if (night === 1) {
    for (const troop of state.troops) assignTroop(state,troop.id,'west');
  } else if (night === 3) {
    for (const [index, troop] of state.troops.entries()) assignTroop(state,troop.id,index ? 'east' : 'west');
  } else if (night >= 25) {
    for (const [index, troop] of state.troops.entries()) assignTroop(state,troop.id,index % 2 ? 'east' : 'west');
  }
  if ([8,10,11].includes(night) && !at(state,17,10)) build(state,'palisade',17,10);
}

function run(state, scenario, intervention = 'hold') {
  const { night } = state;
  const before = { ...state.resources };
  const gate = gateOf(state);
  const openingGate = gate.hp;
  const rosters = [state.buildings, state.troops].map((roster) => roster.map((item) => ({ item, id: item.id, start: item.hp, floor: item.hp })));
  if (intervention === 'east' || intervention === 'west') {
    const troop = state.troops.find(({ lane }) => lane !== intervention);
    if (troop) assert.ok(assignTroop(state,troop.id,intervention));
  }
  assert.ok(startNight(state));
  const first = state.spawns[0].time;
  if (scenario.gap !== 1) state.spawns = state.spawns.map((spawn) => ({ ...spawn, time: first + (spawn.time-first)*scenario.gap }));
  if (scenario.eastDelay && (night === 54 || night === 56)) {
    state.spawns = state.spawns.map((spawn) => spawn.lane === 'east' ? { ...spawn, time: spawn.time + scenario.eastDelay } : spawn)
      .sort((a,b) => a.time - b.time);
  }
  const boosted = [...new Set(state.spawns.map(({kind}) => ENEMIES[kind]))].map((enemy) => [enemy,enemy.hp]);
  let summoned = false;
  let floor = gate.hp;
  try {
    for (const [enemy,hp] of boosted) enemy.hp = Math.round(hp * scenario.hp);
    for (let frame = 0; frame < 2500 && ['evening','battle'].includes(state.phase); frame++) {
      const nearGate = state.enemies.some((enemy) => Math.abs(enemy.x-GATE.x) + Math.abs(enemy.y-GATE.y) <= 2);
      const referenceCast = night === 7 ? state.battle.elapsed >= 20_000 : night === 12 ? !!state.bossWarning
        : night === 24 ? state.bossWarning?.kind === 'smash' : night >= 25 && (!!state.bossWarning || nearGate);
      if (!summoned && (intervention === 'rescue' && nearGate || intervention === 'reference' && referenceCast)) summoned = summonGuardian(state);
      advance(state,100);
      floor = Math.min(floor,gate.hp);
      for (const roster of rosters) for (const entry of roster) entry.floor = Math.min(entry.floor,entry.item.hp);
    }
  } finally {
    for (const [enemy,hp] of boosted) enemy.hp = hp;
  }
  assert.ok(!['evening','battle'].includes(state.phase),`night ${night} timed out`);
  const [buildings,troops] = rosters;
  const lost = (roster) => roster.filter(({ floor }) => floor === 0);
  const lostBuildings = lost(buildings).filter(({ item }) => item.kind !== 'gate');
  const lostTroops = lost(troops);
  const damagedBuildings = buildings.filter(({ start,floor,item }) => item.kind !== 'gate' && floor < start);
  const damagedTroops = troops.filter(({ start,floor }) => floor < start);
  const won = state.phase !== 'defeat';
  const noLoss = won && floor === openingGate && lostBuildings.length === 0 && lostTroops.length === 0;
  const noDamage = noLoss && damagedBuildings.length === 0 && damagedTroops.length === 0;
  return { night, won, noLoss, noDamage, openingGate, floor, summoned, before, after: { ...state.resources },
    fallenBuildings: lostBuildings.map(({item}) => item.kind), fallenTroops: lostTroops.length,
    damagedBuildings: damagedBuildings.length, damagedTroops: damagedTroops.length, duration: state.battle.elapsed };
}

function reference(seed,limit,last = maxNight) {
  const state = newGame(seed);
  const snapshots = new Map();
  const arrivals = new Map();
  let lastWon = 0;
  for (let night=1;night<=last;night++) {
    ready(state);
    assert.equal(state.night,night);
    if (night === 49 || night === 97) arrivals.set(night,structuredClone(state));
    prepare(state,limit);
    snapshots.set(night,structuredClone(state));
    const result = run(state,base,'reference');
    if (!result.won) break;
    lastWon = night;
  }
  return { snapshots, arrivals, lastWon };
}

function frozen(snapshot, last, scenario, intervention = 'hold') {
  const state = structuredClone(snapshot);
  const rows = [];
  for (let night=snapshot.night;night<=last;night++) {
    ready(state);
    assert.equal(state.night,night);
    const row = run(state,scenario,intervention);
    rows.push(row);
    if (!row.won) break;
  }
  return rows;
}

function records(snapshots) {
  return bands.map(([first,last]) => {
    const attempts = [];
    for (let night=first;night<=last;night++) {
      const snapshot = snapshots.get(night);
      if (!snapshot) continue;
      const rows = frozen(snapshot,last,base);
      const leading = (metric) => {
        const failed = rows.findIndex((row) => !row[metric]);
        return failed < 0 ? rows.length : failed;
      };
      attempts.push({ night, wins: leading('won'), noLoss: leading('noLoss'), noDamage: leading('noDamage'), rows });
    }
    const find = (metric) => attempts.find((entry) => entry[metric] >= 8)?.night ?? null;
    const longest = (metric) => Math.max(0,...attempts.map((entry) => entry[metric]));
    return { first,last, firstWins8: find('wins'), firstNoLoss8: find('noLoss'), firstNoDamage8: find('noDamage'),
      maxWins: longest('wins'), maxNoLoss: longest('noLoss'), maxNoDamage: longest('noDamage'), attempts };
  });
}

function campaignAudit() {
  const variants = [[7,6],[1159,6],[7,4],[1159,4]];
  const references = variants.map(([seed,limit]) => ({seed,limit,...reference(seed,limit)}));
  assert.ok(references.every(({ snapshots }) => snapshots.size === maxNight));
  const results = references.map(({seed,limit,snapshots,lastWon}) => ({seed,limit,lastWon,days:snapshots.size,bands:records(snapshots)}));
  const starts = [1,9,17,25,37,49,61,73,81,89,97,105,113,121];
  const tests = references.filter(({limit}) => limit===6).flatMap(({seed,snapshots}) => starts.flatMap((night) => {
    const start = snapshots.get(night);
    if (!start) return [];
    return stress.map((scenario) => ({seed,night,scenario:scenario.name,rows:frozen(start,night+7,scenario)}));
  }));
  const archived = [96,112].map((night) => {
    const name = night===96 ? 'citadel-96-victory-v1.json' : 'red-cliff-112-victory-v1.json';
    const state = JSON.parse(readFileSync(`tests/fixtures/${name}`,'utf8'));
    ready(state);
    if (night===96) prepare(state,6);
    return { night, rows:frozen(state,night+15,base) };
  });
  const mixed = [...references[0].arrivals].flatMap(([night,arrival]) => (night === 97 ? ['stone','stone-forward','troop'] : ['stone','troop']).flatMap((plan) => {
    const state = structuredClone(arrival);
    const budget = { ...state.resources };
    deployMixed(state,plan);
    const spent = Object.fromEntries(Object.keys(budget).map((key) => [key,budget[key]-state.resources[key]]));
    const layout = state.buildings.filter(({kind}) => ['tower','palisade','barracks','archery','smithy','workshop'].includes(kind))
      .map(({kind,x,y,branch,fortified}) => ({kind,x,y,branch,fortified}));
    return stress.map((scenario) => ({night,plan,scenario:scenario.name,budget,spent,layout,rows:frozen(state,night+7,scenario)}));
  }));
  writeFileSync('output/campaign-difficulty-audit.json',JSON.stringify({ results,tests,archived,mixed },null,2));
  console.table(results.flatMap(({seed,limit,bands})=>bands.map(({attempts,...rest})=>({seed,limit,...rest}))));
  console.table(archived.map(({night,rows})=>({archive:night,wins:rows.filter(({won})=>won).length,
    firstGateHit:rows.find(({floor,openingGate})=>floor<openingGate)?.night,
    firstLoss:rows.find(({noLoss})=>!noLoss)?.night, firstDamage:rows.find(({noDamage})=>!noDamage)?.night })));
  console.table(mixed.map(({night,plan,scenario,rows})=>({night,plan,scenario,wins:rows.filter(({won})=>won).length,
    floor:Math.min(...rows.map(({floor})=>floor)),noLoss:rows.filter(({noLoss})=>noLoss).length})));
}

function deployMixed(state, plan) {
  if (plan === 'stone' || plan === 'stone-forward') {
    for (const x of [7,17]) fortifyWall(state,at(state,x,10).id);
    if (plan === 'stone') for (const x of [7,17]) build(state,'workshop',x,9);
    build(state,'barracks',11,8);
    if (plan === 'stone-forward') {
      tower(state,7,8,'flame');
      tower(state,17,8,'marksman');
    }
    tower(state,8,11,'flame');
    tower(state,16,11,'exorcist');
  } else {
    for (const [kind,x,y] of [['barracks',11,8],['barracks',13,8],['smithy',12,8],['archery',13,7]]) build(state,kind,x,y);
    tower(state,8,11,'marksman');
    tower(state,16,11,'marksman');
  }
  for (const [index,troop] of state.troops.entries()) assignTroop(state,troop.id,index % 2 ? 'east' : 'west');
}

function snowAudit() {
  const { arrivals } = reference(7,6,49);
  const arrival = arrivals.get(49);
  assert.ok(arrival,'the ordinary campaign can reach 설령산성');
  const tests = [-300,-200,-100,0,100,200,300,400].flatMap((eastDelay) => ['fixed','stone','troop'].map((plan) => {
    const state = structuredClone(arrival);
    deployMixed(state,plan === 'troop' ? 'troop' : 'stone');
    const rows = [];
    for (let night = 49; night <= 56; night++) {
      ready(state);
      if (eastDelay === 0 && plan === 'troop' && night === 54) {
        writeFileSync('output/snow-54-day-save.json',JSON.stringify({ version: 1, state }));
      }
      const reinforce = plan === 'stone' && (night === 54 || night === 56);
      if (reinforce) {
        for (const x of [7,17]) {
          if (!at(state,x,10) && build(state,'palisade',x,10)) fortifyWall(state,at(state,x,10).id);
        }
      }
      const row = run(state,{ ...base,eastDelay },reinforce ? 'west' : 'hold');
      rows.push(row);
      if (!row.won) break;
    }
    return { plan, eastDelay, budget: arrival.resources, rows };
  }));
  const report = tests.map(({plan,eastDelay,rows}) => ({ plan, eastDelay, wins: rows.filter(({won}) => won).length,
    gate: Math.min(...rows.map(({floor}) => floor)), wallsLost: rows.flatMap(({fallenBuildings}) => fallenBuildings).length,
    troopsLost: rows.reduce((count,{fallenTroops}) => count + fallenTroops,0) }));
  writeFileSync('output/snow-pressure-comparison.json',JSON.stringify({ tests, report },null,2));
  console.table(report);
  const live = report.filter(({eastDelay}) => eastDelay === 0);
  assert.equal(live.find(({plan}) => plan === 'fixed').wins,7);
  for (const plan of ['stone','troop']) {
    const scenarios = report.filter((entry) => entry.plan === plan);
    assert.ok(scenarios.filter(({wins,gate}) => wins === 8 && gate >= 40).length >= 7,`${plan} remains viable`);
    assert.equal(live.find((entry) => entry.plan === plan).wins,8);
  }
}

mkdirSync('output',{ recursive: true });
if (process.argv.includes('--snow')) snowAudit();
else campaignAudit();
