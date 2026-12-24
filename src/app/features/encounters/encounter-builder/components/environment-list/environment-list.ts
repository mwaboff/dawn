import {
  ChangeDetectionStrategy, Component, ElementRef, Injector, computed, inject, input, output, signal, viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { AuthService } from '../../../../../core/services/auth.service';
import { CardData } from '../../../../../shared/components/daggerheart-card/daggerheart-card.model';
import { SaveProblem } from '../../../../../shared/components/save-problem/save-problem';
import { EnvironmentService } from '../../../../../shared/services/environment.service';
import { focusAfterRender } from '../../../../../shared/utils/focus.utils';
import { TIERS } from '../../../../../shared/utils/tier.utils';
import { EnvironmentRow } from '../environment-row/environment-row';


interface EnvironmentEntry {
  card: CardData;
  tier: number;
  name: string;
  text: string;
}

/** Every environment in one list to search and choose the scene of the fight from. */
@Component({
  selector: 'app-environment-list',
  templateUrl: './environment-list.html',
  styleUrl: './environment-list.css',
  imports: [EnvironmentRow, SaveProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnvironmentList {
  private readonly environmentService = inject(EnvironmentService);
  private readonly authService = inject(AuthService);
  private readonly injector = inject(Injector);

  readonly chosenId = input<number>();
  /** Nothing when the chosen one is taken out again. */
  readonly chosen = output<CardData | undefined>();

  private readonly searchBox = viewChild.required<ElementRef<HTMLElement>>('searchBox');
  private readonly summaryText = viewChild.required<ElementRef<HTMLElement>>('summaryText');

  readonly environments = rxResource({
    params: () => this.authService.user()?.id,
    stream: () => this.environmentService.getAllEnvironments(),
  });

  readonly tierOptions = TIERS;
  readonly search = signal('');
  readonly tiers = signal<readonly number[]>([]);
  readonly openId = signal<number | null>(null);

  private readonly entries = computed(() =>
    toEntries(this.environments.hasValue() ? this.environments.value() : []));
  readonly hasFilters = computed(() => !!this.search().trim() || this.tiers().length > 0);

  /** In order of name, with matches in the name before those in a text. */
  readonly visible = computed(() => {
    const words = this.search().toLowerCase().split(/\s+/).filter(Boolean);
    const found = this.entries().filter(({ tier, text }) =>
      (!this.tiers().length || this.tiers().includes(tier)) && words.every(word => text.includes(word)));
    const inName = ({ name }: EnvironmentEntry) => words.every(word => name.includes(word));
    return [...found.filter(inName), ...found.filter(entry => !inName(entry))].map(({ card }) => card);
  });

  readonly summary = computed(() => {
    if (this.environments.error()) return '';
    if (!this.environments.hasValue()) return 'Loading environments…';
    const total = this.entries().length;
    return this.hasFilters() ? `${this.visible().length} of ${total} environments` : `${total} environments`;
  });

  /** For a button elsewhere that opens this list. */
  focusSearch(): void {
    focusAfterRender(this.searchBox, this.injector);
  }

  onSearchInput(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
  }

  toggleTier(tier: number): void {
    this.tiers.update(tiers => tiers.includes(tier) ? tiers.filter(other => other !== tier) : [...tiers, tier]);
  }

  toggleRow(id: number): void {
    this.openId.update(openId => (openId === id ? null : id));
  }

  /** The button that was pressed goes away, so focus moves to the line that says what is shown now. */
  clearFilters(): void {
    this.search.set('');
    this.tiers.set([]);
    focusAfterRender(this.summaryText, this.injector);
  }

  retry(): void {
    this.environments.reload();
    focusAfterRender(this.summaryText, this.injector);
  }
}

/** Leaves out environments whose book the user can't see: they have no name to choose by. */
function toEntries(cards: readonly CardData[]): EnvironmentEntry[] {
  return cards
    .filter(card => !card.restricted)
    .map(card => ({
      card,
      tier: Number(card.metadata?.['tier']),
      name: card.name.toLowerCase(),
      text: [
        card.name, card.subtitle, card.description, card.metadata?.['impulses'], card.metadata?.['potentialAdversaries'],
        ...(card.features ?? []).flatMap(feature => [feature.name, feature.description]),
      ].filter(Boolean).join('\n').toLowerCase(),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
