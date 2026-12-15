import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, devices, webkit } from 'playwright';
import { buildPreview, canFortifyWall, canSummonGuardian, canUpgradeTower, gateRepairCost } from '../src/model.ts';

const address = process.env.GAME_URL ?? 'http://127.0.0.1:5173';
const browserName = process.env.GAME_BROWSER ?? 'chromium';
const engine = { chromium, webkit }[browserName];
assert.ok(engine, 'GAME_BROWSER must be chromium or webkit');
const output = process.env.MOBILE_TEST_OUTPUT ?? (browserName === 'webkit' ? 'output/mobile-webkit' : 'output/mobile');
const wide = { width: 844, height: 390 };
const small = { width: 568, height: 320 };
const saveKey = 'cheongsol-prototype-v1';
const testUrl = new URL(address);
testUrl.searchParams.set('test', '1');

await mkdir(output, { recursive: true });
const browser = await engine.launch();

const state = (page) => page.evaluate(() => JSON.parse(window.render_game_to_text()));
const button = (page, id) => page.getByTestId(id);
const tap = (page, id) => button(page, id).tap();
const advance = (page, milliseconds) => page.evaluate((ms) => window.advanceTime(ms), milliseconds);
let recordedFirstAct;
let recordedSecondAct;
let recordedCampaignVictory;
const expeditionCheckpoints = new Map();
const expeditionChapters = [
  { first: 25, last: 36, region: 'valley', boss: 'jangseung-warden' },
  { first: 37, last: 48, region: 'ferry', boss: 'imugi' },
  { first: 49, last: 60, region: 'snow', boss: 'frost-demon' },
  { first: 61, last: 72, region: 'spirits', boss: 'wraith-general' },
  { first: 73, last: 84, region: 'citadel', boss: 'cursed-warden' },
  { first: 85, last: 96, region: 'citadel', boss: 'black-dragon' },
];

async function archivedVictory(path, night, fallback) {
  try {
    const archived = JSON.parse(await readFile(path, 'utf8'));
    const { screen, camera, preview, gateHp, gatePosition, activePanel, coordinates, ...save } = archived;
    assert.equal(save.phase, 'victory');
    assert.equal(save.night, night);
    return save;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    assert.ok(fallback, `a clean test run records a night-${night} victory before testing its restoration`);
    return fallback;
  }
}

const previousBuildVictory = () => archivedVictory('output/twelve-chromium/16-twelfth-night.json', 12, recordedFirstAct);
const previousCampaignVictory = () => archivedVictory('output/campaign-chromium/27-twenty-fourth-night.json', 24, recordedCampaignVictory);

async function installSave(page, slot) {
  await page.addInitScript(({ key, saved }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(saved));
  }, { key: saveKey, saved: slot });
}

async function openImportedVictory(page, victory) {
  await installSave(page, { version: 1, state: victory });
  await load(page);
  await tap(page, 'continue');
  const imported = await state(page);
  assert.equal(imported.phase, 'victory');
  assert.equal(imported.night, 12);
  assert.deepEqual(imported.resources, victory.resources);
  assert.deepEqual(imported.history, victory.history);
  await checkTouchTarget(page, 'continue-defense');
  assert.match(await button(page, 'continue-defense').innerText(), /13밤 준비/u);
  await tap(page, 'continue-defense');
  const dawn = await state(page);
  assert.equal(dawn.night, 13);
  assert.equal(dawn.phase, 'day');
  assert.deepEqual(dawn.buildings.map(({ id, kind, x, y }) => ({ id, kind, x, y })),
    imported.buildings.map(({ id, kind, x, y }) => ({ id, kind, x, y })), 'the same village is carried into the second act');
  assert.equal(dawn.guardian, imported.guardian);
  assert.deepEqual(dawn.frontierTraits, imported.frontierTraits);
  const settlement = dawn.history.at(-1);
  assert.equal(dawn.history.length, 12);
  assert.equal(settlement.night, 12);
  assert.ok(settlement.earned.wood > 0, 'continuation settles the twelfth-night production');
  assert.equal(dawn.resources.wood, imported.resources.wood + settlement.earned.wood);
  assert.equal(dawn.resources.grain, imported.resources.grain + settlement.earned.grain - settlement.spentGrain);
  await load(page, { reload: true });
  await tap(page, 'continue');
  const restored = await state(page);
  assert.deepEqual(restored.resources, dawn.resources, 'restoring day thirteen does not award its settlement again');
  assert.deepEqual(restored.history, dawn.history);
  return restored;
}

async function openValley(page, victory) {
  await installSave(page, { version: 1, state: victory });
  await load(page);
  await tap(page, 'continue');
  const imported = await state(page);
  assert.equal(imported.phase, 'victory');
  assert.equal(imported.night, 24);
  assert.deepEqual(imported.resources, victory.resources);
  assert.deepEqual(imported.history, victory.history);
  await checkTouchTarget(page, 'continue-defense');
  assert.match(await button(page, 'continue-defense').innerText(), /25밤/u);
  await tap(page, 'continue-defense');
  const opening = await state(page);
  assert.equal(opening.phase, 'day');
  assert.equal(opening.night, 25);
  assert.equal(opening.regionId, 'valley');
  assert.equal(opening.guardian, victory.guardian, 'the player keeps the legacy spirit contract');
  assert.ok(opening.gateHp > 0 && opening.resources.wood > 0, 'the new region has a usable opening garrison');
  await checkTouchTarget(page, 'forecast-details');
  await tap(page, 'forecast-details');
  assert.match(await button(page, 'forecast-panel').innerText(), /25밤/u);
  await capture(page, '29-valley-forecast');
  await tap(page, 'close-panel');
  await load(page, { reload: true });
  await tap(page, 'continue');
  const resumed = await state(page);
  assert.equal(resumed.regionId, 'valley');
  assert.equal(resumed.night, 25);
  assert.deepEqual(resumed.resources, opening.resources, 'restoring the valley does not issue its opening budget twice');
  assert.deepEqual(resumed.buildings, opening.buildings);
  return resumed;
}

function weakenArmy(run) {
  run.resources = { grain: 0, wood: 0, coin: 0 };
  run.troops = [];
  run.buildings = run.buildings.filter((building) => building.kind === 'gate' || building.kind === 'house');
  run.buildings.find((building) => building.kind === 'gate').hp = 1;
  return run;
}

async function choose(page, menu, id) {
  if (!await button(page, id).isVisible()) await tap(page, menu);
  await tap(page, id);
}

async function load(page, { reload = false, deterministic = true } = {}) {
  const response = reload ? await page.reload() : await page.goto(deterministic ? testUrl.href : address);
  assert.ok(response?.ok(), `game entry point returned HTTP ${response?.status() ?? 'unknown'}`);
  await page.waitForFunction(() => typeof window.render_game_to_text === 'function');
}

async function capture(page, name) {
  await page.screenshot({ path: join(output, `${name}.png`), animations: 'disabled' });
  await writeFile(join(output, `${name}.json`), JSON.stringify(await state(page), null, 2));
}

async function checkTouchTarget(page, id) {
  const target = button(page, id);
  await target.waitFor({ state: 'visible' });
  const rect = await target.boundingBox();
  assert.ok(rect && rect.width >= 44 && rect.height >= 44,
    `${id} targets must be at least 44×44 CSS px, got ${rect?.width}×${rect?.height}`);
  const { width, height } = page.viewportSize();
  assert.ok(rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= width + 1 && rect.y + rect.height <= height + 1,
    `${id} must fit inside the mobile viewport: ${JSON.stringify(rect)}`);
}

async function checkMapleStoryHeading(page, selector) {
  const headingFont = await page.locator(selector).evaluate(async (heading) => {
    const css = getComputedStyle(heading);
    const faces = await document.fonts.load('700 24px MapleStory', heading.textContent ?? '산성');
    return { family: css.fontFamily, loaded: faces.some((face) => face.status === 'loaded') };
  });
  assert.match(headingFont.family, /^['"]?MapleStory\b/u, `${selector} uses MapleStory for its first family`);
  assert.equal(headingFont.loaded, true, 'the bundled MapleStory face loads for Korean text');
}

async function checkHelpBubble(page) {
  const help = button(page, 'help-bubble');
  await help.waitFor({ state: 'visible' });
  assert.match(await help.innerText(), /첫 침공/u);
  const imageSources = await help.evaluate((element) => {
    const parts = [element, ...element.querySelectorAll('*')];
    return parts.flatMap((part) => {
      const images = ['', '::before', '::after'].flatMap((pseudo) => {
        const style = getComputedStyle(part, pseudo || null);
        return [style.backgroundImage, style.borderImageSource, style.content];
      });
      if (part instanceof HTMLImageElement) images.push(part.currentSrc || part.src);
      return images;
    }).join(' ');
  });
  assert.match(imageSources, /help-frame\.png/u, 'the help bubble uses the crafted frame image');
  assert.match(imageSources, /help-tail\.png/u, 'the help bubble uses the crafted pointer image');
  const bubble = await help.boundingBox();
  const buildMenu = await button(page, 'build-menu').boundingBox();
  assert.ok(bubble && buildMenu && bubble.y + bubble.height <= buildMenu.y + 1,
    'the help bubble stays clear of the primary build button');
}

async function tile(page, x, y) {
  const coords = await page.evaluate(([column, row]) => window.cheongsolPoint(column, row), [x, y]);
  assert.ok(Number.isFinite(coords?.x) && Number.isFinite(coords?.y), `tile ${x},${y} has no screen coordinates`);
  const { width, height } = page.viewportSize();
  assert.ok(coords.x >= 0 && coords.y >= 0 && coords.x < width && coords.y < height,
    `tile ${x},${y} projects offscreen at ${JSON.stringify(coords)}`);
  await page.touchscreen.tap(coords.x, coords.y);
}

async function build(page, kind, x, y) {
  const count = (await state(page)).buildings.length;
  await choose(page, 'build-menu', `build-${kind}`);
  await tile(page, x, y);
  const { preview } = await state(page);
  assert.ok(preview?.ok, `${kind} at (${x},${y}): ${preview?.reason || 'no placement preview'}`);
  await tap(page, 'build-confirm');
  const current = await state(page);
  assert.equal(current.buildings.length, count + 1, `${kind} adds exactly one building`);
  assert.ok(current.buildings.some((entry) => entry.kind === kind && entry.x === x && entry.y === y));
  return current;
}

async function checkSiegePlacement(page) {
  const before = await state(page);
  for (const [x, y, expected, label] of [[6, 11, 'exposed', /노출/u], [8, 11, 'protected', /막아|보호/u]]) {
    await choose(page, 'build-menu', 'build-tower');
    await tile(page, x, y);
    const { preview } = await state(page);
    assert.equal(preview?.ok, true, 'a siege-risk marker does not prevent tower placement');
    assert.equal(preview.siegeRisk, expected, `tower placement (${x},${y}) shows its relation to the front line`);
    assert.match(await button(page, 'siege-risk').innerText(), label);
    await capture(page, `siege-placement-${expected}`);
    await tap(page, 'build-cancel');
  }
  const cancelled = await state(page);
  assert.deepEqual(cancelled.resources, before.resources, 'only previewing siege risk does not spend any resources');
  assert.deepEqual(cancelled.buildings, before.buildings, 'checking both locations does not start construction');
}

async function assign(page, id, lane, mapPoint) {
  await choose(page, 'troops-menu', `troop-${id}`);
  if (mapPoint) await tile(page, ...mapPoint);
  else await tap(page, `lane-${lane}`);
  assert.equal((await state(page)).troops.find((troop) => troop.id === id)?.lane, lane);
}

async function towerUpgrade(page, branch, x, y) {
  await tile(page, x, y);
  await tap(page, 'tower-upgrade');
  await tap(page, `upgrade-${branch}`);
  await tap(page, 'upgrade-confirm');
  assert.equal((await state(page)).buildings.find((building) => building.x === x && building.y === y)?.branch, branch);
}

async function wallAt(page, x, y) {
  const tileWall = (building) => building.x === x && building.y === y && building.kind === 'palisade';
  if (!(await state(page)).buildings.some(tileWall)) await build(page, 'palisade', x, y);
  return (await state(page)).buildings.find(tileWall);
}

async function fortify(page, x, y, { checkCancel = false } = {}) {
  const wall = await wallAt(page, x, y);
  assert.equal(Boolean(wall.fortified), false);
  const before = await state(page);
  await tile(page, x, y);
  await tap(page, 'wall-fortify');
  await checkTouchTarget(page, 'wall-confirm');
  if (checkCancel) {
    await capture(page, '13-stonewall');
    await tap(page, 'wall-cancel');
    assert.deepEqual((await state(page)).resources, before.resources, 'cancelling stone wall reinforcement is free');
    assert.equal(Boolean((await state(page)).buildings.find(({ id }) => id === wall.id)?.fortified), false);
    if (!await button(page, 'wall-fortify').isVisible()) await tile(page, x, y);
    await tap(page, 'wall-fortify');
  }
  await tap(page, 'wall-confirm');
  const after = await state(page);
  const fortified = after.buildings.find(({ id }) => id === wall.id);
  assert.equal(fortified?.fortified, true);
  assert.ok(fortified.maxHp > wall.maxHp, 'the stone wall can withstand more damage');
  assert.ok(after.resources.wood < before.resources.wood, 'confirming pays for the reinforcement');
}

async function lateTrait(page, trait) {
  const before = await state(page);
  assert.equal(before.phase, 'trait');
  const cards = page.locator('button[data-testid^="trait-"]');
  assert.equal(await cards.count(), 3, 'a trait screen offers three different choices');
  const offers = await cards.evaluateAll((options) => options.map((option) => option.dataset.testid));
  assert.equal(new Set(offers).size, 3);
  const chosen = `trait-${trait}`;
  assert.ok(offers.includes(chosen), `${chosen} is offered for this seeded run`);
  await tap(page, chosen);
  const after = await state(page);
  assert.equal(after.phase, 'day');
  assert.equal(after.night, before.night);
  assert.equal(after.frontierTraits[before.night], trait);
  return after;
}

async function campaignTrait(page, preferred) {
  const before = await state(page);
  assert.equal(before.phase, 'trait');
  const cards = page.locator('button[data-testid^="trait-"]');
  const offers = await cards.evaluateAll((options) => options.map((option) => option.dataset.testid));
  assert.equal(offers.length, 3);
  assert.equal(new Set(offers).size, 3);
  await load(page, { reload: true });
  await tap(page, 'continue');
  assert.deepEqual(await cards.evaluateAll((options) => options.map((option) => option.dataset.testid)), offers,
    `day ${before.night} restores the same offered traits`);
  const chosen = preferred.map((id) => `trait-${id}`).find((id) => offers.includes(id));
  assert.ok(chosen, `day ${before.night} has a suitable advancement trait: ${offers}`);
  await tap(page, chosen);
  const after = await state(page);
  assert.equal(after.phase, 'day');
  assert.equal(after.night, before.night);
  return after;
}

async function advanceUntil(page, predicate, description, stepMilliseconds = 1000) {
  for (let elapsed = 0; elapsed < 120_000; elapsed += stepMilliseconds) {
    const current = await state(page);
    if (predicate(current)) return current;
    if (current.phase !== 'evening' && current.phase !== 'battle') break;
    await advance(page, stepMilliseconds);
  }
  const current = await state(page);
  assert.fail(`Timed out waiting for ${description}. State: ${JSON.stringify(current)}`);
}

async function openGuardianCheckpoint(page, victory) {
  assert.match(await button(page, 'continue-defense').innerText(), /7밤 준비/u);
  await load(page, { reload: true });
  await tap(page, 'continue');
  const savedVictory = await state(page);
  assert.equal(savedVictory.phase, 'victory');
  assert.equal(savedVictory.night, 6);
  assert.deepEqual(savedVictory.history, victory.history);
  await checkTouchTarget(page, 'continue-defense');
  await tap(page, 'continue-defense');
  const seventhDay = await state(page);
  assert.equal(seventhDay.phase, 'guardian');
  assert.equal(seventhDay.night, 7);
  assert.equal(seventhDay.history.length, 6);
  assert.deepEqual(seventhDay.history.slice(0, 5), victory.history.slice(0, 5));
  assert.deepEqual(seventhDay.buildings.map(({ id }) => id), victory.buildings.map(({ id }) => id));
  const settlement = seventhDay.history[5];
  assert.equal(settlement.night, 6);
  assert.ok(settlement.earned.wood > 0, 'continuation settles the sixth night production');
  assert.equal(seventhDay.resources.wood, victory.resources.wood + settlement.earned.wood);
  assert.equal(seventhDay.resources.grain, victory.resources.grain + settlement.earned.grain - settlement.spentGrain);

  await load(page, { reload: true });
  await tap(page, 'continue');
  assert.equal((await state(page)).phase, 'guardian');
  assert.deepEqual((await state(page)).resources, seventhDay.resources, 'the guardian checkpoint never repeats the sixth settlement');
  await page.setViewportSize(small);
  await checkTouchTarget(page, 'guardian-white-tiger');
  await checkTouchTarget(page, 'guardian-black-tortoise');
  await capture(page, '12-guardian-contract');
  await tap(page, 'guardian-white-tiger');
  await page.setViewportSize(wide);
  assert.equal((await state(page)).phase, 'trait');
  assert.equal((await state(page)).guardian, 'white-tiger');

  await load(page, { reload: true });
  await tap(page, 'continue');
  assert.equal((await state(page)).phase, 'trait', 'the guardian selection persists before the pending trait');
  assert.equal((await state(page)).guardian, 'white-tiger');
}

async function summonWhenReady(page) {
  const current = await advanceUntil(page, (run) => run.guardianCharge >= 100 && run.enemies.length > 0,
    'a charged guardian and enemies', 100);
  await checkTouchTarget(page, 'guardian-summon');
  await tap(page, 'guardian-summon');
  const summoned = await state(page);
  assert.ok(summoned.guardianCharge < current.guardianCharge, 'summoning spends stored spirit power');
  assert.ok(summoned.effects.some(({ kind, guardian }) => kind === 'guardian' && guardian === current.guardian));
  return summoned;
}

async function observeBlackTiger(page) {
  const appearance = await advanceUntil(page, ({ enemies }) => enemies.some(({ kind }) => kind === 'black-tiger'), 'the black tiger boss', 200);
  const tiger = appearance.enemies.find(({ kind }) => kind === 'black-tiger');
  assert.ok(tiger.hp > 0);
  assert.match(await button(page, 'boss-hud').innerText(), /흑호/u);
  assert.equal(tiger.guarded, true);
  assert.ok(await page.locator('#boss-guard').isVisible(), 'the tiger shows its defensive ward');
  const warning = await advanceUntil(page, (run) => run.bossWarning?.bossId === tiger.id, 'the black tiger pounce warning', 100);
  assert.ok(warning.bossWarning.remaining > 0, 'the warning precedes the impact');
  assert.ok(['west', 'east'].includes(warning.bossWarning.lane), 'the telegraph shows a defended lane');
  assert.equal(warning.effects.some(({ kind }) => kind === 'pounce'), false);
  assert.match(await button(page, 'boss-warning').innerText(), /흑호|도약/u);
  await capture(page, '15-black-tiger');

  await tap(page, 'pause');
  await advance(page, 1_000);
  assert.equal((await state(page)).bossWarning?.remaining, warning.bossWarning.remaining, 'pause freezes the pounce countdown');
  await tap(page, 'pause');
  const impact = await advanceUntil(page, ({ effects, enemies }) => effects.some(({ kind }) => kind === 'pounce') ||
    !enemies.some(({ id }) => id === tiger.id), 'the pounce to resolve or the boss to fall', 100);
  if (impact.effects.some(({ kind }) => kind === 'pounce')) {
    await advance(page, 500);
    await capture(page, '15b-black-tiger-landing');
  }
}

async function observeGoblinKing(page) {
  const appearance = await advanceUntil(page, ({ enemies }) => enemies.some(({ kind }) => kind === 'goblin-king'), 'the goblin king', 200);
  const king = appearance.enemies.find(({ kind }) => kind === 'goblin-king');
  assert.match(await button(page, 'boss-hud').innerText(), /도깨비왕/u);
  assert.equal(king.guarded, true);
  const ward = page.locator('#boss-guard');
  assert.ok(await ward.isVisible(), 'the goblin king shows its initial defensive ward');
  assert.match(await ward.innerText(), /장막/u);
  const issued = new Set();
  for (const [kind, label, filename] of [
    ['recruit', /지원군|소환/u, '25-king-reinforcements'], ['smash', /강타/u, '26-king-smash'],
  ]) {
    const warning = await advanceUntil(page, (run) => run.bossWarning?.kind === kind,
      `the goblin king ${kind} telegraph`, 100);
    assert.ok(warning.bossWarning.remaining > 0, 'the telegraph is visible before its effect');
    assert.ok(['west', 'east'].includes(warning.bossWarning.lane));
    assert.match(await button(page, 'boss-warning').innerText(), label);
    if (kind === 'smash') {
      await tap(page, 'pause');
      await advance(page, 2_000);
      assert.equal((await state(page)).bossWarning?.remaining, warning.bossWarning.remaining);
      await tap(page, 'pause');
    }
    await capture(page, filename);
    const effect = await advanceUntil(page, (run) => run.effects.some((entry) => entry.kind === kind),
      `the goblin king ${kind} effect`, 100);
    assert.ok(effect.effects.some((entry) => entry.kind === kind));
    if (kind === 'recruit') {
      assert.ok(effect.battle.total > warning.battle.total, 'actual reinforcements enter the battle total');
    } else {
      await advance(page, 200);
      await capture(page, '26b-king-smash-impact');
    }
    issued.add(kind);
  }
  assert.deepEqual([...issued], ['recruit', 'smash']);
  await advanceUntil(page, ({ enemies }) => !enemies.find(({ id }) => id === king.id)?.guarded,
    'the mixed front line to break the goblin king ward', 100);
  assert.equal(await ward.isVisible(), false, 'the ward indicator clears after the front line engages');
}

async function assertCampaignVictory(page, art) {
  const final = await finishBattle(page);
  assert.equal(final.night, 24);
  assert.equal(final.phase, 'victory');
  assert.equal(final.history.length, 24);
  assert.ok(final.gateHp > 0);
  const result = await button(page, 'result').innerText();
  assert.match(result, /24밤/u);
  assert.match(result, /도깨비왕/u);
  const defeated = final.history.reduce((sum, report) => sum + report.defeated, 0);
  assert.equal(Number(await button(page, 'result-defeated').innerText()), defeated);
  await checkTouchTarget(page, 'continue-defense');
  assert.match(await button(page, 'continue-defense').innerText(), /25밤/u);
  for (const asset of ['archery.png', 'smithy.png', 'archer-idle.png', 'armored-idle.png', 'goblin-king-idle.png', 'standard-bearer-idle.png']) {
    assert.ok(art.has(asset), `${asset} is loaded during the campaign`);
  }
  await capture(page, '27-twenty-fourth-night');
  await load(page, { reload: true });
  await tap(page, 'continue');
  const restored = await state(page);
  assert.equal(restored.night, 24);
  assert.equal(restored.phase, 'victory');
  assert.deepEqual(restored.history, final.history);
  recordedCampaignVictory = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).state, saveKey);
}

async function assertFirstActVictory(page, art) {
  const final = await finishBattle(page);
  assert.equal(final.phase, 'victory');
  assert.equal(final.night, 12);
  assert.equal(final.history.length, 12);
  assert.ok(final.gateHp > 0);
  assert.match(await button(page, 'result').innerText(), /청솔 고을을 지켜냈습니다/u);
  assert.match(await button(page, 'result').innerText(), /12밤/u);
  await checkTouchTarget(page, 'continue-defense');
  assert.match(await button(page, 'continue-defense').innerText(), /13밤 준비/u);
  for (const asset of ['stonewall.png', 'workshop.png', 'spider-idle.png', 'effigy-idle.png', 'black-tiger-idle.png',
    'guardian-white-tiger.png', 'guardian-black-tortoise.png', 'spirit-white-tiger.png']) {
    assert.ok(art.has(asset), `${asset} must load in the endgame flow`);
  }
  await capture(page, '16-twelfth-night');
  await load(page, { reload: true });
  await tap(page, 'continue');
  const restored = await state(page);
  assert.equal(restored.phase, 'victory');
  assert.equal(restored.night, 12);
  assert.deepEqual(restored.history, final.history);
  recordedFirstAct = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).state, saveKey);
}

async function finishLateDefense(page, art) {
  await lateTrait(page, 'route-supply');
  await fortify(page, 7, 10, { checkCancel: true });
  await fortify(page, 17, 10);
  await checkSiegePlacement(page);
  await build(page, 'tower', 8, 11);
  await build(page, 'tower', 16, 11);

  for (let night = 7; night < 12; night++) {
    if (night === 8) await towerUpgrade(page, 'flame', 8, 11);
    if (night === 9) {
      await lateTrait(page, 'gate-ward');
      await towerUpgrade(page, 'exorcist', 16, 11);
    }
    if (night === 10) await build(page, 'workshop', 7, 9);
    if (night === 11) await lateTrait(page, 'mason-aid');
    await enterBattle(page);
    if (night === 7) {
      await advanceUntil(page, ({ enemies }) => enemies.some(({ kind }) => kind === 'spider') &&
        enemies.some(({ kind }) => kind === 'effigy'), 'the spider and the effigy on the battlefield', 100);
    }
    await summonWhenReady(page);
    if (night === 7) await capture(page, '14-guardian-summon');
    const finished = await finishBattle(page);
    assert.equal(finished.night, night + 1, `the defense survives night ${night}`);
    assert.equal(finished.phase, night === 8 || night === 10 ? 'trait' : 'day');
  }

  await enterBattle(page);
  await observeBlackTiger(page);
  await summonWhenReady(page);
  await assertFirstActVictory(page, art);
}

async function finishCampaign(page, art) {
  for (let night = 13; night <= 24; night++) {
    assert.equal((await state(page)).night, night);
    if ([15, 19, 23].includes(night)) {
      await campaignTrait(page, ['mason-mastery', 'guardian-breath', 'mountain-provisions', 'eagle-eye', 'temple-rite', 'flame-spread']);
      if (night === 19) {
        recordedSecondAct = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), saveKey);
        assert.equal(recordedSecondAct.checkpoint?.night, 19);
      }
    }
    if (night === 14) {
      await build(page, 'house', 12, 7);
      const archery = await build(page, 'archery', 13, 8);
      assert.ok(archery.troops.some(({ kind }) => kind === 'archer'));
    }
    if (night === 16) {
      await choose(page, 'build-menu', 'build-smithy');
      await tile(page, 12, 8);
      assert.equal((await state(page)).preview?.ok, true);
      assert.match(await button(page, 'placement-status').innerText(), /철갑\s*무사/u);
      await tap(page, 'build-confirm');
      await tap(page, 'troops-menu');
      const squadNames = await page.locator('button[data-testid^="troop-"]').allTextContents();
      assert.ok(squadNames.some((name) => /철갑\s*무사/u.test(name)), 'the smithy upgrades a barracks troop');
      assert.ok(squadNames.some((name) => /궁수/u.test(name)), 'the archery range has an archer');
      await capture(page, '20-campaign-army');
      await tap(page, 'close-panel');
    }
    if (night === 24) {
      await tap(page, 'troops-menu');
      const armored = page.locator('button[data-testid^="troop-"]').filter({ hasText: /철갑\s*무사/u }).first();
      const id = Number((await armored.getAttribute('data-testid')).replace('troop-', ''));
      await assign(page, id, 'east');
    }
    await enterBattle(page);
    if (night === 16) await advanceUntil(page, ({ enemies }) => enemies.some(({ kind }) => kind === 'standard-bearer'),
      'a standard bearer leading a late attack', 200);
    if (night === 24) {
      await observeGoblinKing(page);
      await assertCampaignVictory(page, art);
      return;
    }
    const finished = await finishBattle(page);
    assert.equal(finished.night, night + 1, `the defense survives night ${night}`);
    assert.equal(finished.phase, [14, 18, 22].includes(night) ? 'trait' : 'day');
  }
}

async function chooseExpeditionTrait(page) {
  const before = await state(page);
  if (before.phase !== 'trait') return;
  const choices = page.locator('button[data-testid^="trait-"]');
  const offers = await choices.evaluateAll((cards) => cards.map((card) => card.dataset.testid));
  assert.equal(offers.length, 3, `day ${before.night} has three defensive traits`);
  const preferred = ['trait-mason-mastery', 'trait-temple-rite', 'trait-mountain-provisions'];
  await tap(page, preferred.find((id) => offers.includes(id)) ?? offers[0]);
  const chosen = await state(page);
  assert.equal(chosen.phase, 'day');
  assert.equal(chosen.night, before.night);
}

async function prepareExpeditionDefense(page, night) {
  let current = await state(page);
  const gate = current.buildings.find(({ kind }) => kind === 'gate');
  if (current.gateHp < gate.maxHp && current.resources.wood >= gateRepairCost) await tile(page, gate.x, gate.y);
  while (await button(page, 'repair').isVisible() && await button(page, 'repair').isEnabled()) {
    await tap(page, 'repair');
    current = await state(page);
  }
  for (const x of [7, 17]) {
    if (buildPreview(current, 'palisade', x, 10).ok) current = await build(page, 'palisade', x, 10);
    const wall = current.buildings.find((entry) => entry.x === x && entry.y === 10);
    if (wall && canFortifyWall(current, wall.id)) {
      await fortify(page, x, 10);
      current = await state(page);
    }
  }
  const defense = [['tower', 8, 11], ['tower', 16, 11], ['barracks', 11, 8], ['workshop', 7, 9], ['workshop', 17, 9]];
  const upgrades = [['flame', 8, 11], ['exorcist', 16, 11]];
  if (night >= 85) {
    defense.push(['tower', 10, 12], ['tower', 11, 11], ['tower', 13, 11]);
    upgrades.push(['marksman', 11, 11], ['marksman', 13, 11]);
  }
  for (const [kind, x, y] of defense) {
    if (buildPreview(current, kind, x, y).ok) current = await build(page, kind, x, y);
  }
  for (const [branch, x, y] of upgrades) {
    const tower = current.buildings.find((building) => building.x === x && building.y === y);
    if (tower && canUpgradeTower(current, tower.id, branch)) {
      await towerUpgrade(page, branch, x, y);
      current = await state(page);
    }
  }
}

async function advanceExpeditionBattle(page, { summon = false } = {}) {
  if (!summon) return advanceUntil(page, ({ phase }) => phase !== 'battle' && phase !== 'evening', 'the end of the night', 8_000);
  for (let elapsed = 0; elapsed < 120_000; elapsed += 2_000) {
    const current = await state(page);
    if (current.phase !== 'battle' && current.phase !== 'evening') return current;
    if (canSummonGuardian(current) && current.enemies.filter(({ maxHp }) => maxHp < 300).length >= 7) {
      await tap(page, 'guardian-summon');
    }
    await advance(page, 2_000);
  }
  assert.fail(`Night ${(await state(page)).night} did not end within two simulated minutes.`);
}

async function inspectInnerCitadel(page, unlocked) {
  await choose(page, 'build-menu', 'build-tower');
  await tile(page, 10, 12);
  assert.equal((await state(page)).preview?.ok, unlocked, 'the reserved inner citadel tile opens at day 85');
  if (!unlocked) assert.match(await button(page, 'placement-status').innerText(), /85일차/u);
  await tap(page, 'build-cancel');
}

async function observeDragon(page) {
  const shown = await advanceUntil(page, ({ bossWarning }) => bossWarning?.kind === 'flight', 'the dragon flight warning', 150);
  assert.equal(shown.night, 96);
  assert.ok(shown.bossWarning.from && shown.bossWarning.from.x !== shown.bossWarning.x, 'the dragon warns across both approaches');
  const warning = button(page, 'boss-warning');
  assert.ok(await warning.isVisible(), 'the warning is drawn for the player');
  const firstWarning = await warning.innerText();
  assert.match(firstWarning, /흑룡 비행.*양쪽 공성로/u);
  await tap(page, 'pause');
  await advance(page, 2_000);
  assert.equal((await state(page)).bossWarning.remaining, shown.bossWarning.remaining, 'paused dragon warning retains the response window');
  await capture(page, '32-final-dragon-warning');
  await tap(page, 'pause');
  await advanceUntil(page, ({ bossWarning }) => bossWarning?.kind === 'landing', 'the dragon landing warning', 150);
  assert.match(await warning.innerText(), /흑룡 착지/u);
  await capture(page, '32b-final-dragon-landing');
}

async function finishExpedition(page, art) {
  for (const chapter of expeditionChapters) {
    const entered = await state(page);
    assert.equal(entered.night, chapter.first);
    assert.equal(entered.regionId, chapter.region);
    for (let night = chapter.first; night <= chapter.last; night++) {
      assert.equal((await state(page)).night, night);
      if ([25, 31, 96].includes(night)) {
        const slot = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), saveKey);
        assert.equal(slot.checkpoint?.night, night === 96 ? 91 : night);
        expeditionCheckpoints.set(night, slot);
      }
      await chooseExpeditionTrait(page);
      if (night === 48 || night === 50) {
        await tap(page, 'forecast-details');
        const forecast = await button(page, 'forecast-panel').innerText();
        assert.match(forecast, night === 48 ? /남쪽 여울 우회/u : /강풍.*\+35%/u);
        await capture(page, night === 48 ? '30a-ferry-alternate-forecast' : '30b-snow-wind-forecast');
        await tap(page, 'close-panel');
      }
      if (night === 73 || night === 85) await inspectInnerCitadel(page, night === 85);
      await prepareExpeditionDefense(page, night);
      await enterBattle(page);
      if (night === 48) {
        const approach = await advanceUntil(page, ({ enemies }) => enemies.some(({ lane, variant }) => lane === 'east' && variant === 1),
          'the forecast alternate ford to be used', 150);
        const raider = approach.enemies.find(({ lane, variant }) => lane === 'east' && variant === 1);
        assert.ok(raider.x > 22.5 && Math.abs(raider.y - 12) < 0.5, 'the raid starts on the mapped alternate ford');
      }
      if (night === chapter.last) {
        await advanceUntil(page, ({ enemies }) => enemies.some(({ kind }) => kind === chapter.boss), `the ${chapter.boss} boss`, 250);
        assert.ok(await button(page, 'boss-hud').isVisible(), `${chapter.boss} has a visible health indicator`);
        if (night === 96) await observeDragon(page);
      }
      const dawn = await advanceExpeditionBattle(page, { summon: night !== 96 });
      if (night === chapter.last) {
        assert.equal(dawn.phase, 'victory', `the ${chapter.region} defense wins night ${night}`);
        assert.equal(dawn.night, night);
        assert.ok(dawn.gateHp > 0);
      } else {
        assert.equal(dawn.night, night + 1, `the ${chapter.region} defense survives night ${night}`);
        assert.ok(dawn.phase === 'day' || dawn.phase === 'trait');
      }
    }
    if (chapter.last === 96) break;
    const completed = await state(page);
    await checkTouchTarget(page, 'continue-defense');
    await tap(page, 'continue-defense');
    const next = await state(page);
    assert.equal(next.night, chapter.last + 1);
    assert.equal(next.guardian, completed.guardian, 'regional transitions preserve the guardian contract');
    if (chapter.last === 84) {
      const footprint = ({ id, kind, x, y }) => ({ id, kind, x, y });
      assert.deepEqual(next.buildings.map(footprint), completed.buildings.map(footprint), 'the citadel keeps its outer defenses');
      await capture(page, '31-citadel-inner-gate');
    }
  }
  const final = await state(page);
  assert.equal(final.phase, 'victory');
  assert.equal(final.night, 96);
  assert.equal(final.history.length, 96);
  const result = await button(page, 'result').innerText();
  assert.match(result, /96밤/u);
  assert.match(result, /흑룡/u);
  assert.equal(await page.locator('.beacons .lit').count(), 6, 'the final result shows all six lit beacons');
  await checkTouchTarget(page, 'continue-defense');
  assert.match(await button(page, 'continue-defense').innerText(), /97밤/u, 'defeating the dragon opens the next chapter');
  await capture(page, '33-ninety-sixth-night');
  for (const asset of new Set([...expeditionChapters.flatMap(({ region, boss }) => [`tile-${region}.png`, `${boss}-idle.png`]),
    'soul-stone.png', 'expedition-medal.png'])) {
    assert.ok(art.has(asset), `${asset} loads during the expedition`);
  }
  await load(page, { reload: true });
  await tap(page, 'continue');
  const restored = await state(page);
  assert.equal(restored.night, 96);
  assert.equal(restored.phase, 'victory');
  assert.deepEqual(restored.history, final.history);
}

async function retryExpedition(page, battleNight, checkpointNight, region, screenshot) {
  const source = expeditionCheckpoints.get(battleNight);
  assert.ok(source, `the expedition records a real night-${battleNight} save`);
  const slot = structuredClone(source);
  const checkpoint = slot.checkpoint;
  assert.equal(checkpoint.night, checkpointNight);
  weakenArmy(slot.state);
  await installSave(page, slot);
  await load(page);
  await tap(page, 'continue');
  await chooseExpeditionTrait(page);
  await enterBattle(page);
  const defeat = await advanceExpeditionBattle(page);
  assert.equal(defeat.phase, 'defeat');
  assert.equal(defeat.night, battleNight);
  await checkTouchTarget(page, 'retry');
  assert.match(await button(page, 'retry').innerText(), new RegExp(`${checkpointNight}일차`, 'u'));
  await tap(page, 'retry');
  const restored = await state(page);
  assert.equal(restored.regionId, region);
  assert.equal(restored.night, checkpointNight);
  assert.equal(restored.phase, checkpoint.phase);
  assert.deepEqual(restored.resources, checkpoint.resources);
  assert.deepEqual(restored.history, checkpoint.history);
  assert.deepEqual(restored.buildings, checkpoint.buildings);
  if (screenshot) await capture(page, screenshot);
}

async function enterBattle(page) {
  await tap(page, 'night-start');
  assert.equal(await page.locator('#notice').isVisible(), false, 'construction notices clear as the evening begins');
  return advanceUntil(page, ({ phase }) => phase === 'battle', 'automatic battle');
}

async function finishBattle(page) {
  return advanceUntil(page, ({ phase }) => phase !== 'battle' && phase !== 'evening', 'morning or result');
}

async function dragAndPinch(page) {
  const camera = () => state(page).then((current) => current.camera);
  const center = await page.evaluate(() => {
    const x = Math.round(innerWidth * 0.52);
    const y = Math.round(innerHeight * 0.52);
    return { x, y };
  });
  const before = await state(page);
  const start = [{ ...center, id: 1 }];
  const slide = [{ x: center.x + 54, y: center.y - 20, id: 1 }];
  const pair = [
    { x: center.x - 32, y: center.y + 8, id: 2 },
    { x: center.x + 32, y: center.y - 8, id: 3 },
  ];
  const spread = [
    { x: center.x - 53, y: center.y + 12, id: 2 },
    { x: center.x + 53, y: center.y - 12, id: 3 },
  ];
  const cdp = await page.context().newCDPSession(page);
  async function gesture(from, to) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: from });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: to });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  try {
    await gesture(start, slide);
    const dragged = await camera();
    assert.ok(dragged.x !== before.camera.x || dragged.y !== before.camera.y, 'one-finger drag pans the camera');
    await gesture(slide, start);
    await gesture(pair, spread);
    const zoomed = await camera();
    assert.ok(zoomed.zoom > dragged.zoom, 'two-finger pinch zooms the camera');
    await gesture(spread, pair);
  } finally {
    await cdp.detach();
  }
  const after = await state(page);
  assert.deepEqual(after.preview, before.preview, 'drag and pinch must not produce a placement preview');
  assert.deepEqual(after.buildings, before.buildings, 'drag and pinch must not build');
  assert.deepEqual(after.resources, before.resources);
}

async function inMobile(label, viewport, scenario) {
  const deviceName = browserName === 'webkit' ? 'iPhone 13' : 'Pixel 7';
  const { defaultBrowserType: _deviceBrowser, ...device } = devices[deviceName];
  const context = await browser.newContext({ ...device, viewport, screen: viewport, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.setDefaultTimeout(5_000);
  const errors = [];
  const art = new Set();
  const sameOrigin = new URL(address).origin;
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('requestfailed', (request) => {
    const reason = request.failure()?.errorText;
    if (reason !== 'net::ERR_ABORTED' && new URL(request.url()).origin === sameOrigin) {
      errors.push(`${request.url()} ${reason}`);
    }
  });
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (url.origin !== sameOrigin || url.pathname.startsWith('/@vite')) return;
    if (response.status() >= 400) errors.push(`${response.status()} ${url.pathname}`);
    if (response.status() < 400 && /^\/(?:art|fonts)\//u.test(url.pathname)) art.add(url.pathname.split('/').at(-1));
  });
  try {
    await scenario(page, art);
    assert.deepEqual(errors, [], 'no uncaught client errors or failed app assets');
    console.log(`PASS ${browserName}: ${label}`);
  } catch (error) {
    console.error(`${label}: ${error.message}`);
    if (errors.length) console.error(errors.join('\n'));
    try { await capture(page, 'failure'); } catch { /* Preserve original error. */ }
    throw error;
  } finally {
    await context.close();
  }
}

try {
  await inMobile('844×390 touch build, saved run, and defense through the twelfth night', wide, async (page, art) => {
    await load(page);
    await page.waitForFunction(() => !document.querySelector('[data-testid="start"]')?.disabled);
    await checkTouchTarget(page, 'start');
    await checkMapleStoryHeading(page, 'h1');
    assert.ok(art.has('Maplestory-Bold.ttf'), 'the heading loads the local MapleStory font file');
    await capture(page, '01-title');
    await tap(page, 'start');
    await checkTouchTarget(page, 'build-menu');
    await checkTouchTarget(page, 'night-start');
    await checkHelpBubble(page);
    await capture(page, '02-day');
    assert.ok(art.has('help-frame.png') && art.has('help-tail.png'), 'the first help bubble loads both of its image assets');
    const initial = await state(page);
    assert.equal(initial.phase, 'day');
    assert.equal(initial.night, 1);
    assert.deepEqual(initial.resources, { grain: 3, wood: 32, coin: 12 });

    await choose(page, 'build-menu', 'build-farm');
    if (browserName === 'chromium') await dragAndPinch(page);
    await tile(page, 7, 10);
    const invalid = await state(page);
    assert.equal(invalid.preview?.ok, false, 'farm cannot occupy the invasion path');
    assert.equal(await button(page, 'build-confirm').isDisabled(), true);
    assert.deepEqual(invalid.resources, initial.resources);
    await tap(page, 'build-cancel');

    await build(page, 'farm', 9, 12);
    await choose(page, 'build-menu', 'build-well');
    await tile(page, 9, 13);
    const adjacency = await state(page);
    assert.equal(adjacency.preview?.ok, true);
    assert.match(await button(page, 'placement-status').innerText(), /\+6/u, 'the next harvest is shown before buying');
    assert.match(await button(page, 'placement-cost').innerText(), /\b5\b/u, 'the 5 wood cost is shown before buying');
    await capture(page, '03-adjacency-preview');
    await checkTouchTarget(page, 'build-confirm');
    await tap(page, 'build-confirm');
    const established = await build(page, 'barracks', 11, 8);
    assert.deepEqual(established.resources, { grain: 3, wood: 9, coin: 8 });

    const reserve = established.troops.find((troop) => troop.lane === 'east');
    assert.ok(reserve, 'the barracks supplies an initial east reserve');
    await assign(page, reserve.id, 'west', [8, 9]);

    await load(page, { reload: true });
    await tap(page, 'continue');
    const continued = await state(page);
    assert.deepEqual(continued.resources, established.resources);
    assert.deepEqual(continued.buildings, established.buildings);

    await enterBattle(page);
    await checkTouchTarget(page, 'pause');
    await tap(page, 'pause');
    const paused = await state(page);
    assert.equal(paused.paused, true);
    await advance(page, 1_000);
    assert.equal((await state(page)).battle.elapsed, paused.battle.elapsed);
    await tap(page, 'speed');
    assert.equal((await state(page)).speed, 2);
    await tap(page, 'pause');
    await advance(page, 500);
    assert.ok((await state(page)).battle.elapsed >= paused.battle.elapsed + 1_000, '2× speed affects simulation');
    await tap(page, 'speed');
    assert.equal((await state(page)).speed, 3);
    await tap(page, 'speed');
    assert.equal((await state(page)).speed, 1);

    await page.setViewportSize({ width: wide.height, height: wide.width });
    await button(page, 'orientation-hint').waitFor({ state: 'visible' });
    const portrait = await state(page);
    await advance(page, 1_000);
    assert.equal((await state(page)).battle.elapsed, portrait.battle.elapsed);
    await page.setViewportSize(wide);
    await button(page, 'orientation-hint').waitFor({ state: 'hidden' });
    assert.equal((await state(page)).paused, true, 'rotation leaves play paused');
    await tap(page, 'pause');

    await advanceUntil(page, ({ enemies, battle }) => battle.defeated > 0 &&
      enemies.some((enemy) => enemy.x >= 6 && enemy.y === 10), 'visible combat at the west approach');
    await capture(page, '04-combat');
    const activeBattle = await state(page);
    await load(page, { reload: true });
    await tap(page, 'continue');
    const resumedBattle = await state(page);
    assert.equal(resumedBattle.night, 1);
    assert.ok(['evening', 'battle'].includes(resumedBattle.phase));
    assert.deepEqual(resumedBattle.resources, continued.resources);
    assert.equal(resumedBattle.enemies.length, 0);
    assert.ok(resumedBattle.battle.elapsed < activeBattle.battle.elapsed, 'reload restores the evening checkpoint');
    if (resumedBattle.paused) await tap(page, 'pause');

    const dawn = await finishBattle(page);
    assert.equal(dawn.phase, 'day');
    assert.equal(dawn.night, 2);
    assert.equal(dawn.history.length, 1);
    assert.equal(dawn.history[0].earned.grain, 8, 'watered field adds six grain before reinforcement');
    await build(page, 'tower', 7, 8);

    await enterBattle(page);
    const choice = await finishBattle(page);
    assert.equal(choice.phase, 'trait');
    assert.equal(choice.history.length, 2);
    await capture(page, '05-trait');
    await load(page, { reload: true });
    await tap(page, 'continue');
    const restoredChoice = await state(page);
    assert.equal(restoredChoice.phase, 'trait');
    assert.deepEqual(restoredChoice.resources, choice.resources);
    assert.deepEqual(restoredChoice.history, choice.history);
    await tap(page, 'trait-stronghold');
    const chosen = await state(page);
    assert.equal(chosen.phase, 'day');
    assert.equal(chosen.night, 3);
    assert.equal(chosen.selectedTrait, 'stronghold');
    await load(page, { reload: true });
    await tap(page, 'continue');
    assert.deepEqual((await state(page)).resources, chosen.resources);
    assert.equal((await state(page)).selectedTrait, 'stronghold');
    for (const [index, troop] of chosen.troops.entries()) {
      await assign(page, troop.id, index === 0 ? 'west' : 'east');
    }
    await build(page, 'palisade', 7, 10);
    await build(page, 'palisade', 17, 10);

    await enterBattle(page);
    const victory = await finishBattle(page);
    assert.equal(victory.phase, 'victory');
    assert.ok(victory.gateHp > 0);
    assert.match(await button(page, 'result').innerText(), /청솔 고을을 지켜냈습니다/u);
    await checkMapleStoryHeading(page, '[data-testid="result"] h2');
    await checkTouchTarget(page, 'retry');
    await capture(page, '06-victory');
    for (const asset of ['landscape.webp', 'gate.png', 'farm.png', 'tower.png', 'btn-jade.png', 'panel.png', 'stronghold.png']) {
      assert.ok(art.has(asset), `${asset} must load in a normal gameplay flow`);
    }
    await load(page, { reload: true });
    assert.match(await button(page, 'continue').innerText(), /지난 결과/u);
    await tap(page, 'continue');
    const savedVictory = await state(page);
    assert.equal(savedVictory.phase, 'victory');
    assert.deepEqual(savedVictory.history, victory.history);

    await checkTouchTarget(page, 'continue-defense');
    await tap(page, 'continue-defense');
    const fourthDay = await state(page);
    assert.equal(fourthDay.night, 4);
    assert.equal(fourthDay.phase, 'day');
    assert.deepEqual(fourthDay.history.slice(0, 2), victory.history.slice(0, 2));
    assert.equal(fourthDay.history.length, 3, 'the third night has exactly one settled record');
    assert.deepEqual(fourthDay.buildings.map(({ id }) => id), victory.buildings.map(({ id }) => id));
    const settlement = fourthDay.history[2];
    assert.equal(settlement.night, 3);
    assert.ok(settlement.earned.wood > 0, 'continuation settles the third night production');
    assert.equal(fourthDay.resources.wood, victory.resources.wood + settlement.earned.wood);
    assert.equal(fourthDay.resources.grain, victory.resources.grain + settlement.earned.grain - settlement.spentGrain);
    await load(page, { reload: true });
    await tap(page, 'continue');
    assert.deepEqual((await state(page)).resources, fourthDay.resources, 'a restored fourth day never repeats settlement');

    await tile(page, 7, 8);
    await checkTouchTarget(page, 'tower-upgrade');
    await tap(page, 'tower-upgrade');
    await page.setViewportSize(small);
    for (const branch of ['flame', 'marksman', 'exorcist']) await checkTouchTarget(page, `upgrade-${branch}`);
    await tap(page, 'upgrade-marksman');
    await checkTouchTarget(page, 'upgrade-confirm');
    await checkTouchTarget(page, 'upgrade-cancel');
    const previewMarksman = await state(page);
    assert.deepEqual(previewMarksman.resources, fourthDay.resources, 'previewing an upgrade does not spend resources');
    assert.equal(previewMarksman.buildings.find(({ kind }) => kind === 'tower').branch ?? null, null);
    await tap(page, 'upgrade-cancel');
    await page.setViewportSize(wide);
    assert.deepEqual((await state(page)).resources, fourthDay.resources, 'cancelling an upgrade does not spend resources');
    if (!await button(page, 'tower-upgrade').isVisible()) await tile(page, 7, 8);
    await tap(page, 'tower-upgrade');
    await tap(page, 'upgrade-flame');
    await capture(page, '09-upgrade');
    await tap(page, 'upgrade-confirm');
    const upgraded = await state(page);
    assert.equal(upgraded.buildings.find(({ kind }) => kind === 'tower').branch, 'flame');
    assert.equal(upgraded.resources.wood, fourthDay.resources.wood - 9);
    assert.equal(upgraded.resources.coin, fourthDay.resources.coin - 5);
    await load(page, { reload: true });
    await tap(page, 'continue');
    assert.equal((await state(page)).buildings.find(({ kind }) => kind === 'tower').branch, 'flame');
    assert.deepEqual((await state(page)).resources, upgraded.resources, 'restoring an upgraded tower never charges the price twice');

    await build(page, 'tower', 17, 8);
    await enterBattle(page);
    await advanceUntil(page, ({ enemies }) => enemies.some(({ kind }) => kind === 'goblin'), 'a goblin in the fourth night');
    const fourthResult = await finishBattle(page);
    assert.equal(fourthResult.phase, 'trait');
    assert.equal(fourthResult.night, 5);
    assert.equal(fourthResult.history.length, 4);
    for (const trait of ['resupply', 'rampart', 'sentries']) await checkTouchTarget(page, `trait-${trait}`);
    await tap(page, 'trait-resupply');
    const fifthDay = await state(page);
    assert.equal(fifthDay.laterTrait, 'resupply');
    assert.equal(fifthDay.resources.wood, fourthResult.resources.wood + 10);
    assert.equal(fifthDay.resources.coin, fourthResult.resources.coin + 6);
    await load(page, { reload: true });
    await tap(page, 'continue');
    assert.deepEqual((await state(page)).resources, fifthDay.resources, 'restoring a fifth-day trait does not grant its bonus again');

    await tile(page, 17, 8);
    await tap(page, 'tower-upgrade');
    await tap(page, 'upgrade-exorcist');
    await tap(page, 'upgrade-confirm');
    assert.equal((await state(page)).buildings.find(({ x, y }) => x === 17 && y === 8).branch, 'exorcist');
    await build(page, 'palisade', 17, 10);
    await enterBattle(page);
    await advanceUntil(page, ({ enemies }) => enemies.some(({ kind }) => kind === 'specter'), 'a specter in the fifth night');
    await advanceUntil(page, ({ effects }) => effects.some(({ kind, figure }) => kind === 'fall' && figure === 'specter') &&
      effects.some(({ kind, branch }) => kind === 'arrow' && branch === 'exorcist'), 'exorcist fire defeating a specter', 100);
    await capture(page, '10-frontier-combat');
    const fifthResult = await finishBattle(page);
    assert.equal(fifthResult.phase, 'day');
    assert.equal(fifthResult.night, 6);

    await enterBattle(page);
    const sixthResult = await finishBattle(page);
    assert.equal(sixthResult.phase, 'victory');
    assert.equal(sixthResult.night, 6);
    assert.equal(sixthResult.history.length, 6);
    assert.ok(sixthResult.gateHp > 0);
    assert.match(await button(page, 'result').innerText(), /청솔 고을을 지켜냈습니다/u);
    for (const asset of [
      'tower-flame.png', 'tower-marksman.png', 'tower-exorcist.png', 'goblin-idle.png', 'specter-idle.png',
      'resupply.png', 'rampart.png', 'sentries.png',
    ]) {
      assert.ok(art.has(asset), `${asset} must load during the extended defense`);
    }
    await capture(page, '11-sixth-night');
    await openGuardianCheckpoint(page, sixthResult);
    await finishLateDefense(page, art);
  });

  await inMobile('568×320 layout, defeat, and one-touch retry', small, async (page) => {
    await load(page);
    await tap(page, 'start');
    await checkTouchTarget(page, 'build-menu');
    await checkTouchTarget(page, 'night-start');
    await checkHelpBubble(page);
    await capture(page, '07-small-layout');
    const smallBuild = await build(page, 'farm', 9, 12);
    assert.equal(smallBuild.resources.wood, 24);
    await build(page, 'tower', 7, 8);
    for (let night = 1; night <= 3; night++) {
      await enterBattle(page);
      const current = await finishBattle(page);
      if (current.phase === 'defeat') break;
      if (current.phase === 'trait') await tap(page, 'trait-harvest');
    }
    const defeat = await state(page);
    assert.equal(defeat.phase, 'defeat');
    assert.equal(defeat.gateHp, 0);
    assert.ok(defeat.report?.defeated > 0, 'the loss must include some kills in its final battle');
    const expectedDefeated = defeat.history.reduce((sum, report) => sum + report.defeated, 0) + defeat.report.defeated;
    assert.equal(Number(await button(page, 'result-defeated').innerText()), expectedDefeated);
    assert.match(await button(page, 'result').innerText(), /성문이 무너졌습니다/u);
    await capture(page, '08-defeat');
    await load(page, { reload: true });
    assert.match(await button(page, 'continue').innerText(), /지난 결과/u);
    await tap(page, 'continue');
    assert.equal((await state(page)).phase, 'defeat');
    assert.equal(Number(await button(page, 'result-defeated').innerText()), expectedDefeated);
    await checkTouchTarget(page, 'retry');
    await tap(page, 'retry');
    const retry = await state(page);
    assert.equal(retry.phase, 'day');
    assert.equal(retry.night, 1);
    assert.equal(retry.history.length, 0);
    assert.deepEqual(retry.resources, { grain: 3, wood: 32, coin: 12 });
  });

  await inMobile('568×320 legacy victory, second-act defeat, and checkpoint retry', small, async (page) => {
    const weak = weakenArmy(structuredClone(await previousBuildVictory()));
    const checkpoint = await openImportedVictory(page, weak);
    assert.ok(checkpoint.gateHp >= 60 && checkpoint.resources.wood >= 12, 'a weak victory receives recovery support');
    assert.ok(checkpoint.report?.support?.wood > 0 && checkpoint.report?.support?.gateHp > 0);
    await tap(page, 'report');
    assert.match(await page.locator('.report-panel').innerText(), /지원/u);
    await tap(page, 'close-panel');

    await checkTouchTarget(page, 'forecast-details');
    await tap(page, 'forecast-details');
    assert.match(await button(page, 'forecast-panel').innerText(), /서쪽/u);
    assert.match(await button(page, 'forecast-panel').innerText(), /동쪽/u);
    await capture(page, '17-forecast-small');
    await tap(page, 'close-panel');

    await enterBattle(page);
    const firstWave = await advanceUntil(page, ({ enemies }) => enemies.length > 0, 'the forecast first arrival', 100);
    assert.equal(firstWave.enemies[0].lane, 'west', 'the first attack arrives from the forecast direction');
    const defeat = await finishBattle(page);
    assert.equal(defeat.phase, 'defeat');
    assert.equal(defeat.night, 13);
    await checkTouchTarget(page, 'retry');
    await capture(page, '18-second-act-defeat');
    await load(page, { reload: true });
    await tap(page, 'continue');
    await tap(page, 'retry');
    const retried = await state(page);
    assert.equal(retried.phase, 'day');
    assert.equal(retried.night, 13);
    assert.equal(retried.gateHp, checkpoint.gateHp);
    assert.deepEqual(retried.resources, checkpoint.resources, 'retry restores the settled recovery package rather than granting it twice');
    assert.deepEqual(retried.history, checkpoint.history);
    await load(page, { reload: true });
    await tap(page, 'continue');
    assert.deepEqual((await state(page)).resources, checkpoint.resources);
  });

  await inMobile('844×390 legacy victory, new troops, and defense through the twenty-fourth night', wide, async (page, art) => {
    await openImportedVictory(page, await previousBuildVictory());
    await checkTouchTarget(page, 'forecast-details');
    await tap(page, 'forecast-details');
    await capture(page, '19-campaign-forecast');
    await tap(page, 'close-panel');
    await finishCampaign(page, art);
  });

  await inMobile('later defeat returns to the nineteenth-night trait checkpoint', small, async (page) => {
    assert.ok(recordedSecondAct, 'the completed campaign records the real nineteenth-night checkpoint');
    const slot = structuredClone(recordedSecondAct);
    const checkpoint = slot.checkpoint;
    assert.equal(checkpoint.night, 19);
    assert.equal(checkpoint.phase, 'trait');
    weakenArmy(slot.state);
    await installSave(page, slot);
    await load(page);
    await tap(page, 'continue');
    await enterBattle(page);
    const defeat = await finishBattle(page);
    assert.equal(defeat.phase, 'defeat');
    assert.equal(defeat.night, 19);
    await tap(page, 'retry');
    const restored = await state(page);
    assert.equal(restored.night, 19);
    assert.equal(restored.phase, 'trait');
    assert.deepEqual(restored.resources, checkpoint.resources);
    assert.deepEqual(restored.history, checkpoint.history);
    assert.deepEqual(restored.buildings, checkpoint.buildings);
    await capture(page, '28-nineteenth-night-retry');
  });

  await inMobile('844×390 legacy twenty-fourth-night victory and expedition through night 96', wide, async (page, art) => {
    await openValley(page, await previousCampaignVictory());
    await finishExpedition(page, art);
  });

  await inMobile('568×320 valley defeat restores the six-night checkpoint', small, async (page) => {
    await retryExpedition(page, 31, 31, 'valley', '34-valley-checkpoint-retry');
  });

  await inMobile('568×320 valley defeat restores the opening checkpoint', small, async (page) => {
    await retryExpedition(page, 25, 25, 'valley');
  });

  await inMobile('568×320 final defeat restores the ninety-first-night checkpoint', small, async (page) => {
    await retryExpedition(page, 96, 91, 'citadel', '35-citadel-checkpoint-retry');
  });

  await inMobile('normal build advances live battle without the time hook', wide, async (page) => {
    await load(page, { deterministic: false });
    await tap(page, 'start');
    await tap(page, 'night-start');
    await page.waitForFunction(() => {
      const current = JSON.parse(window.render_game_to_text());
      return current.phase === 'battle' && current.battle.elapsed > 0;
    });
  });
} finally {
  await browser.close();
}
