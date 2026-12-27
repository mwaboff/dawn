import { GM_ONLY } from '../audience/audience-changes';
import { LineRange } from '../markdown/journal-textarea/markdown-edits';
import { PageForm, PartForm, newPart } from './page-form';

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
  if (!before && !after) return { form: withParts(form, at, [{ ...part, likePart: undefined, cutFrom: part.likePart ?? part.cutFrom, audience: GM_ONLY, givenTo: undefined }], key), hiddenKey: key };

  const hidden: PartForm = { ...newPart(), text: withoutBlankEnds(part.text.slice(start, end)), audience: GM_ONLY, cutFrom: sourceOf(part) };
  const parts = !before ? [hidden, { ...part, text: after }]
    : !after ? [{ ...part, text: before }, hidden]
    : [{ ...part, text: before }, hidden, { ...newPart(), text: after, ...sameReadersAs(part) }];
  return { form: withParts(form, at, parts, hidden.key), hiddenKey: hidden.key };
}

function sameReadersAs(part: PartForm): Partial<PartForm> {
  return part.audience ? { audience: part.audience, givenTo: part.givenTo, cutFrom: sourceOf(part) } : { likePart: part.id ?? part.likePart };
}

/** The part on the server that still has the lines of this one. */
function sourceOf({ id, likePart, cutFrom }: PartForm): string | undefined {
  return id ?? likePart ?? cutFrom;
}

/** What is hidden in a recap doesn't belong to it any more, the rest does. */
function withParts(form: PageForm, at: number, parts: readonly PartForm[], hiddenKey: string): PageForm {
  const { recap } = form;
  const rest = parts.map(({ key }) => key).filter(key => key !== hiddenKey);
  return {
    ...form,
    parts: [...form.parts.slice(0, at), ...parts, ...form.parts.slice(at + 1)],
    recap: recap && { ...recap, parts: recap.parts.flatMap(key => (key === form.parts[at].key ? rest : key)) },
  };
}

/** Without the blank lines around it; the first line keeps its indent. */
function withoutBlankEnds(text: string): string {
  return text.replace(/^(?:[^\S\n]*\n)+/, '').trimEnd();
}
