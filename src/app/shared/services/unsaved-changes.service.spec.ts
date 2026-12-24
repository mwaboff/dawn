import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { EnvironmentInjector, createEnvironmentInjector, runInInjectionContext, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { watchChanges } from '../../core/interceptors/unsaved-changes.interceptor';
import { AuthService } from '../../core/services/auth.service';
import { ChangeKeeper, UnsavedChanges, namedByKeeper } from './unsaved-changes.service';

describe('UnsavedChanges', () => {
  const user = signal<{ id: number } | null>({ id: 1 });
  let changes: UnsavedChanges;
  let http: HttpClient;
  let server: HttpTestingController;
  let isDone: boolean;

  /** A page of its own that keeps one change. */
  function open(unsaved: string, more: Partial<ChangeKeeper> = {}) {
    const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    const page = { unsaved, isOnItsWay: false, leave: () => injector.destroy() };
    const keeper = { about: () => 'fear 7', isSaving: () => page.isOnItsWay, unsavedText: () => page.unsaved, ...more };
    runInInjectionContext(injector, () => changes.watch(keeper));
    return { ...page, page, keeper };
  }
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const saveAll = () => {
    isDone = false;
    void changes.saveAll().then(() => (isDone = true));
    return wait(0);
  };
  const post = (url: string) => http.post(url, {}).subscribe({ error: () => undefined });
  const refuse = (url: string) => server.expectOne(url).flush('no', { status: 500, statusText: 'Refused' });

  beforeEach(() => {
    vi.useFakeTimers();
    user.set({ id: 1 });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([watchChanges])), provideHttpClientTesting(),
        { provide: AuthService, useValue: { user } },
      ],
    });
    changes = TestBed.inject(UnsavedChanges);
    http = TestBed.inject(HttpClient);
    server = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    server.verify();
  });

  describe('waiting', () => {
    it('is over at once when nothing is being saved', async () => {
      open('');
      await saveAll();
      expect(isDone).toBe(true);
    });

    it('lasts until everything is saved, on a page that was left too', async () => {
      const { page, leave } = open('Fear 5');
      page.isOnItsWay = true;
      leave();
      await saveAll();
      await wait(1000);
      expect(isDone).toBe(false);

      page.isOnItsWay = false;
      await wait(50);
      expect(isDone).toBe(true);
    });

    it('starts by saving what is still being typed', async () => {
      const saveTyped = vi.fn();
      open('Notes', { saveTyped });
      await saveAll();
      expect(saveTyped).toHaveBeenCalledTimes(1);
    });

    it('also saves an edit that comes back when a save is refused', async () => {
      const saveTyped = vi.fn();
      open('Hazel (HP)', { saveTyped }).page.isOnItsWay = true;
      await saveAll();
      await wait(50);
      expect(saveTyped).toHaveBeenCalledTimes(2);
    });

    it('ends after five seconds without an answer, and lasts longer while answers arrive', async () => {
      open('Fear 5').page.isOnItsWay = true;
      post('/one');
      await saveAll();
      await wait(4000);
      server.expectOne('/one').flush({});
      await wait(4000);
      expect(isDone).toBe(false);

      await wait(1100);
      expect(isDone).toBe(true);
    });

    it('does not take the answer to a load for progress', async () => {
      open('Fear 5').page.isOnItsWay = true;
      await saveAll();
      await wait(4000);
      http.get('/list').subscribe();
      server.expectOne('/list').flush([]);
      await wait(1100);
      expect(isDone).toBe(true);
    });
  });

  describe('what is not saved', () => {
    it('is named by every page', () => {
      open('Fear 5');
      open('Countdown: Flood', { about: () => 'countdowns 7' });
      expect(changes.text()).toBe('Fear 5; Countdown: Flood');
    });

    it('is still named after the page was left, until the same thing is opened again', () => {
      open('Fear 5').leave();
      open('');
      expect(changes.text()).toBe('');

      open('Fear 6').leave();
      open('', { about: () => 'fear 8' });
      expect(changes.text()).toBe('Fear 6');
    });

    it('is named for both while the page before is still saving', () => {
      const { page, leave } = open('Fear 5');
      page.isOnItsWay = true;
      leave();
      open('Fear 6');
      expect(changes.text()).toBe('Fear 5; Fear 6');
    });

    it('is not told to another user', () => {
      open('Fear 5').leave();
      user.set({ id: 2 });
      expect(changes.text()).toBe('');
    });

    it('is forgotten when it is given up, or given up by a keeper that stays', () => {
      const giveUp = vi.fn();
      open('Fear 5');
      open('', { about: () => 'fights', giveUp });
      changes.giveUp();
      expect(changes.text()).toBe('');
      expect(giveUp).toHaveBeenCalledTimes(1);
    });
  });

  describe('a change that no page names', () => {
    it('is waited for', async () => {
      post('/item');
      await saveAll();
      expect(isDone).toBe(false);
      expect(changes.text()).toBe('your last change');

      server.expectOne('/item').flush({});
      await wait(50);
      expect(isDone).toBe(true);
      expect(changes.text()).toBe('');
    });

    it('is not forgotten when it fails and another one is saved after it', async () => {
      post('/campaign');
      post('/invite');
      await saveAll();
      refuse('/campaign');
      server.expectOne('/invite').flush({});
      await wait(50);
      expect(changes.text()).toBe('your last change');
    });

    it('comes on top of what the pages name', async () => {
      open('Fear 5');
      post('/item');
      expect(changes.text()).toBe('Fear 5; your last change');
      server.expectOne('/item').flush({});
    });

    it('is not mentioned when its page showed the failure before', async () => {
      post('/item');
      refuse('/item');
      await saveAll();
      expect(changes.text()).toBe('');
    });

    it('is not meant by a request whose page names it, or keeps it', async () => {
      namedByKeeper(http.patch('/fear', {})).subscribe({ error: () => undefined });
      await saveAll();
      expect(changes.text()).toBe('');
      expect(isDone).toBe(false);

      refuse('/fear');
      await wait(50);
      expect(changes.text()).toBe('');
    });
  });

  describe('taking over', () => {
    it('hands over the page left last for the same thing, once', () => {
      open('Fear 4').leave();
      const before = open('Fear 5');
      before.leave();
      const { keeper } = open('');
      expect(changes.takeOver(keeper)).toBe(before.keeper);
      expect(changes.takeOver(keeper)).not.toBe(before.keeper);
    });

    it('hands over nothing of another thing, another user or a page that is still open', () => {
      open('Fear 8', { about: () => 'fear 8' }).leave();
      open('Fear 5');
      const { keeper } = open('');
      expect(changes.takeOver(keeper)).toBeUndefined();

      open('Fear 6').leave();
      user.set({ id: 2 });
      expect(changes.takeOver(keeper)).toBeUndefined();
    });
  });
});
