import { EVERYONE, GM_ONLY } from '../audience/audience-changes';
import { PageForm, PartForm, newForm } from '../page-editor/page-form';
import { FRAME_PARTS, FRAME_STEPS, FramePart, FramePartId } from './frame-steps';

/** What a frame is called as long as it has no name. */
export const UNNAMED_FRAME = 'Campaign frame';

/** What the GM has answered so far, and where they are. */
export interface FrameAnswers {
  /** Counts from 0. After the last question comes the look at the whole. */
  readonly step: number;
  readonly texts: Readonly<Partial<Record<FramePartId, string>>>;
  readonly choices: Readonly<Partial<Record<FramePartId, readonly string[]>>>;
  /** Only the parts for which the GM has decided. */
  readonly isForGm: Readonly<Partial<Record<FramePartId, boolean>>>;
}

export function newFrame(title: string): PageForm {
  return { ...newForm('FRAME'), title, ...withAnswers({ step: 0, texts: {}, choices: {}, isForGm: {} }) };
}

/** The answers, and the parts of the page that they make. */
export function withAnswers(answers: FrameAnswers): Required<Pick<PageForm, 'answers' | 'parts'>> {
  return { answers, parts: FRAME_PARTS.map(part => toPart(part, answers)).filter(({ text }) => text) };
}

/** Once the server has it, a frame is a page like any other, and it needs a name for that. */
export function toOrdinaryPage(form: PageForm): PageForm {
  return form.answers ? { ...form, title: form.title.trim() || UNNAMED_FRAME, answers: undefined } : form;
}

/** From "for players" to "for the GM alone", or back. */
export function switchReaders(answers: FrameAnswers, id: FramePartId): FrameAnswers {
  const part = FRAME_PARTS.find(other => other.id === id)!;
  return { ...answers, isForGm: { ...answers.isForGm, [id]: !isForGm(part, answers) } };
}

/** Always with an audience, so that a save that wasn't answered can't leave the one from before. */
function toPart(part: FramePart, answers: FrameAnswers): PartForm {
  const { id, heading } = part;
  return { key: id, heading, text: textOf(id, answers), audience: isForGm(part, answers) ? GM_ONLY : EVERYONE };
}

function isForGm({ id, isForGm }: FramePart, answers: FrameAnswers): boolean {
  return answers.isForGm[id] ?? isForGm ?? false;
}

function textOf(id: FramePartId, { texts, choices }: FrameAnswers): string {
  const own = (texts[id] ?? '').trim();
  const offered = FRAME_STEPS.find(({ fields }) => fields[0].part === id)?.choices;
  // In the order they are offered, not the one they were picked in.
  const chosen = offered?.texts.filter(text => choices[id]?.includes(text)) ?? [];
  if (offered?.kind !== 'sentences') return [chosen.join(', '), own].filter(Boolean).join('\n\n');
  const ownLines = own.split('\n').map(line => line.replace(/^\s*[-*]\s+/, '').trim()).filter(Boolean);
  return [...chosen, ...ownLines].map(line => `- ${line}`).join('\n');
}
