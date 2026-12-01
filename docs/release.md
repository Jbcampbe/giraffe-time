# Releasing Giraffe Time

The game is a static site (`npm run build` → `dist/`) and a PWA: after the first visit it works
fully offline and can be added to the home screen. It makes no network calls of its own.

## Publish on Vercel

1. In Vercel: **Add New → Project**, import this GitHub repository.
2. Vercel detects Vite. Keep the defaults: build command `npm run build`, output directory `dist`,
   install command `npm install` (or `npm ci`). No environment variables are needed.
3. Deploy. Every push to `main` then publishes the production site, and pull requests get preview links.

The service worker (`sw.js`) must not be cached for long so updates reach tablets; Vercel's default
for static files (`max-age=0, must-revalidate`) already does that, so no `vercel.json` is needed.

## Publish on GitHub Pages (free for this public repository)

1. Merge the work into `main`.
2. On GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions** (one time).
3. **Actions → Deploy to GitHub Pages → Run workflow** (branch `main`).
4. The game is at `https://<owner>.github.io/<repo>/`; the run's summary shows the link.

The deploy only ever runs when started by hand, so nothing goes live by accident. To publish an
update, run the workflow again. The build uses relative paths (`base: './'`), so any static host works
too: upload `dist/` to Netlify or Cloudflare Pages (no build settings needed beyond `npm run build`,
output `dist`).

CI (`.github/workflows/ci.yml`) runs lint, typecheck, unit tests, the build and the Playwright suite
on every pull request and on pushes to `main`.

## Install on a tablet

- **iPad (Safari):** open the link → Share → **Add to Home Screen**. It opens full-screen in landscape.
- **Android (Chrome):** open the link → menu → **Install app** (or "Add to Home screen").

Open it once while online; after that it works without a connection. Saves stay on the device (one
save per device); clearing the browser's website data erases them.

## Updates

The service worker updates itself: the next time the game is opened online, it fetches the new
version in the background and uses it on the following launch. Phaser lives in its own file, so an
update downloads only the game code (about 50 KB gzipped) unless Phaser itself changed.

## Performance notes (M10)

- First load: an HTML splash (the app icon) shows at once while the code loads (about 370 KB gzipped,
  of which Phaser is about 320 KB) and fades when the world is up.
- Game logic costs under 1 ms a frame. Static scenery is baked into textures so a frame is mostly
  plain image draws. Check on the real tablet: the frame rate should hold at 60 while panning the
  world and during confetti. Headless test browsers render in software and are not representative.
