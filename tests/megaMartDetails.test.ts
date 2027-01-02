import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { headlessGame } from './helpers/headlessGame.ts';
import { createMapKit } from '../src/world/mapKit.ts';
import { buildMegaMartDetails, MART_FIXTURES } from '../src/maps/mall/megaMartDetails.ts';
import { LAYOUT } from '../src/maps/mall/mall.ts';
import { economy } from '../src/config/economy.ts';

const bounds = (a: [number, number, number], b: [number, number, number]): THREE.Box3 =>
  new THREE.Box3(new THREE.Vector3(...a), new THREE.Vector3(...b));

test('checkout wall labels clear the atrium opening and toy signs; lane number housings touch their posts', () => {
  const scene = new THREE.Scene(), { g } = headlessGame({ scene });
  try {
    scene.updateMatrixWorld(true);
    const boxOf = (name: string): THREE.Box3 => new THREE.Box3().setFromObject(scene.getObjectByName(name)!);
    const thanks = boxOf('mart_checkout_thanks'), express = boxOf('express_lane');
    const toy = boxOf('foam_promotion'), doorway = LAYOUT.atrium.martLink;
    for (const sign of [thanks, express]) {
      assert.ok(sign.min.x > doorway.to + .3, 'entire label clears the doorway and its frame');
      assert.ok(sign.max.x < LAYOUT.megaMart.maxX, 'entire label stays on the wall');
      assert.ok(sign.max.y < 3.3, 'label clears the blue trim');
      assert.ok(!sign.intersectsBox(toy), 'label does not overlap the toy promotion');
    }
    assert.ok(!thanks.intersectsBox(express), 'wall labels do not overlap each other');
    const posts: THREE.Object3D[] = [], housings: THREE.Object3D[] = [];
    scene.traverse(m => { if (m.name === 'checkout_lane_post') posts.push(m); if (m.name === 'checkout_lane_housing') housings.push(m); });
    assert.equal(posts.length, MART_FIXTURES.checkoutZs.length);
    for (const post of posts) {
      const support = new THREE.Box3().setFromObject(post);
      assert.ok(housings.some(m => support.intersectsBox(new THREE.Box3().setFromObject(m))), 'lane panel is physically connected to its post');
    }
  } finally { (g.map as typeof g.map & { dispose: () => void }).dispose(); }
});

test('Mega Mart details leave aisles, crossings, entrances, spawns and checkout vaults visually clear', () => {
  const kit = createMapKit(new THREE.Group(), []);
  const details = buildMegaMartDetails(kit, LAYOUT.megaMart);
  const spaces = [
    ...[21.9, 25.75, 29.25, 32.75].map((x) => bounds([x - 0.48, 0.05, -19.4], [x + 0.48, 2.4, -8.05])),
    bounds([20.5, 0.05, -22.8], [33.3, 2.4, -20]), // rear cross-aisle
    bounds([20.5, 0.05, -7.5], [33.1, 2.4, -5.2]), // front cross-aisle, clear of parked trolley
    bounds([20.3, 0.05, LAYOUT.foodCourtMegaMartDoorway.minZ + 0.1], [22.8, 2.7, LAYOUT.foodCourtMegaMartDoorway.maxZ - 0.1]), // Food Court shortcut
    bounds([20.3, 0.05, LAYOUT.megaMartDoorway.minZ + 0.1], [23.8, 2.7, LAYOUT.megaMartDoorway.maxZ - 0.1]), // hallway entrance
    ...MART_FIXTURES.checkoutZs.map((z) => bounds([24.7, 1.09, z - 0.6], [26.3, 2.98, z + 0.6])),
    ...[[26.5, -23.2], [31.8, -23.2], [21.8, -23.2], [33.2, 2.5]]
      .map(([x, z]) => bounds([x - 0.35, 0.05, z - 0.35], [x + 0.35, 1.8, z + 0.35])),
  ];
  assert.equal(kit.colliders.length, 1, 'only the parked trolley adds collision');
  for (const space of spaces) assert.ok(!space.intersectsBox(kit.colliders[0]), 'trolley stays outside combat routes');
  kit.group.updateMatrixWorld(true);
  const packaging = details.children.filter((m): m is THREE.Mesh =>
    (m as THREE.Mesh).isMesh && !Array.isArray((m as THREE.Mesh).material) && ((m as THREE.Mesh).material as THREE.Material).name === 'mart_packaging');
  assert.equal(packaging.length, 1, 'printed stock and shelf tickets share a single batch');
  const { uv, position } = packaging[0].geometry.attributes;
  for (let i = 0; i < uv.count; i++) {
    assert.ok(uv.getX(i) > 0 && uv.getX(i) < 1 && uv.getY(i) > 0 && uv.getY(i) < 1);
    if (position.getZ(i) < -8) assert.ok(position.getY(i) < 1.96, 'printed stock clears shelf cap');
  }
  const triangle = new THREE.Triangle();
  details.traverse((mesh) => {
    if (!(mesh as THREE.Mesh).isMesh) return;
    const m = mesh as THREE.Mesh;
    const positions = m.geometry.attributes.position, indices = m.geometry.index;
    for (let i = 0; i < (indices?.count ?? positions.count); i += 3) {
      for (const [vertex, offset] of [[triangle.a, 0], [triangle.b, 1], [triangle.c, 2]] as const) {
        vertex.fromBufferAttribute(positions, indices ? indices.getX(i + offset) : i + offset).applyMatrix4(m.matrixWorld);
        assert.ok(vertex.toArray().every(Number.isFinite), `${m.name}: finite geometry`);
      }
      for (const [index, space] of spaces.entries()) assert.ok(!space.intersectsTriangle(triangle),
        `${m.name} crosses protected route ${index} near ${triangle.a.toArray()}`);
    }
  });
  kit.dispose();
});

test('every dressed checkout still vaults and the Foam Dart wall buy still charges its original price', () => {
  const t = headlessGame(), { g } = t;
  t.tick(); g.zombies.clear(); g.rounds.update = () => {};
  for (const d of g.map.doors) d.open(); t.tick(100);
  for (const z of MART_FIXTURES.checkoutZs) {
    t.standAt(25.3, z + 1.1, 0);
    t.input.held.add('KeyW');
    t.tick(5);
    t.press('Space');
    t.input.held.delete('KeyW');
    assert.equal(g.player.vault.active, true, `lane at ${z}: vault starts`);
    let ticks = 0;
    while (g.player.vault.active && ticks++ < 90) t.tick();
    assert.ok(ticks < 90 && g.player.position.z < z - 0.4, 'landed beyond counter');
  }
  g.wallet.earn(5000); t.standAt(31.5, 4.6, 180);
  assert.equal(g.interactions.prompt?.label, 'Foam Dart Blaster');
  const price = economy.wallBuys.foamDartBlaster.weapon, before = g.wallet.points;
  assert.equal(g.interactions.prompt!.cost, price);
  t.press('KeyF', 30);
  assert.ok(g.gun.owns('foamDartBlaster')); assert.equal(before - g.wallet.points, price);
});
