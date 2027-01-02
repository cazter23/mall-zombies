import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { bossTypes } from '../src/config/bosses.ts';
import { Zombie } from '../src/zombies/zombie.ts';
import { castShot } from '../src/weapons/hitscan.ts';
import { ANATOMY_GEOMETRIES } from '../src/zombies/zombieModel.ts';

test('Skylar keeps a shootable face beside the compact rig in idle, moving and flash poses', (t) => {
  const zombie = new Zombie({ type: bossTypes.influencer, health: 1000, position: new THREE.Vector3(), yaw: 0 });
  t.after(() => zombie.model.dispose());
  zombie.setState('chasing');
  const z = zombie as typeof zombie & { phoneFlashWindup: number | null };
  for (const [speed, windup] of [[0, null], [zombie.speed, null], [0, bossTypes.influencer.flash.windupSeconds / 2], [0, 0]] as const) {
    zombie.velocity.z = speed;
    z.phoneFlashWindup = windup;
    zombie.model.update(0.1, zombie, 1);
    zombie.model.root.updateWorldMatrix(true, true);
    zombie.updateHitboxes();
    const neck = zombie.model.root.getObjectByName('head');
    assert.ok(neck);
    const face = neck.localToWorld(new THREE.Vector3(0, 0.18, -0.17));
    const origin = face.clone().add(new THREE.Vector3(0, 0, -4));
    const direction = new THREE.Vector3(0, 0, 1);
    const shot = castShot(origin, direction, 6, [], [zombie]);
    assert.equal(shot.part, 'head');
    const visible = new THREE.Raycaster(origin, direction).intersectObject(zombie.model.root, true)[0];
    assert.ok(visible, 'the headshot ray also meets the visible face');
    let bone: THREE.Object3D | null = visible.object;
    while (bone && bone !== neck) bone = bone.parent;
    assert.equal(bone, neck, 'the phone and outfit do not obscure the face');
    const rig = zombie.model.root.getObjectByName('skylarPhoneRig');
    assert.ok(rig);
    const bounds = new THREE.Box3().setFromObject(rig);
    assert.ok(bounds.min.x > zombie.hitboxes[0].box.max.x, 'the rig remains beside the head');
  }
});

test('Skylar animates her ponytail and flash pose and disposes every costume buffer', () => {
  const scene = new THREE.Scene();
  const zombie = new Zombie({ type: bossTypes.influencer, health: 1000, position: new THREE.Vector3(), yaw: 0 });
  scene.add(zombie.model.root);
  zombie.setState('chasing');
  zombie.model.update(0, zombie, 1);
  const phone = zombie.model.root.getObjectByName('skylarPhoneRig');
  assert.ok(phone);
  const idle = phone.quaternion.clone();
  (zombie as typeof zombie & { phoneFlashWindup: number | null }).phoneFlashWindup = 0;
  zombie.model.update(0, zombie, 1);
  assert.ok(phone.quaternion.angleTo(idle) > 0);
  const tail = zombie.model.root.getObjectByName('skylarPonytail');
  assert.ok(tail);
  zombie.velocity.z = zombie.speed;
  zombie.model.update(0.15, zombie, 1);
  const before = tail.quaternion.clone();
  zombie.model.update(0.15, zombie, 1);
  assert.ok(tail.quaternion.angleTo(before) > 0);

  const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>();
  zombie.model.root.traverse(node => {
    if (node instanceof THREE.Mesh) {
      if (node.geometry) geometries.add(node.geometry);
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      for (const m of mats) if (m) materials.add(m);
    }
  });
  // The stock anatomy buffers are shared. Costume and merged buffers belong to this model.
  let disposedGeometry = 0, disposedMaterials = 0;
  const shared = new Set<THREE.BufferGeometry>(Object.values(ANATOMY_GEOMETRIES));
  const owned = [...geometries].filter(geometry => !shared.has(geometry));
  for (const geometry of owned) geometry.addEventListener('dispose', () => { disposedGeometry += 1; });
  for (const material of materials) material.addEventListener('dispose', () => { disposedMaterials += 1; });
  zombie.model.dispose();
  assert.equal(zombie.model.root.parent, null);
  assert.ok(owned.length > 0);
  assert.equal(disposedGeometry, owned.length);
  assert.equal(disposedMaterials, materials.size);
});
