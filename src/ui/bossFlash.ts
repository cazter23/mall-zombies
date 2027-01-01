import { bossComfort } from '../config/bosses.ts';
import { powerUps } from '../config/powerUps.ts';
import type { EventBus } from '../game/events.ts';

export interface BossFlashInput {
  seconds: number;
  opacity: number;
  dimOpacity: number;
  color?: string;
}

export interface BossFlashPresentation {
  color: string;
  opacity: number;
}

export interface BossFlashView {
  element: HTMLDivElement;
  connect(events: EventBus): void;
}

export function flashPresentation(flash: BossFlashInput): BossFlashPresentation {
  return { color: bossComfort.dimPhoneFlash ? '#000' : (flash.color ?? '#fff'), opacity: bossComfort.dimPhoneFlash ? flash.dimOpacity : flash.opacity };
}

export function createBossFlashView(): BossFlashView {
  const element = document.createElement('div');
  element.className = 'boss-phone-flash';
  element.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0';
  let animation: Animation | null = null;
  function clear(): void { animation?.cancel(); animation = null; }
  function trigger(flash: BossFlashInput): void {
    clear();
    const presentation = flashPresentation(flash);
    element.style.background = presentation.color;
    animation = element.animate?.([{ opacity: presentation.opacity }, { opacity: 0 }], { duration: flash.seconds * 1000, easing: 'ease-out' }) ?? null;
  }
  return {
    element,
    connect(events) {
      events.on('bossFlash', (flash) => {
        trigger({
          seconds: flash.seconds,
          opacity: flash.opacity,
          dimOpacity: flash.dimOpacity,
          color: typeof flash.color === 'string' ? flash.color : undefined,
        });
      });
      events.on('clearanceDetonated', () => {
        const cf = powerUps.visual.clearanceFlash;
        trigger({ opacity: cf.maxOpacity, dimOpacity: cf.dimOpacity, seconds: cf.fadeOutSeconds, color: cf.color });
      });
      events.on('runReset', clear);
      events.on('playerDeath', clear);
    },
  };
}
