/**
 * The Activity panel shows what Ultron's tools did (1.4.2). Stored tool
 * results are raw payloads meant for the model — a JSON dump wrapped in an
 * "UNTRUSTED DATA from …" envelope, with unicode escapes and all. These pure
 * functions turn one stored action into a human summary for the main view;
 * the raw payload belongs only in the expandable raw-data detail.
 */

export type ActionLike = { tool: string; args: string; result: string };

export type ActionSummary = {
  /** One human sentence for the main view. Never raw JSON, never the envelope. */
  headline: string;
  /** Extra human lines under the headline (result titles with their source). */
  lines: string[];
};

const UNTRUSTED = /^UNTRUSTED DATA from ([^:]+):\s*/;

/** The stored result without its "UNTRUSTED DATA from X:" envelope. */
export function unwrapResult(raw: string): { source: string; body: string } {
  const m = (raw ?? '').match(UNTRUSTED);
  return m ? { source: m[1].trim(), body: raw.slice(m[0].length) } : { source: '', body: raw ?? '' };
}

/** Literal \uXXXX escapes left in plain text, decoded. */
function decodeEscapes(text: string): string {
  return text.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

function parseJsonLoose(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    /* not (complete) JSON — the stored result is cut at 500 chars, so an
       array can lose its tail; salvage below handles that */
  }
  return undefined;
}

function decodeLiteral(raw: string): string {
  try {
    return JSON.parse(`"${raw}"`) as string;
  } catch {
    return decodeEscapes(raw);
  }
}

type Hit = { title: string; source: string };

function hostOf(link: string): string {
  try {
    return new URL(link).hostname.replace(/^www\./, '');
  } catch {
    return link;
  }
}

function hitsFromParsed(parsed: unknown): Hit[] {
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    .map((x) => ({
      title: typeof x.title === 'string' ? x.title : typeof x.name === 'string' ? x.name : '',
      source: typeof x.link === 'string' ? hostOf(x.link) : typeof x.source === 'string' ? x.source : '',
    }))
    .filter((h) => h.title);
}

/** Titles/links salvaged from a JSON array too truncated to parse whole. */
function hitsFromRaw(body: string): Hit[] {
  const titles = [...body.matchAll(/"title"\s*:\s*"((?:\\.|[^"\\])*)"/g)].map((m) => decodeLiteral(m[1]));
  if (!titles.length) return [];
  const links = [...body.matchAll(/"link"\s*:\s*"((?:\\.|[^"\\])*)"/g)].map((m) => decodeLiteral(m[1]));
  return titles.map((title, i) => ({ title, source: links[i] ? hostOf(links[i]) : '' }));
}

function parseArgs(args: string): Record<string, unknown> {
  const parsed = parseJsonLoose(args || '');
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
}

const clip = (text: string, max = 160) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/** One stored action as a human summary. Pure: no rendering, no tr(). */
export function summarizeAction(a: ActionLike): ActionSummary {
  const { body } = unwrapResult(a.result);
  const parsed = parseJsonLoose(body.trim());
  const hits = hitsFromParsed(parsed).length ? hitsFromParsed(parsed) : hitsFromRaw(body);
  const args = parseArgs(a.args);
  const query = typeof args.query === 'string' ? args.query : '';

  if (a.tool === 'web_search' || (hits.length && query)) {
    const n = hits.length;
    return {
      headline: query
        ? `Searched for “${query}” — ${n} result${n === 1 ? '' : 's'}`
        : `Web search — ${n} result${n === 1 ? '' : 's'}`,
      lines: hits.map((h) => (h.source ? `${h.title} · ${h.source}` : h.title)),
    };
  }
  if (hits.length) {
    return {
      headline: `${hits.length} result${hits.length === 1 ? '' : 's'}`,
      lines: hits.map((h) => (h.source ? `${h.title} · ${h.source}` : h.title)),
    };
  }
  if (parsed !== undefined) {
    if (Array.isArray(parsed)) return { headline: `${parsed.length} item${parsed.length === 1 ? '' : 's'}`, lines: [] };
    if (parsed && typeof parsed === 'object') {
      const pairs = Object.entries(parsed as Record<string, unknown>)
        .filter(([, v]) => typeof v === 'string' || typeof v === 'number')
        .slice(0, 3)
        .map(([k, v]) => `${k}: ${v}`);
      if (pairs.length) return { headline: clip(pairs.join(' · ')), lines: [] };
    }
    return { headline: clip(String(parsed)), lines: [] };
  }
  // Not JSON at all: the payload as clean plain text, first sentence.
  const text = decodeEscapes(body).replace(/\s+/g, ' ').trim();
  const sentence = text.match(/^[^.!?…]+[.!?…]?/)?.[0] ?? text;
  return { headline: clip(sentence), lines: [] };
}
