/** Widths of a Journal: on a phone one thing at a time, on a laptop the list beside it. */
export const PHONE = 390;
export const LAPTOP = 1000;

/** As a screen reader has it. */
export function nameOf(element: Element): string {
  const heard = element.cloneNode(true) as Element;
  heard.querySelectorAll('[aria-hidden=true]').forEach(hidden => hidden.remove());
  return (element.getAttribute('aria-label') ?? heard.textContent!).replace(/\s+/g, ' ').trim();
}

/** The button with this name, or else the only one whose name contains it. */
export function button(name: string, within: ParentNode = document): HTMLElement {
  const found = findButtons(name, within);
  if (found.length !== 1) throw new Error(`${found.length || 'No'} buttons for “${name}”: ${found.map(nameOf).join(' | ')}`);
  return found[0];
}

export function hasButton(name: string, within?: ParentNode): boolean {
  return findButtons(name, within).length > 0;
}

function findButtons(name: string, within: ParentNode = document): HTMLElement[] {
  const all = Array.from(within.querySelectorAll<HTMLElement>('button'));
  const exact = all.filter(element => nameOf(element) === name);
  return exact.length > 0 ? exact : all.filter(element => nameOf(element).includes(name));
}
