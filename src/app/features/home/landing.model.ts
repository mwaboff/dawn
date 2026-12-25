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
  { label: 'See the GM Screen', route: '/gm-screen', variant: 'secondary' },
];

export const HERO_SHOT: LandingShot = {
  name: 'hero-sheet',
  alt: 'The sheet of a level 5 Guardian, with trait modifiers, damage thresholds, Hit Points, Armor and Hope.',
};

export const LANDING_CHAPTERS: LandingChapter[] = [
  {
    id: 'players',
    title: 'For players',
    die: 'hope',
    steps: [
      {
        title: 'Make a character',
        body: 'Read the cards, pick what you like, and your Evasion, Armor and Hit Points fill in as you go. Not sure about your traits? Every class comes with a suggested set.',
        shot: {
          name: 'step-build',
          alt: 'Vessa Thornwild, a level 1 Sorcerer, on the domain cards step. Her Evasion, Armor and Hit Points are already filled in.',
        },
      },
      {
        title: 'Roll from your sheet',
        body: 'Tap a trait to roll your Duality Dice, modifier included. Weapon damage is one tap too. Your Evasion, Armor and damage thresholds already count your gear.',
        shot: {
          name: 'step-play',
          alt: 'The dice roller after a Strength roll. It shows the total, a result with Hope, and the +4 it added.',
        },
      },
      {
        title: 'Level up, no page flipping',
        body: 'You see what each advancement changes before you commit, and you’re only offered domain cards you can take. Picked wrong? Level Down undoes it.',
        shot: {
          name: 'step-grow',
          alt: 'Taking a Guardian from level 5 to 6. Two advancements raise Hit Points from 9 to 10 and Stress from 6 to 7.',
        },
      },
    ],
  },
  {
    id: 'game-masters',
    title: 'For Game Masters',
    die: 'fear',
    steps: [
      {
        title: 'Keep an eye on the party',
        body: 'Send each player an invite link. Once their characters are in, you’ll see everyone’s Hit Points, Stress and Hope on one screen, with your Fear, countdowns and notes.',
        shot: {
          name: 'step-gather',
          alt: 'A campaign’s GM screen, listing four level 5 characters with their Evasion, Hit Points, Stress, Hope and damage thresholds.',
        },
      },
      {
        title: 'Build the fight, then run it',
        body: 'Pick your adversaries and the Battle Points add up as you go. At the table, mark Hit Points and Stress for each one, and open it to read what it can do.',
        shot: {
          name: 'step-command',
          alt: 'A fight called The Drowned Bell Tolls, with four of five adversaries standing. Each row shows Difficulty, Hit Points, Stress and thresholds.',
        },
      },
    ],
  },
];

export const LANDING_FEATURES: LandingFeature[] = [
  {
    title: 'The Codex',
    description: 'Look up classes, domain cards, adversaries, gear and more.',
  },
  {
    title: 'GM Screen',
    description: 'Look up rolls, conditions, rests and GM moves in the middle of a session, and pin what you need most.',
  },
  {
    title: 'Homebrew',
    description: 'Make your own weapons, armor and loot, and share them with your campaign.',
  },
];
