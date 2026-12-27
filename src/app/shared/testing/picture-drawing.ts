import { vi } from 'vitest';

export interface Drawing {
  /** What the browser finds in the next file, already turned upright. Null: it can't open it. */
  image: { width: number; height: number } | null;
  /** How large a JPEG gets. */
  bytes: (width: number, height: number, quality: number) => number;
  /** What was filled and drawn, in order. */
  readonly steps: string[];
  /** Every JPEG that was made, in order. */
  readonly made: { width: number; height: number; quality: number }[];
}

/** What a JPEG that was drawn here begins with, so that a spec can tell it from the file it was made of. */
export const DRAWN = 'drawn again';

function readAsText(this: Blob): Promise<string> {
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.readAsText(this);
  });
}

/** jsdom opens and draws no pictures. Call `vi.unstubAllGlobals()` and `vi.restoreAllMocks()` afterwards. */
export function stubDrawing(): Drawing {
  Blob.prototype.text ??= readAsText;
  const drawing: Drawing = { image: { width: 1200, height: 900 }, bytes: () => 100, steps: [], made: [] };
  let urls = 0;
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => `blob:${++urls}`), revokeObjectURL: vi.fn() }));
  vi.stubGlobal('Image', class {
    src = '';
    naturalWidth = drawing.image?.width ?? 0;
    naturalHeight = drawing.image?.height ?? 0;
    decode = () => (drawing.image ? Promise.resolve() : Promise.reject(new Error('EncodingError')));
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    set fillStyle(color: string) { drawing.steps.push(color); },
    fillRect: () => drawing.steps.push('fill'),
    drawImage: () => drawing.steps.push('draw'),
  } as unknown as RenderingContext);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done, type, quality = 1) {
    const { width, height } = this;
    drawing.made.push({ width, height, quality });
    done(new Blob([DRAWN.padEnd(drawing.bytes(width, height, quality), '.')], { type }));
  });
  return drawing;
}

/** Until what was drawn is there. */
export async function drawn(): Promise<void> {
  for (let turn = 0; turn < 5; turn++) await new Promise(resolve => setTimeout(resolve));
}
