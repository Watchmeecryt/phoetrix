export type HomeMetrics = {
  volume24h: number | null;
  oiUsd: number | null;
  activeTraders: number | null;
  liquidations24h: number | null;
  marketCount: number | null;
  topTrader: { user: string; pnl: number } | null;
  at: number;
};
