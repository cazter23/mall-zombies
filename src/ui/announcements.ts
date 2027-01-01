import { ui } from '../config/ui.ts';
import type { PaAnnouncement } from '../game/events.ts';

export interface AnnouncementMessage extends PaAnnouncement {
  priority: number;
}

export interface AnnouncementHooks {
  onStart?: (() => void) | null;
}

export interface AnnouncementsOptions {
  show: (message: AnnouncementMessage, seconds: number) => void;
  hide: () => void;
  schedule?: (fn: () => void, milliseconds: number) => ReturnType<typeof setTimeout>;
  cancel?: (timer: ReturnType<typeof setTimeout>) => void;
}

interface AnnouncementEntry {
  message: AnnouncementMessage;
  onStart: (() => void) | null;
}

export interface AnnouncementsController {
  push(message: PaAnnouncement, hooks?: AnnouncementHooks | null): boolean;
  clear(): void;
}

export function announcementSeconds(message: { text?: string | null }): number {
  const words = String(message.text ?? '').trim().split(/\s+/).filter(Boolean).length;
  return Math.min(ui.announcementMaxSeconds, Math.max(ui.announcementSeconds, 1 + words / ui.announcementWordsPerSecond));
}

// One PA message at a time. Important messages preempt routine copy; a short
// bounded queue keeps same-tick introductions/pickups from overwriting each other.
// A message flagged `keep` (the closing checklist's line-opening and line-complete lines: config/closingTime.ts) is
// never lost: it does not count against the queue's size, it is never trimmed from it, and if a more important
// message cuts it off while it is showing, it goes back to the head of the queue. Messages without the flag queue,
// trim and preempt exactly as before.
// A message flagged `ifQuiet` (an area's welcome when its door is bought: config/shutters.ts) never stacks: if anything
// is showing or waiting, it is dropped and push() returns false. Otherwise push() returns true.
export function createAnnouncements({ show, hide, schedule = setTimeout, cancel = clearTimeout }: AnnouncementsOptions): AnnouncementsController {
  let current: AnnouncementEntry | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let queue: AnnouncementEntry[] = [];
  function start(entry: AnnouncementEntry): void {
    current = entry;
    const seconds = announcementSeconds(entry.message);
    show(entry.message, seconds);
    entry.onStart?.();
    timer = schedule(() => {
      timer = null;
      current = null;
      if (queue.length) {
        const next = queue.shift();
        if (next) start(next);
      } else hide();
    }, seconds * 1000);
  }
  return {
    push(message, hooks = null) {
      const next: AnnouncementMessage = { ...message, priority: message.priority ?? 0 };
      const entry: AnnouncementEntry = { message: next, onStart: hooks?.onStart ?? null };
      const showing = current;
      if (!showing) { start(entry); return true; }
      if (next.ifQuiet) return false;
      if (next.text === showing.message.text || queue.some((item) => item.message.text === next.text)) return true;
      if (next.priority > showing.message.priority || (next.replace && next.priority >= showing.message.priority)) {
        if (timer !== null) cancel(timer);
        if (showing.message.keep) queue.unshift(showing); // cut off mid-read: it is shown again afterwards
        if (next.replace) queue = queue.filter((item) => item.message.keep || item.message.priority > next.priority);
        start(entry);
        return true;
      }
      queue.push(entry);
      queue.sort((a, b) => b.message.priority - a.message.priority);
      let room = ui.announcementQueueSize; // (for the messages that are not kept)
      queue = queue.filter((item) => item.message.keep || room-- > 0);
      return true;
    },
    clear() {
      if (timer !== null) cancel(timer);
      timer = null; current = null; queue = [];
      hide();
    },
  };
}
