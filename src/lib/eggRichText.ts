export type EggInlineToken =
  | { type: 'text'; value: string }
  | { type: 'strong'; children: EggInlineToken[] }
  | { type: 'code'; children: EggInlineToken[] }
  | { type: 'mosaic'; text: 'mosaic'; suffix: string };

const MOSAIC_RE = /\[\[mosaic\]\]([A-Za-z0-9_-]*)/g;

/**
 * Parse `[[mosaic]]` + optional ASCII suffix inside plain text segments.
 * Underlying rendered content is always literally `"mosaic"` + suffix.
 */
export function parseMosaicTokens(input: string): EggInlineToken[] {
  if (!input) return [];
  const tokens: EggInlineToken[] = [];
  let lastIndex = 0;

  for (const match of input.matchAll(MOSAIC_RE)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      tokens.push({ type: 'text', value: input.slice(lastIndex, start) });
    }
    tokens.push({
      type: 'mosaic',
      text: 'mosaic',
      suffix: match[1] ?? '',
    });
    lastIndex = start + match[0].length;
  }

  if (lastIndex < input.length) {
    tokens.push({ type: 'text', value: input.slice(lastIndex) });
  }

  return tokens;
}

/**
 * Parse lightweight inline markdown (`**bold**`, `` `code` ``) and `[[mosaic]]`
 * redaction tokens into a safe AST without any raw HTML injection.
 */
export function parseEggInline(input: string, allowStrong = true): EggInlineToken[] {
  if (!input) return [];

  const tokens: EggInlineToken[] = [];
  let cursor = 0;
  let plainBuffer = '';

  const flushPlain = () => {
    if (!plainBuffer) return;
    tokens.push(...parseMosaicTokens(plainBuffer));
    plainBuffer = '';
  };

  while (cursor < input.length) {
    // 1. Inline code: `...` (no nested strong; mosaic tokens inside code are still parsed)
    if (input[cursor] === '`') {
      const end = input.indexOf('`', cursor + 1);
      if (end > cursor + 1) {
        flushPlain();
        const inner = input.slice(cursor + 1, end);
        tokens.push({
          type: 'code',
          children: parseMosaicTokens(inner),
        });
        cursor = end + 1;
        continue;
      }
    }

    // 2. Strong emphasis: **...** (may contain inline code and mosaic tokens)
    if (allowStrong && input.startsWith('**', cursor)) {
      const end = input.indexOf('**', cursor + 2);
      if (end > cursor + 2) {
        flushPlain();
        const inner = input.slice(cursor + 2, end);
        tokens.push({
          type: 'strong',
          children: parseEggInline(inner, false),
        });
        cursor = end + 2;
        continue;
      }
    }

    plainBuffer += input[cursor];
    cursor += 1;
  }

  flushPlain();
  return tokens;
}
