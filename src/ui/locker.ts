// Plain DOM, driven by the main loop so the title idle saver also stops the preview.
import * as THREE from 'three';
import { skins, gunSkin, challengeText, locker as cfg } from '../config/skins.ts';
import type { SkinChallengeConfig } from '../config/skins.ts';
import { look } from '../config/look.ts';
import { weapons } from '../config/weapons.ts';
import type { WeaponDefinition } from '../weapons/gunStats.ts';
import { buildWeaponDisplay } from '../weapons/models/index.ts';
import { sheenEnvironment, applyMetalSheen } from '../fx/metalSheen.ts';
import { drawPatternSample } from '../weapons/models/skinPattern.ts';
import { resolveGunColors } from '../weapons/skinPalette.ts';
import { getDefaultStorage } from '../core/storage.ts';
import { spatialStep } from '../core/menuNav.ts';
import { padBook, TICK } from './menuFocus.ts';
import { hintHtml } from './glyphs.ts';
import { sunny } from './sunny.ts';
import type { SkinSaveController } from '../game/skinSave.ts';
import type { MenuNavInput } from '../core/menuNav.ts';

export interface LockerPreviewRenderer {
  domElement: HTMLElement;
  isWebGLRenderer?: boolean;
  setPixelRatio(value: number): void;
  setSize(width: number, height: number): void;
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  dispose(): void;
  forceContextLoss?(): void;
}

export interface LockerPreviewOptions {
  makeRenderer?: (options: THREE.WebGLRendererParameters) => LockerPreviewRenderer;
}

export interface LockerPreview {
  rotate?(x: number, y: number): void;
  show(gunId: string, skinId: string): void;
  render(dt: number): void;
  dispose(): void;
}

export interface LockerOptions {
  save: SkinSaveController;
  onBack: () => void;
  onEquip?: () => void;
  createPreview?: (host: HTMLElement) => LockerPreview;
}

export interface Locker {
  element: HTMLDivElement;
  readonly isOpen: boolean;
  open(): void;
  close(): void;
  render(dt: number): void;
  padNav(input: MenuNavInput): void;
}

interface DisposableResource {
  dispose(): void;
}

interface DisposableTexture extends DisposableResource {
  isTexture: true;
  userData?: {
    shared?: boolean;
    sharedSkinPattern?: boolean;
    sharedEnvMap?: boolean;
  };
}

function isDisposableTexture(value: unknown): value is DisposableTexture {
  if (!value || typeof value !== 'object') return false;
  return 'isTexture' in value && Boolean(value.isTexture) && 'dispose' in value && typeof value.dispose === 'function';
}

type ResourceNode = THREE.Object3D & {
  geometry?: THREE.BufferGeometry;
  material?: THREE.Material | THREE.Material[];
};

interface LockerSkinListing {
  id: string;
  name: string;
  slot?: number;
  challenge?: SkinChallengeConfig;
}

// Side profiles stamped on the equipment drawers, in a 48 × 20 view box.
const profiles: Record<string, string> = {
  stapleGun: 'M8 2h30v10H21l-3 7H9l3-9H8zM23 13h15v3H23z',
  priceGun: 'M11 2h18l8 4v9H25l-3-5-5 9H9l5-11z',
  nailGun: 'M7 3h25v3h10v4h-6v9h-5L19 10l-4 9H8l4-10H7z',
  foamDartBlaster: 'M2 5h11V2h22v3h11v6H32v7H21v-7h-6l-3 8H6l2-9H2z',
  confettiCannon: 'M5 6h15L41 1v16l-21-5h-4l-2 7H8l2-7H5z',
  rivetRifle: 'M1 5h16V2h10v3h7v2h13v3H31v3h-5l2 6h-7l-1-8h-6l-2 7H7l2-8-8 3z',
  coilNailer: 'M5 2h27v4h11v4H32a8 5 0 1 1-13 0h-5l-2 9H6l3-10H5z',
  barcodeScanner: 'M9 5l25-4 4 8-14 3-2 7H12l4-9z',
  leafBlower: 'M6 6Q3 1 15 1h8v6l22 3v4l-22-1A11 8 0 1 1 6 6z',
  tennisBallLauncher: 'M3 5h16V1h12v4h13v9H20v-3h-5l-3 8H6l2-8H3z',
  returnToSender: 'M1 6h9V2h20v4h7V2h8v15h-8v-4H20v-2h-6l-2 8H6l2-8H1z',
  stargazer: 'M3 5h11V1h11v4h6V2h5v4h8v7h-8v4h-5v-4H17l-3 6H7l3-8H3z',
  bottleRocket: 'M1 3h5v2h12V1h7v4h12V2l10 7-10 6v-3H24v7h-6v-7H6v2H1z',
  balloonLauncher: 'M5 6h16a9 9 0 1 1 0 7h-5l-3 6H7l3-7H5z',
  bogo: 'M1 4h20v6H11l-3 8H2l3-8H1zM25 2h21v6H35l-3 8h-6l3-8h-4z',
};

const weaponList: Record<string, WeaponDefinition> = weapons;

function query<T extends Element>(root: Element, selector: string): T {
  const node = root.querySelector<T>(selector);
  if (!node) throw new Error(`locker: missing ${selector}`);
  return node;
}

function release(root: THREE.Object3D | null): void {
  if (!root) return;
  const owned = new Set<DisposableResource>();
  root.traverse(node => {
    const resourceNode = node as ResourceNode;
    if (resourceNode.geometry && !resourceNode.geometry.userData?.shared) owned.add(resourceNode.geometry);
    const materials: THREE.Material[] = Array.isArray(resourceNode.material)
      ? resourceNode.material
      : resourceNode.material ? [resourceNode.material] : [];
    for (const material of materials) {
      owned.add(material);
      for (const value of Object.values(material)) {
        if (isDisposableTexture(value) && !value.userData?.shared && !value.userData?.sharedSkinPattern && !value.userData?.sharedEnvMap) {
          owned.add(value); // (shared prints, brand labels and PMREM envMaps outlive individual models)
        }
      }
    }
  });
  root.removeFromParent();
  for (const resource of owned) resource.dispose();
}

/** Renderer injection lets lifecycle tests exercise the real models without WebGL. */
export function createLockerPreview(
  host: HTMLElement,
  { makeRenderer = options => new THREE.WebGLRenderer(options) }: LockerPreviewOptions = {},
): LockerPreview {
  const c = cfg.preview;
  const renderer = makeRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, c.pixelRatio));
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(c.sky, c.ground, c.ambientIntensity));
  const light = new THREE.DirectionalLight(c.key, c.keyIntensity);
  light.position.fromArray(c.keyPosition);
  scene.add(light);
  const camera = new THREE.PerspectiveCamera(c.fov, c.width / c.height, c.near, c.far);
  const pivot = new THREE.Group();
  scene.add(pivot);
  renderer.domElement.setAttribute('aria-label', cfg.previewLabel);
  host.append(renderer.domElement);
  const envMap: THREE.Texture | null = renderer.isWebGLRenderer
    ? sheenEnvironment(renderer as unknown as THREE.WebGLRenderer, look.metalSheen)
    : null;
  let model: THREE.Group | null = null;
  let width = 0, height = 0;
  let time = 0; // (a feat skin's glow runs on it)
  const canvas = renderer.domElement;
  let drag: PointerEvent | null = null;
  let idle = 0, gun = '', zoom = 1;
  function rotate(x: number, y: number): void {
    pivot.rotation.y += x;
    pivot.rotation.x = THREE.MathUtils.clamp(pivot.rotation.x + y, -1.4, 1.4);
    idle = 3;
  }
  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    drag = event;
  });
  canvas.addEventListener('pointermove', event => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    rotate((event.clientX - drag.clientX) * .012, (event.clientY - drag.clientY) * .012);
    drag = event;
  });
  canvas.addEventListener('lostpointercapture', () => { drag = null; });
  canvas.addEventListener('wheel', event => {
    if (event.ctrlKey) return;
    event.preventDefault();
    zoom = THREE.MathUtils.clamp(zoom * Math.exp(-event.deltaY * (event.deltaMode ? .05 : .0015)), .65, 2.5);
    idle = 3;
  }, { passive: false });
  return {
    rotate,
    show(gunId, skinId) {
      release(model);
      model = buildWeaponDisplay(weaponList[gunId], skinId) as THREE.Group;
      if (envMap) applyMetalSheen(model, envMap, look.metalSheen);
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      model.position.sub(bounds.getCenter(new THREE.Vector3()));
      pivot.add(model);
      if (gun !== gunId) {
        gun = gunId;
        zoom = 1;
        pivot.rotation.set(c.pitch, c.initialYaw, 0);
      }
      const distance = size.length() * c.framing / (2 * Math.tan(THREE.MathUtils.degToRad(c.fov) / 2));
      camera.position.fromArray(c.camera).normalize().multiplyScalar(distance);
      camera.lookAt(0, 0, 0);
    },
    render(dt) {
      const w = host.clientWidth || c.width, h = host.clientHeight || c.height;
      const resized = w !== width || h !== height;
      if (resized) {
        width = w; height = h;
        renderer.setSize(w, h);
        camera.aspect = w / h;
      }
      const scale = zoom * Math.min(1, camera.aspect / 1.12);
      if (resized || camera.zoom !== scale) {
        camera.zoom = scale;
        camera.updateProjectionMatrix();
      }
      idle -= dt;
      if (!drag && idle <= 0) pivot.rotation.y += dt * c.rotationSpeed;
      time += dt;
      model?.userData.skinTreatment?.animate(time);
      renderer.render(scene, camera);
    },
    dispose() {
      release(model);
      model = null;
      envMap?.dispose();
      scene.clear();
      renderer.dispose();
      renderer.forceContextLoss?.();
      renderer.domElement.remove();
    },
  };
}

export function createLocker({
  save,
  onBack,
  onEquip,
  createPreview = createLockerPreview,
}: LockerOptions): Locker {
  const element = document.createElement('div');
  element.className = 'screen locker-screen hidden';
  element.innerHTML = `
    <div class="equipment-case">
      <header><div><small>Property of Sunset Galleria</small><h1>Weapon locker</h1></div>
        <i class="vents"></i><span class="locker-tag">Mall security <b>07</b></span>${sunny('goggles')}</header>
      <div class="rack-body">
        <div class="locker-guns" aria-label="${cfg.guns}"></div>
        <section class="inspection">
          <div class="locker-preview"><strong></strong><small>Drag to rotate · Scroll to zoom</small></div>
          <div class="sample-tray"><h2>${cfg.skins}</h2><div class="locker-skins"></div></div>
          <div class="inventory-ticket">
            <div class="locker-preview-caption" aria-live="polite"><b></b><span></span><div class="finish-progress"><i></i><small></small></div></div>
            <button type="button" class="locker-equip"></button>
          </div>
        </section>
      </div>
      <footer><button class="locker-back" type="button">← ${cfg.back}</button>
        <span>Missing equipment will be deducted from your paycheck.</span>
        <p class="pad-hint" data-hint="locker">${hintHtml('locker')}</p><i class="vents"></i></footer>
    </div>`;
  const gunList = query<HTMLDivElement>(element, '.locker-guns');
  const skinList = query<HTMLDivElement>(element, '.locker-skins');
  const previewHost = query<HTMLDivElement>(element, '.locker-preview');
  const caption = query<HTMLDivElement>(element, '.locker-preview-caption');
  const equip = query<HTMLButtonElement>(element, '.locker-equip');
  const back = query<HTMLButtonElement>(element, '.locker-back');
  let open = false, preview: LockerPreview | null = null;
  let selectedGun = Object.keys(weapons)[0], highlighted: string | null = null;
  let focus = 0;
  const buttons = (): HTMLButtonElement[] => [...element.querySelectorAll<HTMLButtonElement>('button')];

  // Existing collections start seen. Keep cosmetic notifications separate from progression.
  const seenKey = 'sunsetGalleria.lockerSeen';
  const seen = new Set<string>();
  function persistSeen(): void {
    try { getDefaultStorage()?.setItem(seenKey, JSON.stringify([...seen])); } catch { /* session only */ }
  }
  try {
    const stored = JSON.parse(getDefaultStorage()?.getItem(seenKey) ?? 'null');
    if (Array.isArray(stored)) {
      for (const key of stored) if (typeof key === 'string') seen.add(key);
    } else {
      for (const [gun, finishes] of Object.entries(skins)) {
        for (const skin of finishes) if (save.unlocked(gun, skin.id)) seen.add(gun + '/' + skin.id);
      }
      persistSeen();
    }
  } catch { /* session only */ }

  function highlight(skinId: string): void {
    if (!open || highlighted === skinId) return;
    highlighted = skinId;
    const skin = gunSkin(selectedGun, skinId);
    const challenge = skin?.challenge;
    const count = save.progress(selectedGun, skinId);
    const available = !skin || save.unlocked(selectedGun, skinId);
    const active = save.equippedFor(selectedGun) === skinId;
    query(caption, 'b').textContent = skin?.name ?? cfg.defaultName;
    query(caption, 'span').textContent = challenge ? challengeText(challenge, weaponList[selectedGun].name ?? '') : cfg.defaultDescription;
    const meter = query<HTMLElement>(caption, '.finish-progress');
    meter.hidden = !challenge;
    if (challenge) {
      query<HTMLElement>(meter, 'i').style.setProperty('--earned', (available ? 100 : Math.min(100, 100 * count / challenge.count)) + '%');
      query(meter, 'small').textContent = (skin.slot >= 3 ? cfg.featProgress : cfg.progress)(count, challenge.count);
    }
    equip.textContent = active ? '✓ ' + cfg.equipped : available ? cfg.available : cfg.locked;
    equip.setAttribute('aria-disabled', String(active || !available));
    preview?.show(selectedGun, skinId);
    for (const row of skinList.querySelectorAll<HTMLButtonElement>('[data-skin]')) {
      row.classList.toggle('highlighted', row.dataset.skin === skinId);
    }
  }
  function equipFinish(id: string): void {
    highlight(id);
    if (save.equippedFor(selectedGun) === id || !save.equip(selectedGun, id)) return;
    onEquip?.();
    const index = at();
    fillSkins();
    buttons()[index]?.focus({ preventScroll: true });
  }
  equip.addEventListener('click', () => { if (highlighted) equipFinish(highlighted); });
  function fillSkins(): void {
    highlighted = null;
    skinList.replaceChildren();
    const def = weaponList[selectedGun];
    query(previewHost, 'strong').textContent = def.name ?? '';
    const equipped = save.equippedFor(selectedGun);
    let changed = false;
    const listings: LockerSkinListing[] = [{ id: 'default', name: cfg.defaultName }, ...skins[selectedGun]];
    for (const skin of listings) {
      const unlocked = skin.id === 'default' || save.unlocked(selectedGun, skin.id);
      const row = document.createElement('button');
      row.type = 'button';
      row.className = `locker-skin${unlocked ? '' : ' locked'}`;
      row.setAttribute('data-skin', skin.id);
      row.setAttribute('aria-disabled', String(!unlocked)); // locked rows remain focusable so their preview and challenge are available
      row.setAttribute('aria-pressed', String(equipped === skin.id));
      const name = document.createElement('b');
      name.textContent = skin.name;
      const description = document.createElement('span');
      description.textContent = skin.challenge ? challengeText(skin.challenge, def.name ?? '') : cfg.defaultDescription;
      const status = document.createElement('small');
      const shown = (skin.slot ?? 0) >= 3 ? cfg.featProgress : cfg.progress; // (a feat's progress is its best attempt; a Closing Time reward: done or not yet)
      const progress = skin.challenge ? shown(save.progress(selectedGun, skin.id), skin.challenge.count) : '';
      status.textContent = [progress, equipped === skin.id ? cfg.equipped : unlocked ? cfg.available : cfg.locked].filter(Boolean).join(' · ');
      const colors = resolveGunColors(def, skin.id);
      for (const [key, value] of Object.entries({ coat: colors.bodyColor, stripe: colors.accentColor, trim: colors.darkColor })) {
        row.style.setProperty('--' + key, '#' + (value ?? 0x303037).toString(16).padStart(6, '0'));
      }
      const pattern = gunSkin(selectedGun, skin.id)?.pattern;
      if (pattern) {
        const sample = document.createElement('canvas');
        sample.width = 180;
        sample.height = 90;
        drawPatternSample(sample, pattern);
        row.append(sample);
      }
      const key = selectedGun + '/' + skin.id;
      if (unlocked && skin.challenge && !seen.has(key)) {
        row.classList.add('fresh');
        seen.add(key);
        changed = true;
      }
      row.title = skin.name;
      row.append(name, description, status);
      row.addEventListener('mouseenter', () => highlight(skin.id));
      row.addEventListener('focus', () => highlight(skin.id));
      row.addEventListener('click', () => equipFinish(skin.id));
      skinList.append(row);
    }
    if (changed) persistSeen();
    highlight(equipped);
  }
  for (const [gunId, def] of Object.entries(weapons)) {
    const row = document.createElement('button');
    row.type = 'button'; row.className = 'locker-gun';
    row.setAttribute('data-gun', gunId);
    row.innerHTML = `<svg aria-hidden="true" viewBox="0 0 48 20"><path d="${profiles[gunId] ?? ''}"/></svg><span>${def.name}</span><small></small>`;
    row.setAttribute('data-number', String(Object.keys(weapons).indexOf(gunId) + 1).padStart(2, '0'));
    row.addEventListener('click', () => {
      selectedGun = gunId;
      for (const button of gunList.querySelectorAll<HTMLButtonElement>('[data-gun]')) button.setAttribute('aria-pressed', String(button === row));
      fillSkins();
    });
    gunList.append(row);
  }
  back.addEventListener('click', () => onBack());
  const at = (): number => {
    const active = buttons().findIndex((button) => button === document.activeElement);
    return active >= 0 ? active : focus;
  };
  // LB / RB: the previous / next gun, picked (its skins listed), the cursor on it.
  function nextGun(dir: number): void {
    const ids = Object.keys(weapons);
    const id = ids[(ids.indexOf(selectedGun) + dir + ids.length) % ids.length];
    const row = gunList.querySelector<HTMLButtonElement>(`[data-gun="${id}"]`);
    row?.click();
    if (row) focusAt(buttons().indexOf(row));
  }
  function focusAt(index: number): void {
    const list = buttons();
    focus = index;
    list.forEach((row, i) => row.classList.toggle('focused', i === focus));
    list[focus].focus({ preventScroll: true });
    list[focus].scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }
  const onKey = (event: KeyboardEvent): void => {
    if (!open) return;
    if (event.code === 'Escape') { event.preventDefault(); onBack(); }
    else if (['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(event.code)) {
      event.preventDefault();
      const dx = Number(event.code === 'ArrowRight') - Number(event.code === 'ArrowLeft');
      const dy = Number(event.code === 'ArrowDown') - Number(event.code === 'ArrowUp');
      focusAt(spatialStep(buttons().map(button => button.getBoundingClientRect?.()), at(), dx, dy));
    }
  };
  return {
    element,
    get isOpen() { return open; },
    open() {
      if (open) return;
      open = true;
      element.classList.remove('hidden');
      preview = createPreview(previewHost);
      document.addEventListener('keydown', onKey);
      for (const button of gunList.querySelectorAll<HTMLButtonElement>('[data-gun]')) {
        const id = button.dataset.gun!;
        button.setAttribute('aria-pressed', String(id === selectedGun));
        const count = skins[id].filter(skin => save.unlocked(id, skin.id)).length;
        const total = skins[id].length;
        query(button, 'small').setAttribute('data-count', (count + 1) + '/' + (total + 1));
        button.setAttribute('aria-label', weaponList[id].name + ', ' + (count + 1) + ' of ' + (total + 1) + ' finishes');
      }
      fillSkins();
      focus = Object.keys(weapons).indexOf(selectedGun);
      buttons()[focus].focus();
    },
    close() {
      if (!open) return;
      open = false;
      document.removeEventListener('keydown', onKey);
      preview?.dispose(); preview = null;
      element.classList.add('hidden');
      highlighted = null;
    },
    render(dt) { if (open) preview?.render(dt); },
    // Controller (ui/menuFocus.ts padBook): move between guns and skins, LB / RB the previous / next gun, A equips.
    padNav(input) {
      if (!open) return;
      const stick = input.padLook;
      if (stick && Math.hypot(stick.x, stick.y) > .1) preview?.rotate?.(stick.x * TICK * 3, -stick.y * TICK * 3);
      padBook(input, { list: buttons, at, focusAt, back: onBack, tab: nextGun });
    },
  };
}
