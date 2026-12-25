import { Data } from '@angular/router';

/** What a page that has nothing to show without a user says instead. */
export interface SignInCopy {
  heading: string;
  text: string;
  /**
   * The page holds nothing that somebody has typed, so the prompt may also replace it while it is open,
   * when the session ends. Other pages stay, and say themselves what could not be saved.
   */
  isForOpenPage?: boolean;
}

export const SIGN_IN = {
  reference: {
    heading: 'Sign in to open the Reference',
    text: 'Look up classes, domain cards, adversaries and gear, even mid-fight.',
    isForOpenPage: true,
  },
  joinCampaign: {
    heading: 'You’re invited to a campaign',
    text: 'Sign in to join your group’s Daggerheart game on Oh Sheet.',
  },
  campaigns: {
    heading: 'Sign in to see your campaigns',
    text: 'Your players, their characters and your next fight, all in one place.',
    isForOpenPage: true,
  },
  createCampaign: {
    heading: 'Sign in to start a campaign',
    text: 'Invite your players with a link and keep everyone’s characters together.',
  },
  campaign: {
    heading: 'Sign in to open this campaign',
    text: 'See who’s playing and what they’re bringing to the table.',
  },
  campaignGmScreen: {
    heading: 'Sign in to open your GM screen',
    text: 'Keep an eye on everyone’s Hit Points, Stress and Hope while you run the game.',
  },
  encounters: {
    heading: 'Sign in to see your encounters',
    text: 'Plan your fights ahead and have them ready on game night.',
    isForOpenPage: true,
  },
  buildEncounter: {
    heading: 'Sign in to build an encounter',
    text: 'Pick your adversaries and watch the Battle Points add up.',
  },
  runEncounter: {
    heading: 'Sign in to run this fight',
    text: 'Every adversary’s Hit Points, Stress and conditions, no sticky notes.',
  },
  createCharacter: {
    heading: 'Sign in to make a character',
    text: 'Choose a class, an ancestry and your cards. The math takes care of itself.',
  },
  character: {
    heading: 'Sign in to open this character',
    text: 'Stats, cards and dice on one sheet, ready to play.',
  },
  levelUp: {
    heading: 'Sign in to level up',
    text: 'New cards, better numbers, same questionable decisions.',
  },
  levelDown: {
    heading: 'Sign in to level down',
    text: 'Take a level back and choose again. No questions asked.',
  },
  createItem: {
    heading: 'Sign in to create an item',
    text: 'Make your own weapons, armor and loot, and share them with your campaign.',
  },
  editItem: {
    heading: 'Sign in to edit this item',
    text: 'Fine-tune your homebrew, down to the last damage die.',
  },
  profile: {
    heading: 'Sign in to see your profile',
    text: 'Your characters, campaigns and homebrew, all under one roof.',
    isForOpenPage: true,
  },
  otherProfile: {
    heading: 'Sign in to see this profile',
    text: 'Meet the player behind the characters.',
    isForOpenPage: true,
  },
  admin: {
    heading: 'Sign in to open the admin area',
    text: 'Where Oh Sheet’s cards and players are looked after.',
  },
} satisfies Record<string, SignInCopy>;

/** The `data` of a route that needs a user. `PageOutlet` shows the prompt in its place. */
export function signIn(page: keyof typeof SIGN_IN): Data {
  return { signIn: SIGN_IN[page] };
}
