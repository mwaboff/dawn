import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { AdminFeatureAction } from '../../../../../shared/models/feature-action-api.model';
import { FeatureEditService } from '../../../../../shared/services/feature-edit.service';
import { ActionDrafts } from '../../services/action-drafts.service';
import { AdminLookupService } from '../../services/admin-lookup.service';
import { ActionEditor } from './action-editor';

const LANTERN: AdminFeatureAction = {
  id: 41,
  actionType: 'ACTIVE',
  steps: [
    { stepType: 'SPEND_RESOURCE', rendersChip: true, resource: 'HOPE', amount: 1, payer: 'SELF' },
    { stepType: 'ROLL', rendersChip: true, roller: 'SELF', rollType: 'SPELLCAST' },
  ],
};
const WARD: AdminFeatureAction = {
  id: 42,
  actionType: 'PASSIVE',
  label: 'Ward',
  steps: [{
    stepType: 'MODIFY_STAT', rendersChip: false, payer: 'SELF',
    modifier: { target: 'EVASION', operation: 'ADD', value: 1 },
  }],
};

describe('ActionEditor', () => {
  const getActions = vi.fn();

  async function setup() {
    await TestBed.configureTestingModule({
      imports: [ActionEditor],
      providers: [
        ActionDrafts,
        { provide: FeatureEditService, useValue: { getActions } },
        { provide: AdminLookupService, useValue: { list: () => of([{ id: 1, label: 'Ember' }]) } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ActionEditor);
    fixture.componentRef.setInput('featureId', 7);
    fixture.componentRef.setInput('featureType', 'DOMAIN');
    document.body.appendChild(fixture.nativeElement);
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await settle();

    const el: HTMLElement = fixture.nativeElement;
    const text = (selector: string) => [...el.querySelectorAll(selector)].map(e => e.textContent!.replace(/\s+/g, ' ').trim());
    const press = async (name: string) => {
      [...el.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent!).includes(name))!.click();
      await settle();
    };
    const draft = TestBed.inject(ActionDrafts).open(7);
    return { fixture, el, text, press, settle, draft };
  }

  beforeEach(() => getActions.mockReset().mockReturnValue(of([LANTERN, WARD])));
  afterEach(() => TestBed.resetTestingModule());

  it('lists each action with the buttons players get', async () => {
    const { el, text } = await setup();
    expect(getActions).toHaveBeenCalledWith(7);
    expect(text('.row__heading')).toEqual(['Action', 'Always-on effect: Ward']);
    expect(text('.preview')).toEqual(['Spend 1 Hope Cast', '+1 to Evasion']);
    expect(el.querySelectorAll('app-step-form').length).toBe(0);
  });

  it('shows an open action\'s fields and what comes of each step', async () => {
    const { el, text, press } = await setup();
    await press('Spend 1 Hope');
    expect(text('app-step-form .row__heading')).toEqual(['Spend or mark something', 'Roll dice']);
    expect(text('app-step-form .row__summary')).toEqual(['Button: Spend 1 Hope', 'Button: Cast']);
    expect(el.querySelector('select')?.value).toBe('ACTIVE');
  });

  it('says when an action shows nothing on the sheet', async () => {
    getActions.mockReturnValue(of([{ ...LANTERN, steps: [{ stepType: 'NARRATIVE', rendersChip: false, text: 'It glows.' }] }]));
    const { text } = await setup();
    expect(text('.preview')).toEqual(['Nothing on the sheet. Players read the card.']);
  });

  it('adds an action and a step, moving focus to what to fill in', async () => {
    const { text, press, draft } = await setup();
    await press('Add an action');
    expect(document.activeElement?.id).toMatch(/^action-\d+-actionType$/);
    expect(draft.actions().length).toBe(3);

    await press('Add a step');
    expect(document.activeElement?.id).toBe(`step-${draft.actions()[2].steps()[1].key}-stepType`);
    expect(text('app-step-form .row__summary')).toEqual(['Not finished', 'Not finished']);
  });

  it('reorders actions and steps', async () => {
    const { text, press, draft } = await setup();
    await press('Move action 1 down');
    expect(text('.row__heading')).toEqual(['Always-on effect: Ward', 'Action']);

    await press('Spend 1 Hope');
    await press('Move step 2 up');
    expect(draft.request()[1].steps.map(step => step.stepType)).toEqual(['ROLL', 'SPEND_RESOURCE']);
    expect(text('.preview')[1]).toBe('Cast Spend 1 Hope');
  });

  it('warns that removing a saved action deletes what players saved, but not for a new one', async () => {
    const { text, press } = await setup();
    await press('Remove action 1');
    expect(text('.row__removed')[0]).toContain('What players have saved for it, such as spent uses, is deleted too.');

    await press('Undo');
    await press('Add an action');
    await press('Remove action 3');
    expect(text('.row__removed')[0]).not.toContain('players');
  });

  it('edits the materials of a craft step', async () => {
    getActions.mockReturnValue(of([{ ...LANTERN, steps: [{ stepType: 'CRAFT', rendersChip: false, materials: [] }] }]));
    const { el, press, draft } = await setup();
    await press('Action');
    await press('Craft something');
    await press('Add a material');
    expect(el.querySelectorAll('.step__material').length).toBe(1);

    await press('Remove material 1');
    expect(draft.actions()[0].steps()[0].materials()).toEqual([]);
  });

  it('says there are no actions yet', async () => {
    getActions.mockReturnValue(of([]));
    const { text } = await setup();
    expect(text('.actions__empty')).toEqual(['No actions yet. Players only read the feature\'s text.']);
  });

  it('says that it is loading, and offers to try again when that fails', async () => {
    const pending = new Subject<AdminFeatureAction[]>();
    getActions.mockReturnValue(pending);
    const { text, press, settle } = await setup();
    expect(text('[role="status"]')).toEqual(['Loading actions...']);

    pending.error(new Error('offline'));
    await settle();
    expect(text('.notice')[0]).toContain('The actions couldn\'t be loaded.');

    getActions.mockReturnValue(of([WARD]));
    await press('Try again');
    expect(text('.row__heading')).toEqual(['Always-on effect: Ward']);
  });

  it('shows why a save failed and moves focus to the first marked field', async () => {
    const { text, press, settle, draft } = await setup();
    await press('Add an action');
    draft.validate();
    draft.needsAttention.set(true);
    await settle();

    expect(text('.notice')).toEqual(['Nothing was saved yet. Finish the marked fields first.']);
    expect(document.activeElement?.id).toMatch(/^step-\d+-stepType$/);
    expect(document.activeElement?.getAttribute('aria-invalid')).toBe('true');
  });

  it('keeps a server error beside its field when the row was closed, and while tabbing past', async () => {
    const { el, text, press, settle, draft } = await setup();
    draft.showError(new HttpErrorResponse({ status: 400, error: { fieldErrors: { 'actions[0].label': 'too odd' } } }));
    await settle();
    el.querySelector<HTMLInputElement>('input[id$="-label"]')!.dispatchEvent(new Event('blur'));
    await settle();
    expect(text('.field-error')).toEqual(['too odd']);

    await press('Spend 1 Hope');
    await press('Spend 1 Hope');
    expect(text('.field-error')).toEqual(['too odd']);
  });

  it('moves focus to the reason when no field is marked', async () => {
    const { settle, draft } = await setup();
    draft.showError(null);
    draft.needsAttention.set(true);
    await settle();
    expect(document.activeElement?.textContent).toContain('The actions weren\'t saved.');
  });

  it('lets the admin choose between two versions', async () => {
    const { text, press, settle, draft } = await setup();
    draft.theirs.set([WARD]);
    await settle();
    expect(text('.notice')[0]).toContain('Someone else changed these actions');

    await press('Discard mine and load theirs');
    expect(text('.row__heading')).toEqual(['Always-on effect: Ward']);
    expect(document.activeElement?.textContent).toBe('Actions');

    draft.theirs.set([LANTERN]);
    await settle();
    await press('Keep mine');
    expect(text('.row__heading')).toEqual(['Always-on effect: Ward']);
    expect(text('.notice')).toEqual([]);
  });

  it('warns when the feature type is changed while there are actions', async () => {
    const { fixture, text, settle } = await setup();
    fixture.componentRef.setInput('featureType', 'CLASS');
    await settle();
    expect(text('.notice')[0]).toContain('Only domain features can have actions.');
  });

  it('cannot be changed while saving', async () => {
    const { fixture, el, settle } = await setup();
    fixture.componentRef.setInput('saving', true);
    await settle();
    expect(el.querySelector('fieldset')!.disabled).toBe(true);
  });

  it('can still be edited when the domains could not be loaded', async () => {
    TestBed.overrideProvider(AdminLookupService, { useValue: { list: () => throwError(() => new Error('offline')) } });
    const { text } = await setup();
    expect(text('.row__heading').length).toBe(2);
  });
});
