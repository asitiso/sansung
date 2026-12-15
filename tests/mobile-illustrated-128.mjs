import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, devices, webkit } from 'playwright';
import {
  advance as advanceModel, assignTroop, build, canFortifyWall, canUpgradeTower, chooseTrait,
  continueDefense, fortifyWall, repairGate, startNight, traitsFor, upgradeTower,
} from '../src/model.ts';
import { giantSmashRadius } from '../src/red-cliff.ts';

const saveKey = 'cheongsol-prototype-v1';
const artStyle = 'illustrated-128';
const viewport = { width: 568, height: 320 };
const url = new URL(process.env.GAME_URL ?? 'http://127.0.0.1:5173');
url.searchParams.set('test', '1');
const legacy = JSON.parse(await readFile(new URL('./fixtures/red-cliff-112-victory-v1.json', import.meta.url), 'utf8'));
const legacySlot = { version: 1, state: legacy };
const browsers = { chromium, webkit };
const browserNames = process.env.GAME_BROWSER ? [process.env.GAME_BROWSER] : Object.keys(browsers);
const button = (page, id) => page.getByTestId(id);
const state = (page) => page.evaluate(() => JSON.parse(window.render_game_to_text()));
const stored = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), saveKey);
const point = (page, target) => page.evaluate(({ x, y }) => window.cheongsolPoint(x, y), target);
const activeBattle = ({ phase }) => phase === 'evening' || phase === 'battle';
const footprint = ({ id, kind, x, y, branch, fortified }) => ({ id, kind, x, y, branch, fortified });
const coordinates = ({ x, y }) => ({ x, y });
const hasOpponents = ({ enemies }) => enemies.some(({ kind }) => kind === 'red-cliff-giant')
  && enemies.some(({ kind, progress }) => kind === 'wall-ram' && progress >= 4);
const hasSmashWarning = ({ bossWarning }) => bossWarning?.kind === 'giant-smash';
const hasSmashImpact = ({ effects }) => effects.some(({ kind, figure }) => kind === 'smash' && figure === 'red-cliff-giant');
const hasVictory = ({ phase }) => phase === 'victory';

function prepareMixedDefense(day) {
  if (day.phase === 'trait') {
    const choices = traitsFor(day);
    const choice = choices.find(({ id }) => id === 'mason-mastery') ?? choices[0];
    assert.ok(choice && chooseTrait(day, choice.id));
  }
  while (repairGate(day)) { /* Repair as far as the ordinary action allows. */ }
  for (const x of [7, 17]) {
    build(day, 'palisade', x, 10);
    const wall = day.buildings.find((item) => item.kind === 'palisade' && item.x === x && item.y === 10);
    if (wall && canFortifyWall(day, wall.id)) assert.ok(fortifyWall(day, wall.id));
  }
  build(day, 'barracks', 11, 8);
  for (const x of [7, 17]) build(day, 'workshop', x, 9);
  for (const [x, y, branch] of [[7, 8, 'flame'], [17, 8, 'marksman'], [8, 11, 'marksman'],
    [16, 11, 'exorcist'], [11, 11, 'marksman'], [13, 11, 'marksman']]) {
    build(day, 'tower', x, y);
    const tower = day.buildings.find((item) => item.kind === 'tower' && item.x === x && item.y === y);
    if (tower && canUpgradeTower(day, tower.id, branch)) assert.ok(upgradeTower(day, tower.id, branch));
  }
  const barracksIds = new Set(day.buildings.filter(({ kind }) => kind === 'barracks').map(({ id }) => id));
  day.troops.filter(({ homeId }) => barracksIds.has(homeId)).forEach((troop, index) => {
    const lane = index % 2 ? 'east' : 'west';
    if (troop.lane !== lane) assert.ok(assignTroop(day, troop.id, lane));
  });
}

function replayTo128() {
  assert.equal(legacy.night, 112);
  assert.equal(legacy.phase, 'victory');
  const day = structuredClone(legacy);
  assert.ok(continueDefense(day), 'archived version 1 save can enter 113');
  let checkpoint;
  for (let night = 113; night < 128; night++) {
    assert.equal(day.night, night);
    if (night === 121) checkpoint = structuredClone(day);
    prepareMixedDefense(day);
    assert.ok(startNight(day));
    advanceModel(day, 120_000);
    assert.equal(day.night, night + 1, `ordinary defense clears ${night}`);
  }
  assert.equal(day.night, 128);
  assert.equal(day.history.length, 127);
  assert.deepEqual(day.history.slice(0, 111), legacy.history.slice(0, 111));
  prepareMixedDefense(day);
  return { version: 1, state: day, checkpoint };
}

function battleFrames(day) {
  const battle = structuredClone(day);
  assert.ok(startNight(battle));
  const frames = [
    { name: '128-illustrated-giant-and-ram', matches: hasOpponents },
    { name: '128-illustrated-smash-warning', matches: hasSmashWarning },
    { name: '128-illustrated-smash-impact', matches: hasSmashImpact },
    { name: '128-illustrated-victory', matches: hasVictory },
  ];
  for (const frame of frames) {
    let delta = 0;
    while (!frame.matches(battle) && activeBattle(battle) && delta < 120_000) {
      advanceModel(battle, 50);
      delta += 50;
    }
    assert.ok(frame.matches(battle), `ordinary mixed defense reaches ${frame.name}`);
    frame.delta = delta;
  }
  return frames;
}

async function capture(page, output, label) {
  const png = await page.screenshot({ path: join(output, `${label}.png`), animations: 'disabled' });
  assert.equal(png.readUInt32BE(16), viewport.width);
  assert.equal(png.readUInt32BE(20), viewport.height);
  const current = await state(page);
  await writeFile(join(output, `${label}.json`), JSON.stringify(current, null, 2));
  return current;
}

async function load(page, reload = false) {
  const response = reload ? await page.reload() : await page.goto(url.href);
  assert.ok(response?.ok(), `entry returned HTTP ${response?.status()}`);
  await page.waitForFunction(() => JSON.parse(window.render_game_to_text?.() ?? '{}').ready === true);
  assert.deepEqual(await page.evaluate(() => ({ width: innerWidth, height: innerHeight })), viewport);
}

const tap = (page, id) => button(page, id).tap();

async function captureBattleFrame(page, output, { name, delta, matches }) {
  await page.evaluate((ms) => window.advanceTime(ms), delta);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const frame = await capture(page, output, name);
  assert.ok(matches(frame), `the browser reached ${name}`);
  return frame;
}

function assertInViewport({ x, y }, label) {
  assert.ok(x >= 0 && x < viewport.width && y >= 0 && y < viewport.height, `${label} is inside 568×320`);
}

function warningFootprint(center) {
  const tiles = [];
  for (let dx = -giantSmashRadius; dx <= giantSmashRadius; dx++) {
    for (let dy = -giantSmashRadius; dy <= giantSmashRadius; dy++) {
      if (Math.abs(dx) + Math.abs(dy) <= giantSmashRadius) tiles.push({ x: center.x + dx, y: center.y + dy });
    }
  }
  return tiles;
}

function assertWarningFootprint(current) {
  const warning = current.bossWarning;
  assert.equal(warning.kind, 'giant-smash');
  assert.equal(current.art?.style, artStyle);
  assert.equal(current.art.warningTiles.length, 13);
  const sortTiles = (tiles) => tiles.map(coordinates).sort((a, b) => a.x - b.x || a.y - b.y);
  assert.deepEqual(sortTiles(current.art.warningTiles), warningFootprint(warning),
    'painted warning covers exactly the Manhattan distance 2 damage footprint');
}

function assertDrawn(current, type, pattern) {
  assert.ok(current.art?.assets?.some((key) => pattern.test(key)), `illustrated ${type} is drawn in this frame`);
}

async function assertBackdrop(page, selector) {
  const background = await page.locator(selector).evaluate((element) => getComputedStyle(element).backgroundImage);
  assert.match(background, /\/art\/illustrated-128\/background\.webp/u, 'the illustrated backdrop is applied');
}

async function play(browserName, slot, frames) {
  const engine = browsers[browserName];
  assert.ok(engine, 'GAME_BROWSER must be chromium or webkit');
  const output = process.env.MOBILE_TEST_OUTPUT ? join(process.env.MOBILE_TEST_OUTPUT, browserName)
    : `output/illustrated-128-${browserName}`;
  await mkdir(output, { recursive: true });
  const browser = await engine.launch();
  try {
    const { defaultBrowserType: _, ...device } = devices[browserName === 'webkit' ? 'iPhone 13' : 'Pixel 7'];
    const context = await browser.newContext({ ...device, viewport, screen: viewport, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('response', (response) => {
      const location = new URL(response.url());
      if (location.origin === url.origin && response.status() >= 400) errors.push(`${response.status()} ${location.pathname}`);
    });
    try {
      await page.addInitScript(({ key, slot }) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(slot));
        window.mobileTouchEvents = 0;
        addEventListener('touchstart', () => { window.mobileTouchEvents++; }, { capture: true, passive: true });
      }, { key: saveKey, slot: legacySlot });
      await load(page);
      await tap(page, 'continue');
      assert.ok(await page.evaluate(() => window.mobileTouchEvents > 0), 'continue uses a native touch event');
      const recovery = await state(page);
      assert.equal(recovery.night, 112);
      assert.equal(recovery.phase, 'victory');
      assert.deepEqual(recovery.buildings, legacy.buildings);
      assert.deepEqual(recovery.history, legacy.history);
      assert.notEqual(await page.locator('#game').getAttribute('data-art-style'), artStyle);
      await tap(page, 'continue-defense');
      const oldBoard = await state(page);
      assert.equal(oldBoard.night, 113);
      assert.deepEqual(oldBoard.buildings.map(footprint), legacy.buildings.map(footprint));
      assert.notEqual(await page.locator('#game').getAttribute('data-art-style'), artStyle);
      await capture(page, output, '113-legacy-board');

      // Replay builds the same version 1 save the browser writes after night 127.
      await page.evaluate(({ key, slot }) => localStorage.setItem(key, JSON.stringify(slot)), { key: saveKey, slot });
      await load(page, true);
      await tap(page, 'continue');
      await page.locator(`#game[data-art-style="${artStyle}"]`).waitFor();
      const day = await capture(page, output, '128-illustrated-day');
      assert.equal(day.night, 128);
      assert.equal(day.phase, 'day');
      for (const key of ['buildings', 'troops', 'resources', 'history']) assert.deepEqual(day[key], slot.state[key]);
      assert.deepEqual(await stored(page), slot, 'loading the new art does not rewrite an existing save');
      await assertBackdrop(page, '#game');
      assertDrawn(day, 'gate', /illustrated-128-gate/u);
      assertDrawn(day, 'tower', /illustrated-128-tower/u);
      assertDrawn(day, 'bridge', /illustrated-128-.*bridge/u);
      await tap(page, 'build-menu');
      await tap(page, 'build-tower');
      const tile = await point(page, { x: 18, y: 9 });
      assertInViewport(tile, 'risky build tile');
      const touchesBefore = await page.evaluate(() => window.mobileTouchEvents);
      await page.touchscreen.tap(tile.x, tile.y);
      assert.ok(await page.evaluate(() => window.mobileTouchEvents) > touchesBefore, 'the canvas receives a native touch event');
      assert.equal((await state(page)).preview?.ok, true);
      assert.match(await button(page, 'giant-smash-risk').innerText(), /강타/u);
      await capture(page, output, '128-illustrated-build-risk');
      await tap(page, 'build-cancel');
      assert.deepEqual((await state(page)).buildings, day.buildings, 'preview and cancel keep the loaded placement');
      await tap(page, 'night-start');
      assert.equal((await state(page)).phase, 'evening');
      const [opponentsFrame, warningFrame, impactFrame, victoryFrame] = frames;
      const opponents = await captureBattleFrame(page, output, opponentsFrame);
      assert.equal(opponents.phase, 'battle');
      await assertBackdrop(page, '#game');
      const giant = opponents.enemies.find(({ kind }) => kind === 'red-cliff-giant');
      const ram = opponents.enemies.find(({ kind }) => kind === 'wall-ram');
      const giantPoint = await point(page, giant);
      const ramPoint = await point(page, ram);
      assertInViewport(giantPoint, 'giant');
      assertInViewport(ramPoint, 'ram');
      const battleControls = await button(page, 'pause').boundingBox();
      assert.ok(battleControls && Math.max(giantPoint.y, ramPoint.y) <= battleControls.y - 8,
        'both opponents are clear of the bottom touch controls');
      assert.ok(Math.hypot(giantPoint.x - ramPoint.x, giantPoint.y - ramPoint.y) > 45, 'the two silhouettes are separated on screen');
      assertDrawn(opponents, 'giant', /illustrated-128-red-cliff-giant/u);
      assertDrawn(opponents, 'wall ram', /illustrated-128-wall-ram/u);
      assertDrawn(opponents, 'friendly troop', /illustrated-128-(?:spearman|archer|armored)/u);

      const warning = await captureBattleFrame(page, output, warningFrame);
      assertWarningFootprint(warning);
      for (const tile of warning.art.warningTiles) assertInViewport(await point(page, tile), `warning tile ${tile.x},${tile.y}`);
      assert.match(await button(page, 'boss-warning').innerText(), /적석 거인 강타/u);

      const impact = await captureBattleFrame(page, output, impactFrame);
      assertDrawn(impact, 'smash effect', /illustrated-128-fx-smash/u);
      const smash = impact.effects.find(({ kind, figure }) => kind === 'smash' && figure === 'red-cliff-giant');
      assert.deepEqual({ x: smash.toX, y: smash.toY }, coordinates(warning.bossWarning),
        'the illustrated impact lands at the center of the warning');
      const victory = await captureBattleFrame(page, output, victoryFrame);
      assert.equal(victory.history.length, 128);
      assert.equal(victory.battle.defeated, victory.battle.total);
      assert.ok(victory.gateHp > 0);
      assert.match(await button(page, 'result').innerText(), /128밤.*적석 거인/u);
      assert.equal(await page.locator('#game').getAttribute('data-art-style'), artStyle);
      await assertBackdrop(page, '.result-screen');
      await load(page, true);
      await tap(page, 'continue');
      await page.locator(`#game[data-art-style="${artStyle}"]`).waitFor();
      const restored = await state(page);
      assert.equal(restored.phase, 'victory');
      for (const key of ['buildings', 'troops', 'resources', 'history']) assert.deepEqual(restored[key], victory[key]);
      assert.deepEqual(errors, [], 'no browser errors or failed production assets');
      console.log(`PASS ${browserName} 568×320: archived save, artwork, touch placement, warning, impact, and victory reload (${victory.battle.defeated} enemies)`);
    } catch (error) {
      if (errors.length) console.error(errors.join('\n'));
      await capture(page, output, 'failure').catch(() => {});
      throw error;
    }
  } finally {
    await browser.close();
  }
}

const slot = replayTo128();
const frames = battleFrames(slot.state);
for (const browserName of browserNames) await play(browserName, slot, frames);
