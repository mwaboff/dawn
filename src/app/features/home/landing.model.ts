export interface LandingShot {
  /** Base name of the exported files in `public/landing/`. */
  name: string;
  alt: string;
}

export interface LandingStep {
  title: string;
  body: string;
  shot: LandingShot;
}

export interface LandingChapter {
  id: string;
  title: string;
  /** Which of the Duality Dice marks the chapter: Hope for players, Fear for Game Masters. */
  die: 'hope' | 'fear';
  steps: LandingStep[];
}

export interface LandingFeature {
  title: string;
  description: string;
}

export interface LandingCta {
  label: string;
  route: string;
  variant: 'primary' | 'secondary';
}

/** Widths each desktop shot is exported at: `{name}-{width}.webp`, and `{name}.webp` for the largest. */
export const LANDING_SHOT_WIDTHS = [1080, 1620, 2160] as const;

export const LANDING_CTAS: LandingCta[] = [
  { label: 'Make a Character', route: '/auth', variant: 'primary' },
  { label: 'Look Up a Rule', route: '/gm-screen', variant: 'secondary' },
];

export const HERO_SHOT: LandingShot = {
  name: 'hero-sheet',
  alt: 'The character sheet of Corvane Ashmantle, a level 5 Guardian, with his Evasion, Armor and trait modifiers.',
};

export const LANDING_CHAPTERS: LandingChapter[] = [
  {
    id: 'players',
    title: 'For the players',
    die: 'hope',
    steps: [
      {
        title: 'No more passing the book around',
        body: 'Classes, ancestries and cards are all there to read. Pick what sounds like trouble, and your Evasion and Hit Points fill themselves in.',
        shot: {
          name: 'step-build',
          alt: 'Vessa Thornwild, a level 1 Sorcerer, on the domain cards step. Both cards are picked, and her Evasion, Armor and Hit Points are filled in.',
        },
      },
      {
        title: 'Tap Strength. Roll with Hope.',
        body: 'Results may vary. The +4 won’t.',
        shot: {
          name: 'step-play',
          alt: 'The dice roller after a Strength roll. It shows the total, a result with Hope, and the +4 it added.',
        },
      },
      {
        title: 'Level up before the pizza arrives',
        body: 'See what every choice changes before you commit. Regret it anyway? Level back down.',
        shot: {
          name: 'step-grow',
          alt: 'Taking a Guardian from level 5 to 6. Two advancements raise Hit Points from 9 to 10 and Stress from 6 to 7.',
        },
      },
    ],
  },
  {
    id: 'game-masters',
    title: 'Behind the GM screen',
    die: 'fear',
    steps: [
      {
        title: 'Pell says it’s fine',
        body: 'Pell is out of Armor. What your players mark on their sheets shows up on your screen seconds later.',
        shot: {
          name: 'step-gather',
          alt: 'A campaign’s GM screen, with the Fear counter and the Evasion, thresholds, Hit Points, Stress, Armor and Hope of four characters. Pell Cinderwick has no Armor left.',
        },
      },
      {
        title: 'Room for one more ghost',
        body: 'Three Battle Points left, to be exact. The builder keeps count, so if the fight turns brutal, you meant it.',
        shot: {
          name: 'step-plan',
          alt: 'A fight in the encounter builder. A bar shows 11 of 14 Battle Points spent and 3 left.',
        },
      },
      {
        title: 'Which sentry was Vulnerable again?',
        body: 'Sentry B. Every adversary keeps its own Hit Points, Stress and conditions, and its attack is right there to roll.',
        shot: {
          name: 'step-command',
          alt: 'A fight in progress. Each adversary shows its Difficulty, thresholds, Hit Points and Stress. Drowned Sentry A is defeated and Drowned Sentry B is Vulnerable.',
        },
      },
    ],
  },
];

export const LANDING_FEATURES: LandingFeature[] = [
  {
    title: 'The Codex',
    description: 'Classes, domain cards, adversaries and gear, for when you should be doing something else.',
  },
  {
    title: 'The rules',
    description: 'Settle the argument, then get back to the fight. No account needed.',
  },
  {
    title: 'Homebrew',
    description: 'Make your own weapons, armor and loot, and share them with your campaign. Cursed spoons welcome.',
  },
];
