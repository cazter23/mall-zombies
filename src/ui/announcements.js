import { ui } from '../config/ui.js';

export function announcementSeconds(message) {
  const words = String(message.text ?? '').trim().split(/\s+/).filter(Boolean).length;
  return Math.min(ui.announcementMaxSeconds, Math.max(ui.announcementSeconds, 1 + words / ui.announcementWordsPerSecond));
}

// One PA message at a time. Important messages preempt routine copy; a short
// bounded queue keeps same-tick introductions/pickups from overwriting each other.
// A message flagged `keep` (the closing checklist's line-opening and line-complete lines: config/closingTime.ts) is
// never lost: it does not count against the queue's size, it is never trimmed from it, and if a more important
// message cuts it off while it is showing, it goes back to the head of the queue. Messages without the flag queue,
// trim and preempt exactly as before.
// A message flagged `ifQuiet` (an area's welcome when its door is bought: config/shutters.js) never stacks: if anything
// is showing or waiting, it is dropped and push() returns false. Otherwise push() returns true.
export function createAnnouncements({ show, hide, schedule = setTimeout, cancel = clearTimeout }) {
  let current = null;
  let timer = null;
  let queue = [];
  function start(entry) {
    current = entry;
    const seconds = announcementSeconds(entry.message);
    show(entry.message, seconds);
    entry.onStart?.();
    timer = schedule(() => {
      timer = null;
      current = null;
      if (queue.length) start(queue.shift()); else hide();
    }, seconds * 1000);
  }
  return {
    push(message, hooks = null) {
      const next = { priority: 0, ...message };
      const entry = { message: next, onStart: hooks?.onStart ?? null };
      if (!current) { start(entry); return true; }
      if (next.ifQuiet) return false;
      if (next.text === current.message.text || queue.some((item) => item.message.text === next.text)) return true;
      if (next.priority > current.message.priority || (next.replace && next.priority >= current.message.priority)) {
        cancel(timer);
        if (current.message.keep) queue.unshift(current); // cut off mid-read: it is shown again afterwards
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
