import { Injectable } from '@angular/core';

import { JournalAudience } from '../../../models/journal-api.model';
import { KeptOnDevice, newKey } from '../kept-on-device';

/** A line as the GM wants it to be, until the server has it so. */
export interface WaitingLine {
  /** Of a new line, what the server knows a repeat by. Of one that it has already, its id. */
  readonly key: string;
  /** The page of its session. */
  readonly pageId: string;
  /** When the GM asked for it, in ms. */
  readonly at: number;
  readonly text: string;
  /** Who it is for, as the screen shows it. */
  readonly audience: JournalAudience;
  /** Once the server has it. */
  readonly lineId?: string;
  /** Those of the line as the screen showed it when the GM asked for this. Missing if that wasn't known. */
  readonly readers?: string;
  /** The number that its next change gets. */
  readonly step: number;
  /** Who a new one was for when it was first sent. */
  readonly sentTo?: 'GM' | 'ALL';
  readonly isDeleted?: boolean;
  /**
   * Of a new one, or one that was live: the texts besides `text` that the server can have of it from here. With any
   * other it was changed on another device. For that to be noticed, `step` stays the one after the last that was answered.
   */
  readonly ownTexts?: readonly string[];
  /** Everyone still reads along. It is here only while the server doesn't have the last of it. */
  readonly isLive?: boolean;
  /** Why the server has refused it. It isn't sent again until the GM says so. */
  readonly problem?: string;
}

/** A line, or a new one that couldn't be saved, while the GM changes it. */
export interface EditedLine extends Pick<WaitingLine, 'audience' | 'readers'> {
  /** That of the waiting line, or else its id. */
  readonly key: string;
  readonly pageId: string;
  readonly text: string;
  readonly before: string;
}

const FIELD = 'field';
const EDITED = 'edited';

/** The lines of a session that the server doesn't have yet, and what stands in the GM's fields. Tracked like signals. */
@Injectable({ providedIn: 'root' })
export class LineDrafts {
  private readonly kept = new KeptOnDevice('journal-line');

  newKey(): string {
    return newKey();
  }

  /** What stands in the field for a new line. The same in all tabs, so that nothing is sent from two of them. */
  field(campaignId: number): string {
    return this.read(campaignId, FIELD, value => typeof value === 'string') ?? '';
  }

  setField(campaignId: number, text: string): void {
    this.set(campaignId, FIELD, text || null);
  }

  edited(campaignId: number): EditedLine | null {
    return this.read(campaignId, EDITED, isEditedLine);
  }

  setEdited(campaignId: number, line: EditedLine | null): void {
    this.set(campaignId, EDITED, line);
  }

  /** The oldest first: a key begins with the time. */
  waiting(campaignId: number): WaitingLine[] {
    return this.kept.of(campaignId).map(([, raw]) => parse(raw)).filter(isWaitingLine);
  }

  find(campaignId: number, key: string): WaitingLine | null {
    return this.waiting(campaignId).find(line => line.key === key) ?? null;
  }

  put(campaignId: number, line: WaitingLine): void {
    this.set(campaignId, line.key, line);
  }

  /** What the server has said about a line, if it still waits. The GM may have changed it since. */
  learn(campaignId: number, key: string, known: Pick<WaitingLine, 'lineId' | 'readers' | 'step' | 'sentTo'>): void {
    const line = this.find(campaignId, key);
    if (line) this.put(campaignId, { ...line, ...known, step: Math.max(line.step, known.step) });
  }

  remove(campaignId: number, key: string): void {
    this.set(campaignId, key, null);
  }

  /** Whether something would be lost with this tab. */
  hasUnkept(): boolean {
    return this.kept.notKept().length > 0;
  }

  private read<T>(campaignId: number, id: string, isValid: (value: unknown) => value is T): T | null {
    const key = this.kept.key(campaignId, id);
    const raw = this.kept.of(campaignId).find(([other]) => other === key)?.[1];
    const value = raw === undefined ? null : parse(raw);
    return isValid(value) ? value : null;
  }

  private set(campaignId: number, id: string, value: unknown): void {
    const key = this.kept.key(campaignId, id);
    if (value === null) this.kept.remove(key);
    else this.kept.write(key, JSON.stringify(value));
  }
}

/** It was sent for everyone, and no answer came back. */
export function isPerhapsShared({ sentTo, lineId, problem }: WaitingLine): boolean {
  return sentTo === 'ALL' && !lineId && !problem;
}

/** Null for something damaged, which must not keep the Journal from opening. */
function parse(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function isEditedLine(value: unknown): value is EditedLine {
  const line = value as EditedLine | null;
  return typeof line?.key === 'string' && typeof line.text === 'string' && typeof line.pageId === 'string';
}

function isWaitingLine(value: unknown): value is WaitingLine {
  const line = value as WaitingLine | null;
  return isEditedLine(value) && typeof line?.at === 'number' && typeof line.audience?.kind === 'string';
}
