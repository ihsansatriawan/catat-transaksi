import { z } from "zod";
import type {
  ExtractionRequest,
  ExtractionResult,
  Extractor,
} from "../../core/types.js";
import { transactionCandidateSchema, type TransactionCandidate } from "../../core/validation.js";

export type OpenRouterOptions = {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
};

/** The shape we ask the model to return, parsed leniently; the core validates it. */
const candidateShape = z.object({
  type: z.string(),
  account: z.string().nullish(),
  destination: z.string().nullish(),
  amount: z.number().nullish(),
  fee: z.number().nullish(),
  note: z.string().nullish(),
});

const responseShape = z.object({
  status: z.enum(["ok", "missing", "multiple"]),
  transaction: candidateShape.nullish(),
  missing: z.array(z.string()).nullish(),
});

type ChatCompletionResponse = {
  choices?: { message?: { content?: string | null } }[];
};

/**
 * The OpenRouter Extractor. One OpenAI-compatible chat-completions client: the
 * JSON schema comes from the shared Zod schema, and OpenRouter routes only to
 * providers that support the requested parameters and do not collect data.
 */
export function createOpenRouterExtractor(options: OpenRouterOptions): Extractor {
  const schema = createResponseJsonSchema();

  return {
    async extract(request) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), options.timeoutMs);
      try {
        const response = await fetch(`${options.baseUrl.replace(/\/$/, "")}/chat/completions`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${options.apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: options.model,
            messages: [
              { role: "system", content: SYSTEM_PROMPT },
              { role: "user", content: buildUserPrompt(request) },
            ],
            response_format: {
              type: "json_schema",
              json_schema: { name: "transaction_extraction", strict: true, schema },
            },
            provider: { require_parameters: true, data_collection: "deny" },
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          return { kind: "error", message: `OpenRouter HTTP ${response.status}` };
        }

        const data = (await response.json()) as ChatCompletionResponse;
        const content = data.choices?.[0]?.message?.content;
        if (typeof content !== "string") {
          return { kind: "error", message: "OpenRouter returned no content" };
        }
        return toExtractionResult(content);
      } catch (error) {
        if (controller.signal.aborted) return { kind: "timeout" };
        return { kind: "error", message: error instanceof Error ? error.message : String(error) };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

/**
 * The strict JSON schema for the model's reply. Strict structured outputs need
 * every property listed in `required` and `additionalProperties: false`, so
 * each candidate field is required and nullable, and null means "not present".
 * The field keys come from the shared candidate schema.
 */
export function createResponseJsonSchema() {
  const candidate = z.object(
    Object.fromEntries(
      Object.entries(transactionCandidateSchema.shape).map(([key, field]) => [
        key,
        field instanceof z.ZodOptional ? field.unwrap().nullable() : field.nullable(),
      ]),
    ),
  );
  return z.toJSONSchema(
    z.object({
      status: z.enum(["ok", "missing", "multiple"]),
      transaction: candidate.nullable(),
      missing: z.array(z.string()).nullable(),
    }),
    { target: "draft-7" },
  );
}

function toExtractionResult(content: string): ExtractionResult {
  let raw: unknown;
  try {
    raw = JSON.parse(content);
  } catch {
    return { kind: "error", message: "OpenRouter returned invalid JSON" };
  }

  const parsed = responseShape.safeParse(raw);
  if (!parsed.success) {
    return { kind: "error", message: "OpenRouter returned an unexpected shape" };
  }

  const output = parsed.data;
  if (output.status === "multiple") return { kind: "multiple" };
  if (output.status === "missing") return { kind: "missing", fields: output.missing ?? [] };
  if (!output.transaction) return { kind: "error", message: "OpenRouter reported no transaction" };
  return { kind: "transaction", candidate: toCandidate(output.transaction) };
}

/** The strict schema requires every field, so null means the field is absent. */
function toCandidate(raw: z.infer<typeof candidateShape>): TransactionCandidate {
  return {
    type: raw.type,
    ...(raw.account != null ? { account: raw.account } : {}),
    ...(raw.destination != null ? { destination: raw.destination } : {}),
    ...(raw.amount != null ? { amount: raw.amount } : {}),
    ...(raw.fee != null ? { fee: raw.fee } : {}),
    ...(raw.note != null ? { note: raw.note } : {}),
  };
}

const SYSTEM_PROMPT = [
  "You extract exactly one transaction from a single Indonesian message for a BRILink outlet bot.",
  "The message already failed the rule-based parser; the errors are given.",
  "Extract only what the message states. Never guess or invent a value.",
  'Return status "ok" with a transaction when the message clearly describes exactly one transaction and every field required for its type is present.',
  'Return status "missing" with the missing field names when the message describes one transaction but a required field is absent.',
  'Return status "multiple" when the message describes more than one transaction.',
  "Amounts are whole rupiah: 500rb = 500000 and 1,5jt = 1500000. Amount excludes the Fee.",
  "Use only the configured type ids, accounts and destinations listed in the user message; never translate or invent them.",
].join("\n");

function buildUserPrompt(request: ExtractionRequest): string {
  const { vocabulary } = request;
  return [
    `Raw message: ${request.rawMessage}`,
    `Rule-based errors: ${request.errors.join(" ")}`,
    `Allowed types: ${vocabulary.types.map((type) => type.id).join(", ")}`,
    `Allowed accounts: ${vocabulary.accounts.map((account) => `${account.name} (${account.kind})`).join(", ")}`,
    `Allowed destinations: ${vocabulary.destinations
      .map((destination) => `${destination.name} (${destination.kind})`)
      .join(", ")}`,
  ].join("\n");
}
