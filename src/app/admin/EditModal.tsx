"use client";

import { useState, useEffect, useCallback } from "react";
import { colors, fieldStyles, type Theme } from "./theme";
import { Hint, Kbd, useModKey } from "./Kbd";
import LocationSection from "./LocationSection";
import { photoAlt } from "@/lib/alt";
import { exposureLine, formatShutter, parseShutter } from "@/lib/camera";
import { formatCoord, parseLat, parseLon } from "@/lib/gps";

export interface AdminPhoto {
  id: string;
  friendly_name: string;
  caption: string | null;
  alt_text: string | null;
  status: string;
  thumb_url: string;
  date: string | null;
  created_at: string | null;
  lat: number | null;
  lon: number | null;
  camera: string | null;
  lens: string | null;
  focal_length_mm: number | null;
  f_number: number | null;
  exposure_s: number | null;
  iso: number | null;
}

interface EditModalProps {
  photo: AdminPhoto;
  theme: Theme;
  onClose: () => void;
  onSaved: (updated: AdminPhoto) => void;
  // A rotate moves the photo's files to new keys; the parent must learn the new ones.
  onRotated: (files: Pick<AdminPhoto, "thumb_url">) => void;
  onDelete: () => void;
}

export default function EditModal({ photo, theme, onClose, onSaved, onRotated, onDelete }: EditModalProps) {
  const c = colors(theme);
  const mod = useModKey();
  const [name, setName] = useState(photo.friendly_name);
  const [caption, setCaption] = useState(photo.caption ?? "");
  const [altText, setAltText] = useState(photo.alt_text ?? "");
  const savedLat = photo.lat != null ? formatCoord(photo.lat) : "";
  const savedLon = photo.lon != null ? formatCoord(photo.lon) : "";
  const [lat, setLat] = useState(savedLat);
  const [lon, setLon] = useState(savedLon);
  const [date, setDate] = useState(
    photo.date ? new Date(photo.date).toISOString().slice(0, 16) : ""
  );
  const [saving, setSaving] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [thumbUrl, setThumbUrl] = useState(photo.thumb_url);

  // A fresh share card under a new URL, for when something on it changed outside this form
  // (a renamed place, say). Saving a field that's on the card already does this.
  const rebuildCard = async () => {
    setRebuilding(true);
    setStatusMsg("Rebuilding the share card…");
    try {
      const res = await fetch("/api/admin/share-cards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: photo.id }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
      setStatusMsg("Share card rebuilt. The new one is ready in a few seconds, under a new link.");
    } catch (err: unknown) {
      setStatusMsg(`Error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setRebuilding(false);
    }
  };
  // Camera details, as typed (numbers are checked on save).
  const [cameraName, setCameraName] = useState(photo.camera ?? "");
  const [lens, setLens] = useState(photo.lens ?? "");
  const [focal, setFocal] = useState(photo.focal_length_mm != null ? String(photo.focal_length_mm) : "");
  const [fNumber, setFNumber] = useState(photo.f_number != null ? String(photo.f_number) : "");
  const [shutter, setShutter] = useState(photo.exposure_s != null ? formatShutter(photo.exposure_s).replace(/ s$/, "") : "");
  const [iso, setIso] = useState(photo.iso != null ? String(photo.iso) : "");

  const { input: inputStyle, label: labelStyle } = fieldStyles(c);

  const latNum = parseLat(lat);
  const lonNum = parseLon(lon);
  // Half a coordinate can't be plotted, so treat it as unsaveable.
  const coordsInvalid =
    (lat.trim() !== "" && latNum === null) ||
    (lon.trim() !== "" && lonNum === null) ||
    (latNum === null) !== (lonNum === null);

  const positive = (t: string) => {
    if (!t.trim()) return null;
    const n = Number(t.trim().replace(/^f\//i, "").replace(/\s*mm$/i, ""));
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  const focalNum = positive(focal);
  const fNum = positive(fNumber);
  const isoNum = positive(iso);
  const shutterNum = parseShutter(shutter);
  const cameraInvalid = [focalNum, fNum, isoNum, shutterNum].includes(undefined);

  const handleSave = useCallback(async (publish = false) => {
    if (cameraInvalid) {
      setStatusMsg("Error: focal length, aperture, shutter and ISO must be numbers (shutter like 1/250), or empty.");
      return;
    }
    if (coordsInvalid) {
      setStatusMsg(
        "Error: enter a valid latitude and longitude, or clear both.",
      );
      return;
    }
    setSaving(true);
    setStatusMsg("");
    try {
      const body: Record<string, unknown> = {
        friendly_name: name.trim(),
        caption: caption || null,
        alt_text: altText.trim() || null,
        lat: latNum,
        lon: lonNum,
        date: date || null,
        camera: cameraName.trim() || null,
        lens: lens.trim() || null,
        focal_length_mm: focalNum ?? null,
        f_number: fNum ?? null,
        exposure_s: shutterNum ?? null,
        iso: isoNum != null ? Math.round(isoNum) : null,
      };
      const res = await fetch(`/api/admin/photos/${photo.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Save failed");
      }
      // Published only after the save, so it goes out with what's in the form.
      let published: Partial<AdminPhoto> = {};
      if (publish) {
        const out = await fetch(`/api/admin/photos/${photo.id}/publish`, { method: "POST" });
        if (!out.ok) throw new Error((await out.json().catch(() => ({}))).error || "Publish failed");
        published = { status: "published", created_at: (await out.json()).created_at };
      }
      onSaved({
        ...photo,
        ...published,
        friendly_name: name.trim(),
        caption: caption || null,
        alt_text: altText.trim() || null,
        lat: latNum,
        lon: lonNum,
        date: date || null,
        camera: (body.camera as string | null) ?? null,
        lens: (body.lens as string | null) ?? null,
        focal_length_mm: (body.focal_length_mm as number | null) ?? null,
        f_number: (body.f_number as number | null) ?? null,
        exposure_s: (body.exposure_s as number | null) ?? null,
        iso: (body.iso as number | null) ?? null,
      });
      onClose();
    } catch (err: unknown) {
      setStatusMsg(`Error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSaving(false);
    }
  }, [name, altText, caption, coordsInvalid, date, latNum, lonNum, onClose, onSaved, photo, cameraInvalid, cameraName, lens, focalNum, fNum, shutterNum, isoNum]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [handleSave, onClose]);

  const handleRotate = async (degrees: number) => {
    setRotating(true);
    setStatusMsg("");
    try {
      const res = await fetch(`/api/admin/photos/${photo.id}/rotate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ degrees }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Rotation failed");
      }
      // The rotated files live under new keys, so the returned URL is already cache-safe.
      const rotated = await res.json();
      setThumbUrl(rotated.thumb_url);
      onRotated({ thumb_url: rotated.thumb_url });
      setStatusMsg("Rotated successfully.");
    } catch (err: unknown) {
      setStatusMsg(`Error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setRotating(false);
    }
  };

  const exposure = exposureLine({
    focal_length_mm: focalNum ?? null,
    f_number: fNum ?? null,
    exposure_s: shutterNum ?? null,
    iso: isoNum ?? null,
  });
  const cameraSummary = [cameraName.trim(), exposure].filter(Boolean).join(" · ") || "None";

  const secondaryBtn: React.CSSProperties = {
    padding: "9px",
    background: "none",
    color: c.text,
    border: `1px solid ${c.inputBorder}`,
    borderRadius: 0,
    fontSize: 14,
    cursor: "pointer",
  };

  return (
    <div className="admin-modal" onClick={onClose} style={{ background: c.overlay }}>
      <div
        className="admin-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-title"
        onClick={(e) => e.stopPropagation()}
        style={{ background: c.modalBg }}
      >
        <div className="admin-sheet-head">
          <h2 id="edit-title" style={{ fontSize: 16, fontWeight: 600, margin: 0, color: c.text, overflowWrap: "anywhere" }}>
            {photo.friendly_name}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="admin-icon-btn"
            style={{ color: c.muted, fontSize: 22 }}
          >
            ×
          </button>
        </div>

        <div className="admin-sheet-body">
          <div style={{ position: "relative", marginBottom: 16 }}>
            <img
              src={thumbUrl}
              alt={photoAlt({ alt_text: altText, caption, date })}
              style={{ width: "100%", display: "block", objectFit: "cover", maxHeight: 220, opacity: rotating ? 0.5 : 1 }}
            />
            {/* Rotation, over the corner of the photo it turns. */}
            <div className="admin-rotate" role="group" aria-label="Rotate">
              {[
                { label: "↺", title: "Rotate 90° counter-clockwise", deg: 270 },
                { label: "↻", title: "Rotate 90° clockwise", deg: 90 },
                { label: "180°", title: "Rotate 180°", deg: 180 },
              ].map(({ label, title, deg }) => (
                <button
                  key={deg}
                  type="button"
                  onClick={() => handleRotate(deg)}
                  disabled={rotating}
                  title={title}
                  aria-label={title}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <label style={labelStyle} htmlFor="edit-name">
            Name
          </label>
          <input
            id="edit-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            style={{ ...inputStyle, marginBottom: 4 }}
          />
          <div style={{ fontSize: 11, color: c.muted, marginBottom: 16 }}>
            {photo.status === "published"
              ? `The photo's link, /p/${name.trim()}. Old links will redirect.`
              : `The photo's link, /p/${name.trim()}.`}
          </div>

          <label style={labelStyle} htmlFor="edit-caption">
            Caption
          </label>
          <textarea
            id="edit-caption"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Optional caption"
            rows={3}
            style={{ ...inputStyle, marginBottom: 16, resize: "vertical" }}
          />

          <label style={labelStyle} htmlFor="edit-alt-text">
            Alt text
          </label>
          <textarea
            id="edit-alt-text"
            value={altText}
            onChange={(e) => setAltText(e.target.value)}
            placeholder={caption ? `Falls back to caption: “${caption}”` : "Describe what's in the photo"}
            rows={2}
            style={{ ...inputStyle, marginBottom: 4, resize: "vertical" }}
          />
          <div style={{ fontSize: 11, color: c.muted, marginBottom: 16 }}>
            {altText.trim() || caption
              ? "Read by screen readers and search engines."
              : "Missing — screen readers will only hear the date."}
          </div>

          <label style={labelStyle} htmlFor="edit-date">
            Date &amp; Time
          </label>
          <input
            id="edit-date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            type="datetime-local"
            style={{ ...inputStyle, marginBottom: 20 }}
          />

          <LocationSection
            theme={theme}
            lat={lat}
            lon={lon}
            onChange={(nextLat, nextLon) => {
              setLat(nextLat);
              setLon(nextLon);
            }}
            badge={
              lat !== savedLat || lon !== savedLon
                ? "Edited — not saved yet"
                : savedLat !== ""
                  ? "Saved location"
                  : null
            }
            revert={
              savedLat !== "" && (lat !== savedLat || lon !== savedLon)
                ? {
                    label: "Revert",
                    title: `Back to the saved coordinates (${savedLat}, ${savedLon})`,
                    onRevert: () => {
                      setLat(savedLat);
                      setLon(savedLon);
                    },
                  }
                : null
            }
            height={200}
          />

          {/* From the file at upload; shown on the photo page as Camera and Exposure rows.
              Rarely edited, so folded away. */}
          <details className="admin-details">
            <summary>
              <span style={{ fontWeight: 500 }}>Camera &amp; exposure</span>
              <span className="admin-details-sum" style={{ color: c.muted }}>
                {cameraSummary}
              </span>
            </summary>
            <div style={{ paddingTop: 12 }}>
              <label style={labelStyle} htmlFor="edit-camera">
                Camera
              </label>
              <input
                id="edit-camera"
                value={cameraName}
                onChange={(e) => setCameraName(e.target.value)}
                placeholder="e.g. Sony α7C II"
                style={{ ...inputStyle, marginBottom: 12 }}
              />
              <label style={labelStyle} htmlFor="edit-lens">
                Lens
              </label>
              <input
                id="edit-lens"
                value={lens}
                onChange={(e) => setLens(e.target.value)}
                placeholder="e.g. FE 40mm F2.5 G"
                style={{ ...inputStyle, marginBottom: 12 }}
              />
              <div className="admin-exposure-grid">
                {[
                  { id: "edit-focal", label: "Focal (mm)", value: focal, set: setFocal, bad: focalNum === undefined, hint: "40" },
                  { id: "edit-fnumber", label: "Aperture (f/)", value: fNumber, set: setFNumber, bad: fNum === undefined, hint: "2.8" },
                  { id: "edit-shutter", label: "Shutter (s)", value: shutter, set: setShutter, bad: shutterNum === undefined, hint: "1/250" },
                  { id: "edit-iso", label: "ISO", value: iso, set: setIso, bad: isoNum === undefined, hint: "100" },
                ].map((f) => (
                  <div key={f.id}>
                    <label style={{ ...labelStyle, fontSize: 12 }} htmlFor={f.id}>
                      {f.label}
                    </label>
                    <input
                      id={f.id}
                      value={f.value}
                      onChange={(e) => f.set(e.target.value)}
                      placeholder={f.hint}
                      inputMode="decimal"
                      aria-invalid={f.bad || undefined}
                      style={{ ...inputStyle, borderColor: f.bad ? c.danger : c.inputBorder }}
                    />
                  </div>
                ))}
              </div>
            </div>
          </details>

          {/* Less common actions, out of the way of the form. */}
          <div className="admin-sheet-more">
            {photo.status === "published" && (
              <button type="button" className="text-btn ul" onClick={rebuildCard} disabled={rebuilding}>
                {rebuilding ? "Rebuilding share card…" : "Rebuild share card"}
              </button>
            )}
            <button type="button" className="text-btn ul" onClick={onDelete} style={{ color: c.danger }}>
              Delete photo
            </button>
          </div>
        </div>

        <div className="admin-sheet-foot">
          {statusMsg && (
            <p role="status" style={{ fontSize: 13, color: statusMsg.startsWith("Error") ? c.danger : c.muted, margin: "0 0 10px" }}>
              {statusMsg}
            </p>
          )}
          <div style={{ display: "flex", gap: 10 }}>
            <button type="button" onClick={onClose} style={{ ...secondaryBtn, flex: 1 }}>
              Cancel
            </button>
            <button
              type="button"
              onClick={() => handleSave()}
              disabled={saving}
              style={{
                flex: 2,
                padding: "9px",
                background: c.btn,
                color: c.btnText,
                border: "none",
                borderRadius: 0,
                fontSize: 14,
                cursor: saving ? "not-allowed" : "pointer",
                opacity: saving ? 0.5 : 1,
              }}
            >
              {saving ? "Saving…" : photo.status === "published" ? "Save" : "Save draft"}
            </button>
            {photo.status !== "published" && (
              <button
                type="button"
                onClick={() => {
                  // No pin means it never shows on the map: worth a second look.
                  if ((latNum === null || lonNum === null) && !window.confirm("Publish without a location?")) return;
                  handleSave(true);
                }}
                disabled={saving}
                style={{ ...secondaryBtn, flex: 2 }}
              >
                Publish
              </button>
            )}
          </div>
          <Hint theme={theme} keyboard style={{ marginTop: 8, justifyContent: "center" }}>
            <Kbd theme={theme}>{mod}</Kbd>
            <Kbd theme={theme}>↵</Kbd>
            <span>save</span>
            <span style={{ opacity: 0.5 }}>·</span>
            <Kbd theme={theme}>Esc</Kbd>
            <span>close</span>
          </Hint>
        </div>
      </div>
    </div>
  );
}
