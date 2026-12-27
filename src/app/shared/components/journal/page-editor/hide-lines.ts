import { JournalAudience } from '../../../models/journal-api.model';
import { LineRange } from '../markdown/journal-textarea/markdown-edits';
import { PageForm, PartForm, newPart } from './page-form';

const GM_ONLY: JournalAudience = { kind: 'GM' };

/**
 * Cuts lines out of a part into one for the GM only. What stood after them becomes a part of its own, for
 * whoever sees the part they were cut from.
 *
 * @returns the form, and the key of the hidden part
 */
export function hideLines(form: PageForm, key: string, { start, end }: LineRange): { form: PageForm; hiddenKey: string } {
  const at = form.parts.findIndex(part => part.key === key);
  const part = form.parts[at];
  const before = withoutBlankEnds(part.text.slice(0, start));
  const after = withoutBlankEnds(part.text.slice(end));
  if (!before && !after) return { form: withParts(form, at, [{ ...part, likePart: undefined, audience: GM_ONLY }]), hiddenKey: key };

  const hidden: PartForm = { ...newPart(), text: withoutBlankEnds(part.text.slice(start, end)), audience: GM_ONLY };
  const parts = !before ? [hidden, { ...part, text: after }]
    : !after ? [{ ...part, text: before }, hidden]
    : [{ ...part, text: before }, hidden, { ...newPart(), text: after, ...sameReadersAs(part) }];
  return { form: withParts(form, at, parts), hiddenKey: hidden.key };
}

function sameReadersAs({ id, likePart, audience }: PartForm): Partial<PartForm> {
  return audience ? { audience } : { likePart: id ?? likePart };
}

function withParts(form: PageForm, at: number, parts: readonly PartForm[]): PageForm {
  return { ...form, parts: [...form.parts.slice(0, at), ...parts, ...form.parts.slice(at + 1)] };
}

/** Without the blank lines around it; the first line keeps its indent. */
function withoutBlankEnds(text: string): string {
  return text.replace(/^(?:[^\S\n]*\n)+/, '').trimEnd();
}
