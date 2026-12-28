/** On the clock of the events made here, so that a spec doesn't have to wait between two clicks. */
let now = 0;

/** Events of jsdom have the real time. This gives them that of a spec which mocks `performance.now` or uses fake timers. */
export function atSpecTime<T extends Event>(event: T): T {
  return Object.defineProperty(event, 'timeStamp', { value: performance.now() });
}

function click(target: Element, detail: number): void {
  const event = new MouseEvent('click', { detail, bubbles: true, cancelable: true });
  Object.defineProperty(event, 'timeStamp', { value: now });
  target.dispatchEvent(event);
}

/** For a spec that mocks `performance.now` with it: the time of the last click, and what was let pass since. */
export function clickTime(): number {
  return now;
}

export function passTime(ms: number): void {
  now += ms;
}

/** One click, long after the one before it. */
export function clickOnce(target: Element): void {
  now += 1000;
  click(target, 1);
}

/** Right after the click before, wherever that was. For a finger, some browsers call it a first one again. A slow mouse may take half a second. */
export function clickAgain(target: Element, by: 'mouse' | 'finger' = 'mouse'): void {
  now += by === 'mouse' ? 450 : 150;
  click(target, by === 'mouse' ? 2 : 1);
}

/** One click right now, on the clock of `clickTime`. */
export function clickNow(target: Element): void {
  click(target, 1);
}

/** Two clicks right after each other. */
export function clickTwice(target: Element, by: 'mouse' | 'finger' = 'mouse'): void {
  clickOnce(target);
  clickAgain(target, by);
}
