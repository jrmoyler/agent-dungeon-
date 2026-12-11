/* End-to-end Play Store & Wave 3 QA verification + marketing screenshot capture.
   Runs 100% offline against node_modules/ and repo root.
   usage: node qa/playstore.js */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const NM = path.resolve(ROOT, 'node_modules');
const SHOT_DIR = path.join(ROOT, 'play-store', 'assets', 'screenshots');
fs.mkdirSync(SHOT_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
};

let passed = 0;
let failed = 0;
const failures = [];
const allErrors = [];
const savedShots = [];

function check(name, cond, detail = '') {
  if (cond) {
    passed++;
    console.log(`  [PASS] ${name}`);
  } else {
    failed++;
    const msg = detail ? `${name} — ${detail}` : name;
    failures.push(msg);
    console.error(`  [FAIL] ${msg}`);
  }
}

async function attachOfflineRoutes(page) {
  await page.route('**/*', async r => {
    const u = new URL(r.request().url());
    if (u.hostname === 'cdn.jsdelivr.net') {
      return r.fulfill({
        path: path.join(NM, u.pathname.replace(/^\/npm\/([^@/]+)@[^/]+/, '$1')),
        contentType: 'text/javascript',
      });
    }
    if (u.hostname === 'game.local') {
      const p = u.pathname === '/' ? '/index.html' : decodeURIComponent(u.pathname);
      const f = path.join(ROOT, p);
      if (fs.existsSync(f)) {
        return r.fulfill({ path: f, contentType: MIME[path.extname(f)] || 'application/octet-stream' });
      }
      return r.fulfill({ status: 404 });
    }
    if (u.hostname.includes('fonts.g')) {
      return r.fulfill({ status: 200, body: '', contentType: 'text/css' });
    }
    return r.abort();
  });
}

async function newGamePage(browser, ctxOpts, label) {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  page.on('console', m => {
    if (m.type() === 'error') {
      allErrors.push(`[${label}] console.error: ${m.text()}`);
    }
  });
  page.on('pageerror', e => {
    allErrors.push(`[${label}] PAGEERROR: ${e.message}\n${(e.stack || '').split('\n').slice(0, 3).join('\n')}`);
  });
  await attachOfflineRoutes(page);
  await page.goto('http://game.local/');
  await page.waitForFunction(() => window.__AD && window.__AD.G.mode === 'title', null, { timeout: 90000 });
  return { ctx, page };
}

async function stageCombatAction(page, rounds = 6) {
  for (let i = 0; i < rounds; i++) {
    await page.evaluate(step => {
      const A = window.__AD, G = A.G, p = G.p;
      if (!p) return;
      p.hp = p.maxHp;
      A.input.autoFire = true;
      A.input.mouseIn = false;
      const e = G.enemies.filter(en => en.alive).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
      if (e) {
        let dx = e.x - p.x, dz = e.z - p.z, l = Math.hypot(dx, dz);
        if (l > 6.5) {
          const W = A.world;
          for (let k = 0; k < 16; k++) {
            const ang = (k / 16) * Math.PI * 2;
            const nx = e.x + Math.cos(ang) * 4.8;
            const nz = e.z + Math.sin(ang) * 4.8;
            if (!W.grid[Math.floor(nz / 2) * W.W + Math.floor(nx / 2)]) {
              p.x = nx; p.z = nz; break;
            }
          }
          dx = e.x - p.x; dz = e.z - p.z; l = Math.hypot(dx, dz);
        }
        if (l > 0.01) { p.aimX = dx / l; p.aimZ = dz / l; }
      }
      const ks = ['rapid_fire', 'sweeping_arc', 'piercing_beam', 'area_pulse', 'summon'];
      A.input.moves[ks[step % ks.length]] = true;
      if (G.mode === 'levelup') document.querySelector('.card')?.click();
    }, i);
    await page.waitForTimeout(220);
  }
}

(async () => {
  const browser = await chromium.launch({
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}),
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });

  try {
    /* ============================================================
       1. DESKTOP 1280x720: Title, Modals, Roster, Combat, Results
       ============================================================ */
    console.log('\n[1/5] Desktop 1280x720 — Title, Modals, Roster, Combat & Results');
    {
      const { ctx, page } = await newGamePage(browser, { viewport: { width: 1280, height: 720 } }, 'desktop-main');
      await page.waitForTimeout(1200);

      // Title screen elements
      for (const sel of ['#rankPill', '#btnPlay', '#btnDaily', '#btnCodex', '#btnSettings']) {
        const vis = await page.locator(sel).isVisible();
        check(`Title ${sel} is visible`, vis);
      }

      // Screenshot 01: Title screen
      const shot1 = path.join(SHOT_DIR, '01-title-1280x720.png');
      await page.screenshot({ path: shot1 });
      savedShots.push(shot1);

      // Settings modal
      await page.click('#btnSettings');
      await page.waitForTimeout(200);
      const setOpen = await page.evaluate(() => document.querySelector('#dlgSettings')?.open === true);
      check('#dlgSettings opens via showModal()', setOpen);

      await page.click('#segGraphics .seg-btn[data-val="low"]');
      await page.click('#segStick .seg-btn[data-val="fixed"]');
      const toggled = await page.evaluate(() => {
        const st = window.__AD.SETTINGS.get();
        return { graphics: st.graphics, stickMode: st.stickMode };
      });
      check('Settings toggles graphics=low', toggled.graphics === 'low', JSON.stringify(toggled));
      check('Settings toggles stickMode=fixed', toggled.stickMode === 'fixed', JSON.stringify(toggled));

      // Restore defaults
      await page.click('#segGraphics .seg-btn[data-val="high"]');
      await page.click('#segStick .seg-btn[data-val="floating"]');
      await page.click('#dlgSettings .dlg-close');
      await page.waitForTimeout(150);
      const setClosed = await page.evaluate(() => document.querySelector('#dlgSettings')?.open === false);
      check('#dlgSettings closes cleanly', setClosed);

      // Codex modal & 4 tabs
      await page.click('#btnCodex');
      await page.waitForTimeout(200);
      const codexOpen = await page.evaluate(() => document.querySelector('#dlgCodex')?.open === true);
      check('#dlgCodex opens via showModal()', codexOpen);

      const achCount = await page.locator('#dlgCodex .ach-item').count();
      check('#dlgCodex renders 18 achievements', achCount === 18, `got ${achCount}`);

      await page.click('#dlgCodex .tab-btn[data-tab="mastery"]');
      const mastCount = await page.locator('#dlgCodex .mast-card').count();
      check('#dlgCodex Mastery tab renders 28 agents', mastCount === 28, `got ${mastCount}`);

      await page.click('#dlgCodex .tab-btn[data-tab="bestiary"]');
      const bestSecs = await page.locator('#dlgCodex .best-sec').count();
      check('#dlgCodex Bestiary tab renders 3 sections', bestSecs === 3, `got ${bestSecs}`);

      await page.click('#dlgCodex .tab-btn[data-tab="daily"]');
      const dailyBoardVis = await page.locator('#dlgCodex .daily-board').isVisible();
      check('#dlgCodex Daily Board tab renders', dailyBoardVis);

      await page.click('#dlgCodex .dlg-close');
      await page.waitForTimeout(150);
      const codexClosed = await page.evaluate(() => document.querySelector('#dlgCodex')?.open === false);
      check('#dlgCodex closes cleanly', codexClosed);

      // Roster select screenshot
      await page.click('#btnPlay');
      await page.waitForTimeout(300);
      await page.click('#hero-caret');
      await page.waitForTimeout(1400);
      const shot2 = path.join(SHOT_DIR, '02-roster-1280x720.png');
      await page.screenshot({ path: shot2 });
      savedShots.push(shot2);

      // Campaign combat screenshot
      await page.click('#btnStart');
      await page.waitForFunction(() => window.__AD.G.mode === 'play', null, { timeout: 60000 });
      await page.waitForTimeout(1200);
      await stageCombatAction(page, 6);
      const shot3 = path.join(SHOT_DIR, '03-dungeon-combat-1280x720.png');
      await page.screenshot({ path: shot3 });
      savedShots.push(shot3);

      // Results & Shareable Run Card
      await page.evaluate(() => {
        window.__AD.G.kills = Math.max(window.__AD.G.kills, 42);
        window.__AD.G.score = Math.max(window.__AD.G.score, 18500);
        window.__AD.G.bestCombo = Math.max(window.__AD.G.bestCombo, 14);
        window.__AD.G.floor = 8;
        window.__AD.next();
      });
      await page.waitForFunction(() => window.__AD.G.mode === 'results', null, { timeout: 15000 });
      await page.waitForTimeout(300);

      const resInfo = await page.evaluate(() => {
        const res = document.querySelector('#results');
        const gradeEl = document.querySelector('#resGrade');
        const shareEl = document.querySelector('#btnShare');
        return {
          visible: res && !res.hidden,
          grade: gradeEl ? gradeEl.textContent.trim() : '',
          shareVisible: shareEl && !shareEl.hidden,
        };
      });
      check('#results screen opens on run end', resInfo.visible);
      check('#resGrade displays valid stamp (S+/S/A/B/C)', ['S+', 'S', 'A', 'B', 'C'].includes(resInfo.grade), `got "${resInfo.grade}"`);
      check('#btnShare is visible', resInfo.shareVisible);

      await page.click('#btnShare');
      await page.waitForTimeout(400);
      check('#btnShare clicked without throwing', true);

      await ctx.close();
    }

    /* ============================================================
       2. DAILY CHALLENGE MODE (Desktop 1280x720)
       ============================================================ */
    console.log('\n[2/5] Daily Challenge Mode');
    {
      const { ctx, page } = await newGamePage(browser, { viewport: { width: 1280, height: 720 } }, 'daily');
      await page.click('#btnDaily');
      await page.waitForTimeout(300);
      await page.click('#btnStart');
      await page.waitForFunction(() => window.__AD.G.mode === 'play', null, { timeout: 60000 });
      await page.waitForTimeout(600);

      const dailyState = await page.evaluate(() => ({
        runMode: window.__AD.G.runMode,
        hasMod: window.__AD.G.dailyMod !== null && typeof window.__AD.G.dailyMod === 'object',
        modId: window.__AD.G.dailyMod?.id || null,
        runSeed: window.__AD.G.runSeed,
        todaySeed: window.__AD.DAILY ? window.__AD.DAILY.todaySeed() : null,
      }));
      check('Daily: G.runMode === "daily"', dailyState.runMode === 'daily', JSON.stringify(dailyState));
      check('Daily: G.dailyMod is non-null', dailyState.hasMod, JSON.stringify(dailyState));
      check('Daily: G.runSeed === DAILY.todaySeed()', dailyState.runSeed === dailyState.todaySeed, JSON.stringify(dailyState));

      await ctx.close();
    }

    /* ============================================================
       3. ENDLESS OVERDRIVE MODE (Desktop 1280x720)
       ============================================================ */
    console.log('\n[3/5] Endless Overdrive Mode (Sector 9 Warp)');
    {
      const { ctx, page } = await newGamePage(browser, { viewport: { width: 1280, height: 720 } }, 'endless');
      await page.click('#btnPlay');
      await page.waitForTimeout(250);
      await page.click('.mode-btn[data-mode="endless"]');
      await page.waitForTimeout(200);
      await page.click('#btnStart');
      await page.waitForFunction(() => window.__AD.G.mode === 'play', null, { timeout: 60000 });
      await page.waitForTimeout(600);

      await page.evaluate(() => window.__AD.sector(9));
      await page.waitForTimeout(1000);
      await stageCombatAction(page, 3);

      const endState = await page.evaluate(() => ({
        runMode: window.__AD.G.runMode,
        floor: window.__AD.G.floor,
        mode: window.__AD.G.mode,
        floorTxt: document.querySelector('#floorTxt')?.textContent || '',
      }));
      check('Endless: G.runMode === "endless"', endState.runMode === 'endless', JSON.stringify(endState));
      check('Endless: G.floor === 9 after warp', endState.floor === 9, JSON.stringify(endState));
      check('Endless: game stays running cleanly', endState.mode === 'play', JSON.stringify(endState));

      await ctx.close();
    }

    /* ============================================================
       4. MOBILE PORTRAIT (390x844) & MOBILE LANDSCAPE (844x390)
       ============================================================ */
    for (const cfg of [
      { name: 'Mobile Portrait 390x844', viewport: { width: 390, height: 844 } },
      { name: 'Mobile Landscape 844x390', viewport: { width: 844, height: 390 } },
    ]) {
      console.log(`\n[4/5] ${cfg.name}`);
      const { ctx, page } = await newGamePage(
        browser,
        { viewport: cfg.viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
        cfg.name,
      );
      await page.click('#btnPlay');
      await page.waitForTimeout(300);
      await page.click('#btnStart');
      await page.waitForFunction(() => window.__AD.G.mode === 'play', null, { timeout: 60000 });
      await page.waitForTimeout(800);

      const layout = await page.evaluate(() => {
        const hudB = document.querySelector('.hud-b');
        const hudBStyle = hudB ? getComputedStyle(hudB) : null;
        const hudBRect = hudB ? hudB.getBoundingClientRect() : null;
        const hudBHidden = !hudB || hudBStyle.display === 'none' || hudBStyle.visibility === 'hidden' || (hudBRect.width === 0 && hudBRect.height === 0);

        const tPause = document.querySelector('#tPause');
        const tpStyle = tPause ? getComputedStyle(tPause) : null;
        const tpRect = tPause ? tPause.getBoundingClientRect() : null;
        const tpVisible = !!tPause && tpStyle.display !== 'none' && tpStyle.visibility !== 'hidden' && tpRect.width > 0 && tpRect.height > 0;

        const stickL = document.querySelector('#stickL');
        const slRect = stickL ? stickL.getBoundingClientRect() : null;
        const moveBtns = [...document.querySelectorAll('#tMoves .tbtn')].map(b => {
          const r = b.getBoundingClientRect();
          const overlap = slRect && r.width > 0 && r.height > 0
            && !(r.right <= slRect.left || r.left >= slRect.right || r.bottom <= slRect.top || r.top >= slRect.bottom);
          return { k: b.dataset.k, rect: { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }, overlap };
        });

        return {
          hudBHidden,
          tpVisible,
          tpW: tpRect ? Math.round(tpRect.width) : 0,
          tpH: tpRect ? Math.round(tpRect.height) : 0,
          moveCount: moveBtns.length,
          collisions: moveBtns.filter(m => m.overlap),
          stickL: slRect ? { l: Math.round(slRect.left), t: Math.round(slRect.top), r: Math.round(slRect.right), b: Math.round(slRect.bottom) } : null,
        };
      });

      check(`${cfg.name}: .hud-b is hidden`, layout.hudBHidden);
      check(`${cfg.name}: #tPause is visible`, layout.tpVisible);
      check(`${cfg.name}: #tPause size >= 44x44 (${layout.tpW}x${layout.tpH})`, layout.tpW >= 44 && layout.tpH >= 44);
      check(`${cfg.name}: #stickL has zero collisions with #tMoves (${layout.moveCount} buttons)`, layout.moveCount > 0 && layout.collisions.length === 0, JSON.stringify({ stickL: layout.stickL, collisions: layout.collisions }));

      await page.click('#tPause');
      await page.waitForTimeout(250);
      const pauseState = await page.evaluate(() => ({
        mode: window.__AD.G.mode,
        pauseOpen: !document.querySelector('#pause')?.hidden,
      }));
      check(`${cfg.name}: clicking #tPause opens #pause cleanly`, pauseState.pauseOpen && pauseState.mode === 'paused', JSON.stringify(pauseState));

      await ctx.close();
    }

    /* ============================================================
       5. PLAY STORE MOBILE LANDSCAPE SCREENSHOT (915x412)
       ============================================================ */
    console.log('\n[5/5] Play Store Mobile Landscape Screenshot (915x412)');
    {
      const { ctx, page } = await newGamePage(
        browser,
        { viewport: { width: 915, height: 412 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
        'mobile-shot',
      );
      await page.click('#btnPlay');
      await page.waitForTimeout(300);
      await page.click('#hero-claude');
      await page.waitForTimeout(400);
      await page.click('#btnStart');
      await page.waitForFunction(() => window.__AD.G.mode === 'play', null, { timeout: 60000 });
      await page.waitForTimeout(1000);
      await stageCombatAction(page, 6);

      const shot4 = path.join(SHOT_DIR, '04-mobile-landscape-915x412.png');
      await page.screenshot({ path: shot4 });
      savedShots.push(shot4);
      check('Captured 04-mobile-landscape-915x412.png', fs.existsSync(shot4) && fs.statSync(shot4).size > 10000);

      await ctx.close();
    }

    check('Zero uncaught pageerror / console.error across all runs', allErrors.length === 0, allErrors.slice(0, 8).join('\n'));
  } finally {
    await browser.close();
  }

  console.log('\n============================================================');
  console.log(`PLAYSTORE QA SUMMARY: ${passed} passed, ${failed} failed, ${allErrors.length} console/page errors`);
  console.log('Screenshots saved:');
  for (const s of savedShots) {
    const sz = fs.existsSync(s) ? `${(fs.statSync(s).size / 1024).toFixed(1)} KB` : 'MISSING';
    console.log(`  - ${path.relative(ROOT, s)} (${sz})`);
  }
  if (failures.length) {
    console.error('\nFAILURES:\n  - ' + failures.join('\n  - '));
  }
  if (allErrors.length) {
    console.error('\nCONSOLE/PAGE ERRORS:\n  ' + allErrors.join('\n  '));
  }
  process.exit(failed || allErrors.length ? 1 : 0);
})();
