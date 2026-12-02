export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { ensureHub } = await import('./lib/server/hub');
  ensureHub();
  const { startVolumeJob, warmLeaders } = await import('./lib/server/phoenix');
  startVolumeJob();
  setTimeout(warmLeaders, 5000);
  const { startRiskJob } = await import('./lib/server/risk');
  startRiskJob();
  const { startLiqJob } = await import('./lib/server/liqs');
  startLiqJob();
}
