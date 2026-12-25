import { describe, expect, it } from 'vitest';
import { parseFeatureTiming } from './feature-timing.utils';

describe('parseFeatureTiming', () => {
  it.each(['Passive', 'Action', 'Reaction', 'Evolution'])('reads %s after the name', timing => {
    expect(parseFeatureTiming(`Mud Bath - ${timing}`)).toEqual({ name: 'Mud Bath', timing });
  });

  it.each([
    ['Tail Slam - Action [Marsh Drake]', 'Tail Slam', 'Action'],
    ['Second Skin - Evolution [Marsh Drake]', 'Second Skin', 'Evolution'],
    ["Glow - Passive [Lamp-o'-the-Bog]", 'Glow', 'Passive'],
    ['Swarm (1d6-1) - Passive [Bog Flies]', 'Swarm (1d6-1)', 'Passive'],
    ['Mud-Soaked - Reaction [Marsh Drake]', 'Mud-Soaked', 'Reaction'],
  ])('drops the tag in brackets from "%s"', (printed, name, timing) => {
    expect(parseFeatureTiming(printed)).toEqual({ name, timing });
  });

  it.each([
    ['Slow Doom - Reaction: Countdown (Loop 1d4)', 'Slow Doom: Countdown (Loop 1d4)', 'Reaction'],
    ['Slow Doom - Action: Long-Term Countdown (6) [Marsh Drake]', 'Slow Doom: Long-Term Countdown (6)', 'Action'],
  ])('keeps the rule after the timing in "%s"', (printed, name, timing) => {
    expect(parseFeatureTiming(printed)).toEqual({ name, timing });
  });

  it('writes the timing the same way whatever its case', () => {
    expect(parseFeatureTiming('Mud Bath - ACTION').timing).toBe('Action');
  });

  it.each([
    'Mud Bath',
    '',
    'Chain-Reaction',
    'Mud Bath - Actionable',
    'Mud Bath - Action Hero',
    'Mud Bath [Marsh Drake]',
  ])('leaves "%s" as it is', name => {
    expect(parseFeatureTiming(name)).toEqual({ name });
  });
});
