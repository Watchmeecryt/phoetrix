import { LiveView } from './LiveView';
export const metadata = { title: 'Live trades' };
export default function Page() {
  return <LiveView symbol={null} />;
}
