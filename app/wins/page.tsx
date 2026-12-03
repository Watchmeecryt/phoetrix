import { WinsView } from './WinsView';
import { VENUE_COUNT } from '@/lib/venues';
export const metadata = { title: 'Where Phoenix wins', description: `Every market where Phoenix is first, or near the top, against ${VENUE_COUNT - 1} other venues: cheapest funding for longs and shorts, tightest spread, open interest and volume.` };
export default function Page() { return <WinsView />; }
