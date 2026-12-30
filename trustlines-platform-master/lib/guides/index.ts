import type { GuideMap, PageGuide } from './types';
import { WORKSPACE_GUIDES } from './content/workspace';
import { SALES_GUIDES } from './content/sales';
import { DESIGN_GUIDES } from './content/design';
import { PROJECT_GUIDES } from './content/projects';
import { OPERATIONS_GUIDES } from './content/operations';
import { PEOPLE_GUIDES } from './content/people';

export type { GuideLang, L, PageGuide } from './types';

export const GUIDES: GuideMap = {
  ...WORKSPACE_GUIDES,
  ...SALES_GUIDES,
  ...DESIGN_GUIDES,
  ...PROJECT_GUIDES,
  ...OPERATIONS_GUIDES,
  ...PEOPLE_GUIDES,
};

/** "/projects/[id]/delivery" → /^\/projects\/[^/]+\/delivery$/ */
function patternRegex(pattern: string): RegExp {
  const body = pattern
    .split('/')
    .map(seg => (/^\[.+\]$/.test(seg) ? '[^/]+' : seg.replace(/[.*+?^${}()|\\]/g, '\\$&')))
    .join('\\/');
  return new RegExp(`^${body}$`);
}

const COMPILED = Object.entries(GUIDES)
  .map(([pattern, guide]) => ({
    pattern,
    guide,
    re: patternRegex(pattern),
    // Fixed segments beat [id] segments ("/leads/new" before "/leads/[id]").
    rank: pattern.split('/').filter(s => s && !s.startsWith('[')).length,
  }))
  .sort((a, b) => b.rank - a.rank);

/** The guide for a pathname; a detail page without its own guide falls back to its parent's. */
export function findGuide(pathname: string): PageGuide | null {
  let path = pathname.replace(/\/+$/, '') || '/';
  while (path) {
    const hit = COMPILED.find(c => c.re.test(path));
    if (hit) return hit.guide;
    const cut = path.lastIndexOf('/');
    if (cut <= 0) break;
    path = path.slice(0, cut);
  }
  return null;
}
