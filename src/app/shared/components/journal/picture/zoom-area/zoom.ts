/** In px, from the top left corner of the area. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** The box that a picture is drawn in. */
export interface Area extends Size {
  /** So much of its foot lies behind something else, in px. The picture can be moved up by as much. */
  readonly covered?: number;
}

/** Where the top left corner of a picture is drawn, and how many px on screen one of its own is. */
export interface Zoom extends Point {
  readonly scale: number;
}

/** So close at least, even for a small picture. */
const CLOSEST = 4;
/** A large one until each of its own px is this many on screen, so that small writing can be read. */
const CLOSEST_PX = 2;

/** All of the picture, in the middle. */
export function wholePicture(picture: Size, area: Area): Zoom {
  return keptInside({ x: 0, y: 0, scale: wholeScale(picture, area) }, picture, area);
}

/** So wide or high beyond the area at most, for a long and narrow picture. */
const FILLS_AT_MOST = 3;

/** So close that nothing of the area stays empty. The middle of the picture is in the middle. */
export function filledWith(picture: Size, area: Area): Zoom {
  const scale = Math.min(Math.max(area.width / picture.width, area.height / picture.height), wholeScale(picture, area) * FILLS_AT_MOST);
  return keptInside({ scale, x: (area.width - picture.width * scale) / 2, y: (area.height - picture.height * scale) / 2 }, picture, area);
}

/** As close as before with the same spot in the middle, after the area has got another size. */
export function resized(zoom: Zoom, before: Size, picture: Size, area: Area): Zoom {
  const scale = Math.max(zoom.scale, wholeScale(picture, area));
  const startOf = (start: number, was: number, is: number) => is / 2 - ((was / 2 - start) / zoom.scale) * scale;
  return keptInside({ scale, x: startOf(zoom.x, before.width, area.width), y: startOf(zoom.y, before.height, area.height) }, picture, area);
}

export function isSameZoom(a: Zoom, b: Zoom): boolean {
  return a.scale === b.scale && a.x === b.x && a.y === b.y;
}

export function isSameArea(a: Area, b: Area): boolean {
  return isSameSize(a, b) && (a.covered ?? 0) === (b.covered ?? 0);
}

export function isSameSize(a: Size, b: Size): boolean {
  return a.width === b.width && a.height === b.height;
}

/** Closer by `factor`, or farther if it is below 1. What is under `at` stays there. */
export function zoomedAt(zoom: Zoom, factor: number, at: Point, picture: Size, area: Area): Zoom {
  const whole = wholeScale(picture, area);
  const scale = Math.min(Math.max(zoom.scale * factor, whole), Math.max(whole * CLOSEST, CLOSEST_PX));
  const grown = scale / zoom.scale;
  return keptInside({ scale, x: at.x - (at.x - zoom.x) * grown, y: at.y - (at.y - zoom.y) * grown }, picture, area);
}

export function moved(zoom: Zoom, by: Point, picture: Size, area: Area): Zoom {
  return keptInside({ ...zoom, x: zoom.x + by.x, y: zoom.y + by.y }, picture, area);
}

function wholeScale(picture: Size, area: Size): number {
  return Math.min(area.width / picture.width, area.height / picture.height);
}

/** No gap opens at an edge, and a side that has room to spare stays in the middle. */
function keptInside({ scale, x, y }: Zoom, picture: Size, area: Area): Zoom {
  return { scale, x: kept(x, picture.width * scale, area.width), y: kept(y, picture.height * scale, area.height, area.covered) };
}

function kept(start: number, length: number, room: number, covered = 0): number {
  const [least, most] = length <= room ? [(room - length) / 2, (room - length) / 2] : [room - length, 0];
  return Math.min(most, Math.max(least - covered, start));
}
