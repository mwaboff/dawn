import { APIResponse, expect } from '@playwright/test';

/** What the server answers, once it is sure that it did what it was asked. */
export async function answerOf(request: Promise<APIResponse>) {
  const answer = await request;
  const text = await answer.text();
  expect(answer.ok(), `${answer.url()}: ${answer.status()} ${text}`).toBe(true);
  return text ? JSON.parse(text) : undefined;
}
