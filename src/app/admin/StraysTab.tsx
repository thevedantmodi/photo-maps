"use client";

import { useEffect, useState } from "react";

import { colors, type Theme } from "./theme";
import type { Stray } from "@/lib/strays";

/** Originals left behind by uploads that never finished. */
export default function StraysTab({ theme }: { theme: Theme }) {
  const c = colors(theme);
  const [strays, setStrays] = useState<Stray[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/strays")
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: Stray[] = await res.json();
        if (!cancelled) setStrays(data);
      })
      .catch((e) => !cancelled && setError(`Couldn't list them: ${e.message}`));
    return () => {
      cancelled = true;
    };
  }, []);

  const remove = async (key: string) => {
    if (!window.confirm(`Delete ${key}? This can't be undone.`)) return;
    const res = await fetch("/api/admin/strays", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key }),
    });
    if (!res.ok) return setError(`Couldn't delete ${key} (HTTP ${res.status}).`);
    setError("");
    setStrays((prev) => prev?.filter((s) => s.key !== key) ?? null);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, fontSize: 14 }}>
      <p style={{ margin: 0, color: c.muted, lineHeight: 1.5, maxWidth: 720 }}>
        Originals that were uploaded but never finished processing. They still carry their
        location. Uploads from the last hour are left out.
      </p>
      {strays?.length === 0 && <p style={{ margin: 0, color: c.text }}>Nothing left behind.</p>}
      {strays?.map((s) => (
        <div key={s.key} style={{ display: "flex", gap: 12, justifyContent: "space-between", alignItems: "center", color: c.text }}>
          <span style={{ overflowWrap: "anywhere" }}>
            {s.key}
            <span style={{ color: c.muted }}>
              {" "}
              · {(s.size / 1024 / 1024).toFixed(1)} MB · {new Date(s.last_modified).toLocaleString()}
            </span>
          </span>
          <button type="button" className="text-btn ul" onClick={() => remove(s.key)} style={{ color: c.danger }}>
            Delete
          </button>
        </div>
      ))}
      {error && (
        <p role="alert" style={{ margin: 0, color: c.danger }}>
          {error}
        </p>
      )}
    </div>
  );
}
