// 開口練習評分：看「原始逐字稿」評分，不看自動修好的版本
import type { Config } from "@netlify/functions";
import { z } from "zod";
import { askClaude, checkPasscode, json, useQuota } from "../lib/common.mts";

const Grade = z.object({
  score: z.number().int().min(0).max(100).describe("0-100 分"),
  summary_zh: z.string().describe("一句繁體中文總評"),
  natural_version: z.string().describe("外國人會怎麼說這段話（英文）"),
  fixes: z
    .array(
      z.object({
        you_said: z.string(),
        better: z.string(),
        why_zh: z.string().describe("繁體中文簡短說明"),
      }),
    )
    .max(5),
});

const Body = z.object({
  transcript: z.string().min(1).max(3000),
  target: z.string().max(500).optional(),
});

export default async (req: Request) => {
  const denied = checkPasscode(req);
  if (denied) return denied;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "請求格式不對" }, 400);
  if (!(await useQuota())) return json({ error: "今天的 AI 額度用完了，明天再練！" }, 429);

  const { transcript, target } = parsed.data;
  const system = `You are a friendly spoken-English coach for a Taiwanese adult at CEFR B1.
You get the RAW speech-to-text transcript of what they said (it may contain recognition errors; if a word looks like a recognition error rather than a speaking error, mention it gently instead of penalising heavily).
${target ? "They were trying to say this target sentence; judge how close they got." : "They spoke freely; judge grammar and how natural it sounds."}
Score for a B1 learner: 90+ sounds native, 70-89 understandable with small issues, below 70 has real problems.
Write all explanations in Traditional Chinese (Taiwan), short and encouraging.`;
  const content = target ? `Target: ${target}\nTranscript: ${transcript}` : `Transcript: ${transcript}`;

  try {
    return json(await askClaude(system, [{ role: "user", content }], Grade));
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : "AI 出錯了" }, 502);
  }
};

export const config: Config = { path: "/api/grade", method: "POST" };
