import './helpers/headlessGame.js'; // canvas stand-in for the viewmodel
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { weapons, melee } from '../src/config/weapons.js';
import { buildWeaponModel } from '../src/weapons/models/index.js';
import { createViewmodel } from '../src/weapons/viewmodel.js';

test('reload props meet their mounted counterparts at both handoffs', () => {
  for (const [id, held, mounted, interval] of [
    ['priceGun', 'heldPriceRoll', 'priceRoll', 'rollGone'],
    ['rivetRifle', 'heldRivetMagazine', 'rivetMagazine', 'magazineGone'],
    ['coilNailer', 'heldCoilDrum', 'coilDrum', 'drumGone'],
    ['barcodeScanner', 'heldScannerBattery', 'scannerBattery', 'batteryGone'],
    ['foamDartBlaster', 'heldDartDrum', 'dartDrum', 'drumGone'],
  ]) {
    const model = buildWeaponModel(weapons[id]);
    const loose = model.root.getObjectByName(held);
    const fixed = model.root.getObjectByName(mounted);
    const times = weapons[id].viewmodel.reload[interval];
    for (const [i, t] of times.entries()) {
      for (const side of [-1, 1]) {
        model.animate({ sinceFire: Infinity, reloadProgress: t + side * 1e-6, reloadWeight: 1 });
        assert.equal(loose.visible, i === 0 ? side > 0 : side < 0, held);
        assert.notEqual(loose.visible, fixed.visible);
        const point = obj => obj.getWorldPosition(new THREE.Vector3());
        assert.ok(point(loose).distanceTo(point(fixed)) < .0001, held);
      }
    }
  }
});

test('both swings cross the reticle and contact slows only the follow-through', () => {
  const vm = createViewmodel([weapons.stapleGun], melee.boxCutter);
  const camera = new THREE.PerspectiveCamera(70, 16 / 9);
  const player = { yaw: 0, pitch: 0, velocity: new THREE.Vector3(), grounded: true,
    stats: { walkSpeed: 4 }, sprintAmount: 0, bobPhase: 0, vault: { progress: null } };
  const weapon = { def: weapons.stapleGun, reloadProgress: null };
  const tip = vm.scene.getObjectByName('cutterBlade');
  for (const meleeReverse of [false, true]) {
    const pose = (meleeProgress, meleeContact) => {
      vm.update(1 / 60, camera, { player, weapon, aimAmount: 0, meleeProgress, meleeReverse, meleeContact });
      return tip.getWorldPosition(new THREE.Vector3());
    };
    const impact = melee.boxCutter.impactProgress;
    const point = pose(impact, false);
    assert.ok(point.length() > .4 && Math.hypot(point.x, point.y) < .06);
    assert.equal(point.distanceTo(pose(impact, true)), 0);
    assert.ok(point.distanceTo(pose(.38, true)) < point.distanceTo(pose(.38, false)));
    assert.equal(pose(1, true).distanceTo(pose(1, false)), 0);
  }
});

test('Return to Sender trim clears both end faces of the housing', () => {
  const { root } = buildWeaponModel(weapons.returnToSender);
  const bounds = name => new THREE.Box3().setFromObject(root.getObjectByName(name));
  const body = bounds('returnBody');
  const trim = bounds('returnTrim');
  assert.ok(trim.min.z < body.min.z - .001 && trim.max.z > body.max.z + .001);
});

test('tennis ball clears the open cap and meets the stack at release', () => {
  const model = buildWeaponModel(weapons.tennisBallLauncher);
  const hopper = model.root.getObjectByName('launcherHopper');
  const held = model.root.getObjectByName('launcherHeldBall');
  const cap = hopper.children.at(-1);
  const top = hopper.children.at(-2);
  const pose = reloadProgress => {
    model.animate({ sinceFire: Infinity, reloadProgress, reloadWeight: 1 });
    model.root.updateMatrixWorld();
  };
  pose(.62);
  assert.ok(cap.rotation.z < -Math.PI / 2 && held.visible && !top.visible);
  pose(.72);
  assert.ok(top.visible && !held.visible);
  const point = obj => obj.getWorldPosition(new THREE.Vector3());
  assert.ok(point(held).distanceTo(point(top)) < .0001);
  pose(1);
  assert.ok(Math.abs(cap.rotation.z) < 1e-6);
});

test('BOGO frame clears both ends and the hands inspect in turn', () => {
  const model = buildWeaponModel(weapons.bogo);
  for (const { root } of model.skinTargets) {
    const bounds = name => new THREE.Box3().setFromObject(root.getObjectByName(name));
    const frame = bounds('bogoFrame');
    const body = bounds('bogoReceiver');
    assert.ok(frame.max.z > body.max.z + .001 && frame.min.z < body.min.z - .001);
  }
  const heights = inspectTime => {
    model.animate({ reloadProgress: 0, reloadWeight: 0, inspectWeight: 1, inspectTime });
    return model.skinTargets.map(({ root }) => root.getWorldPosition(new THREE.Vector3()).y);
  };
  const [right, left] = heights(.29);
  assert.ok(left > right + .06);
  const [secondRight, secondLeft] = heights(.68);
  assert.ok(secondRight > secondLeft + .06);
  assert.deepEqual(heights(1), heights(0));
});

test('inspection, vault and switching return to the same resting pose', () => {
  const vm = createViewmodel([weapons.stapleGun], melee.boxCutter);
  const camera = new THREE.PerspectiveCamera(70, 16 / 9);
  const player = { yaw: 0, pitch: 0, velocity: new THREE.Vector3(), grounded: true,
    stats: { walkSpeed: 4 }, sprintAmount: 0, bobPhase: 0, vault: { progress: null } };
  const weapon = { def: weapons.stapleGun, reloadProgress: null };
  const pose = (inspectProgress, vault = null, switchLower = 0) => {
    player.vault.progress = vault;
    vm.update(0, camera, { player, weapon, aimAmount: 0, inspectProgress, switchLower });
    vm.scene.updateMatrixWorld();
    return vm.scene.getObjectByName('stapleHousing').matrixWorld.toArray();
  };
  const rest = pose(null);
  assert.notDeepEqual(pose(.29), rest);
  assert.deepEqual(pose(1), rest);
  assert.notDeepEqual(pose(null, .5), rest);
  assert.deepEqual(pose(null, 1), rest);
  assert.notDeepEqual(pose(null, null, .5), rest);
  assert.deepEqual(pose(null), rest);
});
