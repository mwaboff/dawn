import { DestroyRef, ElementRef, Signal, afterNextRender, inject } from '@angular/core';

/** How a text is laid out at some width, in px from its top. */
interface TextLayout {
  readonly cursorTop: number;
  readonly textHeight: number;
}

/**
 * Keeps the GM's place in a text box that gets wider or narrower, where the text wraps anew: the line with
 * the cursor stays where it is on screen. If the GM has scrolled away from it, about the same text stays
 * in view.
 */
export function keepTextInView(textarea: Signal<ElementRef<HTMLTextAreaElement> | undefined>): void {
  const destroyRef = inject(DestroyRef);

  afterNextRender(() => {
    const input = textarea()?.nativeElement;
    if (!input || typeof ResizeObserver === 'undefined') return;
    let width = input.getBoundingClientRect().width;
    // The browser moves the view itself when the text gets shorter, but reports that only after the resize.
    let scrollTop = input.scrollTop;
    const onScroll = () => (scrollTop = input.scrollTop);

    const observer = new ResizeObserver(() => {
      const newWidth = input.getBoundingClientRect().width;
      if (newWidth === width || newWidth === 0) return;
      const before = layOut(input, width);
      const after = layOut(input, newWidth);
      const cursorInView = before.cursorTop - scrollTop;
      const isCursorInView = cursorInView >= 0 && cursorInView < input.clientHeight;
      input.scrollTop = isCursorInView ? after.cursorTop - cursorInView : scrollTop * (after.textHeight / before.textHeight);
      width = newWidth;
      scrollTop = input.scrollTop;
    });

    input.addEventListener('scroll', onScroll, { passive: true });
    observer.observe(input);
    destroyRef.onDestroy(() => {
      observer.disconnect();
      input.removeEventListener('scroll', onScroll);
    });
  });
}

/** A text box can't tell where its cursor is, so this lays the same text out in a copy of it, out of sight. */
function layOut(input: HTMLTextAreaElement, width: number): TextLayout {
  const frame = document.createElement('div');
  frame.style.cssText = `position: absolute; visibility: hidden; width: ${width}px;`;
  const copy = document.createElement('div');
  for (const name of input.getAttributeNames()) if (name !== 'id') copy.setAttribute(name, input.getAttribute(name)!);
  copy.style.cssText = 'position: relative; height: 0; min-height: 0; white-space: pre-wrap; overflow-wrap: break-word; overflow-y: scroll;';
  const cursor = document.createElement('span');
  // Not empty, or it would not be on the line that it starts.
  cursor.textContent = '\u200b';
  copy.append(input.value.slice(0, input.selectionEnd), cursor, input.value.slice(input.selectionEnd));
  frame.append(copy);
  input.after(frame);
  const layout = { cursorTop: cursor.offsetTop, textHeight: copy.scrollHeight };
  frame.remove();
  return layout;
}
