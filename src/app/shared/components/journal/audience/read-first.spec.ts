import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { readFirst } from './read-first';

@Component({ template: '' })
class Host {
  readonly message = signal<string | null>(null);
  readonly hasToRead = readFirst(this.message);
}

describe('readFirst', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lets nothing through until the message was there for a second, and again after each other one', async () => {
    let now = 5000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const { message, hasToRead } = fixture.componentInstance;
    expect(hasToRead({ timeStamp: 5000 })).toBe(false);

    message.set('Everyone can see it');
    // Not drawn yet, so nobody can have read it.
    expect(hasToRead({ timeStamp: 9000 })).toBe(true);
    now = 9000;
    await fixture.whenStable();
    expect(hasToRead({ timeStamp: 9999 })).toBe(true);
    expect(hasToRead({ timeStamp: 10_000 })).toBe(false);

    now = 20_000;
    message.set('Only Nim Ashe can see it');
    await fixture.whenStable();
    // A tap from before, which a busy phone hands over late.
    expect(hasToRead({ timeStamp: 19_000 })).toBe(true);
    expect(hasToRead({ timeStamp: 21_000 })).toBe(false);
  });
});
