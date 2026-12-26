import { listRecentRequests } from "@/lib/requestLog";
import { intParam, sessionUserId, unauthorized } from "@/lib/session";

export async function GET(req: Request) {
  const userId = await sessionUserId();
  if (!userId) return unauthorized();
  return Response.json({ requests: await listRecentRequests(userId, intParam(req, "limit", 50, 200)) });
}
