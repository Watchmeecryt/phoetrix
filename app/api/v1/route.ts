import { v1json } from '@/lib/server/v1';
export const dynamic = 'force-dynamic';
export function GET(req: Request) {
  return v1json(req, {
    version: 1,
    endpoints: {
      compare: '/api/v1/compare?symbol=BTC',
      wins: '/api/v1/wins?category=Crypto&top=1&limit=20',
      shareHistory: '/api/v1/share-history?symbol=BTC',
    },
    docs: '/api-docs',
  }, 300);
}
