import {
  CreateJournalPageRequest, GmJournalPage, JournalAudience, JournalPageKind, JournalSessionRequest, UpdateJournalPageRequest,
} from '../../../models/journal-api.model';
import { EVERYONE, GM_ONLY, isSameAudience } from '../audience/audience-changes';
import { PartSign } from '../audience/part-readers';
import type { FrameAnswers } from '../frame-builder/frame-answers';
import type { ChosenAudience } from '../journal-sharing';
import type { ReadablePage } from '../page-view/page-view';

/** A part while it is written. */
export interface PartForm {
  /** Stays the same for as long as the page is written. */
  readonly key: string;
  /** Once the server has it. */
  readonly id?: string;
  readonly heading: string;
  readonly text: string;
  /**
   * Only if it was chosen here. It then stays until the server has confirmed this very choice. Without it the
   * server keeps what it has. A new part on a page that players have is for the GM only from the start.
   */
  readonly audience?: JournalAudience;
  /** Of the players it is for, those who couldn't read it when they were ticked here. The page opens for them. */
  readonly givenTo?: readonly number[];
  /** For a part cut from another one: the server's id of that one, whose readers it gets. */
  readonly likePart?: string;
  /** For lines that were hidden: the server's id of the part where they still stand until the page is saved. */
  readonly cutFrom?: string;
  /** It goes with the next save. Until then it can be taken back. */
  readonly isDeleted?: boolean;
}

/** A page while it is written. */
export interface PageForm {
  readonly kind: JournalPageKind;
  readonly title: string;
  readonly summary: string;
  readonly pictureId?: string;
  readonly sheetId?: number;
  readonly session?: JournalSessionRequest;
  readonly parts: readonly PartForm[];
  /** Only while a campaign frame is made step by step: what the parts are made of. Never sent. */
  readonly answers?: FrameAnswers;
  /** Only for the recap of a session: the part it is written in, and the lines and pages it was made from so far. Never sent. */
  readonly recap?: { readonly part: string; readonly ids: readonly string[] };
}

export function newPart(): PartForm {
  return { key: `new-${Math.random().toString(36).slice(2)}`, heading: '', text: '' };
}

/** @param page who the page is for. If that isn't known or anybody has it, the part is hidden */
export function newPartOn(page: JournalAudience | null): PartForm {
  return page?.kind === 'GM' ? newPart() : { ...newPart(), audience: GM_ONLY };
}

export function newForm(kind: JournalPageKind, values: Partial<Pick<PageForm, 'title' | 'sheetId'>> = {}): PageForm {
  return { kind, title: '', summary: '', parts: [newPart()], ...values };
}

export function formOf(page: GmJournalPage): PageForm {
  const parts = page.parts.map(({ id, heading, text }) => ({ key: id, id, heading: heading ?? '', text }));
  return {
    kind: page.kind,
    title: page.title,
    summary: page.summary ?? '',
    pictureId: page.picture?.id,
    sheetId: page.character?.sheetId ?? page.npc?.sheetId,
    session: page.session && { number: page.session.number, date: page.session.date },
    parts: parts.length > 0 ? parts : [newPartOn(page.audience)],
  };
}

export function isBlank(part: PartForm): boolean {
  return !part.heading.trim() && !part.text.trim();
}

/** The parts that a save sends. */
function sentParts(form: PageForm): PartForm[] {
  return form.parts.filter(part => !part.isDeleted && !isBlank(part));
}

/**
 * Who a part is for by itself, as the server has it, or as it would start: like the page while that is hidden,
 * and hidden otherwise. Null if it isn't loaded.
 */
export function storedAudience({ id, likePart }: PartForm, page: JournalAudience | null, stored: GmJournalPage | null): JournalAudience | null {
  const source = id ?? likePart;
  if (source) return stored?.parts.find(part => part.id === source)?.audience ?? null;
  return page?.kind === 'GM' ? EVERYONE : GM_ONLY;
}

/** Who will see a part that nobody chose readers for. In doubt, one that was hidden is hidden with the save. Null if not known. */
export function plannedWithoutChoice(stored: JournalAudience | null, sign: PartSign | null): JournalAudience | null {
  if (!sign?.unsure) return stored;
  return sign.unsure === 'notKnown' && stored?.kind === 'GM' ? stored : null;
}

/** With the audience said for parts that the GM sees as hidden, so that they are hidden whatever the server has by now. */
export function withHidden(form: PageForm, keys: ReadonlySet<string>): PageForm {
  return { ...form, parts: form.parts.map(part => (keys.has(part.key) ? { ...part, likePart: undefined, audience: GM_ONLY } : part)) };
}

/** What a save sends, in the server's words. */
export function contentsOf(form: PageForm): Omit<UpdateJournalPageRequest, 'version'> {
  return {
    kind: form.kind,
    title: form.title.trim(),
    summary: form.summary.trim() || null,
    pictureId: form.pictureId ?? null,
    sheetId: canHaveSheet(form.kind) ? form.sheetId ?? null : null,
    session: form.session ?? null,
    parts: sentParts(form).map(({ id, heading, text, audience, likePart }) => {
      const written = { heading: heading.trim() || null, text };
      return likePart ? { ...written, likePart } : { ...written, id, audience };
    }),
  };
}

function canHaveSheet(kind: JournalPageKind): boolean {
  return kind === 'PERSON' || kind === 'CHARACTER';
}

export function toNewPage(form: PageForm): CreateJournalPageRequest {
  const { parts, ...page } = contentsOf(form);
  const withoutIds = parts.map(({ heading, text, audience }) => ({ heading: heading ?? undefined, text, audience }));
  // The kinds differ in which fields they need, which the form knows and the type can't.
  return { ...page, parts: withoutIds } as unknown as CreateJournalPageRequest;
}

/** The page as it would read if it were saved now. */
export function previewOf(form: PageForm, stored: GmJournalPage | null, signOf: (part: PartForm) => PartSign | null): ReadablePage {
  const { kind, title, summary } = form;
  const parts = sentParts(form).map(part => (
    { id: part.key, heading: part.heading.trim() || undefined, text: part.text, sign: signOf(part) ?? undefined }));
  return { ...stored, id: stored?.id ?? '', kind, title: title.trim(), summary: summary.trim() || undefined, mentionedIn: [], parts };
}

export function isSameForm(one: PageForm, other: PageForm): boolean {
  return JSON.stringify(contentsOf(one)) === JSON.stringify(contentsOf(other));
}

/** The server stores texts without control characters. */
export function asStored(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '').trimEnd();
}

/** Whether a page has the title and the texts of a form, whoever may see them. */
export function hasTextsOf(form: PageForm, page: GmJournalPage): boolean {
  const texts = (of: PageForm) => {
    const { kind, title, summary, parts } = contentsOf(of);
    return JSON.stringify([kind, title, summary, parts.map(({ heading, text }) => [heading, text])], (_, value: unknown) =>
      typeof value === 'string' ? asStored(value) : value);
  };
  return texts(form) === texts(formOf(page));
}

/**
 * A part whose page or whose own place on the server is gone. It would come back as a new one, which on some
 * pages everyone can read, so it is hidden.
 */
function hidden({ key, heading, text, isDeleted }: PartForm): PartForm {
  return { key, heading, text, isDeleted, audience: { kind: 'GM' } };
}

/** For a page that was deleted: all of it as a new one. */
export function asNewPage(form: PageForm): PageForm {
  return { ...form, parts: form.parts.map(part => (part.id || part.likePart ? hidden(part) : part)) };
}

/** Whether a page is what a save of `form` leaves, whoever may see its parts. */
export function isSavedAs(form: PageForm, page: GmJournalPage): boolean {
  const details = ({ kind, pictureId, sheetId, session }: PageForm) =>
    JSON.stringify([pictureId, canHaveSheet(kind) ? sheetId : null, session?.number, session?.date].map(value => value ?? null));
  return hasTextsOf(form, page) && details(form) === details(formOf(page)) && sentParts(form).every(({ id }, i) => !id || id === page.parts[i].id);
}

/** Whether a save of `form` says who sees a part, instead of leaving that to the server. */
export function saysWhoSees(form: PageForm): boolean {
  const isNewAndHidden = ({ id, cutFrom, audience }: PartForm) => !id && !cutFrom && audience?.kind === 'GM';
  return sentParts(form).some(part => (part.audience || part.likePart) && !isNewAndHidden(part));
}

/** Who the GM chose for the parts of `sent`, by the ids they have since it was saved. */
export function chosenAudiences(sent: PageForm, saved: GmJournalPage): ChosenAudience[] {
  return sentParts(sent).flatMap(({ audience, givenTo = [] }, i) => (audience && saved.parts[i] ? [{ id: saved.parts[i].id, audience, givenTo }] : []));
}

/** `form` once the server has saved `sent`, an earlier state of it, as `saved`. */
export function afterSaving(form: PageForm, sent: PageForm, saved: GmJournalPage): PageForm {
  const stored = new Map(sentParts(sent).map((part, i) => [part.key, { id: saved.parts[i]?.id, audience: part.audience }]));
  return {
    ...form,
    parts: form.parts.map(part => {
      const own = stored.get(part.key);
      if (!own) return part.id || isCutFromLost(part, saved) ? hidden(part) : part;
      const choice = isConfirmed(part.audience, own.audience) ? { audience: undefined, givenTo: undefined } : {};
      return { ...part, id: own.id, likePart: undefined, cutFrom: undefined, ...choice };
    }),
  };
}

/** A choice is never taken back without another one, so without one there was none before either. */
function isConfirmed(choice: JournalAudience | undefined, sent: JournalAudience | undefined): boolean {
  return choice !== undefined && sent !== undefined && isSameAudience(choice, sent);
}

/** Who saw the part that this one was cut from is not known any more. */
function isCutFromLost({ likePart }: PartForm, { parts }: { readonly parts: readonly { readonly id?: string }[] }): boolean {
  return likePart !== undefined && !parts.some(({ id }) => id === likePart);
}

/**
 * What the GM wrote, on top of `theirs`, which was saved somewhere else since both began as `start`. Where
 * both changed the same field or part, the GM's own replaces the other. Everything else from there is kept.
 */
export function mergeInto(theirs: PageForm, start: PageForm, mine: PageForm): PageForm {
  const own = <K extends Exclude<keyof PageForm, 'parts'>>(field: K): PageForm[K] =>
    JSON.stringify(mine[field]) === JSON.stringify(start[field]) ? theirs[field] : mine[field];
  const idsAtStart = new Set(start.parts.map(part => part.id));
  const added = sentParts(theirs).filter(part => !idsAtStart.has(part.id));

  const parts = mine.parts.map(part => {
    if (!part.id) {
      // Saved from here already, by a save whose answer never came.
      const at = added.findIndex(other => hasSameText(other, part));
      if (at >= 0) return { ...part, id: added.splice(at, 1)[0].id, likePart: undefined };
      return isCutFromLost(part, theirs) ? hidden(part) : part;
    }
    const there = theirs.parts.find(other => other.id === part.id);
    if (!there) return hidden(part);
    const before = start.parts.find(other => other.id === part.id);
    const isUntouched = before !== undefined && hasSameText(before, part);
    return isUntouched ? { ...part, heading: there.heading, text: there.text } : part;
  });

  return {
    kind: own('kind'),
    title: own('title'),
    summary: own('summary'),
    pictureId: own('pictureId'),
    sheetId: own('sheetId'),
    session: own('session'),
    parts: [...parts, ...added],
  };
}

function hasSameText(one: PartForm, other: PartForm): boolean {
  return one.heading.trim() === other.heading.trim() && one.text === other.text;
}
