import {
  Directive,
  ElementRef,
  OnInit,
  AfterViewInit,
  OnDestroy,
  PLATFORM_ID,
  inject,
  output,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { EscapeStack } from '../services/escape-stack.service';

const FOCUSABLE_SELECTORS =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** The browser gives a radio group one tab stop: its checked radio, or any of them while none is. */
function isTabStop(element: HTMLElement, _index: number, focusable: HTMLElement[]): boolean {
  if (!isRadio(element) || element.checked) return true;
  return !focusable.some(other => isRadio(other) && other.checked && other.name === element.name);
}

function isRadio(element: HTMLElement): element is HTMLInputElement {
  return element instanceof HTMLInputElement && element.type === 'radio';
}

/**
 * Standard modal dialog focus behavior: traps Tab within the host, focuses the first
 * `[autofocus]` element (or the first tab stop) on init, returns focus to whatever was
 * focused before the modal opened on destroy, locks body scroll, and emits `escape` on Escape
 * for the host to decide what closing means (e.g. skip while a submit is in flight).
 *
 * Applied directly to the dialog's `role="dialog"` element. A click on the dialog's text, or a button that
 * disables itself, moves the focus to the page behind, so it also hears both keys from there: Tab on the
 * document, and Escape through the {@link EscapeStack}. With the focus inside, it takes Escape on the
 * element, before a handler on anything around the dialog can. With several dialogs open, only the last
 * one answers from outside.
 */
@Directive({
  selector: '[appModalFocus]',
  host: {
    '(keydown)': 'onKeyInside($event)',
    '(document:keydown)': 'onKeydown($event)',
  },
})
export class ModalFocusDirective implements OnInit, AfterViewInit, OnDestroy {
  private readonly hostEl: HTMLElement = inject(ElementRef<HTMLElement>).nativeElement;
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly escapeStack = inject(EscapeStack);

  readonly escape = output<void>();

  private readonly onEscape = () => this.escape.emit();
  private removeFromStack?: () => void;

  private openerElement: HTMLElement | null = null;
  private previousBodyOverflow: string | null = null;

  ngOnInit(): void {
    if (!this.isBrowser) return;
    this.openerElement = document.activeElement as HTMLElement;
    this.previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    this.removeFromStack = this.escapeStack.addDialog(this.onEscape);
  }

  ngAfterViewInit(): void {
    if (!this.isBrowser) return;
    this.focusInitialElement();
  }

  ngOnDestroy(): void {
    if (!this.isBrowser) return;
    this.removeFromStack?.();
    document.body.style.overflow = this.previousBodyOverflow ?? '';
    this.openerElement?.focus();
  }

  onKeyInside(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || event.defaultPrevented || event.repeat || event.isComposing) return;
    event.preventDefault();
    this.escape.emit();
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab' || this.escapeStack.isCovered(this.onEscape)) return;
    this.trapTab(event);
  }

  private focusInitialElement(): void {
    const target = this.hostEl.querySelector<HTMLElement>('[autofocus]') ?? this.tabStops()[0];
    target?.focus();
  }

  private tabStops(): HTMLElement[] {
    return Array.from(this.hostEl.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTORS)).filter(isTabStop);
  }

  /**
   * Wraps Tab at both ends of the dialog.
   *
   * The active element is not always one of the tab stops: a dialog may focus a heading or another
   * `tabindex="-1"` element to announce a step, and the browser drops focus to `<body>` when the
   * control that had it disables itself mid-interaction. Both cases used to fall through this
   * check and let the very next Tab walk out of the dialog and into the page behind the backdrop --
   * with `aria-modal="true"` set, onto content assistive technology treats as hidden. Anything not
   * in the list is therefore steered back to the near end rather than ignored.
   */
  private trapTab(event: KeyboardEvent): void {
    const tabStops = this.tabStops();
    // Every button may be disabled while an answer is awaited.
    if (tabStops.length === 0) {
      event.preventDefault();
      return;
    }
    const first = tabStops[0];
    const last = tabStops[tabStops.length - 1];
    const active = document.activeElement;
    const atBoundary = event.shiftKey ? active === first : active === last;

    if (!atBoundary && tabStops.includes(active as HTMLElement)) return;

    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}
