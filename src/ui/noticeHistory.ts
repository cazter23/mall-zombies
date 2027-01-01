import { ui } from '../config/ui.ts';

export interface NoticeMessage {
  kicker: string;
  text: string;
}

export interface NoticeMessageInput {
  kicker?: string;
  text?: string;
}

export type NoticeCertificate = Record<string, unknown>;

export interface NoticeHistorySnapshot {
  messages: NoticeMessage[];
  certificates: NoticeCertificate[];
}

export interface NoticeHistory {
  addMessage(message: NoticeMessageInput): void;
  addCertificate(fields: NoticeCertificate): void;
  snapshot: () => NoticeHistorySnapshot;
  clear(): void;
}

// Run-local paperwork. Retain queued/preempted instructions as well as messages
// that reached the intercom; pausing hides the intercom but never clears this file.
export function createNoticeHistory(): NoticeHistory {
  let messages: NoticeMessage[] = [], certificates: NoticeCertificate[] = [];
  return {
    addMessage({ kicker = 'Galleria public address', text }) {
      if (!text || messages.at(-1)?.text === text) return;
      messages.push({ kicker, text });
      messages = messages.slice(-ui.noticeHistorySize);
    },
    addCertificate(fields) {
      certificates.push({ ...fields });
      certificates = certificates.slice(-ui.certificateHistorySize);
    },
    snapshot: () => ({ messages: messages.map(m => ({ ...m })).reverse(), certificates: certificates.map(c => ({ ...c })).reverse() }),
    clear() { messages = []; certificates = []; },
  };
}
