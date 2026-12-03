import { ShareView } from './ShareView';
import { VENUE_COUNT } from '@/lib/venues';
export const metadata = { title: 'Phoenix market share', description: `Phoenix’s share of open interest and volume across ${VENUE_COUNT} perp venues, recorded every hour from the day collection started.` };
export default function Page() { return <ShareView />; }
