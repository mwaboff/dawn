import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FakeEventSource } from '../testing/fake-event-source';
import { LiveCheck, LiveCheckOptions } from './live-check';
import { LiveTopic } from './live-connection.service';

interface Forecast {
  readonly text: string;
}

/**
 * The features here exist nowhere else, and their `changed` says nothing but that. When a check
 * asks, and what stops it, is tried in more detail by its first user.
 */
describe('LiveCheck', () => {
  let sources: FakeEventSource[];

  const create = <T>(options?: LiveCheckOptions<T>) => TestBed.runInInjectionContext(() => new LiveCheck<T>(options));
  const send = (topic: LiveTopic, type: string, data: unknown = {}) => sources.at(-1)!.send({ topic, type, data });

  /** A check that has its first answer, and what it asks. */
  function startCheck(topic: LiveTopic, options?: LiveCheckOptions<Forecast>) {
    const requests: Subject<Forecast>[] = [];
    const check = create<Forecast>(options);
    const answer = (text: string) => {
      requests.at(-1)!.next({ text });
      requests.at(-1)!.complete();
    };
    check.start(topic, () => {
      requests.push(new Subject());
      return requests.at(-1)!;
    });
    answer('sun');
    return { check, requests, answer };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    sources = FakeEventSource.opened = [];
    vi.stubGlobal('EventSource', FakeEventSource);
  });

  afterEach(() => vi.useRealTimers());

  it('asks at every change when it can\'t tell whether the answer has it', () => {
    const { check, requests, answer } = startCheck('weather:5');
    vi.advanceTimersByTime(200);
    send('weather:5', 'changed');
    answer('rain');
    send('weather:5', 'changed');
    answer('snow');

    expect(requests).toHaveLength(3);
    expect(check.answer()).toEqual({ text: 'snow' });
  });

  it('asks once more after a change during a request', () => {
    const { requests, answer } = startCheck('weather:5');
    vi.advanceTimersByTime(200);
    send('weather:5', 'changed');
    send('weather:5', 'changed');
    answer('rain');
    answer('snow');

    expect(requests).toHaveLength(3);
  });

  it('passes on every message, and says when they no longer count', () => {
    const [heard, lost] = [vi.fn(), vi.fn()];
    const { check, requests } = startCheck('weather:5', { heard, lost });
    vi.advanceTimersByTime(200);
    send('weather:5', 'thunder', { distance: 3 });
    expect(heard).toHaveBeenCalledExactlyOnceWith('thunder', { distance: 3 });
    expect(requests).toHaveLength(1);

    check.stop();
    expect(lost).toHaveBeenCalledTimes(1);
  });

  it('goes back to its own checks when its topic is lost, while another feature stays covered', () => {
    const weather = startCheck('weather:5');
    const dice = startCheck('dice:9', { isKnown: () => true });
    vi.advanceTimersByTime(200);
    send('dice:9', 'changed');
    send('weather:5', 'lost');
    vi.advanceTimersByTime(10_000);
    [weather, dice].forEach(({ answer }) => answer('sun'));
    vi.advanceTimersByTime(20_000);

    expect(sources).toHaveLength(1);
    expect([weather.requests.length, dice.requests.length]).toEqual([3, 2]);
  });

  it('stops for good when its topic is gone and the server says so too, while another feature goes on', () => {
    const weather = startCheck('weather:5');
    const dice = startCheck('dice:9');
    vi.advanceTimersByTime(200);
    send('weather:5', 'gone');
    weather.requests.at(-1)!.error(new HttpErrorResponse({ status: 404 }));
    send('dice:9', 'changed');
    vi.advanceTimersByTime(120_000);

    expect(weather.check.connection()).toBe('gone');
    expect(weather.requests).toHaveLength(2);
    expect(dice.requests.length).toBeGreaterThan(1);
  });

  it('takes no late answer from what it was started for before', () => {
    const { check } = startCheck('weather:5');
    const [before, after] = [new Subject<Forecast>(), new Subject<Forecast>()];
    check.start('weather:6', () => before);
    check.start('weather:7', () => after);
    before.next({ text: 'rain' });
    expect(check.answer()).toBeNull();

    after.next({ text: 'snow' });
    expect(check.answer()).toEqual({ text: 'snow' });
  });

  it('asks nothing any more once it is stopped', () => {
    const { check, requests } = startCheck('weather:5');
    check.stop();
    check.checkSoon();
    window.dispatchEvent(new Event('online'));
    vi.advanceTimersByTime(120_000);

    expect(requests).toHaveLength(1);
    expect(sources).toHaveLength(0);
  });
});
