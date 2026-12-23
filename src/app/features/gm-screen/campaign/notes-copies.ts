/** Notes typed on this device that the server hasn't confirmed yet. */
export interface NotesCopy {
  readonly text: string;
  /** The version of the stored notes that the text started from. */
  readonly version: number;
  /** Text that was sent without an answer coming back, so the server may or may not have it. */
  readonly unanswered: string | null;
}

/**
 * Keeps unsaved notes on the device. Copies belong to one user and one campaign, so the page never
 * shows them to somebody else on the same computer.
 *
 * Each open page has a copy of its own, because a GM can have the campaign open in two tabs. A page
 * takes over the copies it finds, which were left by a page that was closed or crashed.
 */
export class NotesCopies {
  private readonly prefix: string;
  private readonly ownKey: string;
  private takenOver: readonly string[] = [];

  constructor(userId: number, campaignId: number) {
    this.prefix = `gm-notes:${userId}:${campaignId}:`;
    // The time comes first, so that sorting the keys puts the oldest copy first.
    this.ownKey = `${this.prefix}${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  takeOver(): NotesCopy[] {
    try {
      this.takenOver = Object.keys(localStorage).filter(key => key.startsWith(this.prefix)).sort();
      return this.takenOver.map(key => parse(localStorage.getItem(key))).filter(copy => copy !== null);
    } catch {
      return [];
    }
  }

  /** @returns whether it worked. Storage can be full or blocked. */
  write(copy: NotesCopy): boolean {
    try {
      localStorage.setItem(this.ownKey, JSON.stringify(copy));
      this.removeTakenOver();
      return true;
    } catch {
      return false;
    }
  }

  clear(): void {
    try {
      localStorage.removeItem(this.ownKey);
      this.removeTakenOver();
    } catch {
      // Blocked storage holds no copy either.
    }
  }

  private removeTakenOver(): void {
    this.takenOver.forEach(key => localStorage.removeItem(key));
    this.takenOver = [];
  }
}

function parse(raw: string | null): NotesCopy | null {
  try {
    const { text, version, unanswered } = JSON.parse(raw ?? '') as Partial<NotesCopy>;
    if (typeof text !== 'string' || typeof version !== 'number') return null;
    return { text, version, unanswered: typeof unanswered === 'string' ? unanswered : null };
  } catch {
    return null;
  }
}
