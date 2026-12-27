import { TextEdit, pageLink, pageLinksIn, toggleWrap } from './markdown-edits';

/*
 * A link to a page has two forms. The stored one is Markdown, `[the harbor master](page:4yy3)`, and is the
 * only one outside the text box. The box shows the short one:
 *
 *   [[Odile Marrow]]                     the words are the page's title
 *   [[Odile Marrow|the harbor master]]   other words
 *
 * A link is only shown short if that reads back as exactly the stored one. Any other stays as it is stored.
 */

export interface LinkablePage {
  readonly id: string;
  readonly title: string;
}

/** A link in the text of a box, in either form. */
export interface BoxLink {
  readonly from: number;
  readonly to: number;
  readonly pageId: string;
  /** As they are written in Markdown. Empty if they are the page's title. */
  readonly words: string;
  /** The end of the page's name in a short link. `null` for one in the stored form. */
  readonly nameEnd: number | null;
}

/** With the sign before it: a backslash says that the brackets are only text, and `![` begins a picture. */
const SHORT_LINK = /([\\!]?)\[\[([^[\]|\\\n]+)(?:\|([^[\]|\\\n]*))?\]\]/g;

const keyOf = (name: string) => name.trim().toLowerCase();

/** Which page a name in a short link means. */
export class PageNames {
  private readonly byId: ReadonlyMap<string, LinkablePage>;
  /** `null` for a title that several pages have. */
  private readonly byName = new Map<string, LinkablePage | null>();

  /**
   * @param used what the names in the boxes have meant so far. They go on meaning that, whatever happens to
   * the pages while the boxes are open
   */
  constructor(pages: readonly LinkablePage[], private readonly used: Map<string, LinkablePage>) {
    this.byId = new Map(pages.map(page => [page.id, page]));
    for (const page of pages) {
      const key = keyOf(page.title);
      this.byName.set(key, this.byName.has(key) ? null : page);
    }
  }

  withId(id: string): LinkablePage | undefined {
    return this.byId.get(id);
  }

  meant(name: string): LinkablePage | null {
    const key = keyOf(name);
    return this.used.get(key) ?? this.byName.get(key) ?? null;
  }

  /** To be called with every text that a box shows. */
  remember(boxText: string): void {
    for (const [, , name] of boxText.matchAll(SHORT_LINK)) {
      const page = this.meant(name);
      if (page) this.used.set(keyOf(name), page);
    }
  }
}

/** What a short link is stored as. `null` if it is none. */
function storedLink(name: string, words: string | undefined, names: PageNames): string | null {
  const page = names.meant(name);
  if (!page || words?.trim() === '') return null;
  return words === undefined ? pageLink(page) : `[${words}](page:${page.id})`;
}

export function toStored(boxText: string, names: PageNames): string {
  return boxText.replace(SHORT_LINK, (written: string, before: string, name: string, words?: string) => {
    const link = before === '!' ? null : storedLink(name, words, names);
    if (link === null) return written;
    return before ? written.slice(1) : link;
  });
}

export function toBoxText(stored: string, names: PageNames): string {
  // Brackets that are only text must not turn into a link on the way back.
  const text = stored.replace(SHORT_LINK, (written: string, before: string, name: string, words?: string) =>
    before !== '!' && storedLink(name, words, names) !== null ? `\\${written}` : written);

  let shown = '';
  let at = 0;
  for (const { from, to } of pageLinksIn(text)) {
    const link = text.slice(from, to);
    shown += text.slice(at, from) + (text[from - 1] === '\\' ? link : shortened(link, names));
    at = to;
  }
  return shown + text.slice(at);
}

/** The short form of a stored link, or the link itself where that isn't possible. */
export function shortened(link: string, names: PageNames): string {
  const [read] = pageLinksIn(link);
  const page = read && names.withId(read.pageId);
  if (!page) return link;
  return [`[[${page.title}]]`, `[[${page.title}|${read.words}]]`].find(short => toStored(short, names) === link) ?? link;
}

/** The link that the selection lies inside of. */
export function linkAround(boxText: string, start: number, end: number, names: PageNames): BoxLink | null {
  return linksIn(boxText, names).find(({ from, to }) => start > from && end < to) ?? null;
}

function linksIn(boxText: string, names: PageNames): BoxLink[] {
  const stored = pageLinksIn(boxText).map(({ from, to, pageId, words, plainWords }): BoxLink => (
    { from, to, pageId, words: plainWords === names.withId(pageId)?.title ? '' : words, nameEnd: null }));
  return [...shortLinksIn(boxText, names), ...stored];
}

function shortLinksIn(boxText: string, names: PageNames): (BoxLink & { readonly nameEnd: number })[] {
  return Array.from(boxText.matchAll(SHORT_LINK)).flatMap(({ index: from, 0: written, 1: before, 2: name, 3: words }) =>
    before || storedLink(name, words, names) === null ? [] : [{
      from, to: from + written.length, pageId: names.meant(name)!.id, words: words ?? '', nameEnd: from + 2 + name.length,
    }]);
}

/**
 * Bold or italic as in `toggleWrap`. Marks inside a page's name would break its link, so a selection that
 * reaches into one takes the whole link. The other words of a link can be marked by themselves.
 */
export function toggleWrapAroundLinks(boxText: string, start: number, end: number, mark: '**' | '*', names: PageNames): TextEdit {
  // Never in a text: the server takes no control characters.
  const star = '\u0000';
  let text = boxText;
  let [from, to] = [start, end];
  for (const link of shortLinksIn(boxText, names)) {
    text = text.slice(0, link.from) + text.slice(link.from, link.nameEnd).replaceAll('*', star) + text.slice(link.nameEnd);
    const isInWords = start > link.nameEnd && end <= link.to - 2;
    if (isInWords || start >= link.to || end <= link.from) continue;
    from = Math.min(from, link.from);
    to = Math.max(to, link.to);
  }
  const edit = toggleWrap(text, from, to, mark);
  return { ...edit, text: edit.text.replaceAll(star, '*') };
}
