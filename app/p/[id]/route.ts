import { consumeView } from "@/lib/pastes";
import { getNowMs } from "@/lib/time";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const HTML_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderDocument(title: string, bodyContent: string): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root {
      color-scheme: light dark;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 2rem 1rem;
      background: #f5f5f4;
      color: #1c1917;
      line-height: 1.5;
    }
    @media (prefers-color-scheme: dark) {
      body { background: #141413; color: #e7e5e4; }
      .card { background: #1f1f1d; border-color: #3a3a36; }
      pre { background: #141413; border-color: #3a3a36; }
      .meta { color: #a8a29e; }
      a.button { background: #e7e5e4; color: #141413; }
    }
    main {
      max-width: 780px;
      margin: 0 auto;
    }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      margin-bottom: 1.25rem;
    }
    h1 {
      font-size: 1.25rem;
      margin: 0;
    }
    a.button {
      display: inline-block;
      padding: 0.45rem 0.9rem;
      border-radius: 0.375rem;
      background: #1c1917;
      color: #fafaf9;
      text-decoration: none;
      font-size: 0.875rem;
      font-weight: 500;
    }
    a.button:hover { opacity: 0.88; }
    .card {
      background: #ffffff;
      border: 1px solid #d6d3d1;
      border-radius: 0.5rem;
      padding: 1.25rem;
    }
    .meta {
      display: flex;
      flex-wrap: wrap;
      gap: 1rem;
      margin-bottom: 1rem;
      font-size: 0.875rem;
      color: #57534e;
    }
    pre {
      margin: 0;
      padding: 1rem;
      background: #fafaf9;
      border: 1px solid #e7e5e4;
      border-radius: 0.375rem;
      white-space: pre-wrap;
      word-break: break-word;
      overflow-x: auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 0.9rem;
      line-height: 1.55;
    }
    .notice {
      margin: 0 0 1rem;
      font-size: 1rem;
    }
  </style>
</head>
<body>
  <main>
    <header>
      <h1>Pastebin-Lite</h1>
      <a class="button" href="/">New paste</a>
    </header>
    <section class="card">
      ${bodyContent}
    </section>
  </main>
</body>
</html>`;
}

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const result = await consumeView(id, getNowMs(req));

    if (!result.ok) {
      const html = renderDocument(
        "Paste unavailable — Pastebin-Lite",
        `<p class="notice">This paste doesn't exist, has expired, or has reached its view limit.</p>
        <a class="button" href="/">Create a new paste</a>`
      );
      return new Response(html, { status: 404, headers: HTML_HEADERS });
    }

    const metaItems: string[] = [];
    if (result.remaining_views !== null) {
      metaItems.push(
        `<span>Remaining views: <strong>${escapeHtml(String(result.remaining_views))}</strong></span>`
      );
    }
    if (result.expires_at !== null) {
      metaItems.push(
        `<span>Expires at: <strong>${escapeHtml(result.expires_at)}</strong></span>`
      );
    }

    const metaHtml =
      metaItems.length > 0 ? `<div class="meta">${metaItems.join("")}</div>` : "";

    const html = renderDocument(
      "View paste — Pastebin-Lite",
      `${metaHtml}<pre>${escapeHtml(result.content)}</pre>`
    );

    return new Response(html, { status: 200, headers: HTML_HEADERS });
  } catch (err) {
    console.error("GET /p/[id] failed:", err);
    const html = renderDocument(
      "Error — Pastebin-Lite",
      `<p class="notice">Something went wrong while loading this paste.</p>
      <a class="button" href="/">Back to home</a>`
    );
    return new Response(html, { status: 500, headers: HTML_HEADERS });
  }
}
