import { Redis } from "@upstash/redis";

let redisClient: Redis | null = null;

/**
 * Returns a lazily initialized singleton Upstash Redis REST client.
 * Accepts Vercel integration vars (KV_REST_API_*) or direct Upstash vars (UPSTASH_REDIS_REST_*).
 */
export function getRedis(): Redis {
  if (redisClient) {
    return redisClient;
  }

  const url =
    process.env.KV_REST_API_URL?.trim() ||
    process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token =
    process.env.KV_REST_API_TOKEN?.trim() ||
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (!url || !token) {
    throw new Error(
      "Missing Redis credentials. Set KV_REST_API_URL and KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN)."
    );
  }

  redisClient = new Redis({
    url,
    token,
    // Keep raw strings intact so paste contents like "42", "true", or JSON are never auto-parsed.
    automaticDeserialization: false,
  });

  return redisClient;
}
