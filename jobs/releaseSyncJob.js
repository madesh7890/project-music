/**
 * Background / Vercel Cron Release Sync Job (Phases 4, 5 & 20)
 * Performs Daily Movie Sync & 6-Hour Song Catalogue Sync with retry mechanism and job logs.
 */

const { runFullReleaseDiscovery } = require('../services/releaseDetector');
const { upsertItem } = require('../services/dbService');

const jobLogs = [];

async function executeReleaseSyncWithRetry(maxAttempts = 2) {
  let lastError = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const summary = await runFullReleaseDiscovery({ force: true });
      const logEntry = {
        id: `sync_${Date.now()}`,
        status: 'success',
        attempt,
        ...summary
      };
      jobLogs.unshift(logEntry);
      if (jobLogs.length > 25) jobLogs.pop();
      await upsertItem('releases', 'id', {
        id: '_last_sync_job',
        type: 'job_log',
        ...logEntry
      }).catch(() => {});
      return logEntry;
    } catch (err) {
      lastError = err;
      console.warn(`Release sync attempt ${attempt} failed:`, err.message);
      if (attempt < maxAttempts) {
        await new Promise(r => setTimeout(r, 800));
      }
    }
  }

  const failEntry = {
    id: `sync_fail_${Date.now()}`,
    status: 'failed',
    error: lastError ? lastError.message : 'Unknown sync error',
    failedAt: new Date().toISOString()
  };
  jobLogs.unshift(failEntry);
  if (jobLogs.length > 25) jobLogs.pop();
  return failEntry;
}

function getJobLogs() {
  return [...jobLogs];
}

module.exports = {
  executeReleaseSyncWithRetry,
  getJobLogs
};
