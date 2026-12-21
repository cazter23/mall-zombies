import test from 'node:test';
import assert from 'node:assert/strict';
import { audio } from '../src/config/audio.js';
import { validateRecipe } from '../src/audio/recipes.js';
import { menuDom } from './helpers/menuDom.js';
import { returnLine, courtesyLine } from '../src/ui/sunny.js';

test('front desk sounds use valid audio recipes', () => {
  for (const id of ['menuTick', 'menuScan', 'menuPunch', 'menuBack', 'menuPrint']) {
    assert.deepEqual(validateRecipe(audio.sounds[id], id), []);
  }
});

test('the receipt joke follows the run and leaves the points alone', async () => {
  const { document } = menuDom();
  const { createScreens } = await import('../src/ui/screens.js');
  const screens = createScreens();
  const run = { round: 8, timeAlive: 390, kills: 135, pointsEarned: 8500, accuracy: .6, headshotKills: 10, meleeKills: 2 };
  const played = [];
  screens.on('cue', key => played.push(key));
  screens.show('results', run);
  assert.equal(document.querySelector('.courtesy-value').textContent, '135');
  assert.equal(document.querySelector('.receipt-total-value').textContent, '8,500');
  assert.deepEqual(played, ['menuPrint']);
  screens.show('title');
  assert.equal(document.querySelector('.hiring').querySelector('span').textContent, returnLine(run));
  assert.deepEqual(courtesyLine({ round: 1 }), ['Training period', 'EXTENDED']);
  assert.match(returnLine({ shiftComplete: true }), /Congratulations/);
});
