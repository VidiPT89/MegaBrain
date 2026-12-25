const SNIPPET = `# OpenAI SDK
client = OpenAI(
    base_url="https://megabrain.ividi.dev/api/v1",
    api_key="mb_...",
)

# Claude Code, or any Anthropic SDK
export ANTHROPIC_BASE_URL=https://megabrain.ividi.dev/api
export ANTHROPIC_AUTH_TOKEN=mb_...`;

export default function UsageSnippet() {
  return (
    <code className="mb-code" tabIndex={0} aria-label="Usage example">
      {SNIPPET}
    </code>
  );
}
