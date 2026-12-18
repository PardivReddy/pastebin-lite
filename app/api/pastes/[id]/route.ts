import { jsonResponse, methodNotAllowed } from "@/lib/http";
import { consumeView } from "@/lib/pastes";
import { getNowMs } from "@/lib/time";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const result = await consumeView(id, getNowMs(req));

    if (!result.ok) {
      return jsonResponse({ error: "Paste not found or unavailable" }, 404);
    }

    return jsonResponse(
      {
        content: result.content,
        remaining_views: result.remaining_views,
        expires_at: result.expires_at,
      },
      200
    );
  } catch (err) {
    console.error("GET /api/pastes/[id] failed:", err);
    return jsonResponse({ error: "Internal server error" }, 500);
  }
}

const handleUnsupported = () => methodNotAllowed(["GET"]);

export {
  handleUnsupported as POST,
  handleUnsupported as PUT,
  handleUnsupported as PATCH,
  handleUnsupported as DELETE,
};
