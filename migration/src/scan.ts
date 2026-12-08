import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { basename, extname, join, relative, resolve, sep } from 'node:path';
import type { ConsoleConfig, Detection, Knowledge } from './knowledge.js';
import { compareText } from './order.js';

export const INVENTORY_SCHEMA_VERSION = 1;

export type SignalKind = 'import' | 'api_host' | 'markup' | 'webhook_header' | 'env_var' | 'mention';

export interface Signal {
  competitor: string;
  kind: SignalKind;
  line: number;
  /** The matched text, truncated. Never a secret value: env vars are recorded by name only. */
  match: string;
}

export interface ScannedFile {
  path: string;
  language: string;
  competitors: string[];
  signals: Signal[];
}

export interface PackageEvidence {
  ecosystem: string;
  name: string;
  version: string | null;
  manifest: string;
}

export interface ProviderSummary {
  competitor: string;
  display_name: string;
  packages: PackageEvidence[];
  files: number;
  env_vars: string[];
  signal_counts: Partial<Record<SignalKind, number>>;
  console_config: ConsoleConfig[];
}

export interface Inventory {
  schema_version: number;
  tool: { name: string; version: string };
  providers: ProviderSummary[];
  files: ScannedFile[];
  stats: { files_scanned: number; files_skipped: number };
}

const SKIP_DIRS = new Set([
  'node_modules', 'vendor', 'dist', 'build', 'target', 'obj', 'coverage',
  'venv', '__pycache__', 'site-packages', 'bower_components', 'Pods', 'Carthage', 'DerivedData',
]);

const LANGUAGE_BY_EXTENSION: Record<string, string> = {
  '.js': 'javascript', '.mjs': 'javascript', '.cjs': 'javascript', '.jsx': 'javascript',
  '.ts': 'javascript', '.tsx': 'javascript', '.mts': 'javascript', '.cts': 'javascript',
  '.py': 'python', '.rb': 'ruby', '.java': 'java', '.kt': 'kotlin', '.kts': 'kotlin',
  '.go': 'go', '.cs': 'csharp', '.php': 'php',
  '.swift': 'swift', '.m': 'objc', '.mm': 'objc', '.dart': 'dart',
};

const MULTILINE = new WeakMap<RegExp, RegExp>();
/** The same pattern with ^ and $ matching at line breaks, for whole-file prechecks. */
function multiline(re: RegExp): RegExp {
  let copy = MULTILINE.get(re);
  if (!copy) {
    copy = new RegExp(re.source, re.flags.includes('m') ? re.flags.replace('g', '') : `${re.flags.replace('g', '')}m`);
    MULTILINE.set(re, copy);
  }
  return copy;
}

/** Copyright and licence headers name vendors without using them. */
const NOT_A_MENTION = /copyright|\u00a9|\(c\)\s*\d{4}|all rights reserved|licen[cs]ed? under/i;

/** Import patterns written for one language also apply to these (Kotlin can import Java packages). */
const IMPORT_FALLBACK: Record<string, string[]> = { kotlin: ['kotlin', 'java'], objc: ['objc', 'swift'] };

const DATA_EXTENSIONS = new Set(['.xml', '.json', '.yaml', '.yml', '.html', '.htm', '.twiml', '.bxml']);

const LOCKFILES = new Set([
  'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'poetry.lock', 'Pipfile.lock',
  'Gemfile.lock', 'go.sum', 'composer.lock', 'packages.lock.json',
]);

const ENV_REFERENCE_PATTERNS = [
  /process\.env\.([A-Z][A-Z0-9_]*)/g,
  /process\.env\[\s*['"]([A-Z][A-Z0-9_]*)['"]\s*\]/g,
  /import\.meta\.env\.([A-Z][A-Z0-9_]*)/g,
  /os\.environ(?:\.get)?\s*[([]\s*['"]([A-Z][A-Z0-9_]*)['"]/g,
  /os\.getenv\(\s*['"]([A-Z][A-Z0-9_]*)['"]/g,
  /ENV(?:\.fetch\(|\[)\s*['"]([A-Z][A-Z0-9_]*)['"]/g,
  /System\.getenv\(\s*"([A-Z][A-Z0-9_]*)"/g,
  /os\.Getenv\(\s*"([A-Z][A-Z0-9_]*)"/g,
  /GetEnvironmentVariable\(\s*"([A-Z][A-Z0-9_]*)"/g,
  /getenv\(\s*['"]([A-Z][A-Z0-9_]*)['"]/g,
  /\$_(?:ENV|SERVER)\[\s*['"]([A-Z][A-Z0-9_]*)['"]/g,
];

const ENV_FILE_LINE = /^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=/;
const MAX_LINE = 2000;
const MAX_MATCH = 120;

export interface ScanOptions {
  root: string;
  knowledge: Knowledge;
  toolVersion?: string;
  maxFileBytes?: number;
  /** Absolute directory paths to leave out, such as the CLI's own output folder. */
  exclude?: string[];
  /** Called after each file is read, for progress display. */
  onProgress?: (scanned: number, path: string) => void;
}

interface CompiledCompetitor {
  id: string;
  detection: Detection;
  imports: Map<string, RegExp[]>;
  apiHosts: RegExp[];
  envVars: RegExp[];
  markup: { name: string; files: RegExp[]; content: RegExp[] }[];
  webhookHeaders: RegExp[];
  mentions: RegExp[];
}

function compile(patterns: string[] | undefined, flags = ''): RegExp[] {
  return (patterns ?? []).map((pattern) => new RegExp(pattern, flags));
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function compileCompetitor(id: string, detection: Detection): CompiledCompetitor {
  return {
    id,
    detection,
    imports: new Map(
      Object.entries(detection.imports ?? {}).map(([language, patterns]) => [language, compile(patterns)]),
    ),
    apiHosts: compile(detection.api_hosts),
    envVars: compile(detection.env_vars),
    markup: (detection.markup ?? []).map((m) => ({
      name: m.name,
      files: compile(m.file_patterns),
      content: compile(m.content_patterns),
    })),
    webhookHeaders: (detection.webhook_headers ?? []).map((h) => new RegExp(escapeRegex(h), 'i')),
    mentions: compile(detection.mentions ?? [`(?<![A-Za-z0-9])${escapeRegex(id)}(?![A-Za-z0-9])`], 'i'),
  };
}

function truncate(text: string): string {
  const trimmed = text.trim();
  return trimmed.length > MAX_MATCH ? `${trimmed.slice(0, MAX_MATCH - 1)}…` : trimmed;
}

function toPosix(path: string): string {
  return path.split(sep).join('/');
}

function walk(root: string, exclude: Set<string>, onFile: (absolute: string) => void, onSkip: () => void): void {
  const stack = [root];
  while (stack.length > 0) {
    const dir = stack.pop()!;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      onSkip();
      continue;
    }
    for (const entry of entries.sort((a, b) => compareText(a.name, b.name))) {
      const absolute = join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        onSkip();
      } else if (entry.isDirectory()) {
        if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name) || exclude.has(absolute)) continue;
        stack.push(absolute);
      } else if (entry.isFile()) {
        onFile(absolute);
      }
    }
  }
}

/** Env file names safe to read: templates only (.env.example, .env.sample, .env.template, .env.dist, env.example). */
const ENV_TEMPLATE = /\.(example|sample|template|dist)$/i;

function isEnvFile(name: string): boolean {
  return /^\.env(\..+)?$/.test(name) || name.endsWith('.env.example') || name === 'env.example';
}

function isManifest(name: string): boolean {
  return (
    name === 'package.json' || name === 'composer.json' || name === 'go.mod' ||
    name === 'Gemfile' || name.endsWith('.gemspec') || name === 'Pipfile' ||
    name === 'pyproject.toml' || name === 'setup.py' || name === 'setup.cfg' ||
    /^requirements.*\.txt$/.test(name) || name === 'pom.xml' ||
    name === 'build.gradle' || name === 'build.gradle.kts' ||
    name.endsWith('.csproj') || name === 'packages.config' ||
    name === 'libs.versions.toml' || name === 'Podfile' || name === 'Package.swift' ||
    name === 'project.pbxproj' || name === 'pubspec.yaml'
  );
}

function ecosystemOf(name: string): string | null {
  if (name === 'package.json') return 'npm';
  if (name === 'composer.json') return 'composer';
  if (name === 'go.mod') return 'go';
  if (name === 'Gemfile' || name.endsWith('.gemspec')) return 'rubygems';
  if (name === 'Pipfile' || name === 'pyproject.toml' || name === 'setup.py' || name === 'setup.cfg' || /^requirements.*\.txt$/.test(name)) return 'pypi';
  if (name === 'pom.xml' || name.startsWith('build.gradle') || name === 'libs.versions.toml') return 'maven';
  if (name === 'Podfile') return 'cocoapods';
  if (name === 'Package.swift' || name === 'project.pbxproj') return 'swiftpm';
  if (name === 'pubspec.yaml') return 'pub';
  if (name.endsWith('.csproj') || name === 'packages.config') return 'nuget';
  return null;
}

function packagesInManifest(
  name: string,
  text: string,
  ecosystem: string,
  wanted: string[],
): { name: string; version: string | null }[] {
  const found: { name: string; version: string | null }[] = [];
  if (ecosystem === 'npm' || ecosystem === 'composer') {
    let json: Record<string, unknown>;
    try {
      json = JSON.parse(text);
    } catch {
      return found;
    }
    const sections = ecosystem === 'npm'
      ? ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']
      : ['require', 'require-dev'];
    for (const section of sections) {
      const deps = json[section];
      if (typeof deps !== 'object' || deps === null) continue;
      for (const pkg of wanted) {
        const version = (deps as Record<string, unknown>)[pkg];
        if (typeof version === 'string') found.push({ name: pkg, version });
      }
    }
    return found;
  }
  for (const pkg of wanted) {
    if (ecosystem === 'maven') {
      const [group, artifact] = pkg.split(':');
      const hasPom = name === 'pom.xml' && text.includes(`<groupId>${group}</groupId>`) && text.includes(`<artifactId>${artifact}</artifactId>`);
      const hasGradle = name.startsWith('build.gradle') && text.includes(`${group}:${artifact}`);
      const hasCatalog = name === 'libs.versions.toml' && (
        text.includes(`"${group}:${artifact}`) ||
        new RegExp(`group\\s*=\\s*"${escapeRegex(group)}"\\s*,\\s*name\\s*=\\s*"${escapeRegex(artifact)}"`).test(text)
      );
      if (hasPom || hasGradle || hasCatalog) found.push({ name: pkg, version: null });
      continue;
    }
    if (ecosystem === 'cocoapods') {
      const line = new RegExp(`^\\s*pod\\s+['"]${escapeRegex(pkg)}(?:/[^'"]*)?['"](?:\\s*,\\s*['"]([^'"]+)['"])?`, 'm').exec(text);
      if (line) found.push({ name: pkg, version: line[1] ?? null });
      continue;
    }
    if (ecosystem === 'swiftpm') {
      const urls = text.match(/(?:https?:\/\/|git@)github\.com[/:][\w.-]+\/[\w.-]+/gi) ?? [];
      const normalised = urls.map((u) => u.replace(/^(?:https?:\/\/|git@)/i, '').replace(':', '/').replace(/\.git$/i, '').toLowerCase());
      if (normalised.includes(pkg.toLowerCase())) found.push({ name: pkg, version: null });
      continue;
    }
    if (ecosystem === 'pub') {
      const line = new RegExp(`^[ \\t]+${escapeRegex(pkg)}:[ \\t]*([^\\s#]*)`, 'm').exec(text);
      if (line) found.push({ name: pkg, version: /^[\^~<>=\d]/.test(line[1]) ? line[1] : null });
      continue;
    }
    const flags = ecosystem === 'pypi' ? 'im' : 'm';
    const boundary = `(?:^|[\\s"'\\[,(=])`;
    const after = `(?=$|[\\s"'=<>!~^,\\])@:;\\[]|\\.\\d)`;
    const pattern = new RegExp(`${boundary}${escapeRegex(pkg)}${after}`, flags);
    if (!pattern.test(text)) continue;
    let version: string | null = null;
    if (ecosystem === 'go') {
      const line = new RegExp(`${escapeRegex(pkg)}(?:/v\\d+)?\\s+(v[\\w.+-]+)`).exec(text);
      version = line ? line[1] : null;
    } else if (ecosystem === 'pypi') {
      const line = new RegExp(`^\\s*${escapeRegex(pkg)}\\s*([=<>!~][^\\s#;]+)`, 'im').exec(text);
      version = line ? line[1] : null;
    }
    found.push({ name: pkg, version });
  }
  return found;
}

export function scan(options: ScanOptions): Inventory {
  const root = resolve(options.root);
  const { knowledge } = options;
  const maxBytes = options.maxFileBytes ?? 1_000_000;
  const competitors = knowledge.competitors.map((c) => compileCompetitor(c.id, c.detection));
  const files: ScannedFile[] = [];
  const packages = new Map<string, PackageEvidence[]>();
  let scanned = 0;
  let skipped = 0;

  walk(
    root,
    new Set((options.exclude ?? []).map((dir) => resolve(dir))),
    (absolute) => {
      const name = basename(absolute);
      const ext = extname(name).toLowerCase();
      const language = LANGUAGE_BY_EXTENSION[ext];
      const envFile = isEnvFile(name);
      const manifest = isManifest(name);
      if (LOCKFILES.has(name)) return;
      if (!language && !envFile && !manifest && !DATA_EXTENSIONS.has(ext)) return;
      // Real .env files hold secrets (.env, .env.production, .env.staging, ...); only templates are read.
      if (envFile && !ENV_TEMPLATE.test(name)) {
        skipped += 1;
        return;
      }
      let text: string;
      try {
        if (lstatSync(absolute).size > maxBytes) {
          skipped += 1;
          return;
        }
        text = readFileSync(absolute, 'utf8');
      } catch {
        skipped += 1;
        return;
      }
      if (text.includes('\u0000')) {
        skipped += 1;
        return;
      }
      scanned += 1;
      const path = toPosix(relative(root, absolute));
      options.onProgress?.(scanned, path);

      if (manifest) {
        const ecosystem = ecosystemOf(name);
        if (ecosystem) {
          for (const competitor of competitors) {
            const wanted = competitor.detection.packages?.[ecosystem] ?? [];
            for (const found of packagesInManifest(name, text, ecosystem, wanted)) {
              const list = packages.get(competitor.id) ?? [];
              list.push({ ecosystem, name: found.name, version: found.version, manifest: path });
              packages.set(competitor.id, list);
            }
          }
        }
      }

      const signals: Signal[] = [];
      const seen = new Set<string>();
      const add = (signal: Signal) => {
        const key = `${signal.competitor}|${signal.kind}|${signal.line}|${signal.match}`;
        if (seen.has(key)) return;
        seen.add(key);
        signals.push(signal);
      };
      const lines = text.split(/\r?\n/);
      // Android resource XML (layouts, manifests) shares attribute names such as inputType= with call-control markup.
      const platformXml = ext === '.xml' && /xmlns:android=/.test(text);
      const markupApplies = competitors.map((c) =>
        platformXml ? [] : c.markup.filter((m) => m.files.length === 0 || m.files.some((re) => re.test(path))),
      );

      // Most files mention no provider: test each provider's patterns against the whole text once and
      // only walk the lines for providers that can match.
      const possible = competitors.map((c, i) =>
        (language ? (IMPORT_FALLBACK[language] ?? [language]).flatMap((l) => c.imports.get(l) ?? []) : [])
          .concat(envFile ? [] : [...c.apiHosts, ...markupApplies[i].flatMap((m) => m.content), ...c.webhookHeaders])
          .some((re) => multiline(re).test(text)),
      );

      lines.forEach((rawLine, index) => {
        const line = rawLine.length > MAX_LINE ? rawLine.slice(0, MAX_LINE) : rawLine;
        const lineNumber = index + 1;
        const envNames: string[] = [];
        if (envFile) {
          const match = ENV_FILE_LINE.exec(line);
          if (match) envNames.push(match[1]);
        } else if (language) {
          for (const pattern of ENV_REFERENCE_PATTERNS) {
            pattern.lastIndex = 0;
            for (const match of line.matchAll(pattern)) envNames.push(match[1]);
          }
        }

        competitors.forEach((competitor, i) => {
          if (possible[i] && language) {
            for (const re of (IMPORT_FALLBACK[language] ?? [language]).flatMap((l) => competitor.imports.get(l) ?? [])) {
              const match = re.exec(line);
              if (match) add({ competitor: competitor.id, kind: 'import', line: lineNumber, match: truncate(line) });
            }
          }
          if (possible[i] && !envFile) {
            for (const re of competitor.apiHosts) {
              const match = re.exec(line);
              if (match) add({ competitor: competitor.id, kind: 'api_host', line: lineNumber, match: truncate(match[0]) });
            }
            for (const markup of markupApplies[i]) {
              for (const re of markup.content) {
                const match = re.exec(line);
                if (match) add({ competitor: competitor.id, kind: 'markup', line: lineNumber, match: truncate(`${markup.name}: ${match[0]}`) });
              }
            }
            for (const re of competitor.webhookHeaders) {
              const match = re.exec(line);
              if (match) add({ competitor: competitor.id, kind: 'webhook_header', line: lineNumber, match: truncate(match[0]) });
            }
          }
          for (const envName of envNames) {
            if (competitor.envVars.some((re) => re.test(envName))) {
              add({ competitor: competitor.id, kind: 'env_var', line: lineNumber, match: envName });
            }
          }
        });
      });

      // Weak evidence: a code file that names a provider but matched nothing else for it.
      if (language) {
        for (const competitor of competitors) {
          if (signals.some((s) => s.competitor === competitor.id) || !competitor.mentions.some((re) => re.test(text))) continue;
          const index = lines.findIndex((l) => !NOT_A_MENTION.test(l) && competitor.mentions.some((re) => re.test(l.length > MAX_LINE ? l.slice(0, MAX_LINE) : l)));
          if (index >= 0) add({ competitor: competitor.id, kind: 'mention', line: index + 1, match: truncate(lines[index]) });
        }
      }

      if (signals.length > 0) {
        files.push({
          path,
          language: language ?? (envFile ? 'env' : ext.replace('.', '') || 'text'),
          competitors: [...new Set(signals.map((s) => s.competitor))].sort(),
          signals: signals.sort((a, b) => a.line - b.line || compareText(a.competitor, b.competitor) || compareText(a.kind, b.kind) || compareText(a.match, b.match)),
        });
      }
    },
    () => {
      skipped += 1;
    },
  );

  files.sort((a, b) => compareText(a.path, b.path));

  // Mentions only count for providers that strong evidence (packages or other signals) confirms.
  const confirmed = new Set([
    ...packages.keys(),
    ...files.flatMap((f) => f.signals.filter((s) => s.kind !== 'mention').map((s) => s.competitor)),
  ]);
  for (let i = files.length - 1; i >= 0; i -= 1) {
    const file = files[i];
    file.signals = file.signals.filter((s) => s.kind !== 'mention' || confirmed.has(s.competitor));
    file.competitors = [...new Set(file.signals.map((s) => s.competitor))].sort();
    if (file.signals.length === 0) files.splice(i, 1);
  }

  const providers: ProviderSummary[] = [];
  for (const competitor of competitors) {
    const providerFiles = files.filter((f) => f.competitors.includes(competitor.id));
    const providerPackages = (packages.get(competitor.id) ?? []).sort(
      (a, b) => compareText(a.manifest, b.manifest) || compareText(a.name, b.name),
    );
    if (providerFiles.length === 0 && providerPackages.length === 0) continue;
    const signalCounts: Partial<Record<SignalKind, number>> = {};
    const envVars = new Set<string>();
    for (const file of providerFiles) {
      for (const signal of file.signals) {
        if (signal.competitor !== competitor.id) continue;
        signalCounts[signal.kind] = (signalCounts[signal.kind] ?? 0) + 1;
        if (signal.kind === 'env_var') envVars.add(signal.match);
      }
    }
    providers.push({
      competitor: competitor.id,
      display_name: competitor.detection.display_name,
      packages: providerPackages,
      files: providerFiles.length,
      env_vars: [...envVars].sort(),
      signal_counts: signalCounts,
      console_config: competitor.detection.console_config ?? [],
    });
  }

  return {
    schema_version: INVENTORY_SCHEMA_VERSION,
    tool: { name: '@telnyx/migrate', version: options.toolVersion ?? '0.0.0' },
    providers,
    files,
    stats: { files_scanned: scanned, files_skipped: skipped },
  };
}
