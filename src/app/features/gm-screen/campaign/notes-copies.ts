import { Injectable } from '@angular/core';

export interface StoredNotes {
  readonly text: string;
  readonly version: number;
}

/** Notes typed on this device that the server hasn't confirmed yet. */
export interface NotesCopy {
  readonly text: string;
  /** The version of the stored notes that the text started from. */
  readonly version: number;
  /** Text that was sent without an answer coming back, so the server may or may not have it. */
  readonly unanswered: string | null;
}

/** What the GM screens opened one after the other in this tab know of each other. A reload ends it. */
@Injectable({ providedIn: 'root' })
export class NotesMemory {
  readonly lastSaved = new Map<string, StoredNotes>();
  /** Copies the device couldn't keep. */
  readonly unkept = new Map<string, string>();
  readonly takenOver = new Set<string>();
}

/**
 * Keeps unsaved notes on the device. Copies belong to one user and one campaign, so the page never
 * shows them to somebody else on the same computer.
 *
 * Each open page has a copy of its own, because a GM can have the campaign open in two tabs. A page
 * takes over the copies it finds: from a page that crashed or was closed, or from one the GM just left
 * that is still saving.
 */
export class NotesCopies {
  private readonly prefix: string;
  private readonly ownKey: string;
  private isKept = false;
  private found: readonly string[] = [];

  constructor(userId: number, campaignId: number, private readonly memory: NotesMemory) {
    this.prefix = `gm-notes:${userId}:${campaignId}:`;
    // The time comes first, so that sorting the keys puts the oldest copy first.
    this.ownKey = `${this.prefix}${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  /** The last notes that a page in this tab saved. */
  get lastSaved(): StoredNotes | undefined {
    return this.memory.lastSaved.get(this.prefix);
  }

  rememberSaved(notes: StoredNotes): void {
    if (notes.version > (this.lastSaved?.version ?? 0)) this.memory.lastSaved.set(this.prefix, notes);
  }

  takeOver(): NotesCopy[] {
    const copies = new Map([...keptCopies(this.prefix), ...this.memory.unkept].filter(([key]) => key.startsWith(this.prefix)));
    this.found = [...copies.keys()].sort();
    // One that was taken over before is only still there because the device couldn't keep the next one.
    const current = this.found.filter(key => !this.memory.takenOver.has(key));
    current.forEach(key => this.memory.takenOver.add(key));
    return current.map(key => parse(copies.get(key))).filter(copy => copy !== null);
  }

  /** Whether a page opened later took over this one's copy, and with it the saving. */
  isTakenOver(): boolean {
    if (this.memory.takenOver.has(this.ownKey)) return true;
    try {
      return this.isKept && localStorage.getItem(this.ownKey) === null;
    } catch {
      return false;
    }
  }

  /** @returns whether the device kept it. Storage can be full or blocked. */
  write(copy: NotesCopy): boolean {
    const raw = JSON.stringify(copy);
    try {
      localStorage.setItem(this.ownKey, raw);
      this.isKept = true;
      this.memory.unkept.delete(this.ownKey);
      this.removeFound();
    } catch {
      this.isKept = false;
      this.memory.unkept.set(this.ownKey, raw);
    }
    return this.isKept;
  }

  clear(): void {
    this.isKept = false;
    this.memory.unkept.delete(this.ownKey);
    try {
      localStorage.removeItem(this.ownKey);
      this.removeFound();
    } catch {
      // Blocked storage holds no copy either.
    }
  }

  private removeFound(): void {
    this.found.forEach(key => {
      localStorage.removeItem(key);
      this.memory.unkept.delete(key);
    });
    this.found = [];
  }
}

function keptCopies(prefix: string): [string, string][] {
  try {
    return Object.keys(localStorage)
      .filter(key => key.startsWith(prefix))
      .map(key => [key, localStorage.getItem(key) ?? '']);
  } catch {
    return [];
  }
}

function parse(raw = ''): NotesCopy | null {
  try {
    const { text, version, unanswered } = JSON.parse(raw) as Partial<NotesCopy>;
    if (typeof text !== 'string' || typeof version !== 'number') return null;
    return { text, version, unanswered: typeof unanswered === 'string' ? unanswered : null };
  } catch {
    return null;
  }
}
