import { BONO_WORDMARK, ENGINEER_MARK, ENGINEER_WORDMARK } from './brand-artwork.ts';

/** Public identity is independent of storage paths, app IDs and protocol names. */
export const PRODUCT_NAME = 'Bono Engineer';
export const PRODUCT_SLUG = 'bono-engineer';
export const PRODUCT_DESCRIPTION = 'Telemetria, rádio e análise de voltas para sim racing';
export const BRAND_SURFACE = '#0b1118';
export const BRAND_SIGNAL = '#66e4f6';

/** Sombra do Engenheiro uses its own navy and ivory, separate from the interface palette. */
export const BRAND_MARK_SURFACE = '#040b17';
export const BRAND_MARK_INK = '#f8f3e7';
export const BRAND_LOGO_VIEWBOX = '0 0 112 44';

function engineerMark(): string {
  return `<path fill="${BRAND_MARK_INK}" fill-rule="evenodd" d="${ENGINEER_MARK}"/>`;
}

export function brandIconContents(maskable = false): string {
  const mark = engineerMark();
  const tile = `<rect width="64" height="64" rx="${maskable ? 0 : 14}" fill="${BRAND_MARK_SURFACE}"/>`;
  return maskable
    ? `${tile}\n<g transform="translate(9.6 9.6) scale(.7)">${mark}</g>`
    : `${tile}\n${mark}`;
}

export function brandLogoContents(): string {
  return `<g transform="translate(-2.6 -.4) scale(.7)">${engineerMark()}</g>
<path fill="${BRAND_MARK_INK}" fill-rule="evenodd" d="${BONO_WORDMARK}${ENGINEER_WORDMARK}"/>`;
}
