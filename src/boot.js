// The page's entry point: fonts first, lightweight instant loading splash, then the game (main.js builds the mall).
import './fonts/fonts.css'; // the bundled web fonts (config/typefaces.js lists them)

import './style.css';
import { sunny } from './ui/sunny.js';

if (typeof document !== 'undefined' && document.body && !document.getElementById('boot-splash')) {
  const splash = document.createElement('div');
  splash.id = 'boot-splash';
  splash.className = 'boot-splash';
  splash.setAttribute('role', 'status');
  splash.innerHTML = `
    <div class="boot-print"><div class="boot-sun"></div>
      <div class="boot-wordmark">Sunset</div><div class="boot-mall">Galleria</div>
    </div>
    <div class="boot-sign"><div>${sunny('break')}Closed</div><div>${sunny('wave')}Open</div></div>
    <div class="boot-sill"><i></i></div>`;
  document.body.appendChild(splash);
}
