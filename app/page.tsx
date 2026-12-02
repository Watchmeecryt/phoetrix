import { getPulse } from '@/lib/server/phoenix';
import { PulseView } from './PulseView';
export const dynamic = 'force-dynamic';
export default async function Page() {
  const initial = await getPulse().catch(() => undefined);
  return <PulseView initial={initial} />;
}
