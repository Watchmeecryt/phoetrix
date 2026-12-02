import { Suspense } from 'react';
import { AlertsView } from './AlertsView';
export const metadata = { title: 'Telegram alerts', description: 'Get a Telegram message, with a chart and a trade button, when Phoenix funding, price or rank on a market crosses a level you choose. You bring your own bot.' };
export default function Page() { return <Suspense><AlertsView /></Suspense>; }
