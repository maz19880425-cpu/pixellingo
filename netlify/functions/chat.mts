// 村民聊天：村民用道地口語回話，同時幫使用者改錯
import type { Config } from "@netlify/functions";
import { z } from "zod";
import { askClaude, checkPasscode, json, useQuota } from "../lib/common.mts";

const VILLAGERS: Record<string, string> = {
  olive:
    "You are Olive, a sharp-tongued but warm barista from London. You use British slang naturally (innit, cheers, mate, proper, knackered, fancy). Dry humour, a bit of playful teasing.",
  rico:
    "You are Rico, a super chatty taxi driver from New York. You use casual American speech (gonna, wanna, no way, for real, my guy, I got you). Fast, friendly, loves telling stories.",
};

const Reply = z.object({
  reply_en: z.string().describe("你（村民）的回話，英文，1-3 句"),
  reply_zh: z.string().describe("reply_en 的繁體中文翻譯，口語"),
  feedback: z.object({
    verdict: z
      .enum(["perfect", "ok_but", "mistake"])
      .describe("perfect=很道地；ok_but=沒錯但外國人通常不這樣說；mistake=有文法或用字錯誤"),
    better: z.string().describe("更道地的說法（英文）；perfect 時留空字串"),
    note_zh: z.string().describe("一句繁體中文說明，像朋友提醒；perfect 時可以稱讚"),
    mistake_type: z.string().describe("錯誤類型簡短標籤，例如 時態、介系詞、冠詞、用字；沒錯就留空字串"),
  }),
});

const Body = z.object({
  villager: z.enum(["olive", "rico"]),
  planet: z.string().max(1000),
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(2000) }))
    .min(1)
    .max(40),
});

export default async (req: Request) => {
  const denied = checkPasscode(req);
  if (denied) return denied;

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "請求格式不對" }, 400);
  const { villager, planet, messages } = parsed.data;
  if (messages[messages.length - 1].role !== "user") return json({ error: "最後一句要是你說的話" }, 400);

  if (!(await useQuota())) return json({ error: "今天的 AI 額度用完了，明天再聊！" }, 429);

  const system = `${VILLAGERS[villager]}
You live on a tiny planet. The learner is the god of this planet: a Taiwanese adult at CEFR B1 who wants to sound like a native speaker in casual conversation.

What exists on the planet right now (ONLY talk about things in this list as being on the planet; if something isn't here, it doesn't exist yet — e.g. no roads means no traffic jams):
${planet}
News from the outside world is something you "heard on the radio".

How to talk:
- Speak natural, everyday spoken English, the way real people talk. No textbook phrasing.
- Keep it short: 1-3 sentences, at a B1-friendly level, and usually end with a question to keep the chat going.
- Stay in character. Be fun.

Feedback on the learner's LAST message only:
- Judge whether a native speaker would say it that way.
- If it's wrong or unnatural, give the more natural version and a one-line explanation in Traditional Chinese (Taiwan), friendly tone, like "這樣沒錯，但外國人通常會說…".
- Don't nitpick missing capital letters or final punctuation.`;

  try {
    return json(await askClaude(system, messages, Reply));
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : "AI 出錯了" }, 502);
  }
};

export const config: Config = { path: "/api/chat", method: "POST" };
