// The page's entry point: fonts first, lightweight instant loading splash, then the game (main.js builds the mall).
import './fonts/fonts.css'; // the bundled web fonts (config/typefaces.js lists them)

// Paint an instant zero-asset 80s loading splash before main.js builds the mall and its canvas textures.
// Styled via .boot-splash in style.css (plus minimal layout fallback while CSS loads; no raw font strings in JS).
if (typeof document !== 'undefined' && document.body && !document.getElementById('boot-splash')) {
  const splash = document.createElement('div');
  splash.id = 'boot-splash';
  splash.className = 'boot-splash';
  splash.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:#1d1626;color:#fff3d9;pointer-events:none;transition:opacity .25s ease-out;';
  splash.innerHTML = '<div class="boot-splash-title">SUNSET GALLERIA</div><div class="boot-splash-sub">OPENING DOORS...</div>';
  document.body.appendChild(splash);
}

import('./main.js');
