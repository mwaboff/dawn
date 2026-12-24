import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { EnvironmentInjector, createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChangeKeeper, UnsavedChanges, watchChanges } from './unsaved-changes.service';

describe('UnsavedChanges', () => {
  let changes: UnsavedChanges;
  let http: HttpClient;
  let server: HttpTestingController;
  let page: EnvironmentInjector;
  let isDone: boolean;
  let saving: Set<string>;
  let failed: Set<string>;

  function keeper(name: string, more: Partial<ChangeKeeper> = {}): ChangeKeeper {
    return {
      isSaving: () => saving.has(name),
      unsavedText: () => (saving.has(name) || failed.has(name) ? name : ''),
      ...more,
    };
  }

  const watch = (watched: ChangeKeeper) => runInInjectionContext(page, () => changes.watch(watched));
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const saveAll = () => {
    isDone = false;
    changes.startOver();
    void changes.saveAll().then(() => (isDone = true));
    return wait(0);
  };
  const refuse = (url: string) => server.expectOne(url).flush('no', { status: 500, statusText: 'Refused' });

  beforeEach(() => {
    vi.useFakeTimers();
    saving = new Set();
    failed = new Set();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([watchChanges])), provideHttpClientTesting()],
    });
    changes = TestBed.inject(UnsavedChanges);
    http = TestBed.inject(HttpClient);
    server = TestBed.inject(HttpTestingController);
    page = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  });

  afterEach(() => {
    vi.useRealTimers();
    server.verify();
  });

  it('does not wait when nothing is being saved', async () => {
    watch(keeper('Fear'));

    await saveAll();

    expect(isDone).toBe(true);
    expect(changes.text()).toBe('');
  });

  it('waits until a keeper has saved its changes', async () => {
    watch(keeper('Fear'));
    saving.add('Fear');

    await saveAll();
    await wait(1000);
    expect(isDone).toBe(false);

    saving.clear();
    await wait(50);
    expect(isDone).toBe(true);
  });

  it('waits for a page that was left, and forgets it after its last save', async () => {
    watch(keeper('Fear'));
    saving.add('Fear');
    page.destroy();

    await saveAll();
    expect(isDone).toBe(false);

    saving.clear();
    failed.add('Fear');
    await wait(50);
    expect(changes.text()).toBe('Fear');

    await saveAll();
    expect(changes.text()).toBe('');
  });

  it('saves what is being typed, also what is typed while it waits', async () => {
    const typed = ['first'];
    watch(keeper('Notes', { saveTyped: () => typed.splice(0).forEach(text => saving.add(text)), isSaving: () => saving.size > 0 }));

    await saveAll();
    expect([...saving]).toEqual(['first']);

    typed.push('second');
    await wait(50);
    expect([...saving]).toEqual(['first', 'second']);
  });

  it('stops waiting after five seconds without an answer, and names what is not saved', async () => {
    watch(keeper('Fear 5'));
    watch(keeper('Countdown: Flood'));
    saving.add('Fear 5');
    failed.add('Countdown: Flood');

    await saveAll();
    await wait(4900);
    expect(isDone).toBe(false);
    await wait(150);

    expect(isDone).toBe(true);
    expect(changes.text()).toBe('Fear 5; Countdown: Flood');
  });

  it('has patience for longer as long as answers arrive', async () => {
    watch(keeper('Fear'));
    saving.add('Fear');
    http.put('/one', {}).subscribe();

    await saveAll();
    await wait(4000);
    server.expectOne('/one').flush({});
    await wait(4000);
    expect(isDone).toBe(false);

    await wait(1100);
    expect(isDone).toBe(true);
  });

  it('does not take the answer to a load for progress', async () => {
    watch(keeper('Fear'));
    saving.add('Fear');

    await saveAll();
    await wait(4000);
    http.get('/list').subscribe();
    server.expectOne('/list').flush([]);
    await wait(1100);

    expect(isDone).toBe(true);
  });

  it('waits for a change that no page watches', async () => {
    http.post('/item', {}).subscribe();

    await saveAll();
    expect(isDone).toBe(false);
    expect(changes.text()).toBe('your last change');

    server.expectOne('/item').flush({});
    await wait(50);
    expect(isDone).toBe(true);
    expect(changes.text()).toBe('');
  });

  it('says so when such a change failed while it waited', async () => {
    http.post('/item', {}).subscribe({ error: () => undefined });

    await saveAll();
    refuse('/item');
    await wait(50);

    expect(changes.text()).toBe('your last change');
  });

  it('does not bring up a change that failed before', async () => {
    http.post('/item', {}).subscribe({ error: () => undefined });
    refuse('/item');
    changes.addLost('Hazel (HP)');

    await saveAll();

    expect(changes.text()).toBe('');
  });

  it('names a change that a page took off the screen once', async () => {
    watch(keeper('Hazel (HP)'));
    await saveAll();

    changes.addLost('Hazel (HP)');
    failed.add('Hazel (HP)');

    expect(changes.text()).toBe('Hazel (HP)');
  });

  it('tells every keeper to give up', () => {
    const giveUp = vi.fn();
    watch(keeper('Fear', { giveUp }));
    watch(keeper('Notes'));

    changes.giveUp();

    expect(giveUp).toHaveBeenCalledTimes(1);
  });
});
