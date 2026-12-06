'use strict';
/**
 * Developer helper: draws the simple garment illustrations used by the demo products.
 * (Real photos are uploaded by the shop owner through the admin panel.)
 *   node scripts/generate-sample-images.js
 */
const fs = require('fs');
const path = require('path');
const samples = require('../src/database/sampleData');

const OUT = path.join(__dirname, '..', 'public', 'img');
fs.mkdirSync(path.join(OUT, 'sample'), { recursive: true });

function mix(hex, other, amount) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = p(hex);
  const b = p(other);
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * amount).toString(16).padStart(2, '0')).join('')}`;
}

const SHAPES = {
  tee: (c, k) => `
    <path d="M245 170 Q300 224 355 170 L420 192 L488 292 L432 326 L396 282 L396 590 L204 590 L204 282 L168 326 L112 292 L180 192 Z" fill="${c}" stroke="${k}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M245 170 Q300 224 355 170" fill="none" stroke="${k}" stroke-width="9" stroke-linecap="round" opacity=".55"/>
    <path d="M204 568 H396" stroke="${k}" stroke-width="2" opacity=".45"/>
    <path d="M396 282 L396 590" stroke="#000" stroke-width="30" opacity=".03"/>`,

  shirt: (c, k) => `
    <path d="M244 168 L300 205 L356 168 L420 190 L500 560 L450 576 L396 300 L396 604 L204 604 L204 300 L150 576 L100 560 L180 190 Z" fill="${c}" stroke="${k}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M244 168 L300 238 L268 256 L222 192 Z" fill="${mix(c, '#ffffff', 0.35)}" stroke="${k}" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M356 168 L300 238 L332 256 L378 192 Z" fill="${mix(c, '#ffffff', 0.35)}" stroke="${k}" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M300 238 V604" stroke="${k}" stroke-width="2.5"/>
    ${[290, 350, 410, 470, 530].map((y) => `<circle cx="300" cy="${y}" r="5" fill="${mix(c, '#000000', 0.25)}"/>`).join('')}
    <rect x="334" y="304" width="46" height="54" rx="3" fill="none" stroke="${k}" stroke-width="2.5"/>
    <path d="M110 548 L150 560 M492 548 L452 560" stroke="${k}" stroke-width="2.5" opacity=".6"/>`,

  jeans: (c, k) => `
    <path d="M212 170 H388 L416 664 H318 L300 372 L282 664 H184 Z" fill="${c}" stroke="${k}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M212 170 H388 V206 H212 Z" fill="${mix(c, '#000000', 0.16)}" stroke="${k}" stroke-width="2.5"/>
    <path d="M300 206 V318" stroke="${k}" stroke-width="2.5"/>
    <path d="M300 206 Q268 256 282 322" fill="none" stroke="${k}" stroke-width="2.2" stroke-dasharray="6 5"/>
    <path d="M216 206 Q240 266 284 266" fill="none" stroke="${k}" stroke-width="2.2"/>
    <path d="M384 206 Q360 266 316 266" fill="none" stroke="${k}" stroke-width="2.2"/>
    ${[232, 268, 332, 368].map((x) => `<rect x="${x - 4}" y="164" width="8" height="30" rx="2" fill="${mix(c, '#000000', 0.22)}"/>`).join('')}
    <path d="M188 640 H282 M318 640 H412" stroke="${k}" stroke-width="2" opacity=".5"/>`,

  kurta: (c, k, accent) => `
    <path d="M244 168 L300 200 L356 168 L420 190 L488 292 L432 326 L398 284 L398 694 L202 694 L202 284 L168 326 L112 292 L180 190 Z" fill="${c}" stroke="${k}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M262 176 Q300 232 338 176" fill="none" stroke="${accent || k}" stroke-width="7" stroke-linecap="round" opacity=".7"/>
    <path d="M300 214 V392" stroke="${k}" stroke-width="2.5"/>
    ${[250, 296, 342].map((y) => `<circle cx="300" cy="${y}" r="5" fill="${accent || k}"/>`).join('')}
    ${Array.from({ length: 9 }, (_, i) => `<circle cx="${280 + (i % 3) * 20}" cy="${410 + Math.floor(i / 3) * 14}" r="2.4" fill="${accent || k}" opacity=".8"/>`).join('')}
    <path d="M202 650 H398" stroke="${accent || k}" stroke-width="5" opacity=".75"/>
    <path d="M202 694 V626 M398 694 V626" stroke="${k}" stroke-width="2" opacity=".55"/>`,

  dress: (c, k) => `
    <path d="M268 170 L278 178 Q300 212 322 178 L332 170 L350 304 L334 336 L476 694 L124 694 L266 336 L250 304 Z" fill="${c}" stroke="${k}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M270 172 L262 112 M330 172 L338 112" fill="none" stroke="${k}" stroke-width="9" stroke-linecap="round" opacity=".8"/>
    <path d="M252 322 Q300 344 348 322" fill="none" stroke="${k}" stroke-width="3"/>
    <path d="M300 342 V694 M268 342 L204 694 M332 342 L396 694" stroke="${k}" stroke-width="2" opacity=".3"/>`,

  hoodie: (c, k, accent, quilted) => `
    <path d="M232 184 L300 214 L368 184 L428 204 L502 566 L448 584 L398 316 L398 612 L202 612 L202 316 L152 584 L98 566 L172 204 Z" fill="${c}" stroke="${k}" stroke-width="3" stroke-linejoin="round"/>
    ${quilted
      ? [250, 320, 390, 460, 530, 590].map((y) => `<path d="M204 ${y} H396" stroke="${k}" stroke-width="2.2" opacity=".55"/>`).join('') + `<path d="M232 184 L300 214 L368 184 L350 150 Q300 130 250 150 Z" fill="${mix(c, '#000000', 0.12)}" stroke="${k}" stroke-width="2.5"/>`
      : `<path d="M232 184 Q300 70 368 184 Q300 258 232 184 Z" fill="${mix(c, '#000000', 0.1)}" stroke="${k}" stroke-width="2.5" stroke-linejoin="round"/>
         <path d="M286 238 V286 M314 238 V286" stroke="${k}" stroke-width="3" stroke-linecap="round"/>
         <path d="M216 500 L270 548 M384 500 L330 548" stroke="${k}" stroke-width="2.5" fill="none"/>`}
    <path d="M300 214 V612" stroke="${k}" stroke-width="4" stroke-dasharray="3 5"/>
    <rect x="202" y="590" width="196" height="22" fill="${mix(c, '#000000', 0.1)}" stroke="${k}" stroke-width="2"/>`,

  shorts: (c, k) => `
    <path d="M208 236 H392 L416 484 L318 484 L300 352 L282 484 L184 484 Z" fill="${c}" stroke="${k}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M208 236 H392 V268 H208 Z" fill="${mix(c, '#000000', 0.12)}" stroke="${k}" stroke-width="2.5"/>
    <path d="M300 268 V340" stroke="${k}" stroke-width="2.5"/>
    <path d="M214 270 Q236 322 262 332 M386 270 Q364 322 338 332" fill="none" stroke="${k}" stroke-width="2.2"/>
    <path d="M286 244 V278 M314 244 V278" stroke="${k}" stroke-width="3" stroke-linecap="round"/>
    <path d="M188 462 H282 M318 462 H412" stroke="${k}" stroke-width="2" opacity=".5"/>`,
};

function garment(s) {
  const stroke = mix(s.color, '#000000', 0.38);
  return SHAPES[s.shape](s.color, stroke, s.accent, s.quilted);
}

function svg({ viewBox, bg, body }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="${viewBox}" role="img">
  <rect x="-100" y="-100" width="900" height="1100" fill="${bg}"/>
  <ellipse cx="300" cy="730" rx="190" ry="16" fill="#000" opacity=".07"/>
  ${body}
</svg>
`;
}

for (const s of samples) {
  const front = svg({ viewBox: '0 0 600 800', bg: s.bg, body: garment(s) });
  const detail = svg({ viewBox: '140 120 320 427', bg: mix(s.bg, '#ffffff', 0.35), body: garment(s) });
  const flat = svg({
    viewBox: '0 0 600 800',
    bg: mix(s.bg, '#000000', 0.06),
    body: `<g transform="rotate(-7 300 420) translate(16 18)">${garment(s)}</g>`,
  });
  fs.writeFileSync(path.join(OUT, 'sample', `${s.slug}-1.svg`), front);
  fs.writeFileSync(path.join(OUT, 'sample', `${s.slug}-2.svg`), detail);
  if (s.extraImage) fs.writeFileSync(path.join(OUT, 'sample', `${s.slug}-3.svg`), flat);
}

// Hero (portrait): arch window with a shirt on a hanger line
const hero = samples.find((s) => s.slug === 'linen-blend-shirt');
fs.writeFileSync(
  path.join(OUT, 'hero.png'),
  `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000" viewBox="0 0 800 1000" role="img" aria-label="Linen shirt on a hanger">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#efe8dc"/><stop offset="1" stop-color="#ddd3c3"/></linearGradient></defs>
  <rect width="800" height="1000" fill="url(#g)"/>
  <path d="M130 1000 V430 Q130 130 400 130 Q670 130 670 430 V1000 Z" fill="#f7f3ec"/>
  <path d="M130 1000 V430 Q130 130 400 130 Q670 130 670 430 V1000" fill="none" stroke="#cfc4b2" stroke-width="3"/>
  <path d="M120 215 H680" stroke="#2b2b2b" stroke-width="4"/>
  <path d="M400 215 V250 M400 250 Q372 246 372 266 M400 250 Q428 246 428 266" fill="none" stroke="#2b2b2b" stroke-width="4" stroke-linecap="round"/>
  <ellipse cx="400" cy="940" rx="230" ry="18" fill="#000" opacity=".07"/>
  <g transform="translate(-56 56) scale(1.28)">${garment(hero)}</g>
</svg>
`
);

fs.writeFileSync(
  path.join(OUT, 'placeholder.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800" role="img" aria-label="No photo">
  <rect width="600" height="800" fill="#ece8e1"/>
  <g fill="none" stroke="#b5ada0" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" transform="translate(220 320)">
    <path d="M80 40 Q80 10 100 10 Q120 10 120 30 Q120 45 100 55 V70"/>
    <path d="M100 70 L10 130 H190 Z"/>
  </g>
</svg>
`
);

fs.writeFileSync(
  path.join(__dirname, '..', 'public', 'favicon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1b1b1b"/><path d="M32 14c-4 0-6 2-6 5 0 2 1 3 4 5l-18 14c-2 2-1 5 2 5h36c3 0 4-3 2-5L34 24c3-2 4-3 4-5 0-3-2-5-6-5z" fill="none" stroke="#f3eee6" stroke-width="3" stroke-linejoin="round"/></svg>
`
);

console.log('Sample images written to public/img');
