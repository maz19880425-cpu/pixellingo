// 共用工具：密碼檢查、每日用量上限、呼叫 Claude
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { getStore } from "@netlify/blobs";
import type { z } from "zod";

export const MODEL = "claude-opus-5-5";
export const DAILY_LIMIT = 150; // 每天最多呼叫 AI 幾次

export const json = (data: unknown, status = 200) => Response.json(data, { status });

// 前端把密碼放在 x-passcode 標頭；伺服器跟環境變數 APP_PASSCODE 比對
export function checkPasscode(req: Request): Response | null {
  const expected = Netlify.env.get("APP_PASSCODE");
  if (!expected) return json({ error: "伺服器還沒設定 APP_PASSCODE" }, 500);
  if (req.headers.get("x-passcode") !== expected) return json({ error: "密碼不對" }, 401);
  return null;
}

// 「一天」以台灣時間凌晨 4 點為界
export function todayKey(now = new Date()): string {
  const shifted = new Date(now.getTime() + (8 - 4) * 3600_000);
  return shifted.toISOString().slice(0, 10);
}

// 單人使用，用一個簡單計數器即可；回傳 false 代表今天額度用完
export async function useQuota(): Promise<boolean> {
  const store = getStore({ name: "usage", consistency: "strong" });
  const key = todayKey();
  const used = Number((await store.get(key)) ?? 0);
  if (used >= DAILY_LIMIT) return false;
  await store.set(key, String(used + 1));
  return true;
}

const client = new Anthropic(); // 讀取環境變數 ANTHROPIC_API_KEY

type Msg = { role: "user" | "assistant"; content: string };

export async function askClaude<S extends z.ZodType>(
  system: string,
  messages: Msg[],
  schema: S,
): Promise<z.infer<S>> {
  const res = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: betaZodOutputFormat(schema) },
    system,
    messages,
  });
  if (res.stop_reason === "refusal" || !res.parsed_output) {
    throw new Error("AI 這次沒有回答，換個說法再試一次");
  }
  return res.parsed_output as z.infer<S>;
}
