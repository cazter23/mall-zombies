import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { weapons, type WeaponId } from '../src/config/weapons.ts';
import type { WeaponModelAnimationState } from '../src/weapons/models/index.ts';

const anim = (partial: Partial<WeaponModelAnimationState>): WeaponModelAnimationState => ({
  sinceFire: Infinity, reloadProgress: 0, reloadWeight: 0, chargeProgress: 0, time: 0, loaded: true, aimAmount: 0, ...partial,
});
import { buildWeaponModel, buildWeaponDisplay } from '../src/weapons/models/index.ts';
import { createUpgradeVisuals } from '../src/weapons/models/upgradeParts.ts';
import { upgrades } from '../src/config/upgrades.ts';
import { attachmentFits } from '../src/weapons/upgrades.ts';
import { workshopStuffings } from '../src/config/workshop.ts';

const bounds = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o);
const overlaps = (a: THREE.Box3, b: THREE.Box3) => (['x', 'y', 'z'] as const).every((axis) =>
  Math.min(a.max[axis], b.max[axis]) - Math.max(a.min[axis], b.min[axis]) > 1e-6,
);

test('Price Gun sight post is attached to the housing in both model and wall display', () => {
  for (const root of [buildWeaponModel(weapons.priceGun).root, buildWeaponDisplay(weapons.priceGun)]) {
    root.updateMatrixWorld(true);
    assert.ok(overlaps(bounds(root.getObjectByName('priceSightPost')!), bounds(root.getObjectByName('priceHousing')!)));
  }
});

test('Confetti Cannon breech clears its receiver throughout opening and closing', () => {
  const model = buildWeaponModel(weapons.confettiCannon);
  const receiver = model.root.getObjectByName('confettiReceiver')!;
  const barrels = model.root.getObjectByName('confettiBarrels')!;
  for (let frame = 0; frame <= 100; frame++) {
    model.animate(anim({ sinceFire: Infinity, reloadProgress: frame / 100, reloadWeight: 1 }));
    model.root.updateMatrixWorld(true);
    assert.ok(bounds(barrels).max.z <= bounds(receiver).min.z + 1e-6, `breech enters receiver at ${frame / 100}`);
  }
  model.animate(anim({ sinceFire: Infinity, reloadProgress: 0, reloadWeight: 0 }));
  model.root.updateMatrixWorld(true);
  assert.ok(model.muzzle.getWorldPosition(new THREE.Vector3()).distanceTo(new THREE.Vector3(0, 0.012, -0.303)) < 1e-6,
    'hinge correction preserves the closed muzzle position');
});

test('Confetti support palm, fingers and thumb clear the receiver at rest and during shell loading', () => {
  const model = buildWeaponModel(weapons.confettiCannon);
  const root = model.root;
  for (let frame = 0; frame <= 100; frame++) {
    model.animate(anim({ sinceFire: Infinity, reloadProgress: frame / 100, reloadWeight: 1 }));
    root.updateMatrixWorld(true);
    for (const hand of ['supportPalm', 'supportFingers', 'gripThumb']) {
      for (const body of ['confettiReceiver', 'confettiReceiverTrim']) {
        assert.equal(overlaps(bounds(root.getObjectByName(hand)!), bounds(root.getObjectByName(body)!)), false,
          `${hand} clips ${body} at ${frame / 100}`);
      }
    }
  }
});

// --- Upgrade parts (models/upgradeParts.js): store attachments + the tier sticker on every gun ---

const GUN_IDS = Object.keys(weapons) as WeaponId[];

test('every attachment build survives firing/reload poses and short barrels restore their original geometry', () => {
  for (const id of GUN_IDS) {
    const model = buildWeaponModel(weapons[id]);
    const original = new Map<THREE.Mesh, THREE.BufferGeometry>();
    model.root.traverse((m) => { if (m instanceof THREE.Mesh) original.set(m, m.geometry); });
    const visuals = createUpgradeVisuals(model);
    for (const attachments of [
      { barrel: 'extendedNozzle', sight: 'zoomLens', grip: 'gripTape', magazine: 'jumboPack' },
      { barrel: 'sawnOff', sight: 'laserPointer', grip: 'wristband', magazine: 'speedLoader' },
    ]) {
      visuals.show({ attachments });
      for (const reloadProgress of [0, .2, .5, .8, 1]) {
        model.animate(anim({ sinceFire: .03, reloadProgress, reloadWeight: reloadProgress > 0 && reloadProgress < 1 ? 1 : 0 }));
        model.root.updateMatrixWorld(true);
        for (const holder of Object.values(visuals.parts)) {
          assert.ok(holder.getWorldPosition(new THREE.Vector3()).toArray().every(Number.isFinite), `${id}: finite attachment pose`);
        }
      }
    }
    visuals.show({ attachments: {} });
    for (const [mesh, geometry] of original) assert.equal(mesh.geometry, geometry, `${id}: stock geometry restored`);
  }
});

test('every gun model has every upgrade mount, and every attachment that fits it has a part', () => {
  for (const id of GUN_IDS) {
    const model = buildWeaponModel(weapons[id]);
    for (const mount of ['barrel', 'top', 'side', 'grip', 'magazine', 'sticker']) assert.ok(model.mounts?.[mount], `${id}: ${mount} mount`);
    const { parts } = createUpgradeVisuals(model);
    for (const a of Object.keys(upgrades.attachments)) if (attachmentFits(weapons[id], a)) assert.ok(parts[a], `${id}: ${a} part`);
  }
});

test('parts show only when fitted; the Extended Nozzle carries the muzzle (and flash) forward and back; no sticker at Standard', () => {
  for (const id of ['stapleGun', 'priceGun', 'foamDartBlaster', 'confettiCannon'] as const) {
    const model = buildWeaponModel(weapons[id]);
    const visuals = createUpgradeVisuals(model);
    const home = model.muzzle.position.z;
    visuals.show({ tier: 'standard', attachments: {} });
    assert.ok(Object.values(visuals.parts).every((p) => !p.visible), `${id}: nothing fitted, nothing shown`);
    visuals.show({ tier: 'premium', attachments: { barrel: 'extendedNozzle', sight: 'laserPointer' } });
    assert.ok(visuals.parts.extendedNozzle.visible && visuals.parts.laserPointer.visible && !visuals.parts.zoomLens.visible);
    assert.ok(model.muzzle.position.z < home - 0.02, `${id}: muzzle moved to the nozzle tip`);
    visuals.show({ tier: 'premium', attachments: { barrel: 'sawnOff' } });
    assert.ok(model.muzzle.position.z > home, `${id}: Sawn-Off shortens the muzzle`);
    const sticker = model.root.children.find((c) => c.children[0]?.children?.length === 2 && c.visible);
    assert.ok(sticker, `${id}: the tier sticker shows at Premium`);
    visuals.show({ tier: 'standard', attachments: {} });
    assert.ok(!model.root.children.some((c) => c === sticker && c.visible), `${id}: and hides at Standard`);
  }
});

test('no upgrade part floats: each one touches its gun (or the hands) within 1 cm', () => {
  for (const id of GUN_IDS) {
    const model = buildWeaponModel(weapons[id]);
    const bodyMeshes: THREE.Mesh[] = [];
    model.root.traverse((o) => { if (o instanceof THREE.Mesh) bodyMeshes.push(o); });
    const visuals = createUpgradeVisuals(model);
    model.root.updateMatrixWorld(true);
    for (const [a, holder] of Object.entries(visuals.parts)) {
      const box = new THREE.Box3();
      holder.traverse((o) => { if (o instanceof THREE.Mesh && o.name !== 'laserBeam') box.expandByObject(o); });
      box.expandByScalar(0.01);
      assert.ok(bodyMeshes.some((m) => box.intersectsBox(bounds(m))), `${id}: ${a} floats`);
    }
  }
});

test('every weapon model uses the refreshed faceted hands and sleeved cuffs without floating fingers', () => {
  for (const id of GUN_IDS) {
    const model = buildWeaponModel(weapons[id]);
    model.root.updateMatrixWorld(true);
    if ((model.skinTargets?.length ?? 0) > 1) { // AKIMBO (BOGO): a gripping hand on each gun, no support hand; the box cutter hides the left gun
      for (const { root } of model.skinTargets!) {
        for (const part of ['rightPalm', 'rightGripFingers', 'rightIndexFinger', 'gripThumb', 'rightCuff']) assert.ok(root.getObjectByName(part), `${id}: missing ${part}`);
        const palm = bounds(root.getObjectByName('rightPalm')!).expandByScalar(0.012);
        for (const finger of ['rightGripFingers', 'rightIndexFinger', 'gripThumb']) assert.ok(palm.intersectsBox(bounds(root.getObjectByName(finger)!)), `${id}: ${finger} floats`);
      }
      const left = model.skinTargets![1].root;
      model.leftHandVisible = false;
      assert.ok(!left.parent!.visible || !left.parent!.parent!.visible || !left.parent!.parent!.parent!.visible, `${id}: leftHandVisible hides the left gun`);
      model.leftHandVisible = true;
      continue;
    }
    for (const part of ['rightPalm', 'rightGripFingers', 'rightIndexFinger', 'gripThumb', 'supportPalm', 'supportFingers', 'supportThumb', 'rightCuff', 'leftCuff']) {
      assert.ok(model.root.getObjectByName(part), `${id}: missing ${part}`);
    }
    const rightPalm = bounds(model.root.getObjectByName('rightPalm')!).expandByScalar(0.012);
    for (const finger of ['rightGripFingers', 'rightIndexFinger', 'gripThumb']) {
      assert.ok(rightPalm.intersectsBox(bounds(model.root.getObjectByName(finger)!)), `${id}: ${finger} floats from rightPalm`);
    }
    const supportPalm = bounds(model.root.getObjectByName('supportPalm')!).expandByScalar(0.012);
    for (const finger of ['supportFingers', 'supportThumb']) {
      assert.ok(supportPalm.intersectsBox(bounds(model.root.getObjectByName(finger)!)), `${id}: ${finger} floats from supportPalm`);
    }
    model.leftHandVisible = false;
    assert.equal(model.root.getObjectByName('supportPalm')!.parent!.visible, false, `${id}: leftHandVisible hides support arm`);
    model.leftHandVisible = true;
    assert.equal(model.root.getObjectByName('supportPalm')!.parent!.visible, true, `${id}: leftHandVisible restores support arm`);
  }
});

test('refreshed Price Gun, Staple Gun, Nail Gun, Foam Dart Blaster, and visual-parity models expose their distinct tool parts and animate cleanly', () => {
  const expectedParts = {
    priceGun: ['priceHousing', 'priceRoll', 'emergingPriceLabel', 'heldPriceRoll'],
    stapleGun: ['stapleHousing', 'stapleUpperLever', 'stapleChannel', 'visibleStapleStrip', 'heldStapleStrip'],
    nailGun: ['nailHousing', 'nailPistonCap', 'nailDriverNose', 'nailMagazine', 'airConnector', 'heldNailStrip'],
    foamDartBlaster: ['foamHousing', 'dartDrum', 'foamForegrip', 'foamStock', 'heldDartDrum'],
    rivetRifle: ['receiver', 'airHose', 'rearSightLeft', 'rearSightRight', 'triggerGuardBottom', 'rivetDecal', 'heldRivetMagazine'],
    leafBlower: ['blowerHousing', 'blowerTank', 'fuelLine', 'pullStarter', 'blowerIntakeShroud', 'blowerImpeller', 'blowerDecal'],
    tennisBallLauncher: ['launcherReceiver', 'launcherBarrel', 'launcherPumpSlide', 'launcherHopper', 'recoilBumper', 'launcherDecal', 'launcherHeldBall'],
    coilNailer: ['receiver', 'pistonDome', 'exhaustDiffuser', 'airTransferLine', 'airCoupler', 'coilDrum', 'drumHubNut', 'coilDecal', 'heldCoilDrum'],
    barcodeScanner: ['scannerHead', 'frontBezel', 'capacitorCoils', 'ledBezel', 'checkoutCord', 'coiledCordStub', 'scannerDecal', 'heldScannerBattery'],
    bogo: ['bogoReceiver', 'bogoGrip', 'bogoMuzzleCrown', 'bogoTag', 'bogoTagEyelet', 'bogoTagBorder'],
  };
  for (const [id, names] of Object.entries(expectedParts)) {
    const model = buildWeaponModel(weapons[id as WeaponId]);
    const display = buildWeaponDisplay(weapons[id as WeaponId]);
    for (const name of names) {
      assert.ok(model.root.getObjectByName(name), `${id} model missing ${name}`);
      if (!name.startsWith('held') && name !== 'launcherHeldBall') assert.ok(display.getObjectByName(name), `${id} display missing ${name}`);
    }
    for (const sinceFire of [0.02, 0.1, Infinity]) {
      for (const reloadProgress of [0, 0.25, 0.5, 0.75, 1]) {
        model.animate(anim({ sinceFire, reloadProgress, reloadWeight: reloadProgress > 0 && reloadProgress < 1 ? 1 : 0 }));
      }
    }
  }
});


test('a finished build stitches any gun, in its stuffing\'s colour; only Overstuffed bulges; all of it comes off', () => {
  for (const def of Object.values(weapons)) {
    const model = buildWeaponModel(def);
    const visuals = createUpgradeVisuals(model);
    const look = model.root.getObjectByName('buildVisual')!;
    assert.ok(look, def.id);
    assert.equal(look.visible, false, 'a plain gun shows nothing');
    // On the gun, at the gun's scale: model.root holds the hands and arms too, so this must not come from its bounds.
    const spot = (model.mounts!.build ?? model.mounts!.sticker)!.position; // (its own build spot, else beside the warranty seal)
    assert.ok(look.position.distanceTo(new THREE.Vector3().fromArray(spot)) < 1e-6, 'anchored to the gun');
    look.visible = true;
    const size = new THREE.Box3().setFromObject(look).getSize(new THREE.Vector3());
    look.visible = false;
    assert.ok(Math.max(size.x, size.y, size.z) < .55, `no bigger than the gun: ${size.toArray()}`); // (the longest gun, the Stargazer, is about .6 m)
    let draws = 0;
    look.traverse((o) => { if (o instanceof THREE.Mesh) draws++; });
    assert.ok(draws < 16, `a built gun is carried everywhere, so it stays cheap: ${draws} draws`);
    visuals.show({ build: { stuffing: 'neonTube', heart: 'headshot', quality: 'regular' } });
    assert.equal(look.visible, true);
    assert.equal(look.getObjectByName('buildBulge')!.visible, false, 'Regular does not bulge');
    assert.equal(((look.getObjectByName('buildPatch') as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHex(), workshopStuffings.neonTube.color);
    assert.ok((look.getObjectByName('buildStitch') as THREE.InstancedMesh).count >= 10, 'stitched');
    assert.equal(((look.getObjectByName('buildThread') as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHex(), workshopStuffings.neonTube.color, 'the seam shows the stuffing too');
    visuals.show({ build: { stuffing: 'smoothie', heart: 'headshot', quality: 'overstuffed' } });
    assert.equal(look.getObjectByName('buildBulge')!.visible, true, 'Overstuffed bulges');
    assert.equal(((look.getObjectByName('buildPatch') as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHex(), workshopStuffings.smoothie.color);
    const tuft = look.getObjectByName('buildTuft')!;
    visuals.show({ build: { stuffing: 'smoothie', heart: 'headshot', quality: 'overstuffed' }, time: .4 });
    const a = tuft.position.clone();
    visuals.show({ build: { stuffing: 'smoothie', heart: 'headshot', quality: 'overstuffed' }, time: 1 });
    assert.notDeepEqual(tuft.position.toArray(), a.toArray(), 'it leaks');
    visuals.show();
    assert.equal(look.visible, false);
  }
});

// The build has to be SEEN in your hands (15 November 2026): a long seam lying on the gun's top, and a Heart badge that follows the Heart.
test('a build\'s seam runs along the top of every gun, lying on it (never floating or sunk), and the Heart badge follows a new Heart', () => {
  const NOT_GUN = /arm|palm|finger|thumb|cuff|wrist|sleeve|watch|hand/i;
  for (const def of Object.values(weapons)) {
    const model = buildWeaponModel(def);
    const visuals = createUpgradeVisuals(model);
    visuals.show({ build: { stuffing: 'smoothie', heart: 'headshot', quality: 'regular' } });
    model.root.updateMatrixWorld(true);
    const look = model.root.getObjectByName('buildVisual')!;
    const thread = look.getObjectByName('buildThread') as THREE.InstancedMesh;
    const stitches = thread.count / 2;
    // The body, both faces (a ray from a stitch straight down must meet the surface it lies on).
    const body: THREE.Mesh[] = [];
    model.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible || p.name === 'buildVisual' || NOT_GUN.test(p.name)) return;
      body.push(o);
    });
    const sides = body.map((m) => (m.material as THREE.Material).side);
    body.forEach((m) => { (m.material as THREE.Material).side = THREE.DoubleSide; });
    const m = new THREE.Matrix4(), at = new THREE.Vector3(), zs: number[] = [];
    for (let i = 0; i < thread.count; i += 2) {
      thread.getMatrixAt(i, m);
      at.setFromMatrixPosition(m).applyMatrix4(thread.matrixWorld);
      zs.push(at.z);
      const below = new THREE.Raycaster(at, new THREE.Vector3(0, -1, 0), 0, .1).intersectObjects(body, false)[0];
      assert.ok(below && below.distance < .006, `${def.id}: stitch ${i / 2} lies on the gun (${below ? (below.distance * 1000).toFixed(1) + ' mm above it' : 'nothing under it'})`);
    }
    body.forEach((mesh, i) => { (mesh.material as THREE.Material).side = sides[i]; });
    assert.ok(stitches >= 4 && Math.max(...zs) - Math.min(...zs) >= .05, `${def.id}: a seam you notice (${stitches} stitches)`); // (the Return to Sender's glass chamber leaves it the least top)
    // A re-stuff can keep the stuffing and quality and change only the Heart: the badge must change with it.
    const shape = () => (look.getObjectByName('buildBadgeShape') as THREE.Mesh).geometry;
    const before = shape();
    visuals.show({ build: { stuffing: 'smoothie', heart: 'reload', quality: 'regular' } });
    assert.notEqual(shape(), before, `${def.id}: the badge shows the new Heart`);
  }
});

test('the Courtesy Loaner wears a security tag, and only the Loaner', () => {
  const model = buildWeaponModel(weapons.stapleGun);
  const visuals = createUpgradeVisuals(model);
  const tag = model.root.getObjectByName('loanerTag')!;
  visuals.show();
  assert.equal(tag.visible, false);
  visuals.show({ loaner: true, time: .2 });
  assert.equal(tag.visible, true);
  const swung = tag.getObjectByName('loanerCard')!.parent!.rotation.z;
  visuals.show({ loaner: true, time: .6 });
  assert.notEqual(tag.getObjectByName('loanerCard')!.parent!.rotation.z, swung, 'the card swings');
  visuals.show();
  assert.equal(tag.visible, false, 'your own gun comes back without it');
});
