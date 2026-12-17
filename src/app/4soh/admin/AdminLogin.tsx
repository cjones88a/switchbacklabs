"use client";

import { useState, type FormEvent } from "react";

export function AdminLogin({ configured }: { configured: boolean }) {
  const [secret, setSecret] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (!configured) {
    return (
      <main className="mx-auto max-w-lg px-6 py-16">
        <h1 className="font-serif text-4xl font-light text-gray-900">4SOH admin</h1>
        <p className="mt-4 text-sm leading-relaxed text-gray-700">
          Admin login is turned off until <span className="font-medium">FOUR_SOH_ADMIN_SECRET</span> is set. The leaderboard is not open for edits.
        </p>
      </main>
    );
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/4soh/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret }),
      });
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      if (!res.ok) {
        setError(body?.message || "Login failed.");
        setPending(false);
        return;
      }
      setSecret("");
      window.location.assign("/4soh/admin");
    } catch {
      setError("Login failed.");
      setPending(false);
    }
  }

  return (
    <main className="mx-auto max-w-lg px-6 py-16">
      <h1 className="font-serif text-4xl font-light text-gray-900">4SOH admin</h1>
      <p className="mt-3 text-sm text-gray-600">This sign-in lasts 12 hours on this browser.</p>
      <form onSubmit={onSubmit} className="mt-6 space-y-3">
        <label className="block text-sm">
          <span className="mb-1 block text-gray-700">Password</span>
          <input
            type="password"
            value={secret}
            onChange={(event) => setSecret(event.target.value)}
            autoComplete="current-password"
            className="h-11 w-full rounded-md border border-gray-300 px-3"
          />
        </label>
        {error ? <p className="text-sm text-gray-800">{error}</p> : null}
        <button type="submit" disabled={pending || secret.length === 0} className="h-11 rounded-md bg-gray-900 px-4 text-sm font-medium text-white disabled:bg-gray-300">
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}
