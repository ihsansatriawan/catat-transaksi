import { describe, expect, it } from "vitest";
import { createResponseJsonSchema } from "../src/adapters/openrouter/extractor.js";

type JsonSchema = {
  type?: string | string[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean;
  anyOf?: JsonSchema[];
  items?: JsonSchema;
};

/** Every object schema in the tree, however deeply nested. */
function objectSchemas(schema: JsonSchema): JsonSchema[] {
  const found: JsonSchema[] = [];
  if (schema.type === "object" || schema.properties) found.push(schema);
  for (const value of Object.values(schema.properties ?? {})) found.push(...objectSchemas(value));
  for (const value of schema.anyOf ?? []) found.push(...objectSchemas(value));
  if (schema.items) found.push(...objectSchemas(schema.items));
  return found;
}

describe("OpenRouter response JSON schema", () => {
  it("makes every object strict: all properties required, no extras", () => {
    const objects = objectSchemas(createResponseJsonSchema() as JsonSchema);

    expect(objects.length).toBeGreaterThan(0);
    for (const object of objects) {
      const keys = Object.keys(object.properties ?? {});
      expect(object.additionalProperties).toBe(false);
      expect(object.required).toEqual(expect.arrayContaining(keys));
      expect(object.required).toHaveLength(keys.length);
    }
  });

  it("requires every candidate field and allows null for the optional ones", () => {
    const schema = createResponseJsonSchema() as JsonSchema;
    const transaction = schema.properties?.transaction;
    const candidate = transaction?.anyOf?.find((entry) => entry.type === "object") ?? transaction;

    expect(candidate?.required).toEqual(
      expect.arrayContaining(["type", "account", "destination", "amount", "fee", "note"]),
    );
    expect(candidate?.properties?.account?.type).toEqual(["string", "null"]);
    expect(candidate?.properties?.amount?.type).toEqual(["number", "null"]);
  });
});
