import { GmJournalIndex, GmJournalPage } from '../../../models/journal-api.model';
import { joinNames } from '../../../utils/text.utils';
import { GM_ONLY } from '../audience/audience-changes';
import { partReaders } from '../audience/part-readers';
import { pageLink } from '../markdown/journal-textarea/markdown-edits';
import { PageForm, formOf, newPart } from '../page-editor/page-form';

/**
 * The page of a session with a recap to begin from: the lines that everyone has, and what was on the table, as far as
 * everyone still has it. It is for the GM only until they say otherwise. One that has a recap already, as its first part, stays as it is.
 */
export function recapForm(page: GmJournalPage, index: GmJournalIndex): PageForm {
  const form = formOf(page);
  const { text, ids } = recapOf(page, index, []);
  if (page.parts.length > 0) return { ...form, recap: { part: form.parts[0].key, ids } };
  const part = { ...newPart(), text, audience: GM_ONLY };
  return { ...form, parts: [part], recap: { part: part.key, ids } };
}

/** A recap that was begun earlier, with what has happened since. */
export function withNewLines(form: PageForm, page: GmJournalPage, index: GmJournalIndex): PageForm {
  const { recap } = form;
  if (!recap || !form.parts.some(({ key, isDeleted }) => key === recap.part && !isDeleted)) return form;
  const { text, ids } = recapOf(page, index, recap.ids);
  if (!text) return form;
  const parts = form.parts.map(part => (part.key === recap.part ? { ...part, text: [part.text.trimEnd(), text].filter(Boolean).join('\n\n') } : part));
  return { ...form, parts, recap: { ...recap, ids: [...recap.ids, ...ids] } };
}

/** @param known the lines and pages that are in it already */
function recapOf(page: GmJournalPage, { pages }: GmJournalIndex, known: readonly string[]): { text: string; ids: string[] } {
  const lines = page.lines.filter(({ id, audience, text }) => !known.includes(id) && text.trim() && partReaders(page.audience, audience).kind === 'ALL');
  const shown = (page.shown ?? []).filter(({ id }) => !known.includes(id) && pages.find(other => other.id === id)?.audience.kind === 'ALL');
  const saw = shown.length > 0 ? [`You saw ${joinNames(shown.map(other => pageLink(other)))}.`] : [];
  return { text: [...lines.map(({ text }) => text.trim()), ...saw].join('\n\n'), ids: [...lines, ...shown].map(({ id }) => id) };
}
