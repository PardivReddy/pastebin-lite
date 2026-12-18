"use client";

import { FormEvent, useState } from "react";

interface CreatePasteResponse {
  id: string;
  url: string;
}

interface ErrorResponse {
  error?: string;
}

function parseOptionalField(raw: string): number | string | undefined {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return undefined;
  }
  const num = Number(trimmed);
  return Number.isNaN(num) ? trimmed : num;
}

export default function HomePage() {
  const [content, setContent] = useState("");
  const [ttlSeconds, setTtlSeconds] = useState("");
  const [maxViews, setMaxViews] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdUrl, setCreatedUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setCreatedUrl(null);
    setCopied(false);
    setSubmitting(true);

    try {
      const payload: Record<string, unknown> = { content };

      const parsedTtl = parseOptionalField(ttlSeconds);
      if (parsedTtl !== undefined) {
        payload.ttl_seconds = parsedTtl;
      }

      const parsedMaxViews = parseOptionalField(maxViews);
      if (parsedMaxViews !== undefined) {
        payload.max_views = parsedMaxViews;
      }

      const res = await fetch("/api/pastes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as CreatePasteResponse & ErrorResponse;

      if (!res.ok) {
        setError(data.error || `Request failed with status ${res.status}`);
        return;
      }

      setCreatedUrl(data.url);
    } catch {
      setError("Network error while creating paste. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopy() {
    if (!createdUrl) return;
    try {
      await navigator.clipboard.writeText(createdUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy automatically. Please copy the link manually.");
    }
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Pastebin-Lite</h1>
        <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
          Create a shareable text paste with optional expiry time and view limit.
        </p>
      </header>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4 rounded-lg border border-stone-300 bg-white p-5 shadow-xs dark:border-stone-700 dark:bg-stone-900"
      >
        <div>
          <label
            htmlFor="content"
            className="mb-1.5 block text-sm font-medium"
          >
            Paste content
          </label>
          <textarea
            id="content"
            name="content"
            rows={10}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Write or paste your text here..."
            className="w-full rounded-md border border-stone-300 bg-stone-50 p-3 font-mono text-sm text-stone-900 outline-none focus:border-stone-500 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="ttl_seconds"
              className="mb-1.5 block text-sm font-medium"
            >
              TTL (seconds, optional)
            </label>
            <input
              id="ttl_seconds"
              name="ttl_seconds"
              type="number"
              min={1}
              step={1}
              value={ttlSeconds}
              onChange={(e) => setTtlSeconds(e.target.value)}
              placeholder="e.g. 60"
              className="w-full rounded-md border border-stone-300 bg-stone-50 px-3 py-2 text-sm text-stone-900 outline-none focus:border-stone-500 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100"
            />
          </div>

          <div>
            <label
              htmlFor="max_views"
              className="mb-1.5 block text-sm font-medium"
            >
              Max views (optional)
            </label>
            <input
              id="max_views"
              name="max_views"
              type="number"
              min={1}
              step={1}
              value={maxViews}
              onChange={(e) => setMaxViews(e.target.value)}
              placeholder="e.g. 5"
              className="w-full rounded-md border border-stone-300 bg-stone-50 px-3 py-2 text-sm text-stone-900 outline-none focus:border-stone-500 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100"
            />
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300"
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-md bg-stone-900 px-4 py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto dark:bg-stone-100 dark:text-stone-900"
        >
          {submitting ? "Creating..." : "Create"}
        </button>
      </form>

      {createdUrl && (
        <section
          aria-live="polite"
          className="mt-5 rounded-lg border border-emerald-300 bg-emerald-50 p-4 dark:border-emerald-800 dark:bg-emerald-950/40"
        >
          <p className="mb-2 text-sm font-medium text-emerald-900 dark:text-emerald-200">
            Paste created! Share this link:
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <a
              href={createdUrl}
              className="break-all font-mono text-sm text-emerald-800 underline hover:opacity-80 dark:text-emerald-300"
            >
              {createdUrl}
            </a>
            <button
              type="button"
              onClick={handleCopy}
              className="shrink-0 rounded-md border border-emerald-600 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500 dark:bg-stone-900 dark:text-emerald-200 dark:hover:bg-emerald-900/50"
            >
              {copied ? "Copied!" : "Copy"}
            </button>
          </div>
        </section>
      )}
    </main>
  );
}
