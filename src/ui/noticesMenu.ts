import { createModal } from './modal.ts';
import { createBirthCertificate } from './birthCertificate.ts';
import type { BirthCertificateFields } from './birthCertificate.ts';
import { menuNav, scrollPage, TICK } from './menuFocus.ts';
import { hintHtml } from './glyphs.ts';
import type { NoticeCertificate, NoticeHistory } from './noticeHistory.ts';
import type { MenuNavInput } from '../core/menuNav.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string | null = null, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export interface NoticesMenu {
  readonly isOpen: boolean;
  open(): void;
  close(): void;
  padNav(input: MenuNavInput): void;
}

function certificateFields(fields: NoticeCertificate): BirthCertificateFields {
  const text = (value: unknown): string => (typeof value === 'string' ? value : String(value ?? ''));
  const number = (value: unknown): number => (typeof value === 'number' ? value : Number(value) || 0);
  return {
    name: text(fields.name),
    gunName: text(fields.gunName),
    combo: text(fields.combo),
    stuffing: text(fields.stuffing),
    heart: text(fields.heart),
    quality: text(fields.quality),
    kills: number(fields.kills),
    round: number(fields.round),
    remark: text(fields.remark),
    ...(typeof fields.note === 'string' ? { note: fields.note } : {}),
  };
}

export function createNoticesMenu(history: NoticeHistory): NoticesMenu {
  const root = el('div', 'settings hidden');
  const card = el('div', 'settings-card notices-card');
  const content = el('div', 'notices-content');
  content.tabIndex = 0;
  content.setAttribute('aria-label', 'Recent PA messages and certificates, newest first');
  const footer = el('div', 'settings-footer');
  const back = el('button', 'play', 'Back');
  back.type = 'button';
  const hint = el('span', 'settings-hint');
  hint.setAttribute('data-hint', 'notices'); // (ui/glyphs.ts: the buttons of the device used last)
  hint.innerHTML = hintHtml('notices');
  footer.append(hint, back);
  card.append(el('h2', 'settings-title', 'Notices & certificates'), content, footer);
  root.append(card);
  root.setAttribute('aria-label', 'Notices and certificates');
  document.body.append(root);
  const modal = createModal(root, () => modal.close());
  back.addEventListener('click', () => modal.close());

  return {
    get isOpen() { return !root.classList.contains('hidden'); },
    open() {
      const { messages, certificates } = history.snapshot();
      content.replaceChildren();
      if (!messages.length && !certificates.length) content.append(el('p', 'notices-empty', 'Nothing filed this shift yet. PA messages and Build-A-Blaster certificates will appear here.'));
      if (certificates.length) {
        content.append(el('h3', 'notices-heading', 'Birth certificates'));
        for (const fields of certificates) {
          const certificate = createBirthCertificate({ autoHide: false });
          certificate.show(certificateFields(fields));
          content.append(certificate.element);
        }
      }
      if (messages.length) {
        content.append(el('h3', 'notices-heading', 'Public address'));
        for (const message of messages) {
          const entry = el('article', 'notice-entry');
          entry.append(el('h4', null, message.kicker), el('p', null, message.text));
          content.append(entry);
        }
      }
      content.scrollTop = 0;
      modal.open();
    },
    close: () => modal.close(),
    // Controller (core/menuNav.ts, the ui* actions): A / B / Start close; up / down page, the right stick or a trigger scrolls.
    padNav(input) {
      const nav = menuNav.read(input, TICK);
      if (nav.confirm || nav.back || nav.start) return modal.close();
      if (nav.y) scrollPage(content, nav.y * content.clientHeight * .6);
      scrollPage(content, nav.scroll);
    },
  };
}
