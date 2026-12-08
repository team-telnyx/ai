/**
 * Terminal presentation for the CLI. Rich output (colour, banner, spinners) only
 * when writing to an interactive terminal; otherwise every method prints plain
 * text so logs, CI and pipes stay clean. No dependencies.
 */

export interface UiOptions {
  /** Colour and Unicode decoration. */
  rich: boolean;
  /** Animated spinners (needs a TTY on stderr). */
  animate: boolean;
  /** 24-bit colour support. */
  truecolor: boolean;
  out: (text: string) => void;
  /** Raw writes for spinner frames (stderr, no newline). */
  raw?: (text: string) => void;
}

const ESC = '\u001b[';
const SPINNER = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

export interface Spinner {
  update(text: string): void;
  succeed(text: string): void;
  fail(text: string): void;
  stop(): void;
}

export class Ui {
  readonly rich: boolean;
  private readonly options: UiOptions;

  constructor(options: UiOptions) {
    this.options = options;
    this.rich = options.rich;
  }

  /** Detects what the current process can show, honouring NO_COLOR / FORCE_COLOR / TERM=dumb. */
  static detect(env: Record<string, string | undefined>, flags: { noColor?: boolean }, out: (text: string) => void, stdoutTty: boolean, stderrTty: boolean): Ui {
    const forced = env.FORCE_COLOR !== undefined && env.FORCE_COLOR !== '0';
    const disabled = flags.noColor || env.NO_COLOR !== undefined || env.TERM === 'dumb';
    const rich = !disabled && (forced || stdoutTty);
    return new Ui({
      rich,
      animate: rich && stderrTty && !env.CI,
      truecolor: /truecolor|24bit/i.test(env.COLORTERM ?? '') || env.TERM_PROGRAM === 'iTerm.app' || env.TERM_PROGRAM === 'vscode',
      out,
      raw: (text) => process.stderr.write(text),
    });
  }

  // Colours --------------------------------------------------------------

  private paint(code: string, text: string): string {
    return this.rich ? `${ESC}${code}m${text}${ESC}0m` : text;
  }

  /** Telnyx green (#00e3aa). */
  green(text: string): string {
    return this.paint(this.options.truecolor ? '38;2;0;227;170' : '38;5;43', text);
  }

  citron(text: string): string {
    return this.paint(this.options.truecolor ? '38;2;211;255;166' : '38;5;193', text);
  }

  bold(text: string): string {
    return this.paint('1', text);
  }

  dim(text: string): string {
    return this.paint('2', text);
  }

  yellow(text: string): string {
    return this.paint('33', text);
  }

  red(text: string): string {
    return this.paint('31', text);
  }

  code(text: string): string {
    return this.rich ? this.citron(text) : `\`${text}\``;
  }

  // Blocks ---------------------------------------------------------------

  line(text = ''): void {
    this.options.out(text);
  }

  banner(version: string, tagline: string): void {
    if (!this.rich) return;
    const g = (t: string) => this.green(t);
    this.line();
    this.line(`  ${g('▀█▀ █▀▀ █   █▄ █ █▄█ ▀▄▀')}`);
    this.line(`  ${g(' █  ██▄ █▄▄ █ ▀█  █  █ █')}   ${this.bold('migrate')} ${this.dim(`v${version}`)}`);
    this.line(`  ${this.dim(tagline)}`);
    this.line();
  }

  heading(text: string): void {
    if (this.rich) {
      this.line();
      this.line(`  ${this.bold(text)}`);
    } else {
      this.line(`${text}:`);
    }
  }

  success(text: string): void {
    this.line(this.rich ? `${this.green('✔')} ${text}` : text);
  }

  warn(text: string): void {
    this.line(this.rich ? `${this.yellow('▲')} ${text}` : text);
  }

  /** Indented rows of aligned columns. Plain mode prints one "a: b, c" line per row. */
  table(rows: string[][], options: { bullet?: string } = {}): void {
    if (rows.length === 0) return;
    const widths = rows[0].map((_, col) => Math.max(...rows.map((row) => visibleLength(row[col] ?? ''))));
    for (const row of rows) {
      if (!this.rich) {
        this.line(`  ${row.filter(Boolean).join('  ')}`);
        continue;
      }
      const cells = row.map((cell, col) => (col === row.length - 1 ? cell : pad(cell, widths[col])));
      this.line(`  ${options.bullet ? `${this.green(options.bullet)} ` : ''}${cells.join('   ')}`.trimEnd());
    }
  }

  /** File list under a heading, drawn as a small tree. */
  files(paths: string[]): void {
    paths.forEach((path, i) => {
      const branch = i === paths.length - 1 ? '└─' : '├─';
      this.line(this.rich ? `  ${this.dim(branch)} ${path}` : `  ${path}`);
    });
  }

  /** Numbered next steps. */
  steps(items: string[]): void {
    items.forEach((item, i) => this.line(this.rich ? `  ${this.green(String(i + 1))}  ${item}` : `  ${i + 1}. ${item}`));
  }

  // Spinner --------------------------------------------------------------

  spinner(text: string): Spinner {
    const raw = this.options.raw;
    if (!this.options.animate || !raw) {
      return {
        update: () => {},
        succeed: (done) => this.success(done),
        fail: (failed) => this.line(this.rich ? `${this.red('✖')} ${failed}` : failed),
        stop: () => {},
      };
    }
    let frame = 0;
    let current = text;
    let last = 0;
    const draw = () => {
      raw(`\r${ESC}2K${this.green(SPINNER[frame % SPINNER.length])} ${truncate(current, Math.max(20, (process.stderr.columns || 80) - 4))}`);
      frame += 1;
      last = Date.now();
    };
    raw(`${ESC}?25l`);
    draw();
    const timer = setInterval(draw, 80);
    timer.unref?.();
    const clear = () => {
      clearInterval(timer);
      raw(`\r${ESC}2K${ESC}?25h`);
    };
    return {
      update: (next) => {
        current = next;
        // Synchronous work blocks the timer, so redraw from progress callbacks too.
        if (Date.now() - last >= 80) draw();
      },
      succeed: (done) => {
        clear();
        this.success(done);
      },
      fail: (failed) => {
        clear();
        this.line(`${this.red('✖')} ${failed}`);
      },
      stop: clear,
    };
  }
}

const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g;

function visibleLength(text: string): number {
  return text.replace(ANSI, '').length;
}

function pad(text: string, width: number): string {
  return text + ' '.repeat(Math.max(0, width - visibleLength(text)));
}

function truncate(text: string, width: number): string {
  if (visibleLength(text) <= width) return text;
  // Cutting through an escape sequence would print it; drop the styling instead.
  const plain = text.replace(ANSI, '');
  return `…${plain.slice(plain.length - width + 1)}`;
}

export function plural(count: number, word: string, pluralWord = `${word}s`): string {
  return `${count.toLocaleString('en-US')} ${count === 1 ? word : pluralWord}`;
}

export function seconds(ms: number): string {
  return ms < 1000 ? `${Math.max(1, Math.round(ms))} ms` : `${(ms / 1000).toFixed(1)} s`;
}
