/* ------------------------------------------------------------------
   UI: title, roster select with live animated previews, mode selector,
   HUD, ability bar, minimap, level-up draft (Endless + Daily seeded),
   pause, results + Shareable Run Card, native <dialog> modals
   (Settings, Codex, Tutorial), floating/fixed twin-sticks + skill arc,
   Android Capacitor back/lifecycle integration, main loop, PWA, boot
------------------------------------------------------------------- */
const $ = s => document.querySelector(s);
const isNative = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
document.body.classList.toggle('is-touch', IS_TOUCH);
if (typeof SETTINGS !== 'undefined') SETTINGS.apply();

const screens = ['#title', '#select', '#hud', '#levelup', '#pause', '#results', '#loading'];
function show(...ids) {
  for (const s of screens) $(s).hidden = !ids.includes(s);
  $('#touch').hidden = !(IS_TOUCH && ids.includes('#hud') && !ids.includes('#pause') && !ids.includes('#levelup'));
}
function statBar(v, max = 7, cls = '') { let s = '<span class="bar ' + cls + '">'; for (let i = 0; i < max; i++) s += `<i class="${i < v ? 'on' : ''}"></i>`; return s + '</span>'; }
const KEY_LABEL = { primary_shot: 'LMB', rapid_fire: 'RMB', sweeping_arc: 'Q', piercing_beam: 'E', area_pulse: 'C', summon: 'F', ultimate: 'R' };

/* ---------- game mode & meta UI refresh ---------- */
let selectedMode = 'campaign';
try {
  const qm = new URLSearchParams(location.search).get('mode');
  if (qm === 'daily' || qm === 'endless' || qm === 'campaign') selectedMode = qm;
} catch (e) { }

function refreshMetaUI() {
  if (typeof META !== 'undefined') {
    const s = META.getSummary();
    const rt = $('#rankTxt'), rb = $('#rankBar'), cb = $('#codexBadge');
    if (rt) rt.textContent = `RANK ${s.rank} · ${s.title.toUpperCase()}`;
    if (rb) rb.style.transform = `scaleX(${s.progress.toFixed(3)})`;
    if (cb) cb.textContent = `${s.unlockedCount}/${s.totalAchievements}`;
  }
  if (typeof DAILY !== 'undefined') {
    const mod = DAILY.todayMod(), reset = DAILY.timeUntilReset();
    const b1 = $('#dailyModBadge'), b2 = $('#selDailyBadge'), sub = $('#dailySub');
    if (b1) { b1.textContent = mod.badge; b1.style.color = mod.color; b1.style.borderColor = mod.color; }
    if (b2) { b2.textContent = mod.badge; b2.style.color = mod.color; }
    if (sub) sub.textContent = `${mod.name} · ${reset.text}`;
    const banner = $('#dailyInfoBanner');
    if (banner) {
      banner.hidden = selectedMode !== 'daily';
      banner.innerHTML = `<span class="mod-pill" style="color:${mod.color}">${mod.badge}</span><b>${mod.name}</b><span>${mod.desc}</span><span style="margin-left:auto">Resets in ${reset.text}</span>`;
    }
  }
}

function setRunMode(m) {
  if (!['campaign', 'daily', 'endless'].includes(m)) m = 'campaign';
  selectedMode = m;
  document.querySelectorAll('.mode-btn').forEach(b => {
    const on = b.dataset.mode === m;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', on ? 'true' : 'false');
  });
  const btn = $('#btnStart');
  if (btn && !btn.disabled) {
    btn.textContent = m === 'daily' ? 'Start Daily Run' : m === 'endless' ? 'Enter Endless Overdrive' : 'Enter the dungeon';
  }
  refreshMetaUI();
}
document.querySelectorAll('.mode-btn').forEach(b => b.onclick = () => { AUDIO.init(); AUDIO.sfx.ui(); HAPTICS.light(); setRunMode(b.dataset.mode); });

/* ---------- roster ---------- */
let selected = 'claude', cohort = 'all';
try { selected = localStorage.getItem('ad_hero') || selected; if (!HERO_BY_ID[selected]) selected = 'claude'; cohort = localStorage.getItem('ad_cohort') || 'all'; } catch (e) { }
function buildRoster() {
  const grid = $('#roster'); grid.innerHTML = '';
  document.querySelectorAll('.coh').forEach(b => {
    b.classList.toggle('on', b.dataset.c === cohort);
    b.setAttribute('aria-selected', b.dataset.c === cohort);
    b.onclick = () => { cohort = b.dataset.c; try { localStorage.setItem('ad_cohort', cohort); } catch (e) { } AUDIO.sfx.ui(); HAPTICS.light(); buildRoster(); };
  });
  for (const h of HEROES) {
    if (cohort !== 'all' && h.cohort !== cohort) continue;
    const m = typeof META !== 'undefined' ? META.getHeroMastery(h.id) : null;
    const b = document.createElement('button'); b.className = 'tile'; b.id = 'hero-' + h.id; b.style.setProperty('--hc', h.css); b.setAttribute('role', 'option');
    b.innerHTML = `${m && m.bestGrade ? `<em class="t-grade">${m.bestGrade}</em>` : ''}<img src="${agentThumbURL(h.id)}" alt=""><span>${h.name}</span><em class="ch">${h.cohort}</em>`;
    b.onclick = () => { selected = h.id; AUDIO.init(); AUDIO.sfx.ui(); HAPTICS.light(); renderDetail(); };
    b.ondblclick = () => triggerStartRun();
    grid.appendChild(b);
  }
  renderDetail();
}
const preview = { id: null, t: 0, canvas: null, ctx: null, seq: 0 };
const PREVIEW_SEQ = [['loco', 2, 'Walk'], ['shot', 1, 'Primary'], ['loco', 0, 'Walk'], ['arc', 3, 'Arc'], ['loco', 4, 'Walk'], ['cast', 2, 'Pulse'], ['loco', 6, 'Walk'], ['react', 'dash', 'Dash'], ['shot', 7, 'Beam'], ['react', 'hurt', 'Hurt'], ['react', 'jump', 'Jump'], ['loco', 5, 'Walk']];
function renderDetail() {
  const h = HERO_BY_ID[selected]; const d = derive(h);
  document.querySelectorAll('.tile').forEach(t => { t.classList.toggle('sel', t.id === 'hero-' + h.id); t.setAttribute('aria-selected', t.id === 'hero-' + h.id); });
  try { localStorage.setItem('ad_hero', h.id); } catch (e) { }
  $('#detail').style.setProperty('--hc', h.css); document.documentElement.style.setProperty('--hero', h.css);
  const m = typeof META !== 'undefined' ? META.getHeroMastery(h.id) : { level: 1, progress: 0, runs: 0, wins: 0, bestScore: 0, bestGrade: null };
  const best = Math.max(m.bestScore || 0, (() => { try { return +localStorage.getItem('ad_best_' + h.id) || 0; } catch (e) { return 0; } })());
  const kitHtml = AGENT_TEX[h.id] ? kitList(h) : '<p class="role" style="opacity:.6">Loading kit…</p>';
  $('#detail').innerHTML = `
    <div class="d-prev"><canvas id="prevCanvas" width="336" height="336"></canvas>${h.cohort === 'origin' ? `<img class="card-art" src="${artURL(h.id, 'portrait_bg')}" alt="${h.name} card art">` : ''}<span class="anim-lbl" id="prevLbl"></span></div>
    <div class="d-body">
      <div class="d-head"><h2>${h.name}</h2><span class="maker">${h.cohort === 'echo' ? 'Echo · ' : 'Origin · '}${h.maker}</span></div>
      <div class="mastery-bar"><b>Mastery Lv ${m.level}</b><span class="m-track"><i style="transform:scaleX(${(m.progress || 0).toFixed(3)})"></i></span><span>${m.runs} runs · ${m.wins} wins</span>${m.bestGrade ? `<span class="badge">Best ${m.bestGrade}</span>` : ''}</div>
      <p class="role">${h.role}</p>
      <div class="stats">
        <div><b>HP</b>${statBar(h.stats.hp, 7, 'hp')}<em>${d.maxHp}</em></div>
        <div><b>ATK</b>${statBar(h.stats.atk, 7, 'atk')}<em>${d.dmg.toFixed(1)}</em></div>
        <div><b>SPD</b>${statBar(h.stats.spd, 7, 'spd')}<em>${d.spd.toFixed(1)}</em></div>
        <div><b>DEF</b>${statBar(h.stats.def, 7, 'def')}<em>${Math.round(d.def * 100)}%</em></div>
        <div><b>${h.x.label}</b>${statBar(h.x.v, 7, 'x')}<em>×${d.pow.toFixed(2)}</em></div>
      </div>
      <div class="kit" id="kitList">${kitHtml}</div>
      <div class="pc">
        <div class="pro"><h4>${h.cohort === 'echo' ? 'Strengths' : 'In the real world'}</h4><ul>${h.pros.map(x => `<li>${x}</li>`).join('')}</ul></div>
        <div class="con"><h4>Limits</h4><ul>${h.cons.map(x => `<li>${x}</li>`).join('')}</ul></div>
      </div>
      <div class="pf"><p><span class="tag up">Perk</span>${h.perk}</p><p><span class="tag down">Flaw</span>${h.flaw}</p><p><span class="tag up" style="filter:hue-rotate(160deg)">Status</span>Hits apply <b>${STATUS[h.hitStatus].label}</b> — ${STATUS[h.hitStatus].desc}.${best ? ` <span style="color:var(--gold)">Best ${best.toLocaleString()}</span>` : ''}</p></div>
    </div>`;
  preview.canvas = $('#prevCanvas'); preview.ctx = preview.canvas.getContext('2d'); preview.id = h.id; preview.t = 0; preview.seq = 0;
  loadAgent(h.id).then(() => { if (preview.id === h.id && $('#kitList')) $('#kitList').innerHTML = kitList(h); }).catch(() => { });
}
function kitList(h) {
  const kit = heroKit(h);
  return MOVE_KEYS.map(k => `<div><img src="${moveIconURL(h.id, k)}" alt=""><span><b><kbd>${KEY_LABEL[k]}</kbd>${kit[k].name}</b><span>${k === 'primary_shot' ? kit[k].desc : k === 'ultimate' ? `Ultimate · ${(kit[k].cd * (h.cdMul || 1)).toFixed(0)}s` : `${({ rapid_fire: 'Burst', sweeping_arc: 'Arc', piercing_beam: 'Beam', area_pulse: 'Pulse', summon: 'Summon' })[k]} · ${(MOVE_BASE[k].cd * (h.cdMul || 1)).toFixed(1)}s`}</span></span></div>`).join('');
}
function drawPreview(dt) {
  if (!preview.ctx || G.mode !== 'select') return;
  const T = AGENT_TEX[preview.id]; const ctx = preview.ctx, W = preview.canvas.width;
  ctx.clearRect(0, 0, W, W); if (!T) return;
  preview.t += dt; if (preview.t > 1.15) { preview.t = 0; preview.seq = (preview.seq + 1) % PREVIEW_SEQ.length; }
  const [set, d, lbl] = PREVIEW_SEQ[preview.seq], L = BATCH.layout, C = L.cell;
  const f = Math.floor(preview.t * (set === 'loco' ? 8 : 5)) % 4;
  const idx = set === 'react' ? L.react[d] + Math.min(3, Math.floor(preview.t / 1.0 * 4)) : L.sets[set] + d * 4 + (set === 'loco' ? f : Math.min(3, Math.floor(preview.t / 0.5 * 4) % 4));
  ctx.imageSmoothingEnabled = true;
  ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.ellipse(W / 2, W * 0.84, W * 0.2, W * 0.05, 0, 0, 7); ctx.fill();
  const dy = set === 'react' && d === 'jump' ? -L.jumpDrop * 2 : 0;
  ctx.drawImage(T.bodyImg, (idx % L.cols) * C, Math.floor(idx / L.cols) * C, C, C, W / 2 - L.anchor[0] * 2, W * 0.84 - L.anchor[1] * 2 + dy, C * 2, C * 2);
  const lb = $('#prevLbl'); if (lb) lb.textContent = lbl + (set === 'loco' || set === 'shot' || set === 'arc' || set === 'cast' ? ' · ' + BATCH.layout.dirs[d] : '');
}

/* ---------- HUD ---------- */
const T_DASH = document.getElementById('tDash');
const hud = {};
function initHud() { ['hpFill', 'hpGhost', 'hpText', 'xpFill', 'lvl', 'floorTxt', 'killTxt', 'scoreTxt', 'buffs', 'portrait', 'heroName', 'objective', 'quota', 'modeTag', 'hudModeBadge', 'chips', 'bossbars', 'sectorName', 'sectorLock', 'prompt', 'abil', 'combo', 'comboNum', 'comboTier', 'comboBar', 'hurt'].forEach(k => hud[k] = document.getElementById(k)); }

function layoutTouchMoves() {
  const portrait = window.innerWidth <= 520;
  const compactH = window.innerHeight <= 520;
  // Carefully tuned polar radii/angles so no skill button ever overlaps #stickL or #tUse on 390x844 or 844x390
  const ANG = portrait
    ? { ultimate: [88, 96], sweeping_arc: [126, 92], rapid_fire: [162, 92], summon: [86, 152], area_pulse: [112, 148], piercing_beam: [138, 144] }
    : compactH
      ? { ultimate: [86, 86], sweeping_arc: [124, 86], rapid_fire: [162, 86], summon: [86, 140], area_pulse: [114, 138], piercing_beam: [142, 136] }
      : { ultimate: [86, 98], sweeping_arc: [122, 96], rapid_fire: [158, 96], summon: [86, 156], area_pulse: [114, 154], piercing_beam: [142, 150] };
  document.querySelectorAll('#tMoves .tbtn[data-k]').forEach(b => {
    const pos = ANG[b.dataset.k]; if (!pos) return;
    const a = pos[0] * Math.PI / 180, R = pos[1];
    b.style.transform = `translate(calc(${(Math.cos(a) * R).toFixed(1)}px - 50%), calc(${(-Math.sin(a) * R).toFixed(1)}px - 50%))`;
  });
  const da = (portrait ? 196 : 192) * Math.PI / 180, dR = compactH ? 84 : portrait ? 88 : 94;
  T_DASH.style.transform = `translate(calc(${(Math.cos(da) * dR).toFixed(1)}px - 50%), calc(${(-Math.sin(da) * dR).toFixed(1)}px - 50%))`;
}
window.addEventListener('resize', layoutTouchMoves);
window.addEventListener('orientationchange', () => setTimeout(layoutTouchMoves, 120));

function setupHudForHero(h) {
  hud.portrait.src = agentThumbURL(h.id); hud.heroName.textContent = h.name;
  document.documentElement.style.setProperty('--hero', h.css);
  hud.quota.hidden = !h.quota; hud.modeTag.hidden = h.id !== 'glm';
  if (hud.hudModeBadge) {
    if (G.runMode === 'daily' && G.dailyMod) {
      hud.hudModeBadge.hidden = false;
      hud.hudModeBadge.textContent = `DAILY · ${G.dailyMod.badge}`;
      hud.hudModeBadge.style.color = G.dailyMod.color;
      hud.hudModeBadge.style.borderColor = G.dailyMod.color;
    } else if (G.runMode === 'endless') {
      hud.hudModeBadge.hidden = false;
      hud.hudModeBadge.textContent = 'ENDLESS ∞';
      hud.hudModeBadge.style.color = 'var(--gold)';
      hud.hudModeBadge.style.borderColor = 'var(--gold)';
    } else {
      hud.hudModeBadge.hidden = true;
    }
  }
  const kit = G.p.kit;
  hud.abil.innerHTML = `<div class="slot dash" id="slot-dash"><div class="cd"></div>DASH<label>SPC</label></div>` + MOVE_KEYS.map(k => `<div class="slot${k === 'ultimate' ? ' ult' : ''}" id="slot-${k}" title="${kit[k].name}"><img src="${moveIconURL(h.id, k)}" alt="${kit[k].name}"><div class="cd"></div><label>${KEY_LABEL[k]}</label><span class="nm2">${kit[k].name}</span></div>`).join('');
  hud.slots = Object.fromEntries([...MOVE_KEYS, 'dash'].map(k => [k, document.getElementById('slot-' + k)]));
  const tm = $('#tMoves'); tm.innerHTML = '';
  const order = ['rapid_fire', 'sweeping_arc', 'piercing_beam', 'area_pulse', 'summon', 'ultimate'];
  order.forEach(k => {
    const b = document.createElement('button'); b.className = 'tbtn' + (k === 'ultimate' ? ' ult' : ''); b.setAttribute('aria-label', kit[k].name);
    b.style.backgroundImage = `url(${moveIconURL(h.id, k)})`;
    b.addEventListener('pointerdown', e => { input.moves[k] = true; HAPTICS.light(); e.preventDefault(); e.stopPropagation(); });
    b.dataset.k = k; tm.appendChild(b);
  });
  tm.appendChild(T_DASH);
  layoutTouchMoves();
  syncAutoBadge();
  lastHpFrac = 1;
  prevCds = {};
  seenBossUids.clear();
  lastStreakMilestone = 0;
  if (hud.hpGhost) { hud.hpGhost.style.transition = 'none'; hud.hpGhost.style.width = '95.2%'; void hud.hpGhost.offsetWidth; hud.hpGhost.style.transition = ''; }
  hud.hurt?.classList.remove('low-hp');
}

function setSectorHud() {
  const sec = G.sector, B = BIOMES[sec.id];
  document.documentElement.style.setProperty('--biome', B.flame[1]);
  const loop = Math.floor((G.floor - 1) / FLOORS) + 1;
  hud.sectorName.textContent = `${String(G.floor).padStart(2, '0')} · ${sec.name}`;
  hud.sectorLock.textContent = G.runMode === 'endless' ? `Loop ${loop} · ${sec.lock}` : `Lock ${sec.lock}`;
}
function showSectorCard(n) {
  const secIdx = (n - 1) % SECTORS.length;
  const sec = SECTORS[secIdx], el = $('#sectorCard');
  const loop = Math.floor((n - 1) / FLOORS) + 1;
  el.style.setProperty('--biome', BIOMES[sec.id].flame[1]);
  const topLine = G.runMode === 'endless'
    ? `Sector ${String(n).padStart(2, '0')} · Loop ${loop} · Endless Overdrive`
    : `Sector ${String(n).padStart(2, '0')} / ${FLOORS} · Lock ${sec.lock}`;
  el.innerHTML = `<div class="k">${topLine}</div><h3>${sec.name}</h3><p>${sec.sub}</p><div class="bar2"></div>`;
  el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  if (G.p) setSectorHud();
}
let hudT = 0, bossKey = '', lastHpFrac = 1, prevCds = {}, lastStreakMilestone = 0;
const seenBossUids = new Set();

function flashReady(el) {
  if (!el) return;
  el.classList.remove('just-ready');
  void el.offsetWidth;
  el.classList.add('just-ready');
  clearTimeout(el._rdyT);
  el._rdyT = setTimeout(() => el.classList.remove('just-ready'), 560);
}

let bossIntroT = null;
function showBossIntro(boss) {
  const el = $('#bossIntro');
  if (!el || !boss) return;
  const col = typeof boss.color === 'number'
    ? '#' + boss.color.toString(16).padStart(6, '0')
    : (G.sector && BIOMES[G.sector.id] ? BIOMES[G.sector.id].flame[1] : '#f2cf6a');
  el.style.setProperty('--bi-col', col);
  const kEl = $('#biKicker'), nEl = $('#biName'), sEl = $('#biSub');
  if (kEl) kEl.textContent = G.sector ? `SECTOR ${String(G.floor).padStart(2, '0')} GUARDIAN · ${G.sector.name.toUpperCase()}` : 'SECTOR GUARDIAN';
  if (nEl) nEl.textContent = boss.name || 'GUARDIAN';
  if (sEl) sEl.textContent = boss.sub ? `${boss.sub.toUpperCase()} · THE OVERRIDE` : 'SECTOR GUARDIAN · THE OVERRIDE';
  el.classList.remove('on');
  void el.offsetWidth;
  el.classList.add('on');
  AUDIO.sfx.bossIntro?.();
  HAPTICS.heavy?.();
  clearTimeout(bossIntroT);
  bossIntroT = setTimeout(() => el.classList.remove('on'), 2300);
}
window.__onBossIntro = boss => showBossIntro(boss);

let streakT = null;
const STREAK_COLORS = ['#f2cf6a', '#ffba42', '#ff6b2b', '#ff3d9a', '#fff08a'];
function showKillStreak(label, sub = '', tier = 1) {
  const el = $('#streakBanner');
  if (!el || !label) return;
  el.style.setProperty('--st-col', STREAK_COLORS[clamp(tier | 0, 0, STREAK_COLORS.length - 1)]);
  const tEl = $('#streakTxt'), sEl = $('#streakSub');
  if (tEl) tEl.textContent = label;
  if (sEl) sEl.textContent = sub || '';
  el.classList.remove('on');
  void el.offsetWidth;
  el.classList.add('on');
  clearTimeout(streakT);
  streakT = setTimeout(() => el.classList.remove('on'), 1450);
}
window.__onKillStreak = (label, sub, tier) => showKillStreak(label, sub, tier);

const STREAK_MILESTONES = [
  [30, 'GODLIKE!', 'UNSTOPPABLE OVERDRIVE', 4],
  [18, 'UNSTOPPABLE!', 'SYSTEM DOMINATED', 3],
  [10, 'RAMPAGE!', 'FIREWALL SHATTERED', 2],
  [5, 'MEGA KILL', 'CHAIN SURGE', 2],
  [3, 'TRIPLE KILL', 'PRECISION STRIKE', 1],
  [2, 'DOUBLE KILL', 'RAPID ELIMINATION', 1],
];

function updateHud(dt) {
  hudT -= dt; if (hudT > 0) return; hudT = 0.05;
  const p = G.p;
  const hf = clamp(p.hp / p.maxHp, 0, 1);
  hud.hpFill.style.clipPath = `inset(0 ${(100 - (2.1 + hf * 95.8)).toFixed(1)}% 0 0)`; hud.hpText.textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;
  if (hud.hpGhost) {
    if (hf > lastHpFrac + 0.002) {
      hud.hpGhost.style.transition = 'none';
      hud.hpGhost.style.width = (hf * 95.2).toFixed(2) + '%';
      void hud.hpGhost.offsetWidth;
      hud.hpGhost.style.transition = '';
    } else {
      hud.hpGhost.style.width = (hf * 95.2).toFixed(2) + '%';
    }
  }
  lastHpFrac = hf;
  hud.hpFill.parentElement.classList.toggle('low', hf < 0.3);
  hud.hurt?.classList.toggle('low-hp', G.mode === 'play' && hf > 0 && hf < 0.3);

  // Dynamic Combo Fever Meter + Kill-Streak Announcer
  if (G.combo < 2) lastStreakMilestone = 0;
  else {
    for (const [m, lbl, sub, tier] of STREAK_MILESTONES) {
      if (G.combo >= m && lastStreakMilestone < m) {
        lastStreakMilestone = m;
        showKillStreak(lbl, sub, tier);
        break;
      }
    }
  }
  const comboOn = G.combo >= 3;
  if (comboOn) {
    const t = '×' + G.combo;
    const tier = G.combo >= 45 ? 4 : G.combo >= 25 ? 3 : G.combo >= 12 ? 2 : G.combo >= 5 ? 1 : 0;
    const tierLbl = ['CHAIN', 'WARM', 'BLAZING', 'OVERDRIVE', 'GODLIKE'][tier];
    if (hud.comboNum && hud.comboNum.textContent !== t) {
      hud.comboNum.textContent = t;
      hud.combo.classList.remove('pop'); void hud.combo.offsetWidth; hud.combo.classList.add('pop');
    }
    if (hud.comboTier) hud.comboTier.textContent = tierLbl;
    if (hud.comboBar) hud.comboBar.style.transform = `scaleX(${clamp((G.comboT || 0) / 2.6, 0, 1).toFixed(3)})`;
    hud.combo.classList.toggle('tier-1', tier === 1);
    hud.combo.classList.toggle('tier-2', tier === 2);
    hud.combo.classList.toggle('tier-3', tier === 3);
    hud.combo.classList.toggle('tier-4', tier === 4);
  }
  hud.combo.classList.toggle('on', comboOn);

  hud.xpFill.style.transform = `scaleX(${p.xp / p.xpNext})`; hud.lvl.textContent = p.level;
  hud.floorTxt.textContent = G.runMode === 'endless' ? `${G.floor} ∞` : `${G.floor}/${FLOORS}`;
  hud.killTxt.textContent = G.kills; hud.scoreTxt.textContent = Math.round(G.score).toLocaleString();
  for (const k of MOVE_KEYS) {
    const el = hud.slots[k]; if (!el) continue;
    if (k === 'primary_shot') { el.classList.toggle('ready', p.fireT <= 0); continue; }
    const curCd = p.cds[k] || 0;
    const f = curCd > 0 ? curCd / p.cdMax[k] : 0, cd = el.querySelector('.cd');
    cd.style.setProperty('--p', f); cd.dataset.t = curCd > 0 ? (curCd >= 10 ? curCd.toFixed(0) : curCd.toFixed(1)) : '';
    el.classList.toggle('ready', curCd <= 0);
    if ((prevCds[k] || 0) > 0 && curCd <= 0) {
      flashReady(el);
      flashReady(document.querySelector(`#tMoves .tbtn[data-k="${k}"]`));
    }
    prevCds[k] = curCd;
  }
  const curDash = p.dashCd || 0;
  hud.slots.dash.querySelector('.cd').style.setProperty('--p', clamp(curDash / (p.dashMax || 1), 0, 1));
  if ((prevCds.dash || 0) > 0 && curDash <= 0) { flashReady(hud.slots.dash); flashReady(T_DASH); }
  prevCds.dash = curDash;
  document.querySelectorAll('#tMoves .tbtn[data-k]').forEach(b => { const k = b.dataset.k, f = p.cds[k] > 0 ? p.cds[k] / p.cdMax[k] : 0; b.style.setProperty('--p', f); b.classList.toggle('ready', f === 0); });
  T_DASH.style.setProperty('--p', clamp(curDash / (p.dashMax || 1), 0, 1));
  const b = []; if (p.buffs.power > 0) b.push(['Overclock', p.buffs.power, 0, 'ic_flame']); if (p.buffs.haste > 0) b.push(['Burst', p.buffs.haste, 0, 'ic_round']); if (p.buffs.citation > 0) b.push(['Cited', p.buffs.citation, 0, 'ic_lock']); if (p.buffs.homing > 0) b.push(['Lock-on', p.buffs.homing, 0, 'ic_ember']); if (G.shield) b.push(['Dome', G.shield.t, 0, 'ic_guard']); if (p.slowT > 0) b.push(['Slow pool', p.slowT, 1, 'ic_void']);
  const ST_ICON = { burn: 'ic_flame', poison: 'ic_toxin' };
  for (const k of ['slow', 'burn', 'poison', 'confuse', 'stun', 'timeslow', 'mark', 'fracture']) if (p.st8[k] > 0) b.push([STATUS[k].label, p.st8[k], 1, ST_ICON[k] || 'ic_void']);
  hud.buffs.innerHTML = b.map(([n, t, bad, ic]) => `<span class="${bad ? 'bad' : ''}" title="${n}"><img src="${iconURL(ic)}" alt="">${t.toFixed(1)}s</span>`).join('');
  if (p.hero.quota) hud.quota.innerHTML = `<b>Requests</b><span style="--q:${1 - p.shots / p.hero.quota}"></span>`;
  if (p.hero.id === 'glm') hud.modeTag.textContent = p.glm === 'zh' ? '中 · spread' : 'EN · pierce';
  const left = G.enemies.filter(e => e.alive && !e.boss).length, P = world.puzzle;
  const isFinal = G.runMode !== 'endless' && G.floor >= FLOORS;
  hud.objective.textContent = G.stage === 'wings' ? (G.rival && G.rival.alive ? `Defeat ${G.rival.name} and clear both passages · ${left} hostiles` : `Clear both passages · ${left} hostiles left`)
    : G.stage === 'gate' ? 'Vault unsealed — enter the boss vault' : G.stage === 'boss' ? `Defeat ${G.bosses.filter(b => b.alive).map(b => b.name).join(' + ')}` : isFinal ? 'The Override is broken — enter the portal' : 'Portal open — descend';
  const chips = [];
  chips.push(`<span class="${P.solved ? 'ok' : P.idx ? 'hot' : ''}">Circuit ${P.idx}/${P.steps.length} · ${P.steps.map((s, i) => `<b style="color:${i < P.idx ? 'var(--good)' : 'inherit'}">${s === 'north' ? 'N' : 'S'}</b>`).join('→')}</span>`);
  chips.push(`<span class="${world.trapsOff ? 'ok' : 'hot'}">${world.trapsOff ? 'Traps offline' : G.sector.trap[0].toUpperCase() + G.sector.trap.slice(1) + ' traps live'}</span>`);
  if (world.secret) chips.push(`<span class="${G.cache && G.cache.claimed ? 'ok' : world.sealOpen ? 'hot' : ''}">${G.cache && G.cache.claimed ? 'Cache claimed' : world.sealOpen ? 'Secret open' : 'Sealed annex'}</span>`);
  chips.push(`<span class="${world.gateOpen ? 'ok' : ''}">Vault ${world.gateOpen ? 'open' : 'sealed'}</span>`);
  hud.chips.innerHTML = chips.join('');
  const aliveBosses = G.bosses.filter(e => e.alive);
  const newBosses = aliveBosses.filter(e => !seenBossUids.has(e.uid));
  if (newBosses.length) {
    newBosses.forEach(e => seenBossUids.add(e.uid));
    if (newBosses.length === 1) showBossIntro(newBosses[0]);
    else showBossIntro({ name: newBosses.map(e => e.name).join(' & '), sub: 'DUAL VAULT GUARDIANS', color: newBosses[0].color });
  }
  const bars = [...aliveBosses, ...(G.rival && G.rival.alive && G.rival.aggro ? [G.rival] : [])];
  const key = bars.map(e => e.uid).join(',');
  if (key !== bossKey) { bossKey = key; hud.bossbars.innerHTML = bars.map(e => `<div class="bb" style="--bc:#${e.color.toString(16).padStart(6, '0')}"><b>${e.name}</b><small>${e.sub || ''}</small><div class="track"><span class="hp-ghost" id="bg${e.uid}"></span><i id="bf${e.uid}"></i>${e.boss ? '<em style="left:66%"></em><em style="left:33%"></em>' : ''}</div></div>`).join(''); }
  for (const e of bars) {
    const f = clamp(e.hp / e.maxHp, 0, 1);
    const el = document.getElementById('bf' + e.uid); if (el) el.style.transform = `scaleX(${f})`;
    const bg = document.getElementById('bg' + e.uid); if (bg) bg.style.width = (f * 100).toFixed(2) + '%';
  }
  const sw = G.nearSwitch;
  hud.prompt.hidden = !sw; $('#tUse').hidden = !(sw && IS_TOUCH);
  if (sw) hud.prompt.querySelector('span').textContent = P.solved ? 'Circuit solved' : `Use ${sw.id === 'north' ? 'upper' : 'lower'} relay`;
  drawMinimap();
}
const mm = document.getElementById('minimap'), mmc = mm.getContext('2d');
function drawMinimap() {
  const W = world.W, H = world.H, S = mm.width, p = G.p, R = 26, cell = S / (R * 2), ptx = p.x / TILE, ptz = p.z / TILE;
  const B = BIOMES[world.biome];
  mmc.clearRect(0, 0, S, S); mmc.fillStyle = 'rgba(23,18,15,0.9)'; mmc.fillRect(0, 0, S, S);
  for (let y = Math.floor(ptz - R); y < ptz + R; y++) for (let x = Math.floor(ptx - R); x < ptx + R; x++) {
    if (x < 0 || y < 0 || x >= W || y >= H) continue; const i = y * W + x; if (!world.explored[i]) continue;
    const g = world.grid[i];
    if (g === T_FLOOR) mmc.fillStyle = 'rgba(214,190,150,0.42)'; else if (g === T_GATE) mmc.fillStyle = B.accent; else if (g === T_SEAL) mmc.fillStyle = 'rgba(255,209,102,.5)'; else continue;
    mmc.fillRect((x - ptx + R) * cell, (y - ptz + R) * cell, cell + 0.5, cell + 0.5);
  }
  const dot = (wx, wz, c, r, always) => { let x = wx / TILE - ptx + R, z = wz / TILE - ptz + R; if (!always && (x < 0 || z < 0 || x > R * 2 || z > R * 2)) return; x = clamp(x, 1.5, R * 2 - 1.5); z = clamp(z, 1.5, R * 2 - 1.5); mmc.fillStyle = c; mmc.beginPath(); mmc.arc(x * cell, z * cell, r, 0, 7); mmc.fill(); };
  for (const tr of world.traps) if (world.explored[tr.ty * W + tr.tx]) { mmc.strokeStyle = world.trapsOff ? 'rgba(120,120,120,.5)' : '#ff8a5a'; mmc.beginPath(); mmc.arc((tr.x / TILE - ptx + R) * cell, (tr.z / TILE - ptz + R) * cell, 2.5, 0, 7); mmc.stroke(); }
  for (const sw of world.switches) dot(sw.x, sw.z, sw.on ? '#3ff0a8' : B.accent, 3, true);
  for (const e of G.enemies) { if (!e.alive) continue; const ex = worldToTile(e.x), ez = worldToTile(e.z); if (!e.boss && !world.explored[ez * W + ex]) continue; dot(e.x, e.z, e.boss ? '#ff4f9a' : e.rival ? '#ffd166' : '#ff4a5a', e.boss ? 3.5 : e.rival ? 3 : 1.6, e.boss); }
  if (G.cache && world.sealOpen && !G.cache.claimed) dot(G.cache.x, G.cache.z, '#ffd166', 3, true);
  if (G.portalOpen) dot(world.portal.x, world.portal.z, '#f2cf6a', 4, true);
  else if (world.gateOpen && G.stage === 'gate') { const [vx, vz] = roomCenter(world.vault); dot(vx, vz, B.glow, 3.5, true); }
  mmc.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--hero') || '#fff';
  mmc.beginPath(); mmc.arc(R * cell, R * cell, 3.5, 0, 7); mmc.fill();
  const a = Math.atan2(p.aimZ, p.aimX); mmc.strokeStyle = mmc.fillStyle; mmc.beginPath(); mmc.moveTo(R * cell, R * cell); mmc.lineTo(R * cell + Math.cos(a) * 9, R * cell + Math.sin(a) * 9); mmc.stroke();
}
let toastT = null;
function toast(html, icon = 'ic_lock') { const t = $('#toast'); t.innerHTML = `<img class="ti" src="${iconURL(icon)}" alt="">` + html; t.classList.remove('on'); void t.offsetWidth; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2000); }
let bannerT = null;
function showBanner(a, b) { const el = $('#banner'); el.innerHTML = `<h3>${a}</h3><p>${b}</p>`; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); clearTimeout(bannerT); bannerT = setTimeout(() => el.classList.remove('on'), 2600); }

/* ---------- Achievement toast queue ---------- */
const achQueue = [];
let achBusy = false;
function pumpAchToast() {
  if (achBusy || !achQueue.length) return;
  achBusy = true;
  const ach = achQueue.shift();
  const el = $('#achToast');
  el.innerHTML = `<img src="${iconURL(ach.icon || 'ic_lock')}" alt=""><div><div class="ach-k">Achievement Unlocked</div><div class="ach-t">${ach.title}</div><div class="ach-d">${ach.desc}</div></div><div class="ach-xp">+${ach.xp} XP</div>`;
  el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  setTimeout(() => { el.classList.remove('on'); achBusy = false; pumpAchToast(); }, 3200);
}
window.__onAchievement = ach => { achQueue.push(ach); pumpAchToast(); refreshMetaUI(); };

/* ---------- level-up draft (Daily deterministic + Endless Overdrive fallback) ---------- */
const OVERDRIVE_UPGRADES = [
  { id: 'od_power', name: 'Overdrive: Power',    desc: '+12% damage & +20 max HP (heal 20)', max: 99, repeatable: true, apply: p => { p.mods.dmg *= 1.12; p.maxHp += 20; p.hp = Math.min(p.maxHp, p.hp + 20); } },
  { id: 'od_vel',   name: 'Overdrive: Velocity', desc: '+10% crit chance & +10% move speed', max: 99, repeatable: true, apply: p => { p.mods.crit += 0.1; p.mods.spd *= 1.1; } },
  { id: 'od_reset', name: 'Overdrive: Surge',    desc: '-15% skill cooldowns & full heal',   max: 99, repeatable: true, apply: p => { p.mods.cd *= 0.85; p.hp = p.maxHp; } },
];
function openLevelUp() {
  G.mode = 'levelup'; AUDIO.sfx.level(); HAPTICS.medium();
  const p = G.p; const pool = UPGRADES.filter(u => (p.picks[u.id] || 0) < u.max);
  const rng = G.runMode === 'daily' ? mulberry(((G.runSeed || 1) + p.level * 137) | 0) : rand;
  const pick3 = [];
  while (pick3.length < 3 && pool.length) pick3.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  if (pick3.length < 3) {
    const od = OVERDRIVE_UPGRADES.slice();
    while (pick3.length < 3 && od.length) pick3.push(od.splice(Math.floor(rng() * od.length), 1)[0]);
  }
  $('#lvlNum').textContent = p.level;
  const box = $('#cards'); box.innerHTML = '';
  pick3.forEach((u, i) => {
    const b = document.createElement('button'); b.className = 'card'; b.id = 'up-' + u.id;
    b.style.setProperty('--ci', i);
    const have = p.picks[u.id] || 0;
    const pips = u.repeatable ? `OVERDRIVE ×${have + 1}` : `${'◆'.repeat(have)}${'◇'.repeat(u.max - have)}`;
    b.innerHTML = `<kbd>${i + 1}</kbd><h4>${u.name}</h4><p>${u.desc}</p><span class="pips">${pips}</span>`;
    b.onclick = () => chooseUpgrade(u); box.appendChild(b);
  });
  G.levelChoices = pick3; show('#hud', '#levelup');
}
function chooseUpgrade(u) {
  const p = G.p; u.apply(p); p.picks[u.id] = (p.picks[u.id] || 0) + 1; AUDIO.sfx.pickup(); HAPTICS.light();
  G.pendingLevels--; G.levelChoices = null;
  if (G.pendingLevels > 0) openLevelUp(); else { G.mode = 'play'; show('#hud'); }
}

/* ---------- run flow ---------- */
function triggerStartRun() {
  if (typeof SETTINGS !== 'undefined' && !SETTINGS.get().seenTutorial && !navigator.webdriver) {
    openTutorial(() => startRun());
  } else {
    startRun();
  }
}
async function startRun() {
  AUDIO.init(); AUDIO.sfx.ui();
  const h = HERO_BY_ID[selected]; G.hero = h;
  $('#btnStart').disabled = true; $('#btnStart').textContent = 'Loading…';
  try { await loadAgent(h.id); } catch (e) { $('#btnStart').textContent = 'Retry'; $('#btnStart').disabled = false; return; }
  $('#btnStart').disabled = false; setRunMode(selectedMode);
  if (G.p) disposePlayer();
  G.runMode = selectedMode;
  G.dailyMod = G.runMode === 'daily' && typeof DAILY !== 'undefined' ? DAILY.todayMod() : null;
  G.runSeed = G.runMode === 'daily' && typeof DAILY !== 'undefined' ? DAILY.todaySeed() : ((Math.random() * 1e6) | 0);
  G.p = createPlayer(h);
  G.combo = G.comboT = G.bestCombo = 0; G.kills = 0; G.score = 0; G.dmgDealt = 0; G.runTime = 0; G.pendingLevels = 0; G.secretsFound = 0;
  G.hitsTaken = 0; G.damageTaken = 0; G.sectorHits = 0; G.bossHits = 0; G.bossesKilled = 0; G.circuitsSolved = 0;
  const st = typeof SETTINGS !== 'undefined' ? SETTINGS.get() : G.settings;
  input.autoFire = !!st.autofire;
  setupHudForHero(h);
  startSector(1); G.mode = 'play'; show('#hud'); setSectorHud();
  fade();
}
function disposePlayer() {
  const p = G.p; p.sprite.dispose(); scene.remove(p.light, p.shadow, p.sil, p.aim.ret, p.aim.chev); p.silMat.dispose();
  for (const g of p.ghosts) { scene.remove(g.spr); g.mat.dispose(); g.tex.dispose(); }
  G.p = null;
}
function nextFloor() {
  if (G.mode !== 'play') return;
  if (G.runMode !== 'endless' && G.floor >= FLOORS) { endRun(true); return; }
  G.mode = 'transition'; AUDIO.sfx.portal(); HAPTICS.medium(); fade(); setReact(G.p, 'jump', 0.5);
  setTimeout(() => { startSector(G.floor + 1); G.p.hp = Math.min(G.p.maxHp, G.p.hp + G.p.maxHp * 0.2); G.mode = 'play'; }, 420);
}
function fade() { const f = $('#fade'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); }
function playerDie() {
  const p = G.p; p.dead = true; G.mode = 'dying'; AUDIO.sfx.boom(); HAPTICS.heavy(); AUDIO.stopMusic();
  setReact(p, 'death', 1.1, { hold: true }); particles.emit(p.x, 1, p.z, p.hero.color, 80, { speed: 9, life: 1 });
  setTimeout(() => endRun(false), 1600);
}

let lastRunCardData = null;
function endRun(won) {
  G.mode = 'results'; AUDIO.stopMusic();
  hud.hurt?.classList.remove('low-hp');
  if (won) { AUDIO.sfx.victory?.(); HAPTICS.success(); }
  const h = G.hero; const m = Math.floor(G.runTime / 60), s = Math.floor(G.runTime % 60);
  const timeStr = `${m}:${String(s).padStart(2, '0')}`;
  let best = 0; try { best = +localStorage.getItem('ad_best_' + h.id) || 0; if (G.score > best) localStorage.setItem('ad_best_' + h.id, Math.round(G.score)); } catch (e) { }
  const rec = typeof META !== 'undefined' ? META.recordRun({
    heroId: h.id, won, floor: G.floor, score: G.score, kills: G.kills, bestCombo: G.bestCombo,
    secretsFound: G.secretsFound, hitsTaken: G.hitsTaken, bossesKilled: G.bossesKilled,
    runTime: G.runTime, runMode: G.runMode, dailyKey: G.runMode === 'daily' && typeof DAILY !== 'undefined' ? DAILY.todayKey() : null,
  }) : { gradeObj: { grade: won ? 'A' : 'B', points: 60 }, newAchievements: [], xpGained: 0, masteryLevelUp: false, masteryLevel: 1, rankUp: false, rank: 1, title: 'Intern', isNewBest: G.score > best };

  const grade = rec.gradeObj.grade;
  const gCls = { 'S+': 'g-sp', S: 'g-s', A: 'g-a', B: 'g-b', C: 'g-c' }[grade] || 'g-c';
  const gEl = $('#resGrade');
  gEl.className = 'grade-stamp ' + gCls;
  gEl.textContent = grade;

  $('#results').style.setProperty('--hc', h.css);
  $('#resTitle').textContent = won ? 'Override broken' : 'Context lost';
  $('#resSub').textContent = won
    ? `${h.name} cleared all ${FLOORS} sectors and every guardian.`
    : `${h.name} fell in ${G.sector.name} (sector ${G.floor}).`;

  const pills = [];
  if (G.runMode === 'daily' && G.dailyMod) pills.push(`<span class="res-pill" style="color:${G.dailyMod.color}">DAILY · ${G.dailyMod.name}</span>`);
  else if (G.runMode === 'endless') pills.push(`<span class="res-pill">ENDLESS · SECTOR ${G.floor}</span>`);
  else pills.push(`<span class="res-pill">CAMPAIGN</span>`);
  pills.push(`<span class="res-pill">+${rec.xpGained} XP</span>`);
  if (rec.rankUp) pills.push(`<span class="res-pill up">RANK UP · LV ${rec.rank}</span>`);
  if (rec.masteryLevelUp) pills.push(`<span class="res-pill up">MASTERY LV ${rec.masteryLevel}</span>`);
  if (rec.isNewBest) pills.push(`<span class="res-pill up">NEW BEST!</span>`);
  $('#resMetaRow').innerHTML = pills.join('');

  const c = $('#resArt'), g = c.getContext('2d'), L = BATCH.layout, T = AGENT_TEX[h.id]; g.clearRect(0, 0, 168, 168);
  const idx = won ? L.sets.cast + 2 * 4 + 2 : L.react.hurt + 1; g.drawImage(T.bodyImg, (idx % L.cols) * L.cell, Math.floor(idx / L.cols) * L.cell, L.cell, L.cell, 0, 0, 168, 168);

  const sectorVal = G.runMode === 'endless' ? `${G.floor} ∞` : `${G.floor}/${FLOORS}`;
  $('#resStats').innerHTML = [
    ['Sector', sectorVal], ['Kills', G.kills], ['Damage', Math.round(G.dmgDealt).toLocaleString()], ['Level', G.p.level],
    ['Secrets', G.secretsFound], ['Best chain', '×' + G.bestCombo], ['Time', timeStr], ['Score', Math.round(G.score).toLocaleString()],
  ].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');

  $('#resAchList').innerHTML = (rec.newAchievements || []).map(a => `<span class="res-ach-chip">★ ${a.title} (+${a.xp} XP)</span>`).join('');
  $('#btnEndless').hidden = !(won && G.runMode === 'campaign');

  lastRunCardData = { hero: h, won, grade, score: Math.round(G.score), bestCombo: G.bestCombo, floor: sectorVal, kills: G.kills, timeStr, mode: G.runMode, dailyMod: G.dailyMod, dateKey: typeof DAILY !== 'undefined' ? DAILY.todayKey() : '' };
  refreshMetaUI();
  show('#results');
}

function continueEndless() {
  if (!G.p) return;
  AUDIO.sfx.portal(); HAPTICS.success();
  selectedMode = 'endless';
  G.runMode = 'endless';
  G.p.hp = Math.min(G.p.maxHp, G.p.hp + G.p.maxHp * 0.35);
  setupHudForHero(G.hero);
  startSector(G.floor + 1);
  G.mode = 'play';
  show('#hud');
  fade();
}

/* ---------- Shareable 800x440 Run Card PNG ---------- */
async function shareRunCard() {
  if (!lastRunCardData) return;
  HAPTICS.light(); AUDIO.sfx.ui();
  const d = lastRunCardData, h = d.hero;
  const cv = document.createElement('canvas'); cv.width = 800; cv.height = 440;
  const ctx = cv.getContext('2d');
  // Background stone gradient
  const bg = ctx.createLinearGradient(0, 0, 800, 440);
  bg.addColorStop(0, '#19130e'); bg.addColorStop(1, '#0b0806');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 800, 440);
  // Hero glow
  const rad = ctx.createRadialGradient(170, 220, 10, 170, 220, 190);
  rad.addColorStop(0, h.css + '44'); rad.addColorStop(1, 'transparent');
  ctx.fillStyle = rad; ctx.fillRect(0, 0, 800, 440);
  // Gold double border
  ctx.strokeStyle = '#b88a2e'; ctx.lineWidth = 6; ctx.strokeRect(14, 14, 772, 412);
  ctx.strokeStyle = '#3d3127'; ctx.lineWidth = 2; ctx.strokeRect(24, 24, 752, 392);
  // Header
  ctx.fillStyle = '#f2cf6a'; ctx.font = '700 28px "Pixelify Sans", monospace';
  ctx.fillText('AGENT DUNGEON', 44, 66);
  ctx.fillStyle = '#a8977a'; ctx.font = '600 15px "Chakra Petch", sans-serif';
  const modeTxt = d.mode === 'daily' ? `DAILY CHALLENGE · ${d.dateKey} · ${d.dailyMod?.name || ''}` : d.mode === 'endless' ? 'ENDLESS OVERDRIVE' : 'CAMPAIGN RUN';
  ctx.fillText(modeTxt, 44, 92);
  // Hero sprite
  const T = AGENT_TEX[h.id], L = BATCH.layout;
  if (T && L) {
    const idx = d.won ? L.sets.cast + 2 * 4 + 2 : L.react.hurt + 1;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(T.bodyImg, (idx % L.cols) * L.cell, Math.floor(idx / L.cols) * L.cell, L.cell, L.cell, 44, 120, 230, 230);
  }
  // Hero name & outcome
  ctx.fillStyle = h.css; ctx.font = '700 34px "Pixelify Sans", monospace';
  ctx.fillText(h.name.toUpperCase(), 300, 152);
  ctx.fillStyle = d.won ? '#8fd85a' : '#e8434a'; ctx.font = '700 18px "Chakra Petch", sans-serif';
  ctx.fillText(d.won ? 'OVERRIDE BROKEN' : 'CONTEXT LOST', 300, 180);
  // Grade stamp
  const gCols = { 'S+': '#fff08a', S: '#f2cf6a', A: '#5ee8ff', B: '#8fd85a', C: '#c9b89c' };
  const gc = gCols[d.grade] || '#f2cf6a';
  ctx.save(); ctx.translate(690, 118); ctx.rotate(-0.12);
  ctx.fillStyle = 'rgba(12,8,6,0.9)'; ctx.fillRect(-58, -46, 116, 86);
  ctx.strokeStyle = gc; ctx.lineWidth = 5; ctx.strokeRect(-58, -46, 116, 86);
  ctx.fillStyle = gc; ctx.font = '700 58px "Pixelify Sans", monospace'; ctx.textAlign = 'center';
  ctx.fillText(d.grade, 0, 18);
  ctx.restore(); ctx.textAlign = 'left';
  // Stats boxes
  const stats = [['SCORE', d.score.toLocaleString()], ['SECTOR', d.floor], ['BEST CHAIN', '×' + d.bestCombo], ['KILLS', String(d.kills)], ['TIME', d.timeStr]];
  stats.forEach(([k, v], i) => {
    const x = 300 + (i % 3) * 155, y = 212 + Math.floor(i / 3) * 86;
    ctx.fillStyle = '#140f0c'; ctx.fillRect(x, y, 144, 72);
    ctx.strokeStyle = '#3d3127'; ctx.lineWidth = 2; ctx.strokeRect(x, y, 144, 72);
    ctx.fillStyle = '#a8977a'; ctx.font = '600 12px "Chakra Petch", sans-serif'; ctx.fillText(k, x + 12, y + 24);
    ctx.fillStyle = '#efe6d2'; ctx.font = '700 22px "Pixelify Sans", monospace'; ctx.fillText(v, x + 12, y + 54);
  });
  ctx.fillStyle = '#6a5440'; ctx.font = '600 13px "Chakra Petch", sans-serif';
  ctx.fillText('28 AI Agents · 8 Sealed Sectors · Break the Override', 44, 404);

  const shareText = `Agent Dungeon — ${h.name} scored ${d.score.toLocaleString()} (Grade ${d.grade}, Sector ${d.floor}, ×${d.bestCombo} chain) in ${modeTxt}!`;
  try {
    if (isNative() && window.Capacitor?.Plugins?.Share?.share) {
      await window.Capacitor.Plugins.Share.share({ title: 'Agent Dungeon Run Card', text: shareText, dialogTitle: 'Share Run Card' });
      toast('<b>Run Card shared!</b><span>Show off your grade</span>', 'ic_flame');
      return;
    }
    const blob = await new Promise(res => cv.toBlob(res, 'image/png'));
    const file = new File([blob], `agent-dungeon-${h.id}-${d.grade}.png`, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ title: 'Agent Dungeon Run Card', text: shareText, files: [file] });
      toast('<b>Run Card shared!</b><span>Show off your grade</span>', 'ic_flame');
      return;
    }
    if (navigator.clipboard && window.ClipboardItem) {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      toast('<b>Run Card copied!</b><span>Paste anywhere to share</span>', 'ic_flame');
      return;
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('<b>Run Card saved!</b><span>PNG downloaded</span>', 'ic_flame');
  } catch (e) {
    try {
      const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = `agent-dungeon-${h.id}.png`; a.click();
      toast('<b>Run Card saved!</b><span>PNG downloaded</span>', 'ic_flame');
    } catch (er) { }
  }
}

function pause(on) {
  if (G.mode === 'play' && on) {
    G.mode = 'paused'; show('#hud', '#pause');
    hud.hurt?.classList.remove('low-hp');
    const st = typeof SETTINGS !== 'undefined' ? SETTINGS.get() : G.settings;
    $('#optAuto').checked = !!st.autofire; $('#optShake').checked = !!st.shake;
    $('#pauseSub').textContent = `${G.sector.name} · ${G.sector.lock}`;
    $('#pauseKit').innerHTML = `<div class="kit" style="--hc:${G.hero.css}">${kitList(G.hero)}</div>`;
  } else if (G.mode === 'paused' && !on) { G.mode = 'play'; show('#hud'); }
}
function quitToMenu() { hud.hurt?.classList.remove('low-hp'); clearEntities(); if (G.p) disposePlayer(); AUDIO.stopMusic(); G.mode = 'select'; show('#select'); buildWorld(Math.floor(rand() * SECTORS.length)); buildRoster(); refreshMetaUI(); }

/* ---------- Native <dialog> Modals (Settings, Codex, Tutorial) ---------- */
const dlgSettings = $('#dlgSettings'), dlgCodex = $('#dlgCodex'), dlgTutorial = $('#dlgTutorial');

// Mandatory fallback for browsers without native <dialog closedby="any">
if (!('closedBy' in HTMLDialogElement.prototype)) {
  const outside = (e, d) => {
    const r = d.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const d of document.querySelectorAll('dialog[closedby="any"]')) {
    let pressedOut = false;
    d.addEventListener('pointerdown', e => { pressedOut = outside(e, d); });
    d.addEventListener('pointerup', e => { if (pressedOut && outside(e, d)) d.close(); pressedOut = false; });
  }
}
[dlgSettings, dlgCodex, dlgTutorial].forEach(d => d?.addEventListener('close', () => { d.returnValue = ''; }));

function syncTouchModeUI() {
  const st = typeof SETTINGS !== 'undefined' ? SETTINGS.get() : { stickMode: 'floating', autofire: false };
  $('#touch')?.classList.toggle('stick-fixed', st.stickMode === 'fixed');
  syncAutoBadge();
}
function syncAutoBadge() {
  const b = $('#autoBadge'); if (!b) return;
  const on = !!input.autoFire;
  b.classList.toggle('on', on);
  b.textContent = on ? 'AUTO ON' : 'AUTO';
  b.setAttribute('aria-pressed', on ? 'true' : 'false');
}

function syncSettingsDialog() {
  if (typeof SETTINGS === 'undefined') return;
  const st = SETTINGS.get();
  const sm = $('#setMaster'), ss = $('#setSfx'), su = $('#setMusic');
  sm.value = Math.round(st.masterVol * 100); $('#valMaster').textContent = sm.value + '%';
  ss.value = Math.round(st.sfxVol * 100); $('#valSfx').textContent = ss.value + '%';
  su.value = Math.round(st.musicVol * 100); $('#valMusic').textContent = su.value + '%';
  $('#setShake').checked = !!st.shake;
  $('#setHaptics').checked = !!st.haptics;
  $('#setAuto').checked = !!st.autofire;
  $('#setReduced').checked = !!st.reducedMotion;
  document.querySelectorAll('#segGraphics .seg-btn').forEach(b => b.classList.toggle('on', b.dataset.val === st.graphics));
  document.querySelectorAll('#segStick .seg-btn').forEach(b => b.classList.toggle('on', b.dataset.val === st.stickMode));
}
function openSettings() {
  AUDIO.init(); AUDIO.sfx.ui(); HAPTICS.light();
  syncSettingsDialog();
  if (!dlgSettings.open) dlgSettings.showModal();
}
$('#setMaster').oninput = e => { const v = +e.target.value; $('#valMaster').textContent = v + '%'; SETTINGS.set({ masterVol: v / 100 }); };
$('#setSfx').oninput = e => { const v = +e.target.value; $('#valSfx').textContent = v + '%'; SETTINGS.set({ sfxVol: v / 100 }); };
$('#setMusic').oninput = e => { const v = +e.target.value; $('#valMusic').textContent = v + '%'; SETTINGS.set({ musicVol: v / 100 }); };
$('#setShake').onchange = e => { SETTINGS.set({ shake: e.target.checked }); $('#optShake').checked = e.target.checked; HAPTICS.light(); };
$('#setHaptics').onchange = e => { SETTINGS.set({ haptics: e.target.checked }); if (e.target.checked) HAPTICS.light(); };
$('#setAuto').onchange = e => { SETTINGS.set({ autofire: e.target.checked }); $('#optAuto').checked = e.target.checked; syncAutoBadge(); HAPTICS.light(); };
$('#setReduced').onchange = e => { SETTINGS.set({ reducedMotion: e.target.checked }); HAPTICS.light(); };
document.querySelectorAll('#segGraphics .seg-btn').forEach(b => b.onclick = () => { AUDIO.sfx.ui(); HAPTICS.light(); SETTINGS.set({ graphics: b.dataset.val }); syncSettingsDialog(); });
document.querySelectorAll('#segStick .seg-btn').forEach(b => b.onclick = () => { AUDIO.sfx.ui(); HAPTICS.light(); SETTINGS.set({ stickMode: b.dataset.val }); syncSettingsDialog(); syncTouchModeUI(); });
$('#btnResetSettings').onclick = () => { AUDIO.sfx.ui(); HAPTICS.light(); SETTINGS.reset(); syncSettingsDialog(); syncTouchModeUI(); toast('<b>Settings reset</b><span>Defaults restored</span>'); };
$('#btnReplayTut').onclick = () => { dlgSettings.close(); openTutorial(); };

let codexTab = 'ach';
function renderCodexTab(tab) {
  codexTab = tab;
  document.querySelectorAll('#dlgCodex .tab-btn').forEach(b => {
    const on = b.dataset.tab === tab;
    b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  const body = $('#codexBody');
  const s = typeof META !== 'undefined' ? META.getSummary() : null;
  if (!s) { body.innerHTML = '<p>Unavailable</p>'; return; }

  if (tab === 'ach') {
    body.innerHTML = `
      <dl class="cx-stats">
        <div class="cx-stat"><dt>Rank</dt><dd>Lv ${s.rank}</dd></div>
        <div class="cx-stat"><dt>Title</dt><dd style="font-size:14px">${s.title}</dd></div>
        <div class="cx-stat"><dt>Runs / Wins</dt><dd>${s.totals.runs} / ${s.totals.wins}</dd></div>
        <div class="cx-stat"><dt>Total Kills</dt><dd>${s.totals.kills.toLocaleString()}</dd></div>
        <div class="cx-stat"><dt>Best Score</dt><dd>${s.totals.bestScore.toLocaleString()}</dd></div>
        <div class="cx-stat"><dt>Best Endless</dt><dd>${s.totals.bestEndlessFloor || '—'}</dd></div>
      </dl>
      <div class="ach-grid">${ACHIEVEMENTS.map(a => {
        const on = META.isUnlocked(a.id);
        return `<div class="ach-item${on ? ' on' : ''}"><img src="${iconURL(a.icon)}" alt=""><div><b>${a.title}</b><span>${a.desc}</span><em>${on ? 'UNLOCKED · ' : ''}+${a.xp} XP</em></div></div>`;
      }).join('')}</div>`;
  } else if (tab === 'mastery') {
    body.innerHTML = `<div class="mast-grid">${HEROES.map(h => {
      const m = META.getHeroMastery(h.id);
      return `<div class="mast-card" style="--hc:${h.css}"><img src="${agentThumbURL(h.id)}" alt=""><div><b>${h.name}</b><span>Lv ${m.level} · ${m.runs} runs · ${m.wins} wins</span><span>Best ${m.bestScore ? m.bestScore.toLocaleString() : '—'}${m.bestGrade ? ' · ' + m.bestGrade : ''}</span></div></div>`;
    }).join('')}</div>`;
  } else if (tab === 'bestiary') {
    const secHtml = SECTORS.map(sec => {
      const c = s.codex.sectors[sec.id] || { seen: 0, cleared: 0 };
      return `<div class="best-row${c.seen ? '' : ' unseen'}"><span>${sec.name}</span><b>${c.cleared} cleared</b></div>`;
    }).join('');
    const bossHtml = Object.keys(BOSS_PATTERNS).map(id => {
      const c = s.codex.bosses[id] || { seen: 0, kills: 0 };
      const label = id.replace(/_/g, ' ').replace(/\b\w/g, ch => ch.toUpperCase());
      return `<div class="best-row${c.seen ? '' : ' unseen'}"><span>${label}</span><b>${c.kills} slain</b></div>`;
    }).join('');
    const rivalHtml = RIVALS.map(r => {
      const c = s.codex.rivals[r.name] || { seen: 0, kills: 0 };
      return `<div class="best-row${c.seen ? '' : ' unseen'}"><span>${r.name}</span><b>${c.kills} slain</b></div>`;
    }).join('');
    body.innerHTML = `
      <div class="best-sec"><h3>Sealed Sectors (${SECTORS.length})</h3><div class="best-list">${secHtml}</div></div>
      <div class="best-sec"><h3>Guardians (${Object.keys(BOSS_PATTERNS).length})</h3><div class="best-list">${bossHtml}</div></div>
      <div class="best-sec"><h3>Four Locks Rivals (${RIVALS.length})</h3><div class="best-list">${rivalHtml}</div></div>`;
  } else if (tab === 'daily') {
    const mod = DAILY.todayMod(), rec = DAILY.getRecord(), reset = DAILY.timeUntilReset();
    const rows = rec.runs.length
      ? rec.runs.map((r, i) => `<div class="daily-row"><b>#${i + 1}</b><span>${r.heroName || r.heroId}</span><span>S${r.floor}</span><b>${r.grade}</b><b>${r.score.toLocaleString()}</b></div>`).join('')
      : '<p style="color:var(--dim);font-size:13px">No Daily Challenge runs recorded today yet. Claim the #1 spot!</p>';
    body.innerHTML = `
      <div class="set-row" style="margin-bottom:10px"><div><b style="color:${mod.color};font-family:var(--f-display)">${mod.badge} · ${mod.name}</b><small>${mod.desc}</small></div><span class="badge">${rec.dateKey} · Resets ${reset.text}</span></div>
      <div class="daily-board">${rows}</div>`;
  }
}
function openCodex(tab = 'ach') {
  AUDIO.init(); AUDIO.sfx.ui(); HAPTICS.light();
  renderCodexTab(tab);
  if (!dlgCodex.open) dlgCodex.showModal();
}
document.querySelectorAll('#dlgCodex .tab-btn').forEach(b => b.onclick = () => { AUDIO.sfx.ui(); HAPTICS.light(); renderCodexTab(b.dataset.tab); });

let pendingTutCallback = null;
function openTutorial(onDone = null) {
  pendingTutCallback = onDone;
  const cards = IS_TOUCH ? [
    ['01 · MOVE & AIM', 'Floating Twin-Sticks', 'Touch anywhere on the left half to move, and the right half to aim & fire. Toggle Auto-Fire anytime with the AUTO pill.'],
    ['02 · 7-MOVE KIT', 'Skill Arc & Dash', 'Tap the radial skill buttons around your right thumb for Burst, Arc, Beam, Pulse, Summon & Ultimate. Use DASH to dodge through bullets.'],
    ['03 · RELAYS & BOSSES', 'Solve & Overdrive', 'Clear both passages to unseal the Boss Vault. Tap USE at relay switches in N/S order to disable traps and unlock secret caches!'],
  ] : [
    ['01 · MOVE & AIM', 'WASD + Mouse', 'Move with WASD or Arrow keys. Aim with the mouse and hold LMB to fire (or press T to toggle Auto-Fire).'],
    ['02 · 7-MOVE KIT', 'Skills & Dash', 'Trigger RMB Burst, Q Arc, E Beam, C Pulse, F Summon, and R Ultimate. Press Space to Dash through enemy volleys.'],
    ['03 · RELAYS & BOSSES', 'Solve & Overdrive', 'Clear both passages to unseal the Boss Vault. Press E at relay switches in N/S sequence to shut down traps and open secret caches!'],
  ];
  $('#tutCards').innerHTML = cards.map(([k, t, p]) => `<div class="tut-card"><span class="tut-num">${k}</span><h3>${t}</h3><p>${p}</p></div>`).join('');
  if (!dlgTutorial.open) dlgTutorial.showModal();
}
dlgTutorial.addEventListener('close', () => {
  if (typeof SETTINGS !== 'undefined') SETTINGS.set({ seenTutorial: true });
  const cb = pendingTutCallback; pendingTutCallback = null;
  if (cb) cb();
});

/* ---------- input ---------- */
const keymap = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };
const moveKeys = { KeyQ: 'sweeping_arc', KeyC: 'area_pulse', KeyF: 'summon', KeyR: 'ultimate', KeyX: 'ultimate', Digit2: 'rapid_fire', Digit3: 'sweeping_arc', Digit4: 'piercing_beam', Digit5: 'area_pulse', Digit6: 'summon', Digit7: 'ultimate' };
window.addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]')) return;
  if (keymap[e.code]) { input[keymap[e.code]] = 1; if (G.mode === 'play') e.preventDefault(); }
  if (G.mode === 'play') {
    if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') { input.dash = true; e.preventDefault(); }
    if (moveKeys[e.code]) input.moves[moveKeys[e.code]] = true;
    if (e.code === 'KeyE') { if (G.nearSwitch) input.interact = true; else input.moves.piercing_beam = true; }
    if (e.code === 'KeyT') { const next = !input.autoFire; input.autoFire = next; if (typeof SETTINGS !== 'undefined') SETTINGS.set({ autofire: next }); syncAutoBadge(); toast(`<b>Auto-fire ${next ? 'on' : 'off'}</b><span>Press T to toggle</span>`); }
  }
  if (e.code === 'Escape' || e.code === 'KeyP') pause(G.mode === 'play');
  if (G.mode === 'levelup' && G.levelChoices && /Digit[123]/.test(e.code)) { const u = G.levelChoices[+e.code.slice(5) - 1]; if (u) chooseUpgrade(u); }
  if (G.mode === 'select' && e.code === 'Enter') triggerStartRun();
  if (G.mode === 'title' && (e.code === 'Enter' || e.code === 'Space')) goSelect();
  if (G.mode === 'select' && (e.code === 'ArrowRight' || e.code === 'ArrowLeft')) { const list = HEROES.filter(h => cohort === 'all' || h.cohort === cohort); const i = list.findIndex(h => h.id === selected); selected = list[(i + (e.code === 'ArrowRight' ? 1 : list.length - 1)) % list.length].id; renderDetail(); document.getElementById('hero-' + selected)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
});
window.addEventListener('keyup', e => { if (keymap[e.code]) input[keymap[e.code]] = 0; });
canvas.addEventListener('mousemove', e => { input.cx = e.clientX; input.cy = e.clientY; input.mouseIn = true; });
canvas.addEventListener('mousedown', e => { if (e.button === 0) input.fire = true; if (e.button === 2) input.moves.rapid_fire = true; if (e.button === 1) { input.moves.ultimate = true; e.preventDefault(); } });
window.addEventListener('mouseup', e => { if (e.button === 0) input.fire = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());

function suspendApp() {
  input.fire = false; input.up = input.down = input.left = input.right = 0;
  input.stickMove = [0, 0]; input.stickAim = [0, 0]; input.stickAimOn = false;
  pause(true);
  AUDIO.suspend?.();
}
function resumeApp() { AUDIO.resume?.(); }
window.addEventListener('blur', suspendApp);
window.addEventListener('focus', resumeApp);
document.addEventListener('visibilitychange', () => { if (document.hidden) suspendApp(); else resumeApp(); });

/* Capacitor Android hardware back button & app lifecycle */
if (window.Capacitor?.Plugins?.App?.addListener) {
  window.Capacitor.Plugins.App.addListener('appStateChange', ({ isActive }) => {
    if (!isActive) suspendApp(); else resumeApp();
  });
  window.Capacitor.Plugins.App.addListener('backButton', () => {
    const openDlg = document.querySelector('dialog[open]');
    if (openDlg) { openDlg.close(); return; }
    if (G.mode === 'paused') { pause(false); return; }
    if (G.mode === 'play') { pause(true); return; }
    if (G.mode === 'select' || G.mode === 'results') {
      if (G.mode === 'results') { clearEntities(); if (G.p) disposePlayer(); }
      G.mode = 'title'; show('#title'); refreshMetaUI(); return;
    }
    if (G.mode === 'title') { window.Capacitor.Plugins.App.exitApp?.(); }
  });
}

/* ---------- Console-grade Floating & Fixed Twin-Stick Touch ---------- */
function bindStick(zoneEl, stickEl, onMove, onEnd) {
  const knob = stickEl.querySelector('.knob');
  let id = null, cx = 0, cy = 0;
  const R = 46;
  const isFloating = () => (typeof SETTINGS !== 'undefined' ? SETTINGS.get().stickMode : 'floating') === 'floating';

  function start(e, floatingOrigin) {
    if (id !== null) return;
    id = e.pointerId;
    (floatingOrigin ? zoneEl : stickEl).setPointerCapture(id);
    if (floatingOrigin && isFloating()) {
      const half = stickEl.offsetWidth / 2 || 56;
      const padX = half + 12, padY = half + 12;
      cx = clamp(e.clientX, padX, window.innerWidth - padX);
      cy = clamp(e.clientY, padY, window.innerHeight - padY);
      stickEl.style.left = (cx - half) + 'px';
      stickEl.style.top = (cy - half) + 'px';
      stickEl.style.right = 'auto';
      stickEl.style.bottom = 'auto';
      stickEl.classList.add('floating-active');
    } else {
      const r = stickEl.getBoundingClientRect();
      cx = r.left + r.width / 2; cy = r.top + r.height / 2;
      stickEl.classList.add('floating-active');
    }
    move(e);
    e.preventDefault();
  }
  function move(e) {
    if (e.pointerId !== id) return;
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const l = Math.hypot(dx, dy);
    if (l > R) { dx = dx / l * R; dy = dy / l * R; }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    onMove(dx / R, dy / R);
  }
  function end(e) {
    if (e.pointerId !== id) return;
    id = null;
    knob.style.transform = '';
    stickEl.classList.remove('floating-active');
    stickEl.style.left = stickEl.style.top = stickEl.style.right = stickEl.style.bottom = '';
    onEnd();
  }
  zoneEl.addEventListener('pointerdown', e => { if (isFloating()) start(e, true); });
  zoneEl.addEventListener('pointermove', move);
  zoneEl.addEventListener('pointerup', end);
  zoneEl.addEventListener('pointercancel', end);
  stickEl.addEventListener('pointerdown', e => start(e, isFloating()));
  stickEl.addEventListener('pointermove', move);
  stickEl.addEventListener('pointerup', end);
  stickEl.addEventListener('pointercancel', end);
}
bindStick($('#touchZoneL'), $('#stickL'), (x, y) => { input.stickMove = [x, y]; }, () => { input.stickMove = [0, 0]; });
bindStick($('#touchZoneR'), $('#stickR'), (x, y) => { input.stickAim = [x, y]; input.stickAimOn = true; }, () => { input.stickAim = [0, 0]; input.stickAimOn = false; });

T_DASH.addEventListener('pointerdown', e => { input.dash = true; HAPTICS.light(); e.preventDefault(); e.stopPropagation(); });
$('#tUse').addEventListener('pointerdown', e => { input.interact = true; HAPTICS.light(); e.preventDefault(); e.stopPropagation(); });
$('#tPause').addEventListener('click', e => { HAPTICS.light(); AUDIO.sfx.ui(); pause(true); e.stopPropagation(); });
$('#autoBadge').addEventListener('click', e => {
  HAPTICS.light(); AUDIO.sfx.ui();
  const next = !input.autoFire;
  input.autoFire = next;
  if (typeof SETTINGS !== 'undefined') SETTINGS.set({ autofire: next });
  syncAutoBadge();
  e.stopPropagation();
});
syncTouchModeUI();

/* ---------- buttons ---------- */
function goSelect() { AUDIO.init(); AUDIO.sfx.ui(); HAPTICS.light(); G.mode = 'select'; show('#select'); setRunMode(selectedMode); buildRoster(); document.getElementById('hero-' + selected)?.scrollIntoView({ block: 'nearest' }); }
$('#btnPlay').onclick = () => { if (selectedMode === 'daily') selectedMode = 'campaign'; goSelect(); };
$('#btnDaily').onclick = () => { selectedMode = 'daily'; goSelect(); };
$('#btnCodex').onclick = () => openCodex('ach');
$('#btnCodexSel').onclick = () => openCodex('ach');
$('#btnSettings').onclick = openSettings;
$('#btnSettingsSel').onclick = openSettings;
$('#btnSettingsPause').onclick = openSettings;
$('#btnStart').onclick = triggerStartRun;
$('#btnBack').onclick = () => { HAPTICS.light(); AUDIO.sfx.ui(); G.mode = 'title'; show('#title'); refreshMetaUI(); };
$('#btnResume').onclick = () => { HAPTICS.light(); pause(false); };
$('#btnQuit').onclick = () => { HAPTICS.light(); quitToMenu(); };
$('#btnAgain').onclick = () => { HAPTICS.light(); startRun(); };
$('#btnEndless').onclick = continueEndless;
$('#btnShare').onclick = shareRunCard;
$('#btnRoster').onclick = () => { HAPTICS.light(); quitToMenu(); };
$('#optAuto').onchange = e => { input.autoFire = e.target.checked; if (typeof SETTINGS !== 'undefined') SETTINGS.set({ autofire: e.target.checked }); syncAutoBadge(); };
$('#optShake').onchange = e => { if (typeof SETTINGS !== 'undefined') SETTINGS.set({ shake: e.target.checked }); else G.settings.shake = e.target.checked; };

const muteBtns = document.querySelectorAll('#muteTitle, #muteSel, #mutePause');
function syncMute() { muteBtns.forEach(b => { b.textContent = AUDIO.muted ? 'Sound off' : 'Sound on'; b.setAttribute('aria-pressed', AUDIO.muted ? 'true' : 'false'); }); }
muteBtns.forEach(b => b.onclick = () => { AUDIO.init(); AUDIO.toggleMute(); HAPTICS.light(); syncMute(); });
syncMute();

/* Subtle desktop button hover SFX (throttled, respects mute) */
if (!IS_TOUCH) {
  let lastHoverT = 0, lastHoverEl = null;
  document.addEventListener('pointerover', e => {
    const btn = e.target.closest?.('button, .card, .tile');
    if (!btn || btn === lastHoverEl || btn.disabled) return;
    lastHoverEl = btn;
    const now = performance.now();
    if (now - lastHoverT > 70 && !AUDIO.muted) {
      lastHoverT = now;
      AUDIO.sfx.uiHover?.();
    }
  });
  document.addEventListener('pointerout', e => {
    if (lastHoverEl && !e.relatedTarget?.closest?.('button, .card, .tile')) lastHoverEl = null;
  });
}

/* ---------- PWA: offline cache + install prompt ---------- */
let installEvt = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  if (isNative()) return;
  installEvt = e; $('#btnInstall').hidden = false;
});
$('#btnInstall').onclick = async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; $('#btnInstall').hidden = true; };
if (isNative()) $('#btnInstall').hidden = true;
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !navigator.webdriver && !isNative()) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
}

/* ---------- title backdrop: drift slowly across a generated sector ---------- */
let titleAngle = 0;
function titleCamera(dt) {
  titleAngle += dt * 0.05; const r = world.rooms.find(r => r.zone === 'vault') || world.rooms[0]; const [cx, cz] = roomCenter(r);
  placeCamera(cx - 14 + Math.sin(titleAngle) * 16, cz + Math.sin(titleAngle * 0.7) * 6);
}

/* ---------- main loop ---------- */
let lastT = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  G.time += dt;
  if (input.mouseIn) [input.mouseX, input.mouseY] = cssToNdc(input.cx, input.cy);
  if (G.mode === 'play' || G.mode === 'dying' || G.mode === 'transition') {
    let gdt = dt;
    if (G.hitstop > 0) { G.hitstop -= dt; gdt = dt * 0.15; }
    if (G.mode === 'play') {
      G.runTime += gdt;
      updatePlayer(gdt); updateFlow(); updateEnemies(gdt); updateSpecialAreas(gdt); updateTraps(gdt); updateTelegraphs(gdt); updateDelayed(gdt); updateProgress();
      if (G.pendingLevels > 0 && G.mode === 'play') openLevelUp();
    } else if (G.p) { const [idx, flip, lift] = agentFrame(G.p, gdt); G.p.sprite.set(idx, flip); G.p.sprite.spr.position.set(G.p.x, lift, G.p.z); }
    updatePlayerProj(gdt); updateEnemyBullets(G.mode === 'play' ? gdt : 0); updateSummons(gdt); updateFxAll(gdt); updateRings(gdt); updateLines(gdt); updatePickups(gdt); updateCorpses(gdt);
    updateSmears(gdt); updateFlashLights(gdt); updateProps(gdt); updateCombo(dt);
    particles.update(gdt); updateWorld(gdt, G.p.x, G.p.z, G.time); ambient(gdt, G.p.x, G.p.z); updateCamera(dt); updateFloatText(dt); updateHud(dt);
  } else if (G.mode === 'levelup' || G.mode === 'paused') {
    updateCamera(0); updateFloatText(0); SHARED_T.value = G.time;
  } else if (world.rooms.length) {
    titleCamera(dt); updateWorld(dt, camera.position.x, camera.position.z, G.time); particles.update(dt);
    const [cx, cz] = roomCenter(world.rooms.find(r => r.zone === 'vault') || world.rooms[0]); ambient(dt, cx, cz, 1.6);
    drawPreview(dt);
  }
  const pb = pixelBlit.material.uniforms.uHurt;
  pb.value = G.p && (G.mode === 'play' || G.mode === 'dying') ? Math.max((G.hurtT || 0) / 0.22 * 0.35, G.p.hp / G.p.maxHp < 0.3 ? 0.1 + Math.sin(G.time * 5) * 0.06 : 0) : 0;
  tickPix(dt); PIX.weather?.update(dt, G.time);
  renderFrame(dt);
}
/* biome atmosphere: embers, snow, spores, stars... */
function ambient(dt, x, z, k = 1) {
  const B = BIOMES[world.biome]; if (!B) return;
  const st = typeof SETTINGS !== 'undefined' ? SETTINGS.get() : null;
  if (st && (st.graphics === 'low' || st.reducedMotion)) return;
  const n = dt * (st && st.graphics === 'med' ? 8 : 14) * k;
  for (let i = 0; i < n; i++) {
    const px = x + rr(-16, 16), pz = z + rr(-12, 12);
    switch (B.particle) {
      case 'embers': particles.emit(px, 0.2, pz, rand() < 0.5 ? 0xff7a2a : 0xffc860, 1, { speed: 0.4, life: 2.2, size: 0.18, grav: -0.9, lift: 0.6 }); break;
      case 'snow': particles.emit(px, 6, pz, 0xeaf8ff, 1, { speed: 0.3, life: 3.5, size: 0.16, grav: 1.2, lift: 0, drag: 1 }); break;
      case 'spores': particles.emit(px, 0.6, pz, rand() < 0.6 ? 0x9bea52 : 0xe1e87d, 1, { speed: 0.3, life: 3, size: 0.2, grav: -0.25, lift: 0.3 }); break;
      case 'stars': particles.emit(px, rr(0.5, 4), pz, rand() < 0.5 ? 0xb976ff : 0x68d7fe, 1, { speed: 0.1, life: 2.5, size: 0.14, grav: 0, lift: 0 }); break;
      case 'sparks': if (rand() < 0.4) particles.emit(px, 2, pz, 0xffd060, 1, { speed: 2, life: 0.7, size: 0.12, grav: 8, lift: 1 }); break;
      case 'dust': particles.emit(px, rr(0.3, 3), pz, 0xf0c77e, 1, { speed: 0.2, life: 3, size: 0.13, grav: -0.1, lift: 0.1 }); break;
      case 'wisps': particles.emit(px, 0.4, pz, 0xad6bfa, 1, { speed: 0.2, life: 2.5, size: 0.24, grav: -0.5, lift: 0.3 }); break;
      default: particles.emit(px, rr(0.3, 2.5), pz, 0x21c8f1, 1, { speed: 0.2, life: 2, size: 0.12, grav: -0.2, lift: 0.2 });
    }
  }
}

/* ---------- boot ---------- */
async function boot() {
  show('#loading'); resize();
  buildProceduralTextures(); buildMaterials(); initEnemyGeo(); initPropGeo(); initModelGeo(); initHud(); initFlashLights();
  try { await loadAtlases(f => { $('#loadFill').style.transform = `scaleX(${f})`; }); }
  catch (err) { $('#loadMsg').textContent = err.message + '. Reload the page to try again.'; return; }
  await initPix(); pixUiKit(); resize();
  buildWorld(Math.floor(rand() * SECTORS.length));
  $('#lineup').innerHTML = ['caret', 'claude', 'snarkbit', 'devin', 'prismara', 'openclaw', 'lunaris', 'cursor', 'rendclaw'].map((id, i) => `<img src="${agentThumbURL(id)}" alt="" style="--i:${i}">`).join('');
  refreshMetaUI();
  setInterval(refreshMetaUI, 30000);
  G.mode = 'title'; show('#title');
  loadAgent(selected).catch(() => { });
  requestAnimationFrame(frame);
}
boot();
// debug / QA hooks
window.__AD = { G, input, startRun, HEROES, world, BATCH: () => BATCH, get selected() { return selected; }, set selected(v) { selected = v; },
  META: typeof META !== 'undefined' ? META : null,
  DAILY: typeof DAILY !== 'undefined' ? DAILY : null,
  SETTINGS: typeof SETTINGS !== 'undefined' ? SETTINGS : null,
  openSettings, openCodex, setRunMode, showBossIntro, showKillStreak,
  move: k => G.p && useMove(G.p, k), killAll: () => G.enemies.slice().forEach(e => { if (!e.boss && e.alive) killEnemy(e); }), next: () => nextFloor(),
  damageBoss: f => G.bosses.forEach(b => { if (b.alive) { b.invuln = 0; b.intro = 0; damageEnemy(b, b.maxHp * f, false); } }), toVault: () => { const [x, z] = roomCenter(world.vault); G.p.x = x - 6; G.p.z = z; },
  toPortal: () => { G.p.x = world.portal.x; G.p.z = world.portal.z; }, solve: () => { for (const s of world.puzzle.steps) interactSwitch(world.switches.find(w => w.id === s)); }, god: () => { G.p.maxHp = G.p.hp = 99999; }, sector: n => startSector(n), spawnBoss: (id, dx = 0, dz = -7) => { const b = spawnBoss(id, G.p.x + dx, G.p.z + dz, 0, 1); b.intro = 0; b.invuln = 0; b.hp = b.maxHp = 1e9; G.stage = 'boss'; return b.uid; }, spawnCPU: (t, dx, dz) => spawnEnemy(t, G.p.x + dx, G.p.z + dz).uid,
  hitProp: pr => damageProp(pr, 999),
  PIX,
  clearBosses: () => { G.enemies.filter(e => e.boss).forEach(removeEnemyVisuals); G.enemies = G.enemies.filter(e => !e.boss); G.bosses = []; G.corpses.forEach(c => removeEnemyVisuals(c.e)); G.corpses = []; ringPool.forEach(r => { r.alive = false; r.m.visible = false; }); } };
