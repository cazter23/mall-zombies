// The Staff Survival Guide screen (off the title): every zombie type and boss, one page each, filled in from the
// permanent record (game/guideSave.ts), then the lost property that has been logged and the summary it unlocks. Plain DOM, driven by the main loop like the weapon locker, so the title's idle
// saver also stops the turning model. All words and numbers: config/guide.ts.
import * as THREE from 'three';
import { guide as cfg, guideEntries, guideSections, guideStage, incentiveEntries } from '../config/guide.ts';
import type { GuideEntryConfig, GuideIncentiveEntryConfig, GuideSheetConfig } from '../config/guide.ts';
import type { ZombieTypeConfig } from '../config/zombies.ts';
import { powerUps } from '../config/powerUps.ts';
import { Zombie } from '../zombies/zombie.ts';
import { lostFound } from '../config/lostFound.ts';
import type { LostFoundItemConfig } from '../config/lostFound.ts';
import { lostFoundProgress } from '../game/lostFound.ts';
import { buildLostPropertyModel } from '../game/features/lostProperty.ts';
import { buildIncentiveModel } from '../fx/powerUpView.js';
import { incentiveIconSvg } from './incentiveHud.ts';
import { padBook } from './menuFocus.ts';
import { hintHtml } from './glyphs.ts';
import type { GuideSaveController } from '../game/guideSave.ts';
import type { MenuNavInput } from '../core/menuNav.ts';

export type GuidePreviewSubject = ZombieTypeConfig | LostFoundItemConfig | GuideIncentiveEntryConfig;

export interface GuidePreviewRenderer {
  domElement: HTMLElement;
  setPixelRatio(value: number): void;
  setSize(width: number, height: number): void;
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  dispose(): void;
  forceContextLoss?(): void;
}

export interface GuidePreviewOptions {
  makeRenderer?: (options: THREE.WebGLRendererParameters) => GuidePreviewRenderer;
}

export interface GuidePreview {
  show(type: GuidePreviewSubject | null): void;
  render(dt: number): void;
  dispose(): void;
}

export interface GuidePreviewController extends GuidePreview {
  readonly showing: GuidePreviewSubject | null;
}

export interface GuideScreenOptions {
  save: GuideSaveController;
  onBack: () => void;
  onTurn?: (() => void) | null;
  createPreview?: (host: HTMLElement) => GuidePreview;
}

export interface GuideScreen {
  element: HTMLDivElement;
  readonly isOpen: boolean;
  open(): void;
  close(): void;
  render(dt: number): void;
  padNav(input: MenuNavInput): void;
}

type GuidePage =
  | { id: string; section: string; kind: 'entry'; entry: GuideEntryConfig }
  | { id: string; section: string; kind: 'incentive'; incentive: GuideIncentiveEntryConfig }
  | { id: string; section: string; kind: 'item'; item: LostFoundItemConfig; number: number }
  | { id: string; section: string; kind: 'report' };

interface GuidePreviewProp {
  item: LostFoundItemConfig | GuideIncentiveEntryConfig;
  group: THREE.Group;
  materials: readonly THREE.MeshStandardMaterial[];
}

function query<T extends Element>(root: Element, selector: string): T {
  const node = root.querySelector<T>(selector);
  if (!node) throw new Error(`guide: missing ${selector}`);
  return node;
}

/**
 * The turning model beside a page: the real zombie (its own model and walk animation), walking on the spot.
 * Renderer injection lets lifecycle tests build every model without WebGL.
 */
export function createGuidePreview(
  host: HTMLElement,
  { makeRenderer = (options) => new THREE.WebGLRenderer(options) }: GuidePreviewOptions = {},
): GuidePreviewController {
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
  let subject: Zombie | null = null; // a Zombie that is never ticked: only its model is posed
  let prop: GuidePreviewProp | null = null; // or a piece of lost property: { item, group, materials }
  let width = 0, height = 0;
  const bounds = new THREE.Box3(), size = new THREE.Vector3(), centre = new THREE.Vector3();

  function clear(): void {
    subject?.model.dispose();
    subject = null;
    if (prop) {
      prop.group.removeFromParent();
      for (const material of prop.materials) material.dispose();
      prop = null;
    }
  }
  function pose(dt: number): void {
    if (!subject) return;
    // The Mascot's stride is advanced by its fixed tick, which never runs here.
    if (subject.type.mascot) subject.mascotWalkPhase += subject.horizontalSpeed * dt * subject.type.mascot.pose.radiansPerMeter;
    subject.model.update(dt, subject, 1);
  }
  return {
    /** Show a zombie type, a piece of lost property (an item of config/lostFound.ts), or nothing (null: not seen yet). */
    show(type) {
      clear();
      if (!type) return;
      let root: THREE.Object3D;
      if ('parts' in type) { // lost property: its own small model, turning, nothing to animate
        const built = buildLostPropertyModel(type);
        prop = { item: type, group: built.group, materials: built.materials };
        root = prop.group;
      } else if ('incentiveId' in type) { // incentive pickup: shared model (disposing clears group, never shared assets)
        const built: { group: THREE.Group; materials: readonly THREE.MeshStandardMaterial[] } | null = buildIncentiveModel(type.incentiveId);
        if (!built) return;
        prop = { item: type, group: built.group, materials: built.materials };
        root = prop.group;
      } else {
        subject = new Zombie({ type, health: 1, position: new THREE.Vector3(), yaw: 0 });
        subject.state = 'chasing';
        subject.velocity.set(0, 0, -type.speed); // strolling, so the walk cycle plays
        root = subject.model.root;
      }
      pivot.add(root);
      pivot.rotation.set(0, c.initialYaw, 0);
      if (subject) pose(0);
      pivot.updateMatrixWorld(true);
      bounds.setFromObject(root).getSize(size);
      bounds.getCenter(centre);
      const distance = size.length() * (prop ? c.propFraming : c.framing) / (2 * Math.tan(THREE.MathUtils.degToRad(c.fov) / 2));
      camera.position.fromArray(c.camera).normalize().multiplyScalar(distance);
      camera.position.y += centre.y;
      camera.lookAt(0, centre.y, 0);
    },
    get showing() { return subject?.type ?? prop?.item ?? null; },
    render(dt) {
      const w = host.clientWidth || c.width, h = host.clientHeight || c.height;
      if (w !== width || h !== height) {
        width = w; height = h;
        renderer.setSize(w, h);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
      if (subject) pose(dt);
      if (prop?.group?.userData?.halo) prop.group.userData.halo.rotation.z += dt * powerUps.visual.jackpotHaloSpinSpeed;
      pivot.rotation.y += dt * c.rotationSpeed;
      renderer.render(scene, camera);
    },
    dispose() {
      clear();
      scene.clear();
      renderer.dispose();
      renderer.forceContextLoss?.();
      renderer.domElement.remove();
    },
  };
}

/**
 * The binder. Left: the contents, under a divider tab per section. Right: one printed sheet on the rings, with the
 * subject's photo taped to it, a rubber stamp for how far the page has got, and the survivor's additions on top
 * (pen notes, tally marks, a sticky note). `onTurn` runs whenever a different page is shown (main.ts: the paper sound).
 * Three kinds of page: a zombie or boss ('entry'), a piece of lost property ('item', id 'lost:<id>') and the incident
 * summary that opens once every item is logged ('report', id 'lost:report').
 */
export function createGuideScreen({
  save,
  onBack,
  onTurn = null,
  createPreview = createGuidePreview,
}: GuideScreenOptions): GuideScreen {
  const element = document.createElement('div');
  element.className = 'screen guide-screen hidden';
  for (const [name, value] of Object.entries(cfg.theme)) element.style.setProperty('--guide-' + name, value);
  element.style.setProperty('--guide-preview', '#' + cfg.preview.background.toString(16).padStart(6, '0'));
  element.innerHTML = `
    <div class="guide-binder">
      <nav class="bookmarks" aria-label="Notebook sections">
        ${guideSections.map(section => `<button type="button" data-bookmark="${section.id}">${section.name}</button>`).join('')}
      </nav>
      <div class="guide-layout">
        <div class="notebook-left">
          <header class="guide-label"><h1>${cfg.title}</h1><span>Gary’s copy &nbsp; · &nbsp; Sunset Galleria, 1986</span></header>
          <nav class="guide-index" aria-label="Contents"></nav>
          <div class="gary-note">
            <svg class="gary-sketch" viewBox="0 0 94 60" aria-hidden="true">
              <path d="M7 42Q25 39 40 40L73 39M24 39L29 13L65 17L61 40M26 25L65 28M30 15L24 7L17 7M35 19L33 36M45 19L42 37M55 20L53 36M29 43C19 44 22 54 27 53C34 52 34 41 28 44M59 43C50 46 54 55 59 53C67 50 63 42 58 43M66 24L83 25M73 30L90 31M69 35L79 36"/>
            </svg>
            <s>Return to Personnel</s><br>If found, leave in my locker. <b>Gary</b></div>
        </div>
        <div class="guide-leaf">
          <div class="guide-sheet">
            <div class="guide-letterhead"></div>
            <figure class="guide-photo">
              <div class="guide-preview"></div>
              <span class="guide-cctv" aria-hidden="true"></span>
              <figcaption class="guide-caption"></figcaption>
              <div class="guide-stamp" aria-hidden="true"></div>
            </figure>
            <article class="guide-page" aria-live="polite"></article>
          </div>
        </div>
      </div>
      <div class="menu-row">
        <button class="turn-page previous" type="button" aria-label="Previous page">‹</button>
        <button class="menu-btn guide-back" type="button">${cfg.back}</button>
        <button class="turn-page next" type="button" aria-label="Next page">›</button>
      </div>
      <p class="pad-hint" data-hint="guide">${hintHtml('guide')}</p>
    </div>`;
  const bookmarks = [...element.querySelectorAll<HTMLButtonElement>('[data-bookmark]')];
  const index = query<HTMLElement>(element, '.guide-index');
  const leafScroll = query<HTMLElement>(element, '.guide-leaf');
  const sheet = query<HTMLElement>(element, '.guide-sheet');
  const letterhead = query<HTMLElement>(element, '.guide-letterhead');
  const previewHost = query<HTMLDivElement>(element, '.guide-preview');
  const cctv = query<HTMLElement>(element, '.guide-cctv');
  const caption = query<HTMLElement>(element, '.guide-caption');
  const stamp = query<HTMLElement>(element, '.guide-stamp');
  const page = query<HTMLElement>(element, '.guide-page');
  const back = query<HTMLButtonElement>(element, '.guide-back');
  // Every page of the binder, in section order.
  const pages: GuidePage[] = [
    ...guideEntries.map((entry): GuidePage => ({ id: entry.id, section: entry.section, kind: 'entry', entry })),
    ...incentiveEntries.map((incentive): GuidePage => ({ id: 'incentive:' + incentive.id, section: 'incentives', kind: 'incentive', incentive })),
    ...lostFound.items.map((item, at): GuidePage => ({ id: 'lost:' + item.id, section: 'lostFound', kind: 'item', item, number: at + 1 })),
    { id: 'lost:report', section: 'lostFound', kind: 'report' },
  ];
  let open = false, preview: GuidePreview | null = null;
  let selected = pages[0].id, shown: string | null = null;
  let focus = 0;
  const buttons = (): HTMLButtonElement[] => [...element.querySelectorAll<HTMLButtonElement>('.guide-entry, .guide-back')];
  const standing = (entry: GuideEntryConfig): { seen: boolean; kills: number; stage: number } => {
    const seen = save.seen(entry.id) || !!entry.alwaysSeen, kills = save.kills(entry.id);
    return { seen, kills, stage: guideStage(entry, { seen, kills }) };
  };
  const isVisible = (leaf: GuidePage): boolean => leaf.kind !== 'entry' || !leaf.entry.hiddenUntilSeen || standing(leaf.entry).seen;
  const visiblePages = (): GuidePage[] => pages.filter(isVisible);
  // How far a page has got, 0..3, whatever its kind (the contents' ticks and the complete count read this).
  const stageOf = (leaf: GuidePage): number => leaf.kind === 'entry' ? standing(leaf.entry).stage
    : leaf.kind === 'incentive' ? (save.discovered(leaf.incentive.id) ? 3 : 0)
      : leaf.kind === 'item' ? (save.found(leaf.item.id) ? 3 : 0)
        : (lostFoundProgress(save).complete ? 3 : 0);
  const titleOf = (leaf: GuidePage): string => leaf.kind === 'entry' ? (stageOf(leaf) ? leaf.entry.name : cfg.unknownName)
    : leaf.kind === 'incentive' ? (stageOf(leaf) ? leaf.incentive.name : cfg.incentives.unknownName)
      : leaf.kind === 'item' ? (stageOf(leaf) ? leaf.item.name : cfg.lost.unknownName)
        : (stageOf(leaf) ? lostFound.report.title : cfg.lost.sealedName);
  const add = <K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, className = '', text?: string): HTMLElementTagNameMap[K] => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    parent.append(node);
    return node;
  };

  // Tally marks in the margin: gates of five, then the loose strokes, then the number once there are too many to draw.
  function tally(parent: HTMLElement, kills: number): void {
    const row = add(parent, 'div', 'guide-tally');
    row.setAttribute('aria-label', `${cfg.facts.kills}: ${kills}`);
    const drawn = Math.min(kills, cfg.tallyMax);
    for (let i = 0; i < Math.floor(drawn / 5); i++) add(row, 'span', 'guide-five');
    if (drawn % 5) add(row, 'span', 'guide-strokes').setAttribute('data-strokes', String(drawn % 5));
    if (kills > cfg.tallyMax) add(row, 'span', 'guide-tally-total', cfg.tallyTotal(kills));
  }
  function facts(rows: readonly (readonly [string, string])[]): void {
    const list = add(page, 'dl', 'guide-facts');
    for (const [label, value] of rows) { add(list, 'dt', '', label); add(list, 'dd', '', value); }
  }

  // A zombie or a boss.
  function entryPage(entry: GuideEntryConfig, stage: number, kills: number, form: GuideSheetConfig): void {
    if (stage === 0) { // a blank form, waiting for someone to come back and fill it in
      add(page, 'h2', '', cfg.unknownName);
      add(page, 'p', 'guide-title', cfg.unknownTitle);
      const blank = add(page, 'dl', 'guide-blank');
      for (const field of cfg.blankFields) { add(blank, 'dt', '', field); add(blank, 'dd'); }
      add(page, 'p', 'guide-small-print', cfg.unknownBody);
      return;
    }
    // Gary keeps the staff bulletin alongside his own observations.
    add(page, 'h2', '', entry.name);
    add(page, 'p', 'guide-title', entry.title);
    const rows: Array<readonly [string, string]> = [
      [cfg.facts.health, cfg.health(entry.health)],
      [cfg.facts.firstSeen, entry.firstSeen],
      [cfg.facts.kills, String(kills)],
    ];
    if (form.status) rows.push(form.status);
    facts(rows);
    add(page, 'h3', '', cfg.memoHeading);
    add(page, 'p', 'guide-memo', entry.memo);
    if (entry.correction) {
      const correction = add(page, 'p', 'gary-correction');
      add(correction, 's', '', entry.correction[0]);
      add(correction, 'strong', '', ' ' + entry.correction[1]);
    }
    // The survivor's pen, over the top of it.
    const hand = add(page, 'div', 'guide-hand');
    if (stage >= 2) {
      add(hand, 'h3', '', cfg.notesHeading);
      const list = add(hand, 'ul', 'guide-notes');
      for (const note of entry.notes) add(list, 'li', '', note);
    } else add(hand, 'p', 'guide-pencil', cfg.lockedNotes(entry.notesAt - kills));
    if (kills > 0) tally(hand, kills);
    if (stage >= 3) {
      const sticky = add(page, 'aside', 'guide-tip');
      add(sticky, 'h3', '', cfg.tipHeading);
      add(sticky, 'p', '', entry.tip);
    } else add(page, 'p', 'guide-pencil', cfg.lockedTip(entry.tipAt - kills));
  }
  // An employee incentive: locked as ??? until first actual pickup, then icon, summary and PA flavour.
  function incentivePage({ incentive }: { incentive: GuideIncentiveEntryConfig }, found: boolean): void {
    const total = incentiveEntries.length;
    if (!found) {
      add(page, 'h2', '', cfg.incentives.unknownName);
      add(page, 'p', 'guide-title', cfg.incentives.unknownTitle);
      const blank = add(page, 'dl', 'guide-blank');
      for (const field of cfg.incentives.blankFields) { add(blank, 'dt', '', field); add(blank, 'dd'); }
      add(page, 'p', 'guide-small-print', cfg.incentives.unknownBody);
      return;
    }
    const headingRow = add(page, 'div', 'guide-incentive-head');
    const iconBadge = add(headingRow, 'span', 'guide-incentive-icon');
    iconBadge.style.setProperty('--incentive-color', '#' + incentive.color.toString(16).padStart(6, '0'));
    iconBadge.innerHTML = incentiveIconSvg(incentive.id);
    add(headingRow, 'h2', '', incentive.name);
    add(page, 'p', 'guide-title', cfg.incentives.itemOf(incentive.number, total));
    const minRound = incentive.tier === 'jackpot' ? powerUps.jackpot.firstRound : powerUps.firstRound;
    facts([[cfg.incentives.tierLabel, incentive.tierLabel], [cfg.incentives.firstRoundLabel, `Round ${minRound}+`]]);
    add(page, 'h3', '', cfg.incentives.effectHeading);
    add(page, 'p', 'guide-incentive-summary', incentive.summary);
    if (incentive.paText) {
      const note = add(page, 'aside', 'guide-tip guide-incentive-pa');
      add(note, 'h3', '', `${cfg.incentives.paHeading} · ${incentive.paKicker}`);
      add(note, 'p', 'guide-memo', incentive.paText);
    }
  }
  // A piece of lost property: the log entry, and its yellow property tag once it has been handed in. No hint before.
  function itemPage({ item, number }: { item: LostFoundItemConfig; number: number }, found: boolean): void {
    const total = lostFound.items.length;
    if (!found) {
      add(page, 'h2', '', cfg.lost.unknownName);
      add(page, 'p', 'guide-title', cfg.lost.itemOf(number, total));
      const blank = add(page, 'dl', 'guide-blank');
      for (const field of cfg.lost.blankFields) { add(blank, 'dt', '', field); add(blank, 'dd'); }
      add(page, 'p', 'guide-small-print', cfg.lost.unknownBody);
      return;
    }
    add(page, 'h2', '', item.name);
    add(page, 'p', 'guide-title', cfg.lost.itemOf(number, total));
    facts([[cfg.lost.facts.area, item.area], [cfg.lost.facts.owner, cfg.lost.noOwner]]);
    const tag = add(page, 'aside', 'guide-tip guide-proptag');
    add(tag, 'h3', '', cfg.lost.tagHeading);
    add(tag, 'p', '', item.tag);
  }
  // The incident summary: sealed until every item is logged.
  function reportPage(complete: boolean): void {
    const { found, total } = lostFoundProgress(save);
    const report = lostFound.report;
    if (!complete) {
      add(page, 'h2', '', cfg.lost.sealedName);
      add(page, 'p', 'guide-title', cfg.lost.sealedTitle);
      add(page, 'p', 'guide-small-print', cfg.lost.sealedBody(found, total));
      return;
    }
    add(page, 'h2', '', report.title);
    add(page, 'p', 'guide-title', report.subtitle);
    const body = add(page, 'div', 'guide-report');
    for (const line of report.lines) add(body, 'p', '', line);
    add(body, 'p', 'guide-report-conclusion', report.conclusion);
    add(body, 'p', 'guide-report-signed', report.signed);
  }

  function showPage(id: string): void {
    if (!open || shown === id) return;
    const shownPages = visiblePages();
    const at = shownPages.findIndex((candidate) => candidate.id === id);
    if (at === -1) return;
    shown = selected = id;
    leafScroll.scrollTop = 0;
    const leaf = shownPages[at];
    const form = cfg.sheets[leaf.section];
    const stage = stageOf(leaf);
    for (const bookmark of bookmarks) bookmark.setAttribute('aria-pressed', String(bookmark.dataset.bookmark === leaf.section));
    for (const group of index.querySelectorAll<HTMLElement>('.guide-section')) group.hidden = group.dataset.section !== leaf.section;
    for (const row of element.querySelectorAll<HTMLElement>('.guide-entry')) row.setAttribute('aria-pressed', String(row.dataset.entry === id));

    // The sheet: which form it is, how far it has got, and a flick as it turns over.
    sheet.setAttribute('data-section', leaf.section);
    sheet.setAttribute('data-kind', leaf.kind);
    sheet.setAttribute('data-stage', String(stage));
    sheet.classList.remove('turning');
    void sheet.offsetWidth; // (restarts the turn animation)
    sheet.classList.add('turning');
    letterhead.replaceChildren();
    add(letterhead, 'b', '', form.heading);
    add(letterhead, 'span', '', cfg.pageOf(at + 1, shownPages.length));
    stamp.textContent = leaf.kind === 'entry' ? cfg.stamps[stage]
      : leaf.kind === 'incentive' ? cfg.incentives.stamps[stage ? 1 : 0]
        : leaf.kind === 'item' ? cfg.lost.stamps[stage ? 1 : 0]
          : cfg.lost.reportStamps[stage ? 1 : 0];
    cctv.textContent = leaf.kind === 'entry' ? cfg.cctv(at + 1)
      : leaf.kind === 'incentive' ? cfg.incentives.exhibit(leaf.incentive.number)
        : cfg.lost.exhibit(leaf.kind === 'item' ? leaf.number : 0);
    caption.textContent = stage === 0 || leaf.kind === 'report' ? '' : titleOf(leaf);
    preview?.show(stage === 0 ? null : leaf.kind === 'entry' ? leaf.entry.type : leaf.kind === 'incentive' ? leaf.incentive : leaf.kind === 'item' ? leaf.item : null);
    onTurn?.();

    page.replaceChildren();
    if (leaf.kind === 'entry') entryPage(leaf.entry, stage, save.kills(leaf.entry.id), form);
    else if (leaf.kind === 'incentive') incentivePage(leaf, stage > 0);
    else if (leaf.kind === 'item') itemPage(leaf, stage > 0);
    else reportPage(stage > 0);
  }

  // The contents are rebuilt each time the binder opens: the record may have changed during a shift.
  function fillIndex(): void {
    index.replaceChildren();
    const shownPages = visiblePages();
    for (const section of guideSections) {
      const leaves = shownPages.filter((leaf) => leaf.section === section.id);
      const group = add(index, 'section', 'guide-section');
      group.setAttribute('data-section', section.id);
      add(group, 'h2', 'guide-tab', section.name);
      add(group, 'p', 'guide-blurb', section.blurb);
      const counted = leaves.filter((leaf) => leaf.kind !== 'report'); // (the summary is the prize, not one of the things to find)
      const done = counted.filter((leaf) => stageOf(leaf) === 3).length;
      const countText = section.id === 'lostFound' ? cfg.lost.sectionCount(done, counted.length)
        : section.id === 'incentives' ? cfg.incentives.sectionCount(done, counted.length)
          : cfg.sectionCount(done, counted.length);
      const count = add(group, 'small', 'guide-count', countText);
      count.style.setProperty('--completed', `${100 * done / Math.max(1, counted.length)}%`);
      for (const leaf of leaves) {
        const stage = stageOf(leaf);
        const row = add(group, 'button', `guide-entry${stage === 0 ? ' unknown' : ''}`);
        row.type = 'button';
        row.setAttribute('data-entry', leaf.id);
        row.setAttribute('data-stage', String(stage));
        const nameWrap = add(row, 'span', 'guide-entry-label');
        if (leaf.kind === 'incentive' && stage > 0) {
          const icon = add(nameWrap, 'span', 'guide-entry-icon');
          icon.innerHTML = incentiveIconSvg(leaf.incentive.id);
        }
        add(nameWrap, 'span', '', titleOf(leaf));
        add(row, 'small', '', leaf.kind === 'entry' ? cfg.rowStatus(stage) : stage ? cfg.rowStatus(1) : '');
        row.addEventListener('click', () => showPage(leaf.id));
        row.addEventListener('focus', () => {
          focus = shownPages.indexOf(leaf);
          showPage(leaf.id);
        });
        const number = shownPages.indexOf(leaf) + 1;
        row.style.setProperty('--page', `"${number}"`);
      }
    }
  }
  // Bookmarks and folded corners are shortcuts for the same section/page
  // navigation available on the controller. Keep the D-pad list in book order.
  for (const bookmark of bookmarks) {
    bookmark.addEventListener('click', () => {
      const first = visiblePages().findIndex(leaf => leaf.section === bookmark.dataset.bookmark);
      if (first >= 0) focusAt(first);
    });
  }
  function turnPage(step: number): void {
    const leaves = visiblePages();
    const current = leaves.findIndex(leaf => leaf.id === selected);
    focusAt((current + step + leaves.length) % leaves.length);
  }
  query<HTMLButtonElement>(element, '.previous').addEventListener('click', () => turnPage(-1));
  query<HTMLButtonElement>(element, '.next').addEventListener('click', () => turnPage(1));
  back.addEventListener('click', () => onBack());
  const at = (): number => {
    const active = buttons().findIndex((button) => button === document.activeElement);
    return active >= 0 ? active : focus;
  };
  function move(step: number): void {
    const list = buttons();
    focusAt((at() + step + list.length) % list.length);
  }
  // LB / RB: the first entry of the next / previous section of the index.
  function jumpSection(dir: number): void {
    const sections = [...element.querySelectorAll<HTMLElement>('.guide-section')];
    const here = sections.findIndex((section) => section.contains(buttons()[at()]));
    const next = sections[(Math.max(0, here) + dir + sections.length) % sections.length];
    const first = next?.querySelector<HTMLButtonElement>('[data-entry]');
    if (first) focusAt(buttons().indexOf(first));
  }
  function focusAt(index: number): void {
    const list = buttons();
    focus = index;
    list.forEach((row, at) => row.classList.toggle('focused', at === focus));
    const entry = list[focus].dataset.entry;
    if (entry) showPage(entry); // Reveal the target section before moving focus.
    list[focus].focus({ preventScroll: true });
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
      const shownPages = visiblePages();
      if (!shownPages.some((leaf) => leaf.id === selected)) selected = shownPages[0].id;
      fillIndex();
      shown = null;
      showPage(selected);
      focus = shownPages.findIndex((leaf) => leaf.id === selected);
      buttons()[focus]?.focus();
    },
    close() {
      if (!open) return;
      open = false;
      document.removeEventListener('keydown', onKey);
      preview?.dispose(); preview = null;
      element.classList.add('hidden');
      shown = null;
    },
    render(dt) { if (open) preview?.render(dt); },
    // Controller (ui/menuFocus.ts padBook): move between entries, LB / RB jump a section, the right stick scrolls the page.
    padNav(input) {
      if (!open) return;
      padBook(input, { list: buttons, at, focusAt, back: onBack, tab: jumpSection, scrollHost: leafScroll.scrollHeight > leafScroll.clientHeight ? leafScroll : element });
    },
  };
}
