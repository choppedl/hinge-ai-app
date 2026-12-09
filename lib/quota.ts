import { createHash } from "crypto";
import { db } from "./db";

export const DAILY_LIMIT = 20;

/** Анонимный, но стабильный идентификатор пользователя: hash IP+UA. */
export function clientIdFrom(req: Request): string {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.headers.get("x-real-ip") ??
    "local";
  const ua = req.headers.get("user-agent") ?? "";
  return createHash("sha256").update(`${ip}|${ua}`).digest("hex").slice(0, 32);
}

export async function checkQuota(clientId: string): Promise<{ ok: boolean; left: number }> {
  const day = new Date().toISOString().slice(0, 10);
  const row = await db.llmUsage.upsert({
    where: { clientId_day: { clientId, day } },
    create: { clientId, day, count: 0 },
    update: {},
  });
  const left = DAILY_LIMIT - row.count;
  return { ok: left > 0, left: Math.max(0, left) };
}

export async function consumeQuota(clientId: string): Promise<void> {
  const day = new Date().toISOString().slice(0, 10);
  await db.llmUsage.upsert({
    where: { clientId_day: { clientId, day } },
    create: { clientId, day, count: 1 },
    update: { count: { increment: 1 } },
  });
}
