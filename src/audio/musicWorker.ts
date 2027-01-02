import { renderTrack, trackById } from './mallMusic.ts';

interface MusicWorkerScope {
  onmessage: ((event: MessageEvent<{ id: string }>) => void) | null;
  postMessage(message: unknown, transfer: Transferable[]): void;
}

const workerSelf = self as unknown as MusicWorkerScope;

// Renders one Galleria FM song ({ id }) off the main thread and hands its PCM back (audio/sound.ts).
workerSelf.onmessage = ({ data }) => {
  const track = trackById(data.id);
  if (!track) throw new Error(`music: unknown track "${data.id}"`);
  const song = renderTrack(track);
  workerSelf.postMessage(song, [song.left.buffer, song.right.buffer]);
};
