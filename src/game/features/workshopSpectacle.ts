// =============================================================================
// RITUAL MODE: what the Build-A-Blaster room does while a ritual runs (built by game/features/workshop.js). Everything here is show:
// it listens to the 'ritual*' events and moves the room's dynamic parts, and it changes nothing the game plays by.
//   The tank fills with the stuffing's colour as the gauge climbs; a kill in the room flies into it.
//   The hall's two lamps cycle party colours (no new lights, so the light pool is unaffected), the bulb string chases round the walls,
//   the conveyor runs, the arm carries the gun to the booth, the chute's flap swings, the jingle plays over the fighting.
// DOM-free. reset() puts every part back.
//   Room parts come from the map feature's stations (maps/mall/workshopRoom.js): tank, belt, arm, leverHandle, flap, bulbs, lamps.
// =============================================================================

import * as THREE from 'three';
import { workshopRitual as cfg } from '../../config/workshop.ts';
import type { EventBus } from '../events.ts';
import type { Zombie } from '../../zombies/zombie.ts';
import type { ZombieManager } from '../../zombies/zombieManager.ts';
import type { WorkshopFeature, WorkshopRitualController } from './workshopRitual.ts';

const color = new THREE.Color();

interface SpectacleSound {
  play(name: string, options?: { volume?: number }): unknown;
}

interface SpectacleSoundStage {
  play(name: string, options: { position: THREE.Vector3; def: { profile: string; maxDistance: number }; volume?: number }): unknown;
}

export interface WorkshopSpectacleContext {
  bench: WorkshopFeature;
  ritual: Pick<WorkshopRitualController, 'gunPosition' | 'stuffingColor' | 'phase' | 'status' | 'steering'>;
  events: EventBus;
  zombies: Pick<ZombieManager, 'playTankDeath'>;
  player: { position: THREE.Vector3 };
  sound?: SpectacleSound | null;
  soundStage?: SpectacleSoundStage | null;
}

export interface WorkshopSpectacleController {
  readonly party: boolean;
  update(dt: number): void;
  sync(): void;
  reset(): void;
}

export function createWorkshopSpectacle({ bench, ritual, events, zombies, player, sound, soundStage = null }: WorkshopSpectacleContext): WorkshopSpectacleController {
  const { stations } = bench;
  const { tank, belt, arm, flap, leverHandle, bulbs } = stations;
  const lamps = stations.lamps ?? [];
  const show = cfg.spectacle;
  const topKills = cfg.qualities[cfg.qualities.length - 1].minKills;
  const idleBulb = new THREE.Color();
  bulbs.getColorAt(0, idleBulb);
  const homeLampColors = lamps.map((lamp) => lamp.color.clone());
  const { up: leverUp, down: leverDown } = stations.leverAngles;
  const playAt = (name: string, pos: THREE.Vector3, def = { profile: 'body', maxDistance: 26 }, volume = 1): void => {
    if (soundStage && pos) soundStage.play(name, { position: pos, def, volume });
    else sound?.play(name, { volume });
  };

  let party = false;
  let kills = 0, shownFill = 0;
  let partyTimer = 0, partyIndex = 0;
  let bulbTimer = 0, bulbStep = 0;
  let jingleTimer = 0;
  let flapAngle = 0;
  let leverTarget = leverUp;

  function setFill(fraction: number): void {
    tank.fill.scale.y = Math.max(.02, fraction * tank.height);
    tank.fluff.count = Math.round(fraction * tank.fluffCount);
  }

  function paintBulbs(): void {
    for (let i = 0; i < bulbs.count; i++) {
      if (party) color.setHex(show.partyColors[(i + bulbStep) % show.partyColors.length]);
      bulbs.setColorAt(i, party ? color : idleBulb);
    }
    if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
  }

  function setParty(on: boolean): void {
    if (on === party) return;
    party = on;
    partyTimer = bulbTimer = jingleTimer = 0;
    if (!on) lamps.forEach((lamp, i) => lamp.color.copy(homeLampColors[i]));
    paintBulbs();
  }

  function clearTank(): void {
    kills = 0;
    shownFill = 0;
    setFill(0);
  }

  // (Above the belt: the gun has been lifted.)
  const tankClearY = (): number => stations.path[3].y + .05;

  function placeArm(): void {
    const gunAt = ritual.gunPosition;
    const x = gunAt ? Math.max(arm.minX, Math.min(arm.maxX, gunAt.x)) : arm.minX;
    arm.group.position.x = x;
    // The cable reaches the gun once it has come off the belt; otherwise the claw waits at the top of the post.
    const reach = gunAt && gunAt.x >= arm.minX - .01 && gunAt.y > tankClearY() ? arm.railY - gunAt.y : .4;
    arm.cable.scale.y = Math.max(.1, reach - .1);
    arm.cable.position.y = -arm.cable.scale.y / 2 - .1;
    arm.claw.position.y = -reach;
  }

  events.on('ritualStart', () => {
    clearTank();
    const stuffingColor = ritual.stuffingColor;
    if (stuffingColor !== null) tank.fill.material.color.setHex(stuffingColor);
    setParty(true);
  });
  events.on('ritualKill', ({ zombie, kills: count }) => {
    kills = count;
    zombies.playTankDeath(zombie as Zombie, tank.mouth);
    playAt('tankGulp', tank.mouth);
  });
  events.on('ritualReady', ({ reason }) => {
    setParty(false);
    // (Nobody pulls it any more: it drops by itself with a clunk when the order is done.)
    leverTarget = leverDown;
    playAt('leverClunk', stations.lever ?? leverHandle.position ?? tank.mouth);
    void reason;
  });
  events.on('ritualCollect', () => {
    clearTank();
    leverTarget = leverUp;
  });
  events.on('chuteDrop', () => {
    flapAngle = show.flapOpenAngle * 1.4; // knocked open as it falls through
    playAt('chuteThunk', stations.chuteMouth ?? flap.position ?? tank.mouth);
  });

  function resetShow(): void {
    setParty(false);
    clearTank();
    flapAngle = 0;
    flap.rotation.x = 0;
    leverTarget = leverUp;
    leverHandle.rotation.z = leverUp;
    belt.offset.x = 0;
    tank.fluff.rotation.y = 0;
    placeArm();
  }

  return {
    get party() { return party; },

    update(dt) {
      shownFill += (Math.min(1, kills / topKills) - shownFill) * Math.min(1, dt / show.fillSeconds);
      if (ritual.phase !== 'idle') {
        setFill(shownFill);
        tank.fluff.rotation.y += show.fluffTurnSpeed * dt;
      }
      const flapTarget = ritual.steering ? show.flapOpenAngle : 0;
      flapAngle += (flapTarget - flapAngle) * Math.min(1, dt / show.flapSeconds);
      flap.rotation.x = flapAngle;
      leverHandle.rotation.z += (leverTarget - leverHandle.rotation.z) * Math.min(1, dt / show.leverSeconds);
      placeArm();
      if (!party) return;

      belt.offset.x -= show.beltSpeed * dt;
      partyTimer -= dt;
      if (partyTimer <= 0) {
        partyTimer = show.partySeconds;
        partyIndex = (partyIndex + 1) % show.partyColors.length;
        lamps.forEach((lamp, i) => lamp.color.setHex(show.partyColors[(partyIndex + i) % show.partyColors.length]));
      }
      bulbTimer -= dt;
      if (bulbTimer <= 0) {
        bulbTimer = show.bulbSeconds;
        bulbStep = (bulbStep + 1) % show.partyColors.length;
        paintBulbs();
      }
      jingleTimer -= dt;
      if (jingleTimer <= 0) {
        jingleTimer = show.jingleSeconds;
        if (soundStage) {
          soundStage.play('ritualJingle', { position: tank.mouth, def: { profile: 'alert', maxDistance: show.jingleRange } });
        } else {
          const volume = Math.max(0, 1 - player.position.distanceTo(tank.mouth) / show.jingleRange);
          if (volume > 0) sound?.play('ritualJingle', { volume });
        }
      }
    },

    sync() {
      resetShow();
      if (ritual.phase === 'idle') return;
      kills = ritual.status?.kills ?? 0;
      shownFill = Math.min(1, kills / topKills);
      const stuffingColor = ritual.stuffingColor;
      if (stuffingColor != null) tank.fill.material.color.setHex(stuffingColor);
      setFill(shownFill);
      if (ritual.phase === 'running') {
        leverTarget = leverUp;
        leverHandle.rotation.z = leverUp;
        setParty(true);
      } else if (ritual.phase === 'ready') {
        leverTarget = leverDown;
        leverHandle.rotation.z = leverDown;
        setParty(false);
      }
      placeArm();
    },

    reset: resetShow,
  };
}
