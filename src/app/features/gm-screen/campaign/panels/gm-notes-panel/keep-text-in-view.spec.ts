import { ChangeDetectionStrategy, Component, ElementRef, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ResizeObserverStubHandle, installResizeObserverStub } from '../../../../../shared/testing/resize-observer.stub';
import { keepTextInView } from './keep-text-in-view';

@Component({ template: '<textarea #input></textarea>', changeDetection: ChangeDetectionStrategy.OnPush })
class Host {
  private readonly input = viewChild<ElementRef<HTMLTextAreaElement>>('input');

  constructor() {
    keepTextInView(this.input);
  }
}

/** The browser lays nothing out here, so in this spec a text at half the width is twice as tall. */
describe('keepTextInView', () => {
  let observers: ResizeObserverStubHandle;
  let fixture: ComponentFixture<Host>;
  let textarea: HTMLTextAreaElement;
  let width = 800;
  const VIEW = 300;
  const scale = (element: HTMLElement) => 800 / parseFloat(element.closest('div[style*="width"]')!.getAttribute('style')!.match(/width: ([\d.]+)px/)![1]);

  function scrollTo(top: number): void {
    textarea.scrollTop = top;
    textarea.dispatchEvent(new Event('scroll'));
  }
  function resizeTo(newWidth: number): void {
    width = newWidth;
    observers.triggerAll();
  }

  beforeEach(() => {
    observers = installResizeObserverStub();
    width = 800;
    vi.spyOn(HTMLTextAreaElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ width }) as DOMRect);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(VIEW);
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      return this.previousSibling!.textContent!.length * scale(this);
    });
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return 1000 * scale(this.parentElement!);
    });
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    textarea = fixture.nativeElement.querySelector('textarea');
    textarea.value = 'x'.repeat(1000);
  });

  afterEach(() => {
    observers.restore();
    vi.restoreAllMocks();
  });

  it('keeps the line with the cursor where it is on screen', () => {
    textarea.setSelectionRange(500, 500);
    scrollTo(400);
    resizeTo(400);
    // The line went from 500 to 1000, and is still 100 below the top of the view.
    expect(textarea.scrollTop).toBe(900);

    resizeTo(800);
    expect(textarea.scrollTop).toBe(400);
  });

  it('keeps about the same text in view if the cursor is somewhere else', () => {
    textarea.setSelectionRange(0, 0);
    scrollTo(600);
    resizeTo(400);

    expect(textarea.scrollTop).toBe(1200);
  });

  it('does nothing while the text box is not displayed', () => {
    scrollTo(400);
    resizeTo(0);

    expect(textarea.scrollTop).toBe(400);
  });

  it('leaves no copy of the text behind', () => {
    resizeTo(400);

    expect(fixture.nativeElement.children.length).toBe(1);
  });
});
