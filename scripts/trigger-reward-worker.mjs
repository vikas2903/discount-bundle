/* global process */

const workerUrl = process.env.REWARD_WORKER_URL?.trim();
const jobSecret = process.env.REWARD_JOB_SECRET?.trim();

if (!workerUrl || !jobSecret) {
  console.error("REWARD_WORKER_URL and REWARD_JOB_SECRET are required.");
  process.exitCode = 1;
} else {
  let url;

  try {
    url = new URL(workerUrl);
  } catch {
    console.error("REWARD_WORKER_URL must be a complete HTTPS URL.");
    process.exitCode = 1;
  }

  if (url && url.protocol !== "https:") {
    console.error("REWARD_WORKER_URL must use HTTPS.");
    process.exitCode = 1;
  }

  if (!process.exitCode) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${jobSecret}`,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(30_000),
      });
      const body = await response.text();

      if (!response.ok) {
        throw new Error(`Reward worker returned HTTP ${response.status}: ${body.slice(0, 500)}`);
      }

      console.log(`Reward worker completed: ${body}`);
    } catch (error) {
      console.error("Reward worker trigger failed:", error instanceof Error ? error.message : error);
      process.exitCode = 1;
    }
  }
}
