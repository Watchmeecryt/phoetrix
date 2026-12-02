export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const cache = await import('./lib/server/cache');
  // Modules register their persisted state on import; load the last snapshot before any job runs.
  const { ensureHub } = await import('./lib/server/hub');
  const { startVolumeJob, warmLeaders } = await import('./lib/server/phoenix');
  const { startRiskJob } = await import('./lib/server/risk');
  const { startLiqJob } = await import('./lib/server/liqs');
  const { startWarm } = await import('./lib/server/warm');
  const n = await cache.loadSnapshot();
  console.log(`[phoetrix] restored ${n} cache entries from snapshot`);
  cache.startPersistLoop();
  ensureHub();
  startVolumeJob();
  setTimeout(warmLeaders, 2000);
  startRiskJob();
  startLiqJob();
  startWarm();
}
