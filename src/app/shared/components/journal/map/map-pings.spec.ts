import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { JournalPoint } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { FakeJournalLive, fakeJournalLive } from '../../../testing/fake-journal-live';
import { JournalLive } from '../journal-live.service';
import { MapPings } from './map-pings';

describe('MapPings', () => {
  const mapId = signal('harbor');
  const sendPing = vi.fn<(campaignId: number, mapId: string, point: JournalPoint) => Observable<void>>();
  let live: FakeJournalLive;
  let pings: MapPings;

  const arrive = (name: string, x = .5, pageId = 'harbor') => live.pings.next({ pageId, x, y: .5, name });
  const shown = () => pings.all().map(({ name, isSent }) => (isSent ? name : `${name}, waiting`));
  const sentPoint = () => sendPing.mock.lastCall![2];

  beforeEach(() => {
    vi.useFakeTimers();
    mapId.set('harbor');
    live = fakeJournalLive();
    sendPing.mockReset().mockReturnValue(of(undefined));
    TestBed.configureTestingModule({
      providers: [{ provide: JournalService, useValue: { sendPing } }, { provide: JournalLive, useValue: live }],
    });
    pings = TestBed.runInInjectionContext(() => new MapPings(signal(7), mapId));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('shows who points at this map, for a few seconds', () => {
    arrive('Maren');
    arrive('Bo', .2, 'another map');
    expect(shown()).toEqual(['Maren']);

    vi.advanceTimersByTime(6_000);
    expect(shown()).toEqual([]);
  });

  it('shows one for each person, the last', () => {
    arrive('Maren', .1);
    arrive('Bo', .2);
    arrive('Maren', .3);

    expect(pings.all().map(({ name, x }) => [name, x])).toEqual([['Bo', .2], ['Maren', .3]]);
  });

  it('shows no more than five at the same time', () => {
    ['a', 'b', 'c', 'd', 'e', 'f', 'g'].forEach(name => arrive(name));
    expect(shown()).toEqual(['c', 'd', 'e', 'f', 'g']);
  });

  it('drops all of them when so many arrive at once that they must have waited somewhere', () => {
    for (let i = 0; i < 442; i++) arrive(`player ${i % 13}`, i / 442);
    expect(shown()).toEqual([]);

    vi.advanceTimersByTime(200);
    arrive('Maren');
    expect(shown()).toEqual(['Maren']);
  });

  it('forgets them when the page goes out of sight', () => {
    arrive('Maren');
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));

    expect(shown()).toEqual([]);
  });

  describe('of the user', () => {
    it('is sent to the map that is open, close to the spot', () => {
      pings.send({ x: .25, y: 1 });

      expect(sendPing).toHaveBeenCalledExactlyOnceWith(7, 'harbor', expect.anything());
      expect(sentPoint().x).toBeCloseTo(.25, 5);
      expect(sentPoint().y).toBeLessThanOrEqual(1);
    });

    it.each([
      ['the answer comes first', (answer: Subject<void>, echo: () => void) => [answer.complete(), echo()]],
      ['it comes back first', (answer: Subject<void>, echo: () => void) => [echo(), answer.complete()]],
    ])('is drawn once, whether %s', (_, act) => {
      const answer = new Subject<void>();
      sendPing.mockReturnValue(answer);
      pings.send({ x: .5, y: .5 });
      expect(shown()).toEqual(['You, waiting']);

      act(answer, () => live.pings.next({ pageId: 'harbor', ...sentPoint(), name: 'Maren' }));
      expect(shown()).toEqual(['You']);
    });

    it('doesn’t come again when it comes back late', () => {
      pings.send({ x: .5, y: .5 });
      vi.advanceTimersByTime(6_000);
      live.pings.next({ pageId: 'harbor', ...sentPoint(), name: 'Maren' });

      expect(shown()).toEqual([]);
    });

    it('isn’t taken for that of somebody who points at the same spot', () => {
      pings.send({ x: .5, y: .5 });
      arrive('Bo', .5);

      expect(shown()).toEqual(['You', 'Bo']);
    });

    it('says that it did not go out, and goes', () => {
      sendPing.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
      pings.send({ x: .5, y: .5 });

      expect(shown()).toEqual([]);
      expect(pings.problem()).toBe('Not sent. Nobody saw where you pointed.');
    });

    it('is given up when it takes so long that it would only confuse', () => {
      const answer = new Subject<void>();
      sendPing.mockReturnValue(answer);
      pings.send({ x: .5, y: .5 });
      vi.advanceTimersByTime(5_000);

      expect(answer.observed).toBe(false);
      expect(pings.problem()).toContain('Not sent.');
    });

    it('is no problem if only the answer got lost', () => {
      const answer = new Subject<void>();
      sendPing.mockReturnValue(answer);
      pings.send({ x: .5, y: .5 });
      live.pings.next({ pageId: 'harbor', ...sentPoint(), name: 'Maren' });
      answer.error(new HttpErrorResponse({ status: 0 }));

      expect(shown()).toEqual(['You']);
      expect(pings.problem()).toBeNull();
    });

    it.each([[400, 'campaign has ended'], [401, 'signed out'], [404, 'isn’t open to you']])('says why with %i', (status, words) => {
      sendPing.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
      pings.send({ x: .5, y: .5 });

      expect(pings.problem()).toContain(words);
    });
  });
});
