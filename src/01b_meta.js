/* ------------------------------------------------------------------
   META & SYSTEMS: persistent settings, Daily Challenge deterministic
   seeds & modifiers, 18 achievements, player rank/XP, per-hero
   mastery, codex/bestiary, and S+..C run grading
------------------------------------------------------------------- */

/* ---------- SETTINGS ---------- */
const SETTINGS = (() => {
  const KEY = 'ad_settings';
  const DEFAULTS = {
    masterVol: 0.85,
    sfxVol: 0.8,
    musicVol: 0.5,
    shake: true,
    reducedMotion: false,
    haptics: true,
    autofire: false,
    graphics: 'high',
    stickMode: 'floating',
    seenTutorial: false,
  };
  let state = { ...DEFAULTS };
  let lastGraphics = state.graphics;

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          state = { ...DEFAULTS, ...parsed };
        }
      } else {
        // Migrate legacy keys on first run
        const legShake = localStorage.getItem('ad_shake');
        if (legShake === '0') state.shake = false;
        const legMuted = localStorage.getItem('ad_muted');
        if (legMuted === '1') state.masterVol = 0;
        save();
      }
    } catch (e) { }
    if (!['high', 'med', 'low'].includes(state.graphics)) state.graphics = 'high';
    if (!['floating', 'fixed'].includes(state.stickMode)) state.stickMode = 'floating';
    lastGraphics = state.graphics;
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      localStorage.setItem('ad_shake', state.shake ? '1' : '0');
    } catch (e) { }
  }

  function apply() {
    if (typeof AUDIO !== 'undefined' && AUDIO.setVolumes) {
      AUDIO.setVolumes({ master: state.masterVol, sfx: state.sfxVol, music: state.musicVol });
    }
    if (typeof G !== 'undefined' && G.settings) {
      Object.assign(G.settings, state);
    }
    if (typeof input !== 'undefined' && typeof state.autofire === 'boolean') {
      input.autoFire = state.autofire;
    }
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.classList.toggle('reduced-motion', !!state.reducedMotion);
    }
    if (state.graphics !== lastGraphics) {
      lastGraphics = state.graphics;
      if (typeof resize === 'function' && typeof renderer !== 'undefined') resize();
    }
  }

  function get() {
    return { ...state };
  }

  function set(patch) {
    if (!patch || typeof patch !== 'object') return get();
    state = { ...state, ...patch };
    if (typeof state.masterVol === 'number') state.masterVol = Math.max(0, Math.min(1, state.masterVol));
    if (typeof state.sfxVol === 'number') state.sfxVol = Math.max(0, Math.min(1, state.sfxVol));
    if (typeof state.musicVol === 'number') state.musicVol = Math.max(0, Math.min(1, state.musicVol));
    if (!['high', 'med', 'low'].includes(state.graphics)) state.graphics = 'high';
    if (!['floating', 'fixed'].includes(state.stickMode)) state.stickMode = 'floating';
    save();
    apply();
    return get();
  }

  function reset() {
    state = { ...DEFAULTS };
    save();
    apply();
    return get();
  }

  load();
  return { DEFAULTS, get, set, apply, reset };
})();

/* ---------- DAILY CHALLENGE ---------- */
const DAILY = (() => {
  const MODIFIERS = [
    { id: 'GLASS_CANNON',   name: 'Glass Cannon',   desc: '+60% damage dealt, +50% damage taken',       badge: '2× RISK', color: '#ff5263' },
    { id: 'OVERCLOCK',      name: 'Overclocked',    desc: '-25% cooldowns, +20% speed & fire rate',     badge: 'TURBO',   color: '#38e8ff' },
    { id: 'SWARM_PROTOCOL', name: 'Swarm Protocol', desc: '+35% enemies per room, +35% score bonus',    badge: 'SWARM',   color: '#ffae38' },
    { id: 'VAMPIRIC',       name: 'Vampiric Core',  desc: 'Heal 4% max HP on every kill, -25% max HP',  badge: 'LEECH',   color: '#d954ff' },
    { id: 'IRON_CORE',      name: 'Iron Core',      desc: '-25% damage taken, enemies have +35% HP',    badge: 'TANK',    color: '#6ec4ff' },
    { id: 'HYPER_CRIT',     name: 'Hyper Crit',     desc: '+30% crit chance, 2.5× crit multiplier',     badge: 'CRIT+',   color: '#ffe14f' },
  ];
  const MODIFIER_BY_ID = Object.fromEntries(MODIFIERS.map(m => [m.id, m]));

  function todayKey(date = new Date()) {
    const y = date.getUTCFullYear();
    const m = String(date.getUTCMonth() + 1).padStart(2, '0');
    const d = String(date.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function hashStr(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function todaySeed(dateKey = todayKey()) {
    return hashStr('AD-DAILY-SEED-' + dateKey) || 1337;
  }

  function todayMod(dateKey = todayKey()) {
    const parts = String(dateKey).split('-').map(Number);
    if (parts.length === 3 && !parts.some(Number.isNaN)) {
      const dayIdx = Math.floor(Date.UTC(parts[0], parts[1] - 1, parts[2]) / 86400000);
      return MODIFIERS[((dayIdx % MODIFIERS.length) + MODIFIERS.length) % MODIFIERS.length];
    }
    return MODIFIERS[todaySeed(dateKey) % MODIFIERS.length];
  }

  function timeUntilReset(now = new Date()) {
    const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0);
    const rem = Math.max(0, Math.floor((next - now.getTime()) / 1000));
    const hours = Math.floor(rem / 3600);
    const minutes = Math.floor((rem % 3600) / 60);
    const seconds = rem % 60;
    const text = `${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m`;
    return { hours, minutes, seconds, totalSeconds: rem, text };
  }

  function storageKey(dateKey) {
    return 'ad_daily_' + dateKey;
  }

  function getRecord(dateKey = todayKey()) {
    const mod = todayMod(dateKey);
    const empty = { dateKey, modId: mod.id, bestScore: 0, bestGrade: null, runs: [] };
    try {
      const raw = localStorage.getItem(storageKey(dateKey));
      if (!raw) return empty;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return empty;
      return {
        dateKey,
        modId: parsed.modId || mod.id,
        bestScore: Number(parsed.bestScore) || 0,
        bestGrade: parsed.bestGrade || null,
        runs: Array.isArray(parsed.runs) ? parsed.runs.slice(0, 5) : [],
      };
    } catch (e) {
      return empty;
    }
  }

  function saveRecord(record, dateKey = todayKey()) {
    const cur = getRecord(dateKey);
    const score = Math.round(Number(record?.score) || 0);
    const entry = {
      score,
      grade: record?.grade || 'C',
      floor: Number(record?.floor) || 1,
      kills: Number(record?.kills) || 0,
      heroId: record?.heroId || '',
      heroName: record?.heroName || '',
      runTime: Math.round(Number(record?.runTime) || 0),
      won: !!record?.won,
      ts: Date.now(),
    };
    const isNewBest = score > cur.bestScore;
    cur.runs.push(entry);
    cur.runs.sort((a, b) => b.score - a.score || a.runTime - b.runTime);
    cur.runs = cur.runs.slice(0, 5);
    cur.bestScore = cur.runs[0]?.score || score;
    cur.bestGrade = cur.runs[0]?.grade || entry.grade;
    const rank = cur.runs.indexOf(entry) + 1;
    try {
      localStorage.setItem(storageKey(dateKey), JSON.stringify(cur));
    } catch (e) { }
    return { record: cur, isNewBest, rank };
  }

  return { MODIFIERS, MODIFIER_BY_ID, todayKey, todaySeed, todayMod, timeUntilReset, getRecord, saveRecord };
})();

/* ---------- ACHIEVEMENTS (18) ---------- */
const ACHIEVEMENTS = [
  { id: 'first_blood',      title: 'First Blood',       desc: 'Defeat your first hostile in the dungeon',           icon: 'ic_flame', xp: 50 },
  { id: 'chain_10',         title: 'Hot Streak',        desc: 'Reach a 10× kill chain',                             icon: 'ic_round', xp: 75 },
  { id: 'chain_25',         title: 'Chain Master',      desc: 'Reach a 25× kill chain',                             icon: 'ic_ember', xp: 150 },
  { id: 'chain_50',         title: 'Unstoppable',       desc: 'Reach a 50× kill chain',                             icon: 'ic_flame', xp: 300 },
  { id: 'boss_slayer',      title: 'Guardian Down',     desc: 'Defeat your first sector guardian boss',             icon: 'ic_lock',  xp: 100 },
  { id: 'untouchable_boss', title: 'Untouchable',       desc: 'Defeat a boss without taking a single hit',          icon: 'ic_guard', xp: 250 },
  { id: 'flawless_sector',  title: 'Ghost Protocol',    desc: 'Clear an entire sector without taking damage',       icon: 'ic_guard', xp: 250 },
  { id: 'circuit_breaker',  title: 'Circuit Breaker',   desc: 'Solve a relay circuit puzzle',                       icon: 'ic_orb',   xp: 75 },
  { id: 'vault_raider',     title: 'Vault Raider',      desc: 'Claim a secret annex cache',                         icon: 'ic_hex',   xp: 100 },
  { id: 'rival_hunter',     title: 'Lockbreaker',       desc: 'Defeat a Four Locks rival guardian',                 icon: 'ic_void',  xp: 150 },
  { id: 'campaign_clear',   title: 'Override Broken',   desc: 'Clear all 8 campaign sectors',                       icon: 'ic_lock',  xp: 500 },
  { id: 'endless_10',       title: 'Endless Survivor',  desc: 'Reach Sector 10 in Endless Overdrive',               icon: 'ic_ember', xp: 350 },
  { id: 'endless_16',       title: 'Loop Breaker',      desc: 'Reach Sector 16 in Endless Overdrive',               icon: 'ic_flame', xp: 600 },
  { id: 'daily_challenger', title: 'Daily Challenger',  desc: 'Complete a Daily Challenge run',                     icon: 'ic_orb',   xp: 150 },
  { id: 's_rank',           title: 'S-Rank Operative',  desc: 'Earn an S or S+ run grade',                          icon: 'ic_hex',   xp: 250 },
  { id: 'origin_legend',    title: 'Origin Legend',     desc: 'Win a run with an Origin cohort agent',              icon: 'ic_guard', xp: 200 },
  { id: 'echo_specialist',  title: 'Echo Specialist',   desc: 'Win a run with an Echo cohort agent',                icon: 'ic_toxin', xp: 200 },
  { id: 'arsenal_master',   title: 'Arsenal Master',    desc: 'Play runs with at least 5 different agents',         icon: 'ic_round', xp: 200 },
];
const ACHIEVEMENT_BY_ID = Object.fromEntries(ACHIEVEMENTS.map(a => [a.id, a]));

/* ---------- META PROGRESSION, MASTERY, CODEX & GRADING ---------- */
const META = (() => {
  const KEY = 'ad_meta_v1';
  const GRADE_ORDER = ['C', 'B', 'A', 'S', 'S+'];
  const RANK_TITLES = [
    'Intern',
    'Script Runner',
    'Prompt Engineer',
    'Tool Caller',
    'Context Architect',
    'Swarm Director',
    'Core Breaker',
    'Override Hunter',
    'Singularity',
    'Apex Agent',
  ];

  function freshState() {
    return {
      v: 1,
      xp: 0,
      totals: {
        runs: 0,
        wins: 0,
        kills: 0,
        bosses: 0,
        rivals: 0,
        secrets: 0,
        circuits: 0,
        bestScore: 0,
        bestCombo: 0,
        bestEndlessFloor: 0,
        dailyCompleted: 0,
      },
      mastery: {},
      codex: { enemies: {}, bosses: {}, rivals: {}, sectors: {} },
      achievements: {},
    };
  }

  let state = freshState();

  function xpThresholdForRank(r) {
    if (r <= 1) return 0;
    return Math.round(200 * (r - 1) * (1 + (r - 1) * 0.25));
  }

  function getRankInfo(totalXp = state.xp) {
    let rank = 1;
    while (totalXp >= xpThresholdForRank(rank + 1) && rank < 99) rank++;
    const curFloor = xpThresholdForRank(rank);
    const nextFloor = xpThresholdForRank(rank + 1);
    const xpIntoRank = totalXp - curFloor;
    const nextRankXp = nextFloor - curFloor;
    const title = RANK_TITLES[Math.min(rank - 1, RANK_TITLES.length - 1)];
    return { rank, title, xp: totalXp, xpIntoRank, nextRankXp, progress: nextRankXp > 0 ? Math.min(1, xpIntoRank / nextRankXp) : 1 };
  }

  function masteryLevelFromXp(xp) {
    let lvl = 1;
    let need = 150;
    let rem = xp;
    while (rem >= need && lvl < 25) {
      rem -= need;
      lvl++;
      need = Math.round(150 * lvl * 1.15);
    }
    return { level: lvl, xpInto: rem, nextXp: need, progress: Math.min(1, rem / need) };
  }

  function ensureHeroMastery(heroId) {
    if (!heroId) return null;
    if (!state.mastery[heroId]) {
      state.mastery[heroId] = { xp: 0, level: 1, runs: 0, wins: 0, kills: 0, bestScore: 0, bestGrade: null };
    }
    return state.mastery[heroId];
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const base = freshState();
          state = {
            ...base,
            ...parsed,
            totals: { ...base.totals, ...(parsed.totals || {}) },
            mastery: parsed.mastery && typeof parsed.mastery === 'object' ? parsed.mastery : {},
            codex: {
              enemies: parsed.codex?.enemies || {},
              bosses: parsed.codex?.bosses || {},
              rivals: parsed.codex?.rivals || {},
              sectors: parsed.codex?.sectors || {},
            },
            achievements: parsed.achievements && typeof parsed.achievements === 'object' ? parsed.achievements : {},
          };
        }
      } else {
        // Migrate existing ad_best_<heroId> scores
        if (typeof HEROES !== 'undefined') {
          for (const h of HEROES) {
            const b = Number(localStorage.getItem('ad_best_' + h.id)) || 0;
            if (b > 0) {
              const m = ensureHeroMastery(h.id);
              m.bestScore = Math.max(m.bestScore, b);
              state.totals.bestScore = Math.max(state.totals.bestScore, b);
            }
          }
        }
        save();
      }
    } catch (e) { }
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) { }
  }

  function unlock(id, newlyUnlocked) {
    if (state.achievements[id]) return false;
    const ach = ACHIEVEMENT_BY_ID[id];
    if (!ach) return false;
    state.achievements[id] = Date.now();
    state.xp += ach.xp;
    if (newlyUnlocked) newlyUnlocked.push(ach);
    save();
    if (typeof AUDIO !== 'undefined' && AUDIO.sfx?.achieve) AUDIO.sfx.achieve();
    if (typeof HAPTICS !== 'undefined' && HAPTICS.success) HAPTICS.success();
    if (typeof window !== 'undefined' && typeof window.__onAchievement === 'function') {
      try { window.__onAchievement(ach); } catch (e) { }
    }
    return true;
  }

  function onEvent(type, payload = {}) {
    const newly = [];
    switch (type) {
      case 'kill': {
        state.totals.kills++;
        const hm = ensureHeroMastery(payload.heroId);
        if (hm) hm.kills++;
        if (payload.boss) {
          state.totals.bosses++;
          const k = payload.type || 'boss';
          const c = state.codex.bosses[k] || (state.codex.bosses[k] = { seen: 0, kills: 0 });
          c.seen++; c.kills++;
          unlock('boss_slayer', newly);
          if (payload.bossHits === 0) unlock('untouchable_boss', newly);
        } else if (payload.rival) {
          state.totals.rivals++;
          const k = payload.name || payload.type || 'rival';
          const c = state.codex.rivals[k] || (state.codex.rivals[k] = { seen: 0, kills: 0 });
          c.seen++; c.kills++;
          unlock('rival_hunter', newly);
        } else if (payload.type) {
          const c = state.codex.enemies[payload.type] || (state.codex.enemies[payload.type] = { seen: 0, kills: 0 });
          c.seen++; c.kills++;
        }
        unlock('first_blood', newly);
        const combo = Number(payload.combo) || 0;
        if (combo > state.totals.bestCombo) state.totals.bestCombo = combo;
        if (combo >= 10) unlock('chain_10', newly);
        if (combo >= 25) unlock('chain_25', newly);
        if (combo >= 50) unlock('chain_50', newly);
        break;
      }
      case 'secret': {
        state.totals.secrets++;
        unlock('vault_raider', newly);
        break;
      }
      case 'circuit': {
        state.totals.circuits++;
        unlock('circuit_breaker', newly);
        break;
      }
      case 'sector_enter': {
        if (payload.sectorId) {
          const c = state.codex.sectors[payload.sectorId] || (state.codex.sectors[payload.sectorId] = { seen: 0, cleared: 0 });
          c.seen++;
        }
        const fl = Number(payload.floor) || 1;
        if (payload.runMode === 'endless' && fl > state.totals.bestEndlessFloor) {
          state.totals.bestEndlessFloor = fl;
        }
        if (fl >= 10) unlock('endless_10', newly);
        if (fl >= 16) unlock('endless_16', newly);
        break;
      }
      case 'sector_clear': {
        if (payload.sectorId) {
          const c = state.codex.sectors[payload.sectorId] || (state.codex.sectors[payload.sectorId] = { seen: 0, cleared: 0 });
          c.seen = Math.max(c.seen, 1);
          c.cleared++;
        }
        if (payload.sectorHits === 0) unlock('flawless_sector', newly);
        const fl = Number(payload.floor) || 1;
        if (payload.runMode === 'endless' && fl > state.totals.bestEndlessFloor) {
          state.totals.bestEndlessFloor = fl;
        }
        if (fl >= 10) unlock('endless_10', newly);
        if (fl >= 16) unlock('endless_16', newly);
        break;
      }
    }
    save();
    return newly;
  }

  function computeGrade({ won = false, floor = 1, score = 0, bestCombo = 0, secretsFound = 0, hitsTaken = 0, runTime = 0, runMode = 'campaign' } = {}) {
    const progressPts = won ? 35 : Math.min(30, floor * 4);
    const comboPts = Math.min(20, Math.floor(bestCombo * 0.8));
    const secretPts = Math.min(15, secretsFound * 5);
    const survivalPts = Math.max(0, 20 - hitsTaken * 2);
    const pacePts = runTime > 0 ? Math.min(15, Math.round((score / Math.max(30, runTime)) * 0.25)) : 0;
    const modeBonus = runMode === 'daily' && won ? 5 : runMode === 'endless' && floor >= 10 ? 8 : 0;
    const points = progressPts + comboPts + secretPts + survivalPts + pacePts + modeBonus;
    const grade = points >= 92 ? 'S+' : points >= 78 ? 'S' : points >= 60 ? 'A' : points >= 40 ? 'B' : 'C';
    const breakdown = [
      { label: 'Progress', pts: progressPts },
      { label: 'Combo',    pts: comboPts },
      { label: 'Secrets',  pts: secretPts },
      { label: 'Survival', pts: survivalPts },
      { label: 'Pace',     pts: pacePts },
    ];
    if (modeBonus > 0) breakdown.push({ label: runMode === 'daily' ? 'Daily Bonus' : 'Endless Bonus', pts: modeBonus });
    return { grade, points, breakdown };
  }

  function betterGrade(a, b) {
    if (!a) return b;
    if (!b) return a;
    return GRADE_ORDER.indexOf(b) > GRADE_ORDER.indexOf(a) ? b : a;
  }

  function recordRun(summary = {}) {
    const {
      heroId,
      won = false,
      floor = 1,
      score = 0,
      kills = 0,
      bestCombo = 0,
      secretsFound = 0,
      hitsTaken = 0,
      bossesKilled = 0,
      runTime = 0,
      runMode = 'campaign',
      dailyKey = null,
    } = summary;

    const roundedScore = Math.round(score);
    const gradeObj = computeGrade({ won, floor, score: roundedScore, bestCombo, secretsFound, hitsTaken, runTime, runMode });
    const prevRank = getRankInfo().rank;
    const hm = ensureHeroMastery(heroId);
    const prevMasteryLvl = hm ? hm.level : 1;
    const prevBestHero = hm ? hm.bestScore : 0;
    const isNewBest = roundedScore > prevBestHero;

    state.totals.runs++;
    if (won) state.totals.wins++;
    if (roundedScore > state.totals.bestScore) state.totals.bestScore = roundedScore;
    if (bestCombo > state.totals.bestCombo) state.totals.bestCombo = bestCombo;
    if (runMode === 'endless' && floor > state.totals.bestEndlessFloor) state.totals.bestEndlessFloor = floor;
    if (runMode === 'daily') state.totals.dailyCompleted++;

    const gradeBonus = { 'S+': 180, S: 130, A: 85, B: 50, C: 25 }[gradeObj.grade] || 25;
    const xpGained = Math.round(floor * 35 + kills * 2 + bossesKilled * 45 + secretsFound * 30 + gradeBonus + (won ? 150 : 0));
    state.xp += xpGained;

    let masteryLevelUp = false;
    let masteryLevel = prevMasteryLvl;
    if (hm) {
      hm.runs++;
      if (won) hm.wins++;
      hm.bestScore = Math.max(hm.bestScore, roundedScore);
      hm.bestGrade = betterGrade(hm.bestGrade, gradeObj.grade);
      hm.xp += Math.round(xpGained * 0.85);
      const ml = masteryLevelFromXp(hm.xp);
      hm.level = ml.level;
      masteryLevel = ml.level;
      masteryLevelUp = masteryLevel > prevMasteryLvl;
      try {
        const legacyBest = Number(localStorage.getItem('ad_best_' + heroId)) || 0;
        if (roundedScore > legacyBest) localStorage.setItem('ad_best_' + heroId, String(roundedScore));
      } catch (e) { }
    }

    const newAchievements = [];
    const totalFloors = typeof FLOORS !== 'undefined' ? FLOORS : 8;
    if (won && floor >= totalFloors) unlock('campaign_clear', newAchievements);
    if (runMode === 'daily') unlock('daily_challenger', newAchievements);
    if (gradeObj.grade === 'S' || gradeObj.grade === 'S+') unlock('s_rank', newAchievements);
    if (floor >= 10) unlock('endless_10', newAchievements);
    if (floor >= 16) unlock('endless_16', newAchievements);
    const hero = typeof HERO_BY_ID !== 'undefined' ? HERO_BY_ID[heroId] : null;
    if (won && hero?.cohort === 'origin') unlock('origin_legend', newAchievements);
    if (won && hero?.cohort === 'echo') unlock('echo_specialist', newAchievements);
    const playedHeroes = Object.values(state.mastery).filter(m => m.runs > 0).length;
    if (playedHeroes >= 5) unlock('arsenal_master', newAchievements);

    if (runMode === 'daily') {
      DAILY.saveRecord({
        score: roundedScore,
        grade: gradeObj.grade,
        floor,
        kills,
        heroId,
        heroName: hero?.name || heroId,
        runTime,
        won,
      }, dailyKey || DAILY.todayKey());
    }

    save();
    const nextRankInfo = getRankInfo();
    return {
      gradeObj,
      newAchievements,
      xpGained,
      masteryLevelUp,
      masteryLevel,
      rankUp: nextRankInfo.rank > prevRank,
      rank: nextRankInfo.rank,
      title: nextRankInfo.title,
      isNewBest,
    };
  }

  function getHeroMastery(heroId) {
    const hm = state.mastery[heroId] || { xp: 0, level: 1, runs: 0, wins: 0, kills: 0, bestScore: 0, bestGrade: null };
    const ml = masteryLevelFromXp(hm.xp);
    return { ...hm, level: ml.level, xpInto: ml.xpInto, nextXp: ml.nextXp, progress: ml.progress };
  }

  function isUnlocked(achId) {
    return !!state.achievements[achId];
  }

  function getSummary() {
    const r = getRankInfo();
    const unlockedIds = Object.keys(state.achievements);
    return {
      rank: r.rank,
      title: r.title,
      xp: r.xp,
      xpIntoRank: r.xpIntoRank,
      nextRankXp: r.nextRankXp,
      progress: r.progress,
      totals: { ...state.totals },
      mastery: { ...state.mastery },
      codex: {
        enemies: { ...state.codex.enemies },
        bosses: { ...state.codex.bosses },
        rivals: { ...state.codex.rivals },
        sectors: { ...state.codex.sectors },
      },
      achievements: { ...state.achievements },
      unlockedCount: unlockedIds.length,
      totalAchievements: ACHIEVEMENTS.length,
    };
  }

  load();
  return {
    get: () => state,
    getSummary,
    getRankInfo,
    getHeroMastery,
    isUnlocked,
    onEvent,
    computeGrade,
    recordRun,
  };
})();
