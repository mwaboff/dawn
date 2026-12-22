import { EntityFormSchema } from '../../../../../../shared/components/entity-form/entity-form.types';
import { FeatureActionType } from '../../../../../../shared/models/feature-action-api.model';
import { enumField, numberField, options, textField } from './schema-fields';

export const ACTION_TYPE_LABELS: Readonly<Record<FeatureActionType, string>> = {
  ACTIVE: 'Action',
  REACTION: 'Reaction',
  TOGGLE: 'Switched effect',
  PASSIVE: 'Always-on effect',
  ONE_TIME_CHOICE: 'One-time choice',
};

const TYPE_OPTIONS = options({
  ACTIVE: 'Action: players use it when they choose',
  REACTION: 'Reaction: players use it when something happens',
  TOGGLE: 'Switched effect: players turn it on and off',
  PASSIVE: 'Always-on effect: works while equipped',
  ONE_TIME_CHOICE: 'One-time choice: players pick once, for good',
} satisfies Record<FeatureActionType, string>);

type Values = Record<string, unknown>;
const canRunOut = (v: Values) => v['actionType'] !== 'PASSIVE';
const isLimited = (v: Values) => canRunOut(v) && v['limit'] !== 'NONE';
const canEnd = (v: Values) => v['actionType'] !== 'PASSIVE' && v['actionType'] !== 'ONE_TIME_CHOICE';

/** The fields of an action, apart from its steps. */
export function actionSchema(domains: readonly string[]): EntityFormSchema {
  return {
    cardType: 'action',
    sections: [
      {
        title: 'Action',
        fields: [
          enumField('actionType', 'Kind of action', TYPE_OPTIONS, { required: true }),
          textField('label', 'Heading above the buttons (optional)', { maxLength: 100 }),
          enumField('limit', 'How often', options({
            NONE: 'No limit',
            NUMBER: 'A set number of times',
            WORDS: 'It depends',
          }), { formOnly: true, showWhen: canRunOut }),
          numberField('usesMax', 'Number of uses', {
            required: true, min: 1, showWhen: v => canRunOut(v) && v['limit'] === 'NUMBER',
          }),
          textField('usesMaxExpression', 'Number of uses, in words', {
            required: true,
            showWhen: v => canRunOut(v) && v['limit'] === 'WORDS',
            helpText: 'The sheet can\'t count these, so players keep track themselves.',
          }),
          enumField('resetCadence', 'Uses come back', options({
            ANY_REST: 'After any rest',
            SHORT_REST: 'After a short rest',
            LONG_REST: 'After a long rest',
            SESSION: 'Each session',
            SCENE: 'Each scene (players reset it)',
            GM_TURN: 'Each GM turn (players reset it)',
            PERMANENT: 'Never',
          }), {
            required: true,
            showWhen: isLimited,
          }),
          enumField('consumesUseOn', 'What spends a use', options({
            SUCCESS: 'Only a successful roll',
            FAILURE: 'Only a failed roll',
          }), { emptyLabel: 'Every use', showWhen: isLimited }),
          enumField('endsOn', 'Effect and tokens end on', options({
            ANY_REST: 'Any rest',
            LONG_REST: 'A long rest',
            SESSION: 'A new session',
          }), {
            emptyLabel: 'None of these',
            showWhen: canEnd,
          }),
          enumField('gateDomain', 'Needs equipped cards from', domains.map(name => ({ value: name, label: name })), {
            path: ['synergyGate', 'domain'],
            emptyLabel: 'No domain',
          }),
          numberField('gateCount', 'How many of those cards', {
            path: ['synergyGate', 'minCount'], required: true, min: 1, showWhen: v => !!v['gateDomain'],
          }),
        ],
      },
      {
        title: 'More details',
        hint: 'Players don\'t see the notes here.',
        collapsed: true,
        fields: [
          {
            name: 'vaultOnUse', label: 'Goes to the vault for good', kind: 'checkbox', column: 'full',
            helpText: 'Using this action takes the card out of play.',
          },
          { name: 'requiresGm', label: 'The GM settles the result', kind: 'checkbox', column: 'full' },
          textField('trigger', 'When it can be used', { column: 'full' }),
          textField('expiresOn', 'What ends it', { column: 'full', helpText: 'In the card\'s words.' }),
          { name: 'notes', label: 'Notes', kind: 'textarea', column: 'full' },
        ],
      },
    ],
  };
}
