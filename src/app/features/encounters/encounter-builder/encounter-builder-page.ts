import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';

import { EncounterBuilder } from './encounter-builder';
import { HoldsChanges } from '../../../core/guards/unsaved-changes.guard';

/**
 * The builder's page, for a new encounter and for a saved one. The router keeps this page when
 * only the address changes, so the form, and whatever is being typed in it, stays put when a new
 * encounter gets its own address. It is replaced when that address is of a different encounter, as
 * after a jump in the history. Going from one saved encounter to another builds the whole page anew.
 */
@Component({
  selector: 'app-encounter-builder-page',
  imports: [EncounterBuilder],
  template: `@for (key of [formKey()]; track key) {
    <app-encounter-builder />
  }`,
  styles: ':host { display: block; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EncounterBuilderPage implements HoldsChanges {
  private readonly form = viewChild(EncounterBuilder);
  readonly formKey = signal(0);

  constructor() {
    inject(ActivatedRoute)
      .paramMap.pipe(takeUntilDestroyed())
      .subscribe(params => {
        const form = this.form();
        const id = params.has('id') ? Number(params.get('id')) : null;
        if (form && form.encounterId() !== id) this.formKey.update(key => key + 1);
      });
  }

  canLeave(): boolean | Promise<boolean> {
    return this.form()?.canLeave() ?? true;
  }
}
