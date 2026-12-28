import { Signal, computed, effect, linkedSignal, signal, untracked } from '@angular/core';

import { JournalLine, JournalTypedLine } from '../../../models/journal-api.model';

/** After this long without a letter the server doesn't call a line live any more, and says nothing about it. */
const LIVE_FOR_MS = 30_000;

/**
 * The lines as a reader sees them while the GM may be typing one of them. What was loaded is the truth. What is typed
 * goes over it as long as it is newer; after another change it stands only until the lines are here again, so that
 * nothing jumps back meanwhile. Call it where `inject` works.
 *
 * @param loaded another object with each answer
 * @param typed the last that arrived about one of these lines. Null when it doesn't count any more
 */
export function readAlong(loaded: Signal<readonly JournalLine[]>, typed: Signal<JournalTypedLine | null>): Signal<readonly JournalLine[]> {
  const shown = linkedSignal<{ loaded: readonly JournalLine[]; typed: JournalTypedLine | null }, JournalTypedLine | null>({
    source: () => ({ loaded: loaded(), typed: typed() }),
    computation: (now, before) => {
      if (now.typed && now.typed !== before?.source.typed) return now.typed;
      if (now.loaded === before?.source.loaded) return before.value;
      return now.typed && now.loaded.some(({ id }) => id === now.typed?.lineId) ? now.typed : null;
    },
  });

  const isQuiet = quietAfter(() => shown()?.live ?? loaded().some(({ live }) => live));

  return computed(() => {
    const [lines, last, quiet] = [loaded(), shown(), isQuiet()];
    const known = lines.map(line => {
      const now = line.id === last?.lineId ? { ...line, text: last.text, live: last.live } : line;
      return now.live && quiet ? { ...now, live: false } : now;
    });
    const isNew = last !== null && !lines.some(({ id }) => id === last.lineId);
    const all = isNew ? [...known, { id: last.lineId, text: last.text, live: last.live && !quiet, at: '', forYou: false }] : known;
    return all.filter(({ text, live }) => live || text.trim());
  });
}

/**
 * The line that the GM is writing live for everyone, or null, for a page that has no lines of its own. It is only what
 * arrives by itself: nothing is asked for, and what doesn't count any more is gone at once. Call it where `inject` works.
 *
 * @param typed as for {@link readAlong}
 */
export function lineBeingWritten(typed: Signal<JournalTypedLine | null>): Signal<JournalTypedLine | null> {
  const isQuiet = quietAfter(() => typed()?.live === true);
  return computed(() => {
    const line = typed();
    return line?.live && !isQuiet() ? line : null;
  });
}

/** Whether the line has been live for so long without a letter that it isn't any more. The time begins again with whatever `isLive` reads. */
function quietAfter(isLive: () => boolean): Signal<boolean> {
  const isQuiet = signal(false);
  effect(onCleanup => {
    const hasBegun = isLive();
    untracked(() => isQuiet.set(false));
    if (!hasBegun) return;
    const timer = setTimeout(() => isQuiet.set(true), LIVE_FOR_MS);
    onCleanup(() => clearTimeout(timer));
  });
  return isQuiet.asReadonly();
}
