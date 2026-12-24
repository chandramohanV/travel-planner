// Turns untrusted request data into typed values, or an `invalid` error naming the field.
import type { Context } from 'hono';
import type { z } from 'zod';
import { ApiError } from './errors';

export function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const field = issue?.path.join('.') || undefined;
  throw new ApiError('invalid', issue?.message ?? 'Check what you entered.', field);
}

export async function parseBody<T>(c: Context, schema: z.ZodType<T>): Promise<T> {
  const text = await c.req.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new ApiError('invalid', 'The request is not valid JSON.');
  }
  return parseInput(schema, body);
}
