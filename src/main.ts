import './style.css';
import {
  BUILDINGS, DEFENSE_POINTS, ENEMIES, GATE, GUARDIANS, HEIGHT, TOWER_BRANCHES, TROOPS, WIDTH, advance, assignTroop,
  build, buildPreview, canContinueDefense, canFortifyWall, canSummonGuardian, canUpgradeTower, chooseGuardian,
  chapterNight, chooseTrait, continueDefense, forecast, forecastEnemies, forecastWaves, fortifyWall, gateRepairAmount, gateRepairCost,
  blackDragonNight, guardianMaxCharge, isExpeditionCheckpoint, maxNight, midpointNight, newGame, nightGoal, openingNights, population, production, secondChapterNight,
  repairGate, startNight, stoneWallBonus, stoneWallCost, summonGuardian, towerRange, traitsFor, troopKind, upgradeTower, windSheltered,
} from './model.ts';
import type { Building, BuildKind, EnemyKind, GameState, GuardianId, Lane, Point, Resources, TowerBranch, TraitId } from './model.ts';
import { expeditionBoss, expeditionRegion, expeditionRockfalls, expeditionSieges, expeditionWind } from './expedition.ts';
import { redCliffBridgeNight, redCliffLastNight, redCliffWardenNight } from './red-cliff.ts';
import { VillageWorld } from './world.ts';
import type { Placement } from './world.ts';
import { illustrated128SpriteURL, illustrated128Style } from './illustrated-128.ts';

const find = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const gameElement = find('game');
const hud = find('hud');
const battleEvents = find('battle-events');
const commands = find('commands');
const context = find('context');
const overlay = find('overlay');
const mapLabels = find('map-labels');
const notice = find('notice');
const orientation = find('orientation');
const landscape = matchMedia('(orientation: landscape)');
const isTest = new URLSearchParams(location.search).has('test');
const saveKey = 'cheongsol-prototype-v1';
const lanes = ['west', 'east'] as const;
const homeRegion = { id: 'cheongsol', name: '청솔 고을', lanes: { west: '서쪽 고개', east: '동쪽 숲길' } };
const regionAt = (night: number) => expeditionRegion(night) ?? homeRegion;
const warningArt = { recruit: 'boss-banner', smash: 'boss-smash', warden: 'boss-smash', flood: 'boss-paw',
  charge: 'danger', ward: 'spirit-gauge', siege: 'boss-smash', flight: 'danger', landing: 'boss-paw', rockfall: 'rockfall', 'giant-smash': 'boss-smash' };
const warningNames = { recruit: '군기 소환', smash: '지면 강타', warden: '수문장 충격', flood: '이무기 물살',
  charge: '산귀의 돌진', ward: '봉혼 방어막', siege: '공성 충격', flight: '흑룡 비행 공격', landing: '흑룡 착지 강타', rockfall: '낙석', 'giant-smash': '적석 거인 강타' };
const regionalHints: Record<string, string> = {
  valley: '좁은 고개에는 범위 공격을, 짧은 숲길에는 빠른 편제를 배치하세요.',
  ferry: '침공 예보에서 나루와 여울을 확인하세요. 후속 무리는 다른 여울로 건널 수 있습니다.',
  snow: '강풍 속 망루와 궁수는 사격이 느려집니다. 목책이나 석성에서 두 칸 안에 두면 바람을 피할 수 있습니다.',
  spirits: '봉혼석은 근처 원혼에게 방어막을 줍니다. 퇴마와 사찰을 활용하세요.',
  citadel: '공성 표식 근처에 시설을 몰아 짓지 않도록 침공 예보를 확인하세요.',
  'red-cliff': '서쪽 비탈은 길고 동쪽 골짜기는 짧습니다. 낙석 표식 밖에서 두 길을 지키세요.',
};
const regionEndings = [24, 36, 48, 60, 72, 96];
const resources = { grain: '곡식', wood: '목재', coin: '재화' };
const buildKinds = ['farm', 'well', 'barracks', 'tower', 'palisade', 'sawmill', 'house'] as const;
const frontierBuildKinds = ['market', 'shrine', 'temple', 'workshop'] as const;
const campaignBuildKinds = ['archery', 'smithy'] as const;
const allBuildKinds: readonly BuildKind[] = [...buildKinds, ...frontierBuildKinds, ...campaignBuildKinds];
const towerBranches = Object.keys(TOWER_BRANCHES) as TowerBranch[];
const guardians = Object.keys(GUARDIANS) as GuardianId[];
const art = (name: string) => (usesIllustratedStage(game?.night) && illustrated128SpriteURL(name)) || `${import.meta.env.BASE_URL}art/${name}.png`;
const icon = (name: string, classes = '') => `<img class="icon ${classes}" src="${art(name)}" alt="" draggable="false">`;

let game: GameState | null = null;
let retryCheckpoint: GameState | null = null;
let ready = false;
let loadError = '';
let buildKind: BuildKind | null = null;
let placement: Placement | null = null;
let selectedBuilding: number | null = null;
let branchChoice: TowerBranch | null = null;
let selectedTroop: number | null = null;
let options: Point[] = [];
let panel: 'build' | 'troops' | 'assign' | 'report' | 'upgrade' | 'fortify' | 'forecast' | null = null;
let storageError = false;
let noticeTimeout = 0;
let battleAudio: AudioContext | undefined;
let warningBossId: number | undefined;

function usesIllustratedStage(night?: number) {
  return night === redCliffLastNight && world.illustrationsStatus === 'ready';
}

function loadingIllustratedStage(night: number) {
  const status = world.illustrationsStatus;
  return night === redCliffLastNight && (status === 'idle' || status === 'loading');
}

function validSave(state?: GameState): state is GameState {
  return !!state && ['day', 'guardian', 'trait', 'evening', 'victory', 'defeat'].includes(state.phase)
    && Number.isInteger(state.night) && state.night >= 1 && state.night <= maxNight
    && Array.isArray(state.buildings) && state.buildings.some((building) => building?.kind === 'gate')
    && Array.isArray(state.troops) && Array.isArray(state.history) && Array.isArray(state.enemies)
    && Array.isArray(state.effects) && Array.isArray(state.spawns) && !!state.battle
    && Object.keys(resources).every((resource) => Number.isFinite(state.resources?.[resource as keyof Resources]));
}

function isRetryCheckpoint(state: GameState) {
  return (state.night === 13 && state.phase === 'day') || (state.night === 19 && state.phase === 'trait')
    || (isExpeditionCheckpoint(state.night) && (state.phase === 'day' || state.phase === 'trait'));
}

function getSave(): { state: GameState; checkpoint: GameState | null } | null {
  try {
    const saved = JSON.parse(localStorage.getItem(saveKey) ?? 'null');
    if (saved?.version !== 1 || !validSave(saved.state)) return null;
    const checkpoint = saved.checkpoint as GameState | undefined;
    const retry = validSave(checkpoint) && checkpoint.seed === saved.state.seed && checkpoint.night <= saved.state.night
      && isRetryCheckpoint(checkpoint);
    return { state: saved.state, checkpoint: retry ? checkpoint : null };
  } catch { return null; }
}

function save() {
  if (!game) return;
  try {
    localStorage.setItem(saveKey, JSON.stringify({ version: 1, state: game, checkpoint: retryCheckpoint }));
    storageError = false;
  } catch {
    if (!storageError) showNotice('진행을 저장할 수 없습니다. 이 탭에서 계속 플레이할 수 있습니다.');
    storageError = true;
  }
}

function recordRetryCheckpoint(state: GameState) {
  if (isRetryCheckpoint(state)) {
    retryCheckpoint = structuredClone(state);
  }
}

function button(id: string, text: string, mode: 'jade' | 'wood' = 'wood', image = '', disabled = false) {
  return `<button type="button" class="game-button ${mode}" data-action="${id}" data-testid="${id}" ${disabled ? 'disabled' : ''}>${image ? icon(image) : ''}<span>${text}</span></button>`;
}

function chip(image: string, value: number, label: string, extra = '') {
  return `<span class="resource plaque" aria-label="${label} ${value}" title="${label}">${icon(image)}<b>${value}</b>${extra}</span>`;
}

function costs(cost: Partial<Resources>) {
  return Object.entries(cost).map(([resource, amount]) =>
    `<span title="${resources[resource as keyof Resources]}" aria-label="${resources[resource as keyof Resources]} ${amount}">${icon(resource)}${amount}</span>`).join('');
}

function helpBubble(text: string) {
  return `<aside class="help-bubble" data-testid="help-bubble"><span>${text}</span>
    <img class="help-tail" src="${art('help-tail')}" alt="" draggable="false"></aside>`;
}

function setRegion(element: HTMLElement, html: string) {
  element.hidden = !html;
  element.innerHTML = html;
}

function activeBattle() { return game?.phase === 'evening' || game?.phase === 'battle'; }

function gate() { return game?.buildings.find(({ kind }) => kind === 'gate'); }

function enableBattleAudio() {
  if (isTest || typeof AudioContext === 'undefined') return;
  try {
    battleAudio ??= new AudioContext();
    if (battleAudio.state === 'suspended') void battleAudio.resume().catch(() => {});
  } catch { /* Visual warnings remain available when audio is unavailable. */ }
}

function playPounceCue() {
  if (!battleAudio || battleAudio.state !== 'running') return;
  const now = battleAudio.currentTime;
  const gain = battleAudio.createGain();
  const roar = battleAudio.createOscillator();
  roar.type = 'triangle';
  roar.frequency.setValueAtTime(116, now);
  roar.frequency.exponentialRampToValueAtTime(43, now + 0.51);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(0.15, now + 0.07);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.56);
  roar.connect(gain).connect(battleAudio.destination);
  roar.onended = () => { roar.disconnect(); gain.disconnect(); };
  roar.start(now);
  roar.stop(now + 0.57);
}

function clearInteraction() {
  panel = null;
  buildKind = null;
  placement = null;
  selectedBuilding = null;
  branchChoice = null;
  selectedTroop = null;
  options = [];
}

function start(state = newGame(isTest ? 7 : undefined)) {
  game = state;
  game.paused = false;
  if (!landscape.matches && activeBattle()) game.paused = true;
  clearInteraction();
  clearNotice();
  world.reset();
  if (game.phase === 'day' && game.night === 1 && game.buildings.length === 2) save();
  render();
}

function showNotice(text: string) {
  clearNotice();
  notice.textContent = text;
  notice.hidden = false;
  noticeTimeout = window.setTimeout(() => { notice.hidden = true; }, 2300);
}

function clearNotice() {
  clearTimeout(noticeTimeout);
  notice.hidden = true;
}

function renderTitle() {
  const saved = getSave()?.state;
  const finished = saved?.phase === 'victory' || saved?.phase === 'defeat';
  overlay.innerHTML = `<section class="title-screen${saved ? regionBackdropClass(saved.night) : ''}">
    <div class="title-content">
      <p class="title-place">${saved ? regionAt(saved.night).name : homeRegion.name}</p>
      <h1>산성<span>천 개의 밤</span></h1>
      <p class="title-intro">${saved ? `${regionAt(saved.night).name} · ${saved.night}밤` : '낮에 고을을 짓고, 산성의 봉수를 되찾으세요.'}</p>
      <div class="title-actions">
        ${button('start', '새 게임', 'jade', 'moon', !ready)}
        ${saved ? button('continue', finished ? '지난 결과' : '이어하기', 'wood', '', !ready) : ''}
      </div>
      ${!ready ? `<p class="loading" role="status">${loadError || '청솔 고을을 불러오는 중…'}</p>` : ''}
    </div>
  </section>`;
}

function renderHud(state: GameState) {
  const region = regionAt(state.night);
  const currentGate = gate();
  const recruits = population(state);
  const income = production(state);
  const directions = forecast(state.night);
  const danger = directions.length === 2 ? '양쪽' : directions.map((lane) => region.lanes[lane]).join('');
  const types = forecastEnemies(state.night);
  const firstThreat = expeditionBoss(state.night) ?? (['goblin-king', 'black-tiger', 'siege-effigy', 'standard-bearer', 'effigy', 'spider', 'specter', 'goblin'] as const)
    .find((type) => types.includes(type)) ?? types[0];
  const threat = firstThreat ? `${ENEMIES[firstThreat].name}${types.length > 1 ? ' 등' : ''}` : '';
  const threatList = types.map((type) => ENEMIES[type].name).join(' · ');
  const a = state.phase === 'day' ? `낮 · ${state.night}일째` : `밤 ${state.night}/${nightGoal(state)}`;
  const report = state.phase === 'day' && state.report ? button('report', '아침 정산') : '';
  const firstWave = state.night > chapterNight && state.phase === 'day' ? forecastWaves(state.night)[0] : undefined;
  const firstLane = firstWave && (state.night >= redCliffBridgeNight && firstWave.variant ? '동쪽 돌다리'
    : region.id === 'cheongsol' ? firstWave.lane === 'west' ? '서쪽' : '동쪽' : region.lanes[firstWave.lane]);
  const forecastControl = firstLane ? button('forecast-details', `${firstLane} 먼저`, 'wood', 'scout')
    : `<span class="forecast plaque" title="${threatList}">${icon(state.phase === 'day' ? 'danger' : 'moon')}<span>${state.phase === 'day' && threat ? `${danger} · ${threat}` : danger}</span></span>`;
  setRegion(hud, `<div class="hud-left">
    <div class="calendar"><strong>${region.name}</strong><span>${a}</span></div>
    <div class="resources" aria-label="자원">
      ${Object.entries(resources).map(([name, label]) => {
        const key = name as keyof Resources;
        return chip(key, state.resources[key], label, state.phase === 'day' ? `<small aria-label="다음 아침 ${income[key]} 증가">+${income[key]}</small>` : '');
      }).join('')}
      <span class="resource plaque people" title="병력과 인구 한도" aria-label="병력 ${recruits.used}, 인구 한도 ${recruits.limit}">${icon('troops')}<b>${recruits.used}<small>/${recruits.limit}</small></b></span>
    </div>
  </div>
  <div class="hud-right">
    <span class="resource plaque gate-chip" title="성문 내구력">${icon('wall')}<b id="gate-hp">${currentGate?.hp ?? 0}</b></span>
    ${report}
    ${forecastControl}
  </div>`);
}

function renderBuildPanel(state: GameState) {
  const row = (kinds: readonly BuildKind[]) => `<div class="build-list">${kinds.map((kind) => {
      const definition = BUILDINGS[kind];
      const affordable = (Object.entries(definition.cost) as [keyof Resources, number][])
        .every(([key, amount]) => state.resources[key] >= amount);
      return `<button type="button" class="build-card plaque" data-action="build-${kind}" data-testid="build-${kind}"
        title="${definition.description}" ${affordable ? '' : 'disabled'}>
        <img class="build-art" src="${art(kind)}" alt="" draggable="false">
        <strong>${definition.name}</strong><span class="costs">${costs(definition.cost)}</span>
      </button>`;
    }).join('')}</div>`;
  return `<div class="build-sheet frame" aria-label="건설할 건물">
    <div class="sheet-heading"><strong>건설</strong>${button('close-panel', '닫기')}</div>
    ${row(buildKinds)}${state.night > midpointNight ? `<div class="frontier-build-list">${row([
      ...frontierBuildKinds, ...campaignBuildKinds.filter((kind) => state.night >= (BUILDINGS[kind].unlockDay ?? chapterNight + 1)),
    ])}</div>` : ''}
    </div>`;
}

function renderTroops(state: GameState) {
  const laneNames = regionAt(state.night).lanes;
  const troop = state.troops.find(({ id }) => id === selectedTroop);
  const squads = state.troops.map((unit, i) => {
    const kind = troopKind(state, unit);
    return `<button type="button" class="troop-card plaque"
    data-action="troop-${unit.id}" data-testid="troop-${unit.id}" aria-pressed="${unit.id === selectedTroop}">
    <img src="${art(`${kind}-idle`)}" alt=""><span><strong>${TROOPS[kind].name} ${i + 1}</strong><small>${laneNames[unit.lane]}</small></span></button>`;
  }).join('');
  return `<div class="troop-sheet frame"><div class="sheet-heading"><strong>병력 배치</strong>${button('close-panel', '닫기')}</div>
    ${squads ? `<div class="troop-list">${squads}</div>` : '<p>병영을 지으면 창병이 합류합니다.</p>'}
    ${troop ? `<div class="lane-actions">${lanes.map((lane) => button(`lane-${lane}`, laneNames[lane], troop.lane === lane ? 'jade' : 'wood')).join('')}</div>` : ''}
  </div>`;
}

function renderReport(state: GameState) {
  const report = state.report;
  if (!report) return '';
  return `<div class="report-panel frame"><div class="sheet-heading"><strong>${report.night}밤 방어 성공</strong>${button('close-panel', '닫기')}</div>
    <div class="report-values">${Object.entries(report.earned).map(([key, amount]) =>
      `<span>${icon(key)}+${amount - (key === 'wood' ? report.support?.wood ?? 0 : 0)}${key === 'grain' && report.spentGrain ? ` · 충원 −${report.spentGrain}` : ''}</span>`).join('')}</div>
    <p>적 ${report.defeated} 격퇴 · 병력 ${report.recruited} 충원 · 방어시설 ${report.repaired - (report.support?.gateHp ?? 0)} 복구</p>
    ${report.towerRepaired ? `<p>아침 망루 자동 복구 +${report.towerRepaired}</p>` : ''}
    ${report.support ? `<p>막간 지원 · 목재 +${report.support.wood} · 성문 +${report.support.gateHp}</p>` : ''}
    ${report.night === openingNights ? '<p>지도에서 망루를 탭하면 강화할 수 있습니다.</p>' : ''}
  </div>`;
}

function renderForecast(state: GameState) {
  const laneNames = regionAt(state.night).lanes;
  const wind = expeditionWind(state.night);
  return `<section class="report-panel forecast-panel frame" data-testid="forecast-panel" aria-label="침공 예보">
    <div class="sheet-heading"><strong>${state.night}밤 침공 예보</strong>${button('close-panel', '닫기')}</div>
    ${wind ? `<p>${laneNames[wind]} 강풍 · 노출 지점의 사격 간격 +35%</p>` : ''}
    ${bossForNight(state.night) ? '<p>보스 장막 · 석성이나 병영 근접병으로 진격 저지</p>' : ''}
    ${expeditionSieges(state.night).map(({ time, lane }) => `<p>약 ${Math.ceil(time / 1000)}초 · ${laneNames[lane]} 공성 충격</p>`).join('')}
    ${expeditionRockfalls(state.night).map(({ time, lane }) => `<p>${icon('rockfall')}약 ${Math.ceil(time / 1000)}초 · ${laneNames[lane]} 낙석</p>`).join('')}
    ${state.night === redCliffWardenNight ? '<p>첫 낙석은 서쪽 비탈입니다. 장막이 풀린 뒤에는 성문에도 낙석을 일으킵니다.</p>' : ''}
    ${bossForNight(state.night) === 'red-cliff-giant' ? '<p>적석 거인은 동쪽 전열을 강타한 뒤 성문을 노립니다. 강타는 표시점 두 칸 이내에 닿습니다.</p>' : ''}
    <ol>${forecastWaves(state.night).map(({ lane, time, kinds, variant }) => `<li><b>약 ${Math.ceil(time / 1000)}초</b>
      <span>${variant && state.night >= redCliffBridgeNight ? `${icon('route-split')}동쪽 돌다리 우회` : `${laneNames[lane]}${variant ? ' 우회' : ''}`}</span><small>${kinds.map((kind) => ENEMIES[kind].name).join(' · ')}</small></li>`).join('')}</ol>
  </section>`;
}

function renderUpgrade(state: GameState, tower: Building) {
  overlay.innerHTML = `<section class="modal-screen" role="dialog" aria-modal="true" aria-labelledby="upgrade-heading">
    <div class="trait-panel upgrade-panel frame">
      <header class="modal-heading"><h2 id="upgrade-heading">망루 강화</h2><span>이 망루가 맡을 역할을 고르세요. 강화는 한 번 가능합니다.</span></header>
      <div class="traits">${towerBranches.map((branch) => {
        const upgrade = TOWER_BRANCHES[branch];
        const hasFunds = canUpgradeTower(state, tower.id, branch);
        const range = towerRange({ ...tower, branch });
        return `<button type="button" class="trait-card upgrade-card plaque" aria-pressed="${branch === branchChoice}"
          data-action="upgrade-${branch}" data-testid="upgrade-${branch}">
          <img src="${art(`tower-${branch}`)}" alt=""><strong>${upgrade.name}</strong><span>${upgrade.description}</span>
          <span class="upgrade-range">사거리 ${range}칸</span><span class="costs upgrade-cost${hasFunds ? '' : ' invalid'}">${costs(upgrade.cost)}</span>
        </button>`;
      }).join('')}</div>
      <div class="upgrade-actions">
        ${button('upgrade-cancel', '취소')}
        ${button('upgrade-confirm', branchChoice ? `${TOWER_BRANCHES[branchChoice].name} 강화` : '강화 확정', 'jade', 'build',
          !branchChoice || !canUpgradeTower(state, tower.id, branchChoice))}
      </div>
    </div></section>`;
}

function renderDay(state: GameState) {
  const selected = state.buildings.find(({ id }) => id === selectedBuilding);
  const current = buildKind ? BUILDINGS[buildKind] : null;
  let content = '';
  if (panel === 'build') content = renderBuildPanel(state);
  else if (panel === 'troops' || panel === 'assign') content = renderTroops(state);
  else if (panel === 'report') content = renderReport(state);
  else if (panel === 'forecast') content = renderForecast(state);
  else if (panel === 'fortify' && selected) {
    content = `<div class="placement-panel frame"><img class="placement-art" src="${art('stonewall')}" alt="">
      <div><div class="placement-heading"><strong>목책 → 석성</strong><span class="costs">${costs(stoneWallCost)}</span></div>
      <p>최대 내구력 ${selected.maxHp} → ${selected.maxHp + stoneWallBonus}</p>
      <div class="upgrade-actions wall-actions">${button('wall-cancel', '취소')}${button('wall-confirm', '석성 강화', 'jade', '', !canFortifyWall(state, selected.id))}</div>
      </div></div>`;
  }
  else if (buildKind && current) {
    const detail = placement?.ok && placement.bonuses.length ? placement.bonuses.map(({ label }) => label).join(' · ')
      : placement ? placement.reason || (buildKind === 'tower' ? `사거리 ${towerRange(placement)}칸` : '건설할 수 있습니다.')
        : '강조된 지도 칸을 터치하세요.';
    content = `<div class="placement-panel frame" data-testid="placement-status" role="status">
      <img class="placement-art" src="${art(buildKind)}" alt=""><div>
      <div class="placement-heading"><strong>${current.name}</strong><span class="costs" data-testid="placement-cost" aria-label="건설 비용">${costs(current.cost)}</span></div>
      <p class="description">${current.description}</p>
      <p class="${placement && !placement.ok ? 'invalid' : ''}">${detail}</p>
      ${placement?.ok && placement.siegeRisk ? `<p data-testid="siege-risk" class="${placement.siegeRisk === 'exposed' ? 'invalid' : ''}">
        ${placement.siegeRisk === 'exposed' ? '공성 공격에 노출' : '전열이 공성 공격을 막아 줍니다'}</p>` : ''}
      ${placement?.ok && placement.rockfallRisk ? '<p data-testid="rockfall-risk" class="invalid">낙석 예정 칸 · 방어시설 피해</p>' : ''}
      ${placement?.ok && placement.giantSmashRisk ? '<p data-testid="giant-smash-risk" class="invalid">적석 거인 강타 범위</p>' : ''}
      ${placement?.ok && placement.kind === 'tower' && expeditionRegion(state.night)?.id === 'snow'
        ? `<p>${windSheltered(state, placement) ? '방어벽이 강풍을 차단합니다' : '강풍이 불면 사격 간격 +35%'}</p>` : ''}</div></div>`;
  } else if (selected) {
    const definition = selected.fortified ? { name: '석성', description: '지정된 방어 칸에서 적의 진격을 막습니다.' }
      : selected.branch ? TOWER_BRANCHES[selected.branch] : BUILDINGS[selected.kind];
    const canRepair = selected.kind === 'gate' && selected.hp < selected.maxHp && state.resources.wood >= gateRepairCost;
    const mayUpgrade = selected.kind === 'tower' && !selected.branch && state.night > openingNights;
    const mayFortify = selected.kind === 'palisade' && !selected.fortified && state.night > midpointNight;
    const texture = selected.fortified ? 'stonewall' : selected.branch ? `tower-${selected.branch}` : selected.kind;
    content = `<div class="placement-panel frame"><img class="placement-art" src="${art(texture)}" alt="">
      <div><strong>${definition.name} · ${selected.hp}/${selected.maxHp}</strong>
      <p>${definition.description}${selected.kind === 'tower' ? ` · 사거리 ${towerRange(selected)}칸` : ''}</p></div>
      ${mayUpgrade ? button('tower-upgrade', '강화', 'jade', 'build') : ''}
      ${mayFortify ? button('wall-fortify', '강화', 'jade', 'wall') : ''}
      ${selected.kind === 'gate' && selected.hp < selected.maxHp
        ? button('repair', `수리 +${gateRepairAmount} · 목재 ${gateRepairCost}`, 'jade', '', !canRepair) : ''}</div>`;
  } else if (state.night === 1 && state.buildings.length === 2) {
    content = helpBubble('첫 침공은 서쪽입니다. 망루나 병영을 지어 대비하세요.');
  } else if (state.night === midpointNight + 1) {
    content = helpBubble('공성 목각 요괴가 나타납니다. 망루를 방어벽 뒤에 두고 근접병으로 지키세요.');
  } else if (state.night === chapterNight) {
    content = helpBubble('석성이나 병영 근접병으로 흑호를 저지하면 장막이 풀립니다.');
  } else if (state.night === chapterNight + 1) {
    content = helpBubble('상단의 침공 예보를 탭해 먼저 오는 길과 후속 공격을 확인하세요.');
  } else if (state.night === BUILDINGS.archery.unlockDay) {
    content = helpBubble('활터가 열렸습니다. 궁수를 충원해 빠른 적이 오는 길에 배치하세요.');
  } else if (state.night === BUILDINGS.smithy.unlockDay) {
    content = helpBubble('대장간을 병영이나 활터 옆에 지으면 해당 편제가 강해집니다.');
  } else if (state.night === secondChapterNight) {
    content = helpBubble('석성이나 병영 근접병으로 도깨비왕의 장막을 풀고, 강타 지점에서 망루를 떨어뜨려 배치하세요.');
  } else if (state.night === blackDragonNight) {
    content = helpBubble('흑룡의 비행과 착지를 예보합니다. 석성이나 병영 근접병으로 장막을 푸세요.');
  } else if (state.night === redCliffWardenNight) {
    content = helpBubble('석성이나 병영 근접병으로 홍암 파수꾼을 막고 낙석 칸 밖에 후열을 두세요.');
  } else if (state.night === redCliffBridgeNight) {
    content = helpBubble('동쪽 돌다리가 열렸습니다. 기존 배치를 유지하고, 서쪽 비탈에 건설 칸 두 곳을 더 쓸 수 있습니다.');
  } else if (bossForNight(state.night) === 'red-cliff-giant') {
    content = helpBubble('석성이나 근접병으로 거인의 장막을 벗기세요. 동쪽 전열과 성문 주변의 강타 표식 밖에 망루를 분산하세요.');
  } else if (state.night > secondChapterNight && state.night % 12 === 1) {
    content = helpBubble(state.night === 85 ? '성문 안쪽 건설 자리가 열렸습니다. 외곽 병력과 시설을 이어 사용하세요.' : regionalHints[regionAt(state.night).id]);
  }
  setRegion(context, content);
  context.dataset.mode = buildKind ? 'placement' : (panel ?? 'hint');
  const loading = loadingIllustratedStage(state.night);
  setRegion(commands, buildKind
    ? `<div class="command-left"></div><div class="command-right">${button('build-cancel', '취소')}${button('build-confirm', `${current?.name ?? ''} 건설`, 'jade', 'build', !placement?.ok)}</div>`
    : `<div class="command-left">${button('build-menu', '건설', 'wood', 'build')}${button('troops-menu', '병력 배치', 'wood', 'troops')}</div>
      <div class="command-right">${button('night-start', loading ? '전장 준비 중…' : '밤 시작', 'jade', 'moon', loading)}</div>`);
  if (panel === 'upgrade' && selected) renderUpgrade(state, selected);
}

function renderBattle(state: GameState) {
  const enemies = state.battle;
  setRegion(context, `<div class="battle-caption plaque"><span id="battle-text">${state.phase === 'evening' ? '침공이 시작됩니다' : `격퇴 ${enemies.defeated}/${enemies.total}`}</span>
    <progress id="battle-progress" aria-label="격퇴한 적" value="${enemies.defeated}" max="${Math.max(enemies.total, 1)}"></progress></div>`);
  context.dataset.mode = 'battle';
  setRegion(commands, `<div class="command-left"></div><div class="command-right">
    ${state.guardian ? `<div class="guardian-control"><small id="guardian-charge" class="plaque"></small>
      ${button('guardian-summon', `${GUARDIANS[state.guardian].name} 소환`, 'jade', 'spirit-gauge', !canSummonGuardian(state))}</div>` : ''}
    ${button('pause', state.paused ? '계속' : '일시정지', state.paused ? 'jade' : 'wood')}${button('speed', `${state.speed}배속`)}
    </div>`);
  const boss = bossForNight(state.night);
  const bossName = boss && ENEMIES[boss].name;
  setRegion(battleEvents, (boss || expeditionSieges(state.night).length || expeditionRockfalls(state.night).length) ? `<div class="boss-hud plaque" data-testid="boss-hud" hidden>
      ${icon(boss === 'red-cliff-warden' ? 'rockfall' : boss === 'goblin-king' ? 'boss-banner' : 'boss-paw')}<strong>${bossName ?? ''}</strong>
      <progress id="boss-hp" max="100" value="100" aria-label="보스 체력"></progress>
      <small id="boss-guard" aria-label="장막 · 석성이나 병영 근접병으로 진격 저지" hidden>장막</small>
    </div><div class="boss-warning plaque" data-testid="boss-warning" role="status" hidden>
      ${icon(boss === 'goblin-king' ? 'boss-banner' : 'boss-paw')}<strong id="boss-warning-label"></strong><progress id="boss-warning-progress" max="100" value="100" aria-label="기술 발동까지 남은 시간"></progress>
    </div>` : '');
  updateBattleFeatures(state);
}

function bossForNight(night: number): EnemyKind | undefined {
  return night === chapterNight ? 'black-tiger' : night === secondChapterNight ? 'goblin-king' : expeditionBoss(night);
}

function regionalWarning(warning: GameState['bossWarning']): boolean {
  return warning?.kind === 'rockfall' || warning?.kind === 'giant-smash';
}

function updateBattleFeatures(state: GameState) {
  const charge = find('guardian-charge');
  const summon = commands.querySelector<HTMLButtonElement>('[data-testid=guardian-summon]');
  if (charge && summon) {
    const amount = `기운 ${state.guardianCharge ?? 0}/${guardianMaxCharge}`;
    if (charge.textContent !== amount) charge.textContent = amount;
    summon.disabled = !canSummonGuardian(state);
  }
  const bossHud = battleEvents.querySelector<HTMLElement>('[data-testid=boss-hud]');
  const warningHud = battleEvents.querySelector<HTMLElement>('[data-testid=boss-warning]');
  if (!bossHud || !warningHud) return;
  const boss = state.enemies.find(({ kind }) => kind === bossForNight(state.night));
  bossHud.hidden = !boss;
  if (boss) {
    const hp = find<HTMLProgressElement>('boss-hp');
    hp.max = boss.maxHp;
    hp.value = boss.hp;
    const guard = find('boss-guard');
    const flying = boss.kind === 'black-dragon' && state.bossWarning?.kind === 'flight';
    const status = boss.guarded ? '장막' : flying ? '비행 중' : '';
    if (guard.textContent !== status) guard.textContent = status;
    guard.hidden = !status;
    guard.setAttribute('aria-label', boss.guarded ? '장막 · 석성이나 병영 근접병으로 진격 저지' : status);
  }
  const warning = state.bossWarning;
  if (warning && warningBossId !== warning.bossId) playPounceCue();
  warningBossId = warning?.bossId;
  warningHud.hidden = !warning;
  warningHud.classList.toggle('giant-smash-warning', warning?.kind === 'giant-smash' && usesIllustratedStage(state.night));
  if (warning) {
    const where = warning.from ? '양쪽 공성로' : regionalWarning(warning) && warning.x === GATE.x && warning.y === GATE.y
      ? '성문' : regionAt(state.night).lanes[warning.lane];
    const slowed = regionalWarning(warning) && state.speed > 1 ? ' · 감속' : '';
    const label = `${warning.kind ? warningNames[warning.kind] : '흑호의 도약'} · ${where}${slowed}`;
    const element = find('boss-warning-label');
    if (element.textContent !== label) element.textContent = label;
    const marker = warningHud.querySelector('img');
    const image = art(warning.kind ? warningArt[warning.kind] : 'boss-paw');
    if (marker?.getAttribute('src') !== image) marker?.setAttribute('src', image);
    const meter = find<HTMLProgressElement>('boss-warning-progress');
    meter.max = warning.total;
    meter.value = warning.remaining;
  }
}

function renderGuardian() {
  overlay.innerHTML = `<section class="modal-screen" role="dialog" aria-modal="true" aria-labelledby="guardian-heading">
    <div class="trait-panel frame">
      <header class="modal-heading"><p>6밤 방어 성공</p><h2 id="guardian-heading">산성의 수호 영물</h2><span>영물 하나를 고르세요. 밤에 기운을 모으면 소환할 수 있습니다.</span></header>
      <div class="traits guardian-cards">${guardians.map((id) => `<button type="button" class="trait-card plaque" data-action="guardian-${id}" data-testid="guardian-${id}">
        <img src="${art(`guardian-${id}`)}" alt=""><strong>${GUARDIANS[id].name}</strong><span>${GUARDIANS[id].description}</span>
      </button>`).join('')}</div>
    </div></section>`;
}

function renderTraits(state: GameState) {
  const report = state.report;
  overlay.innerHTML = `<section class="modal-screen" role="dialog" aria-modal="true" aria-labelledby="trait-heading">
    <div class="trait-panel frame">
      <header class="modal-heading"><p>${report?.night ?? state.night - 1}밤 방어 성공</p><h2 id="trait-heading">${state.night <= openingNights ? '세 번째 밤의 준비' : '다음 방어를 위한 특성'}</h2><span>특성 하나를 고르세요.</span></header>
      <div class="traits">${traitsFor(state).map((trait) => `<button type="button" class="trait-card plaque" data-action="trait-${trait.id}" data-testid="trait-${trait.id}">
        <img src="${art(trait.id)}" alt=""><strong>${trait.name}</strong><span>${trait.description}</span>
      </button>`).join('')}</div>
    </div></section>`;
}

function regionBackdropClass(night: number): string {
  if (regionAt(night).id !== 'red-cliff') return '';
  if (night === redCliffLastNight) return ' illustrated-128-backdrop';
  return night >= redCliffBridgeNight ? ' red-cliff-bridge-backdrop' : ' red-cliff-backdrop';
}

function renderResult(state: GameState) {
  const success = state.phase === 'victory';
  const finalNightDefeated = success ? 0 : (state.report?.defeated ?? 0);
  const defeated = state.history.reduce((total, entry) => total + entry.defeated, finalNightDefeated);
  const mayContinue = canContinueDefense(state);
  const dragon = state.night === blackDragonNight;
  const first = state.night === chapterNight;
  const second = state.night === secondChapterNight;
  const medal = dragon ? 'expedition-medal' : second ? 'campaign-medal' : first ? 'final-medal' : 'medal';
  const boss = bossForNight(state.night);
  const suffix = boss ? ` · ${ENEMIES[boss].name} 격퇴` : '';
  const region = regionAt(state.night);
  const following = regionAt(state.night + 1);
  const nextRegion = mayContinue && following.id !== region.id ? following.name : undefined;
  const victoryTitle = dragon ? '여섯 봉수가 다시 켜졌습니다' : region.id === homeRegion.id
    ? '청솔 고을을 지켜냈습니다' : `${region.name} 방어에 성공했습니다`;
  const restartLabel = success ? '처음부터' : retryCheckpoint ? `${retryCheckpoint.night}일차 재도전` : '다시 도전';
  const actOne = second && success ? state.history.filter(({ night }) => night <= chapterNight)
    .reduce((total, entry) => total + entry.defeated, 0) : 0;
  overlay.innerHTML = `<section class="result-screen ${success ? 'won' : 'lost'}${regionBackdropClass(state.night)}" role="dialog" aria-modal="true" aria-labelledby="result-heading">
    <div class="result-panel frame" data-testid="result">
      <img class="medal" src="${art(success ? medal : 'wall')}" alt="">
      <p>${success ? `${state.night}밤 방어 성공${suffix}` : `${state.night}번째 밤`}</p>
      <h2 id="result-heading">${success ? victoryTitle : '성문이 무너졌습니다'}</h2>
      <dl><div><dt>성문 내구력</dt><dd>${gate()?.hp ?? 0}</dd></div><div><dt>적 격퇴</dt><dd data-testid="result-defeated">${defeated}</dd></div><div><dt>생존 병력</dt><dd>${state.troops.length}</dd></div></dl>
      ${second && success ? `<p class="chapter-result">1막 ${actOne} 격퇴 · 2막 ${defeated - actOne} 격퇴</p>` : ''}
      ${state.night >= secondChapterNight && success ? `<div class="beacons" aria-label="점등한 봉수">
        ${(state.night >= redCliffLastNight ? [...regionEndings, redCliffLastNight] : regionEndings).map((end) => {
          const lit = state.history.some(({ night }) => night === end);
          return `<img class="${lit ? 'lit' : ''}" src="${art('beacon')}" alt="${regionAt(end).name} ${lit ? '점등' : '미점등'}">`;
        }).join('')}
      </div>` : ''}
      ${nextRegion ? `<p class="chapter-result">다음 방어 지역 · ${nextRegion}</p>` : ''}
      ${mayContinue && state.night === redCliffWardenNight ? '<p class="chapter-result">다음 장 · 돌다리 우회 개방</p>' : ''}
      <div class="result-actions">${button('back-title', '타이틀')}${button('retry', restartLabel, mayContinue ? 'wood' : 'jade')}
        ${mayContinue ? button('continue-defense', `${state.night + 1}밤 준비`, 'jade', 'moon') : ''}</div>
    </div></section>`;
}

function updateMapLabels() {
  if (!game || game.phase !== 'day') {
    mapLabels.replaceChildren();
    return;
  }
  if (!mapLabels.childElementCount) {
    for (const lane of lanes) {
      const label = document.createElement('div');
      label.className = 'map-label plaque';
      label.dataset.lane = lane;
      mapLabels.append(label);
    }
  }
  for (const label of mapLabels.children as HTMLCollectionOf<HTMLElement>) {
    const lane = label.dataset.lane as Lane;
    const position = world.screen(DEFENSE_POINTS[lane]);
    label.style.left = `${position.x}px`;
    label.style.top = `${position.y + 15}px`;
    label.hidden = position.x < 56 || position.x > innerWidth - 56 || position.y < 55 || position.y > innerHeight - 85;
    const count = game.troops.filter((troop) => troop.lane === lane).length;
    const caption = `${regionAt(game.night).lanes[lane]} ${count}`;
    if (label.textContent !== caption) label.textContent = caption;
  }
}

function render() {
  gameElement.dataset.backdrop = game && regionAt(game.night).id === 'red-cliff'
    ? `${game.night >= redCliffBridgeNight ? 'red-cliff-bridge' : 'red-cliff'}-${game.phase === 'day' || game.phase === 'trait' ? 'day' : 'night'}` : '';
  gameElement.dataset.artStyle = usesIllustratedStage(game?.night) ? illustrated128Style : '';
  if (!activeBattle()) {
    warningBossId = undefined;
    setRegion(battleEvents, '');
  }
  if (!game) {
    setRegion(hud, '');
    setRegion(context, '');
    setRegion(commands, '');
    renderTitle();
  } else {
    overlay.replaceChildren();
    renderHud(game);
    if (game.phase === 'day') renderDay(game);
    else if (activeBattle()) renderBattle(game);
    else {
      setRegion(context, '');
      setRegion(commands, '');
      if (game.phase === 'guardian') renderGuardian();
      else if (game.phase === 'trait') renderTraits(game);
      else renderResult(game);
    }
  }
  updateMapLabels();
  world.refresh();
}

function showPlacement(kind: BuildKind) {
  clearInteraction();
  buildKind = kind;
  if (!game) return;
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      if (buildPreview(game, kind, x, y).ok) options.push({ x, y });
    }
  }
}

function mapTap(point: Point, buildingId?: number) {
  if (!game || game.phase !== 'day' || !landscape.matches) return;
  if (buildKind) {
    placement = { ...point, kind: buildKind, ...buildPreview(game, buildKind, point.x, point.y) };
  } else if (panel === 'assign' && selectedTroop !== null) {
    const lane = lanes.find((side) => Math.abs(DEFENSE_POINTS[side].x - point.x) + Math.abs(DEFENSE_POINTS[side].y - point.y) <= 1);
    if (lane) changeLane(lane);
  } else {
    const current = game.buildings.find((building) => building.x === point.x && building.y === point.y)
      ?? game.buildings.find((building) => building.id === buildingId);
    clearInteraction();
    selectedBuilding = current?.id ?? null;
  }
  render();
}

function changeLane(lane: Lane) {
  if (!game || selectedTroop === null || !assignTroop(game, selectedTroop, lane)) return;
  showNotice(`${regionAt(game.night).lanes[lane]}에 병력을 배치했습니다.`);
  save();
  clearInteraction();
}

function action(id: string) {
  if (!landscape.matches || (!ready && id !== 'back-title')) return;
  if (id === 'start' || id === 'retry') {
    const resetsVictory = id === 'retry' && game?.phase === 'victory';
    if ((resetsVictory || (id === 'start' && getSave()))
      && !window.confirm('새 게임을 시작하면 저장한 진행이 사라집니다. 처음부터 시작할까요?')) return;
    enableBattleAudio();
    if (id === 'retry' && game?.phase === 'defeat' && retryCheckpoint) {
      start(structuredClone(retryCheckpoint));
      save();
    } else {
      retryCheckpoint = null;
      start();
    }
    return;
  }
  if (id === 'continue') {
    const saved = getSave();
    if (saved) {
      enableBattleAudio();
      retryCheckpoint = saved.checkpoint;
      start(saved.state);
      if (saved.state.phase === 'evening') showNotice('밤 시작 시점부터 이어합니다.');
    }
    return;
  }
  if (id === 'back-title') { game = null; clearInteraction(); clearNotice(); render(); return; }
  if (!game) return;
  if (id === 'build-menu') { clearInteraction(); panel = 'build'; }
  else if (id === 'troops-menu') { clearInteraction(); panel = 'troops'; }
  else if (id === 'close-panel' || id === 'build-cancel') clearInteraction();
  else if (id === 'report') { clearInteraction(); panel = 'report'; }
  else if (id === 'forecast-details' && game.phase === 'day') { clearInteraction(); panel = 'forecast'; }
  else if (id === 'continue-defense' && continueDefense(game)) {
    clearInteraction();
    clearNotice();
    if (game.phase === 'day') panel = 'report';
    recordRetryCheckpoint(game);
    if (game.night === redCliffBridgeNight || (game.night > secondChapterNight && game.night % 12 === 1)) world.reset();
    save();
  } else if (id === 'guardian-summon' && summonGuardian(game)) {
    clearNotice();
  } else if (game.phase === 'guardian' && id.startsWith('guardian-')) {
    const guardian = guardians.find((entry) => `guardian-${entry}` === id);
    if (guardian && chooseGuardian(game, guardian)) save();
  } else if (id === 'wall-fortify' && selectedBuilding !== null && game.phase === 'day' && game.night > midpointNight) {
    if (game.buildings.some(({ id, kind, fortified }) => id === selectedBuilding && kind === 'palisade' && !fortified)) panel = 'fortify';
  } else if (id === 'wall-confirm' && panel === 'fortify' && selectedBuilding !== null && fortifyWall(game, selectedBuilding)) {
    panel = null;
    showNotice('석성 완공');
    save();
  } else if (id === 'wall-cancel' && panel === 'fortify') {
    panel = null;
  } else if (id === 'tower-upgrade' && game.phase === 'day' && game.night > openingNights) {
    if (game.buildings.some(({ id, kind, branch }) => id === selectedBuilding && kind === 'tower' && !branch)) {
      panel = 'upgrade';
      branchChoice = null;
    }
  } else if (id === 'upgrade-cancel' && panel === 'upgrade') {
    panel = null;
    branchChoice = null;
  } else if (id === 'upgrade-confirm' && panel === 'upgrade' && selectedBuilding !== null && branchChoice) {
    if (upgradeTower(game, selectedBuilding, branchChoice)) {
      showNotice(`${TOWER_BRANCHES[branchChoice].name} 완공`);
      panel = null;
      branchChoice = null;
      save();
    }
  } else if (panel === 'upgrade' && id.startsWith('upgrade-') && towerBranches.includes(id.slice(8) as TowerBranch)) {
    branchChoice = id.slice(8) as TowerBranch;
  } else if (id === 'build-confirm' && placement && buildKind) {
    if (build(game, buildKind, placement.x, placement.y)) {
      const bonus = placement.bonuses.map(({ label }) => label).join(' · ');
      showNotice(`${BUILDINGS[buildKind].name} 완공${bonus ? ` · ${bonus}` : ''}`);
      clearInteraction();
      save();
    } else placement = { ...placement, ...buildPreview(game, buildKind, placement.x, placement.y) };
  } else if (id.startsWith('build-') && allBuildKinds.includes(id.slice(6) as BuildKind)) {
    showPlacement(id.slice(6) as BuildKind);
  } else if (id.startsWith('troop-')) { selectedTroop = Number(id.slice(6)); panel = 'assign'; }
  else if (id === 'lane-west' || id === 'lane-east') changeLane(id.slice(5) as Lane);
  else if (id === 'repair' && repairGate(game)) { showNotice('성문을 수리했습니다.'); save(); }
  else if (id === 'night-start' && !loadingIllustratedStage(game.night) && startNight(game)) { enableBattleAudio(); clearInteraction(); clearNotice(); save(); }
  else if (id === 'pause' && activeBattle()) game.paused = !game.paused;
  else if (id === 'speed' && activeBattle()) game.speed = (game.speed % 3 + 1) as GameState['speed'];
  else if (id.startsWith('trait-')) {
    const chosen = traitsFor(game).find((trait) => trait.id === id.slice(6));
    if (chosen && chooseTrait(game, chosen.id as TraitId)) {
      showNotice(`${chosen.name} 선택`);
      save();
    }
  }
  render();
}

function step(milliseconds: number) {
  if (!game || !activeBattle() || !landscape.matches || document.hidden) return;
  const before = game.phase;
  const speed = regionalWarning(game.bossWarning) ? Math.min(game.speed, 1.7) : game.speed;
  advance(game, milliseconds * speed);
  if (before !== game.phase) {
    if (!activeBattle()) {
      clearNotice();
      recordRetryCheckpoint(game);
      save();
      if (game.phase === 'day') panel = 'report';
    }
    render();
    return;
  }
  const hp = find('gate-hp');
  const health = String(gate()?.hp ?? 0);
  if (hp && hp.textContent !== health) hp.textContent = health;
  const text = find('battle-text');
  const defeats = `격퇴 ${game.battle.defeated}/${game.battle.total}`;
  if (game.phase === 'battle' && text && text.textContent !== defeats) {
    text.textContent = defeats;
    const progress = find<HTMLProgressElement>('battle-progress');
    progress.max = Math.max(game.battle.total, 1);
    progress.value = game.battle.defeated;
  }
  updateBattleFeatures(game);
}

const world = new VillageWorld(find('world'), {
  state: () => game,
  view: () => ({
    placement, options,
    selection: game?.buildings.find(({ id }) => id === selectedBuilding) ?? null,
  }),
  tap: mapTap,
  tick: (ms) => { if (!isTest) step(Math.min(100, ms)); },
  cameraChanged: updateMapLabels,
  ready: (error) => {
    ready = !error;
    loadError = error ?? '';
    render();
  },
  illustrationsChanged: (failed) => {
    render();
    if (failed && game?.night === redCliffLastNight) showNotice('전장 그림을 불러오지 못해 기본 그림으로 표시합니다.');
  },
});

function pauseForBackground() {
  if (game && activeBattle() && !game.paused) { game.paused = true; render(); }
}

function updateOrientation() {
  orientation.hidden = landscape.matches;
  if (!landscape.matches) pauseForBackground();
  else requestAnimationFrame(updateMapLabels);
}

document.addEventListener('click', (event) => {
  const target = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
  if (target && !target.disabled && target.dataset.action) action(target.dataset.action);
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseForBackground(); });
window.addEventListener('pagehide', pauseForBackground);
landscape.addEventListener('change', updateOrientation);

declare global {
  interface Window {
    render_game_to_text: () => string;
    cheongsolPoint?: (x: number, y: number) => Point;
    advanceTime?: (ms: number) => void;
  }
}

window.render_game_to_text = () => JSON.stringify(game ? {
  screen: 'game', ...game, gateHp: gate()?.hp, gatePosition: GATE, preview: placement,
  regionId: regionAt(game.night).id, regionName: regionAt(game.night).name,
  camera: world.camera, activePanel: panel,
  ...(isTest ? { art: world.art } : {}),
  coordinates: 'Tile indices increase east (x) and southwest (y) in isometric projection.',
} : { screen: 'title', ready, hasSave: !!getSave() });
if (isTest) {
  window.cheongsolPoint = (x, y) => world.screen({ x, y });
  window.advanceTime = (ms) => { step(ms); world.refresh(); };
}

updateOrientation();
render();
