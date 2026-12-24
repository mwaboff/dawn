import { STATIC_GM_PANELS } from '../../content/panel-registry';
import { GmContentBlock, GmPanelDef, RulePosition } from '../../models/gm-panel.model';

/** A row of a topic that matches the search: its first cell or key, if it has one, and the rest. */
export interface RuleHit {
  readonly position: RulePosition;
  readonly label: string;
  readonly text: string;
}

export interface RuleResult {
  readonly topic: GmPanelDef;
  readonly hits: readonly RuleHit[];
  /** The best row, or nothing if the title matches and the GM wants the topic from its top. */
  readonly startAt?: RulePosition;
  /** No topic has every word, and this one is among those with the most of them. */
  readonly isNear: boolean;
}

/** Words that say nothing about a rule. Without this, "hope and fear" would miss "Hope & Fear". */
const SMALL_WORDS = new Set([
  'a', 'an', 'and', 'the', 'of', 'to', 'in', 'on', 'for', 'is', 'how', 'do', 'does', 'what', '&',
  'much', 'many', 'when', 'i', 'get', 'can', 'my', 'they', 'are', 'with', 'down',
]);

/** A long list of near matches hides the good ones. */
const NEAR_SHOWN = 5;

/** The topics are constants, so each is taken apart only once. */
const rowsOfTopic = new WeakMap<GmPanelDef, readonly RuleHit[]>();

/**
 * Finds the topics that contain every word typed, in any order, best first. If none does, a few of those with
 * the most of the words. A word matches from its start, so "roll" finds "rolls", and "far" doesn't find "warfare".
 */
export function searchRules(query: string): readonly RuleResult[] {
  const words = searchWords(query);
  if (words.length === 0) return [];
  const phrase = plain(query).split(' ').filter(Boolean).join(' ');

  let matches = topicsWithMost(words);
  const isNear = matches[0]?.found.length !== words.length;
  // In a near match, one or two letters at the end are most likely a word still being typed.
  if (isNear && words[words.length - 1].length <= 2) matches = topicsWithMost(words.slice(0, -1));

  const ranked = matches.map(({ topic, found }) => {
    const hits = matchingRows(topic, rowsOf(topic), found);
    const startAt = hasAll(topic.title, found) ? undefined : hits[0]?.position;
    const inNames = found.filter(word => [topic.title, ...rowsOf(topic).map(row => row.label)].some(name => has(name, word)));
    return { inNames: inNames.length, rank: rankOf(topic, found, phrase), result: { topic, hits, startAt, isNear } };
  });
  const sorted = isNear
    ? ranked.sort((a, b) => b.inNames - a.inNames || a.rank - b.rank).slice(0, NEAR_SHOWN)
    : ranked.sort((a, b) => a.rank - b.rank);
  return sorted.map(({ result }) => result);
}

/** The topics that have the most of the words, each with those it has. None if no topic has any. */
function topicsWithMost(words: readonly string[]): readonly { topic: GmPanelDef; found: readonly string[] }[] {
  const topics = STATIC_GM_PANELS.map(topic => {
    const everything = everythingIn(topic);
    return { topic, found: words.filter(word => has(everything, word)) };
  });
  const most = Math.max(...topics.map(({ found }) => found.length));
  return most === 0 ? [] : topics.filter(({ found }) => found.length === most);
}

/** The words to look for, in lower case. */
export function searchWords(query: string): readonly string[] {
  const words = plain(query).split(' ').filter(Boolean);
  const telling = words.filter(word => !SMALL_WORDS.has(word));
  // "rests" also has to find "rest".
  return (telling.length > 0 ? telling : words).map(word => (word.length > 3 ? word.replace(/s$/, '') : word));
}

/** Splits a text into parts that match one of the words and parts that don't, to mark them on screen. */
export function markWords(text: string, words: readonly string[]): readonly { text: string; isMatch: boolean }[] {
  const starts = plain(text);
  const parts: { text: string; isMatch: boolean }[] = [];
  let from = 0;
  for (let at = 0; at < text.length; at++) {
    const length = isWordStart(starts, at) ? Math.max(0, ...words.filter(word => starts.startsWith(word, at)).map(word => word.length)) : 0;
    if (length === 0) continue;
    if (at > from) parts.push({ text: text.slice(from, at), isMatch: false });
    parts.push({ text: text.slice(at, at + length), isMatch: true });
    from = at + length;
    at = from - 1;
  }
  if (from < text.length) parts.push({ text: text.slice(from), isMatch: false });
  return parts;
}

/**
 * The rows that match best, those whose name matches first and the closest name before the others. A topic
 * with a matching title needs a row only for the other words.
 */
function matchingRows(topic: GmPanelDef, rows: readonly RuleHit[], words: readonly string[]): readonly RuleHit[] {
  const missing = words.filter(word => !has(topic.title, word));
  const wanted = missing.length > 0 ? missing : words;
  const byName = (a: RuleHit, b: RuleHit) =>
    countIn(b.label, wanted) - countIn(a.label, wanted) || (countIn(a.label, wanted) > 0 ? a.label.length - b.label.length : 0);
  if (missing.length === 0) return rows.filter(row => hasAll(rowText(row), words)).sort(byName);

  // A word of the title says little about a row, unless the row is named after it, as "Help an Ally" is.
  // A row whose whole name is in the title, as "Short rest" is, says nothing that the title doesn't.
  const isNamedAfter = (row: RuleHit, word: string) => plain(row.label).startsWith(word) && !has(topic.title, plain(row.label));
  // A point for each word that counts and is in the row, and one more if it is in the row's name.
  const score = (row: RuleHit) => {
    const counted = words.filter(word => missing.includes(word) || isNamedAfter(row, word));
    return countIn(rowText(row), counted) + countIn(row.label, counted);
  };
  const best = Math.max(...rows.map(score));

  return best === 0 ? [] : rows.filter(row => score(row) === best).sort(byName);
}

/** Lower is better. Topics with the same rank stay in their usual order. */
function rankOf(topic: GmPanelDef, words: readonly string[], phrase: string): number {
  if (has(topic.title, phrase)) return 0;
  if (hasAll(topic.title, words)) return 1;
  if (rowsOf(topic).some(row => hasAll(row.label, words))) return 2;
  if (topic.keywords?.some(keyword => hasAll(keyword, words))) return 3;
  return rowsOf(topic).some(row => hasAll(`${topic.title} ${rowText(row)}`, words)) ? 4 : 5;
}

/** All that the search reads of a topic. */
function everythingIn(topic: GmPanelDef): string {
  const headers = topic.body.blocks.flatMap(block => (block.kind === 'table' ? block.headers : []));
  return [topic.title, topic.category, ...(topic.keywords ?? []), ...headers, ...rowsOf(topic).map(rowText)].join('\n');
}

function rowsOf(topic: GmPanelDef): readonly RuleHit[] {
  let rows = rowsOfTopic.get(topic);
  if (!rows) {
    rows = topic.body.blocks.flatMap((block, blockIndex) =>
      rowsOfBlock(block).map(([label, text], row) => ({ position: { block: blockIndex, row }, label, text })),
    );
    rowsOfTopic.set(topic, rows);
  }
  return rows;
}

/** The label and the text of each row. The numbers of the rows are the ones that `GmPanelBlocks` highlights by. */
function rowsOfBlock(block: GmContentBlock): readonly (readonly [string, string])[] {
  switch (block.kind) {
    case 'text':
      return block.paragraphs.map(paragraph => ['', paragraph]);
    case 'list':
      return block.items.map(item => ['', item]);
    case 'keyValue':
      return block.entries.map(({ key, value }) => [key, value]);
    case 'table':
      return block.rows.map(([first, ...others]) => [first, others.join(', ')]);
    case 'steps':
      return block.items.map(({ label, detail }) => [label, detail ?? '']);
    case 'callout':
      return [['', block.text]];
  }
}

function rowText(row: RuleHit): string {
  return `${row.label} ${row.text}`;
}

function countIn(text: string, words: readonly string[]): number {
  return words.filter(word => has(text, word)).length;
}

function hasAll(text: string, words: readonly string[]): boolean {
  return words.every(word => has(text, word));
}

function has(text: string, word: string): boolean {
  const searched = plain(text);
  for (let at = searched.indexOf(word); at !== -1; at = searched.indexOf(word, at + 1)) {
    if (isWordStart(searched, at)) return true;
  }
  return false;
}

function isWordStart(text: string, at: number): boolean {
  return at === 0 || !/[\p{L}\p{N}]/u.test(text[at - 1]) || !/[\p{L}\p{N}]/u.test(text[at]);
}

/** Lower case, with the quotes and dashes of a keyboard. Keeps the length, so that positions still fit. */
function plain(text: string): string {
  return text.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—−]/g, '-').replace(/\s/g, ' ');
}
