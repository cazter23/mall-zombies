// Canvas text never swaps fonts later: a sign drawn before its font arrives keeps the fallback for good.
// So the game waits for the fonts before it builds anything, up to a limit, and a failure never stops it.
// (The fonts are bundled local files, src/fonts/fonts.css, so this is quick; the limit is only a safety net.)
export interface FontFaceSetLike {
  load(font: string, text?: string): Promise<unknown>;
}

export interface FontLoadingDocument {
  readonly fonts: FontFaceSetLike;
}

export interface WaitForFontsOptions {
  canvas: readonly string[];
  sampleText: string;
  maxWaitMs: number;
}

export type FontsWaitResult = Promise<PromiseSettledResult<unknown>[] | void>;

export function waitForFonts(doc: FontLoadingDocument, { canvas, sampleText, maxWaitMs }: WaitForFontsOptions): FontsWaitResult {
  const loaded = Promise.allSettled(canvas.map((font) => doc.fonts.load(font, sampleText)));
  const limit = new Promise<void>((resolve) => setTimeout(resolve, maxWaitMs));
  return Promise.race([loaded, limit]);
}
