import { Suspense } from 'react';
import { VersusView } from './VersusView';
export const metadata = { title: 'Versus' };
export default function Page() {
  return <Suspense><VersusView /></Suspense>;
}
