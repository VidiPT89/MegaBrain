"use client";

import { useState } from "react";
import CopyButton from "./CopyButton";
import { useApp } from "./Providers";
import Segmented from "./Segmented";

const BASE = "https://megabrain.ividi.dev/api";

const SNIPPETS = {
  python: {
    label: "Python",
    code: (token: string) => `from openai import OpenAI

client = OpenAI(
    base_url="${BASE}/v1",
    api_key="${token}",
)
answer = client.chat.completions.create(
    model="auto",
    messages=[{"role": "user", "content": "Hello"}],
)`,
  },
  node: {
    label: "Node.js",
    code: (token: string) => `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "${BASE}/v1",
  apiKey: "${token}",
});
const answer = await client.chat.completions.create({
  model: "auto",
  messages: [{ role: "user", content: "Hello" }],
});`,
  },
  claude: {
    label: "Claude Code",
    code: (token: string) => `export ANTHROPIC_BASE_URL=${BASE}
export ANTHROPIC_AUTH_TOKEN=${token}
claude`,
  },
  curl: {
    label: "curl",
    code: (token: string) => `curl ${BASE}/v1/chat/completions \\
  -H "Authorization: Bearer ${token}" \\
  -H "Content-Type: application/json" \\
  -d '{"model":"auto","messages":[{"role":"user","content":"Hello"}]}'`,
  },
};

type Tab = keyof typeof SNIPPETS;
const TABS = (Object.keys(SNIPPETS) as Tab[]).map((value) => ({ value, label: SNIPPETS[value].label }));

export default function Snippets({ token = "mb_..." }: { token?: string }) {
  const { t } = useApp();
  const [tab, setTab] = useState<Tab>("python");
  const code = SNIPPETS[tab].code(token);
  return (
    <div className="snippet">
      <div className="snippet-bar">
        <Segmented label={t("Language or tool", "Linguagem ou ferramenta")} value={tab} options={TABS} onChange={setTab} />
        <CopyButton text={code} />
      </div>
      <pre tabIndex={0} aria-label={t("Code example", "Exemplo de código")}>
        {code}
      </pre>
    </div>
  );
}
