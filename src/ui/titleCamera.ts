// =============================================================================
// TITLE CAMERA: the slow flyover behind the main menu. Plays the map's camera shots (map.titleShots) one after
// another, forever: each shot glides the camera from `from` to `to` while its gaze moves from `lookFrom` to
// `lookTo` (smoothly eased), and the picture fades to black and back at every cut. Pure math, no DOM, so it can be
// tested in Node; main.js applies the pose to the real camera and the fade to the title screen.
//
//   createTitleCamera(shots, { shotSeconds, fadeSeconds, shuffle, random })
//     update(dt)                  advance (seconds)
//     apply(camera) -> fade 0..1  put the camera at the current pose; returns how black the screen should be
//     restart()                   back to the start of a shot cycle (reshuffles when shuffle is enabled)
//     shotIndex, shotTime         where it is (actual index into `shots`, for tests)
// A shot: { from: [x, y, z], to: [x, y, z], lookFrom: [x, y, z], lookTo: [x, y, z], name?: string }
// =============================================================================

import * as THREE from 'three';

export type TitleShotPoint = [number, number, number];

export interface TitleShot {
  from: TitleShotPoint;
  to: TitleShotPoint;
  lookFrom: TitleShotPoint;
  lookTo: TitleShotPoint;
  name?: string;
}

export interface TitleCameraOptions {
  shotSeconds?: number;
  fadeSeconds?: number;
  shuffle?: boolean;
  random?: () => number;
}

export interface TitleCamera {
  readonly shotIndex: number;
  readonly shotTime: number;
  update(dt: number, shot?: TitleShot | null): void;
  apply(camera: THREE.Camera): number;
  restart(): void;
}

const smooth = (t: number): number => t * t * (3 - 2 * t);

function buildOrder(count: number, shuffle: boolean, random: () => number, avoidFirst = -1): number[] {
  const order = Array.from({ length: count }, (_, i) => i);
  if (!shuffle || count <= 1) return order;
  for (let i = count - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (avoidFirst >= 0 && order[0] === avoidFirst) {
    const swapWith = 1 + Math.floor(random() * (count - 1));
    [order[0], order[swapWith]] = [order[swapWith], order[0]];
  }
  return order;
}

export function createTitleCamera(
  shots: readonly TitleShot[],
  { shotSeconds = 9, fadeSeconds = 0.8, shuffle = false, random = Math.random }: TitleCameraOptions = {},
): TitleCamera {
  if (!shots?.length) throw new Error('titleCamera: the map has no titleShots');
  let preview: TitleShot | null = null;
  let order = buildOrder(shots.length, shuffle, random);
  let cursor = 0;
  let time = 0;
  const pos = new THREE.Vector3();
  const look = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();

  function pose(out: THREE.Vector3, outLook: THREE.Vector3): void {
    const shot = preview ?? shots[order[cursor]];
    const t = preview ? (1 - Math.cos(Math.PI * time / shotSeconds)) / 2 : smooth(Math.min(1, time / shotSeconds));
    out.copy(a.fromArray(shot.from)).lerp(b.fromArray(shot.to), t);
    outLook.copy(a.fromArray(shot.lookFrom)).lerp(b.fromArray(shot.lookTo), t);
  }

  return {
    get shotIndex() {
      return order[cursor];
    },
    get shotTime() {
      return time;
    },

    /**
     * @param dt
     * @param shot
     */
    update(dt, shot = null) {
      if (preview !== shot) {
        preview = shot;
        time = 0;
      }
      // Glide back and forth without cutting away from the selected arena.
      if (preview) { time += dt; return; }
      time += dt;
      while (time >= shotSeconds) {
        time -= shotSeconds;
        cursor += 1;
        if (cursor >= order.length) {
          const lastShot = order[order.length - 1];
          order = buildOrder(shots.length, shuffle, random, lastShot);
          cursor = 0;
        }
      }
    },

    /** Moves the camera to the current pose. Returns the black fade (1 at a cut, 0 mid-shot). */
    apply(camera) {
      pose(pos, look);
      camera.position.copy(pos);
      camera.up.set(0, 1, 0);
      camera.lookAt(look);
      if (preview) return 0;
      const edge = Math.min(time, shotSeconds - time);
      return edge >= fadeSeconds ? 0 : 1 - edge / fadeSeconds;
    },

    restart() {
      const currentShot = order[cursor];
      preview = null;
      order = buildOrder(shots.length, shuffle, random, currentShot);
      cursor = 0;
      time = 0;
    },
  };
}
