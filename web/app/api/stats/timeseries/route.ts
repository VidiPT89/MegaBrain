import { getDailyStats } from "@/lib/requestLog";
import { intParam, sessionUserId, unauthorized } from "@/lib/session";

export async function GET(req: Request) {
  const userId = await sessionUserId();
  if (!userId) return unauthorized();
  return Response.json({ points: await getDailyStats(userId, intParam(req, "days", 14, 90)) });
}
