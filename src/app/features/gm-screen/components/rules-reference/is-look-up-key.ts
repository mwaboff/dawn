const FIELD = 'input, textarea, select, [contenteditable]';

export function isInField(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(FIELD) !== null;
}

/**
 * Whether a key press asks for the rules: "/", but not while typing, and not behind a dialog that waits
 * for an answer. A window marked `data-gives-way` closes for the rules instead.
 */
export function isLookUpKey(event: KeyboardEvent): boolean {
  return event.key === '/'
    && !event.ctrlKey && !event.metaKey && !event.altKey
    && !isInField(event.target)
    && !document.querySelector('[aria-modal="true"]:not([data-gives-way])');
}
