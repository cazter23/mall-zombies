import * as THREE from 'three';
import { buildMascotBadge, buildMascotHead } from './mascotHeads.ts';
import type { MascotHeadKit } from './mascotHeads.ts';
import { statusGlow } from './statusTint.ts';
import { workshopStuffings } from '../config/workshop.ts';
import type { MascotFacePieceConfig, MascotPieceConfig, Vec3 } from '../config/zombies.ts';
import type { HitPart } from '../weapons/gunStats.ts';
import type { MascotHelmet, Zombie, ZombieHitbox, ZombieModel, ZombieType } from './zombie.ts';

const SLIP_ANGLE = workshopStuffings.popcornButter.puddle.slipAngle;

interface MascotTrackedHitbox extends ZombieHitbox {
  localBox: THREE.Box3;
  group: THREE.Group;
  toWorld: THREE.Matrix4;
  toLocal: THREE.Matrix4;
}

interface StuffingPiece {
  mesh: THREE.Mesh;
  scatter: THREE.Vector3;
}

// Each articulated foam piece supplies the same local box to the model and the
// shot test. The fixed tick places hitboxes, while render can interpolate the root.
// The body is shared by every costume; the helmet comes from the costume's head (zombies/mascotHeads.js).
// A helmet can come off more than once (Captain Coupon puts his back on: beginReclaim / finishReclaim).
const smooth = (t: number): number => t * t * (3 - 2 * t);

// Lightly beveled unit cube keeping exact [-0.5, 0.5] bounds on all axes so every localBox hitbox stays unchanged.
function makeBeveledUnitBox(): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(1, 1, 1, 2, 2, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
    const edges = (ax > 0.45 ? 1 : 0) + (ay > 0.45 ? 1 : 0) + (az > 0.45 ? 1 : 0);
    if (edges >= 2) {
      const s = edges === 3 ? 0.88 : 0.94;
      pos.setXYZ(i, x * s, y * s, z * s);
    }
  }
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  return geo;
}

export function createMascotModel(type: ZombieType, random: () => number): ZombieModel {
  const cfg = type.mascot!;
  const plastic = type.plastic!;
  const root = new THREE.Group();
  root.name = type.id;
  const body = new THREE.Group();
  const upper = new THREE.Group();
  upper.position.y = cfg.hipY;
  root.add(body);
  body.add(upper);

  const geometry = makeBeveledUnitBox();
  const materials = new Map<number, THREE.MeshStandardMaterial>();
  const ownMaterials: THREE.MeshStandardMaterial[] = []; // a head's own materials (textured print...), freed with the colour ones
  const eachMaterial = (fn: (m: THREE.MeshStandardMaterial) => void): void => {
    for (const m of materials.values()) fn(m);
    for (const m of ownMaterials) fn(m);
  };
  function colorMaterial(color: number): THREE.MeshStandardMaterial {
    let m = materials.get(color);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, roughness: plastic.roughness });
      materials.set(color, m);
    }
    return m;
  }
  function block(parent: THREE.Object3D, color: number, size: Vec3, at: Vec3, tilt = 0): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, colorMaterial(color));
    mesh.scale.set(...size);
    mesh.position.set(...at);
    mesh.rotation.z = tilt;
    parent.add(mesh);
    return mesh;
  }
  // Any other shape a head needs. `material` is a colour (shared like the blocks) or a material made with kit.material.
  function shape(parent: THREE.Object3D, shapeGeometry: THREE.BufferGeometry, material: number | THREE.Material, at: Vec3 = [0, 0, 0], rotation: Vec3 = [0, 0, 0], scale: Vec3 = [1, 1, 1]): THREE.Mesh {
    const mesh = new THREE.Mesh(shapeGeometry, typeof material === 'number' ? colorMaterial(material) : material);
    mesh.position.set(...at);
    mesh.rotation.set(...rotation);
    mesh.scale.set(...scale);
    parent.add(mesh);
    return mesh;
  }
  function ownMaterial(params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
    const made = new THREE.MeshStandardMaterial({ roughness: plastic.roughness, ...params });
    ownMaterials.push(made);
    return made;
  }

  function piece(parent: THREE.Object3D, name: string, { size, at }: MascotPieceConfig, color: number): THREE.Group {
    const group = new THREE.Group();
    group.name = name;
    group.position.set(...at);
    parent.add(group);
    block(group, color, size, [0, 0, 0]);
    return group;
  }

  function decorate(parent: THREE.Object3D, parts: readonly MascotFacePieceConfig[]): void {
    for (const { color, size, at, tilt } of parts) {
      block(parent, cfg.colors[color], size, [at[0], at[1], at[2] ?? 0], tilt);
    }
  }

  // The union of the group's meshes, in the group's own space. A head may nest groups and use more than boxes,
  // so each mesh brings its own geometry's bounds through the transforms between it and the group.
  function track(group: THREE.Group, part: HitPart): MascotTrackedHitbox {
    const localBox = new THREE.Box3();
    const addMeshes = (node: THREE.Object3D, toGroup: THREE.Matrix4 | null): void => {
      for (const child of node.children) {
        child.updateMatrix();
        const matrix = toGroup ? new THREE.Matrix4().multiplyMatrices(toGroup, child.matrix) : child.matrix;
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
          localBox.union(mesh.geometry.boundingBox!.clone().applyMatrix4(matrix));
        }
        if (child.children.length) addMeshes(child, matrix);
      }
    };
    addMeshes(group, null);
    return { part, box: new THREE.Box3(), localBox, group, toWorld: new THREE.Matrix4(), toLocal: new THREE.Matrix4() };
  }

  const kit: MascotHeadKit = { block, shape, decorate, material: ownMaterial, colors: cfg.colors };
  const torso = piece(upper, 'mascotTorso', cfg.torso, cfg.colors.suit);
  decorate(torso, cfg.uniform);
  if (cfg.badge) buildMascotBadge(cfg.badge, torso, kit); // (Employee of the Month)
  const bodyBoxes: MascotTrackedHitbox[] = [track(torso, 'body')];
  const helmet = new THREE.Group();
  helmet.name = 'mascotHelmet';
  helmet.position.set(...cfg.helmet.at);
  upper.add(helmet);
  buildMascotHead(cfg.head, helmet, kit);
  const head = piece(upper, 'mascotHead', cfg.exposedHead, cfg.colors.skin);
  decorate(head, cfg.zombieFace);
  head.visible = false;

  const legs: THREE.Group[] = [], arms: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * cfg.legX, cfg.hipY, 0);
    body.add(leg);
    legs.push(leg);
    bodyBoxes.push(
      track(piece(leg, 'mascotLeg', cfg.thigh, cfg.colors.suit), 'body'),
      track(piece(leg, 'mascotBoot', cfg.boot, cfg.colors.boot), 'body'),
    );

    const arm = new THREE.Group();
    const [x, y, z] = cfg.shoulder;
    arm.position.set(side * x, y, z);
    upper.add(arm);
    arms.push(arm);
    bodyBoxes.push(
      track(piece(arm, 'mascotSleeve', cfg.sleeve, cfg.colors.suit), 'body'),
      track(piece(arm, 'mascotMitt', cfg.mitt, cfg.colors.trim), 'body'),
    );
  }
  const covered = [track(helmet, 'head'), ...bodyBoxes];
  const exposed = [track(head, 'head'), ...bodyBoxes];

  // Putting the helmet back on (Captain Coupon): it is held in the root's space while it travels from the floor to
  // the shoulders, then goes back into its own place on the upper body.
  const liftFrom = new THREE.Vector3();
  const liftFromTurn = new THREE.Quaternion();
  const socket = new THREE.Vector3(cfg.helmet.at[0], cfg.hipY + cfg.helmet.at[1], cfg.helmet.at[2]);
  const upright = new THREE.Quaternion();

  function poseLift(zombie: Zombie): void {
    const lift = cfg.reclaim!.lift;
    const t = 1 - zombie.mascotLift / cfg.reclaim!.reclaimSeconds; // 0 -> 1 over the lift
    const reaching = t < lift.reachShare;
    const k = reaching ? 0 : smooth((t - lift.reachShare) / (1 - lift.reachShare));
    const bend = reaching ? smooth(t / lift.reachShare) : 1 - k;
    upper.rotation.set(-bend * lift.bend, 0, 0);
    for (const arm of arms) arm.rotation.x = reaching ? bend * lift.armsReach : THREE.MathUtils.lerp(lift.armsReach, lift.armsHold, Math.sin(k * Math.PI));
    if (helmet.parent !== root) return; // (only while it is in his hands)
    helmet.position.lerpVectors(liftFrom, socket, k);
    helmet.position.y += Math.sin(k * Math.PI) * lift.rise; // up over the head, then down onto it
    helmet.quaternion.slerpQuaternions(liftFromTurn, upright, k);
  }

  let clock = 0;
  let lastFlash = 0;
  let lastGlow = 0;
  const glowColor = new THREE.Color();

  function pose(zombie: Zombie, alpha: number): void {
    root.position.lerpVectors(zombie.prevPosition, zombie.position, alpha);
    const yaw = zombie.yaw - zombie.prevYaw;
    root.rotation.y = zombie.prevYaw + Math.atan2(Math.sin(yaw), Math.cos(yaw)) * alpha;

    const { pose: tuning } = cfg;
    const bare = zombie.mascotHeadOff;
    const stride = Math.sin(zombie.mascotWalkPhase) * Math.min(1, zombie.horizontalSpeed / zombie.speed);
    const legSwing = bare ? tuning.rushStride : tuning.shambleStride;
    const armSwing = bare ? tuning.rushArm : tuning.shambleArm;
    const flinch = zombie.flinchDuration > 0 ? Math.max(0, Math.min(1, zombie.flinchTimer / zombie.flinchDuration)) : 0;
    const flash = flinch > 0 ? 0.48 * (flinch * flinch) : 0;
    const glow = flash < 0.25 ? statusGlow(zombie, clock, glowColor) * (1 - flash * 2) : 0;
    if (glow > 0) {
      eachMaterial((m) => {
        m.emissive.copy(glowColor).multiplyScalar(glow);
        if (flash > 0) { m.emissive.r += flash; m.emissive.g += flash; m.emissive.b += flash; }
      });
      lastFlash = -1;
    } else if (flash !== lastFlash || lastGlow > 0) {
      eachMaterial((m) => m.emissive.setScalar(flash));
      lastFlash = flash;
    }
    lastGlow = glow;
    upper.rotation.set(tuning.recoil * flinch - (bare ? tuning.rushLean : 0), 0, stride * tuning.sway);
    legs[0].rotation.x = stride * legSwing;
    legs[1].rotation.x = -stride * legSwing;
    legs[0].rotation.z = 0;
    legs[1].rotation.z = 0;
    arms[0].rotation.x = -stride * armSwing;
    arms[1].rotation.x = stride * armSwing;
    arms[0].rotation.z = 0;
    arms[1].rotation.z = 0;

    const { attack } = type;
    if (zombie.state === 'windup') {
      const raise = zombie.windupSeconds - attack.slamSeconds;
      const raised = Math.PI / 2 + attack.armsRaisedRadians;
      const slammed = Math.PI / 2 + attack.armsSlammedRadians;
      for (const arm of arms) {
        if (zombie.stateTime < raise) {
          arm.rotation.x = THREE.MathUtils.lerp(arm.rotation.x, raised, zombie.stateTime / raise);
        } else {
          arm.rotation.x = THREE.MathUtils.lerp(raised, slammed, ((zombie.stateTime - raise) / attack.slamSeconds) ** 2);
        }
      }
    } else if (zombie.state === 'swing') {
      for (const arm of arms) arm.rotation.x = Math.PI / 2 + attack.armsSlammedRadians;
      upper.rotation.x -= tuning.attackLean;
    }
    if (zombie.mascotRage > 0 && zombie.isAlive) {
      upper.rotation.z = Math.sin(zombie.mascotRage * cfg.rage.shakeRate) * cfg.rage.shake;
      for (const arm of arms) arm.rotation.x = Math.PI / 2 + attack.armsRaisedRadians;
    }
    if (zombie.mascotLift > 0 && zombie.isAlive) poseLift(zombie);

    body.rotation.x = 0;
    if (zombie.state === 'spawning') {
      const t = Math.min(1, zombie.stateTime / type.spawnSeconds);
      const left = 1 - t * t * (3 - 2 * t);
      // Out of the Returns Chute it falls in, tumbling, instead of rising through the floor.
    if ((zombie.dropHeight ?? 0) > 0) body.rotation.x = left * tuning.dropTumble;
    root.position.y += (zombie.dropHeight ?? 0) > 0 ? (zombie.dropHeight ?? 0) * left : -cfg.spawnDepth * left;
    } else if (!zombie.isAlive) {
      const tip = smooth(Math.min(1, zombie.stateTime / type.fallSeconds));
      body.rotation.x = tuning.deathTip * tip;
      arms[0].rotation.z = 0.45 * tip;
      arms[1].rotation.z = -0.5 * tip;
      arms[0].rotation.x = -0.35 * tip;
      arms[1].rotation.x = -0.2 * tip;
      legs[0].rotation.z = -0.08 * tip;
      legs[1].rotation.z = 0.08 * tip;
      const sink = (zombie.stateTime - type.fallSeconds - type.corpseSeconds) / type.sinkSeconds;
      root.position.y -= tuning.sinkDepth * THREE.MathUtils.clamp(sink, 0, 1);
    } else {
      // Popcorn Butter: flat on its back (pose() is also read by updateHitboxes, so the boxes follow).
      body.rotation.x = (zombie.slipPose ?? 0) * SLIP_ANGLE;
    }
  }

  const drop = cfg.drop;
  const debris = new THREE.Group();
  debris.name = 'mascotDebris';
  const launch = new THREE.Vector3();
  const velocity = new THREE.Vector3();
  const initialSpin = new THREE.Euler();
  const stuffing: StuffingPiece[] = [];
  let restYaw = 0;
  let floor = 0;
  let owners = 1; // the body, and the fallen helmet once there is one: they share a geometry and materials
  const free = () => {
    owners -= 1;
    if (owners > 0) return;
    geometry.dispose();
    for (const material of materials.values()) material.dispose();
    for (const material of ownMaterials) material.dispose();
  };

  function releaseHead(zombie: Zombie): MascotHelmet {
    pose(zombie, 1);
    root.updateWorldMatrix(true, true);
    helmet.getWorldPosition(launch);
    root.parent?.add(debris);
    debris.position.copy(launch);
    debris.attach(helmet);
    initialSpin.copy(helmet.rotation);
    head.visible = true;
    floor = zombie.position.y + drop.floorClearance;
    velocity.set(...drop.velocity).applyAxisAngle(THREE.Object3D.DEFAULT_UP, zombie.yaw);

    // The stuffing burst (the same pieces again if the helmet comes off a second time).
    for (let i = 0; i < drop.stuffingCount; i++) {
      if (!stuffing[i]) {
        const color = type.splatColors[i % type.splatColors.length];
        const mesh = block(debris, color, [drop.stuffingSize, drop.stuffingSize, drop.stuffingSize], [0, 0, 0]);
        stuffing.push({ mesh, scatter: new THREE.Vector3() });
      }
      const { scatter } = stuffing[i];
      scatter.set(random() * 2 - 1, random(), random() * 2 - 1).multiplyScalar(drop.stuffingSpeed);
      scatter.y += drop.stuffingUp;
    }
    return fallenHelmet();
  }

  // The helmet after it comes off. It outlives the body, so the zombie manager owns it: update() each tick, dispose() when the round ends.
  function fallenHelmet(): MascotHelmet {
    owners += 1;
    let age = 0, reach = 1;
    const seen = new THREE.Vector3();
    const landing = launch.clone().addScaledVector(velocity, drop.tumbleSeconds);
    const rest = landing.clone().setY(floor); // where it ends up lying (short of a wall: setReach)
    const handle: MascotHelmet = {
      landing, // where it would come down (the manager checks the way there for walls)
      rest,
      gone: false, // true once disposed (the round ended, a newer helmet took its place, it was picked up)
      setReach(fraction: number): void {
        reach = fraction;
        rest.set(launch.x + (landing.x - launch.x) * reach, floor, launch.z + (landing.z - launch.z) * reach);
      },
      update(dt: number, target: THREE.Vector3): void {
        age += dt;
        animateDebris(age, reach);
        if (age < drop.tumbleSeconds) {
          restYaw = helmet.rotation.y;
          return;
        }
        // Down: it sits up and slowly turns to look at you.
        const settle = smooth(Math.min(1, (age - drop.tumbleSeconds) / cfg.leftHelmets.settleSeconds));
        helmet.rotation.x *= 1 - settle;
        helmet.rotation.z *= 1 - settle;
        helmet.getWorldPosition(seen);
        const wanted = Math.atan2(-(target.x - seen.x), -(target.z - seen.z));
        const turn = Math.atan2(Math.sin(wanted - restYaw), Math.cos(wanted - restYaw));
        restYaw += Math.sign(turn) * Math.min(Math.abs(turn), cfg.leftHelmets.turnSpeed * dt);
        helmet.rotation.y = restYaw;
      },
      dispose() {
        if (handle.gone) return;
        handle.gone = true;
        debris.removeFromParent();
        free();
      },
    };
    return handle;
  }

  function animateDebris(age: number, reach: number): void {
    const t = Math.min(age, drop.tumbleSeconds);
    if (helmet.parent === debris) {
      helmet.position.copy(velocity).multiplyScalar(t);
      helmet.position.y = Math.max(floor - launch.y, helmet.position.y - drop.gravity * t * t / 2);
      helmet.position.x *= reach;
      helmet.position.z *= reach;
      helmet.rotation.set(initialSpin.x + drop.spin[0] * t, initialSpin.y + drop.spin[1] * t, initialSpin.z + drop.spin[2] * t);
    }

    const scale = drop.stuffingSize * Math.max(0, 1 - age / drop.stuffingSeconds);
    for (const { mesh, scatter } of stuffing) {
      mesh.visible = scale > 0;
      mesh.scale.setScalar(scale);
      mesh.position.copy(scatter).multiplyScalar(age);
      mesh.position.y -= drop.gravity * age * age / 2;
      mesh.rotation.set(scatter.z * age, scatter.x * age, 0);
    }
  }

  return {
    root,
    releaseHead,
    // Captain Coupon picks his helmet up off the floor: from here it rides in his hands (poseLift) until finishReclaim.
    beginReclaim(zombie: Zombie): void {
      pose(zombie, 1);
      root.updateWorldMatrix(true, true);
      root.attach(helmet); // (keeps it exactly where it lies)
      liftFrom.copy(helmet.position);
      liftFromTurn.copy(helmet.quaternion);
    },
    // ...and it is on again: back in its place, the green head hidden.
    finishReclaim(): void {
      upper.add(helmet);
      helmet.position.set(...cfg.helmet.at);
      helmet.quaternion.identity();
      head.visible = false;
    },
    // He died with it in his hands: it falls with the body (and goes when the body does).
    dropReclaim(): void {
      if (helmet.parent !== root) return;
      root.updateWorldMatrix(true, true);
      upper.attach(helmet);
    },
    updateHitboxes(zombie: Zombie): ZombieHitbox[] {
      pose(zombie, 1);
      root.updateWorldMatrix(true, true);
      const hitboxes = zombie.mascotHeadOff ? exposed : covered;
      for (const hitbox of hitboxes) {
        hitbox.toWorld.copy(hitbox.group.matrixWorld);
        hitbox.box.copy(hitbox.localBox).applyMatrix4(hitbox.toWorld);
        hitbox.toLocal.copy(hitbox.toWorld).invert();
      }
      return hitboxes;
    },
    update(frameTime: number, zombie: Zombie, alpha: number): void {
      clock += frameTime ?? 0;
      pose(zombie, alpha);
    },
    dispose() {
      root.removeFromParent();
      free();
    },
  };
}
