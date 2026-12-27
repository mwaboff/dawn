/** In px, from the top left corner of the area. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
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
export function wholePicture(picture: Size, area: Size): Zoom {
  return keptInside({ x: 0, y: 0, scale: wholeScale(picture, area) }, picture, area);
}

/** Closer by `factor`, or farther if it is below 1. What is under `at` stays there. */
export function zoomedAt(zoom: Zoom, factor: number, at: Point, picture: Size, area: Size): Zoom {
  const whole = wholeScale(picture, area);
  const scale = Math.min(Math.max(zoom.scale * factor, whole), Math.max(whole * CLOSEST, CLOSEST_PX));
  const grown = scale / zoom.scale;
  return keptInside({ scale, x: at.x - (at.x - zoom.x) * grown, y: at.y - (at.y - zoom.y) * grown }, picture, area);
}

export function moved(zoom: Zoom, by: Point, picture: Size, area: Size): Zoom {
  return keptInside({ ...zoom, x: zoom.x + by.x, y: zoom.y + by.y }, picture, area);
}

function wholeScale(picture: Size, area: Size): number {
  return Math.min(area.width / picture.width, area.height / picture.height);
}

/** No gap opens at an edge, and a side that has room to spare stays in the middle. */
function keptInside({ scale, x, y }: Zoom, picture: Size, area: Size): Zoom {
  return { scale, x: kept(x, picture.width * scale, area.width), y: kept(y, picture.height * scale, area.height) };
}

function kept(start: number, length: number, room: number): number {
  return length <= room ? (room - length) / 2 : Math.min(0, Math.max(room - length, start));
}
