import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onPageReturn } from './page-return.utils';

describe('onPageReturn', () => {
  let hidden: boolean;
  let callback: ReturnType<typeof vi.fn<() => void>>;

  beforeEach(() => {
    hidden = false;
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
    callback = vi.fn<() => void>();
  });

  afterEach(() => vi.restoreAllMocks());

  const start = () => TestBed.runInInjectionContext(() => onPageReturn(callback));
  const blur = () => window.dispatchEvent(new Event('blur'));
  const focus = () => window.dispatchEvent(new Event('focus'));

  function setHidden(value: boolean): void {
    hidden = value;
    document.dispatchEvent(new Event('visibilitychange'));
  }

  it('calls back when the tab is shown again', () => {
    start();
    setHidden(true);
    expect(callback).not.toHaveBeenCalled();

    setHidden(false);

    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('calls back when the window gets focus again, though the tab was never hidden', () => {
    start();
    blur();
    expect(callback).not.toHaveBeenCalled();

    focus();

    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('calls back once when the tab is shown first and then gets focus', () => {
    start();
    blur();
    setHidden(true);

    setHidden(false);
    focus();

    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('waits for the tab to be shown when focus comes first', () => {
    start();
    blur();
    setHidden(true);

    focus();
    expect(callback).not.toHaveBeenCalled();
    setHidden(false);

    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('calls back for every return', () => {
    start();
    for (let i = 0; i < 2; i++) {
      blur();
      setHidden(true);
      setHidden(false);
      focus();
    }

    expect(callback).toHaveBeenCalledTimes(2);
  });

  it('ignores focus while the user never left', () => {
    start();

    focus();

    expect(callback).not.toHaveBeenCalled();
  });

  it('calls back when a page opened in a background tab is first shown', () => {
    hidden = true;
    start();

    setHidden(false);

    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('stops when its owner is destroyed', () => {
    start();
    blur();

    TestBed.resetTestingModule();
    focus();

    expect(callback).not.toHaveBeenCalled();
  });

  it('does nothing on the server', () => {
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: 'server' }] });
    start();
    blur();

    focus();

    expect(callback).not.toHaveBeenCalled();
  });
});
