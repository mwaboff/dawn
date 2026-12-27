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

const LINE = /^((?:[ \t]{0,3}>[ \t]?)*)([ \t]*)((?:[-*+] (?:\[[ xX]\] )?|\d{1,9}[.)] |#{1,6} )?)(.*)$/;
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

/**
 * Bold (`**`) or italic (`*`) for the selection, or takes it away. Markdown's marks don't reach over a
 * line break, so each selected line gets its own, after its bullet or quote mark.
 */
export function toggleWrap(value: string, start: number, end: number, mark: '**' | '*'): TextEdit {
  const range = lineRange(value, start, end);
  const own = mark === '**' ? /\*\*/g : /(?<!\*)\*(?!\*)/g;
  /** Whether a run of stars contains this mark: two or more for bold, an odd number for italic. */
  const isIn = (stars: number) => (mark === '**' ? stars >= 2 : stars % 2 === 1);

  const segments: { from: number; to: number; isMarked: boolean }[] = [];
  let lineStart = range.start;
  for (const line of value.slice(range.start, range.end).split('\n')) {
    let from = Math.max(start, lineStart + prefixLength(partsOf(line)));
    let to = Math.min(end, lineStart + line.length);
    while (from < to && /[\s*]/.test(value[from])) from++;
    while (to > from && /[\s*]/.test(value[to - 1])) to--;
    if (from < to) {
      let before = 0;
      let after = 0;
      while (value[from - before - 1] === '*') before++;
      while (value[to + after] === '*') after++;
      segments.push({ from, to, isMarked: isIn(Math.min(before, after)) });
    }
    lineStart += line.length + 1;
  }

  if (segments.length === 0) return wrapAtCaret(value, start, mark, isIn);

  const isOn = segments.every(({ from, to, isMarked }) => isMarked && value.slice(from, to).search(own) < 0);
  let text = '';
  let copied = range.start;
  let selectionStart = 0;
  let selectionEnd = 0;
  segments.forEach(({ from, to, isMarked }, i) => {
    const inner = value.slice(from, to).replace(own, '');
    const before = value.slice(copied, isOn ? from - mark.length : from);
    text += before + (isOn || isMarked ? '' : mark);
    if (i === 0) selectionStart = range.start + text.length;
    text += inner;
    selectionEnd = range.start + text.length;
    text += isOn || isMarked ? '' : mark;
    copied = isOn ? to + mark.length : to;
  });
  text += value.slice(copied, range.end);
  return { from: range.start, to: range.end, text, selectionStart, selectionEnd };
}

/** Nothing selected: an empty pair to type into, or the empty pair around the caret goes away. */
function wrapAtCaret(value: string, at: number, mark: string, isIn: (stars: number) => boolean): TextEdit {
  let before = 0;
  let after = 0;
  while (value[at - before - 1] === '*') before++;
  while (value[at + after] === '*') after++;
  if (isIn(Math.min(before, after))) {
    const from = at - mark.length;
    return { from, to: at + mark.length, text: '', selectionStart: from, selectionEnd: from };
  }
  const caret = at + mark.length;
  return { from: at, to: at, text: mark + mark, selectionStart: caret, selectionEnd: caret };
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

/** A `[[` that is still open before the caret, and what was typed after it. */
export function openLink(value: string, at: number): { from: number; to: number; query: string } | null {
  const match = /\[\[([^[\]\n]{0,60})$/.exec(value.slice(0, at));
  if (!match) return null;
  return { from: match.index, to: value.startsWith(']]', at) ? at + 2 : at, query: match[1] };
}

/** `[words](page:ID)`, the words being the selected ones, or else the page's title. */
export function pageLink(page: { id: string; title: string }, words = ''): string {
  const text = (words.trim() || page.title)
    .replace(/\[((?:\\.|[^\]\\])*)\]\([^)]*\)/g, '$1')
    .replace(/\s*\n\s*/g, ' ')
    .replace(/(\\[^ ])|([[\]\\])/g, (_, escaped, single) => escaped ?? `\\${single}`);
  return `[${text}](page:${page.id})`;
}
