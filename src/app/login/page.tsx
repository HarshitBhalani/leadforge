"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { button, card, input } from "@/components/ui";

export default function LoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<"password" | "totp">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [trust, setTrust] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submitPassword(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { data, error } = await authClient.signIn.email({ email, password });
    setBusy(false);
    if (error) return setError(error.message ?? "Sign-in failed.");
    if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) return setStep("totp");
    router.replace("/"); // no 2FA yet -> the app sends the user to /setup-2fa
  }

  async function submitCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await authClient.twoFactor.verifyTotp({ code: code.trim(), trustDevice: trust });
    setBusy(false);
    if (error) return setError(error.message ?? "Invalid code.");
    router.replace("/");
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className={`${card} w-full max-w-sm`}>
        <h1 className="mb-1 text-xl font-semibold">LeadForge</h1>
        <p className="mb-5 text-sm text-zinc-500">{step === "password" ? "Sign in to continue." : "Enter the 6-digit code from your authenticator app."}</p>

        {step === "password" ? (
          <form onSubmit={submitPassword} className="space-y-3">
            <input className={input} type="email" autoComplete="username" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <input className={input} type="password" autoComplete="current-password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <button className={`${button} w-full`} disabled={busy}>{busy ? "Signing in..." : "Sign in"}</button>
          </form>
        ) : (
          <form onSubmit={submitCode} className="space-y-3">
            <input className={input} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" value={code} onChange={(e) => setCode(e.target.value)} required autoFocus />
            <label className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
              <input type="checkbox" checked={trust} onChange={(e) => setTrust(e.target.checked)} />
              Trust this device for 30 days
            </label>
            <button className={`${button} w-full`} disabled={busy}>{busy ? "Checking..." : "Verify"}</button>
          </form>
        )}
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      </div>
    </main>
  );
}
