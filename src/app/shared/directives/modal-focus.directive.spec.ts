import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Component, PLATFORM_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalFocusDirective } from './modal-focus.directive';

@Component({
  template: `
    <button class="opener-btn" (click)="open.set(true)">Open</button>
    @if (open()) {
      <div class="host-panel" appModalFocus (escape)="onEscape()">
        <h2 class="heading" tabindex="-1">Title</h2>
        <button class="first-btn">First</button>
        <input class="middle-input" />
        <button class="last-btn">Last</button>
      </div>
    }
  `,
  imports: [ModalFocusDirective],
})
class TestHost {
  readonly open = signal(false);
  escapeCount = 0;
  onEscape(): void {
    this.escapeCount++;
  }
}

@Component({
  template: `
    <div class="host-panel" appModalFocus>
      <input class="autofocus-input" />
      <button class="autofocus-btn">Focus me</button>
    </div>
  `,
  imports: [ModalFocusDirective],
})
class AutofocusHost {}

@Component({
  template: `
    <div class="host-panel" appModalFocus>
      <input type="radio" name="size" class="small" />
      <input type="radio" name="size" class="medium" [checked]="mediumChosen()" />
      <input type="radio" name="size" class="large" />
      <button class="last-btn">Last</button>
    </div>
  `,
  imports: [ModalFocusDirective],
})
class RadioHost {
  readonly mediumChosen = signal(true);
}

describe('ModalFocusDirective', () => {
  let fixture: ComponentFixture<TestHost>;
  let host: TestHost;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [TestHost] }).compileComponents();
    fixture = TestBed.createComponent(TestHost);
    host = fixture.componentInstance;
    document.body.style.overflow = '';
  });

  it('creates without a panel present', () => {
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.host-panel')).toBeNull();
  });

  it('focuses the first focusable element when no [autofocus] is present', () => {
    host.open.set(true);
    fixture.detectChanges();

    const firstBtn = fixture.nativeElement.querySelector('.first-btn');
    expect(document.activeElement).toBe(firstBtn);
  });

  it('returns focus to the element that was focused before the panel opened', () => {
    fixture.detectChanges();
    const opener: HTMLButtonElement = fixture.nativeElement.querySelector('.opener-btn');
    opener.focus();
    expect(document.activeElement).toBe(opener);

    host.open.set(true);
    fixture.detectChanges();
    expect(document.activeElement).not.toBe(opener);

    host.open.set(false);
    fixture.detectChanges();
    expect(document.activeElement).toBe(opener);
  });

  it('locks body scroll while open and restores it on destroy', () => {
    expect(document.body.style.overflow).toBe('');

    host.open.set(true);
    fixture.detectChanges();
    expect(document.body.style.overflow).toBe('hidden');

    host.open.set(false);
    fixture.detectChanges();
    expect(document.body.style.overflow).toBe('');
  });

  it('restores a pre-existing body overflow value on destroy instead of clobbering it', () => {
    document.body.style.overflow = 'scroll';

    host.open.set(true);
    fixture.detectChanges();
    expect(document.body.style.overflow).toBe('hidden');

    host.open.set(false);
    fixture.detectChanges();
    expect(document.body.style.overflow).toBe('scroll');

    document.body.style.overflow = '';
  });

  it('emits escape on the Escape key', () => {
    host.open.set(true);
    fixture.detectChanges();

    const panel: HTMLElement = fixture.nativeElement.querySelector('.host-panel');
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    panel.dispatchEvent(escape);
    expect(escape.defaultPrevented).toBe(true);

    expect(host.escapeCount).toBe(1);
  });

  it('does not emit escape on other keys', () => {
    host.open.set(true);
    fixture.detectChanges();

    const panel: HTMLElement = fixture.nativeElement.querySelector('.host-panel');
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(host.escapeCount).toBe(0);
  });

  it('wraps Tab from the last focusable element back to the first', () => {
    host.open.set(true);
    fixture.detectChanges();

    const panel: HTMLElement = fixture.nativeElement.querySelector('.host-panel');
    const lastBtn: HTMLButtonElement = fixture.nativeElement.querySelector('.last-btn');
    const firstBtn: HTMLButtonElement = fixture.nativeElement.querySelector('.first-btn');
    lastBtn.focus();

    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    panel.dispatchEvent(event);

    expect(document.activeElement).toBe(firstBtn);
  });

  it('wraps Shift+Tab from the first focusable element back to the last', () => {
    host.open.set(true);
    fixture.detectChanges();

    const panel: HTMLElement = fixture.nativeElement.querySelector('.host-panel');
    const lastBtn: HTMLButtonElement = fixture.nativeElement.querySelector('.last-btn');
    const firstBtn: HTMLButtonElement = fixture.nativeElement.querySelector('.first-btn');
    firstBtn.focus();

    const event = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    panel.dispatchEvent(event);

    expect(document.activeElement).toBe(lastBtn);
  });

  /**
   * A dialog that focuses a heading to announce a step (as the rest modal does) puts focus on an
   * element that is in no tab stop. The trap used to ignore those, so one Shift+Tab walked out of
   * the dialog and onto the page behind the backdrop.
   */
  it('wraps Shift+Tab to the last element when focus is on a tabindex="-1" element', () => {
    host.open.set(true);
    fixture.detectChanges();
    const panel: HTMLElement = fixture.nativeElement.querySelector('.host-panel');
    const heading: HTMLElement = fixture.nativeElement.querySelector('.heading');
    heading.focus();

    panel.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }),
    );

    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.last-btn'));
  });

  it('sends Tab from a tabindex="-1" element to the first tab stop', () => {
    host.open.set(true);
    fixture.detectChanges();
    const panel: HTMLElement = fixture.nativeElement.querySelector('.host-panel');
    const heading: HTMLElement = fixture.nativeElement.querySelector('.heading');
    heading.focus();

    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));

    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.first-btn'));
  });

  it('does not move focus on Tab from a middle element', () => {
    host.open.set(true);
    fixture.detectChanges();

    const panel: HTMLElement = fixture.nativeElement.querySelector('.host-panel');
    const middleInput: HTMLInputElement = fixture.nativeElement.querySelector('.middle-input');
    middleInput.focus();

    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    panel.dispatchEvent(event);

    expect(document.activeElement).toBe(middleInput);
  });

  it('hears Escape and keeps Tab after the focus has dropped to the page behind', () => {
    host.open.set(true);
    fixture.detectChanges();
    (document.activeElement as HTMLElement).blur();

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.body.dispatchEvent(tab);

    expect(host.escapeCount).toBe(1);
    expect(tab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.first-btn'));
  });

  it.each([
    ['a held key', { repeat: true }],
    ['a key that belongs to an input method', { isComposing: true }],
  ])('stays open on %s', (_, how) => {
    host.open.set(true);
    fixture.detectChanges();

    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...how }));

    expect(host.escapeCount).toBe(0);
  });

  it('takes Escape before a handler on anything around it', () => {
    host.open.set(true);
    fixture.detectChanges();
    const around = vi.fn((event: Event) => event.defaultPrevented);
    fixture.nativeElement.addEventListener('keydown', around);

    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

    expect(around).toHaveReturnedWith(true);
    expect(host.escapeCount).toBe(1);
  });

  it('does nothing on the server platform', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [TestHost],
      providers: [{ provide: PLATFORM_ID, useValue: 'server' }],
    });
    const serverFixture = TestBed.createComponent(TestHost);
    const serverHost = serverFixture.componentInstance;

    expect(() => {
      serverHost.open.set(true);
      serverFixture.detectChanges();
      serverHost.open.set(false);
      serverFixture.detectChanges();
    }).not.toThrow();
  });
});

describe('ModalFocusDirective with [autofocus]', () => {
  it('focuses the [autofocus] element instead of the first focusable one', async () => {
    await TestBed.configureTestingModule({ imports: [AutofocusHost] }).compileComponents();
    const fixture = TestBed.createComponent(AutofocusHost);
    // Set imperatively rather than in the template: a literal `autofocus` attribute trips the
    // no-autofocus lint rule, and this test exists precisely to prove the directive respects one
    // when a consumer sets it deliberately (e.g. via a Renderer2 call), not to model good markup.
    const autofocusBtn = fixture.nativeElement.querySelector('.autofocus-btn') as HTMLElement;
    autofocusBtn.setAttribute('autofocus', '');
    fixture.detectChanges();

    expect(document.activeElement).toBe(autofocusBtn);
  });
});

describe('ModalFocusDirective with two dialogs open', () => {
  it('leaves both keys to the one opened last', () => {
    const lower = TestBed.createComponent(TestHost);
    const upper = TestBed.createComponent(TestHost);
    for (const each of [lower, upper]) {
      each.componentInstance.open.set(true);
      each.detectChanges();
    }
    (document.activeElement as HTMLElement).blur();

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));

    expect([lower.componentInstance.escapeCount, upper.componentInstance.escapeCount]).toEqual([0, 1]);
    expect(document.activeElement).toBe(upper.nativeElement.querySelector('.first-btn'));

    // In the middle of the upper one, the lower one leaves Tab to the browser too.
    const middle: HTMLElement = upper.nativeElement.querySelector('.middle-input');
    middle.focus();
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    middle.dispatchEvent(tab);

    expect(tab.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(middle);
  });
});

describe('ModalFocusDirective with a radio group', () => {
  function open(mediumChosen = true): HTMLElement {
    const fixture = TestBed.createComponent(RadioHost);
    fixture.componentInstance.mediumChosen.set(mediumChosen);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('.host-panel');
  }

  function pressTab(panel: HTMLElement, shiftKey = false): void {
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true }));
  }

  it('focuses the chosen radio on open, not the first one', () => {
    const panel = open();

    expect(document.activeElement).toBe(panel.querySelector('.medium'));
  });

  it('focuses the first radio on open when none is chosen', () => {
    const panel = open(false);

    expect(document.activeElement).toBe(panel.querySelector('.small'));
  });

  it('wraps Shift+Tab from the chosen radio to the last element', () => {
    const panel = open();
    panel.querySelector<HTMLElement>('.medium')!.focus();

    pressTab(panel, true);

    expect(document.activeElement).toBe(panel.querySelector('.last-btn'));
  });

  it('wraps Tab from the last element to the chosen radio', () => {
    const panel = open();
    panel.querySelector<HTMLElement>('.last-btn')!.focus();

    pressTab(panel);

    expect(document.activeElement).toBe(panel.querySelector('.medium'));
  });
});
