"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { errorLine, postJson } from "@/lib/api";
import { setTabToken } from "@/lib/tab-session";
import { useSession } from "@/components/session-provider";
import { Notice } from "@/components/ui";
import { isRecord, type User } from "@/lib/types";

export default function SignInPage() {
  const router = useRouter();
  const { refresh } = useSession();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const signedIn = await postJson<unknown>("/api/v1/auth/login", {
        username,
        password,
      });
      if (isRecord(signedIn) && typeof signedIn.token === "string") {
        setTabToken(signedIn.token);
      }
      const me: User | null = await refresh();
      if (!me) {
        setError("Signed in, but this tab could not read the session. Try again.");
        return;
      }
      router.replace(me.role === "admin" ? "/ops" : "/home");
    } catch (caught) {
      setError(errorLine(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="page-enter mx-auto grid w-full max-w-6xl gap-8 px-6 py-8 lg:grid-cols-[minmax(0,1fr)_420px] lg:items-center lg:gap-16 lg:py-16">
      <section>
        <p className="font-mono text-[11px] text-fog-400">PayNet</p>
        <h1 className="mt-3 font-serif text-[44px] font-medium leading-[1.05] tracking-[-0.015em] sm:text-[56px]">
          Sign in
        </h1>
        <p className="mt-4 max-w-md text-[15px] leading-7 text-fog-300">
          Use your username and password. Each browser tab can stay signed in as a different person.
        </p>
      </section>

      <section className="rounded-[16px] border border-fog-100/10 bg-graphite-900 p-6">
        <h2 className="text-[18px] font-medium">Your account</h2>
        <form onSubmit={submit} className="mt-6 space-y-5">
          <div>
            <label htmlFor="username" className="block text-[12px] text-fog-300">
              Username
            </label>
            <input
              id="username"
              name="username"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
              className="mt-2 h-12 w-full rounded-[10px] border border-fog-100/10 bg-graphite-950 px-3 font-mono text-[13px] text-fog-100 outline-none focus:border-fog-200"
            />
          </div>
          <div>
            <label htmlFor="password" className="block text-[12px] text-fog-300">
              Password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              className="mt-2 h-12 w-full rounded-[10px] border border-fog-100/10 bg-graphite-950 px-3 font-mono text-[13px] text-fog-100 outline-none focus:border-fog-200"
            />
          </div>
          {error ? (
            <Notice tone="error" role="alert">
              {error}
            </Notice>
          ) : null}
          <button
            type="submit"
            disabled={pending || username.trim().length === 0 || password.length === 0}
            className="h-12 w-full rounded-[10px] bg-stamp px-4 text-[14px] font-medium text-paper-50 transition-colors hover:bg-stamp-deep disabled:cursor-not-allowed disabled:opacity-60"
          >
            {pending ? "Signing in" : "Sign in"}
          </button>
        </form>
      </section>
    </div>
  );
}
