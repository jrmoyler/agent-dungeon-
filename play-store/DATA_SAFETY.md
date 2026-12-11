# Google Play Data Safety Form — Agent Dungeon

Copy-paste guide for **Google Play Console → Policy → App content → Data safety**.

> **Important:** Because Agent Dungeon collects **zero** personal data, uses **no** analytics/ad SDKs, and stores all progress strictly on-device (`localStorage`), you qualify for Google Play's **"No data collected / No data shared with third parties"** badge — a strong conversion and trust signal on the Play Store listing.

---

## 1. Prerequisites

Before submitting the Data Safety form:
1. Ensure `privacy-policy.html` is live on Vercel (e.g., `https://<your-vercel-domain>/privacy-policy.html`).
2. Enter that exact URL under **Policy → App content → Privacy policy**.
3. Verify your Android build includes **no** third-party tracking/analytics/ad dependencies (e.g., no Firebase Analytics, AdMob, or Crashlytics SDKs).

---

## 2. Exact Form Answers

### Section 1: Data collection and security

| Prompt | Answer | Rationale |
|---|---|---|
| **Does your app collect or share any of the required user data types?** | **No** | Agent Dungeon does not transmit any user data off the device. Local `localStorage` saves that never leave the device do **not** count as "collection" under Google Play's Data Safety definition. |
| **Is all of the user data collected by your app encrypted in transit?** | *(Skipped automatically when "No" is selected above)* | — |
| **Do you provide a way for users to request that their data is deleted?** | *(Skipped automatically when "No" is selected above)* | — |

### Section 2: Data types
- *(Skipped automatically because "Does your app collect or share any of the required user data types?" = **No**.)*

### Section 3: Store listing preview
Verify the preview displays:
- **No data shared with third parties** — *"The developer says this app doesn't share user data with other companies or organizations."*
- **No data collected** — *"The developer says this app doesn't collect user data."*

---

## 3. Related Play Console App Content Declarations

Complete these companion declarations in **Policy → App content** so your release is not delayed during review:

| Declaration | Answer |
|---|---|
| **Ads** | **No, my app does not contain ads** |
| **App access** | **All functionality is available without special access** (no login required) |
| **Target audience and content** | **13–15, 16–17, 18 and over** *(selecting 13+ avoids Google Play Families Policy extra review overhead while matching ESRB E10+ / PEGI 7; if you specifically want under-13 kids discovery, review Families Policy requirements first)* |
| **News apps** | **No** |
| **COVID-19 contact tracing / status** | **No** |
| **Government apps** | **No** |
| **Financial features** | **My app doesn't provide any financial features** |
| **Health apps** | **My app does not have any health features** |
| **Advertising ID** | **No** — Agent Dungeon does not use the Android Advertising ID (`com.google.android.gms.permission.AD_ID` is not declared) |

---

## 4. Future-Proofing Reminder

If you ever add any of the following in a future update, you **must** update both `privacy-policy.html` and the Data Safety form before shipping the update:
- Online leaderboards or cloud saves (e.g., Google Play Games Services)
- Crash reporting or analytics (e.g., Firebase Crashlytics, Sentry, PostHog)
- In-app purchases or ads
