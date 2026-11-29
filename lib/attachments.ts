import { fetchPage, type Page, type PageLink } from './fetcher.js';
import { canonicalUrl } from './text.js';
import { isOfficialHost } from './verify.js';

const WANTED = /notification|bulletin|advertis|advt|information|brochure|detailed|full notice|official notice|recruitment|vacanc|apply|eligib|scheme guidelines|guidelines|download|\.pdf/i;
const UNWANTED = /result|answer|\bkey\b|admit|hall ?ticket|privacy|login|log in|sign ?in|faq|syllabus|sample|previous|old |archive|tender|contact|about|feedback|sitemap|accessibility|facebook|twitter|youtube|instagram/i;

/**
 * Short landing pages ("Application form live!") only point to the real document (information bulletin /
 * notification PDF). These are the links worth reading in addition to the page itself.
 */
export function pickAttachments(page: { url: string; links: PageLink[] }, max = 3): PageLink[] {
  const self = canonicalUrl(page.url);
  const out: PageLink[] = [];
  const seen = new Set<string>();
  const scored = page.links
    .map((l) => ({ l, score: scoreLink(l) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  for (const { l } of scored) {
    if (out.length >= max) break;
    const c = canonicalUrl(l.href);
    if (c === self || seen.has(c)) continue;
    if (!/^https?:/i.test(l.href) || !isOfficialHost(l.href, page.url)) continue;
    seen.add(c);
    out.push(l);
  }
  return out;
}

function scoreLink(l: PageLink): number {
  const hay = `${l.text} ${l.href}`;
  if (UNWANTED.test(hay)) return 0;
  if (!WANTED.test(hay)) return 0;
  let s = 1;
  if (/\.pdf(\?|$)/i.test(l.href)) s += 3;
  if (/notification|bulletin|advertis|advt|brochure|detailed/i.test(hay)) s += 2;
  if (/information/i.test(hay)) s += 1;
  return s;
}

export interface Attached {
  text: string;
  links: PageLink[];
  used: string[];
}

/** Reads up to `max` attached documents quickly (short timeouts) and returns their text, labelled. */
export async function loadAttachments(page: { url: string; links: PageLink[] }, max = 3): Promise<Attached> {
  const picks = pickAttachments(page, max);
  if (!picks.length) return { text: '', links: [], used: [] };
  const results = await Promise.allSettled(picks.map((l) => fetchPage(l.href, { fast: true })));
  let text = '';
  const links: PageLink[] = [];
  const used: string[] = [];
  results.forEach((r, i) => {
    if (r.status !== 'fulfilled') return;
    const p: Page = r.value;
    if (!p.ok || p.text.length < 200) return;
    used.push(picks[i].href);
    text += `\n\nATTACHED DOCUMENT (${picks[i].text || 'document'} – ${picks[i].href}):\n${p.text.slice(0, 25_000)}`;
    links.push(...p.links);
  });
  return { text, links, used };
}
