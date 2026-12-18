#!/usr/bin/env node

const rawBaseUrl = process.argv[2] || process.env.BASE_URL;

if (!rawBaseUrl) {
  console.error(
    "Usage: node scripts/smoke-test.mjs <base-url>\n   or: BASE_URL=<base-url> npm run test:smoke"
  );
  process.exit(1);
}

const baseUrl = rawBaseUrl.replace(/\/+$/, "");
const expectedHost = new URL(baseUrl).host;

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function assertJsonContentType(res, label) {
  const ct = res.headers.get("content-type") || "";
  assert(
    ct.toLowerCase().includes("application/json"),
    `${label}: expected application/json Content-Type, got "${ct}"`
  );
}

async function parseJsonResponse(res, label) {
  assertJsonContentType(res, label);
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${label}: invalid JSON body: ${text.slice(0, 200)}`);
  }
}

async function runCheck(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (err) {
    failed += 1;
    const message = err instanceof Error ? err.message : String(err);
    console.log(`FAIL  ${name} — ${message}`);
  }
}

async function createPaste(payload, headers = {}) {
  const res = await fetch(`${baseUrl}/api/pastes`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse(res, "POST /api/pastes");
  assert(
    res.status >= 200 && res.status < 300,
    `POST /api/pastes expected 2xx, got ${res.status}: ${JSON.stringify(data)}`
  );
  assert(typeof data.id === "string" && data.id.length > 0, "Missing paste id");
  assert(typeof data.url === "string" && data.url.length > 0, "Missing paste url");
  return data;
}

async function fetchPasteApi(id, headers = {}) {
  const res = await fetch(`${baseUrl}/api/pastes/${encodeURIComponent(id)}`, {
    headers,
  });
  const data = await parseJsonResponse(res, `GET /api/pastes/${id}`);
  return { res, data };
}

async function fetchPasteHtml(id, headers = {}) {
  const res = await fetch(`${baseUrl}/p/${encodeURIComponent(id)}`, {
    headers,
  });
  const text = await res.text();
  return { res, text };
}

async function main() {
  console.log(`Running Pastebin-Lite smoke tests against ${baseUrl}\n`);

  await runCheck("GET /api/healthz returns 200 JSON { ok: true }", async () => {
    const res = await fetch(`${baseUrl}/api/healthz`);
    assert(res.status === 200, `Expected 200, got ${res.status}`);
    const data = await parseJsonResponse(res, "GET /api/healthz");
    assert(data.ok === true, `Expected { ok: true }, got ${JSON.stringify(data)}`);
  });

  await runCheck("Unsupported API method returns 405 JSON", async () => {
    const res = await fetch(`${baseUrl}/api/healthz`, { method: "POST" });
    assert(res.status === 405, `Expected 405, got ${res.status}`);
    await parseJsonResponse(res, "POST /api/healthz");
  });

  await runCheck("Unknown API route returns 404 JSON", async () => {
    const res = await fetch(`${baseUrl}/api/does-not-exist-smoke`);
    assert(res.status === 404, `Expected 404, got ${res.status}`);
    await parseJsonResponse(res, "GET /api/does-not-exist-smoke");
  });

  await runCheck("Missing paste returns 404 JSON and 404 HTML", async () => {
    const { res: apiRes } = await fetchPasteApi("missing-paste-smoke-check");
    assert(apiRes.status === 404, `API expected 404, got ${apiRes.status}`);

    const { res: htmlRes } = await fetchPasteHtml("missing-paste-smoke-check");
    assert(htmlRes.status === 404, `HTML expected 404, got ${htmlRes.status}`);
  });

  await runCheck(
    "Create returns valid id + url on same host with /p/<id>",
    async () => {
      const content = "hello smoke test world";
      const created = await createPaste({ content });
      const parsed = new URL(created.url);
      assert(
        parsed.host === expectedHost,
        `Expected url host ${expectedHost}, got ${parsed.host}`
      );
      assert(
        parsed.pathname === `/p/${created.id}`,
        `Expected pathname /p/${created.id}, got ${parsed.pathname}`
      );

      const { res: apiRes, data } = await fetchPasteApi(created.id);
      assert(apiRes.status === 200, `Expected 200, got ${apiRes.status}`);
      assert(data.content === content, `Content mismatch: ${JSON.stringify(data)}`);
      assert(data.remaining_views === null, "Expected remaining_views null");
      assert(data.expires_at === null, "Expected expires_at null");

      const { res: htmlRes, text } = await fetchPasteHtml(created.id);
      assert(htmlRes.status === 200, `HTML expected 200, got ${htmlRes.status}`);
      const ct = htmlRes.headers.get("content-type") || "";
      assert(
        ct.toLowerCase().includes("text/html"),
        `Expected text/html Content-Type, got "${ct}"`
      );
      assert(text.includes(content), "HTML response does not contain paste content");
    }
  );

  await runCheck(
    "HTML view escapes script tags and sets strict CSP",
    async () => {
      const payload = "<script>alert(1)</script>";
      const created = await createPaste({ content: payload });
      const { res, text } = await fetchPasteHtml(created.id);
      assert(res.status === 200, `Expected 200, got ${res.status}`);
      const csp = res.headers.get("content-security-policy") || "";
      assert(
        csp.includes("default-src 'none'"),
        `Expected CSP default-src 'none', got "${csp}"`
      );
      assert(
        !text.includes(payload),
        "HTML contains unescaped <script> payload"
      );
      assert(
        text.includes("&lt;script&gt;alert(1)&lt;/script&gt;"),
        "HTML does not contain escaped script tag"
      );
    }
  );

  await runCheck("max_views=1 returns 200 then 404", async () => {
    const created = await createPaste({ content: "one view", max_views: 1 });
    const first = await fetchPasteApi(created.id);
    assert(first.res.status === 200, `1st fetch expected 200, got ${first.res.status}`);
    assert(
      first.data.remaining_views === 0,
      `Expected remaining_views 0, got ${first.data.remaining_views}`
    );

    const second = await fetchPasteApi(created.id);
    assert(second.res.status === 404, `2nd fetch expected 404, got ${second.res.status}`);

    const htmlAfter = await fetchPasteHtml(created.id);
    assert(htmlAfter.res.status === 404, `HTML after limit expected 404, got ${htmlAfter.res.status}`);
  });

  await runCheck("max_views=2 returns 200, 200, 404", async () => {
    const created = await createPaste({ content: "two views", max_views: 2 });

    const first = await fetchPasteApi(created.id);
    assert(first.res.status === 200, `1st expected 200, got ${first.res.status}`);
    assert(first.data.remaining_views === 1, `1st remaining_views expected 1, got ${first.data.remaining_views}`);

    const second = await fetchPasteApi(created.id);
    assert(second.res.status === 200, `2nd expected 200, got ${second.res.status}`);
    assert(second.data.remaining_views === 0, `2nd remaining_views expected 0, got ${second.data.remaining_views}`);

    const third = await fetchPasteApi(created.id);
    assert(third.res.status === 404, `3rd expected 404, got ${third.res.status}`);
  });

  await runCheck("TTL expiry works deterministically with x-test-now-ms", async () => {
    const now = Date.now();
    const created = await createPaste(
      { content: "ttl test", ttl_seconds: 60 },
      { "x-test-now-ms": String(now) }
    );

    const beforeExpiry = await fetchPasteApi(created.id, {
      "x-test-now-ms": String(now + 1000),
    });
    assert(
      beforeExpiry.res.status === 200,
      `Before expiry expected 200, got ${beforeExpiry.res.status}`
    );
    assert(
      beforeExpiry.data.expires_at === new Date(now + 60_000).toISOString(),
      `Unexpected expires_at: ${beforeExpiry.data.expires_at}`
    );

    const afterExpiry = await fetchPasteApi(created.id, {
      "x-test-now-ms": String(now + 61_000),
    });
    assert(
      afterExpiry.res.status === 404,
      `After expiry expected 404, got ${afterExpiry.res.status}`
    );

    const htmlAfterExpiry = await fetchPasteHtml(created.id, {
      "x-test-now-ms": String(now + 61_000),
    });
    assert(
      htmlAfterExpiry.res.status === 404,
      `HTML after expiry expected 404, got ${htmlAfterExpiry.res.status}`
    );
  });

  await runCheck("Combined constraints: view limit triggers before TTL", async () => {
    const now = Date.now();
    const created = await createPaste(
      { content: "combo views first", ttl_seconds: 60, max_views: 1 },
      { "x-test-now-ms": String(now) }
    );

    const first = await fetchPasteApi(created.id, {
      "x-test-now-ms": String(now + 1000),
    });
    assert(first.res.status === 200, `1st expected 200, got ${first.res.status}`);
    assert(first.data.remaining_views === 0, "Expected remaining_views 0");

    const second = await fetchPasteApi(created.id, {
      "x-test-now-ms": String(now + 2000),
    });
    assert(second.res.status === 404, `2nd expected 404, got ${second.res.status}`);
  });

  await runCheck("Combined constraints: TTL triggers before view limit", async () => {
    const now = Date.now();
    const created = await createPaste(
      { content: "combo ttl first", ttl_seconds: 60, max_views: 5 },
      { "x-test-now-ms": String(now) }
    );

    const first = await fetchPasteApi(created.id, {
      "x-test-now-ms": String(now + 1000),
    });
    assert(first.res.status === 200, `1st expected 200, got ${first.res.status}`);
    assert(first.data.remaining_views === 4, "Expected remaining_views 4");

    const afterExpiry = await fetchPasteApi(created.id, {
      "x-test-now-ms": String(now + 61_000),
    });
    assert(afterExpiry.res.status === 404, `After expiry expected 404, got ${afterExpiry.res.status}`);
  });

  await runCheck("Invalid inputs return 4xx JSON errors", async () => {
    const cases = [
      { label: "malformed JSON", raw: "{bad" },
      { label: "array body", raw: "[]" },
      { label: "missing content", raw: JSON.stringify({}) },
      { label: "empty content", raw: JSON.stringify({ content: "" }) },
      { label: "whitespace content", raw: JSON.stringify({ content: "   " }) },
      { label: "ttl_seconds 0", raw: JSON.stringify({ content: "x", ttl_seconds: 0 }) },
      { label: "ttl_seconds -5", raw: JSON.stringify({ content: "x", ttl_seconds: -5 }) },
      { label: "ttl_seconds 1.5", raw: JSON.stringify({ content: "x", ttl_seconds: 1.5 }) },
      { label: "ttl_seconds string", raw: JSON.stringify({ content: "x", ttl_seconds: "10" }) },
      { label: "max_views 0", raw: JSON.stringify({ content: "x", max_views: 0 }) },
      { label: "max_views string", raw: JSON.stringify({ content: "x", max_views: "5" }) },
      { label: "max_views boolean", raw: JSON.stringify({ content: "x", max_views: true }) },
    ];

    for (const testCase of cases) {
      const res = await fetch(`${baseUrl}/api/pastes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: testCase.raw,
      });
      assert(
        res.status >= 400 && res.status < 500,
        `${testCase.label}: expected 4xx, got ${res.status}`
      );
      const data = await parseJsonResponse(res, testCase.label);
      assert(
        typeof data.error === "string" && data.error.length > 0,
        `${testCase.label}: expected JSON error string`
      );
    }
  });

  await runCheck(
    "Concurrency: max_views=3 with 10 parallel fetches serves exactly 3",
    async () => {
      const created = await createPaste({ content: "concurrent", max_views: 3 });
      const results = await Promise.all(
        Array.from({ length: 10 }, () => fetchPasteApi(created.id))
      );

      const successes = results.filter((r) => r.res.status === 200);
      const notFounds = results.filter((r) => r.res.status === 404);

      assert(
        successes.length === 3,
        `Expected exactly 3 HTTP 200 responses, got ${successes.length}`
      );
      assert(
        notFounds.length === 7,
        `Expected exactly 7 HTTP 404 responses, got ${notFounds.length}`
      );

      for (const s of successes) {
        assert(
          typeof s.data.remaining_views === "number" &&
            s.data.remaining_views >= 0,
          `Negative or invalid remaining_views: ${s.data.remaining_views}`
        );
      }
    }
  );

  await runCheck("Oversized paste (>256 KB) returns 413 JSON", async () => {
    const oversized = "a".repeat(256 * 1024 + 1);
    const res = await fetch(`${baseUrl}/api/pastes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: oversized }),
    });
    assert(res.status === 413, `Expected 413, got ${res.status}`);
    const data = await parseJsonResponse(res, "POST /api/pastes oversized");
    assert(
      typeof data.error === "string" && data.error.length > 0,
      "Expected JSON error message for oversized paste"
    );
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
