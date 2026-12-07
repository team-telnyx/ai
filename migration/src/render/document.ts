/**
 * A tiny document model for the Markdown outputs. Inline text supports
 * `code`, **bold** and [links](https://...).
 */
export type Block =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; items: string[]; ordered?: boolean }
  | { type: 'table'; head: string[]; rows: string[][] }
  | { type: 'code'; language: string; text: string };

export class Doc {
  readonly blocks: Block[] = [];

  heading(level: 1 | 2 | 3 | 4, text: string): this {
    this.blocks.push({ type: 'heading', level, text });
    return this;
  }

  paragraph(text: string): this {
    this.blocks.push({ type: 'paragraph', text });
    return this;
  }

  list(items: string[], ordered = false): this {
    if (items.length > 0) this.blocks.push({ type: 'list', items, ordered });
    return this;
  }

  table(head: string[], rows: string[][]): this {
    if (rows.length > 0) this.blocks.push({ type: 'table', head, rows });
    return this;
  }

  code(language: string, text: string): this {
    this.blocks.push({ type: 'code', language, text: text.replace(/\s+$/, '') });
    return this;
  }
}

function tableCell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
}

export function toMarkdown(doc: Doc): string {
  const out: string[] = [];
  for (const block of doc.blocks) {
    switch (block.type) {
      case 'heading':
        out.push(`${'#'.repeat(block.level)} ${block.text}`);
        break;
      case 'paragraph':
        out.push(block.text);
        break;
      case 'list':
        out.push(block.items.map((item, i) => `${block.ordered ? `${i + 1}.` : '-'} ${item.replace(/\n/g, '\n   ')}`).join('\n'));
        break;
      case 'table':
        out.push(
          [
            `| ${block.head.map(tableCell).join(' | ')} |`,
            `| ${block.head.map(() => '---').join(' | ')} |`,
            ...block.rows.map((row) => `| ${row.map(tableCell).join(' | ')} |`),
          ].join('\n'),
        );
        break;
      case 'code': {
        const fence = block.text.includes('```') ? '````' : '```';
        out.push(`${fence}${block.language}\n${block.text}\n${fence}`);
        break;
      }
    }
  }
  return `${out.join('\n\n')}\n`;
}
