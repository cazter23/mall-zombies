import { BoxGeometry, Group, Mesh, MeshStandardMaterial, TorusGeometry } from 'three';
import type { Scene, Vector3 } from 'three';
import { closingTime } from '../config/closingTime.ts';
import { createBeacon } from './beacon.ts';
import type { Beacon } from './beacon.ts';

interface KeyPartSpec {
  size: readonly number[];
  at: readonly number[];
}

export interface ClosingKeyView {
  drop(id: string, position: Vector3): void;
  remove(id: string): void;
  update(dt: number): void;
}

export function createClosingKeyView(scene: Scene): ClosingKeyView {
  const { visual } = closingTime;
  const root = new Group();
  root.name = 'closingKeys';
  root.userData.dynamic = true;
  scene.add(root);
  const gold = new MeshStandardMaterial({
    color: visual.color, emissive: visual.color, emissiveIntensity: visual.emissiveIntensity,
  });
  const ink = new MeshStandardMaterial({ color: visual.signature.inkColor });
  const { radius, tube, radialSegments, tubularSegments } = visual.ring;
  const ring = new TorusGeometry(radius, tube, radialSegments, tubularSegments);
  const box = new BoxGeometry();
  function part({ size, at }: KeyPartSpec, material: MeshStandardMaterial = gold): Mesh {
    const mesh = new Mesh(box, material);
    mesh.scale.set(size[0], size[1], size[2]);
    mesh.position.set(at[0], at[1], at[2]);
    return mesh;
  }
  const props = new Map<string, Group>();
  const beacons = new Map<string, Beacon>(); // (a light column over each dropped key: fx/beacon.ts)
  let clock = 0;
  for (const id of Object.keys(closingTime.lines)) {
    const beacon = createBeacon({ color: visual.color });
    beacon.root.visible = false;
    root.add(beacon.root);
    beacons.set(id, beacon);
    const prop = new Group();
    prop.name = id;
    prop.visible = false;
    if (id === 'manager') {
      prop.add(part(visual.signature.paper), part(visual.signature.ink, ink));
    } else {
      prop.add(new Mesh(ring, gold), part(visual.shaft), ...visual.teeth.map((tooth) => part(tooth)));
    }
    root.add(prop);
    props.set(id, prop);
  }

  return {
    drop(id: string, position: Vector3) {
      const prop = props.get(id)!;
      prop.position.copy(position);
      prop.position.y += visual.hover;
      prop.rotation.y = 0;
      prop.visible = true;
      const beacon = beacons.get(id)!;
      beacon.root.position.copy(position);
      beacon.root.visible = true;
    },
    remove(id: string) {
      props.get(id)!.visible = false;
      beacons.get(id)!.root.visible = false;
    },
    update(dt: number) {
      clock += dt;
      for (const prop of props.values()) {
        if (prop.visible) prop.rotation.y += dt * visual.spinSpeed;
      }
      for (const beacon of beacons.values()) if (beacon.root.visible) beacon.update(clock);
    },
  };
}
