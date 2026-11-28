"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { authClient } from "@/lib/auth-client";
import { button, card, input } from "@/components/ui";

export function Setup2fa() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function start(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { data, error } = await authClient.twoFactor.enable({ password, method: "totp" });
    setBusy(false);
    if (error || !data || data.method !== "totp") return setError(error?.message ?? "Could not start 2FA setup.");
    setQr(await QRCode.toDataURL(data.totpURI, { margin: 1, width: 200 }));
    setSecret(new URL(data.totpURI).searchParams.get("secret"));
    setBackupCodes(data.backupCodes);
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await authClient.twoFactor.verifyTotp({ code: code.trim() });
    setBusy(false);
    if (error) return setError(error.message ?? "Invalid code.");
    router.replace("/");
    router.refresh();
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className={`${card} w-full max-w-md`}>
        <h1 className="mb-1 text-xl font-semibold">Set up two-factor login</h1>
        <p className="mb-5 text-sm text-zinc-500">Required for every account. Use any authenticator app (Aegis, 2FAS, Google Authenticator...).</p>

        {!qr ? (
          <form onSubmit={start} className="space-y-3">
            <input className={input} type="password" autoComplete="current-password" placeholder="Confirm your password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <button className={`${button} w-full`} disabled={busy}>{busy ? "Starting..." : "Continue"}</button>
          </form>
        ) : (
          <form onSubmit={verify} className="space-y-4">
            <div className="flex justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr} alt="2FA QR code" width={200} height={200} className="rounded-lg bg-white p-2" />
            </div>
            {secret && <p className="break-all text-center font-mono text-xs text-zinc-500">Manual key: {secret}</p>}
            <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
              <p className="mb-2 font-medium">Save these backup codes somewhere safe (each works once):</p>
              <p className="font-mono text-xs leading-6">{backupCodes.join("  ")}</p>
            </div>
            <input className={input} inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code from the app" value={code} onChange={(e) => setCode(e.target.value)} required />
            <button className={`${button} w-full`} disabled={busy}>{busy ? "Verifying..." : "Verify and finish"}</button>
          </form>
        )}
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      </div>
    </main>
  );
}
