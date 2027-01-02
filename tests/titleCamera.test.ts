// The main menu's flyover (ui/titleCamera.ts) and the mall's camera shots (map.titleShots): shots play in order and loop
// (or through a reshuffled cycle when `shuffle: true`), the camera glides smoothly from `from` to `to`, the picture fades
// through black only at the cuts, and no shot in the REAL mall ever puts the camera inside (or brushing) a wall, a shutter
// or a prop.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createTitleCamera, type TitleShot } from '../src/ui/titleCamera.ts';
import { feel } from '../src/config/feel.ts';

const ctx: Record<PropertyKey, unknown> = new Proxy({} as Record<PropertyKey, unknown>, {
  get: (target, key) => (key in target ? target[key] : (target[key] = () => ctx)),
  set: (target, key, value) => { target[key] = value; return true; },
});
if (!globalThis.document) {
  (globalThis as { document: unknown }).document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => ctx }),
  };
}
const { buildMall } = await import('../src/maps/mall/mall.ts');

const shots: TitleShot[] = [
  { from: [0, 2, 0], to: [10, 2, 0], lookFrom: [0, 2, -5], lookTo: [10, 2, -5] },
  { from: [0, 3, 10], to: [0, 3, 20], lookFrom: [5, 3, 10], lookTo: [5, 3, 20] },
];

test('shots play in order, loop, and the camera glides from `from` to `to` (eased)', () => {
  const cam = createTitleCamera(shots, { shotSeconds: 10, fadeSeconds: 1 });
  const camera = new THREE.PerspectiveCamera();
  cam.apply(camera);
  assert.deepEqual(camera.position.toArray(), [0, 2, 0], 'starts at the first shot');
  cam.update(5);
  cam.apply(camera);
  assert.ok(Math.abs(camera.position.x - 5) < 1e-9, 'halfway at half time');
  cam.update(2);
  cam.apply(camera);
  assert.ok(camera.position.x > 7 && camera.position.x < 10, 'eased: slower toward the end');
  cam.update(3);
  assert.equal(cam.shotIndex, 1, 'then the next shot');
  cam.update(25);
  assert.equal(cam.shotIndex, 1, 'loops: 0 -> 1 -> 0 -> 1');
  cam.restart();
  assert.equal(cam.shotIndex, 0);
  assert.equal(cam.shotTime, 0);
});

test('the camera looks where the shot says, and the fade is black only around the cuts', () => {
  const cam = createTitleCamera(shots, { shotSeconds: 10, fadeSeconds: 1 });
  const camera = new THREE.PerspectiveCamera();
  assert.equal(cam.apply(camera), 1, 'fully black at the very start of a shot');
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  assert.ok(dir.z < -0.99, 'looking at lookFrom (straight down -Z here)');
  cam.update(0.5);
  assert.ok(Math.abs(cam.apply(camera) - 0.5) < 1e-9, 'fading in');
  cam.update(4.5);
  assert.equal(cam.apply(camera), 0, 'clear mid-shot');
  cam.update(4.75);
  assert.ok(cam.apply(camera) > 0.7, 'fading out before the cut');
});

test('a map without shots is an error (the title would have nothing to show)', () => {
  assert.throws(() => createTitleCamera([], {}), /titleShots/);
});

test('shuffle plays every shot once per cycle, avoids back-to-back repeats across boundaries, and restart reshuffles', () => {
  const manyShots: TitleShot[] = Array.from({ length: 5 }, (_, i) => ({
    name: `Shot ${i}`,
    from: [i, 2, 0] as const,
    to: [i + 1, 2, 0] as const,
    lookFrom: [i, 2, -5] as const,
    lookTo: [i + 1, 2, -5] as const,
  }));
  let seed = 123456789;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const cam = createTitleCamera(manyShots, { shotSeconds: 4, fadeSeconds: 0.5, shuffle: true, random });
  const played = [];
  for (let cycle = 0; cycle < 8; cycle += 1) {
    const bag = [];
    for (let i = 0; i < manyShots.length; i += 1) {
      const idx = cam.shotIndex;
      if (played.length > 0) {
        assert.notEqual(idx, played[played.length - 1], `shot ${idx} repeated back-to-back at step ${played.length}`);
      }
      bag.push(idx);
      played.push(idx);
      cam.update(4);
    }
    assert.deepEqual([...bag].sort((a, b) => a - b), [0, 1, 2, 3, 4], `cycle ${cycle} must contain every shot once`);
  }
  const beforeRestart = cam.shotIndex;
  cam.update(1.5);
  assert.equal(cam.shotTime, 1.5);
  cam.restart();
  assert.equal(cam.shotTime, 0, 'restart resets shotTime');
  assert.notEqual(cam.shotIndex, beforeRestart, 'restart avoids immediately repeating the current shot');

  const single = createTitleCamera([manyShots[0]], { shotSeconds: 4, shuffle: true, random });
  single.update(4);
  assert.equal(single.shotIndex, 0);
  single.restart();
  assert.equal(single.shotIndex, 0);
  assert.equal(single.shotTime, 0);
});

test('the real mall: every title shot is named and keeps the camera clear of every collider all the way along', () => {
  const colliders: THREE.Box3[] = [];
  const map = buildMall(new THREE.Scene(), colliders);
  assert.ok(map.titleShots.length >= 12, `expected comprehensive mall flyover, got ${map.titleShots.length} shots`);
  const p = new THREE.Vector3();
  const clearance = 0.3;
  const camera = new THREE.PerspectiveCamera();
  const step = 0.25;
  for (let i = 0; i < map.titleShots.length; i += 1) {
    const shot = map.titleShots[i];
    assert.ok(typeof shot.name === 'string' && shot.name.trim().length > 0, `shot ${i} must have a non-empty name`);
    const cam = createTitleCamera([shot], { ...feel.titleScreen, shuffle: false });
    for (let t = 0; t <= feel.titleScreen.shotSeconds; t += step) {
      cam.apply(camera);
      p.copy(camera.position);
      const hit = colliders.find((box) => box.distanceToPoint(p) < clearance);
      assert.equal(
        hit,
        undefined,
        `shot ${i} (${shot.name}) at ${t.toFixed(2)}s: camera ${p.toArray().map((v) => v.toFixed(2))} brushes a collider`,
      );
      cam.update(step);
    }
  }
  map.dispose();
});

test('arena preview reverses smoothly and returns to the flyover', () => {
  const flyover = createTitleCamera(shots, { shotSeconds: 4 });
  const camera = new THREE.PerspectiveCamera();
  flyover.update(4, shots[1]);
  assert.equal(flyover.apply(camera), 0);
  assert.deepEqual(camera.position.toArray(), shots[1].to);
  flyover.update(4, shots[1]);
  assert.equal(flyover.apply(camera), 0);
  assert.deepEqual(camera.position.toArray(), shots[1].from);
  flyover.update(0);
  flyover.apply(camera);
  assert.deepEqual(camera.position.toArray(), shots[0].from);
});
