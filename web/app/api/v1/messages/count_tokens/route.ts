import { handleCountTokens } from "@/lib/proxy";

export function POST(req: Request) {
  return handleCountTokens(req);
}
