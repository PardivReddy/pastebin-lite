import { NextResponse } from "next/server";

export function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

export function methodNotAllowed(allowedMethods: string[]): NextResponse {
  return jsonResponse(
    { error: "Method not allowed" },
    405,
    { Allow: allowedMethods.join(", ") }
  );
}

/**
 * Resolves the public origin for shareable URLs without hardcoding a domain.
 * Prefers PUBLIC_BASE_URL if set, otherwise inspects forwarded/host headers,
 * falling back to new URL(req.url).origin.
 */
export function getRequestOrigin(req: Request): string {
  const configured = process.env.PUBLIC_BASE_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }

  const forwardedProto = req.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim();
  const forwardedHost = req.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  const host = forwardedHost || req.headers.get("host")?.trim();

  if (host) {
    const reqProto = new URL(req.url).protocol.replace(/:$/, "");
    const proto = forwardedProto || reqProto || "https";
    return `${proto}://${host}`;
  }

  return new URL(req.url).origin;
}
