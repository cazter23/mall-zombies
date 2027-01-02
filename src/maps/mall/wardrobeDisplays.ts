// Wardrobe scenery uses a local frame facing the aisle. Prompts are built separately.
import { BoxGeometry, CylinderGeometry, Group, Mesh, Vector3 } from 'three';
import type { BufferGeometry, MeshStandardMaterialParameters } from 'three';
import type { createMapKit, MapSignOptions } from '../../world/mapKit.ts';

interface DisplayMount {
  height: number;
  depth: number;
  lateral?: number;
  supportY?: number;
  post?: boolean;
}

interface DisplayPartOptions extends MeshStandardMaterialParameters {
  tilt?: number;
  roll?: number;
}

interface DisplayFrameOptions {
  border?: number;
  proud?: number;
  options?: DisplayPartOptions;
}

interface DisplayTools {
  box(x: number, y: number, z: number, width: number, height: number, depth: number, color: number, options?: DisplayPartOptions): Mesh;
  drum(x: number, y: number, z: number, radius: number, depth: number, color: number, options?: DisplayPartOptions): Mesh;
  frame(x: number, y: number, z: number, width: number, height: number, depth: number, color: number, opts?: DisplayFrameOptions): void;
  sign(label: string, x: number, y: number, z: number, width: number, height: number, background: string, color?: string): Mesh;
  ticket(label: string, z?: number): Mesh;
}

export type WardrobeDisplayId = keyof typeof mounts;

export interface WardrobeDisplaySpot {
  item: WardrobeDisplayId;
  name: string;
  position: Vector3;
  normal: Vector3;
}

type WardrobeDisplayKit = Pick<ReturnType<typeof createMapKit>, 'group' | 'mat' | 'sign'>;

const ink = 0x2e2332;
const cream = 0xffedca;
const gold = 0xc49549;
const steel = 0x758891;

// Height is measured from the zone floor. Depth is measured outward from the fixture face.
const mounts = {
  paperHat: { height: 1.44, depth: -0.18 },
  aviators: { height: 1.71, depth: 0.13 },
  glasses: { height: 1.64, depth: 0.15 },
  cardigan: { height: 1.24, depth: -0.20, post: true },
  sandwichBoard: { height: 1.39, depth: -0.64, lateral: 0.66, supportY: 1.006 },
  hiVisVest: { height: 1.59, depth: 0.10 },
  lightUpSneakers: { height: 2.43, depth: 0.12 },
  orthopedicWalkers: { height: 1.59, depth: 0.13 },
  wheelieSneakers: { height: 1.64, depth: 0.11 },
  foamFinger: { height: 1.61, depth: 0.13 },
  fannyPack: { height: 1.40, depth: -0.91, lateral: -0.20, supportY: 1.006 },
  goldCard: { height: 1.48, depth: -0.23, post: true },
};

function displayTools(
  kit: WardrobeDisplayKit,
  name: string,
  anchor: Vector3,
  facing: MapSignOptions['facing'],
  normal: Vector3,
  floorY: number,
  mount: DisplayMount,
): DisplayTools {
  const root = new Group();
  root.name = name;
  kit.group.add(root);
  const yaw = Math.atan2(normal.x, normal.z);
  const right = new Vector3(normal.z, 0, -normal.x);
  const origin = anchor.clone().setY(floorY + mount.height)
    .addScaledVector(normal, mount.depth).addScaledVector(right, mount.lateral ?? 0);
  const at = (x: number, y: number, z: number) => origin.clone().addScaledVector(right, x).addScaledVector(normal, z).add(new Vector3(0, y, 0));
  const add = (geometry: BufferGeometry, color: number, x: number, y: number, z: number, options: DisplayPartOptions = {}) => {
    const { tilt = 0, roll = 0, ...material } = options;
    const mesh = new Mesh(geometry, kit.mat(color, material));
    mesh.name = name + '_detail';
    mesh.position.copy(at(x, y, z));
    mesh.rotation.set(tilt, yaw, roll, 'YXZ');
    root.add(mesh);
    return mesh;
  };
  const box = (x: number, y: number, z: number, width: number, height: number, depth: number, color: number, options?: DisplayPartOptions) =>
    add(new BoxGeometry(width, height, depth), color, x, y, z, options);
  const drum = (x: number, y: number, z: number, radius: number, depth: number, color: number, options: DisplayPartOptions = {}) =>
    add(new CylinderGeometry(radius, radius, depth, 10), color, x, y, z, { tilt: Math.PI / 2, ...options });
  const sign = (label: string, x: number, y: number, z: number, width: number, height: number, background: string, color = '#ffedca') => {
    const position = at(x, y, z);
    const face = kit.sign(label, { x: position.x, y: position.y, z: position.z, facing, width, height, background, color });
    face.name = name + '_sign';
    root.add(face);
    return face;
  };
  const frame = (x: number, y: number, z: number, width: number, height: number, depth: number, color: number, { border = 0.032, proud = 0.018, options = {} }: DisplayFrameOptions = {}) => {
    const fz = z + depth / 2 + proud / 2;
    box(x, y + height / 2 - border / 2, fz, width, border, proud, color, options);
    box(x, y - height / 2 + border / 2, fz, width, border, proud, color, options);
    box(x - width / 2 + border / 2, y, fz, border, height - border * 2, proud, color, options);
    box(x + width / 2 - border / 2, y, fz, border, height - border * 2, proud, color, options);
  };
  const ticket = (label: string, z = 0.20) => {
    box(0, 0, (z - 0.05) / 2, 0.15, 0.11, z - 0.032, steel);
    box(0, 0, z - 0.032, 0.79, 0.19, 0.045, ink);
    frame(0, 0, z - 0.032, 0.79, 0.19, 0.045, gold, { border: 0.018, proud: 0.016, options: chrome });
    return sign(label, 0, 0, z, 0.75, 0.15, '#402641');
  };
  if (mount.post || mount.supportY) {
    const rise = mount.height - (mount.supportY ?? 0);
    box(0, (0.052 - rise) / 2, -0.035, 0.075, rise - 0.052, 0.075, steel);
    box(0, 0.026 - rise, -0.035, 0.39, 0.052, 0.29, ink);
  }
  return { box, drum, frame, sign, ticket };
}

const glow = (color: number): DisplayPartOptions => ({ emissive: color, emissiveIntensity: 0.65 });
const chrome: DisplayPartOptions = { metalness: 0.65, roughness: 0.28 };

function shoe({ box }: DisplayTools, color: number, sole: number, { roll = 0, y = 0.43 }: { roll?: number; y?: number } = {}) {
  // Sculpted sneaker: treaded sole, foxing stripe, main upper, angled toe box, padded heel collar & tongue.
  box(0, y - 0.10, 0.06, 0.80, 0.10, 0.27, sole, { roll });
  box(0, y - 0.042, 0.06, 0.78, 0.024, 0.255, cream, { roll });
  box(-0.08, y + 0.028, 0.055, 0.56, 0.13, 0.23, color, { roll });
  box(0.25, y - 0.002, 0.055, 0.24, 0.095, 0.215, color, { roll: -0.24 + roll }); // angled toe box
  box(-0.20, y + 0.145, 0.049, 0.34, 0.15, 0.195, color, { roll }); // ankle quarter
  box(-0.22, y + 0.225, 0.049, 0.32, 0.045, 0.205, cream, { roll: 0.08 + roll }); // padded ankle collar
  box(-0.04, y + 0.165, 0.055, 0.12, 0.13, 0.15, cream, { roll: -0.32 + roll }); // tongue flap
  for (const x of [-0.21, -0.12, -0.03]) box(x, y + 0.105, 0.172, 0.035, 0.095, 0.024, cream, { roll: -0.24 + roll });
}

const displays: Record<WardrobeDisplayId, (d: DisplayTools) => void> = {
  paperHat({ box, frame, sign }) {
    box(0, 0.18, 0, 1.02, 0.54, 0.30, 0xb83239);
    frame(0, 0.18, 0, 1.02, 0.54, 0.30, gold, { border: 0.032, proud: 0.016 });
    sign('SHIFT MEAL SPECIAL', 0, 0.30, 0.172, 0.92, 0.18, '#ad2934');
    box(0, 0.47, 0.04, 0.87, 0.12, 0.31, cream);
    box(-0.17, 0.60, 0.04, 0.49, 0.075, 0.26, cream, { roll: 0.53 });
    box(0.17, 0.61, 0.04, 0.49, 0.075, 0.26, 0xffdfaa, { roll: -0.53 });
  },
  aviators({ box, drum, frame }) {
    box(0, 0.32, -0.015, 1.04, 0.73, 0.14, 0x187c80);
    frame(0, 0.32, -0.015, 1.04, 0.73, 0.14, gold, { border: 0.035, proud: 0.018, options: chrome });
    box(0, 0.48, 0.09, 0.37, 0.065, 0.048, gold);
    for (const x of [-0.25, 0.25]) {
      drum(x, 0.51, 0.092, 0.235, 0.055, gold, chrome);
      drum(x, 0.51, 0.127, 0.194, 0.032, 0x99d5df, chrome);
      box(x, 0.23, 0.09, 0.21, 0.042, 0.16, ink);
      drum(x, 0.29, 0.13, 0.05, 0.027, 0x436583, chrome);
    }
  },
  glasses({ box, drum, frame }) {
    box(0, 0.35, -0.015, 1.04, 0.79, 0.19, 0x573451);
    frame(0, 0.35, -0.015, 1.04, 0.79, 0.19, gold, { border: 0.034, proud: 0.018 });
    box(0, 0.51, 0.103, 0.82, 0.30, 0.05, cream);
    box(0, 0.20, 0.103, 0.59, 0.08, 0.05, ink);
    for (const [x, color] of [[-0.21, 0xe74751], [0.21, 0x37d4dc]]) drum(x, 0.51, 0.15, 0.15, 0.04, color, glow(color));
    for (const x of [-0.43, -0.22, 0, 0.22, 0.43]) drum(x, 0.73, 0.098, 0.035, 0.033, gold, glow(gold));
  },
  cardigan({ box, drum, sign }) {
    box(0, 0.13, -0.04, 0.64, 0.12, 0.29, gold);
    // Lower torso + split upper shoulders forming a real notched V-neckline
    box(0, 0.36, 0, 0.52, 0.34, 0.24, 0x88484f);
    for (const x of [-0.15, 0.15]) box(x, 0.66, 0, 0.22, 0.26, 0.24, 0x88484f);
    box(0, 0.65, -0.03, 0.18, 0.22, 0.16, cream); // recessed inner collar throat
    for (const x of [-0.075, 0.075]) box(x, 0.66, 0.132, 0.055, 0.27, 0.032, 0xb97571, { roll: x < 0 ? 0.24 : -0.24 }); // V-neck lapels
    // Hanger bar + curved wire hook
    box(0, 0.81, -0.014, 0.38, 0.045, 0.05, gold, chrome);
    box(0, 0.87, -0.014, 0.032, 0.085, 0.032, steel, chrome);
    drum(0.025, 0.93, -0.014, 0.045, 0.028, steel, chrome);
    for (const x of [-0.33, 0.33]) box(x, 0.45, 0, 0.17, 0.55, 0.20, 0xa75b5e, { roll: x < 0 ? -0.16 : 0.16 });
    box(0, 0.38, 0.137, 0.065, 0.34, 0.036, 0xb97571);
    for (const y of [0.28, 0.39, 0.50]) drum(0, y, 0.167, 0.025, 0.027, gold);
    sign('MARKDOWN', 0.36, 0.35, 0.19, 0.31, 0.14, '#8d2f38');
  },
  sandwichBoard({ box, drum, frame, sign }) {
    box(0, 0.39, -0.10, 0.96, 0.70, 0.075, 0xad6c21, { tilt: 0.25 });
    box(0, 0.39, 0.085, 0.97, 0.73, 0.10, 0xf9bd36);
    frame(0, 0.39, 0.085, 0.97, 0.73, 0.10, 0xad6c21, { border: 0.035, proud: 0.016 });
    sign('EVERYTHING MUST GO', 0, 0.46, 0.156, 0.88, 0.31, '#f9bd36', '#432a22');
    box(0, 0.16, 0.154, 0.64, 0.06, 0.032, 0xad3d38);
    // A-frame top hinges & side spreader stays
    for (const x of [-0.34, 0.34]) {
      drum(x, 0.76, 0.04, 0.032, 0.085, gold, { tilt: 0, roll: Math.PI / 2, ...chrome });
      box(x, 0.73, 0.138, 0.06, 0.06, 0.016, gold, chrome);
    }
    for (const x of [-0.46, 0.46]) {
      box(x, 0.24, -0.01, 0.026, 0.026, 0.26, steel, chrome); // A-frame spreader stay
    }
  },
  hiVisVest({ box, drum, frame }) {
    box(0, 0.31, -0.035, 0.69, 0.76, 0.105, 0x47665e);
    frame(0, 0.31, -0.035, 0.69, 0.76, 0.105, ink, { border: 0.03, proud: 0.016 });
    box(-0.39, 0.33, 0.01, 0.14, 0.71, 0.13, steel);
    // Vest body with notched V-neckline and hanger hook
    box(0, 0.30, 0.06, 0.42, 0.27, 0.088, 0xe89d25); // lower vest
    for (const x of [-0.135, 0.135]) box(x, 0.515, 0.06, 0.15, 0.16, 0.088, 0xe89d25); // left & right shoulders
    for (const x of [-0.075, 0.075]) box(x, 0.49, 0.106, 0.036, 0.16, 0.018, ink, { roll: x < 0 ? 0.28 : -0.28 }); // neckline trim
    box(0, 0.61, 0.055, 0.30, 0.026, 0.026, steel, chrome); // hanger bar
    box(0, 0.65, 0.055, 0.024, 0.06, 0.024, steel, chrome); // hanger hook stem
    for (const x of [-0.127, 0.127]) box(x, 0.45, 0.114, 0.051, 0.31, 0.018, cream);
    box(0, 0.27, 0.122, 0.43, 0.056, 0.019, cream);
    drum(0, 0.77, 0, 0.087, 0.14, 0xff912e, { tilt: 0, ...glow(0xff912e) });
  },
  lightUpSneakers(d) {
    d.box(0, 0.17, 0, 0.95, 0.26, 0.29, 0x322758);
    d.frame(0, 0.17, 0, 0.95, 0.26, 0.29, gold, { border: 0.026, proud: 0.014 });
    shoe(d, 0x2c9fa8, 0xffc658);
    for (const [i, color] of [0xff627d, 0xffcb61, 0x66dcce, 0xad8fff, 0xff627d].entries()) {
      d.drum(i * 0.15 - 0.30, 0.20, 0.168, 0.038, 0.032, color, glow(color));
    }
  },
  orthopedicWalkers(d) {
    d.box(0, 0.18, 0, 0.97, 0.30, 0.29, 0x50736e);
    d.frame(0, 0.18, 0, 0.97, 0.30, 0.29, cream, { border: 0.026, proud: 0.014 });
    d.box(0, 0.32, 0.015, 0.92, 0.10, 0.27, 0xaebca1);
    shoe(d, 0x875f4e, cream, { y: 0.49 });
    d.box(0, 0.90, -0.035, 1.10, 0.23, 0.11, 0x435e57);
    d.frame(0, 0.90, -0.035, 1.10, 0.23, 0.11, cream, { border: 0.024, proud: 0.014 });
    d.sign('COMFORT CENTER', 0, 0.90, 0.036, 1.02, 0.165, '#435e57');
  },
  wheelieSneakers(d) {
    d.box(0, 0.22, 0.016, 0.98, 0.15, 0.26, 0xe88c35, { roll: 0.22 });
    shoe(d, 0x7755aa, 0xe1d3af, { roll: 0.22, y: 0.48 });
    d.drum(0.23, 0.34, 0.156, 0.081, 0.054, ink);
    d.drum(0.23, 0.34, 0.19, 0.040, 0.019, cream);
  },
  foamFinger({ box, drum, frame, sign }) {
    box(0, 0.19, -0.008, 0.76, 0.24, 0.24, 0x334677);
    frame(0, 0.19, -0.008, 0.76, 0.24, 0.24, cream, { border: 0.025, proud: 0.014 });
    box(0.08, 0.45, 0.017, 0.47, 0.38, 0.18, 0xbb314d); // palm
    box(0.08, 0.27, 0.02, 0.42, 0.05, 0.195, cream); // wrist cuff rim
    box(-0.079, 0.71, 0.018, 0.155, 0.46, 0.17, 0xc93d56, { roll: 0.09 }); // pointing finger shaft
    drum(-0.10, 0.94, 0.018, 0.078, 0.168, 0xc93d56); // rounded fingertip dome
    box(0.27, 0.56, 0.022, 0.14, 0.16, 0.17, 0xc93d56, { roll: -0.23 }); // thumb
    drum(0.29, 0.64, 0.022, 0.068, 0.165, 0xc93d56); // rounded thumb tip
    for (const [fx, fy] of [[0.06, 0.65], [0.16, 0.63]]) drum(fx, fy, 0.02, 0.058, 0.165, 0xa82742); // curled knuckles
    sign('#1', 0.102, 0.48, 0.122, 0.28, 0.23, '#bb314d');
  },
  fannyPack({ box }) {
    box(0, 0.24, -0.035, 1.03, 0.16, 0.13, ink);
    box(0, 0.36, 0.016, 0.82, 0.46, 0.29, 0x606e42);
    box(-0.18, 0.30, 0.18, 0.34, 0.23, 0.14, 0x8c8b54);
    box(0.19, 0.31, 0.19, 0.29, 0.24, 0.12, 0x7d8150);
    box(0, 0.49, 0.174, 0.74, 0.035, 0.044, gold);
    box(0.23, 0.45, 0.206, 0.055, 0.09, 0.039, gold);
  },
  goldCard({ box, drum, frame, sign }) {
    box(0, 0.33, 0, 0.87, 0.71, 0.22, 0x354148);
    frame(0, 0.33, 0, 0.87, 0.71, 0.22, gold, { border: 0.032, proud: 0.016, options: chrome });
    drum(0, 0.35, 0.126, 0.31, 0.055, steel, chrome);
    drum(0, 0.35, 0.165, 0.254, 0.034, 0x23323c);
    box(0, 0.36, 0.201, 0.40, 0.23, 0.036, 0xe3b54f, { ...chrome, roll: -0.08 });
    sign('GALLERIA GOLD', 0, 0.358, 0.23, 0.34, 0.125, '#d4a846', '#3b2930');
  },
};

export function buildWardrobeDisplay(
  kit: WardrobeDisplayKit,
  { item, name, position, normal }: WardrobeDisplaySpot,
  facing: MapSignOptions['facing'],
  floorY: number,
  title: string,
): void {
  const d = displayTools(kit, name, position, facing, normal, floorY, mounts[item]);
  displays[item](d);
  d.ticket(title, item === 'fannyPack' ? 0.27 : 0.22);
}
