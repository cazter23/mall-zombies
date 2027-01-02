import test from 'node:test';
import assert from 'node:assert/strict';
import { audio } from '../src/config/audio.ts';
import { validateRecipe } from '../src/audio/recipes.ts';
import { menuDom } from './helpers/menuDom.ts';
import { returnLine, courtesyLine } from '../src/ui/sunny.ts';

test('front desk sounds use valid audio recipes', () => {
  for (const id of ['menuTick', 'menuScan', 'menuPunch', 'menuBack', 'menuPrint'] as const) {
    assert.deepEqual(validateRecipe(audio.sounds[id], id), []);
  }
});

test('the receipt joke follows the run and leaves the points alone', async () => {
  const { document } = menuDom();
  const { createScreens } = await import('../src/ui/screens.ts');
  const screens = createScreens();
  const run = { round: 8, timeAlive: 390, kills: 135, pointsEarned: 8500, accuracy: .6, headshotKills: 10, meleeKills: 2 };
  const played: string[] = [];
  screens.on('cue', key => played.push(key));
  screens.show('results', run);
  assert.equal(document.querySelector('.courtesy-value')?.textContent, '135');
  assert.equal(document.querySelector('.receipt-total-value')?.textContent, '8,500');
  assert.deepEqual(played, ['menuPrint']);
  screens.show('title');
  assert.equal(document.querySelector('.hiring')?.querySelector('span')?.textContent, returnLine(run));
  assert.deepEqual(courtesyLine({ round: 1 }), ['Training period', 'EXTENDED']);
  assert.match(returnLine({ round: 17, shiftComplete: true }), /Congratulations/);
});
