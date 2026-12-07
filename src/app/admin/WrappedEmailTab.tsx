"use client";

import { useEffect, useState } from "react";

import { colors, type Theme } from "./theme";

const TEST_EMAIL_KEY = "admin.wrappedTestEmail";

interface Preview {
  year: number;
  subject: string;
  photos: number;
  locations: number;
  html: string;
  live: boolean;
}

/**
 * The year's Wrapped email: a preview, a test copy to one address, then the send to every
 * subscriber. The test address is remembered in this browser only.
 */
export default function WrappedEmailTab({ theme }: { theme: Theme }) {
  const c = colors(theme);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [testEmail, setTestEmail] = useState(() => {
    try {
      return localStorage.getItem(TEST_EMAIL_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [testSent, setTestSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/wrapped-email")
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (res.ok) setPreview(data);
        else setStatus(`Error: ${data.error || `HTTP ${res.status}`}`);
      })
      .catch((err) => !cancelled && setStatus(`Error: ${String(err)}`));
    return () => {
      cancelled = true;
    };
  }, []);

  const send = async (body: object, working: string) => {
    setBusy(true);
    setStatus(working);
    try {
      const res = await fetch("/api/admin/wrapped-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      return data;
    } catch (err: unknown) {
      setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async () => {
    try {
      localStorage.setItem(TEST_EMAIL_KEY, testEmail.trim());
    } catch {}
    const data = await send({ to: "test", email: testEmail }, "Sending a test…");
    if (data) {
      setTestSent(true);
      setStatus(`Test sent to ${data.to}. Check it in your inbox before sending to everyone.`);
    }
  };

  const sendEveryone = async () => {
    if (!preview) return;
    const typed = window.prompt(
      `This emails every subscriber now and can't be undone.\n\nType ${preview.year} to send "${preview.subject}" to everyone.`,
    );
    if (typed === null) return;
    const data = await send({ to: "everyone", confirm: typed }, "Sending to everyone…");
    if (data) setStatus("Sent to every subscriber. It shows under Broadcasts in Resend.");
  };

  const button = (disabled: boolean, primary: boolean) => ({
    padding: "10px 20px",
    background: primary ? c.btn : "transparent",
    color: primary ? c.btnText : c.text,
    border: primary ? "none" : `1px solid ${c.text}`,
    borderRadius: 0,
    fontSize: 14,
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.5 : 1,
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, alignItems: "flex-start", maxWidth: 720 }}>
      <p style={{ margin: 0, fontSize: 14, color: c.muted, lineHeight: 1.5 }}>
        A one-off email about {preview ? preview.year : "the year"}&apos;s Wrapped, in the digest&apos;s design,
        with the live counts. Send yourself a test first; sending to everyone goes to every confirmed
        subscriber at once. The photos and words are set in <code>src/lib/wrapped.ts</code> (<code>email</code>).
      </p>

      {preview && (
        <p style={{ margin: 0, fontSize: 14, color: c.text }}>
          <strong>{preview.subject}</strong> · {preview.photos} photographs · {preview.locations} locations
        </p>
      )}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <input
          type="email"
          placeholder="you@example.com"
          aria-label="Send a test to"
          value={testEmail}
          onChange={(e) => setTestEmail(e.target.value)}
          style={{ padding: "9px 10px", fontSize: 14, minWidth: 260, background: c.input, color: c.text, border: `1px solid ${c.inputBorder}`, borderRadius: 0 }}
        />
        <button type="button" onClick={sendTest} disabled={busy || !preview || !testEmail.trim()} style={button(busy || !preview || !testEmail.trim(), false)}>
          Send me a test
        </button>
      </div>

      <button
        type="button"
        onClick={sendEveryone}
        disabled={busy || !preview || !testSent || !preview.live}
        style={button(busy || !preview || !testSent || !preview.live, true)}
      >
        Send to everyone
      </button>
      {preview && !preview.live && (
        <p style={{ margin: 0, fontSize: 12, color: c.muted }}>
          This is a preview deployment: test here, then send to everyone from vedant.photos/admin.
        </p>
      )}
      {preview?.live && !testSent && (
        <p style={{ margin: 0, fontSize: 12, color: c.muted }}>Send a test first to unlock this.</p>
      )}

      {status && (
        <p role="status" style={{ margin: 0, fontSize: 13, color: status.startsWith("Error") ? c.danger : c.muted }}>
          {status}
        </p>
      )}

      {preview && (
        <iframe
          title="Email preview"
          srcDoc={preview.html}
          style={{ width: "100%", maxWidth: 640, height: 1800, border: `1px solid ${c.border}`, background: "#fff" }}
        />
      )}
    </div>
  );
}
