import { HttpErrorResponse } from '@angular/common/http';
import { computed, signal } from '@angular/core';
import { AdminFeatureAction } from '../../../../../../shared/models/feature-action-api.model';
import { ActionDraft, keptRows, movedRow } from './action-draft';
import { placeErrors } from './action-errors.utils';

export type DraftStatus = 'loading' | 'failed' | 'ready';

const FAILED = 'The actions weren\'t saved. Check your connection and try again. Your changes are still here.';
const SIGNED_OUT = 'You\'ve been signed out, so nothing was saved. Sign in again in another tab, then save here.';

/** The actions of one feature while an admin edits them, next to what the server last sent. */
export class FeatureDraft {
  readonly status = signal<DraftStatus>('loading');
  readonly actions = signal<ActionDraft[]>([]);
  /** What the server holds, if someone else changed it since it was loaded here. */
  readonly theirs = signal<AdminFeatureAction[] | null>(null);
  /** Why the last save failed, where no field can say so. */
  readonly problems = signal<string[]>([]);
  /** Asks the editor to move focus to the first problem. */
  readonly needsAttention = signal(false);

  private readonly saved = signal<AdminFeatureAction[]>([]);
  private readonly unchanged = signal('[]');
  private domains: readonly string[] = [];

  readonly keptActions = computed(() => keptRows(this.actions()));
  readonly request = computed(() => this.keptActions().map(action => action.request()));
  /** An empty field isn't sent, so an action that isn't finished may look unchanged. */
  readonly dirty = computed(() =>
    JSON.stringify(this.request()) !== this.unchanged() || this.keptActions().some(action => !action.complete()));

  /** How many saved actions the next save deletes, with what players have saved for them. */
  readonly deletions = computed(() => {
    const kept = new Set(this.request().map(action => action.id));
    return this.saved().filter(action => !kept.has(action.id)).length;
  });

  load(actions: AdminFeatureAction[], domains: readonly string[]): void {
    this.domains = domains;
    this.saved.set(actions);
    this.actions.set(actions.map(action => new ActionDraft(action, domains)));
    this.unchanged.set(JSON.stringify(this.request()));
    this.problems.set([]);
    this.theirs.set(null);
    this.status.set('ready');
  }

  addAction(): ActionDraft {
    const action = new ActionDraft({ actionType: 'ACTIVE', steps: [] }, this.domains);
    action.open.set(true);
    action.addStep();
    this.actions.update(actions => [...actions, action]);
    return action;
  }

  moveAction(action: ActionDraft, by: -1 | 1): void {
    this.actions.update(actions => movedRow(actions, action, by));
  }

  /** True when everything required is filled in. Marks and opens whatever isn't. */
  validate(): boolean {
    const valid = this.keptActions().map(action => action.validate()).every(Boolean);
    this.problems.set(valid ? [] : ['Nothing was saved yet. Finish the marked fields first.']);
    return valid;
  }

  /** Takes over the IDs the server gave, and leaves the open rows as they are. */
  markSaved(actions: AdminFeatureAction[]): void {
    this.actions.set(this.keptActions());
    this.actions().forEach((action, index) => action.markSaved(actions[index].id));
    this.saved.set(actions);
    this.unchanged.set(JSON.stringify(this.request()));
    this.problems.set([]);
  }

  changedElsewhere(current: AdminFeatureAction[]): boolean {
    return fingerprint(current) !== fingerprint(this.saved());
  }

  takeTheirs(): void {
    this.load(this.theirs() ?? [], this.domains);
  }

  /** The next save replaces their version. An action they deleted is added again, as a new one. */
  keepMine(): void {
    const theirs = this.theirs() ?? [];
    const ids = new Set(theirs.map(action => action.id));
    for (const action of this.actions()) {
      if (!ids.has(action.id())) action.id.set(undefined);
    }
    this.saved.set(theirs);
    this.theirs.set(null);
  }

  showError(error: unknown): void {
    const { status, error: body } = error instanceof HttpErrorResponse ? error : { status: 0, error: null };
    if (status === 0 || !body?.fieldErrors) {
      this.problems.set([status === 401 ? SIGNED_OUT : (status > 0 && body?.message) || FAILED]);
      return;
    }
    const unplaced = placeErrors(body.fieldErrors, this.keptActions());
    const anyMarked = unplaced.length < Object.keys(body.fieldErrors).length;
    const next = anyMarked ? 'Correct the marked fields and save again.' : 'The server gave this reason:';
    this.problems.set([`The actions weren't saved. ${next}`, ...unplaced]);
  }
}

/** Steps get new IDs on every save, so those say nothing about whether the actions changed. */
function fingerprint(actions: AdminFeatureAction[]): string {
  return JSON.stringify(actions, (key, value: unknown) =>
    key === 'steps' ? (value as { id?: number }[]).map(step => ({ ...step, id: undefined })) : value);
}
