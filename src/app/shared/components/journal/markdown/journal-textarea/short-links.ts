import { TextEdit, pageLink, pageLinksIn, toggleWrap } from './markdown-edits';

/*
 * A link to a page is stored as Markdown, `[Odile Marrow](page:4yy3)`, and that is the only form outside the
 * text box. The box shows it as `[[Odile Marrow]]`.
 *
 * Only a link whose words are exactly the page's title is shown short. With any other words the title would
 * come into a text that never had it, and one slip later the players could read the name of a hidden page.
 */

export interface LinkablePage {
  readonly id: string;
  readonly title: string;
}

/** A link in the text of a box, in either form. */
export interface BoxLink {
  readonly from: number;
  readonly to: number;
  /** As they are written in Markdown. Empty if they are the page's title. */
  readonly words: string;
}

/**
 * With the sign before it: a backslash says that the brackets are only text, and `![` begins a picture.
 * `openLink` finds one that is still being typed.
 */
const SHORT_LINK = /([\\!]?)\[\[([^[\]\\\n]+)\]\]/g;

const keyOf = (name: string) => name.trim().toLowerCase();

/** Which page a name in a short link means. */
export class PageNames {
  private readonly byId: ReadonlyMap<string, LinkablePage>;
  private readonly byName = new Map<string, LinkablePage[]>();

  /**
   * @param used what the names in the boxes have meant so far. They go on meaning that, whatever happens to
   * the pages while the boxes are open
   */
  constructor(pages: readonly LinkablePage[], private readonly used: Map<string, LinkablePage>) {
    this.byId = new Map(pages.map(page => [page.id, page]));
    for (const page of pages) this.byName.set(keyOf(page.title), [...this.named(page.title), page]);
  }

  withId(id: string): LinkablePage | undefined {
    return this.byId.get(id);
  }

  named(name: string): readonly LinkablePage[] {
    return this.byName.get(keyOf(name)) ?? [];
  }

  meant(name: string): LinkablePage | null {
    const pages = this.named(name);
    return this.used.get(keyOf(name)) ?? (pages.length === 1 ? pages[0] : null);
  }

  /** To be called with every text that a box shows. */
  remember(boxText: string): void {
    for (const [, , name] of boxText.matchAll(SHORT_LINK)) {
      const page = this.meant(name);
      if (page) this.used.set(keyOf(name), page);
    }
  }
}

export function toStored(boxText: string, names: PageNames): string {
  return boxText.replace(SHORT_LINK, (written: string, before: string, name: string) => {
    const page = names.meant(name);
    if (!page || before === '!') return written;
    return before ? written.slice(1) : pageLink(page);
  });
}

export function toBoxText(stored: string, names: PageNames): string {
  // Brackets that are only text must not turn into a link on the way back.
  return shortenLinks(stored.replace(SHORT_LINK, (written: string, before: string, name: string) =>
    before !== '!' && names.meant(name) ? `\\${written}` : written), names);
}

/** Leaves everything but stored links as it is, so `[[Name]]` in a text from elsewhere counts as typed. */
export function shortenLinks(text: string, names: PageNames): string {
  let shown = '';
  let at = 0;
  for (const { from, to, pageId } of pageLinksIn(text)) {
    const link = text.slice(from, to);
    const page = names.withId(pageId);
    const short = page && text[from - 1] !== '\\' ? `[[${page.title}]]` : link;
    shown += text.slice(at, from) + (toStored(short, names) === link ? short : link);
    at = to;
  }
  return shown + text.slice(at);
}

/** The link that the selection lies inside of. */
export function linkAround(boxText: string, start: number, end: number, names: PageNames): BoxLink | null {
  const short = bracketsIn(boxText, names).filter(({ isLink }) => isLink).map(({ from, to }) => ({ from, to, words: '' }));
  const stored = pageLinksIn(boxText).map(({ from, to, pageId, words, plainWords }) => (
    { from, to, words: plainWords === names.withId(pageId)?.title ? '' : words }));
  return [...short, ...stored].find(({ from, to }) => start > from && end < to) ?? null;
}

/** The short links, and what would be one without the sign before it. A backslash there belongs to it. */
export function bracketsIn(boxText: string, names: PageNames): { from: number; nameFrom: number; to: number; isLink: boolean }[] {
  return Array.from(boxText.matchAll(SHORT_LINK)).filter(([, , name]) => names.meant(name)).map(({ index, 0: written, 1: before }) => ({
    from: before === '!' ? index + 1 : index,
    nameFrom: index + before.length + 2,
    to: index + written.length,
    isLink: before === '',
  }));
}

/** A selection that reaches into a short link takes all of it, because a part of one is no link any more. */
function withWholeLinks(boxText: string, start: number, end: number, names: PageNames): { from: number; to: number } {
  const touched = bracketsIn(boxText, names).filter(({ from, to }) => start < to && end > from);
  return { from: Math.min(start, ...touched.map(({ from }) => from)), to: Math.max(end, ...touched.map(({ to }) => to)) };
}

/**
 * What goes to the clipboard for a selection, with its links as they are stored: only the text box knows the
 * short form. Letters from within a name are only letters. `null` if it is just what is selected.
 */
export function toClipboard(boxText: string, start: number, end: number, names: PageNames): { from: number; to: number; stored: string } | null {
  if (bracketsIn(boxText, names).some(({ nameFrom, to }) => start >= nameFrom && end <= to - 2)) return null;
  const { from, to } = withWholeLinks(boxText, start, end, names);
  const selected = boxText.slice(from, to);
  // Brackets that are only text keep their backslash. It says the same everywhere.
  const stored = selected.replace(SHORT_LINK, (written: string, before: string) => (before ? written : toStored(written, names)));
  return stored === selected ? null : { from, to, stored };
}

/** Bold or italic as in `toggleWrap`, with the names in short links left alone: marks inside would break the link. */
export function toggleWrapAroundLinks(boxText: string, start: number, end: number, mark: '**' | '*', names: PageNames): TextEdit {
  // Never in a text: the server takes no control characters.
  const star = '\u0000';
  let text = boxText;
  for (const { from, to } of bracketsIn(boxText, names)) text = text.slice(0, from) + text.slice(from, to).replaceAll('*', star) + text.slice(to);
  const { from, to } = withWholeLinks(boxText, start, end, names);
  const edit = toggleWrap(text, from, to, mark);
  return { ...edit, text: edit.text.replaceAll(star, '*') };
}
