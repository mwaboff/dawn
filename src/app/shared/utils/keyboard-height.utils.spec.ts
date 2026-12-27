import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { keyboardHeight } from './keyboard-height.utils';

@Component({ template: '' })
class Host {
  readonly height = keyboardHeight();
}

describe('keyboardHeight', () => {
  const show = (view: object | null) => {
    vi.stubGlobal('visualViewport', view);
    const fixture = TestBed.createComponent(Host);
    return { fixture, height: fixture.componentInstance.height };
  };

  afterEach(() => vi.unstubAllGlobals());

  it('is what the keyboard takes from the foot of the window, as long as it is up', () => {
    const view = Object.assign(new EventTarget(), { scale: 1, height: innerHeight, offsetTop: 0 });
    const { fixture, height } = show(view);
    expect(height()).toBe(0);

    view.height = innerHeight - 300;
    view.dispatchEvent(new Event('resize'));
    expect(height()).toBe(300);

    fixture.destroy();
    view.height = innerHeight;
    view.dispatchEvent(new Event('resize'));
    expect(height()).toBe(300);
  });

  it('is nothing when the user has zoomed in, or the browser cannot say', () => {
    expect(show(Object.assign(new EventTarget(), { scale: 2, height: 100, offsetTop: 0 })).height()).toBe(0);
    expect(show(null).height()).toBe(0);
  });
});
