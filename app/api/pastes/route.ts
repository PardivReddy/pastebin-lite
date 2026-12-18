import { getRequestOrigin, jsonResponse, methodNotAllowed } from "@/lib/http";
import { createPaste } from "@/lib/pastes";
import { getNowMs } from "@/lib/time";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_DATE_MS = 8_640_000_000_000_000;
const MAX_CONTENT_BYTES = 256 * 1024; // 256 KB UTF-8 limit
const MAX_REQUEST_BYTES = MAX_CONTENT_BYTES * 6 + 1024; // Allows worst-case JSON escaping

function parseOptionalPositiveInt(
  value: unknown,
  fieldName: string
): { ok: true; value: number | undefined } | { ok: false; error: string } {
  if (value === undefined || value === null) {
    return { ok: true, value: undefined };
  }

  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    !Number.isSafeInteger(value) ||
    value < 1
  ) {
    return {
      ok: false,
      error: `${fieldName} must be an integer >= 1`,
    };
  }

  return { ok: true, value };
}

export async function POST(req: Request) {
  try {
    const contentLengthHeader = req.headers.get("content-length");
    if (contentLengthHeader) {
      const contentLength = Number(contentLengthHeader);
      if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
        return jsonResponse({ error: "Request body is too large" }, 413);
      }
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON body" }, 400);
    }

    if (
      typeof rawBody !== "object" ||
      rawBody === null ||
      Array.isArray(rawBody)
    ) {
      return jsonResponse({ error: "Request body must be a JSON object" }, 400);
    }

    const body = rawBody as Record<string, unknown>;

    if (typeof body.content !== "string" || body.content.trim().length === 0) {
      return jsonResponse(
        { error: "content is required and must be a non-empty string" },
        400
      );
    }

    if (Buffer.byteLength(body.content, "utf8") > MAX_CONTENT_BYTES) {
      return jsonResponse(
        { error: "content must not exceed 256 KB" },
        413
      );
    }

    const ttlResult = parseOptionalPositiveInt(body.ttl_seconds, "ttl_seconds");
    if (!ttlResult.ok) {
      return jsonResponse({ error: ttlResult.error }, 400);
    }

    const maxViewsResult = parseOptionalPositiveInt(body.max_views, "max_views");
    if (!maxViewsResult.ok) {
      return jsonResponse({ error: maxViewsResult.error }, 400);
    }

    const nowMs = getNowMs(req);
    if (
      ttlResult.value !== undefined &&
      nowMs + ttlResult.value * 1000 > MAX_DATE_MS
    ) {
      return jsonResponse({ error: "ttl_seconds is too large" }, 400);
    }

    const { id } = await createPaste(
      {
        content: body.content,
        ttlSeconds: ttlResult.value,
        maxViews: maxViewsResult.value,
      },
      nowMs
    );

    const origin = getRequestOrigin(req);
    return jsonResponse({ id, url: `${origin}/p/${id}` }, 201);
  } catch (err) {
    console.error("POST /api/pastes failed:", err);
    return jsonResponse({ error: "Internal server error" }, 500);
  }
}

const handleUnsupported = () => methodNotAllowed(["POST"]);

export {
  handleUnsupported as GET,
  handleUnsupported as PUT,
  handleUnsupported as PATCH,
  handleUnsupported as DELETE,
};
