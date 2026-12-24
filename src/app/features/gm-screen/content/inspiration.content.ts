import { GmPanelDef } from '../models/gm-panel.model';

/**
 * Table-facing inspiration prompts rather than hard rules: ways to hand out a consequence.
 *
 * Meant for a success with Fear, but every entry reads the same on a failure with Hope — the other
 * outcome where the PCs get a consequence — so the panel is titled for the job rather than the die
 * result. It sits next to `action-roll-results` because that is the table
 * you are looking at when you need it.
 *
 * The per-trait outcome examples that used to live here were four repetitions of the same three
 * outcomes. They now appear once, in `roll-result-examples`.
 */
export const INSPIRATION_PANELS: readonly GmPanelDef[] = [
  {
    id: 'success-with-fear',
    title: 'Consequence Menu',
    category: 'Rolls & Resolution',
    defaultOrder: 15,
    keywords: [
      'cost',
      'consequence',
      'catch',
      'complication',
      'fear forward',
      'countdown',
      'success with fear',
      'failure with hope',
    ],
    body: {
      blocks: [
        {
          kind: 'text',
          paragraphs: [
            'Ways to charge for a success with Fear or a failure with Hope — the results where the PCs still owe you something.',
          ],
        },
        {
          kind: 'keyValue',
          entries: [
            {
              key: 'Make players spend a resource',
              value:
                'Charge a Stress for the strain, a Hope to stay steady, an Armor Slot for the splinters, or a promise to repay.',
            },
            {
              key: 'Spotlight the adversary',
              value:
                'A second archer steps onto the balcony; the cult leader notices who broke the seal; the beast you drove off was running from something bigger; the clerk believes you, and wants you to meet the captain.',
            },
            {
              key: '"Fear forward"',
              value:
                'A small problem one PC is built to solve: a jammed lock for the tinkerer, a split trail for the tracker, a falling gate for the strongest arm.',
            },
            {
              key: '…another path closes',
              value:
                'Remove an option, ideally the one you’re least ready for: the ferry leaves early, the friendly clerk goes home, the back stair gives way.',
            },
            {
              key: 'Nothing bad happens…right?',
              value:
                'Say so, a little too cheerfully, and let them sweat. Do it rarely. Bank the Fear, or spend it out of sight: a messenger rides for help, a lock clicks below, a countdown starts.',
            },
          ],
        },
        {
          kind: 'callout',
          tone: 'fear',
          text: 'Whatever the price, a success stays a success.',
        },
      ],
    },
  },
];
