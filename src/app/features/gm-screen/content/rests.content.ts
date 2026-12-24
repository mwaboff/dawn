import { GmPanelDef } from '../models/gm-panel.model';

export const REST_PANELS: readonly GmPanelDef[] = [
  {
    id: 'rests',
    title: 'Short Rest & Long Rest',
    category: 'Downtime',
    defaultOrder: 140,
    keywords: [
      'downtime',
      'recover',
      'heal',
      'healing',
      'loadout',
      'vault',
      'domain cards',
      'swap cards',
      'project',
      'countdown',
      'refresh',
      'time skip',
      'camp',
      'montage',
      'travel',
      'craft',
    ],
    parts: [
      { label: 'Short rest', block: 0 },
      { label: 'Long rest', block: 1 },
      { label: 'Projects', block: 6 },
      { label: 'Skipping days', block: 8 },
    ],
    body: {
      blocks: [
        {
          kind: 'table',
          half: true,
          dense: true,
          headers: ['Short rest', 'Effect'],
          rows: [
            ['Tend to Wounds', 'Clear 1d4 + tier Hit Points, your own or an ally’s.'],
            ['Clear Stress', 'Clear 1d4 + tier Stress.'],
            ['Repair Armor', 'Clear 1d4 + tier Armor Slots, your own or an ally’s.'],
            ['Prepare', 'Gain a Hope, or 2 each with other PCs.'],
          ],
        },
        {
          kind: 'table',
          half: true,
          dense: true,
          headers: ['Long rest', 'Effect'],
          rows: [
            ['Tend to All Wounds', 'Clear all Hit Points, your own or an ally’s.'],
            ['Clear All Stress', 'Clear all Stress.'],
            ['Repair All Armor', 'Clear all Armor Slots, your own or an ally’s.'],
            ['Prepare', 'Gain a Hope, or 2 each with other PCs.'],
            ['Work on a Project', 'Start or continue a long task (see Projects below).'],
          ],
        },
        {
          kind: 'text',
          paragraphs: ['Each PC takes two moves (the same one twice is fine) and describes how it looks.'],
        },
        {
          kind: 'keyValue',
          entries: [
            {
              key: 'Short rest',
              value: 'About an hour. After three short rests, the next one has to be a long rest.',
            },
            { key: 'Long rest', value: 'The party makes camp for a few hours.' },
            {
              key: 'Interrupted',
              value:
                'An interrupted short rest gives nothing. An interrupted long rest still gives a short rest’s benefits, even after three short rests.',
            },
            {
              key: 'Domain cards',
              value:
                'Swap as the rest starts, before any downtime move. A loadout with fewer than five cards can be filled from the vault.',
            },
          ],
        },
        {
          kind: 'keyValue',
          entries: [{ key: 'Fear you gain', value: '1d4 on a short rest. 1d4 + the number of PCs on a long rest, when you can also advance a long-term countdown.' }],
        },
        {
          kind: 'keyValue',
          entries: [
            {
              key: 'Refreshed by either rest',
              value: '“Per rest” features, and any temporary effect due to end at your next rest.',
            },
            {
              key: 'Refreshed by a long rest only',
              value: '“Per long rest” features, and any effect due to end at your next long rest.',
            },
            {
              key: 'Not refreshed by rests',
              value:
                '“Once per session” features come back next session (or, in a long session, at a break if the GM says so).',
            },
          ],
        },
        {
          kind: 'keyValue',
          entries: [
            {
              key: 'Projects',
              value:
                'A project ticks when a PC takes Work on a Project: automatically, or after a roll the GM calls for. These optional ticks make sure every roll gets somewhere:',
            },
          ],
        },
        {
          kind: 'table',
          dense: true,
          headers: ['Project roll', 'Ticks'],
          rows: [
            ['Critical success', '4'],
            ['Success with Hope', '3'],
            ['Success with Fear', '2'],
            ['Any failure', '1'],
          ],
        },
        {
          kind: 'keyValue',
          entries: [
            {
              key: 'Skipping days',
              value:
                'For a jump of several days or more: 1d6 GM Fear for each PC, and you can advance long-term countdowns to suit the time passed.',
            },
          ],
        },
      ],
    },
  },
];
