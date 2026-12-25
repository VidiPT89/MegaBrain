import { listRecentRequests } from "@/lib/requestLog";
import { sessionUserId, unauthorized } from "@/lib/session";

export async function GET() {
  const userId = await sessionUserId();
  if (!userId) return unauthorized();
  return Response.json({ requests: await listRecentRequests(userId) });
}
