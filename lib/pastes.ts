import { nanoid } from "nanoid";
import { getRedis } from "./redis";

const PASTE_KEY_PREFIX = "paste:";
const PASTE_ID_LENGTH = 12;
const CLEANUP_GRACE_SECONDS = 24 * 60 * 60; // 1 day buffer for Redis PEXPIRE

/**
 * Atomically checks existence, TTL expiry, and view limit before incrementing `views`.
 *
 * Returns one of:
 * - "missing" | "expired" | "limit"
 * - { content, expires_at, max_views, new_views }
 */
const CONSUME_VIEW_SCRIPT = `
local key = KEYS[1]
local nowMs = tonumber(ARGV[1])

if redis.call("EXISTS", key) == 0 then
  return "missing"
end

local expiresAtRaw = redis.call("HGET", key, "expires_at")
if expiresAtRaw and expiresAtRaw ~= "" then
  local expiresAt = tonumber(expiresAtRaw)
  if expiresAt and nowMs >= expiresAt then
    return "expired"
  end
end

local maxViewsRaw = redis.call("HGET", key, "max_views")
if maxViewsRaw and maxViewsRaw ~= "" then
  local maxViews = tonumber(maxViewsRaw)
  local currentViews = tonumber(redis.call("HGET", key, "views")) or 0
  if maxViews and currentViews >= maxViews then
    return "limit"
  end
end

local newViews = redis.call("HINCRBY", key, "views", 1)
local content = redis.call("HGET", key, "content")

return { content, expiresAtRaw or "", maxViewsRaw or "", newViews }
`;

export interface CreatePasteInput {
  content: string;
  ttlSeconds?: number;
  maxViews?: number;
}

export interface CreatePasteResult {
  id: string;
  expires_at: string | null;
}

export type ConsumeViewResult =
  | { ok: false }
  | {
      ok: true;
      content: string;
      remaining_views: number | null;
      expires_at: string | null;
    };

function pasteKey(id: string): string {
  return `${PASTE_KEY_PREFIX}${id}`;
}

export async function createPaste(
  input: CreatePasteInput,
  nowMs: number
): Promise<CreatePasteResult> {
  const redis = getRedis();
  const id = nanoid(PASTE_ID_LENGTH);
  const key = pasteKey(id);

  const hasTtl = input.ttlSeconds !== undefined;
  const hasMaxViews = input.maxViews !== undefined;
  const expiresAtMs = hasTtl ? nowMs + input.ttlSeconds! * 1000 : null;

  const pipeline = redis.pipeline();
  pipeline.hset(key, {
    content: input.content,
    created_at: String(nowMs),
    expires_at: expiresAtMs !== null ? String(expiresAtMs) : "",
    max_views: hasMaxViews ? String(input.maxViews) : "",
    views: "0",
  });

  if (hasTtl) {
    // Generous real-time TTL so Redis eviction cannot interfere with x-test-now-ms tests.
    const cleanupMs = (input.ttlSeconds! + CLEANUP_GRACE_SECONDS) * 1000;
    pipeline.pexpire(key, cleanupMs);
  }

  await pipeline.exec();

  return {
    id,
    expires_at: expiresAtMs !== null ? new Date(expiresAtMs).toISOString() : null,
  };
}

export async function consumeView(
  id: string,
  nowMs: number
): Promise<ConsumeViewResult> {
  const redis = getRedis();
  const result = await redis.eval<[string], unknown>(
    CONSUME_VIEW_SCRIPT,
    [pasteKey(id)],
    [String(nowMs)]
  );

  if (!Array.isArray(result) || result.length !== 4) {
    return { ok: false };
  }

  const [rawContent, rawExpiresAt, rawMaxViews, rawViews] = result;
  const content = typeof rawContent === "string" ? rawContent : String(rawContent ?? "");
  const views = Number(rawViews);

  const maxViews =
    typeof rawMaxViews === "string" && rawMaxViews !== ""
      ? Number(rawMaxViews)
      : null;
  const remaining_views =
    maxViews !== null && Number.isFinite(maxViews)
      ? Math.max(0, maxViews - views)
      : null;

  const expiresAtMs =
    typeof rawExpiresAt === "string" && rawExpiresAt !== ""
      ? Number(rawExpiresAt)
      : null;
  const expires_at =
    expiresAtMs !== null && Number.isFinite(expiresAtMs)
      ? new Date(expiresAtMs).toISOString()
      : null;

  return {
    ok: true,
    content,
    remaining_views,
    expires_at,
  };
}
