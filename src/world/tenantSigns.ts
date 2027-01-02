// Painted once into the existing shop atlases or individual sign canvases.
// Marks use a square local coordinate system, independent of the fascia aspect.
import { tenantSigns } from '../config/typefaces.ts';
import { drawType, fitSize, fontFor, roleOf } from './typeKit.ts';

function emblem(c: CanvasRenderingContext2D, mark: string, bg: string, ink: string, accent: string): void {
  const rect = (x: number, y: number, w: number, h: number, color: string) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
  const disc = (x: number, y: number, r: number, color: string) => {
    c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  };
  function path(color: string, points: [number, number][], stroke = 0) {
    c.beginPath();
    points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
    if (stroke) { c.strokeStyle = color; c.lineWidth = stroke; c.stroke(); }
    else { c.fillStyle = color; c.closePath(); c.fill(); }
  }
  const sparkle = (x: number, y: number, r: number) => path(ink, [[x-r,y],[x-r*.2,y-r*.2],[x,y-r],[x+r*.2,y-r*.2],
    [x+r,y],[x+r*.2,y+r*.2],[x,y+r],[x-r*.2,y+r*.2]]);
  c.lineJoin = c.lineCap = 'round';
  switch (mark) {
    case 'tape':
      rect(-48,-32,96,64,accent); rect(-42,-26,84,44,ink); rect(-35,-16,70,24,bg);
      for (const x of [-22,22]) { disc(x,-4,9,ink); disc(x,-4,4,bg); }
      path(bg,[[-30,32],[-22,21],[22,21],[30,32]]);
      break;
    case 'flash': case 'hoop':
      if (mark === 'flash') {
        rect(-46,-18,80,54,accent); rect(-31,-27,24,10,accent);
        disc(-7,9,23,bg); disc(-7,9,16,ink); disc(-7,9,10,bg);
      } else { disc(-6,7,39,accent); disc(-6,7,31,bg); disc(-6,-32,10,ink); }
      sparkle(28,-24,22); break;
    case 'key':
      c.rotate(-.48); disc(-26,0,22,accent); disc(-29,0,10,bg);
      rect(-10,-6,58,12,accent); rect(34,5,12,14,accent); rect(17,5,9,10,accent); break;
    case 'shoe':
      path(accent,[[-43,16],[-29,-30],[-11,-16],[3,-26],[21,-6],[45,4],[48,16]]);
      path(ink,[[-45,22],[36,22],[48,18]],8);
      path(ink,[[-28,-4],[-13,6],[20,-3]],6); break;
    case 'pretzel':
      path(accent,[[-22,-27],[-28,-46],[-9,-37],[0,-49],[9,-37],[28,-46],[22,-27]]);
      c.beginPath(); c.moveTo(-24,31); c.bezierCurveTo(42,-66,93,49,0,38);
      c.bezierCurveTo(-93,49,-42,-66,24,31); c.strokeStyle = ink; c.lineWidth = 11; c.stroke(); break;
    case 'gear': case 'nut': {
      const gear = mark === 'gear';
      if (gear) for (let i=0; i<8; i++) { c.rotate(Math.PI/4); rect(-8,-47,16,18,accent); }
      const sides = gear ? 16 : 6;
      path(accent,Array.from({length:sides},(_,i) => {
        const a = i*2*Math.PI/sides, r = gear ? 37 : 46;
        return [r*Math.cos(a), r*Math.sin(a)];
      }));
      disc(0,0,23,bg); disc(0,0,14,ink); disc(0,0,8,bg); break;
    }
    case 'monogram':
      for (const x of [-12,12]) drawType(c,'S',x,0,{role:'boutique',size:88,fill:x<0?accent:ink});
      break;
    case 'bottle':
      rect(-30,-15,60,55,accent); rect(-10,-32,20,18,ink); rect(-19,-43,38,12,ink);
      rect(-21,-4,42,32,bg); sparkle(32,-25,16); break;
    case 'wing':
      path(ink,[[-49,0],[-10,-6],[11,-38],[25,-38],[14,-6],[47,-6],[49,6],[14,6],[25,38],[11,38],[-10,6]]);
      rect(-40,14,25,6,accent); rect(-40,-20,25,6,accent); break;
    case 'photo': case 'snapshots':
      if (mark === 'snapshots') { c.rotate(-.25); rect(-38,-36,68,76,accent); c.rotate(.53); }
      rect(-30,-37,64,76,ink); rect(-24,-31,52,50,bg);
      disc(13,-17,8,accent); path(accent,[[-24,19],[-5,-8],[28,19]]); break;
    case 'levels':
      [28,54,86,46,68,32].forEach((h,i) => rect(i*16-44,-h/2,10,h,i%2?ink:accent)); break;
    case 'tag':
      path(ink,[[-49,0],[-22,-31],[46,-31],[46,31],[-22,31]]); disc(-25,0,8,bg);
      for (const x of [-6,2,14,21,32]) rect(x,-19,4,38,bg); break;
    case 'hanger':
      path(accent,[[-11,-29],[-6,-39],[6,-39],[13,-30],[0,-16],[0,-8],[-46,23],[46,23],[0,-8]],7); break;
    case 'tv':
      path(ink,[[-19,-45],[0,-25],[22,-45]],5); rect(-46,-26,92,62,accent); rect(-39,-19,63,48,bg);
      for (let i=-12;i<27;i+=10) rect(-34,i,53,4,ink);
      disc(35,-9,5,ink); disc(35,8,5,ink); break;
    case 'gem':
      path(accent,[[-46,-11],[-25,-35],[25,-35],[46,-11],[0,40]]);
      path(bg,[[-44,-11],[44,-11]],4); path(bg,[[-7,-34],[-18,-11],[0,39],[18,-11],[7,-34]],4); break;
    case 'crest':
      path(accent,[[-42,-39],[42,-39],[34,19],[0,46],[-34,19]]);
      drawType(c,'86',0,-3,{role:'wayfinding',size:59,fill:bg}); break;
    case 'blocks':
      c.rotate(-.16); rect(-42,-40,84,80,accent); rect(-35,-33,70,66,ink);
      for (const x of [-15,15]) disc(x,-10,6,bg);
      path(bg,[[-19,8],[-10,17],[10,17],[19,8]],6); break;
    case 'chip':
      for (let i=0;i<4;i++) { c.rotate(Math.PI/2); for (const x of [-22,0,22]) rect(x-4,-46,8,18,accent); }
      rect(-33,-33,66,66,ink); rect(-23,-23,46,46,bg); rect(-14,-14,28,28,accent);
      rect(12,-50,38,36,bg); rect(24,-18,26,17,bg); break;
    default: throw new Error('Missing storefront emblem ' + mark);
  }
}

// Leave mall notices and generic signs on the standard sign painter.
export function paintTenantSign(ctx: CanvasRenderingContext2D, w: number, h: number, name: string, blade = false): void {
  const [mark, role, bg, ink, accent, title = name] = (tenantSigns as Record<string, string[]>)[name];
  ctx.save();
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  const script = ['retroScript', 'neonScript', 'groovy', 'dinerScript'].includes(role);
  const tracking = roleOf(role).tracking ?? 0;
  const size = fitSize(ctx, title, role, h * (script ? .81 : 1), w - 1.45*h, { tracking });
  ctx.font = fontFor(role, size);
  const span = blade ? 0 : Math.min(w - 1.45*h, ctx.measureText(title).width + title.length*tracking*size);
  const start = (w - span - (blade ? h : 1.16*h)) / 2;
  ctx.save();
  ctx.translate(start + .5*h, .5*h);
  ctx.scale(h/100, h/100);
  emblem(ctx, mark, bg, ink, accent);
  ctx.restore();
  if (!blade) {
    drawType(ctx, title, (w + 1.16*h)/2, h*.51, { role, size, fill: ink, glow: null,
      slant: mark === 'shoe' ? .18 : undefined });
  }
  // Extend the brand into the unused ends of unusually wide fascias.
  for (const side of [0, 1]) {
    ctx.save();
    if (side) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    const end = start - h*.2;
    if (end > h*.25) {
      ctx.fillStyle = accent;
      if (['shoe','wing','tape','chip','gear'].includes(mark)) {
        ctx.transform(1,0,-.3,1,0,0);
        for (const y of [.2,.45,.7]) {
          ctx.fillRect(0,h*y,end,h*.12);
          ctx.fillStyle = y === .2 ? ink : accent;
        }
      } else if (['flash','pretzel','blocks'].includes(mark)) {
        for (let x=h*.2; x<end; x+=h*.42) {
          ctx.beginPath(); ctx.arc(x,h*.5,h*.085,0,Math.PI*2); ctx.fill();
        }
      } else {
        ctx.fillRect(0,h*.47,end,h*.06);
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

