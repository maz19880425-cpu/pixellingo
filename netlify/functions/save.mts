// 雲端存檔：GET 讀取、PUT 寫入（單人版，一份存檔）
import type { Config } from "@netlify/functions";
import { getStore } from "@netlify/blobs";
import { checkPasscode, json } from "../lib/common.mts";

export default async (req: Request) => {
  const denied = checkPasscode(req);
  if (denied) return denied;
  const store = getStore({ name: "saves", consistency: "strong" });

  if (req.method === "GET") {
    return json({ save: (await store.get("me", { type: "json" })) ?? null });
  }
  const body = await req.text();
  if (body.length > 1_000_000) return json({ error: "存檔太大" }, 413);
  try {
    JSON.parse(body);
  } catch {
    return json({ error: "存檔格式不對" }, 400);
  }
  await store.set("me", body);
  return json({ ok: true });
};

export const config: Config = { path: "/api/save", method: ["GET", "PUT"] };
