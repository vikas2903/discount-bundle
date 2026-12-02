/* global process */

import { processDueRewardJobs } from "../services/post-purchase-rewards.server";

// Call this route from Railway Cron every minute. It intentionally uses a
// separate secret rather than Shopify session authentication.
export const action = async ({ request }) => {
  const expectedSecret = process.env.REWARD_JOB_SECRET?.trim();
  const suppliedSecret = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!expectedSecret || suppliedSecret !== expectedSecret) {
    return new Response("Unauthorized", { status: 401 });
  }
  const result = await processDueRewardJobs();
  return Response.json(result);
};
