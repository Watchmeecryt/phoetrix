import { AccountsPanels, DepositsPanels } from '@/components/GrowthPanels';
export const metadata = { title: 'Accounts & deposits', description: 'Phoenix deposits and withdrawals by month, new versus returning accounts, accounts first funded, retention, and how much account value the largest accounts hold.' };
export default function Page() {
  return (
    <>
      <div className="hero"><div><h2>Accounts &amp; deposits</h2><p>Money moving in and out of Phoenix, who is new and who stays, and how concentrated account value is. Built from Phoenix’s public leaderboard and each account’s public collateral history.</p></div></div>
      <DepositsPanels />
      <AccountsPanels />
    </>
  );
}
