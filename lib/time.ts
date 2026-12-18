const NON_NEGATIVE_INT_RE = /^\d+$/;

/**
 * Returns the current time in milliseconds since epoch for expiry logic ONLY.
 * When TEST_MODE === "1" and the request includes a valid integer `x-test-now-ms` header,
 * that value is returned to support deterministic expiry testing.
 */
export function getNowMs(req: Request): number {
  if (process.env.TEST_MODE === "1") {
    const raw = req.headers.get("x-test-now-ms");
    if (raw !== null) {
      const trimmed = raw.trim();
      if (NON_NEGATIVE_INT_RE.test(trimmed)) {
        const parsed = Number(trimmed);
        if (Number.isSafeInteger(parsed)) {
          return parsed;
        }
      }
    }
  }

  return Date.now();
}
