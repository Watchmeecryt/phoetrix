import 'server-only';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { getCompare } from './compare';
import { getCandles, getMarkets } from './phoenix';
import { fillsSince, liqWindow } from './liqs';
import { oiHour } from './alertData';
import { readJson, writeJson } from './store';
import { rankIn } from '@/lib/rank';
import { VENUE_BY_ID } from '@/lib/venues';
import type { ComparePayload } from '@/lib/compareTypes';
import { ALERT_TYPES, MAX_RULES, type AlertType, type PublicConfig, type RankMetric } from '@/lib/alertTypes';

/* Bring-your-own-bot Telegram alerts. Each person pastes their own bot token; it is kept only in a
 * file on the server volume (mode 0600), is never sent back to the browser and is never logged. */

type Rule = { id: string; type: AlertType; symbol: string; threshold?: number; metric?: RankMetric; cooldownMin: number; lastSentAt?: number; wasTrue?: boolean; sign?: number; cursor?: number };
type Config = {
  id: string; keyHash: string; token: string; botId: number; bot: { username: string; name: string };
  chatId?: string; chatName?: string; offset?: number; active: boolean; rules: Rule[]; createdAt: number; updatedAt: number; lastError?: string;
};
const FILE = 'alerts.json';
const MAX_CONFIGS = 1000;
const g = globalThis as unknown as { __ptAlerts?: Config[]; __ptRate?: Map<string, number[]>; __ptAlertBusy?: boolean };
const all = () => (g.__ptAlerts ??= readJson<Config[]>(FILE, []));
const persist = () => writeJson(FILE, all(), true);
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export class AlertError extends Error { constructor(msg: string, public status = 400) { super(msg); } }

/** Simple per-IP limiter so this server cannot be used as a Telegram relay. */
export function limit(ip: string, bucket: string, max: number, windowMs: number) {
  const m: Map<string, number[]> = (g.__ptRate ??= new Map<string, number[]>());
  const k = `${bucket}:${ip}`;
  const now = Date.now();
  const hits = (m.get(k) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= max) throw new AlertError('Too many requests. Wait a moment and try again.', 429);
  hits.push(now);
  m.set(k, hits);
  if (m.size > 5000) for (const [kk, v] of m) if (!v.some((t) => now - t < windowMs)) m.delete(kk);
}

/* ---------------- Telegram ---------------- */
async function tg<T>(token: string, method: string, body?: Record<string, unknown> | FormData): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${(process.env.TELEGRAM_API_BASE || "https://api.telegram.org").replace(/\/$/, "")}/bot${token}/${method}`, {
      method: 'POST',
      headers: body instanceof FormData ? undefined : { 'content-type': 'application/json' },
      body: body instanceof FormData ? body : JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new AlertError('Could not reach Telegram. Try again in a moment.', 502); // never include the request URL: it holds the token
  }
  const j = (await res.json().catch(() => null)) as { ok?: boolean; result?: T; description?: string } | null;
  if (!j?.ok) {
    const d = (j?.description ?? `HTTP ${res.status}`).replace(token, '***');
    throw new AlertError(/unauthorized|not found/i.test(d) ? 'Telegram does not accept this token. Copy it again from BotFather.' : `Telegram: ${d}`, 400);
  }
  return j.result as T;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const SITE = () => (process.env.SITE_URL || '').replace(/\/$/, '');
export const tradeUrl = (symbol: string) => `https://www.phoenix.trade/${encodeURIComponent(symbol)}`;

/* ---------------- Config access ---------------- */
export function findConfig(id: string, key: string): Config { return find(id, key); }
function find(id: string, key: string): Config {
  const c = all().find((x) => x.id === id);
  const ok = c && key && (() => { const a = Buffer.from(sha(key)); const b = Buffer.from(c.keyHash); return a.length === b.length && timingSafeEqual(a, b); })();
  if (!c || !ok) throw new AlertError('This setup was not found. Start again.', 404);
  return c;
}
export function toPublic(c: Config): PublicConfig {
  return {
    id: c.id, bot: c.bot, chat: c.chatId ? { id: c.chatId, name: c.chatName ?? 'your chat' } : null, active: c.active, lastError: c.lastError,
    rules: c.rules.map((r) => ({ id: r.id, type: r.type, symbol: r.symbol, threshold: r.threshold, metric: r.metric, cooldownMin: r.cooldownMin, lastSentAt: r.lastSentAt })),
  };
}

/* ---------------- Setup flow ---------------- */
export async function connect(token: string): Promise<{ id: string; key: string; config: PublicConfig }> {
  token = token.trim();
  if (!/^\d{5,}:[A-Za-z0-9_-]{30,}$/.test(token)) throw new AlertError('That does not look like a bot token. It looks like 123456789:ABC-DEF… and comes from BotFather.');
  const me = await tg<{ id: number; username?: string; first_name: string; is_bot: boolean }>(token, 'getMe');
  if (!me.is_bot) throw new AlertError('That token does not belong to a bot.');
  const hook = await tg<{ url?: string }>(token, 'getWebhookInfo');
  if (hook.url) throw new AlertError('This bot already sends its messages to a webhook, so Phoetrix cannot see your first message. Use a new bot made just for alerts.');
  if (all().length >= MAX_CONFIGS) throw new AlertError('Too many setups on this server right now. Try again later.', 503);
  // One setup per bot: whoever holds the token owns it.
  g.__ptAlerts = all().filter((c) => c.botId !== me.id);
  const key = randomBytes(24).toString('base64url');
  const c: Config = {
    id: randomBytes(8).toString('hex'), keyHash: sha(key), token, botId: me.id, bot: { username: me.username ?? '', name: me.first_name },
    active: false, rules: [], createdAt: Date.now(), updatedAt: Date.now(),
  };
  all().push(c);
  persist();
  return { id: c.id, key, config: toPublic(c) };
}

/** Look for the first message sent to the bot and remember that chat. */
export async function detectChat(id: string, key: string): Promise<PublicConfig> {
  const c = find(id, key);
  if (c.chatId) return toPublic(c);
  const updates = await tg<{ update_id: number; message?: Chatty; channel_post?: Chatty; my_chat_member?: { chat: Chat } }[]>(c.token, 'getUpdates', {
    offset: c.offset, timeout: 0, allowed_updates: ['message', 'channel_post', 'my_chat_member'],
  });
  type Chat = { id: number; type: string; title?: string; first_name?: string; username?: string };
  type Chatty = { chat: Chat };
  let chat: Chat | null = null;
  for (const u of updates) {
    c.offset = u.update_id + 1;
    const ch = u.message?.chat ?? u.channel_post?.chat ?? u.my_chat_member?.chat;
    if (ch) chat = ch;
  }
  if (chat) {
    c.chatId = String(chat.id);
    c.chatName = chat.title || [chat.first_name, chat.username ? `@${chat.username}` : ''].filter(Boolean).join(' ') || 'your chat';
    c.updatedAt = Date.now();
    await tg(c.token, 'sendMessage', { chat_id: c.chatId, parse_mode: 'HTML', text: '✅ <b>Connected to Phoetrix alerts</b>\nGo back to Phoetrix to choose your markets and switch alerts on.' }).catch(() => {});
  }
  persist();
  return toPublic(c);
}

export async function saveRules(id: string, key: string, input: { active: boolean; rules: unknown[] }): Promise<PublicConfig> {
  const c = find(id, key);
  if (!Array.isArray(input.rules) || input.rules.length > MAX_RULES) throw new AlertError(`Choose up to ${MAX_RULES} alerts.`);
  const markets = new Set((await getMarkets()).map((m) => m.symbol));
  const types: AlertType[] = ALERT_TYPES.map((t) => t.id);
  const rules: Rule[] = input.rules.map((raw) => {
    const r = raw as Partial<Rule>;
    if (!r.type || !types.includes(r.type)) throw new AlertError('Unknown alert type.');
    if (!r.symbol || !markets.has(r.symbol)) throw new AlertError(`${String(r.symbol).slice(0, 12)} is not a Phoenix market.`);
    const rule: Rule = { id: /^[a-f0-9]{8}$/.test(String(r.id)) ? String(r.id) : randomBytes(4).toString('hex'), type: r.type, symbol: r.symbol, cooldownMin: [15, 60, 360, 1440].includes(Number(r.cooldownMin)) ? Number(r.cooldownMin) : 360 };
    const info = ALERT_TYPES.find((x) => x.id === r.type)!;
    if (info.unit) {
      const t = Number(r.threshold);
      const lo = Math.min(info.min ?? 0.1, 0.1), hi = info.max ?? 1000;
      if (!(t >= lo && t <= hi)) throw new AlertError(`${info.label}: enter a number between ${lo} and ${hi.toLocaleString('en-US')}.`);
      rule.threshold = t;
    }
    if (r.type === 'rank1') {
      if (r.metric !== 'spread' && r.metric !== 'oi' && r.metric !== 'volume') throw new AlertError('Choose spread, open interest or volume.');
      rule.metric = r.metric;
    }
    const old = c.rules.find((x) => x.id === rule.id);
    if (old && old.type === rule.type && old.symbol === rule.symbol) { rule.lastSentAt = old.lastSentAt; rule.wasTrue = old.wasTrue; rule.sign = old.sign; rule.cursor = old.cursor; }
    return rule;
  });
  if (input.active && !c.chatId) throw new AlertError('Connect your chat first.');
  c.rules = rules;
  c.active = !!input.active && rules.length > 0;
  c.lastError = undefined;
  c.updatedAt = Date.now();
  persist();
  return toPublic(c);
}

export async function remove(id: string, key: string) {
  const c = find(id, key);
  g.__ptAlerts = all().filter((x) => x !== c);
  persist();
}

/* ---------------- Evaluation and messages ---------------- */
type Eval = { level: boolean; edge: boolean; text: string };
const yr = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
const vn = (v: string) => VENUE_BY_ID[v as keyof typeof VENUE_BY_ID]?.name ?? v;
const usdC = (n: number) => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`);
const px = (n: number) => `$${n >= 100 ? n.toLocaleString('en-US', { maximumFractionDigits: 2 }) : n.toPrecision(5)}`;

export function evaluate(r: Pick<Rule, 'type' | 'symbol' | 'threshold' | 'metric'>, c: ComparePayload): Eval | null {
  if (c.selected !== r.symbol) return null;
  const rows = c.rows;
  const ph = rows.find((x) => x.venue === 'phoenix');
  if (!ph) return null;
  const sym = esc(c.selected);
  const tail = '\n\n<i>Public venue data, before fees. Not financial advice.</i>';
  if (r.type === 'gap') {
    const f = rows.filter((x) => x.venue !== 'phoenix' && x.fundingYearly != null && (x.oiUsd >= 10_000 || x.oiUsd === 0));
    if (ph.fundingYearly == null || !f.length) return null;
    let best = f[0];
    for (const x of f) if (Math.abs(ph.fundingYearly - x.fundingYearly!) > Math.abs(ph.fundingYearly - best.fundingYearly!)) best = x;
    const gap = Math.abs(ph.fundingYearly - best.fundingYearly!);
    const phHigher = ph.fundingYearly > best.fundingYearly!;
    return { level: gap >= (r.threshold ?? 0), edge: false, text:
      `📈 <b>Funding gap · ${sym}</b>\nPhoenix <b>${yr(ph.fundingYearly)}</b> a year, ${esc(vn(best.venue))} <b>${yr(best.fundingYearly!)}</b>.\nGap <b>${gap.toFixed(2)}% a year</b> (your alert: ${r.threshold}%).\n\nLong on <b>${phHigher ? esc(vn(best.venue)) : 'Phoenix'}</b> · short on <b>${phHigher ? 'Phoenix' : esc(vn(best.venue))}</b>${tail}` };
  }
  if (r.type === 'discount') {
    const o = rows.filter((x) => x.venue !== 'phoenix' && x.mark > 0).sort((a, b) => a.mark - b.mark);
    if (!o.length || !(ph.mark > 0)) return null;
    const bps = ((o[0].mark - ph.mark) / o[0].mark) * 10_000;
    return { level: bps >= (r.threshold ?? 0), edge: false, text:
      `💸 <b>Phoenix has the lowest price · ${sym}</b>\nPhoenix <b>${px(ph.mark)}</b>, next lowest ${esc(vn(o[0].venue))} <b>${px(o[0].mark)}</b>.\nDiscount <b>${bps.toFixed(1)} bps</b> (your alert: ${r.threshold} bps).${tail}` };
  }
  if (r.type === 'bestLong' || r.type === 'bestShort') {
    const items = rows.filter((x) => x.fundingYearly != null && (x.oiUsd >= 10_000 || x.oiUsd === 0)).map((x) => ({ venue: x.venue, x: x.fundingYearly }));
    const rk = rankIn(items, 'phoenix', r.type === 'bestLong' ? 'asc' : 'desc');
    if (!rk || rk.of < 3) return null;
    const next = [...items].filter((x) => x.venue !== 'phoenix').sort((a, b) => (r.type === 'bestLong' ? a.x! - b.x! : b.x! - a.x!))[0];
    const who = r.type === 'bestLong' ? 'longs' : 'shorts';
    return { level: rk.rank === 1, edge: true, text:
      `${r.type === 'bestLong' ? '🟢' : '🔴'} <b>Best funding for ${who} · ${sym}</b>\nPhoenix is <b>#1 of ${rk.of}</b> at <b>${yr(rk.value)}</b> a year.\nNext best: ${esc(vn(next.venue))} at ${yr(next.x!)}.${tail}` };
  }
  if (r.type === 'rank1') {
    const m = r.metric ?? 'volume';
    const items = rows.map((x) => ({ venue: x.venue, x: m === 'spread' ? x.book?.spreadBps : m === 'oi' ? (x.oiUsd > 0 ? x.oiUsd : null) : x.volume24h > 0 ? x.volume24h : null }));
    const rk = rankIn(items, 'phoenix', m === 'spread' ? 'asc' : 'desc');
    if (!rk || rk.of < 3) return null;
    const label = m === 'spread' ? 'tightest spread' : m === 'oi' ? 'open interest' : '24h volume';
    const val = m === 'spread' ? `${rk.value.toFixed(2)} bps` : usdC(rk.value);
    return { level: rk.rank === 1, edge: true, text: `🏆 <b>Phoenix is now #1 for ${label} · ${sym}</b>\nPhoenix <b>${val}</b>, first of ${rk.of} venues.${tail}` };
  }
  return null;
}

/* ---- Phoenix market activity alerts: price move, funding flip, open-interest jump, liquidations, whale trade, OI cap ---- */
const MARKET_TYPES = new Set<AlertType>(['move', 'flip', 'oiJump', 'liq', 'whale', 'oiCap']);
type MarketEval = Eval & { next?: Partial<Rule> };
const sg = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
const hm = (t: number) => new Date(t).toISOString().slice(11, 16) + ' UTC';

async function evalMarket(r: Rule, test: boolean): Promise<MarketEval | null> {
  const m = (await getMarkets()).find((x) => x.symbol === r.symbol);
  if (!m || !(m.mark > 0)) return null;
  const sym = esc(r.symbol);
  const th = r.threshold ?? 0;
  const tail = '\n\n<i>Public Phoenix data. Not financial advice.</i>';
  if (r.type === 'move') {
    const cs = await getCandles(r.symbol, '5m', 40);
    const target = Date.now() - 60 * 60_000;
    const old = [...cs].filter((c) => c.t * (c.t < 1e12 ? 1000 : 1) <= target).pop();
    if (!old || !(old.m > 0)) return null;
    const pct = ((m.mark - old.m) / old.m) * 100;
    return { level: Math.abs(pct) >= th, edge: false, text:
      `${pct >= 0 ? '🚀' : '📉'} <b>Big price move · ${sym}</b>\nPrice <b>${sg(pct)}</b> in the last hour: ${px(old.m)} → <b>${px(m.mark)}</b>.\nYour alert: more than ${th}% in 1 hour.${tail}` };
  }
  if (r.type === 'flip') {
    const f = m.fundingHourly;
    if (!Number.isFinite(f) || f === 0) return null;
    const sign = f > 0 ? 1 : -1;
    const was = r.sign;
    const from = sign > 0 ? 'negative' : 'positive';
    const text = `🔄 <b>Funding flip · ${sym}</b>\nFunding turned <b>${sign > 0 ? 'positive' : 'negative'}</b> (was ${from}). It is now <b>${f >= 0 ? '+' : ''}${f.toFixed(4)}%</b> an hour, ${sg(m.fundingApr)} a year.\n${sign > 0 ? 'Longs now pay shorts.' : 'Shorts now pay longs.'}${tail}`;
    return { level: !!was && was !== sign, edge: false, text, next: { sign } };
  }
  if (r.type === 'oiJump') {
    const h = oiHour(r.symbol);
    if (!h) {
      if (test) throw new AlertError('Phoetrix is still collecting open-interest readings for this market. Try again in a few minutes.');
      return null;
    }
    // Wait for most of an hour of history before alerting, so a short window cannot look like a jump.
    return { level: h.pct >= th && h.minutes >= 45, edge: false, text:
      `📊 <b>Open interest jump · ${sym}</b>\nOpen interest <b>${sg(h.pct)}</b> in ${h.minutes >= 55 ? 'the last hour' : `${h.minutes} minutes`}: ${usdC(h.from.oi)} → <b>${usdC(h.now.oi)}</b>.\nYour alert: more than ${th}% in 1 hour.${tail}` };
  }
  if (r.type === 'liq') {
    const w = liqWindow(r.symbol, 60 * 60_000);
    if (!w.ready && !test) return null;
    return { level: w.value >= th, edge: false, text:
      `💥 <b>Liquidation spike · ${sym}</b>\n<b>${usdC(w.value)}</b> liquidated in the last hour across ${w.count} fill${w.count === 1 ? '' : 's'}.\nLongs closed: ${usdC(w.longs)} · shorts closed: ${usdC(w.shorts)}.\nYour alert: more than ${usdC(th)} in 1 hour.${tail}` };
  }
  if (r.type === 'whale') {
    const since = test ? Date.now() - 60 * 60_000 : r.cursor ?? Date.now();
    const big = fillsSince(r.symbol, since, test ? 0 : th)[0];
    const next = { cursor: Date.now() };
    if (!big) return test ? null : { level: false, edge: false, text: '', next };
    return { level: big.n >= th, edge: false, next, text:
      `🐋 <b>Whale trade · ${sym}</b>\nA single <b>${big.b ? 'buy' : 'sell'}</b> fill of <b>${usdC(big.n)}</b> at ${hm(big.t)}.\nYour alert: a fill above ${usdC(th)}.${tail}` };
  }
  if (r.type === 'oiCap') {
    if (m.util == null || !m.oiCapUsd) return null;
    return { level: m.util >= th, edge: true, text:
      `🚧 <b>Near the open-interest cap · ${sym}</b>\nOpen interest is <b>${m.util.toFixed(1)}%</b> of Phoenix’s cap: ${usdC(m.oiUsd)} of ${usdC(m.oiCapUsd)}.\nPhoenix limits open interest on each market, so room for new positions is running out.\nYour alert: above ${th}% of the cap.${tail}` };
  }
  return null;
}

function keyboard(symbol: string) {
  const row = [{ text: 'Trade on Phoenix', url: tradeUrl(symbol) }];
  const site = SITE();
  if (site.startsWith('https://')) row.push({ text: 'View on Phoetrix', url: `${site}/compare?symbol=${encodeURIComponent(symbol)}` } as { text: string; url: string });
  return { inline_keyboard: [row] };
}

async function chartPng(r: Pick<Rule, 'type' | 'symbol' | 'metric' | 'threshold'>): Promise<Blob | null> {
  try {
    const q = new URLSearchParams({ kind: 'alert', type: r.type, symbol: r.symbol, ...(r.metric ? { metric: r.metric } : {}), ...(r.threshold != null ? { t: String(r.threshold) } : {}) });
    const res = await fetch(`http://127.0.0.1:${process.env.PORT || 3000}/api/card?${q}`, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return null;
    return new Blob([await res.arrayBuffer()], { type: 'image/png' });
  } catch { return null; }
}

async function deliver(c: Config, r: Pick<Rule, 'type' | 'symbol' | 'metric' | 'threshold'>, text: string) {
  const reply_markup = keyboard(r.symbol);
  const png = await chartPng(r);
  if (png) {
    try {
      const f = new FormData();
      f.set('chat_id', c.chatId!);
      f.set('caption', text.slice(0, 1020));
      f.set('parse_mode', 'HTML');
      f.set('reply_markup', JSON.stringify(reply_markup));
      f.set('photo', png, 'phoetrix-alert.png');
      await tg(c.token, 'sendPhoto', f);
      return;
    } catch (e) { if (e instanceof AlertError && /chat not found|blocked|kicked|forbidden/i.test(e.message)) throw e; }
  }
  await tg(c.token, 'sendMessage', { chat_id: c.chatId, text, parse_mode: 'HTML', reply_markup, link_preview_options: { is_disabled: true } });
}

export async function sendTest(id: string, key: string, ruleId?: string) {
  const c = find(id, key);
  if (!c.chatId) throw new AlertError('Connect your chat first.');
  const rule = c.rules.find((x) => x.id === ruleId) ?? c.rules[0] ?? { type: 'gap' as AlertType, symbol: 'BTC', threshold: 5 };
  const ev = MARKET_TYPES.has(rule.type) ? await evalMarket(rule as Rule, true) : evaluate(rule, await getCompare(rule.symbol));
  if (!ev || !ev.text) throw new AlertError('There is not enough data on that market right now.');
  await deliver(c, rule, `🧪 <b>Test alert</b> (this is what a real one looks like)\n\n${ev.text}`);
}

/** Runs on a schedule: sends a message for every rule whose condition holds and whose cooldown has passed. */
export async function checkAlerts() {
  if (g.__ptAlertBusy) return;
  g.__ptAlertBusy = true;
  try {
    const now = Date.now();
    const cfgs = all().filter((c) => c.active && c.chatId && c.rules.length);
    const cache = new Map<string, ComparePayload | null>();
    let dirty = false;
    for (const c of cfgs) {
      for (const r of c.rules) {
        let ev: MarketEval | null;
        if (MARKET_TYPES.has(r.type)) {
          ev = await evalMarket(r, false).catch(() => null);
          if (ev?.next) { Object.assign(r, ev.next); dirty = true; }
          if (ev && !r.sign && r.type === 'flip') continue;
        } else {
          let cmp = cache.get(r.symbol);
          if (cmp === undefined) { cmp = await getCompare(r.symbol).catch(() => null); cache.set(r.symbol, cmp); }
          if (!cmp) continue;
          ev = evaluate(r, cmp);
        }
        if (!ev) continue;
        if (ev.edge && !ev.level && r.wasTrue) { r.wasTrue = false; dirty = true; }
        if (!ev.level) continue;
        if (ev.edge && r.wasTrue) continue;
        if (r.lastSentAt && now - r.lastSentAt < r.cooldownMin * 60_000) continue;
        try {
          await deliver(c, r, ev.text);
          r.lastSentAt = now;
          if (ev.edge) r.wasTrue = true;
          c.lastError = undefined;
          persist();
        } catch (e) {
          c.lastError = e instanceof Error ? e.message.slice(0, 140) : 'Could not send';
          if (/chat not found|blocked|kicked|forbidden|unauthorized|does not accept/i.test(c.lastError)) c.active = false;
        }
        dirty = true;
      }
    }
    if (dirty) persist();
  } finally {
    g.__ptAlertBusy = false;
  }
}
