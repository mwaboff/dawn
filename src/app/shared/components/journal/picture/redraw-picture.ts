/** The server's limits for the two files, and the longest side that the browser draws. */
interface Limits {
  readonly side: number;
  readonly bytes: number;
}

/** The small writing on a large map can still be read at this size, and at 2,000 it can't. */
const LARGE: Limits = { side: 3000, bytes: 4 * 1024 * 1024 };
const SMALL: Limits = { side: 400, bytes: 200 * 1024 };

/** Tried in this order until the file is small enough. After that the picture itself gets smaller. */
const QUALITIES = [0.85, 0.7];
const SHRINK = 0.8;

/** Seen where a picture is transparent: JPEG can't be. As `--color-bg-dark`. */
const GROUND = '#1a1412';

/** The kinds of photo that phones make and most browsers can't open. They name themselves in the first bytes. */
const PHONE_PHOTO = /^ftyp(hei[cxms]|hev[cxms]|mif1|msf1)/;

/** `phonePhoto`: a HEIC file. `unreadable`: it says that it is a picture, but this browser can't open it. */
export type UnreadableReason = 'notPicture' | 'phonePhoto' | 'unreadable';

export class UnreadablePicture extends Error {
  constructor(readonly reason: UnreadableReason) {
    super(reason);
  }
}

/** The files the server takes, both JPEG. */
export interface RedrawnPicture {
  readonly large: Blob;
  readonly small: Blob;
}

/**
 * Draws a picture again. Only what this returns may leave the device, never the file itself, however small:
 * a photo can say where it was taken, and drawing leaves behind everything but what is seen.
 *
 * @throws UnreadablePicture if the browser can't open the file
 */
export async function redrawPicture(file: Blob): Promise<RedrawnPicture> {
  const url = URL.createObjectURL(file);
  try {
    const image = await open(url);
    return { large: await draw(image, LARGE), small: await draw(image, SMALL) };
  } catch {
    throw new UnreadablePicture(await reasonFor(file));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Through an `<img>`, which turns a phone's photo upright and opens whatever the browser can show. */
async function open(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

async function draw(image: HTMLImageElement, { side, bytes }: Limits): Promise<Blob> {
  const { naturalWidth, naturalHeight } = image;
  let scale = Math.min(1, side / Math.max(naturalWidth, naturalHeight));
  const canvas = document.createElement('canvas');
  try {
    for (;;) {
      canvas.width = Math.max(1, Math.round(naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(naturalHeight * scale));
      const context = canvas.getContext('2d')!;
      context.fillStyle = GROUND;
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of QUALITIES) {
        const jpeg = await toJpeg(canvas, quality);
        if (jpeg.size <= bytes) return jpeg;
      }
      scale *= SHRINK;
    }
  } finally {
    // Some phones keep the memory of a canvas for long after its last use.
    canvas.width = canvas.height = 0;
  }
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(jpeg => (jpeg ? resolve(jpeg) : reject(new Error('The canvas gave no picture'))), 'image/jpeg', quality));
}

async function reasonFor(file: Blob): Promise<UnreadableReason> {
  // A file in a cloud may not be on the device, and then not even its beginning can be read.
  const start = await file.slice(4, 12).text().catch(() => '');
  if (PHONE_PHOTO.test(start)) return 'phonePhoto';
  return file.type.startsWith('image/') ? 'unreadable' : 'notPicture';
}
