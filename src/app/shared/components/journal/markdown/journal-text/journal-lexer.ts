import { Lexer, Token, Tokenizer, Tokens } from 'marked';

/**
 * marked's lexer with limits. Without them a text of the allowed length can keep it busy for half a
 * minute, or take all the memory there is. What is past a limit comes out as typed.
 */

/** Text nested deeper than this is shown as typed. */
export const MAX_DEPTH = 20;
/** `*`, `_` and `~` in one paragraph, heading or cell: marked's time grows with them times the length. */
const MAX_MARKS = 500;
/** Cells of all tables in a text: marked fills every row up to the width of the table. */
const MAX_CELLS = 5000;

export function lex(text: string): Token[] {
  // A single line break counts: people write in a plain text box.
  const options = { gfm: true, breaks: true, tokenizer: new LimitedTokenizer() };
  return new LimitedLexer(options).lex(text);
}

class LimitedLexer extends Lexer {
  private depth = 0;

  override blockTokens<T extends Token[]>(source: string, tokens?: T, isClipped?: boolean): T {
    if (this.depth > MAX_DEPTH) {
      const rest = (tokens ?? []) as T;
      rest.push(asTyped(source));
      return rest;
    }
    this.depth++;
    try {
      return super.blockTokens(source, tokens, isClipped) as T;
    } finally {
      this.depth--;
    }
  }

  override inlineTokens(source: string, tokens: Token[] = []): Token[] {
    if ((source.match(/[*_~]/g)?.length ?? 0) <= MAX_MARKS) {
      return super.inlineTokens(source, tokens);
    }
    source.split('\n').forEach((line, index) => {
      if (index > 0) tokens.push({ type: 'br', raw: '\n' });
      tokens.push({ type: 'text', raw: line, text: line, escaped: false });
    });
    return tokens;
  }
}

class LimitedTokenizer extends Tokenizer {
  private cells = 0;

  override table(source: string): Tokens.Table | undefined {
    const [table, header, , rows] = this.rules.block.table.exec(source) ?? [];
    if (table) {
      this.cells += header.split('|').length * ((rows?.trim().split('\n').length ?? 0) + 1);
      // Not a table any more, but the lexer only passes it on.
      if (this.cells > MAX_CELLS) return asTyped(table) as unknown as Tokens.Table;
    }
    return super.table(source);
  }
}

function asTyped(source: string): Tokens.HTML {
  return { type: 'html', raw: source, text: source, block: true, pre: false };
}
