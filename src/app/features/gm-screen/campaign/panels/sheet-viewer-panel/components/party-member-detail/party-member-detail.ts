import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { CharacterSheetView, WeaponDisplay } from '../../../../../../character-sheet/models/character-sheet-view.model';
import { signed } from '../../../../../../../shared/utils/signed.utils';
import { armorSlots } from '../../party-numbers';

/**
 * The rest of one party member's sheet, read-only, below their HP and Stress.
 *
 * Editing is deliberately absent: NPC editing from the GM screen needs a campaign-aware
 * `CharacterSheetService.validateAccess` on the backend first.
 */
@Component({
  selector: 'app-party-member-detail',
  templateUrl: './party-member-detail.html',
  styleUrl: './party-member-detail.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PartyMemberDetail {
  readonly sheet = input.required<CharacterSheetView>();

  readonly equippedWeapons = computed(() =>
    [this.sheet().activePrimaryWeapon, this.sheet().activeSecondaryWeapon].filter(
      (weapon): weapon is WeaponDisplay => weapon !== null,
    ),
  );

  readonly armorSlots = computed(() => armorSlots(this.sheet()));

  readonly signed = signed;
}
