import { GmJournalIndex, GmJournalPage } from '../../../models/journal-api.model';
import { joinNames } from '../../../utils/text.utils';
import { GM_ONLY } from '../audience/audience-changes';
import { partReaders } from '../audience/part-readers';
import { pageLink } from '../markdown/journal-textarea/markdown-edits';
import { PageForm, formOf, newPart } from '../page-editor/page-form';

/**
 * The page of a session with a recap to begin from: the lines that everyone has, and what was on the table, as far as
 * everyone still has it. It is for the GM only until they say otherwise. A page that has parts already stays as it is.
 *
 * @param saved the parts that are known to be a recap. What else stands on the page can be what the GM has hidden
 */
export function recapForm(page: GmJournalPage, index: GmJournalIndex, saved: readonly string[] = []): PageForm {
  const form = formOf(page);
  const { text, ids } = recapOf(page, index, []);
  if (page.parts.length > 0) {
    const isRecap = page.parts.length === 1 && saved.includes(page.parts[0].id);
    return isRecap ? { ...form, recap: { parts: [form.parts[0].key], ids } } : form;
  }
  const part = { ...newPart(), text, audience: GM_ONLY };
  return { ...form, parts: [part], recap: { parts: [part.key], ids } };
}

/** The parts of a saved page that are its recap. */
export function recapIds({ recap, parts }: PageForm): string[] {
  return parts.flatMap(({ key, id }) => (id && recap?.parts.includes(key) ? id : []));
}

/** A recap that was begun earlier, with what has happened since. */
export function withNewLines(form: PageForm, page: GmJournalPage, index: GmJournalIndex): PageForm {
  const { recap } = form;
  const last = form.parts.filter(({ key, isDeleted }) => recap?.parts.includes(key) && !isDeleted).at(-1);
  if (!recap || !last) return form;
  const { text, ids } = recapOf(page, index, recap.ids);
  if (!text) return form;
  const parts = form.parts.map(part => (part === last ? { ...part, text: [part.text.trimEnd(), text].filter(Boolean).join('\n\n') } : part));
  return { ...form, parts, recap: { ...recap, ids: [...recap.ids, ...ids] } };
}

/** @param known the lines and pages that are in it already */
function recapOf(page: GmJournalPage, { pages }: GmJournalIndex, known: readonly string[]): { text: string; ids: string[] } {
  const lines = page.lines.filter(({ id, audience, text }) => !known.includes(id) && text.trim() && partReaders(page.audience, audience).kind === 'ALL');
  const shown = (page.shown ?? []).filter(({ id }) => !known.includes(id) && pages.find(other => other.id === id)?.audience.kind === 'ALL');
  const saw = shown.length > 0 ? [`You saw ${joinNames(shown.map(other => pageLink(other)))}.`] : [];
  return { text: [...lines.map(({ text }) => text.trim()), ...saw].join('\n\n'), ids: [...lines, ...shown].map(({ id }) => id) };
}
