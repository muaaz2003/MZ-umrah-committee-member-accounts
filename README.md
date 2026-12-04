# MZA Umrah Committee Management System

Monthly installment-based Umrah committee accounts: collection, receipts, verification, member ledger,
refunds, cancellations, Qarza-e-Hasana and reports.

- **Stack:** Vite 6 + React 19 + TypeScript + Tailwind 4
- **Backend:** Firebase Auth + Firestore (`gen-lang-client-0741560354`)
- **Installable:** PWA — runs from the phone home screen with its own icon, without a browser bar

## Run locally

```bash
npm install
npm run dev          # http://localhost:3000
npm run build        # production build -> dist/
npm run preview      # preview the production build
npm run lint         # TypeScript check
```

## Install it on a phone (PWA)

The app must be served over **HTTPS** — installing from a plain `http://<lan-ip>:3000` address is not
allowed by browsers.

1. Open the deployed URL on the phone.
2. **Android (Chrome):** tap **Install** in the prompt, or menu → *Add to Home screen*.
3. **iPhone (Safari):** tap **Share** → *Add to Home Screen*.

The home screen icon, splash colour and full-screen (no browser UI) behaviour come from
`public/manifest.webmanifest`; iOS tags are in `index.html`.

## Deploy (Firebase Hosting)

```bash
npx firebase-tools login        # once
npm run deploy                  # build + deploy dist/ to Hosting
```

Site URL: `https://gen-lang-client-0741560354.web.app`

`firebase.json` sets the cache headers the PWA needs:

- `sw.js` and `index.html` — `no-cache`, so a new deploy is picked up immediately.
- `/assets/**` (Vite's hashed files) — cached for a year, safe because the names change on every build.

If you host somewhere else (Netlify, Vercel, Cloudflare Pages), add that domain in
**Firebase console → Authentication → Settings → Authorized domains**, otherwise login fails.

## Icons

All icons are generated from `src/assets/images/mza-logo.png`:

```bash
npm run icons
```

This rewrites `public/icons/*` (192, 512, 1024, maskable 192/512, iOS 180, favicons).
Replace the logo file and re-run if the branding changes.

## Android APK

`android/` is a Capacitor wrapper around the live site (`server.url` in `capacitor.config.ts`). The APK
always loads the deployed version, so app changes do not need a new APK.

Requirements: JDK 21, Android SDK platform 36 + build-tools 36, and `ANDROID_HOME` pointing at the SDK.

```bash
npm install
npm run apk       # build web assets, sync, then assembleDebug
```

Output: `android/app/build/outputs/apk/debug/app-debug.apk` - copy it to the phone and tap to install

The signed build is also published as a GitHub release (sideload only, no Play Store):

```
https://github.com/muaaz2003/MZ-umrah-committee-member-accounts/releases/latest
```

After rebuilding, replace the release asset:

```powershell
gh release upload v1.0.0 MZA-Umrah.apk --clobber
```
(allow "Install unknown apps" once for the file manager / browser used).

The launcher icon comes from `public/icons/`; after changing the logo run:

```bash
npm run icons
powershell -ExecutionPolicy Bypass -File scripts/generate-android-icons.ps1
```

## Troubleshooting the installed app

**Android: tapping the icon does nothing.** The launcher entry (a WebAPK) went stale, usually because
the manifest changed after installing. Fix it once:

1. Long-press the icon → **App info** → **Uninstall** (or just remove it from the home screen).
2. Open the site in **Chrome** again, menu → **Install app**.
3. Launch it from the home screen once to confirm.

Avoid changing `start_url`, `id` or `scope` in `public/manifest.webmanifest` afterwards — those are what
the installed app is bound to.

**Stale version after a deploy.** The service worker is versioned in `public/sw.js` (`VERSION`). Bump it
when you change caching behaviour so old clients drop their caches.

## Offline behaviour

`public/sw.js` is network-first for pages (so ledger data is never stale) and
stale-while-revalidate for static assets. Firestore data still needs a connection — the service worker
only keeps the app shell available, it does not cache financial data.
