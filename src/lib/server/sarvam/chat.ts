import { z } from "zod";
import { chatPace } from "./chat-pace";
import { paidCall } from "./client";
import { chatCost, tokenUpperBound } from "./pricing";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

const ChatResponse = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }), finish_reason: z.string().nullable() })).min(1),
  usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }),
});

export interface ChatOptions<T> {
  model?: "sarvam-105b-conversations" | "sarvam-105b";
  messages: ChatMessage[];
  /** JSON Schema for structured output. The reply is also validated with `schema`. */
  jsonSchema: Record<string, unknown>;
  schemaName: string;
  schema: z.ZodType<T>;
  maxTokens: number;
  temperature?: number;
  timeoutMs?: number;
}

/** Chat completion on /v2 with structured output. Throws if the reply does not match the schema. */
export async function chatJson<T>(options: ChatOptions<T>): Promise<{ value: T; truncated: boolean }> {
  const model = options.model ?? "sarvam-105b-conversations";
  const body = JSON.stringify({
    model,
    messages: options.messages,
    max_tokens: options.maxTokens,
    temperature: options.temperature ?? 0.3,
    ...(model === "sarvam-105b" ? { reasoning_effort: null } : {}),
    response_format: { type: "json_schema", json_schema: { name: options.schemaName, strict: true, schema: options.jsonSchema } },
  });
  const inputBound = options.messages.reduce((n, m) => n + tokenUpperBound(m.content) + 16, tokenUpperBound(JSON.stringify(options.jsonSchema)));
  const response = await paidCall({
    kind: `chat_${model}`,
    worstCase: chatCost(inputBound, options.maxTokens),
    path: "/v2/chat/completions",
    contentType: "application/json",
    timeoutMs: options.timeoutMs ?? 20_000,
    pace: chatPace,
    body: () => body,
    parse: (json) => ChatResponse.parse(json),
    cost: (r) => chatCost(r.usage.prompt_tokens, r.usage.completion_tokens),
  });
  const choice = response.choices[0]!;
  const value = readJson(choice.message.content ?? "", options.schema);
  return { value, truncated: choice.finish_reason === "length" };
}

/** The reply did not match the schema. `raw` is for local debugging only and must never be logged. */
export class ChatFormatError extends Error {
  constructor(readonly raw: string) {
    super("the language model's reply did not match the schema");
    this.name = "ChatFormatError";
  }
}

/** Structured output is not always strict, so a missing comma between fields is mended before giving up. */
export function readJson<T>(text: string, schema: z.ZodType<T>): T {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const body = (fenced?.[1] ?? text).trim();
  for (const candidate of [body, body.replace(/(["\d\]}]|true|false|null)(\s*\n\s*)(?=")/g, "$1,$2")]) {
    try {
      const parsed = schema.safeParse(JSON.parse(candidate));
      if (parsed.success) return parsed.data;
    } catch {
      // Try the next form.
    }
  }
  throw new ChatFormatError(text);
}
