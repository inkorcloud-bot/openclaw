/**
 * Live: CCH (OpenAI-compatible Responses) two-turn continuation with
 * `previous_response_id` and user-only follow-up input (no reasoning replay).
 *
 * Enable: OPENCLAW_LIVE_TEST=1 LIVE=1 CCH_RESPONSES_LIVE=1
 * Config: OPENCLAW_CONFIG_PATH (default ~/.openclaw/openclaw.json) must define models.providers.cch.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isLiveTestEnabled } from "./live-test-helpers.js";

const LIVE = isLiveTestEnabled(["CCH_RESPONSES_LIVE"]);
const describeLive = LIVE ? describe : describe.skip;

const PREFERRED_MODEL = "gpt-5.1-codex-mini";

type CchProvider = {
  baseUrl?: string;
  apiKey?: string;
  headers?: Record<string, string>;
};

type OpenClawConfigShape = {
  models?: { providers?: Record<string, CchProvider> };
};

async function loadCchFromConfig(): Promise<{
  responsesUrl: string;
  headers: Record<string, string>;
} | null> {
  const configPath =
    process.env.OPENCLAW_CONFIG_PATH?.trim() ||
    path.join(process.env.HOME ?? "~", ".openclaw", "openclaw.json");
  const expanded = configPath.startsWith("~")
    ? path.join(process.env.HOME ?? "", configPath.slice(1))
    : configPath;
  let raw: string;
  try {
    raw = await fs.readFile(expanded, "utf8");
  } catch {
    return null;
  }
  const cfg = JSON.parse(raw) as OpenClawConfigShape;
  const cch = cfg.models?.providers?.cch;
  if (!cch?.baseUrl || !cch.apiKey) {
    return null;
  }
  const base = cch.baseUrl.replace(/\/$/, "");
  const responsesUrl = `${base}/responses`;
  const headers: Record<string, string> = {
    "content-type": "application/json",
    ...Object.fromEntries(
      Object.entries(cch.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]),
    ),
  };
  if (!headers.authorization) {
    headers.authorization = `Bearer ${cch.apiKey}`;
  }
  return { responsesUrl, headers };
}

describeLive("cch responses continuation (live API, no reasoning replay in input)", () => {
  it("turn2 sends previous_response_id and user-only input; no reasoning items", async () => {
    const loaded = await loadCchFromConfig();
    if (!loaded) {
      throw new Error("missing cch provider in OPENCLAW_CONFIG_PATH (baseUrl + apiKey required)");
    }
    const { responsesUrl, headers } = loaded;

    const first = await fetch(responsesUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: PREFERRED_MODEL,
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
    const firstText = await first.text();
    let firstJson: { id?: string; error?: { message?: string; code?: string } };
    try {
      firstJson = JSON.parse(firstText) as typeof firstJson;
    } catch {
      throw new Error(`first call: non-JSON body, status=${first.status}`);
    }
    if (!first.ok) {
      throw new Error(
        `first responses failed (HTTP ${first.status}): ${firstJson.error?.message ?? firstText.slice(0, 200)}`,
      );
    }
    expect(firstJson.id).toBeTruthy();
    const previousId = firstJson.id as string;

    const secondPayload = {
      model: PREFERRED_MODEL,
      previous_response_id: previousId,
      input: [
        {
          type: "message",
          role: "user",
          content: "Reply with exactly: second",
        },
      ],
      max_output_tokens: 64,
    };

    const hasReasoningInInput = JSON.stringify(secondPayload.input).includes('"type":"reasoning"');
    expect(hasReasoningInInput).toBe(false);
    expect(secondPayload.previous_response_id).toBe(previousId);

    const second = await fetch(responsesUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(secondPayload),
    });
    const secondText = await second.text();
    let secondJson: { id?: string; error?: { message?: string; code?: string } };
    try {
      secondJson = JSON.parse(secondText) as typeof secondJson;
    } catch {
      throw new Error(`second call: non-JSON body, status=${second.status}`);
    }
    if (!second.ok) {
      throw new Error(
        `second responses failed (HTTP ${second.status}): ${secondJson.error?.message ?? secondText.slice(0, 200)}`,
      );
    }
    expect(secondJson.id).toBeTruthy();
  }, 120_000);
});
