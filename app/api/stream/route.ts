// Server-sent events: live fills (and the order book when a market is given),
// fanned out from our single server-side Phoenix WebSocket.
import { subscribe } from '@/lib/server/hub';
import { getBook } from '@/lib/server/phoenix';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const symbol = new URL(req.url).searchParams.get('symbol');
  const enc = new TextEncoder();
  let unsub = () => {};
  let ping: NodeJS.Timeout | undefined;
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        try { controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)); } catch {}
      };
      unsub = subscribe(symbol, (evt) => send(evt.type, evt.type === 'fill' ? evt.fill : evt.book));
      if (symbol) getBook(symbol).then((b) => send('book', b)).catch(() => {});
      ping = setInterval(() => send('ping', Date.now()), 20000);
      req.signal.addEventListener('abort', () => {
        unsub();
        if (ping) clearInterval(ping);
        try { controller.close(); } catch {}
      });
    },
    cancel() {
      unsub();
      if (ping) clearInterval(ping);
    },
  });
  return new Response(stream, {
    headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive', 'x-accel-buffering': 'no' },
  });
}
