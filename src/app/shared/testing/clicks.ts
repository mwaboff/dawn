/** On the clock of the events made here, so that a spec doesn't have to wait between two clicks. */
let now = 0;

function click(target: Element, detail: number): void {
  const event = new MouseEvent('click', { detail, bubbles: true, cancelable: true });
  Object.defineProperty(event, 'timeStamp', { value: now });
  target.dispatchEvent(event);
}

/** One click, long after the one before it. */
export function clickOnce(target: Element): void {
  now += 1000;
  click(target, 1);
}

/** Two clicks right after each other. For a finger, some browsers call both of them the first. A slow mouse may take half a second. */
export function clickTwice(target: Element, by: 'mouse' | 'finger' = 'mouse'): void {
  clickOnce(target);
  now += by === 'mouse' ? 450 : 150;
  click(target, by === 'mouse' ? 2 : 1);
}
