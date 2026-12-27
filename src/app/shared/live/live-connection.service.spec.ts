import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FakeEventSource } from '../testing/fake-event-source';
import { LiveConnection } from './live-connection.service';

/** The two features that listen here exist nowhere else. */
describe('LiveConnection', () => {
  let live: LiveConnection;
  let sources: FakeEventSource[];

  const wait = (ms: number) => vi.advanceTimersByTime(ms);
  const listener = () => ({ heard: vi.fn(), lost: vi.fn() });
  const send = (topic: string, type: string, data?: unknown) => sources.at(-1)!.send({ topic, type, data });

  function setHidden(isHidden: boolean): void {
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(isHidden);
    document.dispatchEvent(new Event('visibilitychange'));
  }

  /** Two features on one connection that has said the first word about both. */
  function connectBoth() {
    const [weather, dice] = [listener(), listener()];
    const stopWeather = live.listen('weather:5', weather);
    const stopDice = live.listen('dice:9', dice);
    wait(200);
    send('weather:5', 'changed', { version: 1 });
    send('dice:9', 'changed', {});
    [weather, dice].forEach(({ heard }) => heard.mockClear());
    return { weather, dice, stopWeather, stopDice };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    sources = FakeEventSource.opened = [];
    vi.stubGlobal('EventSource', FakeEventSource);
    live = TestBed.inject(LiveConnection);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe('with several listeners', () => {
    it('opens one connection for all that start together', () => {
      connectBoth();

      expect(sources.map(({ url }) => url)).toEqual([expect.stringMatching(/\/live\?on=weather:5,dice:9$/)]);
    });

    it('opens a new one for a topic that comes later, and the others stay on it', () => {
      const weather = listener();
      live.listen('weather:5', weather);
      wait(200);
      live.listen('dice:9', listener());
      expect(sources).toHaveLength(1);
      wait(200);

      expect(sources.map(({ readyState }) => readyState)).toEqual([2, 1]);
      expect(sources[1].url).toContain('on=weather:5,dice:9');
      send('weather:5', 'changed', { version: 2 });
      expect(weather.heard).toHaveBeenCalledExactlyOnceWith('changed', { version: 2 });
      expect(weather.lost).not.toHaveBeenCalled();
    });

    it('tells each only what is about its topic', () => {
      const { weather, dice } = connectBoth();
      send('dice:9', 'rolled', { total: 12 });

      expect(dice.heard).toHaveBeenCalledExactlyOnceWith('rolled', { total: 12 });
      expect(weather.heard).not.toHaveBeenCalled();
    });

    it('tells the last change to one that joins a topic later, without a new connection', () => {
      connectBoth();
      const second = listener();
      live.listen('weather:5', second);
      wait(200);

      expect(second.heard).toHaveBeenCalledExactlyOnceWith('changed', { version: 1 });
      expect(sources).toHaveLength(1);
    });

    it('goes on for the others when one leaves, and closes with the last', () => {
      const { dice, stopWeather, stopDice } = connectBoth();
      stopWeather();
      wait(10_000);
      expect(sources[0].readyState).toBe(1);
      send('dice:9', 'changed');
      expect(dice.heard).toHaveBeenCalledTimes(1);

      stopDice();
      wait(120_000);
      expect(sources.map(({ readyState }) => readyState)).toEqual([2]);
    });

    it('goes on for a second listener of the same topic when the first leaves', () => {
      const { stopWeather, stopDice } = connectBoth();
      const second = listener();
      live.listen('weather:5', second);
      stopWeather();
      stopWeather();
      stopDice();
      send('weather:5', 'changed', { version: 2 });

      expect(second.heard).toHaveBeenLastCalledWith('changed', { version: 2 });
    });
  });

  describe('when the server says no more about a topic', () => {
    it.each([['gone', true], ['lost', false]])('tells only its listener if it is %s', (type, isRefused) => {
      const { weather, dice } = connectBoth();
      send('weather:5', type);

      expect(weather.lost).toHaveBeenCalledExactlyOnceWith(isRefused);
      expect(dice.lost).not.toHaveBeenCalled();
      expect([live.isCovering('weather:5'), live.isCovering('dice:9')]).toEqual([false, true]);
      expect(sources[0].readyState).toBe(1);
    });

    it('asks for it again with the next connection', () => {
      const { weather } = connectBoth();
      send('weather:5', 'lost');
      sources[0].interrupt();
      send('weather:5', 'changed', { version: 2 });
      send('dice:9', 'gone');

      expect(weather.heard).toHaveBeenLastCalledWith('changed', { version: 2 });
      expect(live.isCovering('weather:5')).toBe(true);
      expect(sources[0].readyState).toBe(0);
    });

    it('asks at once for somebody who starts to listen to it', () => {
      connectBoth();
      send('weather:5', 'gone');
      live.listen('weather:5', listener());
      wait(200);

      expect(sources).toHaveLength(2);
    });

    it('waits 30 seconds when no topic is left', () => {
      connectBoth();
      send('weather:5', 'gone');
      send('dice:9', 'lost');
      expect(sources[0].readyState).toBe(2);
      wait(29_000);
      expect(sources).toHaveLength(1);

      wait(6_000);
      expect(sources[1].url).toContain('on=weather:5,dice:9');
    });
  });

  describe('covers a topic', () => {
    it('only once something has arrived about it', () => {
      live.listen('weather:5', listener());
      live.listen('dice:9', listener());
      wait(200);
      send('weather:5', 'changed', {});

      expect([live.isCovering('weather:5'), live.isCovering('dice:9')]).toEqual([true, false]);
    });

    it.each([
      ['the connection breaks', () => sources[0].interrupt(), false],
      ['it is refused', () => sources[0].refuse(), true],
      ['the page is out of sight', () => setHidden(true), false],
      ['the network was away', () => window.dispatchEvent(new Event('online')), false],
      ['nothing arrives for too long', () => wait(45_000), false],
    ])('no longer when %s, and says so to everyone', (_, end, isRefused) => {
      const { weather, dice } = connectBoth();
      end();

      expect(live.isCovering('weather:5')).toBe(false);
      expect(weather.lost).toHaveBeenCalledExactlyOnceWith(isRefused);
      expect(dice.lost).toHaveBeenCalledExactlyOnceWith(isRefused);
    });
  });

  it('opens nothing for a page out of sight, and opens at once on return', () => {
    setHidden(true);
    live.listen('weather:5', listener());
    wait(120_000);
    expect(sources).toHaveLength(0);

    setHidden(false);
    expect(sources).toHaveLength(1);
  });

  it('tries at once when somebody has reached the server again, but leaves a connection that works alone', () => {
    connectBoth();
    live.tryNow();
    wait(200);
    expect(sources).toHaveLength(1);

    sources[0].refuse();
    live.tryNow();
    live.tryNow();
    wait(200);
    expect(sources).toHaveLength(2);
  });

  it('keeps a connection that has begun to work by itself meanwhile', () => {
    connectBoth();
    sources[0].interrupt();
    live.tryNow();
    send('weather:5', 'changed');
    wait(200);

    expect(sources).toHaveLength(1);
  });

  it('leaves nothing behind', () => {
    connectBoth();
    TestBed.resetTestingModule();
    wait(120_000);

    expect(sources.map(({ readyState }) => readyState)).toEqual([2]);
  });
});
