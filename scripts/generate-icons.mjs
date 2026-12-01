// Generates the PWA icons: a cute baby-giraffe face (matching the in-game art, M9).
// The face is an SVG (written as favicon.svg); the PNGs are rendered from it with the
// preinstalled Playwright Chromium (no other dependencies; never runs `playwright install`).
// Usage: node scripts/generate-icons.mjs  (writes into public/icons/)
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const OUT = new URL('../public/icons/', import.meta.url);
const require = createRequire(import.meta.url);

const C = {
  coat: '#ffd365',
  coatLight: '#ffe596',
  spot: '#f29c4f',
  outline: '#7a4626',
  muzzle: '#fff5dd',
  tip: '#96603a',
  mane: '#d8864a',
  ear: '#ffa3b8',
  eye: '#2a1810',
  iris: '#6e4326',
  blush: '#ff7f9e',
  mouth: '#a8394f',
  tongue: '#ff8fa6',
};

/** The face, drawn in a 512 × 512 box (centered), as SVG elements. */
function face() {
  const o = C.outline;
  const ear = (s) => {
    const x = (v) => 256 + s * v;
    return `<path d="M${x(118)} 186 C ${x(170)} 140, ${x(232)} 150, ${x(246)} 176 C ${x(236)} 206, ${x(176)} 230, ${x(118)} 218 Z"
      fill="${C.coat}" stroke="${o}" stroke-width="12" stroke-linejoin="round"/>
      <path d="M${x(140)} 190 C ${x(178)} 168, ${x(218)} 172, ${x(228)} 180 C ${x(218)} 198, ${x(178)} 210, ${x(140)} 204 Z" fill="${C.ear}"/>`;
  };
  const horn = (s) => {
    const bx = 256 + s * 52;
    const tx = 256 + s * 64;
    return `<path d="M${bx - 15} 150 Q ${bx - 12} 110, ${tx - 9} 84 L ${tx + 9} 84 Q ${bx + 14} 110, ${bx + 15} 150 Z"
      fill="${C.coat}" stroke="${o}" stroke-width="11" stroke-linejoin="round"/>
      <circle cx="${tx}" cy="80" r="22" fill="${C.tip}" stroke="${o}" stroke-width="10"/>
      <circle cx="${tx - 7}" cy="73" r="7" fill="#ffffff" opacity="0.45"/>`;
  };
  const eye = (s) => {
    const x = 256 + s * 56;
    return `<ellipse cx="${x}" cy="262" rx="33" ry="40" fill="url(#iris)"/>
      <ellipse cx="${x + 9}" cy="247" rx="13" ry="12" fill="#ffffff" transform="rotate(-17 ${x + 9} 247)"/>
      <circle cx="${x - 10}" cy="282" r="6" fill="#ffffff"/>`;
  };
  return `
  ${horn(-1)}${horn(1)}
  ${ear(-1)}${ear(1)}
  <g stroke="${o}" stroke-width="12">
    <ellipse cx="256" cy="246" rx="150" ry="128" fill="url(#coat)"/>
    <ellipse cx="256" cy="336" rx="110" ry="74" fill="url(#coat)"/>
  </g>
  <ellipse cx="256" cy="246" rx="144" ry="122" fill="url(#coat)"/>
  <ellipse cx="256" cy="336" rx="104" ry="68" fill="${C.muzzle}"/>
  <path d="M226 150 C 214 136, 238 126, 250 134 C 256 120, 280 124, 280 138 C 296 134, 304 152, 290 160 C 270 170, 240 168, 226 150 Z" fill="${C.spot}"/>
  <path d="M332 184 C 344 170, 366 178, 362 194 C 358 208, 336 210, 330 198 Z" fill="${C.spot}"/>
  <path d="M172 192 C 164 180, 182 168, 192 176 C 202 186, 192 202, 180 200 Z" fill="${C.spot}"/>
  <g fill="${C.mane}" stroke="${o}" stroke-width="8">
    <circle cx="236" cy="128" r="15"/><circle cx="258" cy="120" r="17"/><circle cx="280" cy="128" r="14"/>
  </g>
  <ellipse cx="160" cy="306" rx="34" ry="20" fill="url(#blush)"/>
  <ellipse cx="352" cy="306" rx="34" ry="20" fill="url(#blush)"/>
  ${eye(-1)}${eye(1)}
  <ellipse cx="228" cy="320" rx="8" ry="6" fill="${o}" opacity="0.7"/>
  <ellipse cx="284" cy="320" rx="8" ry="6" fill="${o}" opacity="0.7"/>
  <path d="M232 346 Q 256 352, 280 346 Q 276 382, 256 382 Q 236 382, 232 346 Z" fill="${C.mouth}" stroke="${o}" stroke-width="6" stroke-linejoin="round"/>
  <ellipse cx="256" cy="372" rx="13" ry="8" fill="${C.tongue}"/>`;
}

const DEFS = `<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#7fcff4"/><stop offset="1" stop-color="#d4f1fb"/>
  </linearGradient>
  <radialGradient id="coat" cx="0.38" cy="0.3" r="0.8">
    <stop offset="0" stop-color="${C.coatLight}"/><stop offset="0.6" stop-color="${C.coat}"/><stop offset="1" stop-color="#f5bb4c"/>
  </radialGradient>
  <radialGradient id="iris" cx="0.5" cy="0.8" r="0.7">
    <stop offset="0" stop-color="${C.iris}"/><stop offset="1" stop-color="${C.eye}"/>
  </radialGradient>
  <radialGradient id="blush">
    <stop offset="0" stop-color="${C.blush}" stop-opacity="0.85"/><stop offset="1" stop-color="${C.blush}" stop-opacity="0"/>
  </radialGradient>
</defs>`;

/**
 * The icon as SVG. `round`: a rounded-square tile (favicon, any-purpose icons); otherwise the
 * background fills the square (maskable, apple-touch). `scale` shrinks the face so it stays inside
 * a maskable icon's safe zone (the middle 80%).
 */
function iconSvg({ round, scale }) {
  const bg = round
    ? `<rect width="512" height="512" rx="112" fill="url(#bg)"/>`
    : `<rect width="512" height="512" fill="url(#bg)"/>`;
  const t = `translate(${256 - 256 * scale} ${270 - 256 * scale}) scale(${scale})`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">${DEFS}${bg}
  <g transform="${t}">${face()}</g></svg>`;
}

mkdirSync(OUT, { recursive: true });
writeFileSync(new URL('favicon.svg', OUT), iconSvg({ round: true, scale: 0.96 }));

const { chromium } = require('playwright');
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const [name, size, opts] of [
  ['icon-192.png', 192, { round: true, scale: 0.96 }],
  ['icon-512.png', 512, { round: true, scale: 0.96 }],
  ['icon-maskable-512.png', 512, { round: false, scale: 0.7 }],
  ['apple-touch-icon.png', 180, { round: false, scale: 0.86 }],
]) {
  await page.setViewportSize({ width: size, height: size });
  const svg = iconSvg(opts).replace('width="512" height="512"', `width="${size}" height="${size}"`);
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
  const png = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  writeFileSync(new URL(name, OUT), png);
}
await browser.close();
console.log('icons written to public/icons/');
