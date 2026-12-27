import { isPlatformBrowser } from '@angular/common';
import { PLATFORM_ID, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent } from 'rxjs';

import { AuthService } from '../../../core/services/auth.service';

/**
 * What was typed in the Journal and not saved, as text on the device: it outlives a closed tab, a lost session and
 * signing out. Each piece belongs to one user and one campaign, so nobody else is shown it. All tabs see the same.
 *
 * What the device can't keep lives as long as the app is open, and the browser asks before it closes. So create it
 * in a service that lives as long.
 */
export class KeptOnDevice {
  private readonly authService = inject(AuthService);
  /** What the device couldn't keep, by key. */
  private readonly unkept = signal<ReadonlyMap<string, string>>(new Map());
  /** Goes up with each change to what is stored, which is no signal itself. */
  private readonly changes = signal(0);

  /** @param name begins the keys, and so tells the kinds of things apart */
  constructor(private readonly name: string) {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    // Another tab has written or saved something.
    fromEvent(window, 'storage').pipe(takeUntilDestroyed()).subscribe(() => this.changes.update(n => n + 1));
    fromEvent(window, 'beforeunload').pipe(takeUntilDestroyed()).subscribe(event => {
      if (this.notKept().length > 0) event.preventDefault();
    });
  }

  key(campaignId: number, id: string): string {
    return `${this.prefix(campaignId)}${id}`;
  }

  /** All of a campaign, by key and sorted by it. Tracked like a signal. */
  of(campaignId: number): [key: string, raw: string][] {
    this.changes();
    return [...this.find(this.prefix(campaignId))].sort(([one], [other]) => (one < other ? -1 : 1));
  }

  has(key: string): boolean {
    return this.find(key).size > 0;
  }

  /** @returns whether the device kept it. Storage can be full or blocked, and what is nobody's would be everybody's. */
  write(key: string, raw: string): boolean {
    const isKept = !key.startsWith(`${this.name}:undefined:`) && keepOnDevice(key, raw);
    this.setUnkept(key, isKept ? null : raw);
    this.changes.update(n => n + 1);
    return isKept;
  }

  remove(key: string): void {
    this.setUnkept(key, null);
    try {
      localStorage.removeItem(key);
    } catch {
      // Blocked storage holds nothing either.
    }
    this.changes.update(n => n + 1);
  }

  /** What would be lost with this tab. */
  notKept(): [key: string, raw: string][] {
    return [...this.unkept()].filter(([key]) => key.startsWith(this.prefix()));
  }

  private prefix(campaignId?: number): string {
    return `${this.name}:${this.authService.user()?.id}:${campaignId === undefined ? '' : `${campaignId}:`}`;
  }

  private find(prefix: string): Map<string, string> {
    return new Map([...keptOnDevice(prefix), ...[...this.unkept()].filter(([key]) => key.startsWith(prefix))]);
  }

  private setUnkept(key: string, raw: string | null): void {
    this.unkept.update(before => {
      const texts = new Map(before);
      if (raw === null) texts.delete(key);
      else texts.set(key, raw);
      return texts;
    });
  }
}

/** Sorted by when it was made. */
export function newKey(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function keepOnDevice(key: string, raw: string): boolean {
  try {
    localStorage.setItem(key, raw);
    return true;
  } catch {
    return false;
  }
}

function keptOnDevice(prefix: string): [string, string][] {
  try {
    return Object.keys(localStorage).filter(key => key.startsWith(prefix)).map(key => [key, localStorage.getItem(key) ?? '']);
  } catch {
    return [];
  }
}
