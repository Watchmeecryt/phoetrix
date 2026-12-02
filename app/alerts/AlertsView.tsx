'use client';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { MarketSelect } from '@/components/MarketSelect';
import { Panel } from '@/components/ui';
import { LocalTime } from '@/components/LocalTime';
import { useApi } from '@/components/useApi';
import { ALERT_GROUPS, ALERT_TYPES, COOLDOWNS, MAX_RULES, RANK_METRICS, type AlertType, type PublicConfig, type PublicRule, type RankMetric } from '@/lib/alertTypes';
import type { MarketRow } from '@/lib/types';

const LS = 'phoetrix-alert-setup';
type Creds = { id: string; key: string };
type Draft = { id: string; type: AlertType; symbol: string; threshold: string; metric: RankMetric; cooldownMin: number };
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(4))).map((b) => b.toString(16).padStart(2, '0')).join('');

async function call<T>(action: string, body: Record<string, unknown>): Promise<T> {
  const r = await fetch(`/api/alerts/${action}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Something went wrong. Try again.');
  return j as T;
}
const typeInfo = (t: AlertType) => ALERT_TYPES.find((x) => x.id === t)!;
function describe(d: { type: AlertType; symbol: string; threshold?: string | number; metric?: RankMetric }) {
  const s = d.symbol;
  switch (d.type) {
    case 'gap': return `Tell me when Phoenix funding on ${s} differs from another venue by ${d.threshold || '…'}% a year or more.`;
    case 'discount': return `Tell me when Phoenix has the lowest ${s} price and it is ${d.threshold || '…'} bps or more below the next venue.`;
    case 'bestLong': return `Tell me when Phoenix has the cheapest funding for longs on ${s}.`;
    case 'bestShort': return `Tell me when Phoenix has the best funding for shorts on ${s}.`;
    case 'move': return `Tell me when the ${s} price on Phoenix moves more than ${d.threshold || '…'}% in one hour, up or down.`;
    case 'flip': return `Tell me when Phoenix funding on ${s} changes sign.`;
    case 'oiJump': return `Tell me when open interest on ${s} grows by more than ${d.threshold || '…'}% in one hour.`;
    case 'liq': return `Tell me when more than $${Number(d.threshold || 0).toLocaleString('en-US') || '…'} is liquidated on ${s} within one hour.`;
    case 'whale': return `Tell me when a single ${s} fill is bigger than $${Number(d.threshold || 0).toLocaleString('en-US') || '…'}.`;
    case 'oiCap': return `Tell me when open interest on ${s} is above ${d.threshold || '…'}% of Phoenix’s cap.`;
    case 'rank1': return `Tell me when Phoenix becomes #1 for ${RANK_METRICS.find((m) => m.id === d.metric)?.label.toLowerCase()} on ${s}.`;
  }
}
const toDraft = (r: PublicRule): Draft => ({ id: r.id, type: r.type, symbol: r.symbol, threshold: r.threshold != null ? String(r.threshold) : String(typeInfo(r.type).def ?? ''), metric: r.metric ?? 'volume', cooldownMin: r.cooldownMin });

export function AlertsView() {
  const sp = useSearchParams();
  const { data: markets } = useApi<MarketRow[]>('/api/markets', { every: 60000 });
  const [creds, setCreds] = useState<Creds | null>(null);
  const [cfg, setCfg] = useState<PublicConfig | null>(null);
  const [step, setStep] = useState(1);
  const [token, setToken] = useState('');
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [how, setHow] = useState(false);
  const [ready, setReady] = useState(false);
  const started = useRef(false);

  const load = useCallback((c: PublicConfig) => {
    setCfg(c);
    setDrafts(c.rules.map(toDraft));
  }, []);

  // Restore a setup made earlier on this device.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      try {
        const saved = JSON.parse(localStorage.getItem(LS) || 'null') as Creds | null;
        if (saved?.id && saved.key) {
          const { config } = await call<{ config: PublicConfig }>('state', saved);
          setCreds(saved); load(config);
          setStep(!config.chat ? 2 : config.active ? 4 : config.rules.length ? 4 : 3);
        }
      } catch { localStorage.removeItem(LS); }
      setReady(true);
    })();
  }, [load]);

  // Step 2: look for the first message to the bot.
  useEffect(() => {
    if (step !== 2 || !creds) return;
    let alive = true;
    const tick = async () => {
      try {
        const { config } = await call<{ config: PublicConfig }>('detect', creds);
        if (!alive) return;
        if (config.chat) { load(config); setStep(3); return; }
      } catch (e) { if (alive) setMsg({ tone: 'err', text: (e as Error).message }); }
      if (alive) timer = setTimeout(tick, 3000);
    };
    let timer = setTimeout(tick, 1500);
    return () => { alive = false; clearTimeout(timer); };
  }, [step, creds, load]);

  const run = async (name: string, fn: () => Promise<void>) => {
    setBusy(name); setMsg(null);
    try { await fn(); } catch (e) { setMsg({ tone: 'err', text: (e as Error).message }); } finally { setBusy(null); }
  };

  const doConnect = () => run('connect', async () => {
    const r = await call<{ id: string; key: string; config: PublicConfig }>('connect', { token });
    setToken('');
    const c = { id: r.id, key: r.key };
    localStorage.setItem(LS, JSON.stringify(c));
    setCreds(c); load(r.config); setStep(2);
  });

  const newDraft = (): Draft => ({ id: rid(), type: 'gap', symbol: sp.get('symbol') || 'BTC', threshold: String(typeInfo('gap').def), metric: 'volume', cooldownMin: 360 });
  useEffect(() => { if (step === 3 && !drafts.length && ready) setDrafts([newDraft()]); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [step, ready]);

  const patch = (id: string, p: Partial<Draft>) => setDrafts((d) => d.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const payload = (active: boolean) => ({ ...creds, active, rules: drafts.map((d) => ({ id: d.id, type: d.type, symbol: d.symbol, cooldownMin: d.cooldownMin, ...(typeInfo(d.type).unit ? { threshold: Number(d.threshold) } : {}), ...(d.type === 'rank1' ? { metric: d.metric } : {}) })) });
  const save = (active: boolean, then?: () => void) => run('save', async () => {
    const { config } = await call<{ config: PublicConfig }>('save', payload(active));
    load(config); then?.();
  });
  const test = (ruleId?: string) => run('test', async () => {
    const { config } = await call<{ config: PublicConfig }>('save', payload(cfg?.active ?? false));
    load(config);
    await call('test', { ...creds, ruleId });
    setMsg({ tone: 'ok', text: 'Test sent. Check Telegram.' });
  });
  const remove = () => run('remove', async () => {
    if (!confirm('Delete this setup? Your bot token is erased from this server and alerts stop.')) return;
    await call('remove', creds!);
    localStorage.removeItem(LS);
    setCreds(null); setCfg(null); setDrafts([]); setStep(1);
  });

  const options = (markets ?? []).map((m) => ({ symbol: m.symbol, name: m.name, logo: m.logo, sector: m.sector }));
  const steps = ['Create your bot', 'Connect your chat', 'Choose alerts', 'Switch on'];
  const maxStep = !creds ? 1 : !cfg?.chat ? 2 : 4;

  return (
    <>
      <div className="hero">
        <div>
          <h2>Telegram alerts</h2>
          <p>Get a message in your own Telegram, with a chart and a Trade button, when Phoenix funding, price, open interest, liquidations, big trades or rank on a market cross a level you choose. You bring your own bot, so only you can message you.</p>
        </div>
        <button type="button" className="btn" aria-expanded={how} onClick={() => setHow((h) => !h)}>{how ? 'Hide how it works' : 'How it works'}</button>
      </div>

      {how ? (
        <Panel snapshot={false} title="How it works" pad>
          <div className="how">
            <p><b>Your bot, your chat.</b> You make a free Telegram bot with BotFather and paste its token here. Phoetrix uses it only to send you messages. Nobody else’s bot is involved and nothing is sent to anyone but your own chat.</p>
            <p><b>Your token stays on the server.</b> It is stored on the Phoetrix server only, never shown again in the browser, and never written to logs. Delete the setup here at any time and it is erased. You can also revoke it in BotFather with /revoke.</p>
            <p><b>Eleven kinds of alert, in two groups.</b> Phoenix against other venues: funding gap above a level · Phoenix has the lowest price by some basis points · best funding for longs · best funding for shorts · Phoenix becomes #1 for spread, open interest or volume. Phoenix market activity: big price move in one hour · funding flip (the sign changes) · open interest jump in one hour · liquidation spike in one hour · whale trade (a single fill above a size) · near the open-interest cap. Pick any mix on any Phoenix market, up to {MAX_RULES}.</p>
            <p><b>Where the numbers come from.</b> Price moves compare with the price an hour ago. Open interest jumps compare with Phoetrix’s own readings, taken every couple of minutes, so a new deployment needs most of an hour of readings before it can alert. Liquidations and whale fills come from Phoenix’s public trade feed. Whale trades only look at fills that happen after you switch the alert on.</p>
            <p><b>What you get.</b> A formatted message, a chart image of the venues side by side, a “Trade on Phoenix” button that opens that market, and a “View on Phoetrix” button.</p>
            <p><b>Checks and cooldown.</b> Alerts are checked every couple of minutes. After one fires, that alert waits for its cooldown (you choose from 15 minutes to 24 hours) before it can fire again. “Becomes best”, “becomes #1” and “near the cap” alerts fire once when the condition starts, and again only after it has stopped and started again. A funding flip fires each time the sign changes.</p>
            <p><b>Not advice.</b> Data comes from each venue’s public API, before fees. Rates and prices move quickly.</p>
          </div>
        </Panel>
      ) : null}

      <ol className="stepper" aria-label="Setup steps">
        {steps.map((s, i) => (
          <li key={s} className={step === i + 1 ? 'on' : step > i + 1 ? 'done' : ''}>
            <button type="button" disabled={i + 1 > maxStep} onClick={() => setStep(i + 1)} aria-current={step === i + 1 ? 'step' : undefined}><i>{step > i + 1 ? '✓' : i + 1}</i><span>{s}</span></button>
          </li>
        ))}
      </ol>

      {msg ? <div className={`al-msg ${msg.tone}`} role="status">{msg.text}</div> : null}
      {cfg?.lastError ? <div className="al-msg err" role="alert">Last send failed: {cfg.lastError}</div> : null}

      {!ready ? <Panel title="Loading" pad><div className="empty">Loading…</div></Panel> : step === 1 ? (
        <Panel snapshot={false} title="Step 1 · Create your bot" pad>
          <ol className="al-steps">
            <li>Open <a href="https://t.me/BotFather" target="_blank" rel="noopener noreferrer">@BotFather</a> in Telegram.</li>
            <li>Send <code>/newbot</code>, then choose a name and a username ending in <code>bot</code>.</li>
            <li>BotFather replies with a token that looks like <code>123456789:ABC…</code>. Copy it.</li>
            <li>Paste it below. Use a bot made just for alerts.</li>
          </ol>
          <form className="al-form" onSubmit={(e) => { e.preventDefault(); void doConnect(); }}>
            <label htmlFor="al-token">Bot token</label>
            <div className="al-row">
              <input id="al-token" className="input" type="password" autoComplete="off" spellCheck={false} placeholder="123456789:ABC-DEF…" value={token} onChange={(e) => setToken(e.target.value)} />
              <button type="submit" className="btn primary" disabled={!token.trim() || busy === 'connect'}>{busy === 'connect' ? 'Checking…' : 'Check bot'}</button>
            </div>
            <p className="al-hint">The token is sent once over HTTPS, stored on the server only, and never shown again.</p>
          </form>
        </Panel>
      ) : step === 2 && cfg ? (
        <Panel snapshot={false} title="Step 2 · Connect your chat" pad>
          <p className="al-ok">Bot found: <b>{cfg.bot.name}</b>{cfg.bot.username ? <> (@{cfg.bot.username})</> : null}</p>
          <ol className="al-steps">
            <li>{cfg.bot.username ? <>Open <a href={`https://t.me/${cfg.bot.username}`} target="_blank" rel="noopener noreferrer">t.me/{cfg.bot.username}</a></> : 'Open your bot'} and press <b>Start</b>, or send it any message.</li>
            <li>To send alerts to a group or channel, add the bot there (as an admin for channels) and send a message in it.</li>
            <li>Keep this page open. Phoetrix is watching for your message.</li>
          </ol>
          <div className="al-wait"><span className="live-dot" /> Waiting for your message…</div>
          <div className="al-actions"><button type="button" className="btn" onClick={remove}>Use a different bot</button></div>
        </Panel>
      ) : step === 3 && cfg ? (
        <Panel snapshot={false} title="Step 3 · Choose alerts" note={cfg.chat ? `Sending to ${cfg.chat.name}` : undefined} pad>
          <div className="al-rules">
            {drafts.map((d, i) => {
              const info = typeInfo(d.type);
              return (
                <div key={d.id} className="al-rule">
                  <div className="al-rule-h"><b>Alert {i + 1}</b><span className="sp" /><button type="button" className="btn" onClick={() => setDrafts((x) => x.filter((y) => y.id !== d.id))} aria-label={`Remove alert ${i + 1}`}>Remove</button></div>
                  <div className="al-grid">
                    <label>Type<select className="input" value={d.type} onChange={(e) => { const t = e.target.value as AlertType; patch(d.id, { type: t, threshold: String(typeInfo(t).def ?? '') }); }}>{(Object.keys(ALERT_GROUPS) as (keyof typeof ALERT_GROUPS)[]).map((g) => <optgroup key={g} label={ALERT_GROUPS[g]}>{ALERT_TYPES.filter((t) => t.group === g).map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</optgroup>)}</select></label>
                    <div className="al-field"><span>Market</span><MarketSelect markets={options} value={d.symbol} onChange={(s) => patch(d.id, { symbol: s })} label="Alert market" /></div>
                    {info.unit ? <label>Threshold ({info.unit})<input className="input" inputMode="decimal" value={d.threshold} onChange={(e) => patch(d.id, { threshold: e.target.value })} /></label> : null}
                    {d.type === 'rank1' ? <label>Measure<select className="input" value={d.metric} onChange={(e) => patch(d.id, { metric: e.target.value as RankMetric })}>{RANK_METRICS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select></label> : null}
                    <label>Cooldown<select className="input" value={d.cooldownMin} onChange={(e) => patch(d.id, { cooldownMin: Number(e.target.value) })}>{COOLDOWNS.map((c) => <option key={c.v} value={c.v}>{c.l}</option>)}</select></label>
                  </div>
                  <p className="al-desc">{describe(d)}</p>
                  <p className="al-hint">{info.hint}</p>
                </div>
              );
            })}
          </div>
          <div className="al-actions">
            <button type="button" className="btn" disabled={drafts.length >= MAX_RULES} onClick={() => setDrafts((d) => [...d, newDraft()])}>Add another alert</button>
            <span className="sp" />
            <button type="button" className="btn" disabled={!drafts.length || busy === 'test'} onClick={() => void test(drafts[0].id)}>{busy === 'test' ? 'Sending…' : 'Send a test message'}</button>
            <button type="button" className="btn primary" disabled={!drafts.length || busy === 'save'} onClick={() => void save(cfg.active, () => setStep(4))}>{busy === 'save' ? 'Saving…' : 'Continue'}</button>
          </div>
        </Panel>
      ) : step === 4 && cfg ? (
        <Panel snapshot={false} title="Step 4 · Switch on" note={cfg.chat ? `Sending to ${cfg.chat.name}` : undefined} pad>
          <p className={cfg.active ? 'al-ok' : 'al-hint'}>{cfg.active ? '● Alerts are on. Phoetrix checks every couple of minutes.' : 'Alerts are off. Switch them on when you are ready.'}</p>
          <ul className="al-sum">
            {cfg.rules.map((r) => (
              <li key={r.id}><span>{describe({ type: r.type, symbol: r.symbol, threshold: r.threshold, metric: r.metric })}</span><small>Cooldown {COOLDOWNS.find((c) => c.v === r.cooldownMin)?.l ?? `${r.cooldownMin} min`}{r.lastSentAt ? <> · last sent <LocalTime t={r.lastSentAt} /></> : ' · not sent yet'}</small></li>
            ))}
          </ul>
          <div className="al-actions">
            <button type="button" className="btn" onClick={() => setStep(3)}>Edit alerts</button>
            <button type="button" className="btn" disabled={busy === 'test'} onClick={() => void test(cfg.rules[0]?.id)}>{busy === 'test' ? 'Sending…' : 'Send a test message'}</button>
            <span className="sp" />
            <button type="button" className="btn" onClick={remove}>Delete setup</button>
            <button type="button" className="btn primary" disabled={busy === 'save'} onClick={() => void save(!cfg.active)}>{cfg.active ? 'Pause alerts' : 'Switch alerts on'}</button>
          </div>
        </Panel>
      ) : null}
    </>
  );
}
