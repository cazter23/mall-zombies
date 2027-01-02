// The title screen's Challenges tab: every challenge (game/challengeCatalog.ts) with its progress, and a pin on each. Up to
// config/challengeBoard.ts maxPins pins; the challenge tracker (ui/challengeTracker.ts) shows them in a run when it is turned on.
// Plain DOM, built like the locker (ui/locker.ts): a list of groups on the left (a heading per category), the chosen group's challenges
// on the right; keyboard and pad move through every button, Enter / A presses one.
import { gunSkin } from '../config/skins.ts';
import { sunny } from './sunny.ts';
import { challengeCatalog } from '../game/challengeCatalog.ts';
import type { ChallengeCategory, ChallengeContext } from '../game/challengeCatalog.ts';
import { challengeBoard as cfg } from '../config/challengeBoard.ts';
import { padBook } from './menuFocus.ts';
import { hintHtml } from './glyphs.ts';
import type { ChallengePinsController } from '../game/challengePins.ts';
import type { SkinSaveController } from '../game/skinSave.ts';
import type { ChallengesController } from '../game/challenges.ts';
import type { GuideSaveController } from '../game/guideSave.ts';
import type { MenuNavInput } from '../core/menuNav.ts';

export interface ChallengeBoardOptions {
  save: Pick<SkinSaveController, 'unlocked' | 'progress'>;
  pins: ChallengePinsController;
  onBack: () => void;
  trackerEnabled?: () => boolean;
  getChallenges?: () => Pick<ChallengesController, 'attempt'> | null;
  guideSave?: Pick<GuideSaveController, 'found'> | null;
}

export interface ChallengeBoard {
  element: HTMLDivElement;
  readonly isOpen: boolean;
  open(): void;
  close(): void;
  render(): void;
  padNav(input: MenuNavInput): void;
}

function query<T extends Element>(root: Element, selector: string): T {
  const node = root.querySelector<T>(selector);
  if (!node) throw new Error(`challengeBoard: missing ${selector}`);
  return node;
}

export function createChallengeBoard({
  save,
  pins,
  onBack,
  trackerEnabled = () => true,
  getChallenges = () => null,
  guideSave = null,
}: ChallengeBoardOptions): ChallengeBoard {
  const element = document.createElement('div');
  element.className = 'screen locker-screen challenge-board hidden';
  for (const [name, value] of Object.entries(cfg.theme)) element.style.setProperty('--locker-' + name, value);
  element.innerHTML = `
    <div class="card locker-card">
      <div class="letterhead">Sunset Galleria · Incentive program</div>
      ${sunny('heart')}
      <h1>${cfg.title}</h1>
      <p class="file-memo">Going above and beyond is the minimum.</p>
      <div class="challenge-summary"><p class="challenge-pins" aria-live="polite"></p></div>
      <p class="challenge-note" hidden></p>
      <div class="locker-layout">
        <section class="locker-equipment challenge-groups"></section>
        <section class="locker-finishes"><h2 class="challenge-group-title"></h2><div class="locker-skins challenge-list"></div></section>
      </div>
      <div class="menu-row"><button class="menu-btn locker-back" type="button">${cfg.back}</button></div>
      <p class="pad-hint" data-hint="challenges">${hintHtml('challenges')}</p>
    </div>`;
  const groupList = query<HTMLElement>(element, '.challenge-groups');
  const list = query<HTMLElement>(element, '.challenge-list');
  const groupTitle = query<HTMLElement>(element, '.challenge-group-title');
  const summary = query<HTMLElement>(element, '.challenge-summary');
  const details = query<HTMLElement>(element, '.locker-finishes');
  const pinLine = query<HTMLElement>(element, '.challenge-pins');
  const note = query<HTMLElement>(element, '.challenge-note');
  const back = query<HTMLButtonElement>(element, '.locker-back');
  const catalog: ChallengeCategory[] = challengeCatalog();
  const entries = catalog.flatMap(category => category.groups.flatMap(group => group.entries));
  const updateCounts: (() => void)[] = [];
  let open = false;
  let selected = catalog[0].groups[0];
  let focus = 0;
  const buttons = (): HTMLButtonElement[] => [...element.querySelectorAll<HTMLButtonElement>('button')];
  const ctx = (): ChallengeContext => ({ save, challenges: getChallenges(), guideSave });

  function fillHeader(message: string | null = null): void {
    pinLine.textContent = message ?? cfg.pinCount(pins.ids.length, cfg.maxPins);
    pinLine.classList.toggle('full', !!message);
    summary.replaceChildren(pinLine);
    for (const id of pins.ids) {
      const entry = entries.find(item => item.id === id);
      if (!entry) continue;
      const slip = document.createElement('span');
      slip.className = 'pin-slip';
      slip.textContent = entry.track(ctx()).title;
      summary.append(slip);
    }
    note.textContent = cfg.trackerOff;
    note.hidden = trackerEnabled();
  }

  function fillList(): void {
    list.replaceChildren();
    groupTitle.textContent = selected.label;
    for (const entry of selected.entries) {
      const pinned = pins.has(entry.id), done = entry.done(ctx());
      const row = document.createElement('button');
      row.type = 'button';
      row.className = `locker-skin challenge-row${done ? ' done' : ''}${pinned ? ' pinned' : ''}`;
      row.setAttribute('data-challenge', entry.id);
      row.setAttribute('aria-pressed', String(pinned));
      const name = document.createElement('b');
      name.textContent = entry.name;
      const palette = entry.gunId && entry.skinId ? gunSkin(entry.gunId, entry.skinId)?.palette : undefined;
      if (palette) {
        const sample = document.createElement('i');
        sample.className = 'finish-sample';
        sample.setAttribute('aria-hidden', 'true');
        const [body, accent, dark] = [palette.body, palette.accent, palette.dark].map(color => '#' + color.toString(16).padStart(6, '0'));
        sample.style.background = `linear-gradient(115deg, ${body} 50%, ${accent} 50% 72%, ${dark} 72%)`;
        name.append(sample);
      }
      const tag = document.createElement('em');
      tag.className = 'challenge-tag';
      tag.textContent = entry.tag;
      const text = document.createElement('span');
      text.textContent = entry.text;
      const status = document.createElement('small');
      status.textContent = [entry.progress(ctx()), done ? cfg.done : null, pinned ? cfg.pinned : cfg.pin].filter(Boolean).join(' · ');
      const meter = document.createElement('i');
      meter.className = 'challenge-meter';
      meter.setAttribute('aria-hidden', 'true');
      meter.style.setProperty('--progress', Math.min(100, done ? 100 : entry.fraction(ctx()) * 100) + '%');
      row.append(name, tag, text, status, meter);
      row.addEventListener('click', () => {
        const result = pins.toggle(entry.id);
        const index = buttons().indexOf(row);
        fillList();
        fillHeader(result === null ? cfg.full(cfg.maxPins) : null);
        focus = index;
        buttons()[focus]?.focus();
      });
      list.append(row);
    }
  }

  for (const category of catalog) {
    const heading = document.createElement('h2');
    heading.textContent = category.label;
    groupList.append(heading);
    const groups = document.createElement('div');
    groups.className = 'locker-guns';
    for (const group of category.groups) {
      const row = document.createElement('button');
      row.type = 'button'; row.className = 'menu-btn locker-gun';
      row.setAttribute('data-group', group.id);
      row.textContent = group.label;
      const count = document.createElement('small');
      row.append(count);
      updateCounts.push(() => {
        const completed = group.entries.filter(entry => entry.done(ctx())).length;
        count.textContent = `${completed} / ${group.entries.length}`;
      });
      row.addEventListener('click', () => {
        selected = group;
        details.scrollTop = 0;
        for (const button of groupList.querySelectorAll('[data-group]')) button.setAttribute('aria-pressed', String(button === row));
        fillList();
      });
      groups.append(row);
    }
    groupList.append(groups);
  }
  back.addEventListener('click', () => onBack());

  const at = (): number => {
    const active = buttons().findIndex((button) => button === document.activeElement);
    return active >= 0 ? active : focus;
  };
  function move(step: number): void {
    const all = buttons();
    focusAt((at() + step + all.length) % all.length);
  }
  // LB / RB: the previous / next group, picked (its challenges listed), the cursor on it.
  function nextGroup(dir: number): void {
    const rows = [...groupList.querySelectorAll<HTMLButtonElement>('[data-group]')];
    const here = rows.findIndex((row) => row.dataset.group === selected.id);
    const row = rows[(Math.max(0, here) + dir + rows.length) % rows.length];
    row?.click();
    if (row) focusAt(buttons().indexOf(row));
  }
  function focusAt(index: number): void {
    const all = buttons();
    focus = index;
    all.forEach((row, i) => row.classList.toggle('focused', i === focus));
    all[focus].focus();
    all[focus].scrollIntoView?.({ block: 'nearest' });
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
      document.addEventListener('keydown', onKey);
      for (const button of groupList.querySelectorAll<HTMLButtonElement>('[data-group]')) button.setAttribute('aria-pressed', String(button.dataset.group === selected.id));
      for (const updateCount of updateCounts) updateCount();
      fillHeader();
      fillList();
      focus = buttons().findIndex(button => button.dataset.group === selected.id);
      buttons()[focus]?.focus();
    },
    close() {
      if (!open) return;
      open = false;
      document.removeEventListener('keydown', onKey);
      element.classList.add('hidden');
    },
    render() {},
    // Controller (ui/menuFocus.ts padBook): move between groups and challenges, LB / RB the previous / next group, A pins.
    padNav(input) {
      if (!open) return;
      padBook(input, { list: buttons, at, focusAt, back: onBack, tab: nextGroup, scrollHost: details.scrollHeight > details.clientHeight ? details : element });
    },
  };
}
