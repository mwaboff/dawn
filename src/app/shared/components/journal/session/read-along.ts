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

  const isQuiet = signal(false);
  effect(onCleanup => {
    const isLive = shown()?.live ?? loaded().some(({ live }) => live);
    untracked(() => isQuiet.set(false));
    if (!isLive) return;
    const timer = setTimeout(() => isQuiet.set(true), LIVE_FOR_MS);
    onCleanup(() => clearTimeout(timer));
  });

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
