import { getStats } from "@/lib/stats";
import { sessionUserId, unauthorized } from "@/lib/session";

export async function GET() {
  const userId = await sessionUserId();
  if (!userId) return unauthorized();
  return Response.json(await getStats(userId));
}
