import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, devices, webkit } from 'playwright';
import { buildPreview, canFortifyWall, canUpgradeTower, gateRepairCost } from '../src/model.ts';

const browserName = process.env.GAME_BROWSER ?? 'chromium';
const engine = { chromium, webkit }[browserName];
assert.ok(engine, 'GAME_BROWSER must be chromium or webkit');
const url = new URL(process.env.GAME_URL ?? 'http://127.0.0.1:5173');
url.searchParams.set('test', '1');
const output = process.env.MOBILE_TEST_OUTPUT ?? `output/red-cliff-${browserName}`;
const saveKey = 'cheongsol-prototype-v1';
const archive = process.env.LEGACY_96_SAVE ?? new URL('./fixtures/citadel-96-victory-v1.json', import.meta.url);
const legacy = JSON.parse(await readFile(archive, 'utf8'));
const bridgeArchive = process.env.LEGACY_112_SAVE ?? new URL('./fixtures/red-cliff-112-victory-v1.json', import.meta.url);
const legacyBridge = JSON.parse(await readFile(bridgeArchive, 'utf8'));
const slice = process.env.MOBILE_RED_CLIFF_SLICE ?? 'all';
assert.ok(['all', 'ridge', 'bridge'].includes(slice), 'MOBILE_RED_CLIFF_SLICE must be all, ridge or bridge');
assert.equal(legacy.night, 96);
assert.equal(legacy.phase, 'victory');
assert.equal(legacy.history.length, 96);
assert.equal(legacyBridge.night, 112);
assert.equal(legacyBridge.phase, 'victory');
assert.equal(legacyBridge.history.length, 112);
await mkdir(output, { recursive: true });

const browser = await engine.launch();
const button = (page, id) => page.getByTestId(id);
const tap = (page, id) => button(page, id).tap();
const state = (page) => page.evaluate(() => JSON.parse(window.render_game_to_text()));
const advance = (page, ms) => page.evaluate((delta) => window.advanceTime(delta), ms);
const stored = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), saveKey);

async function capture(page, name) {
  await page.screenshot({ path: join(output, `${name}.png`), animations: 'disabled' });
  await writeFile(join(output, `${name}.json`), JSON.stringify(await state(page), null, 2));
}

async function checkResultBackdrop(page, bridge = false) {
  const background = await page.locator('.result-screen').evaluate((screen) => getComputedStyle(screen).backgroundImage);
  assert.match(background, bridge ? /red-cliff-bridge-night\.webp/u : /red-cliff-night\.webp/u,
    'the result uses the matching chapter backdrop');
}

async function load(page, reload = false) {
  const response = reload ? await page.reload() : await page.goto(url.href);
  assert.ok(response?.ok(), `entry returned HTTP ${response?.status()}`);
  await page.waitForFunction(() => JSON.parse(window.render_game_to_text?.() ?? '{}').ready === true);
}

async function installSave(page, slot) {
  await page.addInitScript(({ key, slot }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(slot));
  }, { key: saveKey, slot });
}

async function touchTarget(page, id) {
  await button(page, id).waitFor({ state: 'visible' });
  const box = await button(page, id).boundingBox();
  const viewport = page.viewportSize();
  assert.ok(box && box.width >= 44 && box.height >= 44, `${id} needs a 44px touch target`);
  assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= viewport.width + 1
    && box.y + box.height <= viewport.height + 1, `${id} must be inside the viewport`);
}

async function tile(page, x, y) {
  const point = await page.evaluate(([column, row]) => window.cheongsolPoint(column, row), [x, y]);
  const viewport = page.viewportSize();
  assert.ok(point.x >= 0 && point.y >= 0 && point.x < viewport.width && point.y < viewport.height,
    `tile (${x},${y}) is on-screen`);
  await page.touchscreen.tap(point.x, point.y);
}

async function build(page, kind, x, y) {
  if (!await button(page, `build-${kind}`).isVisible()) await tap(page, 'build-menu');
  await tap(page, `build-${kind}`);
  await tile(page, x, y);
  const preview = (await state(page)).preview;
  assert.ok(preview?.ok, `${kind} (${x},${y}) can be placed: ${preview?.reason ?? 'no preview'}`);
  await tap(page, 'build-confirm');
  const after = await state(page);
  assert.ok(after.buildings.some((building) => building.kind === kind && building.x === x && building.y === y));
  return after;
}

async function fortify(page, x, y) {
  await tile(page, x, y);
  await tap(page, 'wall-fortify');
  await touchTarget(page, 'wall-confirm');
  await tap(page, 'wall-confirm');
  const after = await state(page);
  assert.equal(after.buildings.find((item) => item.x === x && item.y === y)?.fortified, true);
  return after;
}

async function upgrade(page, branch, x, y) {
  await tile(page, x, y);
  await tap(page, 'tower-upgrade');
  await tap(page, `upgrade-${branch}`);
  await tap(page, 'upgrade-confirm');
  const after = await state(page);
  assert.equal(after.buildings.find((item) => item.x === x && item.y === y)?.branch, branch);
  return after;
}

async function chooseTrait(page) {
  const cards = page.locator('button[data-testid^="trait-"]');
  if ((await state(page)).phase !== 'trait') return;
  const preferred = button(page, 'trait-mason-mastery');
  if (await preferred.isVisible()) await preferred.tap();
  else await cards.first().tap();
  assert.equal((await state(page)).phase, 'day');
}

async function prepareMixedDefense(page) {
  let day = await state(page);
  const gate = day.buildings.find(({ kind }) => kind === 'gate');
  if (gate.hp < gate.maxHp && day.resources.wood >= gateRepairCost) {
    await tile(page, gate.x, gate.y);
    while (await button(page, 'repair').isVisible() && await button(page, 'repair').isEnabled()) await tap(page, 'repair');
    day = await state(page);
  }
  for (const x of [7, 17]) {
    if (buildPreview(day, 'palisade', x, 10).ok) day = await build(page, 'palisade', x, 10);
    const wall = day.buildings.find(({ kind, x: col, y }) => kind === 'palisade' && col === x && y === 10);
    if (wall && canFortifyWall(day, wall.id)) day = await fortify(page, x, 10);
  }
  const projects = [
    ['barracks', 11, 8],
    ...(day.night >= 103 ? [['workshop', 7, 9], ['workshop', 17, 9]] : []),
    ['flame', 7, 8], ['marksman', 17, 8],
    ['tower', 8, 11], ['marksman', 8, 11], ['tower', 16, 11], ['exorcist', 16, 11],
    ...(day.night >= 103 ? [['tower', 11, 11], ['marksman', 11, 11], ['tower', 13, 11], ['marksman', 13, 11]] : []),
  ];
  for (const [type, x, y] of projects) {
    if (['flame', 'exorcist', 'marksman'].includes(type)) {
      const tower = day.buildings.find((item) => item.kind === 'tower' && item.x === x && item.y === y);
      if (tower && canUpgradeTower(day, tower.id, type)) day = await upgrade(page, type, x, y);
    } else if (buildPreview(day, type, x, y).ok) day = await build(page, type, x, y);
  }
  const troops = day.troops.filter(({ homeId }) => day.buildings.some(({ id, kind }) => homeId === id && kind === 'barracks'));
  async function assign(troop, lane) {
    await tap(page, 'troops-menu');
    await tap(page, `troop-${troop.id}`);
    await tap(page, `lane-${lane}`);
    assert.equal((await state(page)).troops.find(({ id }) => id === troop.id)?.lane, lane);
  }
  if (day.night === 97) {
    assert.ok(troops.length, 'the barracks recruits a real frontline troop');
    await assign(troops[0], 'east');
    await assign(troops[0], 'west');
  }
  for (const [index, troop] of troops.entries()) {
    const lane = index % 2 ? 'east' : 'west';
    if (troop.lane !== lane) await assign(troop, lane);
  }
}

function active(current) {
  return current.phase === 'evening' || current.phase === 'battle';
}

async function findState(page, predicate, description, delta = 500) {
  for (let elapsed = 0; elapsed <= 120_000; elapsed += delta) {
    const current = await state(page);
    if (predicate(current)) return current;
    if (!active(current)) break;
    await advance(page, delta);
  }
  const current = await state(page);
  assert.fail(`Night ${current.night} ${current.phase} did not reach ${description} (gate ${current.gateHp})`);
}

const finishNight = (page) => findState(page, (current) => !active(current), 'end of night', 8000);

async function inMobile(label, viewport, scenario) {
  const { defaultBrowserType: _, ...device } = devices[browserName === 'webkit' ? 'iPhone 13' : 'Pixel 7'];
  const context = await browser.newContext({ ...device, viewport, screen: viewport, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const errors = [];
  const art = new Set();
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('response', (response) => {
    const location = new URL(response.url());
    if (location.origin !== url.origin) return;
    if (response.status() >= 400) errors.push(`${response.status()} ${location.pathname}`);
    if (response.status() < 400 && /^\/art\//u.test(location.pathname)) art.add(location.pathname.split('/').at(-1));
  });
  try {
    await scenario(page, art);
    assert.deepEqual(errors, [], 'no browser errors or failed production assets');
    console.log(`PASS ${browserName} ${viewport.width}×${viewport.height}: ${label}`);
  } catch (error) {
    if (errors.length) console.error(errors.join('\n'));
    await capture(page, `failure-${viewport.width}`).catch(() => {});
    throw error;
  } finally {
    await context.close();
  }
}

const checkpoints = new Map();

async function playRidge() {
  await inMobile('archived 96→97, touch construction, rockfall and 112 victory', { width: 844, height: 390 }, async (page, art) => {
    await installSave(page, { version: 1, state: legacy });
    await load(page);
    await tap(page, 'continue');
    const imported = await state(page);
    assert.equal(imported.night, 96);
    assert.equal(imported.phase, 'victory');
    assert.deepEqual(imported.history, legacy.history);
    await touchTarget(page, 'continue-defense');
    assert.match(await button(page, 'continue-defense').innerText(), /97밤/u);
    assert.match(await button(page, 'result').innerText(), /적석 협곡/u);
    await tap(page, 'continue-defense');
    const first = await state(page);
    assert.equal(first.night, 97);
    assert.equal(first.regionId, 'red-cliff');
    assert.equal(first.guardian, legacy.guardian);
    assert.deepEqual(first.resources, { grain: 42, wood: 66, coin: 44 });
    assert.deepEqual(first.history, legacy.history);
    checkpoints.set(97, await stored(page));
    await load(page, true);
    await tap(page, 'continue');
    const resumed = await state(page);
    assert.deepEqual(resumed.resources, first.resources, 'reloading does not repeat the stage grant');
    assert.deepEqual(resumed.buildings, first.buildings);
    assert.equal(await page.locator('#game').getAttribute('data-backdrop'), 'red-cliff-day');
    await capture(page, '01-red-cliff-day');

    for (let night = 97; night <= 112; night++) {
      const day = await state(page);
      assert.equal(day.night, night);
      if (night === 105) checkpoints.set(105, await stored(page));
      await chooseTrait(page);
      if (night === 100 || night === 112) {
        await touchTarget(page, 'forecast-details');
        await tap(page, 'forecast-details');
        const forecast = await button(page, 'forecast-panel').innerText();
        assert.match(forecast, night === 100 ? /낙석/u : /장막/u);
        await capture(page, `${night}-forecast`);
        await tap(page, 'close-panel');
      }
      if (night === 100) {
        await tap(page, 'build-menu');
        await tap(page, 'build-tower');
        await tile(page, 6, 9);
        const preview = (await state(page)).preview;
        assert.equal(preview?.ok, true);
        assert.match(await button(page, 'rockfall-risk').innerText(), /낙석/u);
        await capture(page, '100-rockfall-placement');
        await tap(page, 'build-cancel');
      }
      await prepareMixedDefense(page);
      await tap(page, 'night-start');
      if (night === 97) {
        await findState(page, (current) => current.phase === 'battle', 'nighttime backdrop');
        assert.equal(await page.locator('#game').getAttribute('data-backdrop'), 'red-cliff-night');
        await capture(page, '02-red-cliff-night');
      }
      if (night === 100 || night === 112) {
        const warning = await findState(page, ({ bossWarning }) => bossWarning?.kind === 'rockfall', 'rockfall warning', 200);
        assert.deepEqual([warning.bossWarning.x, warning.bossWarning.y], [6, 9], 'the battle marks the same tile described by the preview');
        assert.match(await button(page, 'boss-warning').innerText(), /낙석/u);
        if (night === 112) assert.ok(warning.enemies.some(({ kind }) => kind === 'red-cliff-warden'), 'the new boss is on the board');
        await capture(page, `${night}-rockfall`);
      }
      if (night === 112) {
        const inContact = await findState(page, ({ enemies }) => enemies.some(({ kind, guarded }) => kind === 'red-cliff-warden' && !guarded),
          'the frontline to break the boss ward', 200);
        assert.ok(inContact.gateHp > 0);
        assert.equal(await page.locator('#boss-guard').isVisible(), false);
        await capture(page, '112-boss-frontline');
        await findState(page, ({ bossWarning }) => bossWarning?.kind === 'rockfall' && bossWarning.x === 12 && bossWarning.y === 9,
          'the warden to telegraph a rockfall at the gate', 200);
        assert.match(await button(page, 'boss-warning').innerText(), /낙석.*성문/u);
        await capture(page, '112-gate-rockfall');
      }
      if (night === 101) {
        await findState(page, ({ enemies }) => enemies.some(({ kind }) => kind === 'wall-ram'), 'the wall ram', 200);
        await capture(page, '101-wall-ram');
      }
      const result = await finishNight(page);
      assert.equal(result.phase === 'defeat', false, `mixed defense survives ${night} with gate ${result.gateHp}`);
    }

    const final = await state(page);
    assert.equal(final.phase, 'victory');
    assert.equal(final.night, 112);
    assert.equal(final.history.length, 112);
    assert.ok(final.gateHp > 0);
    assert.match(await button(page, 'result').innerText(), /112밤.*홍암 파수꾼/u);
    await touchTarget(page, 'continue-defense');
    assert.match(await button(page, 'continue-defense').innerText(), /113밤/u);
    await checkResultBackdrop(page);
    for (const asset of ['red-cliff-day.webp', 'red-cliff-night.webp', 'tile-red-cliff.png', 'wall-ram-idle.png', 'red-cliff-warden-idle.png', 'rockfall.png']) {
      assert.ok(art.has(asset), `${asset} loads from the production game`);
    }
    await capture(page, '112-victory');
    await load(page, true);
    await tap(page, 'continue');
    const restored = await state(page);
    assert.equal(restored.phase, 'victory');
    assert.deepEqual(restored.history, final.history);
  });
}

async function playBridge() {
  await inMobile('archived 112→113, touch construction, stone-bridge approach and 128 victory', { width: 844, height: 390 }, async (page, art) => {
    await installSave(page, { version: 1, state: legacyBridge });
    await load(page);
    await tap(page, 'continue');
    const imported = await state(page);
    assert.equal(imported.night, 112);
    assert.equal(imported.phase, 'victory');
    assert.deepEqual(imported.history, legacyBridge.history);
    await touchTarget(page, 'continue-defense');
    assert.match(await button(page, 'continue-defense').innerText(), /113밤/u);
    assert.match(await button(page, 'result').innerText(), /돌다리 우회 개방/u);
    await tap(page, 'continue-defense');
    const first = await state(page);
    assert.equal(first.night, 113);
    assert.equal(first.phase, 'day');
    assert.equal(first.regionId, 'red-cliff');
    assert.equal(first.guardian, legacyBridge.guardian);
    const footprint = ({ id, kind, x, y, branch, fortified }) => ({ id, kind, x, y, branch, fortified });
    assert.deepEqual(first.buildings.map(footprint), imported.buildings.map(footprint), 'same-region extension preserves the existing board');
    assert.ok(imported.troops.every(({ id, lane }) => first.troops.some((troop) => troop.id === id && troop.lane === lane)),
      'surviving troops keep their placements');
    assert.deepEqual(first.history.slice(0, 111), imported.history.slice(0, 111));
    assert.equal(first.history.at(-1).night, 112);
    assert.equal(first.report.night, 112);
    assert.ok(first.report.earned.wood > 0, 'ordinary dawn production settles at entry');
    assert.deepEqual(first.resources, {
      grain: imported.resources.grain + first.report.earned.grain - first.report.spentGrain,
      wood: imported.resources.wood + first.report.earned.wood,
      coin: imported.resources.coin + first.report.earned.coin,
    });
    checkpoints.set(113, await stored(page));
    await load(page, true);
    await tap(page, 'continue');
    const reloaded = await state(page);
    assert.deepEqual(reloaded.resources, first.resources, 'reloading does not award dawn a second time');
    assert.deepEqual(reloaded.buildings, first.buildings);
    assert.equal(await page.locator('#game').getAttribute('data-backdrop'), 'red-cliff-bridge-day');
    await touchTarget(page, 'forecast-details');
    await tap(page, 'forecast-details');
    assert.match(await button(page, 'forecast-panel').innerText(), /동쪽 돌다리 우회/u);
    await capture(page, '113-stone-bridge-forecast');
    await tap(page, 'close-panel');
    await tap(page, 'build-menu');
    await tap(page, 'build-tower');
    await tile(page, 22, 11);
    assert.equal((await state(page)).preview?.ok, false, 'the touched stone bridge cannot be blocked by a building');
    assert.equal(await button(page, 'build-confirm').isDisabled(), true);
    await tap(page, 'build-cancel');

    for (let night = 113; night <= 128; night++) {
      assert.equal((await state(page)).night, night);
      if (night === 121) checkpoints.set(121, await stored(page));
      await chooseTrait(page);
      await prepareMixedDefense(page);
      if (night === 128) {
        await tap(page, 'build-menu');
        await tap(page, 'build-tower');
        await tile(page, 17, 12);
        assert.equal((await state(page)).preview?.ok, true, 'the threatened tile is buildable');
        assert.match(await button(page, 'giant-smash-risk').innerText(), /강타/u);
        await capture(page, '128-giant-smash-placement');
        await tap(page, 'build-cancel');
      }
      await tap(page, 'night-start');
      if (night === 113) {
        const bridgeEnemy = await findState(page, ({ enemies }) => enemies.some(({ variant }) => variant === 1), 'a stone-bridge raider', 100);
        const firstRaider = bridgeEnemy.enemies.find(({ variant }) => variant === 1);
        assert.equal(firstRaider.lane, 'east');
        assert.ok(firstRaider.x > 22 && firstRaider.y === 11, 'first raider actually approaches through the bridge');
        assert.equal(await page.locator('#game').getAttribute('data-backdrop'), 'red-cliff-bridge-night');
        await capture(page, '113-stone-bridge-battle');
      }
      if (night === 114) {
        const primary = await findState(page, ({ enemies }) => enemies.some(({ lane, variant }) => lane === 'east' && !variant),
          'an east valley raider', 100);
        const valleyRaider = primary.enemies.find(({ lane }) => lane === 'east');
        assert.equal(valleyRaider.y, 14, 'the east valley keeps its original entrance');
        await findState(page, ({ enemies }) => enemies.some(({ lane, variant }) => lane === 'east' && variant === 1),
          'a later group using the stone bridge', 100);
        await capture(page, '114-two-east-approaches');
      }
      if (night === 128) {
        const warned = await findState(page, ({ bossWarning }) => bossWarning?.kind === 'giant-smash', 'the giant smash warning', 200);
        assert.ok(warned.enemies.some(({ kind, guarded }) => kind === 'red-cliff-giant' && !guarded));
        assert.match(await button(page, 'boss-warning').innerText(), /적석 거인 강타/u);
        await capture(page, '128-giant-smash');
      }
      const result = await finishNight(page);
      assert.notEqual(result.phase, 'defeat', `mixed defense survives ${night} with gate ${result.gateHp}`);
    }

    const final = await state(page);
    assert.equal(final.night, 128);
    assert.equal(final.phase, 'victory');
    assert.equal(final.history.length, 128);
    assert.equal(final.battle.defeated, final.battle.total);
    assert.match(await button(page, 'result').innerText(), /128밤.*적석 거인/u);
    await checkResultBackdrop(page, true);
    for (const asset of ['red-cliff-bridge-day.webp', 'red-cliff-bridge-night.webp', 'red-cliff-stone-bridge.png', 'route-split.png', 'red-cliff-giant-idle.png']) {
      assert.ok(art.has(asset), `${asset} loads from the production game`);
    }
    await capture(page, '128-victory');
    await load(page, true);
    await tap(page, 'continue');
    const restored = await state(page);
    assert.equal(restored.phase, 'victory');
    assert.deepEqual(restored.history, final.history);
    await checkResultBackdrop(page, true);
  });
}

async function testRetries(nights) {
  for (const night of nights) {
    await inMobile(`${night} checkpoint survives defeat, reload and touch retry`, { width: 568, height: 320 }, async (page) => {
      const slot = structuredClone(checkpoints.get(night));
      assert.equal(slot.checkpoint.night, night);
      const checkpoint = slot.checkpoint;
      // Seed a losing board while retaining the actual checkpoint written by the touchscreen run.
      slot.state.troops = [];
      slot.state.buildings = slot.state.buildings.filter(({ kind }) => ['gate', 'house'].includes(kind));
      slot.state.buildings.find(({ kind }) => kind === 'gate').hp = 1;
      slot.state.resources = { wood: 0, grain: 0, coin: 0 };
      await installSave(page, slot);
      await load(page);
      await tap(page, 'continue');
      await chooseTrait(page);
      await touchTarget(page, 'night-start');
      await tap(page, 'night-start');
      const loss = await finishNight(page);
      assert.equal(loss.phase, 'defeat');
      assert.equal(loss.night, night);
      await checkResultBackdrop(page, night >= 113);
      await load(page, true);
      await tap(page, 'continue');
      assert.equal((await state(page)).phase, 'defeat');
      await touchTarget(page, 'retry');
      assert.match(await button(page, 'retry').innerText(), new RegExp(`${night}일차`, 'u'));
      await tap(page, 'retry');
      const restarted = await state(page);
      assert.equal(restarted.night, night);
      assert.equal(restarted.phase, checkpoint.phase);
      assert.equal(restarted.regionId, 'red-cliff');
      for (const key of ['history', 'resources', 'buildings', 'troops']) assert.deepEqual(restarted[key], checkpoint[key]);
      await capture(page, `${night}-checkpoint-retry`);
      await load(page, true);
      await tap(page, 'continue');
      const reloaded = await state(page);
      assert.equal(reloaded.night, night);
      assert.deepEqual(reloaded.resources, restarted.resources);
    });
  }
}

try {
  if (slice !== 'bridge') {
    await playRidge();
    await testRetries([97, 105]);
  }
  if (slice !== 'ridge') {
    await playBridge();
    await testRetries([113, 121]);
  }
} finally {
  await browser.close();
}
