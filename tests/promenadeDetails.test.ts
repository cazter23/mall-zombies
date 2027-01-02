import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import './helpers/headlessGame.ts';
import { LAYOUT } from '../src/maps/mall/mall.ts';
import { createMapKit } from '../src/world/mapKit.ts';
import { createLookKit } from '../src/maps/mall/lookKit.ts';
import { buildPromenadeDetails } from '../src/maps/mall/promenadeDetails.ts';
import { batchStatic } from '../src/world/staticBatch.ts';
import { areaAt, visibleAreas } from '../src/fx/roomCulling.ts';
import type { CullArea, CullPortal } from '../src/fx/roomCulling.ts';
import { headlessGame } from './helpers/headlessGame.ts';
import type { GameMap } from '../src/game/createGame.ts';

type CullableMap = GameMap & { dispose: () => void; cullAreas: CullArea[]; cullPortals: CullPortal[] };

const Y = LAYOUT.hallway.height + .3;
function make() {
  const kit = createMapKit(new THREE.Group(), []);
  const looks = createLookKit({ kit, colliders: kit.colliders });
  buildPromenadeDetails({ kit, looks, layout: LAYOUT.level2, floorY: Y });
  return kit;
}
const region = (x0: number, z0: number, x1: number, z1: number, h = 2.9) => new THREE.Box3(new THREE.Vector3(x0, Y + .05, z0), new THREE.Vector3(x1, Y + h, z1));

test('authored details keep actual triangles clear of fighting lanes, entrances, vents, vaults and expansion approaches', () => {
  const kit = make(), spaces = [
    region(-19.3, -3.5, 19.3, -2.7), // full southern sprint/slide lane
    region(10.7, -2.8, 11.5, 4.3), region(16.7, -2.8, 17.5, 4.3),
    region(10.7, 3.2, 18, 4.0), region(12.5, 3.8, 13.5, 6.4),
    region(-7.35, 7.2, -6.65, 10.0), // display vault with full standing headroom
  ];
  for (const e of LAYOUT.level2.shoeStore.entrances) spaces.push(region(e.from + .2, 4.8, e.to - .2, 7.6));
  for (const c of LAYOUT.level2.expansionConnections) spaces.push((c.wall as string) === 'north'
    ? region(c.from + .1, 4.5, c.to - .1, 5.65, 2.4)
    : region(c.wall === 'west' ? -19.7 : 18.4, c.from + .2, c.wall === 'west' ? -18.4 : 19.7, c.to - .2));
  for (const v of LAYOUT.level2.vents) {
    const x = v.wall === 'east' ? 19.2 : v.at;
    const z = v.wall === 'south' ? -3.7 : v.wall === 'north' ? 5.2 : v.at;
    spaces.push(region(x - .45, z - .45, x + .45, z + .45, 2.3));
  }
  kit.group.updateMatrixWorld(true);
  const tri = new THREE.Triangle();
  let checked = 0;
  kit.group.traverse(m => {
    assert.ok(!(m as THREE.Light).isLight, 'no additional real lights');
    if (!(m as THREE.Mesh).isMesh) return;
    const mesh = m as THREE.Mesh;
    const p = mesh.geometry.attributes.position, index = mesh.geometry.index;
    for (let i = 0; i < (index?.count ?? p.count); i += 3) {
      [tri.a, tri.b, tri.c].forEach((v, j) => v.fromBufferAttribute(p, index ? index.getX(i + j) : i + j).applyMatrix4(mesh.matrixWorld));
      assert.ok([tri.a, tri.b, tri.c].every(v => v.toArray().every(Number.isFinite)));
      for (const b of spaces) assert.ok(!b.intersectsTriangle(tri), `${mesh.name} enters a protected route near ${tri.a.toArray()}`);
      checked++;
    }
  });
  assert.ok(checked > 1000); assert.equal(kit.colliders.length, 0);
  kit.dispose();
});

test('Pretzel Palace menu faces the walkway ahead of its frame, glass and grille', () => {
  const kit = make();
  const bounds = (name: string) => new THREE.Box3().setFromObject(kit.group.getObjectByName('promenade_detail_pretzel_' + name)!);
  const board = bounds('menu_board');
  assert.ok(bounds('menu').max.z < board.min.z);
  assert.ok(board.max.z <= bounds('glass_w').min.z + 1e-6);
  assert.ok(board.max.z < bounds('grille').min.z);
  kit.dispose();
});

test('the two pretzel expressions use distinct cells on the same merchandise sheet', () => {
  const kit = make();
  const faces = kit.group.children.filter((m): m is THREE.Mesh => m.name === 'promenade_detail_pretzel_king');
  assert.equal(faces.length, 2);
  assert.equal(faces[0].material, faces[1].material);
  assert.notDeepEqual(faces[0].geometry.attributes.uv.array, faces[1].geometry.attributes.uv.array);
  for (const name of ['bag_stamp', 'clearance_mark'])
    assert.equal((kit.group.getObjectByName('promenade_detail_' + name) as THREE.Mesh).material, faces[0].material);
  kit.dispose();
});

test('detail resources are map-owned and the static display remains within a small rendering budget', ctx => {
  const kit = make(), resources = new Set<THREE.BufferGeometry | THREE.Material | THREE.Texture>(); let triangles = 0;
  kit.group.traverse(m => {
    if (!(m as THREE.Mesh).isMesh) return;
    const mesh = m as THREE.Mesh;
    resources.add(mesh.geometry);
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      resources.add(mat);
      if ('map' in mat && mat.map) resources.add(mat.map as THREE.Texture);
    }
    triangles += (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3;
  });
  const disposed = new Set<THREE.BufferGeometry | THREE.Material | THREE.Texture>();
  for (const r of resources) r.addEventListener('dispose', () => disposed.add(r));
  kit.dispose(); assert.equal(disposed.size, resources.size);
  assert.ok(triangles < 10000, `${triangles} triangles`);
  const batched = make(); batchStatic(batched.group); let meshes = 0;
  batched.group.traverse(m => { if ((m as THREE.Mesh).isMesh) meshes++; });
  assert.ok(meshes < 65, `${meshes} meshes after batching`);
  ctx.diagnostic(`${triangles} detail triangles; ${meshes} meshes after isolated static batching (includes the neon sign)`);
  batched.dispose();
});

test('room culling includes the wider lane and shoe-store room and shows both entrances from inside', () => {
  const t = headlessGame(), map = t.g.map as CullableMap;
  const cam = new THREE.PerspectiveCamera(75, 16 / 9, .05, 200);
  cam.position.set(-8, Y + 1.6, 9.9); cam.lookAt(-7, Y + 1.6, 4); cam.updateMatrixWorld();
  assert.equal(areaAt(map.cullAreas, cam.position)?.id, 'shoePer');
  assert.equal(areaAt(map.cullAreas, new THREE.Vector3(14, Y + 1.6, -3.1))?.id, 'level2');
  const visible = visibleAreas({ areas: map.cullAreas, portals: map.cullPortals, camera: cam, isOpen: () => false })!;
  assert.ok(visible.has('shoePer') && visible.has('level2'), 'shop and visible promenade draw together');
  assert.equal(map.cullPortals.filter(p => p.a === 'level2' && p.b === 'shoePer').length, 2);
  cam.position.set(0, Y + 1.6, 4.8); cam.lookAt(0, Y + 1.6, 8);
  cam.updateMatrixWorld();
  assert.ok(visibleAreas({ areas: map.cullAreas, portals: map.cullPortals, camera: cam, isOpen: () => false })!.has('workshop'),
    'display glass exposes the workshop from the promenade');
  assert.equal(areaAt(map.cullAreas, new THREE.Vector3(0, Y + 1.6, 8))?.id, 'workshop');
  map.dispose();
});
