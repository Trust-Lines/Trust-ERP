import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { GUIDES, findGuide } from '@/lib/guides';

// Every page in the platform shell has a guide (GM 2026-12-30), in English and Turkish.
const ROOT = path.join(process.cwd(), 'app', '(platform)');
// Redirect-only pages, not-found / forbidden, the dev showcase.
const SKIP = new Set([
  '/home', '/meetings', '/my-tasks', '/notifications', '/hr/messages', '/hr/my-work',
  '/marketing/potentials', '/tlines-pm', '/it/phones/[id]', '/forbidden', '/[...missing]', '/dev/ui',
]);

function pageRoutes(dir: string, base = ''): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) out.push(...pageRoutes(path.join(dir, e.name), `${base}/${e.name}`));
    else if (e.name === 'page.tsx') out.push(base || '/');
  }
  return out;
}

describe('page guides', () => {
  it('cover every platform page', () => {
    const missing = pageRoutes(ROOT).filter(r => !SKIP.has(r) && !GUIDES[r]);
    expect(missing).toEqual([]);
  });

  it('have both languages everywhere', () => {
    for (const [route, g] of Object.entries(GUIDES)) {
      for (const l of [g.title, g.purpose, ...g.steps, ...g.data, ...(g.tips ?? [])]) {
        expect(l.en.trim(), route).not.toBe('');
        expect(l.tr.trim(), route).not.toBe('');
      }
    }
  });

  it('match real paths, fixed segments first', () => {
    expect(findGuide('/leads/new')).toBe(GUIDES['/leads/new']);
    expect(findGuide('/leads/3f2c')).toBe(GUIDES['/leads/[id]']);
    expect(findGuide('/projects/abc/delivery')).toBe(GUIDES['/projects/[id]/delivery']);
    expect(findGuide('/marketing/prospects/trash')).toBe(GUIDES['/marketing/prospects/trash']);
    expect(findGuide('/dashboard/')).toBe(GUIDES['/dashboard']);
    expect(findGuide('/nowhere')).toBeNull();
  });
});
