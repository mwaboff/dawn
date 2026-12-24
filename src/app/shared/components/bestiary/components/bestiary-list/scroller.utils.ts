/** Whether this element scrolls what is inside it. */
export function scrolls(element: Element): boolean {
  return element.scrollHeight > element.clientHeight && ['auto', 'scroll'].includes(getComputedStyle(element).overflowY);
}

/** What scrolls the rows when the list is as long as they are: a panel around it, or the page. */
export function scrollerAround(element: Element): Element {
  let around = element.parentElement;
  while (around && !scrolls(around)) around = around.parentElement;
  return around ?? document.documentElement;
}
