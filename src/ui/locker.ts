// Plain DOM, driven by the main loop so the title idle saver also stops the preview.
import * as THREE from 'three';
import { skins, gunSkin, challengeText, locker as cfg } from '../config/skins.ts';
import type { SkinChallengeConfig } from '../config/skins.ts';
import { look } from '../config/look.js';
import { weapons } from '../config/weapons.ts';
import type { WeaponDefinition } from '../weapons/gunStats.ts';
import { buildWeaponDisplay } from '../weapons/models/index.js';
import { sheenEnvironment, applyMetalSheen } from '../fx/metalSheen.js';
import { padBook } from './menuFocus.ts';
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
  show(gunId: string, skinId: string): void;
  render(dt: number): void;
  dispose(): void;
}

export interface LockerOptions {
  save: SkinSaveController;
  onBack: () => void;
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
  const renderer = makeRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, c.pixelRatio));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(c.background);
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
    ? (sheenEnvironment(renderer, look.metalSheen) as THREE.Texture)
    : null;
  let model: THREE.Group | null = null;
  let width = 0, height = 0;
  let time = 0; // (a feat skin's glow runs on it)
  return {
    show(gunId, skinId) {
      release(model);
      model = buildWeaponDisplay(weaponList[gunId], skinId) as THREE.Group;
      if (envMap) applyMetalSheen(model, envMap, look.metalSheen);
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      model.position.sub(bounds.getCenter(new THREE.Vector3()));
      pivot.add(model);
      pivot.rotation.set(c.pitch, c.initialYaw, 0);
      const distance = size.length() * c.framing / (2 * Math.tan(THREE.MathUtils.degToRad(c.fov) / 2));
      camera.position.fromArray(c.camera).normalize().multiplyScalar(distance);
      camera.lookAt(0, 0, 0);
    },
    render(dt) {
      const w = host.clientWidth || c.width, h = host.clientHeight || c.height;
      if (w !== width || h !== height) {
        width = w; height = h;
        renderer.setSize(w, h);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
      pivot.rotation.y += dt * c.rotationSpeed;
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
  createPreview = createLockerPreview,
}: LockerOptions): Locker {
  const element = document.createElement('div');
  element.className = 'screen locker-screen hidden';
  for (const [name, value] of Object.entries(cfg.theme)) element.style.setProperty('--locker-' + name, value);
  element.style.setProperty('--locker-preview', '#' + cfg.preview.background.toString(16).padStart(6, '0'));
  element.innerHTML = `
    <div class="card locker-card">
      <h1>${cfg.title}</h1>
      ${sunny('goggles')}
      <p class="file-memo">Company property. Mostly.</p>
      <div class="locker-layout">
        <section class="locker-equipment"><h2>${cfg.guns}</h2><div class="locker-guns"></div></section>
        <section class="locker-finishes"><div class="locker-preview"></div>
          <div class="locker-preview-caption" aria-live="polite"></div>
          <h2>${cfg.skins}</h2><div class="locker-skins"></div>
        </section>
      </div>
      <div class="menu-row"><button class="menu-btn locker-back" type="button">${cfg.back}</button></div>
      <p class="pad-hint" data-hint="locker">${hintHtml('locker')}</p>
    </div>`;
  const gunList = query<HTMLDivElement>(element, '.locker-guns');
  const skinList = query<HTMLDivElement>(element, '.locker-skins');
  const previewHost = query<HTMLDivElement>(element, '.locker-preview');
  const caption = query<HTMLDivElement>(element, '.locker-preview-caption');
  const back = query<HTMLButtonElement>(element, '.locker-back');
  let open = false, preview: LockerPreview | null = null;
  let selectedGun = Object.keys(weapons)[0], highlighted: string | null = null;
  let focus = 0;
  const buttons = (): HTMLButtonElement[] => [...element.querySelectorAll<HTMLButtonElement>('button')];

  function highlight(skinId: string): void {
    if (!open || highlighted === skinId) return;
    highlighted = skinId;
    const skin = gunSkin(selectedGun, skinId);
    caption.textContent = `${weaponList[selectedGun].name} · ${skin?.name ?? cfg.defaultName}`;
    preview?.show(selectedGun, skinId);
    for (const row of skinList.querySelectorAll<HTMLButtonElement>('[data-skin]')) row.classList.toggle('highlighted', row.dataset.skin === skinId);
  }
  function fillSkins(): void {
    highlighted = null;
    skinList.replaceChildren();
    const def = weaponList[selectedGun];
    const equipped = save.equippedFor(selectedGun);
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
      row.append(name, description, status);
      row.addEventListener('mouseenter', () => highlight(skin.id));
      row.addEventListener('focus', () => highlight(skin.id));
      row.addEventListener('click', () => {
        highlight(skin.id);
        if (!unlocked || !save.equip(selectedGun, skin.id)) return;
        const index = buttons().indexOf(row);
        fillSkins();
        focus = index;
        buttons()[focus]?.focus();
      });
      skinList.append(row);
    }
    highlight(equipped);
  }
  for (const [gunId, def] of Object.entries(weapons)) {
    const row = document.createElement('button');
    row.type = 'button'; row.className = 'menu-btn locker-gun';
    row.setAttribute('data-gun', gunId);
    row.textContent = def.name ?? '';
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
  function move(step: number): void {
    const list = buttons();
    focusAt((at() + step + list.length) % list.length);
  }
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
    list[focus].focus();
    list[focus].scrollIntoView?.({ block: 'nearest' });
  }
  const onKey = (event: KeyboardEvent): void => {
    if (!open) return;
    if (event.code === 'Escape') { event.preventDefault(); onBack(); }
    else if (['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(event.code)) {
      event.preventDefault();
      move(event.code === 'ArrowDown' || event.code === 'ArrowRight' ? 1 : -1);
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
      for (const button of gunList.querySelectorAll<HTMLButtonElement>('[data-gun]')) button.setAttribute('aria-pressed', String(button.dataset.gun === selectedGun));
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
      padBook(input, { list: buttons, at, focusAt, back: onBack, tab: nextGun, scrollHost: element });
    },
  };
}
