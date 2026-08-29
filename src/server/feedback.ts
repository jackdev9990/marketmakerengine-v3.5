/**
 * Support tickets.
 *
 *   POST /api/feedback   { contact, message, context? }   ->  { ok, id }
 *
 * The file is the system of record: every ticket is appended to data/tickets/tickets.ndjson the
 * moment it arrives, before any attempt to forward it, so a ticket can never be lost to a mail
 * provider having a bad minute. Forwarding is optional and additive:
 *
 *   FEEDBACK_TO + RESEND_API_KEY            -> one email per ticket (Resend)
 *   FEEDBACK_TG_BOT_TOKEN + FEEDBACK_TG_CHAT_ID -> one Telegram message per ticket
 *
 * With neither configured the route still works and `npm run tickets` lists what has come in.
 *
 * No auth - a feedback channel that needs an account is a feedback channel nobody uses - so the
 * abuse controls are the shape of the request: a small body, short fields, and a per-address
 * rate limit that is generous for a human and useless for a script.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

export const TICKETS_DIR = join('data', 'tickets');
export const TICKETS_FILE = join(TICKETS_DIR, 'tickets.ndjson');

const MAX_BODY = 16 * 1024;
const MAX_CONTACT = 200;
const MAX_MESSAGE = 4000;
const MAX_CONTEXT = 2000;

/* Five tickets per address per ten minutes. A person reporting three different things in a row
   never meets this; a loop does on its sixth iteration. */
const RATE_WINDOW_MS = 10 * 60_000;
const RATE_MAX = 5;
const recent = new Map<string, number[]>();

export interface Ticket {
  id: string;
  ts: string;
  contact: string;
  message: string;
  context: Record<string, unknown>;
  ip: string;
}

const newId = () => randomBytes(4).toString('hex');

function clientIp(req: IncomingMessage): string {
  /* Behind nginx the real address is in the header; straight from the socket otherwise. The first
     hop only - anything a client can append itself is not trusted to identify it. */
  const fwd = req.headers['x-forwarded-for'];
  const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim();
  return first || req.socket.remoteAddress || 'unknown';
}

/* Only ACCEPTED tickets count. A person whose first two attempts bounce on validation has not
   sent anything yet, and locking them out for trying would be the wrong lesson. */
function rateLimited(ip: string): boolean {
  const now = Date.now();
  const hits = (recent.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  recent.set(ip, hits);
  return hits.length >= RATE_MAX;
}
function recordHit(ip: string): void {
  const now = Date.now();
  (recent.get(ip) ?? recent.set(ip, []).get(ip)!).push(now);
  // keep the map from growing with every address that ever wrote once
  if (recent.size > 5000) {
    for (const [k, v] of recent) if (!v.some((t) => now - t < RATE_WINDOW_MS)) recent.delete(k);
  }
}

function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        resolve(null);
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => resolve(null));
  });
}

/* Control characters out, length capped, whitespace trimmed. The message keeps its newlines. */
const clean = (v: unknown, max: number, keepNewlines: boolean): string => {
  if (typeof v !== 'string') return '';
  const re = keepNewlines ? /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g : /[\x00-\x1f\x7f]/g;
  return v.replace(re, '').trim().slice(0, max);
};

export function appendTicket(t: Ticket): void {
  if (!existsSync(TICKETS_DIR)) mkdirSync(TICKETS_DIR, { recursive: true });
  appendFileSync(TICKETS_FILE, JSON.stringify(t) + '\n');
}

export function readTickets(): Ticket[] {
  if (!existsSync(TICKETS_FILE)) return [];
  return readFileSync(TICKETS_FILE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      try { return JSON.parse(l) as Ticket; } catch { return null; }
    })
    .filter((t): t is Ticket => !!t);
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

async function forwardEmail(t: Ticket): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.FEEDBACK_TO;
  if (!key || !to) return;
  const from = process.env.FEEDBACK_FROM ?? 'liquiditycharts <tickets@liquiditycharts.xyz>';
  const ctx = Object.entries(t.context).map(([k, v]) => `${k}: ${String(v)}`).join('\n');
  const text = [`Ticket #${t.id}`, `Reach out via: ${t.contact}`, '', t.message, '', '--', ctx].join('\n');
  const html =
    `<div style="font-family:system-ui,sans-serif;line-height:1.5;color:#111">` +
    `<p><strong>Ticket #${esc(t.id)}</strong></p>` +
    `<p><strong>Reach out via:</strong> ${esc(t.contact)}</p>` +
    `<p style="white-space:pre-wrap;border-left:3px solid #ccc;padding:8px 12px">${esc(t.message)}</p>` +
    `<pre style="color:#666;font-size:12px">${esc(ctx)}</pre></div>`;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject: `liquiditycharts ticket #${t.id} - ${t.contact.slice(0, 40)}`, text, html }),
    });
    if (!res.ok) console.warn(`[feedback] resend ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
  } catch (e) {
    console.warn(`[feedback] resend failed: ${(e as Error).message}`);
  }
}

async function forwardTelegram(t: Ticket): Promise<void> {
  const token = process.env.FEEDBACK_TG_BOT_TOKEN;
  const chat = process.env.FEEDBACK_TG_CHAT_ID;
  if (!token || !chat) return;
  const ctx = Object.entries(t.context).map(([k, v]) => `${k}: ${String(v)}`).join('\n');
  const text = `Ticket #${t.id}\nvia: ${t.contact}\n\n${t.message}\n\n${ctx}`.slice(0, 4000);
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
    });
    if (!res.ok) console.warn(`[feedback] telegram ${res.status}`);
  } catch (e) {
    console.warn(`[feedback] telegram failed: ${(e as Error).message}`);
  }
}

/** Handle POST /api/feedback. Writes the response itself. */
export async function handleFeedback(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const json = (code: number, obj: unknown) => {
    res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(obj));
  };
  if (req.method !== 'POST') return json(405, { error: 'POST only' });

  const ip = clientIp(req);
  if (rateLimited(ip)) return json(429, { error: 'Too many messages in a short time. Try again in a few minutes.' });

  const raw = await readBody(req);
  if (raw == null) return json(413, { error: 'That message is too long.' });
  let body: any;
  try { body = JSON.parse(raw); } catch { return json(400, { error: 'Malformed request.' }); }

  const contact = clean(body?.contact, MAX_CONTACT, false);
  const message = clean(body?.message, MAX_MESSAGE, true);
  if (!contact) return json(400, { error: 'Tell us how to reach you.' });
  if (!message) return json(400, { error: 'The message is empty.' });

  /* Context is whatever the client chose to attach - version, symbol, viewport - kept as a flat
     bag of short strings. It helps reproduce a report; it is never trusted for anything else. */
  const context: Record<string, unknown> = {};
  if (body?.context && typeof body.context === 'object') {
    let used = 0;
    for (const [k, v] of Object.entries(body.context)) {
      if (used > MAX_CONTEXT) break;
      const key = clean(k, 40, false);
      const val = clean(typeof v === 'string' ? v : JSON.stringify(v), 300, false);
      if (!key || !val) continue;
      context[key] = val;
      used += key.length + val.length;
    }
  }
  context.ua = clean(req.headers['user-agent'], 300, false);

  const ticket: Ticket = { id: newId(), ts: new Date().toISOString(), contact, message, context, ip };
  recordHit(ip);
  try {
    appendTicket(ticket);
  } catch (e) {
    console.error(`[feedback] could not write ticket: ${(e as Error).message}`);
    return json(500, { error: "Couldn't save your message. Try again in a moment." });
  }
  console.log(`[feedback] #${ticket.id} from ${contact}: ${message.slice(0, 80).replace(/\n/g, ' ')}`);

  // forwarding is fire-and-forget: the ticket is already on disk, and the sender has waited enough
  void forwardEmail(ticket);
  void forwardTelegram(ticket);

  return json(200, { ok: true, id: ticket.id });
}
