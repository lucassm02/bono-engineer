/**
 * GitHub social preview (1280x640): `npm run site:social` writes docs/social-preview.png.
 * Uses the current vector logo and the English dashboard capture.
 * Upload the file manually in the repository: Settings > General > Social preview.
 * Fonts: resvg uses the system fonts; Bahnschrift (Windows) gives the brand look.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE_DIR } from './config.mjs';
import { LOGO_SVG, pngSize } from './render.mjs';

const W = 1280;
const H = 640;
const FONT =
  "Bahnschrift, 'DIN Alternate', 'Arial Narrow', 'DejaVu Sans Condensed', Arial, sans-serif";

export function socialSvg() {
  // English capture (npm run site:shots -- --lang en --only live-dashboard --out docs/social); falls back to the site's.
  const english = join(SITE_DIR, '..', 'docs', 'social', 'live-dashboard.png');
  const shot = existsSync(english)
    ? english
    : join(SITE_DIR, 'assets', 'shots', 'live-dashboard.png');
  const { w, h } = pngSize(shot);
  const data = readFileSync(shot).toString('base64');
  const sw = 592;
  const sh = Math.round((sw * h) / w);
  const sx = 624;
  const sy = Math.round((H - sh) / 2);
  const logo = LOGO_SVG.replace('<svg ', '<svg x="48" y="220" width="478" height="188" ');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
  <linearGradient id="ground" x2="1" y2="1">
    <stop stop-color="#040b17"/>
    <stop offset="1" stop-color="#0a212b"/>
  </linearGradient>
  <linearGradient id="trace" x1="0" x2="1">
    <stop stop-color="#66e4f6" stop-opacity="0"/>
    <stop offset=".52" stop-color="#66e4f6" stop-opacity=".55"/>
    <stop offset="1" stop-color="#66e4f6" stop-opacity=".12"/>
  </linearGradient>
  <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
    <path d="M40 0H0V40" fill="none" stroke="#66e4f6" stroke-opacity=".10"/>
  </pattern>
  <clipPath id="panel"><rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" rx="13"/></clipPath>
</defs>
<rect width="${W}" height="${H}" fill="url(#ground)"/>
<path d="M800 0H1280V640H460Z" fill="#071520"/>
<path d="M800 0H1280V640H460Z" fill="url(#grid)"/>
<path d="M798 0L458 640M826 0L486 640" stroke="#66e4f6" stroke-opacity=".15" fill="none"/>
<path d="M490 514H649L695 477H830L881 517H1060L1106 476H1280" fill="none" stroke="url(#trace)" stroke-width="2"/>
<path d="M612 568H780L825 546H958L1004 569H1280" fill="none" stroke="url(#trace)" stroke-width="1"/>
<path d="M64 175H100" stroke="#66e4f6" stroke-width="3"/>
<text x="114" y="182" font-family="${FONT}" font-size="19" font-weight="700" letter-spacing="3.5" fill="#66e4f6">GRAN TURISMO 7</text>
${logo}
<text x="65" y="451" font-family="Arial, sans-serif" font-size="27" fill="#bfced7">Live telemetry, race radio and lap analysis.</text>
<rect x="${sx - 8}" y="${sy + 10}" width="${sw + 16}" height="${sh + 14}" rx="18" fill="#02060c" opacity=".62"/>
<rect x="${sx - 6}" y="${sy - 6}" width="${sw + 12}" height="${sh + 12}" rx="18" fill="#0b1723" stroke="#3e5a69"/>
<g clip-path="url(#panel)">
  <rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" fill="#0d141c"/>
  <image x="${sx}" y="${sy}" width="${sw}" height="${sh}" href="data:image/png;base64,${data}"/>
</g>
<path d="M${sx + 18} ${sy - 6}h92" fill="none" stroke="#66e4f6" stroke-width="2"/>
</svg>`;
}

export async function renderSocial() {
  const { Resvg } = await import('@resvg/resvg-js');
  const resvg = new Resvg(socialSvg(), {
    fitTo: { mode: 'width', value: W },
    font: { loadSystemFonts: true, defaultFontFamily: 'Arial' },
  });
  return resvg.render().asPng();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'social-preview.png');
  mkdirSync(dirname(out), { recursive: true });
  const png = await renderSocial();
  writeFileSync(out, png);
  console.log(`Social preview written to docs/social-preview.png (${png.length} bytes).`);
}
