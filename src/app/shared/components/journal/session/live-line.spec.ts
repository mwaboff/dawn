import { EMPTY } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { JournalService } from '../../../services/journal.service';
import { FakeJournalServer } from '../../../testing/fake-journal-server';
import { gmJournalPage } from '../../../testing/journal-samples';
import { SaveQueue } from '../../../utils/save-queue';
import { WaitingLine } from './line-drafts.service';
import { LiveLine, writeLine } from './live-line';

describe('A line that is written live', () => {
  let server: FakeJournalServer;
  let line: LiveLine;
  let kept: WaitingLine | null;
  const onStarted = vi.fn();
  const onTaken = vi.fn();
  const onEnded = vi.fn();
  const stored = () => server.lines()[0];
  const textsSent = () => [...server.addLine.mock.calls.map(([, { text }]) => text), ...server.editLine.mock.calls.map(([, , { text }]) => text)];

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    server = new FakeJournalServer();
    server.pages.set('s6', gmJournalPage('s6', { kind: 'SESSION', session: { number: 6, running: true } }));
    kept = null;
    line = new LiveLine('k1', 's6', {
      campaignId: 7, journal: server as unknown as JournalService, saves: new SaveQueue(() => EMPTY), keep: now => (kept = now), onStarted, onTaken, onEnded,
    });
  });

  afterEach(() => vi.useRealTimers());

  it('sends nothing before the first letter, and that at once', () => {
    vi.advanceTimersByTime(5000);
    line.type(' ');
    expect(server.addLine).not.toHaveBeenCalled();

    line.type('T');
    expect(server.addLine).toHaveBeenCalledExactlyOnceWith(7, { text: 'T', audience: { kind: 'ALL' }, live: true, key: 'k1' });
    expect(onStarted).toHaveBeenCalledOnce();
    expect(kept).toBeNull();
  });

  it('waits for a pause, but not forever, and always sends the whole text with a higher number', () => {
    line.type('T');
    for (let i = 1; i <= 8; i++) {
      vi.advanceTimersByTime(300);
      line.type('T' + 'h'.repeat(i));
    }
    // Without a pause in 2.4 seconds.
    expect(server.editLine).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(400);

    expect(stored()).toMatchObject({ text: 'Thhhhhhhh', live: true, step: 2 });
  });

  it('has only one request on its way, and sends what was typed meanwhile after it', () => {
    server.next.push('slow');
    line.type('T');
    line.type('The river');
    vi.advanceTimersByTime(900);
    expect(textsSent()).toEqual(['T']);

    vi.advanceTimersByTime(600);
    expect(textsSent()).toEqual(['T', 'The river']);
    expect(stored().text).toBe('The river');
  });

  it('keeps on the device what the server does not have', () => {
    line.type('T');
    line.type('The river');
    expect(kept).toMatchObject({ key: 'k1', text: 'The river', lineId: stored().id, isLive: true });

    vi.advanceTimersByTime(400);
    expect(kept).toBeNull();
  });

  it('says that the last text was not sent, and tries again by itself', () => {
    line.type('T');
    server.next.push(0, 503);
    line.type('The river');
    vi.advanceTimersByTime(400);
    expect(line.problem()).toBe('');
    expect(kept?.text).toBe('The river');

    vi.advanceTimersByTime(4000);
    expect(line.problem()).toBeNull();
    expect(stored().text).toBe('The river');
  });

  it('does not repeat what the server refuses until something else is typed', () => {
    line.type('T');
    server.next.push(400);
    line.type('The');
    vi.advanceTimersByTime(20_000);
    expect(server.editLine).toHaveBeenCalledTimes(1);

    line.type('The river');
    vi.advanceTimersByTime(400);
    expect(stored().text).toBe('The river');
  });

  it('writes no second line if only the first answer was lost', () => {
    server.next.push('lost');
    line.type('T');
    line.type('The river');
    vi.advanceTimersByTime(3000);

    expect(server.lines()).toHaveLength(1);
    expect(stored().text).toBe('The river');
  });

  it('sends nothing more once it has ended, not even what waited its turn', () => {
    server.next.push('slow');
    line.type('T');
    line.type('The traitor is Silas');
    const rest = line.finish();
    vi.advanceTimersByTime(20_000);

    expect(textsSent()).toEqual(['T']);
    expect(rest).toMatchObject({ key: 'k1', text: 'The traitor is Silas', sentTo: 'ALL' });
    expect(onStarted).toHaveBeenCalledOnce();
  });

  it('leaves nothing to do if nothing was typed', () => {
    line.type(' ');
    expect(line.finish()).toBeNull();
  });

  it('is to be deleted if all of it was taken back', () => {
    line.type('T');
    line.type('');
    expect(line.finish()).toMatchObject({ lineId: stored().id, isDeleted: true });
  });

  it('sends nothing more when it was hidden somewhere else, whatever is typed on while that is found out', () => {
    line.type('T');
    server.setLine(stored().id, { audience: { kind: 'GM' }, live: false });
    line.type('The river');
    server.next.push('slow');
    vi.advanceTimersByTime(400);
    line.type('The river runs');
    vi.advanceTimersByTime(1000);
    expect(line.hasEnded()).toBe(true);
    expect(onEnded).toHaveBeenCalledOnce();
    expect(line.whyEnded()).toBe('this line has other readers now');
    // Whoever finds it on the device must not send it either.
    expect(kept).toMatchObject({ text: 'The river runs', problem: 'this line has other readers now' });

    line.type('The river runs backwards');
    vi.advanceTimersByTime(20_000);
    expect(server.editLine).toHaveBeenCalledTimes(1);
    expect(stored().text).toBe('T');
    expect(line.finish()).toMatchObject({ text: 'The river runs backwards' });
  });

  it('stops as well when another device has ended it, though everyone still has the line', () => {
    line.type('T');
    server.setLine(stored().id, { live: false });
    line.type('The river');
    vi.advanceTimersByTime(400);
    expect(line.hasEnded()).toBe(true);
    line.type('The river runs');
    vi.advanceTimersByTime(20_000);
    expect(server.editLine).toHaveBeenCalledTimes(1);
    expect(kept).toMatchObject({ text: 'The river runs', problem: 'its end wasn’t sent' });
  });

  it('keeps with the reason what was typed while the end was found out', () => {
    line.type('T');
    server.setLine(stored().id, { live: false });
    line.type('The river');
    server.next.push('slow');
    vi.advanceTimersByTime(400);
    line.type('The river runs');
    vi.advanceTimersByTime(20_000);
    expect(kept).toMatchObject({ text: 'The river runs', problem: 'its end wasn’t sent' });
  });

  it('says that it was deleted somewhere else', () => {
    line.type('T');
    server.setLine(stored().id, null);
    line.type('The river');
    vi.advanceTimersByTime(400);

    expect(onTaken).toHaveBeenCalledExactlyOnceWith(line, 'deleted', undefined);
    vi.advanceTimersByTime(20_000);
    expect(server.editLine).toHaveBeenCalledTimes(1);
  });

  it('is changed elsewhere if the server has a text that did not come from here', () => {
    line.type('T');
    const other = server.setLine(stored().id, { text: 'Two', step: 1, live: false });
    line.type('The river');
    vi.advanceTimersByTime(20_000);
    expect(onTaken).toHaveBeenCalledExactlyOnceWith(line, 'changed', other);
    expect(stored().text).toBe('Two');
  });

  it('is so too if only the first answer was lost', () => {
    server.next.push('lost');
    line.type('T');
    const other = server.setLine(stored().id, { text: 'Two', step: 1, live: false });
    vi.advanceTimersByTime(20_000);
    expect(onTaken).toHaveBeenCalledExactlyOnceWith(line, 'changed', other);
    expect(stored().text).toBe('Two');
  });

  it('knows a text of its own that arrived without an answer, whichever it was', () => {
    line.type('T');
    server.next.push(0, 'lost', 0);
    for (const text of ['The', 'The river', 'The river runs', 'The river runs backwards']) {
      line.type(text);
      vi.advanceTimersByTime(2000);
    }
    vi.advanceTimersByTime(2000);
    expect(onTaken).not.toHaveBeenCalled();
    expect(stored()).toMatchObject({ text: 'The river runs backwards', live: true });
  });

  it('ends it with a second request if the first, which had no answer, had the same text', () => {
    line.type('T');
    server.next.push('lost');
    line.type('The river');
    vi.advanceTimersByTime(400);
    const rest = line.finish()!;
    writeLine(server as unknown as JournalService, 7, rest.lineId!, { text: rest.text, live: false, step: rest.step, readers: rest.readers! }, rest.ownTexts).subscribe();
    expect(stored()).toMatchObject({ text: 'The river', live: false });
  });

  it('is not confused by an older page', () => {
    line.type('T');
    const older = stored();
    line.type('The river');
    vi.advanceTimersByTime(400);
    line.hear(older, null);
    expect(onTaken).not.toHaveBeenCalled();
    expect(line.hasEnded()).toBe(false);
  });

  it('sends the text again after a number that somebody else has used', () => {
    line.type('T');
    server.setLine(stored().id, { step: 5 });
    line.type('The river');
    vi.advanceTimersByTime(400);

    expect(stored()).toMatchObject({ text: 'The river', step: 6 });
  });
});
