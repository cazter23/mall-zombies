import test from 'node:test';
import assert from 'node:assert/strict';
import { menuDom, type FakeElement } from './helpers/menuDom.ts';
import { createIncentiveHud } from '../src/ui/incentiveHud.ts';
import { createRitualHud } from '../src/ui/ritualHud.ts';

function el(node: unknown): FakeElement {
  assert.ok(node !== null && typeof node === 'object');
  return node as FakeElement;
}

test('pre-unlock meter hides, capped round dims clearly, setting off hides meter, and active benefits/drops stay crisp', () => {
  menuDom(); const view = createIncentiveHud();
  view.update({ round: 1, progress: 0, unlocked: false, available: false, effects: [] });
  assert.equal(view.element.hidden, true);
  const status = { round: 4, progress: .4, unlocked: true, available: false, capped: true, effects: [] };
  view.update(status);
  assert.equal(view.element.hidden, false);
  assert.equal(view.element.classList.contains('is-capped'), true);
  assert.match(el(view.element.querySelector('.incentive-label')).textContent, /CAPPED/);
  view.update({ ...status, pickup: { id: 'employeeDiscount', remaining: 10 } });
  assert.match(el(view.element.querySelector('.incentive-drop')).textContent, /10s/);
  view.setEnabled(false);
  assert.equal(el(view.element.querySelector('.incentive-progress')).hidden, true);
  assert.equal(view.element.hidden, false, 'pickup keeps card visible when meter is hidden by setting');
  view.setEnabled(true);
  view.update({ ...status, available: true, capped: false });
  assert.equal(view.element.classList.contains('is-capped'), false);
  assert.equal(el(view.element.querySelector('.incentive-progress')).hidden, false);
});

test('benefit hints teach the first activation, retain live counters thereafter, and reset with the run', () => {
  menuDom(); const view = createIncentiveHud();
  const status = { round: 4, progress: .4, available: false, effects: [{ id: 'lossPrevention', remaining: 20, charges: 3 }] };
  view.update(status);
  const hint = () => el(el(view.element.querySelector('.incentive-effect')).children[1]);
  assert.equal(hint().hidden, false);
  view.update({ ...status, effects: [] });
  view.update({ ...status, effects: [{ id: 'lossPrevention', remaining: 19, charges: 2 }] });
  assert.equal(hint().hidden, true);
  assert.match(el(el(view.element.querySelector('.incentive-effect')).children[0]).textContent, /19s.*2 LEFT/);
  view.reset(); view.update(status);
  assert.equal(hint().hidden, false);
});

test('workshop ticket leads with remaining time and current/next quality', () => {
  menuDom(); const view = createRitualHud();
  view.update({ phase: 'working', gunName: 'Price Gun', stage: 'Being stitched up', kills: 7, quality: { id: 'regular', name: 'Regular' }, next: { minKills: 9, name: 'Extra Stuffed' }, secondsLeft: 11.3, progress: .6 });
  assert.equal(el(view.element.querySelector('.ritual-stage')).textContent, '12s remaining');
  assert.match(el(view.element.querySelector('.ritual-gauge')).textContent, /Regular.*7\/9.*Extra Stuffed/);
});
