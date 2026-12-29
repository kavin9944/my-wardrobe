import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const GARMENTS_DIR = 'd:\\app\\web\\public\\images\\garments';
const STUDIO_DIR = 'd:\\app\\web\\public\\images\\studio';
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dayrack-art-'));

fs.mkdirSync(GARMENTS_DIR, { recursive: true });
fs.mkdirSync(STUDIO_DIR, { recursive: true });

// Shared SVG fabric texture definitions (twill, corduroy, denim, knit, linen, fleece, wool, leather)
const DEFS = `
  <defs>
    <filter id="softShadow" x="-10%" y="-10%" width="120%" height="120%">
      <feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#1b2e44" flood-opacity="0.14"/>
    </filter>
    <filter id="subtleInner" x="-5%" y="-5%" width="110%" height="110%">
      <feGaussianBlur in="SourceAlpha" stdDeviation="3" result="blur"/>
      <feOffset dy="2"/>
      <feComposite in2="SourceAlpha" operator="arithmetic" k2="-1" k3="1"/>
      <feColorMatrix type="matrix" values="0 0 0 0 0.05  0 0 0 0 0.08  0 0 0 0 0.14  0 0 0 0.28 0"/>
      <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode/></feMerge>
    </filter>
    <pattern id="twill" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(255,255,255,0.09)" stroke-width="1.5"/>
      <line x1="4" y1="0" x2="4" y2="8" stroke="rgba(0,0,0,0.07)" stroke-width="1"/>
    </pattern>
    <pattern id="corduroy" width="6" height="6" patternUnits="userSpaceOnUse">
      <line x1="1" y1="0" x2="1" y2="6" stroke="rgba(255,255,255,0.08)" stroke-width="1.4"/>
      <line x1="4" y1="0" x2="4" y2="6" stroke="rgba(0,0,0,0.22)" stroke-width="1.6"/>
    </pattern>
    <pattern id="knit" width="10" height="8" patternUnits="userSpaceOnUse">
      <path d="M0 0 L5 6 L10 0" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1.2"/>
      <path d="M0 4 L5 8 L10 4" fill="none" stroke="rgba(0,0,0,0.10)" stroke-width="1"/>
    </pattern>
    <pattern id="denim" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
      <line x1="0" y1="0" x2="0" y2="6" stroke="rgba(255,255,255,0.10)" stroke-width="1"/>
      <line x1="3" y1="0" x2="3" y2="6" stroke="rgba(0,0,0,0.12)" stroke-width="1.2"/>
    </pattern>
    <pattern id="linen" width="8" height="8" patternUnits="userSpaceOnUse">
      <line x1="0" y1="2" x2="8" y2="2" stroke="rgba(27,46,68,0.05)" stroke-width="0.9"/>
      <line x1="3" y1="0" x2="3" y2="8" stroke="rgba(27,46,68,0.04)" stroke-width="0.9"/>
    </pattern>
    <pattern id="fleece" width="16" height="16" patternUnits="userSpaceOnUse">
      <circle cx="4" cy="4" r="1.4" fill="rgba(160,145,125,0.06)"/>
      <circle cx="11" cy="10" r="1.6" fill="rgba(255,255,255,0.18)"/>
    </pattern>
    <pattern id="wool" width="6" height="6" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="0.7" fill="rgba(255,255,255,0.06)"/>
      <circle cx="5" cy="5" r="0.7" fill="rgba(0,0,0,0.08)"/>
    </pattern>
    <pattern id="kasavu" width="8" height="8" patternUnits="userSpaceOnUse">
      <rect width="8" height="8" fill="#c9a54c"/>
      <line x1="0" y1="2" x2="8" y2="2" stroke="#e5cb7e" stroke-width="1.2"/>
      <line x1="0" y1="6" x2="8" y2="6" stroke="#9e7b2b" stroke-width="1"/>
    </pattern>
    <linearGradient id="bodyShade" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#000" stop-opacity="0.18"/>
      <stop offset="18%" stop-color="#fff" stop-opacity="0.08"/>
      <stop offset="50%" stop-color="#fff" stop-opacity="0.03"/>
      <stop offset="82%" stop-color="#000" stop-opacity="0.04"/>
      <stop offset="100%" stop-color="#000" stop-opacity="0.22"/>
    </linearGradient>
    <linearGradient id="vertShade" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#fff" stop-opacity="0.10"/>
      <stop offset="70%" stop-color="#000" stop-opacity="0"/>
      <stop offset="100%" stop-color="#000" stop-opacity="0.18"/>
    </linearGradient>
  </defs>
`;

function renderSvgToPng(svg, outPath, width = 640, height = 640, bg = 'transparent') {
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;padding:0;width:${width}px;height:${height}px;background:${bg};overflow:hidden;display:flex;align-items:center;justify-content:center;}
    svg{width:100%;height:100%;display:block;}
  </style></head><body>${svg}</body></html>`;
  const tmpHtml = path.join(TMP_DIR, `${path.basename(outPath)}.html`);
  fs.writeFileSync(tmpHtml, html);
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    `--window-size=${width},${height}`,
    '--force-device-scale-factor=1',
    `--screenshot=${outPath}`,
  ];
  if (bg === 'transparent') {
    args.push('--default-background-color=00000000');
  }
  args.push(`file:///${tmpHtml.replace(/\\/g, '/')}`);
  execFileSync(CHROME, args, { stdio: 'ignore' });
}

function shirtJacket({ base, dark, collar, texture = 'twill', sherpa = false, blazer = false, pocketStyle = 'flap', buttonColor = '#2a221d', stitch = 'rgba(255,255,255,0.2)' }) {
  return `<svg viewBox="0 0 560 560" xmlns="http://www.w3.org/2000/svg">${DEFS}
    <g filter="url(#softShadow)">
      <!-- Back neck lining -->
      <path d="M222 86 C248 118 312 118 338 86 L342 122 L218 122 Z" fill="${dark}"/>
      <!-- Left & right sleeves -->
      <path d="M174 116 L76 218 L108 424 L158 416 L166 266 L176 208 Z" fill="${base}"/>
      <path d="M174 116 L76 218 L108 424 L158 416 L166 266 L176 208 Z" fill="url(#${texture})"/>
      <path d="M174 116 L76 218 L108 424 L158 416 L166 266 L176 208 Z" fill="url(#bodyShade)"/>
      <path d="M386 116 L484 218 L452 424 L402 416 L394 266 L384 208 Z" fill="${base}"/>
      <path d="M386 116 L484 218 L452 424 L402 416 L394 266 L384 208 Z" fill="url(#${texture})"/>
      <path d="M386 116 L484 218 L452 424 L402 416 L394 266 L384 208 Z" fill="url(#bodyShade)"/>
      <!-- Cuffs -->
      <path d="M104 398 L160 390 L158 426 L108 432 Z" fill="${dark}"/>
      <path d="M456 398 L400 390 L402 426 L452 432 Z" fill="${dark}"/>
      <!-- Main torso -->
      <path d="M174 116 L222 86 C248 118 312 118 338 86 L386 116 L398 468 C340 482 220 482 162 468 Z" fill="${base}"/>
      <path d="M174 116 L222 86 C248 118 312 118 338 86 L386 116 L398 468 C340 482 220 482 162 468 Z" fill="url(#${texture})"/>
      <path d="M174 116 L222 86 C248 118 312 118 338 86 L386 116 L398 468 C340 482 220 482 162 468 Z" fill="url(#bodyShade)"/>
      <path d="M174 116 L222 86 C248 118 312 118 338 86 L386 116 L398 468 C340 482 220 482 162 468 Z" fill="url(#vertShade)"/>
      <!-- Subtle shoulder & vertical seam stitching -->
      <line x1="176" y1="120" x2="168" y2="255" stroke="${stitch}" stroke-width="1.5" stroke-dasharray="4 3"/>
      <line x1="384" y1="120" x2="392" y2="255" stroke="${stitch}" stroke-width="1.5" stroke-dasharray="4 3"/>
      ${blazer ? `
        <!-- Tailored blazer lapels -->
        <path d="M222 86 L278 278 L210 218 L200 176 L216 146 L202 108 Z" fill="${base}" stroke="${dark}" stroke-width="1.5"/>
        <path d="M338 86 L282 278 L350 218 L360 176 L344 146 L358 108 Z" fill="${base}" stroke="${dark}" stroke-width="1.5"/>
        <path d="M222 86 L280 282 L338 86 C312 118 248 118 222 86 Z" fill="#132233"/>
        <circle cx="280" cy="306" r="6" fill="#0d1722" stroke="rgba(255,255,255,0.22)" stroke-width="1"/>
        <circle cx="280" cy="350" r="6" fill="#0d1722" stroke="rgba(255,255,255,0.22)" stroke-width="1"/>
        <line x1="202" y1="364" x2="254" y2="364" stroke="${dark}" stroke-width="5" stroke-linecap="round"/>
        <line x1="306" y1="364" x2="358" y2="364" stroke="${dark}" stroke-width="5" stroke-linecap="round"/>
        <line x1="308" y1="226" x2="352" y2="226" stroke="${dark}" stroke-width="4" stroke-linecap="round"/>
      ` : `
        <!-- Placket -->
        <rect x="268" y="128" width="24" height="346" fill="rgba(0,0,0,0.08)"/>
        <line x1="268" y1="128" x2="268" y2="474" stroke="${stitch}" stroke-width="1.2"/>
        <line x1="292" y1="128" x2="292" y2="474" stroke="${stitch}" stroke-width="1.2"/>
        <!-- Buttons -->
        ${[166, 224, 282, 340, 398, 446].map((y) => `<circle cx="280" cy="${y}" r="5.5" fill="${buttonColor}" stroke="rgba(255,255,255,0.25)" stroke-width="1"/>`).join('')}
        <!-- Chest pockets -->
        ${pocketStyle === 'flap' ? `
          <rect x="196" y="202" width="58" height="68" rx="3" fill="rgba(0,0,0,0.06)" stroke="${stitch}" stroke-width="1.4"/>
          <path d="M194 202 H256 V220 L225 230 L194 220 Z" fill="${base}" stroke="${dark}" stroke-width="1.2"/>
          <circle cx="225" cy="217" r="3.6" fill="${buttonColor}"/>
          <rect x="306" y="202" width="58" height="68" rx="3" fill="rgba(0,0,0,0.06)" stroke="${stitch}" stroke-width="1.4"/>
          <path d="M304 202 H366 V220 L335 230 L304 220 Z" fill="${base}" stroke="${dark}" stroke-width="1.2"/>
          <circle cx="335" cy="217" r="3.6" fill="${buttonColor}"/>
        ` : ''}
        <!-- Collar -->
        ${sherpa ? `
          <path d="M214 82 C230 112 260 120 278 144 L218 164 C194 148 188 118 214 82 Z" fill="${collar}" filter="url(#subtleInner)"/>
          <path d="M346 82 C330 112 300 120 282 144 L342 164 C366 148 372 118 346 82 Z" fill="${collar}" filter="url(#subtleInner)"/>
          <path d="M222 86 C250 116 310 116 338 86 L342 104 C308 134 252 134 218 104 Z" fill="${collar}"/>
          <path d="M214 82 C230 112 260 120 278 144 L218 164 C194 148 188 118 214 82 Z" fill="url(#fleece)"/>
          <path d="M346 82 C330 112 300 120 282 144 L342 164 C366 148 372 118 346 82 Z" fill="url(#fleece)"/>
        ` : `
          <path d="M218 82 L278 134 L222 152 L202 108 Z" fill="${collar}" stroke="${dark}" stroke-width="1"/>
          <path d="M342 82 L282 134 L338 152 L358 108 Z" fill="${collar}" stroke="${dark}" stroke-width="1"/>
        `}
      `}
      <!-- Bottom hem seam -->
      <path d="M164 456 Q280 470 396 456" fill="none" stroke="${stitch}" stroke-width="1.4" stroke-dasharray="5 3"/>
    </g>
  </svg>`;
}

function knitOrPullover({ base, dark, stripe = null, halfZip = false, turtleneck = false, texture = 'knit' }) {
  return `<svg viewBox="0 0 560 560" xmlns="http://www.w3.org/2000/svg">${DEFS}
    <g filter="url(#softShadow)">
      <!-- Sleeves -->
      <path d="M170 118 L74 226 L108 426 L156 418 L166 266 L174 206 Z" fill="${base}"/>
      <path d="M170 118 L74 226 L108 426 L156 418 L166 266 L174 206 Z" fill="url(#${texture})"/>
      <path d="M170 118 L74 226 L108 426 L156 418 L166 266 L174 206 Z" fill="url(#bodyShade)"/>
      <path d="M390 118 L486 226 L452 426 L404 418 L394 266 L386 206 Z" fill="${base}"/>
      <path d="M390 118 L486 226 L452 426 L404 418 L394 266 L386 206 Z" fill="url(#${texture})"/>
      <path d="M390 118 L486 226 L452 426 L404 418 L394 266 L386 206 Z" fill="url(#bodyShade)"/>
      <!-- Ribbed cuffs -->
      <path d="M104 398 L158 390 L156 428 L108 434 Z" fill="${dark}"/>
      <path d="M456 398 L402 390 L404 428 L452 434 Z" fill="${dark}"/>
      <!-- Torso -->
      <path d="M170 118 L224 88 C252 108 308 108 336 88 L390 118 L396 456 C332 468 228 468 164 456 Z" fill="${base}"/>
      ${stripe ? `<rect x="166" y="218" width="228" height="84" fill="${stripe}" opacity="0.96"/>` : ''}
      <path d="M170 118 L224 88 C252 108 308 108 336 88 L390 118 L396 456 C332 468 228 468 164 456 Z" fill="url(#${texture})"/>
      <path d="M170 118 L224 88 C252 108 308 108 336 88 L390 118 L396 456 C332 468 228 468 164 456 Z" fill="url(#bodyShade)"/>
      <path d="M170 118 L224 88 C252 108 308 108 336 88 L390 118 L396 456 C332 468 228 468 164 456 Z" fill="url(#vertShade)"/>
      <!-- Ribbed hem -->
      <path d="M164 426 Q280 438 396 426 L394 462 Q280 474 166 462 Z" fill="${dark}"/>
      <!-- Collar -->
      ${turtleneck ? `
        <path d="M224 62 C248 52 312 52 336 62 L342 128 C306 146 254 146 218 128 Z" fill="${dark}"/>
        <path d="M224 62 C248 52 312 52 336 62 L342 128 C306 146 254 146 218 128 Z" fill="url(#knit)"/>
        <path d="M222 92 Q280 106 338 92" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="2"/>
      ` : halfZip ? `
        <path d="M224 72 L336 72 L342 124 C308 142 252 142 218 124 Z" fill="${dark}"/>
        <line x1="280" y1="84" x2="280" y2="232" stroke="#1b2e44" stroke-width="5" stroke-linecap="round"/>
        <rect x="275" y="138" width="10" height="22" rx="2" fill="#1b2e44"/>
      ` : `
        <path d="M218 88 C246 132 314 132 342 88 L332 78 C308 114 252 114 228 78 Z" fill="${dark}"/>
        <path d="M228 78 C252 104 308 104 332 78 C312 110 248 110 228 78 Z" fill="rgba(0,0,0,0.22)"/>
      `}
    </g>
  </svg>`;
}

function kurtaSvg() {
  return `<svg viewBox="0 0 560 560" xmlns="http://www.w3.org/2000/svg">${DEFS}
    <g filter="url(#softShadow)">
      <path d="M178 106 L88 214 L118 408 L162 400 L170 250 L178 192 Z" fill="#1f4c8f"/>
      <path d="M178 106 L88 214 L118 408 L162 400 L170 250 L178 192 Z" fill="url(#linen)"/>
      <path d="M382 106 L472 214 L442 408 L398 400 L390 250 L382 192 Z" fill="#1f4c8f"/>
      <path d="M382 106 L472 214 L442 408 L398 400 L390 250 L382 192 Z" fill="url(#linen)"/>
      <path d="M178 106 L230 78 C256 96 304 96 330 78 L382 106 L396 502 L164 502 Z" fill="#21529a"/>
      <path d="M178 106 L230 78 C256 96 304 96 330 78 L382 106 L396 502 L164 502 Z" fill="url(#linen)"/>
      <path d="M178 106 L230 78 C256 96 304 96 330 78 L382 106 L396 502 L164 502 Z" fill="url(#bodyShade)"/>
      <!-- Side slits -->
      <path d="M168 386 L168 502" stroke="#15376a" stroke-width="3"/>
      <path d="M392 386 L392 502" stroke="#15376a" stroke-width="3"/>
      <!-- Mandarin collar & tonal embroidered placket -->
      <path d="M230 68 C256 84 304 84 330 68 L334 98 C306 116 254 116 226 98 Z" fill="#183f78" stroke="#c8a85c" stroke-width="1.4"/>
      <rect x="266" y="102" width="28" height="162" fill="#183f78" stroke="#c8a85c" stroke-width="1.2"/>
      ${[126, 152, 178, 204, 230].map((y) => `<circle cx="280" cy="${y}" r="3.4" fill="#d8be7c"/>`).join('')}
      <!-- Subtle diamond motif embroidery -->
      <path d="M280 264 L294 278 L280 292 L266 278 Z" fill="none" stroke="#d8be7c" stroke-width="1.4"/>
      <path d="M234 96 L326 96" stroke="#c8a85c" stroke-width="1.2" stroke-dasharray="3 3"/>
    </g>
  </svg>`;
}

function veshtiSetSvg() {
  return `<svg viewBox="0 0 560 560" xmlns="http://www.w3.org/2000/svg">${DEFS}
    <g filter="url(#softShadow)">
      <!-- Folded ivory & gold kasavu veshti underneath -->
      <rect x="134" y="330" width="292" height="164" rx="4" fill="#f7f4ec" stroke="rgba(27,46,68,0.16)" stroke-width="1.5"/>
      <rect x="134" y="458" width="292" height="22" fill="url(#kasavu)"/>
      <rect x="134" y="448" width="292" height="4" fill="#c9a54c"/>
      <rect x="404" y="330" width="12" height="164" fill="url(#kasavu)" opacity="0.85"/>
      <!-- Neatly placed crisp ivory cotton shirt above -->
      <path d="M178 96 L94 192 L126 300 L166 290 L172 212 Z" fill="#f8f6f0"/>
      <path d="M382 96 L466 192 L434 300 L394 290 L388 212 Z" fill="#f8f6f0"/>
      <path d="M178 96 L228 70 C254 96 306 96 332 70 L382 96 L388 344 L172 344 Z" fill="#fbf9f4" stroke="rgba(27,46,68,0.14)" stroke-width="1.2"/>
      <path d="M178 96 L228 70 C254 96 306 96 332 70 L382 96 L388 344 L172 344 Z" fill="url(#linen)"/>
      <path d="M224 68 L278 118 L226 134 L208 92 Z" fill="#f2efe6" stroke="rgba(27,46,68,0.18)" stroke-width="1"/>
      <path d="M336 68 L282 118 L334 134 L352 92 Z" fill="#f2efe6" stroke="rgba(27,46,68,0.18)" stroke-width="1"/>
      <rect x="270" y="114" width="20" height="230" fill="rgba(27,46,68,0.03)"/>
      ${[146, 194, 242, 290].map((y) => `<circle cx="280" cy="${y}" r="4.5" fill="#e8e2d5" stroke="rgba(27,46,68,0.3)" stroke-width="1"/>`).join('')}
      <!-- Gold pocket trim accent -->
      <rect x="308" y="180" width="52" height="58" rx="2" fill="rgba(27,46,68,0.02)" stroke="rgba(27,46,68,0.14)" stroke-width="1"/>
      <line x1="308" y1="184" x2="360" y2="184" stroke="#c9a54c" stroke-width="3"/>
    </g>
  </svg>`;
}

function trousersSvg({ base, dark, texture = 'twill', denim = false, pleated = false }) {
  return `<svg viewBox="0 0 560 560" xmlns="http://www.w3.org/2000/svg">${DEFS}
    <g filter="url(#softShadow)">
      <!-- Main legs silhouette -->
      <path d="M180 58 H380 L402 496 H312 L280 202 L248 496 H158 Z" fill="${base}"/>
      <path d="M180 58 H380 L402 496 H312 L280 202 L248 496 H158 Z" fill="url(#${texture})"/>
      <path d="M180 58 H380 L402 496 H312 L280 202 L248 496 H158 Z" fill="url(#bodyShade)"/>
      ${denim ? `
        <!-- Soft denim wash gradient -->
        <defs>
          <radialGradient id="thighWash" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#8fb0dc" stop-opacity="0.22"/>
            <stop offset="100%" stop-color="#2c4875" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <ellipse cx="220" cy="235" rx="44" ry="125" fill="url(#thighWash)"/>
        <ellipse cx="340" cy="235" rx="44" ry="125" fill="url(#thighWash)"/>
        <!-- Contrast amber denim stitching -->
        <path d="M180 86 H380" stroke="#c79652" stroke-width="2" stroke-dasharray="5 3"/>
        <path d="M180 96 C214 98 228 130 226 156" fill="none" stroke="#c79652" stroke-width="2"/>
        <path d="M380 96 C346 98 332 130 334 156" fill="none" stroke="#c79652" stroke-width="2"/>
        <path d="M280 86 V196" stroke="#c79652" stroke-width="2"/>
      ` : `
        <line x1="280" y1="86" x2="280" y2="196" stroke="${dark}" stroke-width="2"/>
        <path d="M182 96 L220 158" stroke="${dark}" stroke-width="2" opacity="0.5"/>
        <path d="M378 96 L340 158" stroke="${dark}" stroke-width="2" opacity="0.5"/>
        ${pleated ? `
          <line x1="230" y1="90" x2="210" y2="492" stroke="rgba(255,255,255,0.16)" stroke-width="2.5"/>
          <line x1="330" y1="90" x2="350" y2="492" stroke="rgba(255,255,255,0.16)" stroke-width="2.5"/>
        ` : ''}
      `}
      <!-- Waistband & belt loops -->
      <rect x="178" y="54" width="204" height="32" fill="${dark}"/>
      ${[196, 244, 316, 364].map((x) => `<rect x="${x}" y="54" width="8" height="32" fill="${base}" stroke="rgba(0,0,0,0.22)" stroke-width="1"/>`).join('')}
      <circle cx="280" cy="70" r="5.5" fill="${denim ? '#c99b52' : '#1b2e44'}" stroke="rgba(255,255,255,0.25)" stroke-width="1"/>
      <!-- Turned hems -->
      <rect x="158" y="482" width="90" height="14" fill="${dark}"/>
      <rect x="312" y="482" width="90" height="14" fill="${dark}"/>
    </g>
  </svg>`;
}

function sneakersSvg() {
  return `<svg viewBox="0 0 560 400" xmlns="http://www.w3.org/2000/svg">${DEFS}
    <g filter="url(#softShadow)">
      <!-- Back shoe slightly offset -->
      <g transform="translate(-32,-38) scale(0.92)" opacity="0.95">
        <path d="M90 250 L118 148 C162 178 214 166 250 138 L372 214 C446 218 476 236 476 266 L88 266 Z" fill="#ece9e2" stroke="rgba(27,46,68,0.18)" stroke-width="1.5"/>
        <rect x="86" y="256" width="394" height="36" rx="12" fill="#e1ddd5" stroke="rgba(27,46,68,0.16)" stroke-width="1.5"/>
      </g>
      <!-- Foreground sneaker -->
      <path d="M84 268 L112 162 C164 196 218 184 256 152 L378 228 C456 232 486 252 486 286 L82 286 Z" fill="#faf8f5" stroke="rgba(27,46,68,0.18)" stroke-width="1.8"/>
      <path d="M84 268 L112 162 C164 196 218 184 256 152 L378 228 C456 232 486 252 486 286 L82 286 Z" fill="url(#vertShade)" opacity="0.35"/>
      <!-- Suede heel tab -->
      <path d="M112 162 L132 176 L118 222 L92 216 Z" fill="#d8d1c5"/>
      <!-- Side panel seam -->
      <path d="M168 258 C210 218 286 214 352 246" fill="none" stroke="rgba(27,46,68,0.18)" stroke-width="1.6" stroke-dasharray="4 3"/>
      <!-- Laces -->
      ${[0, 1, 2, 3].map((i) => `<line x1="${272 + i * 24}" y1="${168 + i * 16}" x2="${296 + i * 24}" y2="${158 + i * 16}" stroke="#d8d3ca" stroke-width="6" stroke-linecap="round"/>`).join('')}
      <!-- Cup sole -->
      <rect x="80" y="276" width="410" height="40" rx="14" fill="#ece8df" stroke="rgba(27,46,68,0.22)" stroke-width="1.8"/>
      <line x1="92" y1="296" x2="478" y2="296" stroke="rgba(27,46,68,0.12)" stroke-width="1.4"/>
    </g>
  </svg>`;
}

function bootsSvg() {
  return `<svg viewBox="0 0 560 440" xmlns="http://www.w3.org/2000/svg">${DEFS}
    <g filter="url(#softShadow)">
      <!-- Back boot -->
      <g transform="translate(-38,-28) scale(0.92)" opacity="0.94">
        <path d="M128 84 H268 L272 248 C340 256 426 270 448 308 C458 326 446 336 426 336 H112 Z" fill="#4e3122"/>
        <rect x="110" y="324" width="340" height="28" rx="6" fill="#261a14"/>
      </g>
      <!-- Foreground Chelsea boot with rounded toe -->
      <path d="M128 100 H272 L276 264 C346 272 436 286 458 322 C466 338 454 348 434 348 H112 Z" fill="#633e2b"/>
      <path d="M128 100 H272 L276 264 C346 272 436 286 458 322 C466 338 454 348 434 348 H112 Z" fill="url(#bodyShade)"/>
      <path d="M128 100 H272 L276 264 C346 272 436 286 458 322 C466 338 454 348 434 348 H112 Z" fill="url(#vertShade)"/>
      <!-- Pull tabs -->
      <path d="M138 100 V76 H156 V100" fill="none" stroke="#3c2519" stroke-width="8"/>
      <path d="M244 100 V76 H262 V100" fill="none" stroke="#3c2519" stroke-width="8"/>
      <!-- Elastic side gore -->
      <path d="M168 102 H234 V234 C234 254 168 254 168 234 Z" fill="#2c221d"/>
      ${[178, 188, 198, 208, 218, 226].map((x) => `<line x1="${x}" y1="106" x2="${x}" y2="244" stroke="rgba(255,255,255,0.08)" stroke-width="1.2"/>`).join('')}
      <!-- Stacked leather sole & heel -->
      <path d="M108 342 H458 C462 354 452 362 436 362 H244 L236 382 H112 Z" fill="#241913"/>
      <line x1="112" y1="348" x2="450" y2="348" stroke="#8b6246" stroke-width="2" stroke-dasharray="4 3"/>
    </g>
  </svg>`;
}

function portraitSvg({ name, skin, hair, sweater, glasses = false, beard = false, female = false }) {
  return `<svg viewBox="0 0 420 560" xmlns="http://www.w3.org/2000/svg">${DEFS}
    <rect width="420" height="560" fill="#eae8e4"/>
    <ellipse cx="210" cy="520" rx="112" ry="18" fill="#1b2e44" opacity="0.08"/>
    <g>
      <!-- Legs -->
      <path d="M166 368 L158 518 H198 L208 408 L212 408 L222 518 H262 L254 368 Z" fill="#1b2e44"/>
      <!-- Shoes -->
      <ellipse cx="176" cy="520" rx="26" ry="10" fill="#f7f6f3" stroke="#1b2e44" stroke-width="1.5"/>
      <ellipse cx="244" cy="520" rx="26" ry="10" fill="#f7f6f3" stroke="#1b2e44" stroke-width="1.5"/>
      <!-- Sweater / Cardigan torso -->
      <path d="M136 220 C136 196 170 186 210 186 C250 186 284 196 284 220 L292 380 H128 Z" fill="${sweater}"/>
      <path d="M136 220 C136 196 170 186 210 186 C250 186 284 196 284 220 L292 380 H128 Z" fill="url(#knit)"/>
      <path d="M136 220 C136 196 170 186 210 186 C250 186 284 196 284 220 L292 380 H128 Z" fill="url(#bodyShade)"/>
      ${female ? `<rect x="196" y="186" width="28" height="194" fill="#f7f6f3"/>` : ''}
      <!-- Arms -->
      <path d="M138 220 L106 364 L142 368 L156 266 Z" fill="${sweater}"/>
      <path d="M282 220 L314 364 L278 368 L264 266 Z" fill="${sweater}"/>
      <circle cx="124" cy="374" r="14" fill="${skin}"/>
      <circle cx="296" cy="374" r="14" fill="${skin}"/>
      <!-- Neck -->
      <rect x="192" y="156" width="36" height="38" rx="8" fill="${skin}"/>
      <!-- Back hair for female -->
      ${female ? `<path d="M150 116 C146 66 274 66 270 116 C278 168 264 202 248 206 L172 206 C156 202 142 168 150 116 Z" fill="${hair}"/>` : ''}
      <!-- Head -->
      <ellipse cx="210" cy="126" rx="44" ry="52" fill="${skin}"/>
      <!-- Hair top -->
      <path d="M164 114 C166 56 254 54 256 114 C244 90 198 86 164 114 Z" fill="${hair}"/>
      ${beard ? `<path d="M174 138 C176 178 244 178 246 138 C236 154 184 154 174 138 Z" fill="${hair}" opacity="0.82"/>` : ''}
      <!-- Glasses -->
      ${glasses ? `
        <rect x="176" y="114" width="28" height="19" rx="3" fill="rgba(255,255,255,0.22)" stroke="#1b2e44" stroke-width="3.2"/>
        <rect x="216" y="114" width="28" height="19" rx="3" fill="rgba(255,255,255,0.22)" stroke="#1b2e44" stroke-width="3.2"/>
        <line x1="204" y1="122" x2="216" y2="122" stroke="#1b2e44" stroke-width="3"/>
      ` : ''}
      <circle cx="190" cy="124" r="3.4" fill="#1b2e44"/>
      <circle cx="230" cy="124" r="3.4" fill="#1b2e44"/>
      <path d="M196 146 Q210 156 224 146" fill="none" stroke="${beard ? '#eeecea' : '#7a3e2e'}" stroke-width="2.6" stroke-linecap="round"/>
    </g>
    <title>${name}</title>
  </svg>`;
}

const GARMENT_JOBS = [
  ['navy-sherpa-jacket.png', shirtJacket({ base: '#1e334d', dark: '#142438', collar: '#ece5d6', texture: 'corduroy', sherpa: true, buttonColor: '#8d8376' }), 600, 600],
  ['terracotta-overshirt.png', shirtJacket({ base: '#c45b39', dark: '#963f24', collar: '#b85132', texture: 'twill', buttonColor: '#3a2219' }), 600, 600],
  ['olive-utility-shirt.png', shirtJacket({ base: '#6e7c5a', dark: '#4f5b40', collar: '#647150', texture: 'twill', buttonColor: '#2d3326' }), 600, 600],
  ['navy-wool-blazer.png', shirtJacket({ base: '#1a2c44', dark: '#0f1c2e', collar: '#1a2c44', texture: 'wool', blazer: true }), 600, 600],
  ['sky-oxford-shirt.png', shirtJacket({ base: '#96b9d4', dark: '#6d92b0', collar: '#8cb0cc', texture: 'linen', pocketStyle: 'none', buttonColor: '#e8eff5', stitch: 'rgba(27,46,68,0.16)' }), 600, 600],
  ['white-linen-shirt.png', shirtJacket({ base: '#f5f2eb', dark: '#dad5ca', collar: '#eeeae0', texture: 'linen', pocketStyle: 'none', buttonColor: '#dfd9cc', stitch: 'rgba(27,46,68,0.15)' }), 600, 600],
  ['navy-stripe-sweater.png', knitOrPullover({ base: '#1e3456', dark: '#14243d', stripe: '#ede7da', texture: 'knit' }), 600, 600],
  ['cream-fleece-zip.png', knitOrPullover({ base: '#e5ddd0', dark: '#ccc1b0', halfZip: true, texture: 'fleece' }), 600, 600],
  ['charcoal-turtleneck.png', knitOrPullover({ base: '#3d4249', dark: '#272b30', turtleneck: true, texture: 'knit' }), 600, 600],
  ['royal-blue-kurta.png', kurtaSvg(), 600, 600],
  ['cream-silk-veshti-shirt.png', veshtiSetSvg(), 600, 600],
  ['indigo-denim-jeans.png', trousersSvg({ base: '#2c4875', dark: '#1d3254', texture: 'denim', denim: true }), 600, 600],
  ['taupe-chinos.png', trousersSvg({ base: '#b8a892', dark: '#8f7f6b', texture: 'twill', pleated: true }), 600, 600],
  ['black-tailored-trousers.png', trousersSvg({ base: '#23272e', dark: '#15181d', texture: 'wool', pleated: true }), 600, 600],
  ['white-leather-sneakers.png', sneakersSvg(), 600, 440],
  ['brown-chelsea-boots.png', bootsSvg(), 600, 480],
];

for (const [filename, svg, w, h] of GARMENT_JOBS) {
  const out = path.join(GARMENTS_DIR, filename);
  renderSvgToPng(svg, out, w, h, 'transparent');
  console.log('Rendered', filename);
}

renderSvgToPng(
  portraitSvg({ name: 'Arjun', skin: '#c88f64', hair: '#181c22', sweater: '#8a8e94', glasses: true, beard: true }),
  path.join(STUDIO_DIR, 'profile-arjun.png'),
  420,
  560,
  '#eae8e4'
);
console.log('Rendered profile-arjun.png');

renderSvgToPng(
  portraitSvg({ name: 'Meera', skin: '#d49d72', hair: '#1b1d24', sweater: '#c7933e', female: true }),
  path.join(STUDIO_DIR, 'profile-meera.png'),
  420,
  560,
  '#eae8e4'
);
console.log('Rendered profile-meera.png');

fs.rmSync(TMP_DIR, { recursive: true, force: true });
console.log('Done! All garment and studio assets rendered.');
