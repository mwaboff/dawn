import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InteractivityChecker } from '@angular/cdk/a11y';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { EscapeStack } from '../../services/escape-stack.service';
import { Popover } from './popover';

@Component({
  imports: [Popover],
  template: `
    <button id="opener" #opener (click)="open.set(!open())">Open</button>
    <input id="elsewhere" />
    @if (open()) {
      <app-popover title="Third Toll" [origin]="opener" [closeOnOutsideClick]="closeOnOutsideClick()" [coversPage]="coversPage()" [canStandBeside]="canStandBeside()" [roomAbove]="roomAbove()" (closed)="open.set(false)">
        @if (withControls()) {
          <button id="first">Tick</button>
        }
      </app-popover>
    }
  `,
})
class Host {
  readonly open = signal(false);
  readonly closeOnOutsideClick = signal(true);
  readonly coversPage = signal(false);
  readonly roomAbove = signal(0);
  readonly canStandBeside = signal(false);
  readonly withControls = signal(true);
}

describe('Popover', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;

  const element = (id: string) => document.getElementById(id) as HTMLElement;
  const panel = () => document.querySelector<HTMLElement>('.popover');

  async function open(): Promise<void> {
    element('opener').focus();
    element('opener').click();
    await fixture.whenStable();
  }

  async function clickOn(target: HTMLElement): Promise<void> {
    target.click();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    document.body.appendChild(fixture.nativeElement);
    fixture.autoDetectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fixture.destroy();
    fixture.nativeElement.remove();
  });

  it('is a dialog with its title as its name', async () => {
    await open();

    const labelledBy = panel()?.getAttribute('aria-labelledby') ?? '';
    expect(panel()?.getAttribute('role')).toBe('dialog');
    expect(document.getElementById(labelledBy)?.textContent).toBe('Third Toll');
  });

  it('moves the focus to its first control', async () => {
    // Without a layout, nothing here has a size and so nothing counts as visible.
    vi.spyOn(TestBed.inject(InteractivityChecker), 'isVisible').mockReturnValue(true);

    await open();

    expect(document.activeElement?.id).toBe('first');
  });

  it('takes the focus itself when there is nothing to use in it', async () => {
    host.withControls.set(false);
    await open();

    expect(document.activeElement).toBe(panel());
  });

  it('closes with Escape and gives the focus back', async () => {
    await open();

    element('first').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await fixture.whenStable();

    expect(panel()).toBeNull();
    expect(document.activeElement?.id).toBe('opener');
  });

  it('leaves an Escape alone that a dialog in front of it has used', async () => {
    await open();
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    escape.preventDefault();

    element('first').dispatchEvent(escape);
    await fixture.whenStable();

    expect(panel()).toBeTruthy();
  });

  it('leaves Escape to what was opened after it', async () => {
    await open();
    const later = vi.fn();
    TestBed.inject(EscapeStack).add(later);

    element('first').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await fixture.whenStable();

    expect(later).toHaveBeenCalledOnce();
    expect(panel()).toBeTruthy();
  });

  it('keeps its scroll place when the overlay measures again as the page scrolls', async () => {
    await open();
    const body = document.querySelector<HTMLElement>('.popover__body')!;
    body.scrollTop = 40;
    body.dispatchEvent(new Event('scroll'));
    // What the overlay does to it, without telling.
    body.scrollTop = 0;

    document.dispatchEvent(new Event('scroll'));

    expect(body.scrollTop).toBe(40);
  });

  it('closes with its Close button', async () => {
    await open();

    await clickOn(document.querySelector<HTMLElement>('.popover__close')!);

    expect(panel()).toBeNull();
  });

  it('closes on a click elsewhere and leaves the focus where the user put it', async () => {
    await open();

    element('elsewhere').focus();
    await clickOn(element('elsewhere'));

    expect(panel()).toBeNull();
    expect(document.activeElement?.id).toBe('elsewhere');
  });

  it('leaves the Back button of a mouse to the browser', async () => {
    await open();
    element('elsewhere').dispatchEvent(new MouseEvent('auxclick', { button: 3, bubbles: true }));
    await fixture.whenStable();

    expect(panel()).not.toBeNull();
  });

  it('stays open on a click elsewhere when the host says so', async () => {
    host.closeOnOutsideClick.set(false);
    await open();

    await clickOn(element('elsewhere'));

    expect(panel()).not.toBeNull();
  });

  it('closes on a tap on the dimmed page of a phone, unless the host says no', async () => {
    const shade = () => document.querySelector<HTMLElement>('.popover__shade')!;
    host.closeOnOutsideClick.set(false);
    await open();
    await clickOn(shade());
    expect(panel()).not.toBeNull();

    host.closeOnOutsideClick.set(true);
    await fixture.whenStable();
    await clickOn(shade());
    expect(panel()).toBeNull();
  });

  it('gives the focus back to its button also when that never had it', async () => {
    element('opener').click();
    await fixture.whenStable();
    await clickOn(document.querySelector<HTMLElement>('.popover__close')!);

    expect(document.activeElement?.id).toBe('opener');
  });

  it('is closed, not opened again, by a second click on its button', async () => {
    await open();

    await clickOn(element('opener'));

    expect(panel()).toBeNull();
  });

  describe('with a keyboard up', () => {
    afterEach(() => vi.unstubAllGlobals());

    async function openWithKeyboard(): Promise<void> {
      vi.stubGlobal('visualViewport', Object.assign(new EventTarget(), { scale: 1, height: innerHeight - 300, offsetTop: 0 }));
      await open();
    }

    it('knows how high that is, and how much is to stay in sight above', async () => {
      host.roomAbove.set(180);
      await openWithKeyboard();
      expect(panel()!.style.getPropertyValue('--keyboard')).toBe('300px');
      expect(panel()!.style.getPropertyValue('--room-above')).toBe('180px');
      expect(panel()!.dataset['dock']).toBeUndefined();
    });

    it('stands on it if it covers the page, on the side where its button isn’t', async () => {
      host.coversPage.set(true);
      const box = vi.spyOn(element('opener'), 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 0, 40, 40));
      await openWithKeyboard();
      expect(panel()!.dataset['dock']).toBe('right');

      await clickOn(element('opener'));
      box.mockReturnValue(new DOMRect(innerWidth - 50, 0, 40, 40));
      await open();
      expect(panel()!.dataset['dock']).toBe('left');
    });
  });

  it('can stand beside its button where it fits neither below nor above, with nothing that would move a phone’s sheet', async () => {
    host.canStandBeside.set(true);
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1000);
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.id === 'opener') return new DOMRect(300, 280, 40, 40);
      return this.matches('.cdk-overlay-pane') ? new DOMRect(0, 0, 360, 460) : new DOMRect(0, 0, 1000, 600);
    });
    await open();
    const pane = document.querySelector<HTMLElement>('.cdk-overlay-pane')!;
    expect([pane.parentElement!.style.left, pane.style.transform]).toEqual(['340px', '']);
  });

  it('is gone together with its host', async () => {
    await open();

    fixture.destroy();

    expect(panel()).toBeNull();
  });
});
