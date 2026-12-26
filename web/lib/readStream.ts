/** Lê uma resposta SSE (OpenAI ou Anthropic) e entrega o texto à medida que chega. */
export async function readStream(body: ReadableStream<Uint8Array>, onText: (text: string) => void, onModel: (model: string) => void) {
  const reader = body.pipeThrough(new TextDecoderStream() as ReadableWritablePair<string, Uint8Array>).getReader();
  let buffer = "";
  const handle = (line: string) => {
    const data = line.startsWith("data:") ? line.slice(5).trim() : "";
    if (!data || data === "[DONE]") return;
    const event = JSON.parse(data);
    if (event.error) throw new Error(event.error.message ?? "stream error");
    const model = event.model ?? event.message?.model;
    if (model) onModel(model);
    const text = event.choices?.[0]?.delta?.content ?? (event.delta?.type === "text_delta" ? event.delta.text : "");
    if (text) onText(text);
  };
  for (;;) {
    const { done, value } = await reader.read();
    const lines = (buffer + (value ?? "")).split(/\r?\n/);
    buffer = done ? "" : (lines.pop() ?? "");
    lines.forEach(handle);
    if (done) return;
  }
}
