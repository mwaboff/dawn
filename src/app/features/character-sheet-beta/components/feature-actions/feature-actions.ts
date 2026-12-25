import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { AdvantageState, DiceType } from '../../../../shared/models/dice-roller.model';
import {
  ActionButton,
  ActionGroup,
  ActionPress,
  ActionSheet,
  ActionSource,
  SheetUpdate,
} from '../../models/card-action.model';
import { shownGroups } from '../../utils/actions/action-buttons.utils';
import { dieRolled, switchUpdate } from '../../utils/actions/action-press.utils';
import { tokensUpdate, tracksTokens, usesUpdate } from '../../utils/actions/action-state.utils';
import { tokensLabel } from '../../utils/actions/action-text.utils';
import { missingLoadoutText } from '../../utils/actions/loadout.utils';
import { ActionChip } from './components/action-chip/action-chip';
import { ReasonTip } from './components/reason-tip/reason-tip';
import { TokenCounter } from './components/token-counter/token-counter';
import { UseMarker } from './components/use-marker/use-marker';

/**
 * Everything a player can press for one feature: its buttons, limited uses, tokens and effect
 * switch. What to show and what a press does is decided in `utils/actions`; this only draws it.
 */
@Component({
  selector: 'app-feature-actions',
  imports: [ActionChip, ReasonTip, TokenCounter, UseMarker],
  templateUrl: './feature-actions.html',
  styleUrl: './feature-actions.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'group',
    '[attr.aria-label]': "source().name + ' actions'",
    '(keydown.enter)': 'ignoreHeldKey($event)',
  },
})
export class FeatureActions {
  readonly source = input.required<ActionSource>();
  readonly sheet = input.required<ActionSheet>();
  /** False for someone who doesn't own the sheet. They are only offered the rolls. */
  readonly canEdit = input.required<boolean>();
  /** Shows the feature's name, for a card that has more than one. */
  readonly showName = input(false);

  readonly pressed = output<ActionPress>();
  /** A use, a token or a switch set by hand. */
  readonly corrected = output<SheetUpdate>();

  protected readonly groups = computed(() => shownGroups(this.source(), this.sheet(), this.canEdit()));
  /** Null when the feature has no tokens to count. */
  protected readonly counterLabel = computed(() =>
    this.canEdit() && tracksTokens(this.source()) ? tokensLabel(this.source()) : null,
  );
  protected readonly loadoutNotice = computed(() =>
    this.canEdit() ? missingLoadoutText(this.source(), this.sheet()) : null,
  );

  protected dieOf(button: ActionButton): DiceType | null {
    return dieRolled(button, this.source(), this.sheet());
  }

  protected press(button: ActionButton, advantage: AdvantageState | undefined): void {
    this.pressed.emit({ source: this.source(), button, choice: { advantage } });
  }

  protected setUsed({ action }: ActionGroup, used: number): void {
    this.corrected.emit(usesUpdate(action, this.source(), used));
  }

  protected setTokens(tokens: number): void {
    this.corrected.emit(tokensUpdate(this.source(), tokens));
  }

  protected flip({ action, switch: toggle }: ActionGroup): void {
    if (!toggle || toggle.blocked) return;
    this.corrected.emit(switchUpdate(action, toggle, this.source(), !toggle.on));
  }

  /** One press per key press: a held Enter would otherwise go on spending. */
  protected ignoreHeldKey(event: Event): void {
    if ((event as KeyboardEvent).repeat) event.preventDefault();
  }
}
