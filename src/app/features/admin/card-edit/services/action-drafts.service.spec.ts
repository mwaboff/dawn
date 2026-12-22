import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { AdminFeatureAction } from '../../../../shared/models/feature-action-api.model';
import { FeatureEditService } from '../../../../shared/services/feature-edit.service';
import { ActionDrafts } from './action-drafts.service';
import { AdminLookupService } from './admin-lookup.service';

const action = (id: number): AdminFeatureAction => ({
  id, actionType: 'ACTIVE', requiresGm: false, vaultOnUse: false,
  steps: [{ stepType: 'NARRATIVE', rendersChip: false, text: 'It glows.' }],
});

describe('ActionDrafts', () => {
  const getActions = vi.fn();
  const replaceActions = vi.fn();
  let drafts: ActionDrafts;

  beforeEach(() => {
    getActions.mockReset().mockImplementation((featureId: number) => of([action(featureId * 10), action(featureId * 10 + 1)]));
    replaceActions.mockReset().mockImplementation((_id: number, actions: AdminFeatureAction[]) => of(actions));
    TestBed.configureTestingModule({
      providers: [
        ActionDrafts,
        { provide: FeatureEditService, useValue: { getActions, replaceActions } },
        { provide: AdminLookupService, useValue: { list: () => of([]) } },
      ],
    });
    drafts = TestBed.inject(ActionDrafts);
  });

  /** Swaps the two actions of a feature, the simplest change there is. */
  function change(featureId: number): void {
    const draft = drafts.open(featureId);
    draft.moveAction(draft.actions()[0], 1);
  }

  function save(): number[] {
    let failed: number[] | undefined;
    drafts.save().subscribe(ids => (failed = ids));
    return failed!;
  }

  it('loads a feature once and keeps its draft', () => {
    const draft = drafts.open(1);
    change(1);
    expect(drafts.open(1)).toBe(draft);
    expect(getActions).toHaveBeenCalledTimes(1);
    expect(drafts.dirty()).toBe(true);
  });

  it('saves only the features that changed', () => {
    drafts.open(1);
    change(2);
    expect(save()).toEqual([]);
    expect(replaceActions).toHaveBeenCalledTimes(1);
    expect(replaceActions.mock.calls[0][0]).toBe(2);
    expect(replaceActions.mock.calls[0][1].map((a: AdminFeatureAction) => a.id)).toEqual([21, 20]);
    expect(drafts.dirty()).toBe(false);
  });

  it('sends nothing at all while a field is missing', () => {
    change(1);
    drafts.open(2).addAction();
    expect(save()).toEqual([2]);
    expect(replaceActions).not.toHaveBeenCalled();
    expect(drafts.open(2).needsAttention()).toBe(true);
  });

  it('does not overwrite what someone else changed', () => {
    change(1);
    getActions.mockReturnValue(of([action(10)]));
    expect(save()).toEqual([1]);
    expect(replaceActions).not.toHaveBeenCalled();
    expect(drafts.open(1).theirs()).toEqual([action(10)]);
    expect(drafts.dirty()).toBe(true);
  });

  it('keeps what failed and saves the rest', () => {
    change(1);
    change(2);
    replaceActions.mockImplementationOnce(() => throwError(() => new HttpErrorResponse({ status: 400, error: { message: 'No.' } })));
    expect(save()).toEqual([1]);
    expect([drafts.open(1).dirty(), drafts.open(2).dirty()]).toEqual([true, false]);
    expect(drafts.open(1).problems()).toEqual(['No.']);
  });

  it('counts the actions a save would delete, and forgets a deleted feature', () => {
    drafts.open(1).actions()[0].removed.set(true);
    drafts.open(2).actions()[0].removed.set(true);
    expect(drafts.deletions()).toBe(2);

    drafts.discard(1);
    expect(drafts.deletions()).toBe(1);
  });

  it('says when a feature could not be loaded', () => {
    getActions.mockReturnValue(throwError(() => new Error('offline')));
    expect(drafts.open(1).status()).toBe('failed');
    expect(drafts.dirty()).toBe(false);
  });
});
