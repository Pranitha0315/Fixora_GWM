// Node typings are intentionally not installed in this project; this spec only
// reads stylesheets from disk, so the two node modules are loaded untyped.
// @ts-expect-error no type definitions for node built-ins
import * as nodeFs from 'node:fs';
// @ts-expect-error no type definitions for node built-ins
import * as nodePath from 'node:path';
import { describe, expect, it } from 'vitest';

interface FsLike {
  readdirSync(dir: string): string[];
  readFileSync(path: string, encoding: string): string;
  statSync(path: string): { isDirectory(): boolean };
}
interface PathLike {
  join(...parts: string[]): string;
}
const { readdirSync, readFileSync, statSync } = nodeFs as unknown as FsLike;
const { join } = nodePath as unknown as PathLike;
const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();

const ROOT = join(cwd, 'src');

function scssFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name: string) => {
    const path = join(dir, name);
    return statSync(path).isDirectory()
      ? scssFiles(path)
      : path.endsWith('.scss')
        ? [path]
        : [];
  });
}

const tokensSource = readFileSync(join(ROOT, 'styles', '_tokens.scss'), 'utf-8');
const defined = (source: string) =>
  new Set(Array.from(source.matchAll(/(--[a-z0-9-]+)\s*:/g), (m) => m[1]));

describe('design tokens', () => {
  const globalTokens = defined(tokensSource);

  it('defines every token a stylesheet consumes (no silent light-colour fallbacks)', () => {
    const missing: string[] = [];
    for (const file of scssFiles(ROOT)) {
      const source = readFileSync(file, 'utf-8');
      const local = defined(source);
      for (const match of source.matchAll(/var\(\s*(--[a-z0-9-]+)/g)) {
        const name = match[1];
        if (!globalTokens.has(name) && !local.has(name)) {
          missing.push(`${file.replace(ROOT, '')}: ${name}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('provides the approved dark theme palette (Premium UI V2 references)', () => {
    const dark = tokensSource.slice(tokensSource.indexOf(':root.dark-theme'));
    expect(dark).toContain('--fx-color-background: #0b1423');
    expect(dark).toContain('--fx-color-surface: #112233');
    expect(dark).toContain('--fx-color-primary: #14d8c8');
    expect(dark).toContain('--fx-color-border: #294356');
    expect(dark).toContain('--fx-color-text: #f1f5f9');
    expect(dark).toContain('--fx-color-text-muted: #94a3b8');
  });

  it('provides the approved light theme palette', () => {
    const light = tokensSource.slice(0, tokensSource.indexOf(':root.dark-theme'));
    expect(light).toContain('--fx-color-background: #f1f5f9');
    expect(light).toContain('--fx-color-surface: #ffffff');
    expect(light).toContain('--fx-color-text: #0f172a');
    expect(light).toContain('--fx-color-text-muted: #475569');
    expect(light).toContain('--fx-color-border: #e2e8f0');
    expect(light).toContain('--fx-color-primary: #0f766e');
  });

  it('keeps the navy sidebar token in both themes', () => {
    expect(tokensSource).toContain('--fx-sidebar-background: #071522');
  });
});
