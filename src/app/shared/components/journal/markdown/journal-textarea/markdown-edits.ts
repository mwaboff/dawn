/** One change to a text: `value[from, to)` becomes `text`, then `[selectionStart, selectionEnd)` is selected. */
export interface TextEdit {
  readonly from: number;
  readonly to: number;
  readonly text: string;
  readonly selectionStart: number;
  readonly selectionEnd: number;
}

export interface LineRange {
  readonly start: number;
  readonly end: number;
}

export type LineFormat = 'heading' | 'list' | 'quote';

interface LineParts {
  /** `> `, once for each level. */
  readonly quote: string;
  readonly indent: string;
  /** A bullet (with its check box), a number or a heading's `#`. */
  readonly marker: string;
  readonly content: string;
}

// The `s` flag: pasted text can hold line and paragraph separators, which are no line breaks here.
const LINE = /^((?:[ \t]{0,3}>[ \t]?)*)([ \t]*)((?:[-*+] (?:\[[ xX]\] )?|\d{1,9}[.)] |#{1,6} )?)(.*)$/s;
const NEW_MARKER: Record<Exclude<LineFormat, 'quote'>, string> = { heading: '## ', list: '- ' };

function partsOf(line: string): LineParts {
  const [, quote, indent, marker, content] = LINE.exec(line)!;
  return { quote, indent, marker, content };
}

const prefixLength = ({ quote, indent, marker }: LineParts) => quote.length + indent.length + marker.length;

/** The whole lines that the selection touches, without the last line break. */
export function lineRange(value: string, start: number, end: number): LineRange {
  const last = end > start && value[end - 1] === '\n' ? end - 1 : end;
  const next = value.indexOf('\n', last);
  return {
    start: start === 0 ? 0 : value.lastIndexOf('\n', start - 1) + 1,
    end: next < 0 ? value.length : next,
  };
}

/** Puts headings, bullets or quote marks before the selected lines, or takes them away. */
export function toggleLines(value: string, start: number, end: number, format: LineFormat): TextEdit {
  const range = lineRange(value, start, end);
  const lines = value.slice(range.start, range.end).split('\n');
  const isSingle = lines.length === 1;
  const has = (line: string) => {
    const { quote, marker } = partsOf(line);
    if (format === 'quote') return quote !== '';
    return format === 'heading' ? marker.startsWith('#') : /^[-*+]/.test(marker);
  };
  const written = lines.filter(line => line.trim() !== '');
  const isOn = written.length > 0 && written.every(has);

  const changed = lines.map(line => {
    // A quote takes its blank lines with it, so that it stays one quote.
    if (format === 'quote') {
      if (isOn) return line.replace(/^[ \t]{0,3}>[ \t]?/, '');
      return has(line) ? line : `> ${line}`;
    }
    if (!isSingle && line.trim() === '') return line;
    const { quote, indent, content } = partsOf(line);
    if (isOn) return quote + indent + content;
    if (has(line)) return line;
    // An indented heading would be read as code.
    return quote + (format === 'heading' ? '' : indent) + NEW_MARKER[format] + content;
  });
  const text = changed.join('\n');

  if (!isSingle) {
    const blockEnd = range.start + text.length;
    return { from: range.start, to: range.end, text, selectionStart: range.start, selectionEnd: blockEnd };
  }
  const shift = text.length - lines[0].length;
  const earliest = range.start + (format === 'quote' && !isOn ? 2 : prefixLength(partsOf(text)));
  const moved = (at: number) => Math.min(range.start + text.length, Math.max(earliest, at + shift));
  return { from: range.start, to: range.end, text, selectionStart: moved(start), selectionEnd: moved(end) };
}

type Mark = '**' | '*';

/** A run of stars in a line. */
interface Run {
  readonly at: number;
  readonly length: number;
}

/** A pair of runs, with what they make bold or italic between them. */
interface Span {
  readonly open: Run;
  readonly close: Run;
}

const endOf = (run: Run) => run.at + run.length;

/**
 * The bold (runs of two stars or more) or italic (an odd number) spans of a line, paired as Markdown
 * reads them. With a caret, a space beside a run doesn't count against it, so that a pair just typed
 * into is found: `**word |**`.
 */
function spansOf(line: string, mark: Mark, caret?: number): Span[] {
  const spans: Span[] = [];
  const first = prefixLength(partsOf(line));
  let open: Run | null = null;
  for (const match of line.matchAll(/\*+/g)) {
    const run = { at: match.index, length: match[0].length };
    const isForMark = mark === '**' ? run.length >= 2 : run.length % 2 === 1;
    if (run.at < first || !isForMark) continue;
    const spaceBefore = /\s/.test(line[run.at - 1] ?? ' ');
    const spaceAfter = /\s/.test(line[endOf(run)] ?? ' ');
    const isAtCaret = caret !== undefined && caret >= run.at && caret <= endOf(run);
    // A star by itself is a multiplication sign or the like.
    if (run.length === 1 && spaceBefore && spaceAfter && !isAtCaret) continue;
    if (open && (caret !== undefined || !spaceBefore)) {
      spans.push({ open, close: run });
      open = null;
    } else if (caret !== undefined || !spaceAfter) {
      open = run;
    }
  }
  return spans;
}

/** What one selected line has to do with a mark. */
interface Selected {
  /** The selection in this line, without the spaces and stars at its ends. Empty: `from === to`. */
  readonly from: number;
  readonly to: number;
  /** The spans of the mark that the selection overlaps or touches. */
  readonly spans: readonly Span[];
  /** Whether all its words have the mark already. */
  readonly isMarked: boolean;
}

function selectedIn(line: string, start: number, end: number, mark: Mark): Selected {
  let from = Math.max(start, prefixLength(partsOf(line)));
  let to = Math.min(end, line.length);
  while (from < to && /[\s*]/.test(line[from])) from++;
  while (to > from && /[\s*]/.test(line[to - 1])) to--;
  const spans = from < to ? spansOf(line, mark).filter(s => s.open.at <= to && endOf(s.close) >= from) : [];
  const isMarked = [...line.slice(from, to)].every(
    (char, i) => /[\s*]/.test(char) || spans.some(s => from + i >= endOf(s.open) && from + i < s.close.at),
  );
  return { from, to: Math.max(from, to), spans, isMarked };
}

/**
 * The stretch that one new pair of marks has to go around: the selection, every span of the same mark
 * that it meets, and any span of the other mark that it would otherwise cut in two.
 */
function stretchOf(line: string, { from, to, spans }: Selected, mark: Mark): { from: number; to: number } {
  let low = Math.min(from, ...spans.map(s => s.open.at));
  let high = Math.max(to, ...spans.map(s => endOf(s.close)));
  for (const { open, close } of spansOf(line, mark === '**' ? '*' : '**')) {
    if (open.at < low && low < endOf(close) && endOf(close) < high) low = open.at;
    if (low < open.at && open.at < high && high < endOf(close)) high = endOf(close);
  }
  return { from: low, to: high };
}

/**
 * Bold (`**`) or italic (`*`) for the selection, or takes it away where all of it has the mark.
 * Markdown's marks don't reach over a line break, so each selected line gets its own, after its bullet
 * or quote mark.
 */
export function toggleWrap(value: string, start: number, end: number, mark: Mark): TextEdit {
  const range = lineRange(value, start, end);
  let offset = range.start;
  const lines = value.slice(range.start, range.end).split('\n').map(line => {
    const selected = selectedIn(line, start - offset, end - offset, mark);
    offset += line.length + 1;
    return { line, selected };
  });
  const written = lines.map(l => l.selected).filter(s => s.from < s.to);
  if (written.length === 0) return wrapAtCaret(value, start, mark);
  const isOn = written.every(s => s.isMarked);

  let selectionStart: number | null = null;
  let selectionEnd = 0;
  const changed: string[] = [];
  let before = range.start;
  for (const { line, selected } of lines) {
    if (selected.from === selected.to) {
      changed.push(line);
      before += line.length + 1;
      continue;
    }
    // The stars of the spans that go: all of them when taking the mark away, and when one pair replaces them.
    const gone = new Set(
      selected.spans.flatMap(({ open, close }) =>
        [open, close].flatMap(run => Array.from({ length: mark.length }, (_, i) => run.at + i)),
      ),
    );
    const around = isOn ? selected : stretchOf(line, selected, mark);
    let text = '';
    for (let i = 0; i <= line.length; i++) {
      if (i === around.to) {
        selectionEnd = before + text.length;
        if (!isOn) text += mark;
      }
      if (i === around.from) {
        if (!isOn) text += mark;
        selectionStart ??= before + text.length;
      }
      if (i < line.length && !gone.has(i)) text += line[i];
    }
    changed.push(text);
    before += text.length + 1;
  }
  return {
    from: range.start,
    to: range.end,
    text: changed.join('\n'),
    selectionStart: selectionStart!,
    selectionEnd,
  };
}

/** The same change with nothing but the caret to move. */
const moveTo = (at: number): TextEdit => ({ from: at, to: at, text: '', selectionStart: at, selectionEnd: at });

/**
 * Nothing selected. Outside a pair: an empty one to type into. At its end: over the closing mark, to go
 * on without it. Elsewhere inside: the mark goes.
 */
function wrapAtCaret(value: string, at: number, mark: Mark): TextEdit {
  const range = lineRange(value, at, at);
  const line = value.slice(range.start, range.end);
  const caret = at - range.start;
  const size = mark.length;

  const around = Math.min(
    /\**$/.exec(line.slice(0, caret))![0].length,
    /^\**/.exec(line.slice(caret))![0].length,
  );
  if (mark === '**' ? around >= 2 : around % 2 === 1) {
    return { from: at - size, to: at + size, text: '', selectionStart: at - size, selectionEnd: at - size };
  }

  const span = spansOf(line, mark, caret).find(s => caret >= s.open.at && caret <= endOf(s.close));
  if (!span) {
    return { from: at, to: at, text: mark + mark, selectionStart: at + size, selectionEnd: at + size };
  }
  const { open, close } = span;
  if (caret === open.at) return moveTo(at + size);
  if (caret === endOf(close)) return moveTo(at - size);

  const inner = line.slice(endOf(open), close.at);
  const stars = (count: number) => '*'.repeat(count);
  const replace = (to: number, text: string, caretAt: number): TextEdit => ({
    from: range.start + open.at,
    to: range.start + to,
    text,
    selectionStart: range.start + caretAt,
    selectionEnd: range.start + caretAt,
  });

  if (caret !== close.at) {
    const text = stars(open.length - size) + inner + stars(close.length - size);
    return replace(endOf(close), text, Math.max(open.at, caret - size));
  }
  // Markdown doesn't close a pair after a space, so a space that was typed last moves out of it.
  const words = inner.trim();
  if (words === inner) return moveTo(at + size);
  const [lead, trail] = [/^\s*/.exec(inner)![0], /\s*$/.exec(inner)![0]];
  const text = lead + stars(open.length) + words + mark + trail;
  return replace(close.at + size, text, open.at + text.length);
}

/**
 * Enter at `at` in a list or quote: the next line starts the same way, and on an empty item the mark goes
 * instead. `null` where Enter only has to do what it always does.
 */
export function continueLine(value: string, at: number): TextEdit | null {
  const range = lineRange(value, at, at);
  const line = value.slice(range.start, range.end);
  const parts = partsOf(line);
  const { quote, indent, content } = parts;
  const marker = parts.marker.startsWith('#') ? '' : parts.marker;
  if ((!quote && !marker) || at - range.start < prefixLength(parts)) return null;

  if (content.trim() === '') {
    const text = marker ? quote : '';
    const caret = range.start + text.length;
    return { from: range.start, to: range.end, text, selectionStart: caret, selectionEnd: caret };
  }
  const next = marker
    .replace(/\d+/, number => `${Number(number) + 1}`)
    .replace(/\[[xX]\]/, '[ ]');
  const text = `\n${quote}${indent}${next}`;
  return { from: at, to: at, text, selectionStart: at + text.length, selectionEnd: at + text.length };
}

/** A link to a page in Markdown. */
export interface StoredLink {
  readonly from: number;
  readonly to: number;
  readonly pageId: string;
  /** As they are written, so with `\[` for a bracket. */
  readonly words: string;
  /** Without those backslashes. */
  readonly plainWords: string;
}

export function pageLinksIn(value: string): StoredLink[] {
  return Array.from(value.matchAll(/(?<!!)\[((?:\\.|[^[\]\\\n])*)\]\(page:([^)\s]*)[^)\n]*\)/g), ({ index: from, 0: link, 1: words, 2: pageId }) => (
    { from, to: from + link.length, pageId, words, plainWords: words.replace(/\\(.)/g, '$1') }));
}

/** What a page that is chosen now would replace, with the words it would keep. */
export interface OpenLink {
  readonly from: number;
  readonly to: number;
  readonly query: string;
  /** Empty: the page's title. */
  readonly words: string;
}

/** The `[[` before the caret with a name that is being typed. If it has its `]]` already, all of that belongs to it. */
export function openLink(value: string, at: number): OpenLink | null {
  // A backslash would make the new link plain text.
  const before = /\\?\[\[([^[\]|\n]{0,60})$/.exec(value.slice(0, at));
  if (!before) return null;
  const after = /^[^[\]|\n]*(?:\|([^[\]|\n]*))?\]\]/.exec(value.slice(at));
  return { from: before.index, to: at + (after?.[0].length ?? 0), query: before[1], words: after?.[1] ?? '' };
}

/** `[words](page:ID)`, the words being the selected ones, or else the page's title. */
export function pageLink(page: { id: string; title: string }, words = ''): string {
  // A title is only a title: what Markdown would read in it is escaped.
  const text = (words.trim() || asTyped(page.title))
    .replace(/\[((?:\\.|[^\]\\])*)\]\([^)]*\)/g, '$1')
    .replace(/\s*\n\s*/g, ' ');
  return `[${inBrackets(text)}](page:${page.id})`;
}

/** `![words](picture:ID)` as a paragraph of its own: in place of an empty line, or below the one that ends the selection. */
export function insertPicture(value: string, end: number, pictureId: string, words: string): TextEdit {
  const line = lineRange(value, end, end);
  const from = value.slice(line.start, line.end).trim() ? line.end : line.start;
  const before = value.slice(0, from);
  const after = value.slice(line.end);
  const above = before.trim() ? '\n'.repeat(Math.max(0, 2 - /\n*$/.exec(before)![0].length)) : '';
  const below = '\n'.repeat(Math.max(0, 2 - /^\n*/.exec(after)![0].length));
  const text = `${above}![${inBrackets(asTyped(words))}](picture:${pictureId})${below}`;
  // On the next line that can be written on.
  const caret = from + text.length + (2 - below.length);
  return { from, to: line.end, text, selectionStart: caret, selectionEnd: caret };
}

function asTyped(words: string): string {
  return words.replace(/[*_`]/g, '\\$&');
}

function inBrackets(text: string): string {
  return text.replace(/(\\[^ ])|([[\]\\])/g, (_, escaped, single) => escaped ?? `\\${single}`);
}
