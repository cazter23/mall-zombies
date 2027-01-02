// =============================================================================
// MAPS
// Every playable map is a folder under src/maps/ with a build function that
// returns the MAP INTERFACE below. The game (game/createGame.ts) only ever talks to that interface,
// so adding a map = adding a folder + one line in `maps`.
//
// Map interface (what build(scene, colliders) returns):
//   id            'mall'
//   group         THREE.Group holding EVERYTHING the map added (meshes, lights,
//                 debug markers), so removing it unloads the map's visuals
//   zones         { [zoneId]: { label, open } }   the starting zone is open
//   doors         [door]   physical barriers (world/door.ts), with stable ids and animation/collision hooks
//   areaUnlocks   optional controller (world/areaUnlocks.ts): destination(door), unlock(areaId), openAll(), reset().
//   areaAt(point), barriersAround(areaOrPoint)  spatial area and its physical shutters (excluding escalators)
//                 Purchases unlock one destination; connections open free when both endpoints are owned.
//                 Maps without this controller retain individual door purchases and opensZones behavior.
//   spawnPoints   [{ name, zone, position }]      zombie spawns, tagged by zone
//   features      [{ kind, name, zone, position, normal, ...that kind's fields }]  everything (besides doors)
//                 the player interacts with; built by kind in game/features/ (an unknown kind is an error).
//                 Kinds now: 'wallBuy' (+ weapon: a config/weapons.ts id), 'ammoCache'
//   playerSpawn   { position, yaw }
//   titleShots    [{ from, to, lookFrom, lookTo }]   the main menu's camera flyover (ui/titleCamera.ts)
//   benchmarkShots [{ name, from, to, lookFrom, lookTo }]  optional: the timed camera route of the benchmark (fx/benchmark.ts)
//   gradeZones    [{ grade, minX, maxX, minZ, maxZ, minY?, maxY? }]  optional: zone lighting (fx/zoneGrading.ts, config/look.ts grading)
//   minimap       optional { floors: [{ id, label, below?, rooms: [cullArea ids] }], shapes?: { roomId: rect }, voids?: [{ floor, ...rect }] }
//                 the mall directory's floor plan (game/minimapPlan.ts); a map without it has no minimap
//   ambience      optional [{ id, kind, zone, position: [x,y,z], range, gain?, pulse? }] spatial loops
//   ambientEvents optional [{ id, sound, zone, position: [x,y,z], range, minSeconds, maxSeconds, gain? }] local one-shots
//   update(dt)    animate doors etc.
//   reset()       new run: close doors, lock zones
//   dispose()     unload: remove its colliders from the shared list, free its GPU memory
//                 (geometries, materials, textures) and take its group out of the scene
// Its solid boxes are pushed into the shared `colliders` array passed in (the
// player, zombies and bullets all use that one list). Maps build with the map kit
// (world/mapKit.ts: boxes, walls with doorways, shutter doors, signs, markers).
// =============================================================================

import type * as THREE from 'three';
import type { ColliderList } from '../world/collision.ts';
import { buildMall } from './mall/mall.ts';
import type { MallMap } from './mall/mall.ts';
import { createAreaQueries } from './areaBarriers.ts';
import type { AreaQueries } from './areaBarriers.ts';

export const maps = {
  mall: buildMall,
};

export type MapId = keyof typeof maps;
export type LoadedMap = MallMap & AreaQueries<MallMap['doors'][number]>;

export function loadMap(id: string, scene: THREE.Scene, colliders: ColliderList): LoadedMap {
  const build = Object.hasOwn(maps, id) ? maps[id as MapId] : undefined;
  if (!build) throw new Error(`Unknown map "${id}". Known maps: ${Object.keys(maps).join(', ')}`);
  const map = build(scene, colliders);
  return Object.assign(map, createAreaQueries(map));
}
