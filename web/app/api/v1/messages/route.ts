import { handleChat } from "@/lib/proxy";

export const maxDuration = 300;

export function POST(req: Request) {
  return handleChat(req, "anthropic");
}
