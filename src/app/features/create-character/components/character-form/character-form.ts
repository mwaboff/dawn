import { Component, ChangeDetectionStrategy, ElementRef, effect, inject, input, output, viewChild } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { CharacterFormField, CharacterSelections } from '../../models/create-character.model';
import { SheetLayout } from '../../../../shared/models/preferences.model';
import { SelectionsSummary } from './components/selections-summary/selections-summary';

@Component({
  selector: 'app-character-form',
  imports: [ReactiveFormsModule, SelectionsSummary],
  templateUrl: './character-form.html',
  styleUrl: './character-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.character-form--beta]': "layout() === 'beta'" },
})
export class CharacterForm {
  private readonly fb = inject(FormBuilder);
  private readonly nameInput = viewChild.required<ElementRef<HTMLInputElement>>('nameInput');

  /** Beta puts these fields in the character header, which already shows the choices made. */
  readonly layout = input<SheetLayout>('classic');
  readonly selections = input<CharacterSelections>({});

  readonly locked = input<boolean>(false);

  readonly nameChanged = output<string>();
  readonly pronounsChanged = output<string>();

  readonly characterForm = this.fb.nonNullable.group({
    name: ['', [Validators.required]],
    pronouns: [''],
  });

  constructor() {
    effect(() => {
      if (this.locked()) {
        this.characterForm.disable({ emitEvent: false });
      } else {
        this.characterForm.enable({ emitEvent: false });
      }
    });

    this.characterForm.controls.name.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(name => this.nameChanged.emit(name));

    this.characterForm.controls.pronouns.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(pronouns => this.pronounsChanged.emit(pronouns));
  }

  focusName(): void {
    this.nameInput().nativeElement.focus();
  }

  isFieldInvalid(fieldName: CharacterFormField): boolean {
    const control = this.characterForm.controls[fieldName];
    return control.invalid && control.touched;
  }
}
