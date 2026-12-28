import { MarkedToken, Token, Tokens } from 'marked';

import { MAX_DEPTH, lex } from './journal-lexer';

/**
 * What a Journal text is made of. Nothing typed ever becomes HTML: the text is read into these nodes,
 * and `app-journal-text` draws each with an element of its own.
 */
export type TextNode =
  | { kind: 'text'; text: string }
  /** What can't be drawn any other way, such as typed HTML, with its line breaks. */
  | { kind: 'typed'; text: string }
  | { kind: 'paragraph' | 'quote' | 'strong' | 'em' | 'del'; children: TextNode[] }
  | { kind: 'heading'; level: 3 | 4 | 5 | 6; children: TextNode[] }
  | { kind: 'list'; isOrdered: boolean; start: number | null; items: ListItem[] }
  | { kind: 'table'; header: Cell[]; rows: Cell[][] }
  | { kind: 'rule' | 'break' }
  | { kind: 'code'; text: string; isBlock: boolean }
  | { kind: 'link'; href: string; children: TextNode[] }
  | { kind: 'page'; pageId: string; children: TextNode[] }
  | { kind: 'picture'; pictureId: string; alt: string; isAlone: boolean };

export interface ListItem {
  /** `null` for an item without a check box. */
  isChecked: boolean | null;
  children: TextNode[];
}

export interface Cell {
  align: 'left' | 'center' | 'right' | null;
  children: TextNode[];
}

const PAGE_ADDRESS = 'page:';
/** Letters and digits only: the id becomes part of an address that the browser loads by itself. */
const PICTURE_ADDRESS = /^picture:([a-z0-9]+)$/;
const WEB_ADDRESS = /^(https|talespire):/i;

/** @param pageIds the pages the reader has; a link to any other page is only its words. */
export function readText(text: string, pageIds: ReadonlySet<string>): TextNode[] {
  try {
    return new Reader(pageIds).read(lex(text), 0);
  } catch {
    // marked throws on what it can't get through.
    return [{ kind: 'typed', text }];
  }
}

/** Only the words of a text, in one line. */
export function plainWords(text: string): string {
  return readText(text, new Set()).map(wordsOf).join(' ').replace(/\s+/g, ' ').trim();
}

function wordsOf(node: TextNode): string {
  switch (node.kind) {
    case 'text': case 'typed': case 'code': return node.text;
    case 'picture': return node.alt;
    case 'rule': case 'break': return ' ';
    case 'list': return node.items.map(({ children }) => children.map(wordsOf).join(' ')).join(' ');
    case 'table': return [node.header, ...node.rows].flat().map(({ children }) => children.map(wordsOf).join('')).join(' ');
    default: return node.children.map(wordsOf).join('');
  }
}

class Reader {
  constructor(private readonly pageIds: ReadonlySet<string>) {}

  read(tokens: Token[], depth: number): TextNode[] {
    if (depth >= MAX_DEPTH) return [{ kind: 'typed', text: tokens.map(token => token.raw).join('') }];
    return tokens.flatMap(token => this.readToken(token as MarkedToken, depth + 1));
  }

  private readToken(token: MarkedToken, depth: number): TextNode[] {
    const children = () => this.read(('tokens' in token && token.tokens) || [], depth);

    switch (token.type) {
      // A link definition shows nothing by itself; a task's box is drawn with its list item.
      case 'space':
      case 'def':
      case 'checkbox':
        return [];
      case 'text':
        return token.tokens ? children() : [{ kind: 'text', text: token.text }];
      case 'escape':
        return [{ kind: 'text', text: token.text }];
      case 'paragraph':
        return this.readParagraph(token, depth);
      case 'heading':
        return [{ kind: 'heading', level: headingLevel(token.depth), children: children() }];
      case 'blockquote':
        return [{ kind: 'quote', children: children() }];
      case 'strong':
      case 'em':
      case 'del':
        return [{ kind: token.type, children: children() }];
      case 'list':
        return [this.readList(token, depth)];
      case 'table':
        return [this.readTable(token, depth)];
      case 'hr':
        return [{ kind: 'rule' }];
      case 'br':
        return [{ kind: 'break' }];
      case 'code':
        return [{ kind: 'code', text: token.text, isBlock: true }];
      case 'codespan':
        return [{ kind: 'code', text: token.text, isBlock: false }];
      case 'link':
        return this.readLink(token.href, children());
      case 'image':
        return readPicture(token, false);
      case 'html':
        return token.block
          ? [{ kind: 'typed', text: token.text.trimEnd() }]
          : [{ kind: 'text', text: token.text }];
      default:
        return [{ kind: 'typed', text: (token as Token).raw }];
    }
  }

  /** A paragraph of nothing but pictures shows them on their own, each with its words under it. */
  private readParagraph(token: Tokens.Paragraph, depth: number): TextNode[] {
    const inside = token.tokens as MarkedToken[];
    const isPictures =
      inside.some(part => part.type === 'image') &&
      inside.every(part => part.type === 'image' || part.type === 'br' || part.raw.trim() === '');

    if (isPictures) {
      return inside
        .filter(part => part.type === 'image')
        .flatMap(part => readPicture(part as Tokens.Image, true));
    }
    return [{ kind: 'paragraph', children: this.read(inside, depth) }];
  }

  private readList(token: Tokens.List, depth: number): TextNode {
    return {
      kind: 'list',
      isOrdered: token.ordered,
      start: token.ordered && token.start !== '' ? token.start : null,
      items: token.items.map(item => ({
        isChecked: item.task ? !!item.checked : null,
        children: this.read(item.tokens, depth),
      })),
    };
  }

  private readTable(token: Tokens.Table, depth: number): TextNode {
    const cell = (from: Tokens.TableCell): Cell => ({
      align: from.align,
      children: this.read(from.tokens, depth),
    });
    return { kind: 'table', header: token.header.map(cell), rows: token.rows.map(row => row.map(cell)) };
  }

  private readLink(address: string, children: TextNode[]): TextNode[] {
    if (address.startsWith(PAGE_ADDRESS)) {
      const pageId = address.slice(PAGE_ADDRESS.length);
      return this.pageIds.has(pageId) ? [{ kind: 'page', pageId, children }] : children;
    }
    const href = webAddress(address);
    return href ? [{ kind: 'link', href, children }] : children;
  }
}

/** Only pictures of the campaign are loaded. Any other is just its words. */
function readPicture(token: Tokens.Image, isAlone: boolean): TextNode[] {
  const pictureId = PICTURE_ADDRESS.exec(token.href)?.[1];
  if (pictureId) return [{ kind: 'picture', pictureId, alt: token.text, isAlone }];
  if (!token.text) return [];
  const words: TextNode = { kind: 'text', text: token.text };
  return isAlone ? [{ kind: 'paragraph', children: [words] }] : [words];
}

function webAddress(address: string): string | null {
  if (!WEB_ADDRESS.test(address)) return null;
  try {
    return new URL(address).href;
  } catch {
    return null;
  }
}

/** A heading in a text stays below the headings of the page around it. */
function headingLevel(depth: number): 3 | 4 | 5 | 6 {
  return Math.min(depth + 2, 6) as 3 | 4 | 5 | 6;
}
