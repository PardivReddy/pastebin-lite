import { jsonResponse, methodNotAllowed } from "@/lib/http";
import { getRedis } from "@/lib/redis";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const redis = getRedis();
    await redis.ping();
    return jsonResponse({ ok: true }, 200);
  } catch (err) {
    console.error("Health check failed:", err);
    return jsonResponse({ ok: false }, 200);
  }
}

const handleUnsupported = () => methodNotAllowed(["GET"]);

export {
  handleUnsupported as POST,
  handleUnsupported as PUT,
  handleUnsupported as PATCH,
  handleUnsupported as DELETE,
};
