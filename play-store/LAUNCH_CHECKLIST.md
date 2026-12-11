# Google Play Launch & Trending Playbook — Agent Dungeon

Step-by-step release checklist from signing your first Android App Bundle (`.aab`) to passing Play review and driving organic growth.

---

## Phase 1: Signing Keystore & Play App Signing

### 1. Generate your Upload Keystore (run once, back up securely!)
```bash
keytool -genkeypair -v \
  -keystore agent-dungeon-upload.jks \
  -alias agent-dungeon \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000
```
- **NEVER commit `*.jks` or `keystore.properties` to Git.**
- Store a backup of `agent-dungeon-upload.jks` + its passwords in a password manager (1Password / Bitwarden) and encrypted offline backup.

### 2. Enable Google Play App Signing
1. In Google Play Console, create your app: **Agent Dungeon: 3D Pixel Action** (Game, Free).
2. Under **Test and release → Setup → App signing**, opt in to **Play App Signing** (required for all new `.aab` apps).
3. Google manages the final distribution key while your local `agent-dungeon-upload.jks` signs uploads.

### 3. Build a Release `.aab`
Verify:
- `targetSdk` meets Google Play's current requirement (API 35+ / Android 15+).
- `versionCode` increments monotonically for every upload (`1`, `2`, `3`...).
- `versionName` matches your release (`3.1.0`).
- Web assets (`index.html`, `atlas/`, `icons/`) are bundled inside the APK/AAB so the game runs 100% offline.

---

## Phase 2: Store Assets & Compliance Upload

### Visual Assets (`play-store/assets/`)
Generate or refresh all store graphics with:
```bash
python3 tools/art/make_store_assets.py
```

Upload to **Grow → Store presence → Main store listing**:
- [ ] **App Icon (512×512 PNG, no alpha):** `play-store/assets/play-icon-512x512.png`
- [ ] **Feature Graphic (1024×500 PNG):** `play-store/assets/feature-graphic-1024x500.png`
- [ ] **Phone Screenshots (2–8 images, 16:9 or 9:16):** Capture real gameplay across Core Facility, Inferno Depths, Roster Select, Boss Fight, Daily Challenge, and Endless Overdrive.
- [ ] **7-inch & 10-inch Tablet Screenshots (optional but boosts tablet featuring):** Capture landscape gameplay at `1920×1200` or `2560×1600`.
- [ ] **Promo Video (optional, high conversion lift):** 30-second YouTube gameplay trailer (unlisted or public, no ads) showing fast twin-stick action, boss phases, and "28 AI Agents · Zero Ads · 100% Offline".

### Compliance & Policy (`Policy → App content`)
- [ ] Host `privacy-policy.html` on Vercel and verify `https://<your-vercel-domain>/privacy-policy.html` returns HTTP 200.
- [ ] Submit **Privacy Policy URL** in Play Console.
- [ ] Complete **Data Safety** form using `play-store/DATA_SAFETY.md` ("No data collected / No data shared").
- [ ] Complete **Content Rating (IARC)** questionnaire using `play-store/STORE_LISTING.md`.
- [ ] Complete **Ads**, **App Access**, **Target Audience**, and **Advertising ID** declarations.
- [ ] Paste Title, Short Description, Full Description, Category, and Tags from `play-store/STORE_LISTING.md`.

---

## Phase 3: Track Rollout Strategy

### 1. Internal Testing Track (Day 1)
- Upload your signed release `.aab` to **Testing → Internal testing**.
- Add yourself and 2–5 team testers via email list.
- Install from the Play Store internal link and verify:
  - Cold start time, WebGL 60fps rendering, touch sticks, audio, back-button pause behavior.
  - Airplane mode test (100% offline launch & gameplay).
  - Local save persistence across app force-close and reopen.
  - Check **Pre-launch report** in Play Console for zero crashes, zero ANRs, and zero layout warnings.

### 2. Closed Testing Track (Required for Personal Developer Accounts)
> **Google Play Policy Note:** Personal Play Console accounts created after November 2023 must run a **Closed Test with at least 12 opted-in testers continuously for 14 days** before unlocking Production access. (Organization accounts with a verified D-U-N-S number can skip this requirement.)

- Create a Closed Testing track, recruit 15–20 testers (buffer for drop-offs) from friends, indie game Discords, and r/AndroidGaming testers.
- Ship at least 1–2 polish updates during the 14-day window based on tester feedback—Google reviews engagement and update quality when granting Production access.

### 3. Pre-Registration (Optional 2–4 Weeks Before Launch)
- Enable **Pre-registration** once your Production track is unlocked to build a Day-1 install burst.
- Share the Play Store pre-registration link across X/Twitter, Reddit (`r/AndroidGaming`, `r/roguelites`, `r/pixelart`), Hacker News (Show HN), and Product Hunt.

### 4. Production Rollout
- Start at **20% staged rollout** for 24–48 hours while monitoring **Android Vitals** (crash rate < 1.09%, ANR rate < 0.47%).
- Ramp to **50% → 100%** once vitals are clean.

---

## Phase 4: Growth, ASO & Viral Launch Loop

### Viral Daily Challenge Loop
- Encourage players to share their **Daily Seeded Challenge** score cards (seed date, agent picked, best chain, sectors cleared) on X/Twitter, Discord, and group chats.
- Each shared result acts as an organic acquisition hook ("Can you beat my Caret run on today's seed?").

### Store Listing Experiments (Google Play A/B Testing)
Once you have ~1,000+ store listing visitors/week, run **Grow → Store presence → Store listing experiments**:
1. **Test 1 — Icon:** Warm torch-lit dungeon badge vs. bright cyan/gold character trio.
2. **Test 2 — Short Description:** Emphasizing *"Zero ads, 100% offline"* vs. *"Daily challenges & Endless mode"*.
3. **Test 3 — Feature Graphic / First Screenshot:** Boss battle action vs. 28-agent roster showcase.

### Post-Launch Rating & Retention Cadence
- Reply to early Google Play reviews within 24 hours (especially 3–4 star feedback—fixing small pain points converts them to 5 stars).
- Ship small bi-weekly or monthly updates (new Daily modifiers, balance tweaks, seasonal palettes) to signal freshness to the Google Play ranking algorithm.
