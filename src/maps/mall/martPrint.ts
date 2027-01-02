// A single sheet for the entire store. Art is drawn in 256-unit squares with
// a bleed around each print so adjacent designs stay separate under mipmapping.
import * as THREE from 'three';
import { printedMaterial } from '../../world/mapKit.ts';
import { fontFor } from '../../world/typeKit.ts';

type PrintSpec = readonly [bg: string, name?: string, sub?: string, accent?: string];

const ink = '#202345', milk = '#fff2cf', gold = '#ffce39', red = '#d63238';
const prints = {
  cereal: [red, 'SUGAR', 'COMA', gold],
  crisps: ['#f67520', "CRUNCH-O’S", 'RIDGED • BBQ', gold],
  can: [milk, 'MOTHER’S', 'BEST  •  LIMA BEANS', red],
  sodaPack: ['#1269c3', 'RAD!', 'ELECTRIC COLA', '#ef4380'],
  biscuits: ['#73352a', 'MALTY', 'CHOCOLATE WAFERS', gold],
  jar: ['#487044', 'DILL', 'PICKLE SPEARS', gold],
  noodleCup: [red, 'SLURP!', 'INSTANT NOODLES', gold],
  detergent: ['#2f84d1', 'BLAST', 'EXTRA STRENGTH', '#ff771b'],
  paper: ['#74c9e8', 'Cloud Nine', '4 ROLLS  •  2 PLY', milk],
  tissues: ['#c77495', 'Cloud Nine', 'SOFT TISSUES', milk],
  dishSoap: ['#128574', 'Gleam', 'FRESH LEMON', gold],
  charcoal: ['#303642', 'EMBER', 'HARDWOOD CHARCOAL', '#ee642c'],
  foldingChair: ['#295349', 'SUMMIT', 'FOLDING CHAIR', '#ed833d'],
  sleepingMat: ['#af4f2a', 'SUMMIT', 'TRAIL MAT', '#fdba52'],
  batteries: ['#232533', 'VOLT KING', 'ALKALINE  •  4 PACK', gold],
  vhs: ['#442659', 'SWEAT!', 'AEROBICS ’86  •  VHS', '#f36395'],
  scary: [gold, 'PRICES SO LOW', 'IT’S SCARY!', '#ff702c'],
  limit: [milk, 'LIMIT 2', 'PER CUSTOMER', red],
  candy: ['#562c71', 'BOO!', 'FUN SIZE  \uFFFD  24 PCS', '#ff8626'],
  sprayBottle: ['#145a92', 'ZIP!', 'GLASS CLEANER', '#59dac5'],
  priceE: [milk, '$9.99'],
  side: [milk], priceA: [milk, '89¢'], priceB: [milk, '$1.49'], priceC: [milk, '$2.99'],
  priceD: [gold, '49¢'], staff: ['#26497a', 'MEGA MART', 'NIGHT CREW', gold],
} as const satisfies Record<string, PrintSpec>;

export type MartPrintId = keyof typeof prints;

const keys = Object.keys(prints) as MartPrintId[];
const cols = 4, rows = Math.ceil(keys.length / cols);

function paint(c: CanvasRenderingContext2D, id: MartPrintId): void {
  const [bg, name = '', sub = '', accent = ink] = prints[id] as PrintSpec;
  const rect = (x: number, y: number, w: number, h: number, color: string) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
  function oval(x: number, y: number, w: number, h: number, color: string, angle = 0) {
    c.beginPath(); c.ellipse(x, y, w, h, angle, 0, Math.PI * 2); c.fillStyle = color; c.fill();
  }
  function poly(color: string, ...pts: number[]) {
    c.beginPath(); c.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
    c.closePath(); c.fillStyle = color; c.fill();
  }
  function type(str: string, y: number, size: number, color: string, outline = false, serif = false) {
    c.font = fontFor(serif ? 'hoffmanSub' : 'wayfinding', size);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    if (outline) {
      c.strokeStyle = ink; c.lineWidth = 9; c.lineJoin = 'round';
      c.strokeText(str, 128, y + 4, 214); c.strokeText(str, 128, y, 214);
    }
    c.fillStyle = color; c.fillText(str, 128, y, 214);
  }
  rect(0, 0, 256, 256, bg);
  if (id === 'side' || id.startsWith('price')) {
    rect(12, 12, 232, 34, red);
    type('MEGA MART', 29, 31, milk);
    if (name) type(name, 111, 137, ink);
    else for (let i = 0; i < 10; i++) rect(30, 60 + i * 10, 185 - (i % 3) * 18, 5, ink);
    for (let i = 0; i < 36; i++) rect(20 + i * 6, 174, 1 + (i * 7) % 5, 55, ink);
    return;
  }
  if (id === 'limit' || id === 'staff') {
    for (const y of [18, 226]) rect(16, y, 224, 10, accent);
    c.translate(-6, 7); c.rotate(-.05);
    type(name, 100, 86, accent); type(sub, 175, 48, id === 'limit' ? ink : milk);
    return;
  }
  const sun = (x: number, y: number, r: number, color: string) => {
    const pts: number[] = [];
    for (let i = 0; i < 32; i++) {
      const a = Math.PI * i / 16, l = i % 2 ? r * .62 : r;
      pts.push(x + Math.cos(a) * l, y + Math.sin(a) * l);
    }
    poly(color, ...pts);
  };
  if (id === 'cereal' || id === 'scary' || id === 'candy') {
    // A sugar-crazed sun on the cereal, and his October counterpart.
    sun(128, 143, 99, id === 'scary' ? red : gold);
    oval(128, 145, 64, 58, ink); oval(128, 142, 60, 54, accent);
    for (const x of [105, 151]) {
      oval(x, 128, 21, 28, milk); oval(x + 4, 131, 10, 17, ink); oval(x, 125, 4, 6, 'white');
    }
    oval(128, 171, 35, 18, ink); rect(105, 154, 20, 11, milk); rect(131, 154, 20, 11, milk);
    if (id === 'cereal') for (let i = 0; i < 8; i++) {
      const x = i % 2 ? 216 : 40, y = 85 + Math.floor(i / 2) * 36;
      oval(x, y, 13, 13, milk); oval(x, y, 6, 6, red);
    }
  } else if (id === 'crisps' || id === 'biscuits' || id === 'dishSoap') {
    oval(128, 137, 101, 66, red);
    for (const [x, y, a] of [[84, 126, -.5], [164, 125, .65], [126, 155, .2]]) {
      c.save(); c.translate(x, y); c.rotate(a);
      oval(0, 0, 38, 48, '#ad541e'); oval(0, -4, 36, 46, gold);
      for (let i = -2; i <= 2; i++) rect(i * 10, -36, 4, 65, '#ffe78e');
      c.restore();
    }
  } else if (id === 'can' || id === 'jar' || id === 'noodleCup') {
    oval(128, 136, 94, 62, accent); oval(128, 136, 84, 55, milk);
    for (let i = 0; i < 7; i++) oval(75 + i * 17, 135 + Math.sin(i * 4) * 21, 20, 11, i % 2 ? '#509446' : '#94b53e', i);
  } else if (id === 'paper' || id === 'tissues') {
    for (const [x, y, r] of [[66, 154, 32], [104, 132, 42], [150, 128, 48], [193, 154, 31]]) oval(x, y, r, r, milk);
    for (const x of [112, 148]) oval(x, 136, 5, 8, ink);
    oval(130, 156, 12, 7, ink);
  } else if (['charcoal', 'sleepingMat', 'foldingChair'].includes(id)) {
    oval(158, 123, 58, 58, accent);
    poly(ink, 0, 191, 85, 80, 145, 153, 182, 112, 256, 193, 256, 256, 0, 256);
    poly(milk, 52, 123, 85, 80, 120, 123, 90, 108, 80, 119, 76, 111);
  } else if (id === 'batteries') {
    poly(gold, 75, 177, 50, 91, 103, 131, 128, 80, 154, 131, 206, 91, 181, 177);
    rect(76, 183, 104, 9, gold);
  } else {
    for (let i = 0; i < 4; i++) poly(i % 2 ? accent : milk, 0, 148 + i * 17, 256, 63 + i * 17, 256, 75 + i * 17, 0, 160 + i * 17);
    if (id === 'detergent') sun(128, 133, 106, accent);
    poly(gold, 121, 73, 186, 73, 138, 126, 177, 126, 85, 209, 115, 148, 80, 148);
  }
  const wide = ['staff', 'sodaPack', 'biscuits', 'detergent', 'batteries'].includes(id);
  const classic = ['paper', 'tissues', 'can', 'dishSoap'].includes(id);
  c.save(); c.translate(-5, 8); c.rotate(-.06);
  type(name, wide ? 105 : 46, wide ? 110 : 64, id === 'cereal' ? gold : milk, true, classic);
  c.restore();
  rect(0, 200, 256, 56, id === 'can' ? red : ink);
  type(sub, 225, id === 'cereal' || id === 'scary' ? 53 : 30, id === 'cereal' ? gold : milk);
}

export function martPrint(): THREE.MeshLambertMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = cols * 256; canvas.height = rows * 256;
  const c = canvas.getContext('2d')!;
  keys.forEach((id, i) => {
    c.save(); c.translate((i % cols) * 256, Math.floor(i / cols) * 256);
    c.beginPath(); c.rect(0, 0, 256, 256); c.clip();
    paint(c, id); c.restore();
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = printedMaterial(texture);
  material.name = 'mart_packaging';
  return material;
}

// Each plane uses one print. On cartons the two narrow ends carry a barcode.
// Cylinders are open sleeves with a complete print on each half.
export function wrapPrint<G extends THREE.BufferGeometry>(geometry: G, id: string): G {
  const uv = geometry.attributes.uv;
  const carton = geometry.type === 'BoxGeometry';
  const normal = geometry.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const end = carton && Math.abs(normal.getZ(i)) > .9;
    const lid = carton && (Math.abs(normal.getY(i)) > .95 || (id === 'crisps' && end));
    const cell = keys.indexOf((end && !lid ? 'side' : id) as MartPrintId);
    if (cell < 0) throw new Error('Missing packaging for ' + id);
    uv.setXY(i, (cell % cols + .04 + .92 * (lid ? .015 : uv.getX(i))) / cols,
      1 - (Math.floor(cell / cols) + .96 - .92 * (lid ? .98 : uv.getY(i))) / rows);
  }
  return geometry;
}
