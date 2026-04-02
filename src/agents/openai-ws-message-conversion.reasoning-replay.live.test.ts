/**
 * Live smoke: Responses API continuation with `previous_response_id` (no manual reasoning replay).
 * Enable with OPENAI_API_KEY + LIVE=1 (or OPENCLAW_LIVE_TEST=1).
 *
 * Model default: gpt-5.1-codex-mini. Override with OPENCLAW_REASONING_LIVE_MODEL.
 */
import { describe, expect, it } from "vitest";
import { isLiveTestEnabled } from "./live-test-helpers.js";

const OPENAI_KEY = process.env.OPENAI_API_KEY ?? "";
const LIVE = isLiveTestEnabled(["OPENAI_LIVE_TEST"]);
const describeLive = LIVE && OPENAI_KEY ? describe : describe.skip;

const MODEL = process.env.OPENCLAW_REASONING_LIVE_MODEL?.trim() || "gpt-5.1-codex-mini";

describeLive("openai-ws reasoning replay gate (live API)", () => {
  const headers = {
    "content-type": "application/json",
    authorization: `Bearer ${OPENAI_KEY}`,
  };

  it("continues with previous_response_id + user follow-up (input has no reasoning items)", async () => {
    const first = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: MODEL,
        input: [
          {
            type: "message",
            role: "user",
            content: "Reply with exactly: first",
          },
        ],
        max_output_tokens: 64,
      }),
    });
    const firstJson = (await first.json()) as { id?: string; error?: { message?: string } };
    if (!first.ok) {
      throw new Error(
        `first responses call failed (${first.status}): ${firstJson.error?.message ?? JSON.stringify(firstJson)}`,
      );
    }
    expect(firstJson.id).toBeTruthy();

    const second = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: MODEL,
        previous_response_id: firstJson.id,
        input: [
          {
            type: "message",
            role: "user",
            content: "Reply with exactly: second",
          },
        ],
        max_output_tokens: 64,
      }),
    });
    const secondJson = (await second.json()) as { id?: string; error?: { message?: string } };
    if (!second.ok) {
      throw new Error(
        `second responses call failed (${second.status}): ${secondJson.error?.message ?? JSON.stringify(secondJson)}`,
      );
    }
    expect(secondJson.id).toBeTruthy();
  }, 60_000);
});
