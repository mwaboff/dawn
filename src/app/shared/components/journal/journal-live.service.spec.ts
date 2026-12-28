import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { JournalStatus } from '../../models/journal-api.model';
import { JournalService } from '../../services/journal.service';
import { FakeEventSource } from '../../testing/fake-event-source';
import { ANSWER_TIMEOUT_MS } from '../../utils/save-queue';
import { JournalLive } from './journal-live.service';

describe('JournalLive', () => {
  let checks: Subject<JournalStatus>[];
  let live: JournalLive;
  let streams: FakeEventSource[];
  const getStatus = vi.fn();

  const answer = (revision: string) => {
    const check = checks.at(-1)!;
    check.next({ role: 'PLAYER', revision, hasNews: false });
    check.complete();
  };
  const send = (type: string, data: object) => streams.at(-1)!.send({ topic: 'journal:7', type, data });
  const changed = (revision: string) => send('changed', { revision });
  /** The stream opens a moment later, for whoever else wants to join. */
  const open = () => vi.advanceTimersByTime(200);
  /** The Journal is on screen and the stream works. */
  const connect = () => {
    answer('r1');
    open();
    changed('r1');
  };
  const fail = (status: number) => checks.at(-1)!.error(new HttpErrorResponse({ status }));

  function setHidden(isHidden: boolean): void {
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(isHidden);
    document.dispatchEvent(new Event('visibilitychange'));
  }

  beforeEach(() => {
    vi.useFakeTimers();
    checks = [];
    getStatus.mockReset().mockImplementation(() => {
      checks.push(new Subject());
      return checks.at(-1);
    });
    streams = FakeEventSource.opened = [];
    vi.stubGlobal('EventSource', FakeEventSource);
    TestBed.configureTestingModule({
      providers: [
        JournalLive,
        { provide: JournalService, useValue: { getStatus } },
      ],
    });
    live = TestBed.inject(JournalLive);
    live.start(7);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('asks at once, and again 10 seconds after each answer', () => {
    expect(getStatus).toHaveBeenCalledExactlyOnceWith(7);
    vi.advanceTimersByTime(5_000);
    answer('r1');
    expect(live.revision()).toBe('r1');

    vi.advanceTimersByTime(9_999);
    expect(checks).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(checks).toHaveLength(2);
  });

  it('goes on trying when there is no answer, and says so', () => {
    vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);
    expect(live.connection()).toBe('failing');

    vi.advanceTimersByTime(10_000);
    answer('r1');
    expect(live.connection()).toBe('live');
  });

  it('asks only once at a time', () => {
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));

    expect(checks).toHaveLength(1);
  });

  it('does not wait on return for an answer from before', () => {
    setHidden(true);
    expect(checks[0].observed).toBe(false);

    setHidden(false);
    expect(checks).toHaveLength(2);
  });

  it('keeps the last status while it fails', () => {
    answer('r1');
    vi.advanceTimersByTime(10_000);
    fail(500);

    expect(live.revision()).toBe('r1');
  });

  it('stops at once when the Journal is gone', () => {
    fail(404);

    expect(live.connection()).toBe('gone');
    vi.advanceTimersByTime(120_000);
    expect(checks).toHaveLength(1);
  });

  it('stops when it hears twice in a row that nobody is signed in', () => {
    fail(401);
    expect(live.connection()).toBe('failing');
    vi.advanceTimersByTime(10_000);
    fail(401);

    expect(live.connection()).toBe('signedOut');
    vi.advanceTimersByTime(120_000);
    expect(checks).toHaveLength(2);
  });

  it('rests while nobody is looking and asks as soon as they are back', () => {
    answer('r1');
    setHidden(true);
    vi.advanceTimersByTime(60_000);
    expect(checks).toHaveLength(1);

    setHidden(false);
    expect(checks).toHaveLength(2);
  });

  it.each([['an answer', () => answer('r1')], ['another failure', () => fail(502)]])('goes on when there was %s between two 401s', (_, between) => {
    fail(401);
    vi.advanceTimersByTime(10_000);
    between();
    vi.advanceTimersByTime(10_000);
    fail(401);

    expect(live.connection()).toBe('failing');
    vi.advanceTimersByTime(10_000);
    expect(checks).toHaveLength(4);
  });

  it('stays stopped when something else could not be loaded', () => {
    fail(404);
    live.checkSoon();
    vi.advanceTimersByTime(120_000);

    expect(checks).toHaveLength(1);
  });

  it('asks again on return after signing out, but not once the Journal is gone', () => {
    fail(401);
    vi.advanceTimersByTime(10_000);
    fail(401);
    setHidden(true);
    setHidden(false);
    expect(checks).toHaveLength(3);

    fail(404);
    setHidden(true);
    setHidden(false);
    window.dispatchEvent(new Event('online'));
    expect(checks).toHaveLength(3);
  });

  it('starts anew for another campaign', () => {
    connect();
    vi.advanceTimersByTime(60_000);
    live.start(8);

    expect([live.status(), streams[0].readyState, checks[1].observed]).toEqual([null, 2, false]);
    expect(getStatus).toHaveBeenLastCalledWith(8);
    answer('r1');
    open();
    expect(streams.at(-1)!.url).toContain('on=journal:8');
  });

  it('leaves nothing behind', () => {
    connect();
    TestBed.resetTestingModule();

    expect(streams[0].readyState).toBe(2);
    vi.advanceTimersByTime(120_000);
    expect([checks.length, streams.length]).toEqual([1, 1]);
  });

  describe('with the stream', () => {
    it('opens it once the server has said that there is a Journal', () => {
      expect(streams).toHaveLength(0);
      answer('r1');
      open();

      expect(streams.map(stream => stream.url)).toEqual([expect.stringMatching(/\/live\?on=journal:7$/)]);
    });

    it('asks once more after connecting, and then only once a minute', () => {
      connect();
      vi.advanceTimersByTime(10_000);
      expect(checks).toHaveLength(2);
      answer('r1');

      vi.advanceTimersByTime(25_000);
      streams[0].send({ type: 'beat' });
      vi.advanceTimersByTime(25_000);
      streams[0].send({ type: 'beat' });
      vi.advanceTimersByTime(9_999);
      expect(checks).toHaveLength(2);

      vi.advanceTimersByTime(1);
      expect(checks).toHaveLength(3);
      expect(streams).toHaveLength(1);
    });

    it('asks at once when something has changed', () => {
      connect();
      changed('r2');
      expect(checks).toHaveLength(2);

      answer('r2');
      expect(live.revision()).toBe('r2');
    });

    it('asks once more, not once for each change, after changes during a check', () => {
      connect();
      changed('r2');
      changed('r3');
      changed('r4');
      expect(checks).toHaveLength(2);
      answer('r3');
      expect(checks).toHaveLength(3);

      // Whatever it says, it is from after the last word.
      answer('r5');
      expect(checks).toHaveLength(3);
    });

    it('does not ask again when the answer already has the change', () => {
      connect();
      changed('r2');
      changed('r3');
      answer('r3');

      expect(checks).toHaveLength(2);
    });

    it('does not wait a minute after a check that failed', () => {
      connect();
      changed('r2');
      fail(502);
      expect(live.connection()).toBe('failing');
      vi.advanceTimersByTime(10_000);
      answer('r2');

      expect(live.connection()).toBe('live');
      expect(streams).toHaveLength(1);
    });

    it('does not wait a minute when somebody could not load what has changed', () => {
      connect();
      live.checkSoon();
      vi.advanceTimersByTime(10_000);

      expect(checks).toHaveLength(2);
    });

    it('does not put that off when the stream has nothing new to say', () => {
      answer('r2');
      live.checkSoon();
      open();
      changed('r2');
      vi.advanceTimersByTime(10_000);

      expect(checks).toHaveLength(2);
    });

    it('goes back to asking every 10 seconds while the browser tries to connect again', () => {
      connect();
      for (let i = 0; i < 3; i++) {
        streams[0].interrupt();
        vi.advanceTimersByTime(3_000);
      }
      vi.advanceTimersByTime(799);
      expect(checks).toHaveLength(1);
      vi.advanceTimersByTime(1);
      expect(checks).toHaveLength(2);
      answer('r1');
      vi.advanceTimersByTime(10_000);
      expect(checks).toHaveLength(3);
      answer('r1');

      changed('r1');
      vi.advanceTimersByTime(10_000);
      answer('r1');
      vi.advanceTimersByTime(20_000);
      expect([checks.length, streams.length]).toEqual([4, 1]);
    });

    it('asks why it was refused, and tries again after 30 seconds', () => {
      answer('r1');
      open();
      streams[0].refuse();
      expect(checks).toHaveLength(2);
      answer('r1');
      expect(streams).toHaveLength(1);

      vi.advanceTimersByTime(29_999);
      expect(streams).toHaveLength(1);
      vi.advanceTimersByTime(5_000);
      expect(streams).toHaveLength(2);
    });

    it('stops when it was refused because the Journal is gone', () => {
      connect();
      streams[0].refuse();
      fail(404);
      vi.advanceTimersByTime(120_000);

      expect(live.connection()).toBe('gone');
      expect([checks.length, streams.length]).toEqual([2, 1]);
    });

    it('opens it again as soon as the server is back', () => {
      connect();
      streams[0].refuse();
      fail(502);
      vi.advanceTimersByTime(10_000);
      answer('r1');
      open();

      expect(streams).toHaveLength(2);
    });

    it('takes it for dead after 40 seconds without a beat', () => {
      connect();
      vi.advanceTimersByTime(39_999);
      expect(streams).toHaveLength(1);
      vi.advanceTimersByTime(5_000);

      expect(streams).toHaveLength(2);
      expect(streams[0].readyState).toBe(2);
    });

    it('asks every 10 seconds again when the new one stays silent too', () => {
      connect();
      vi.advanceTimersByTime(10_000);
      answer('r1');
      vi.advanceTimersByTime(30_000);
      expect([checks.length, streams.length]).toEqual([2, 2]);

      vi.advanceTimersByTime(10_000);
      expect(checks).toHaveLength(3);
      answer('r1');
      vi.advanceTimersByTime(10_000);
      expect(checks).toHaveLength(4);
    });

    it('goes on asking every 10 seconds while a proxy holds everything back', () => {
      answer('r1');
      vi.advanceTimersByTime(10_000);
      answer('r1');
      vi.advanceTimersByTime(10_000);

      expect(checks).toHaveLength(3);
    });

    it.each([['slept', 600_000], ['had its clock set back', -3_600_000]])('opens a new one after the computer %s', (_, jump) => {
      connect();
      vi.setSystemTime(Date.now() + jump);
      vi.advanceTimersByTime(5_000);
      expect(streams).toHaveLength(2);

      changed('r2');
      expect(checks).toHaveLength(2);
    });

    it('closes it while nobody is looking, and opens it again on return', () => {
      connect();
      setHidden(true);
      expect(streams[0].readyState).toBe(2);
      vi.advanceTimersByTime(600_000);
      expect([checks.length, streams.length]).toEqual([1, 1]);

      setHidden(false);
      answer('r2');
      changed('r2');
      expect([checks.length, streams.length]).toEqual([2, 2]);
    });

    it('is not opened for a page in the background', () => {
      vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
      answer('r1');
      vi.advanceTimersByTime(120_000);

      expect([checks.length, streams.length]).toEqual([1, 0]);
    });

    it('keeps it when the user only looks at another window', () => {
      connect();
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
      answer('r1');

      expect(streams).toHaveLength(1);
      expect(streams[0].readyState).toBe(1);
    });

    it('asks and connects anew when the network is back', () => {
      connect();
      changed('r2');
      window.dispatchEvent(new Event('online'));
      expect(checks[1].observed).toBe(false);
      expect(checks).toHaveLength(3);

      answer('r2');
      expect(streams).toHaveLength(2);
      expect(streams[0].readyState).toBe(2);
    });

    it('passes on the line that is being typed, without asking anything', () => {
      connect();
      const line = { pageId: 's6', lineId: 'l1', text: 'The river runs ba', live: true };
      send('line', line);

      expect(live.typedLine()).toEqual(line);
      expect(checks).toHaveLength(1);
    });

    it('hands on every ping, also when several arrive at once', () => {
      connect();
      const pings: unknown[] = [];
      live.pings.subscribe(ping => pings.push(ping));
      const [first, second] = [{ pageId: 'm1', x: .1, y: .2, name: 'Maren' }, { pageId: 'm1', x: .3, y: .4, name: 'GM' }];
      send('ping', first);
      send('ping', second);

      expect(pings).toEqual([first, second]);
      expect(checks).toHaveLength(1);
    });

    it.each([
      ['the stream breaks', () => streams[0].interrupt()],
      ['the stream is closed', () => setHidden(true)],
      ['something has changed, which may have hidden it', () => changed('r2')],
    ])('forgets the typed line when %s', (_, end) => {
      connect();
      send('line', { pageId: 's6', lineId: 'l1', text: 'The ri', live: true });
      end();

      expect(live.typedLine()).toBeNull();
    });
  });
});
