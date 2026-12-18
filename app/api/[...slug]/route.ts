import { jsonResponse } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handleNotFound = () => jsonResponse({ error: "Not found" }, 404);

export {
  handleNotFound as GET,
  handleNotFound as POST,
  handleNotFound as PUT,
  handleNotFound as PATCH,
  handleNotFound as DELETE,
};
