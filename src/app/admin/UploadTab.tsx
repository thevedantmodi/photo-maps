"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { colors, fieldStyles, type Theme } from "./theme";
import { Hint, Kbd, useModKey } from "./Kbd";
import LocationSection from "./LocationSection";
import {
  EXIF_PARSE_OPTIONS,
  exifDateInputValue,
  extractExifDate,
  extractGps,
  formatCoord,
  parseLat,
  parseLon,
} from "@/lib/gps";
import {
  contentTypeFor,
  PROTOCOL_VERSION,
  SLUG_RE,
  slugify,
  type CheckRequest,
  type CheckResponse,
  type CheckResult,
  type PrepareRequest,
  type PrepareResponse,
  type ProcessRequest,
  type ProcessResponse,
} from "@/lib/uploadContract";
import { titleSlug } from "@/lib/uploadRules";

// What to do with a file, as the protocol's two "may I" fields put it.
type Choice = Pick<PrepareRequest, "friendly_name" | "if_exists" | "if_same_shot">;

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.message || `HTTP ${res.status}`);
  return data as T;
}

export default function UploadTab({ theme }: { theme: Theme }) {
  const c = colors(theme);
  const mod = useModKey();
  const [file, setFile] = useState<File | null>(null);
  const [friendlyName, setFriendlyName] = useState("");
  const [caption, setCaption] = useState("");
  const [altText, setAltText] = useState("");
  const [lat, setLat] = useState("");
  const [lon, setLon] = useState("");
  // The coordinates the picked file arrived with. Kept for the whole upload so
  // a stray click on the map can be undone, and so clearing the boxes reads as
  // "no location" rather than "the client failed to parse EXIF".
  const [exifCoords, setExifCoords] = useState<{
    lat: string;
    lon: string;
  } | null>(null);
  const [gpsSource, setGpsSource] = useState<"exif" | "manual" | null>(null);
  // Manual date, only sent when the photo has none. EXIF always wins on the
  // server, so when the file has a date the field just shows it.
  const [date, setDate] = useState("");
  const [exifDate, setExifDate] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  // Set when the file is already posted, or its name taken: nothing is sent until answered.
  const [conflict, setConflict] = useState<CheckResult | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = (f: File) => {
    setConflict(null);
    setStatusMsg("");
    setFile(f);
    setFriendlyName(slugify(f.name));
    setLat("");
    setLon("");
    setExifCoords(null);
    setGpsSource(null);
    setDate("");
    setExifDate(null);
    // Read the photo's own GPS with the same rules the processor uses, so the
    // map opens on the existing location when the file has one. exifr is
    // imported lazily to keep it out of the initial admin bundle.
    import("exifr")
      .then(({ default: exifr }) => exifr.parse(f, EXIF_PARSE_OPTIONS))
      .then((data) => {
        const exif = data as Record<string, unknown> | null;
        // A title beats the filename, but not a slug typed while the file was being read.
        const titled = titleSlug(exif);
        if (titled) setFriendlyName((name) => (name === slugify(f.name) ? titled : name));
        const taken = extractExifDate(exif);
        if (taken) setExifDate(exifDateInputValue(taken));
        const gps = extractGps(exif);
        if (!gps) return;
        const coords = {
          lat: formatCoord(gps.latitude),
          lon: formatCoord(gps.longitude),
        };
        setLat(coords.lat);
        setLon(coords.lon);
        setExifCoords(coords);
        setGpsSource("exif");
      })
      .catch((e) => console.warn("[exif] could not read metadata", e));
  };

  const handleLocationChange = (nextLat: string, nextLon: string) => {
    setLat(nextLat);
    setLon(nextLon);
    const backToExif =
      exifCoords != null &&
      nextLat === exifCoords.lat &&
      nextLon === exifCoords.lon;
    setGpsSource(
      backToExif ? "exif" : nextLat === "" && nextLon === "" ? null : "manual",
    );
  };

  const revertToExif = () => {
    if (!exifCoords) return;
    setLat(exifCoords.lat);
    setLon(exifCoords.lon);
    setGpsSource("exif");
  };

  const handleUpload = useCallback(async (choice?: Choice) => {
    if (!file || !friendlyName || uploading) return;
    const contentType = contentTypeFor(file.name);
    if (!contentType) return setStatusMsg("Error: only JPEG, PNG and HEIC can be uploaded.");
    if (!SLUG_RE.test(friendlyName)) {
      return setStatusMsg("Error: the slug can use lowercase letters, numbers and single hyphens.");
    }
    setUploading(true);
    setConflict(null);
    setProgress(10);
    try {
      if (!choice) {
        setStatusMsg("Checking…");
        const { files } = await postJson<CheckResponse>("/api/upload/check", {
          protocol_version: PROTOCOL_VERSION,
          files: [{ friendly_name: friendlyName, original_name: file.name }],
        } satisfies CheckRequest);
        if (files[0].result !== "new") {
          setConflict(files[0]);
          setStatusMsg("");
          return;
        }
        choice = { friendly_name: friendlyName, if_exists: "fail", if_same_shot: "fail" };
      }
      const replacing = choice.if_exists === "replace";

      setStatusMsg("Getting upload URL…");
      const { upload_url, key } = await postJson<PrepareResponse>("/api/upload", {
        protocol_version: PROTOCOL_VERSION,
        ...choice,
        original_name: file.name,
        content_type: contentType,
        size: file.size,
      } satisfies PrepareRequest);

      setStatusMsg("Uploading to R2…");
      setProgress(35);
      const putRes = await fetch(upload_url, {
        method: "PUT",
        body: file,
        headers: { "Content-Type": contentType },
      });
      if (!putRes.ok) throw new Error("R2 upload failed");

      setStatusMsg("Processing image…");
      setProgress(70);
      // Replacing keeps the pin on the site unless one was set by hand just now: the
      // file's own coordinates mustn't overwrite a corrected location.
      const keepPin = replacing && gpsSource === "exif";
      const latNum = keepPin ? null : parseLat(lat);
      const lonNum = keepPin ? null : parseLon(lon);
      const paired = latNum !== null && lonNum !== null;
      const done = await postJson<ProcessResponse>("/api/admin/process", {
        protocol_version: PROTOCOL_VERSION,
        ...choice,
        key,
        original_name: file.name,
        caption,
        alt_text: altText.trim() || null,
        lat: paired ? latNum : null,
        lon: paired ? lonNum : null,
        // The photo had GPS and the operator removed it: don't let the server put the
        // EXIF coordinates back.
        gps_cleared: !keepPin && exifCoords !== null && !paired,
        date: exifDate ? null : date || null,
        publish: true,
      } satisfies ProcessRequest);

      setProgress(100);
      setStatusMsg(
        done.status === "published"
          ? replacing
            ? "Done! Picture replaced."
            : "Done! Photo published."
          : "Done! Picture replaced; it's still a draft.",
      );
      setFile(null);
      setFriendlyName("");
      setCaption("");
      setAltText("");
      setLat("");
      setLon("");
      setExifCoords(null);
      setGpsSource(null);
      setDate("");
      setExifDate(null);
      if (inputRef.current) inputRef.current.value = "";
    } catch (err: unknown) {
      setStatusMsg(
        `Error: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setUploading(false);
    }
  }, [file, friendlyName, uploading, caption, altText, lat, lon, gpsSource, exifCoords, date, exifDate]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        if (!conflict) handleUpload();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [handleUpload, conflict]);

  const { input: inputStyle, label: labelStyle } = fieldStyles(c);

  return (
    <div>
      <div
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files[0];
          if (f) handleFile(f);
        }}
        style={{
          border: `2px dashed ${c.inputBorder}`,
          borderRadius: 0,
          padding: "36px 20px",
          textAlign: "center",
          cursor: "pointer",
          marginBottom: 20,
          background: file ? c.dropBgActive : c.dropBg,
          fontSize: 14,
          color: c.muted,
        }}
      >
        {file
          ? `${file.name} (${(file.size / 1024 / 1024).toFixed(1)} MB)`
          : "Drop photo here or click to select"}
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/heic,image/heif,.heic,.heif,.hif"
          style={{ display: "none" }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
          }}
        />
      </div>

      <label style={labelStyle}>
        Slug
      </label>
      <input
        value={friendlyName}
        onChange={(e) => {
          setFriendlyName(e.target.value);
          setConflict(null);
        }}
        placeholder="city-landmark"
        style={{ ...inputStyle, marginBottom: 16 }}
      />

      <label style={labelStyle}>
        Caption
      </label>
      <textarea
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        placeholder="Blank keeps what's posted, or reads the file's caption"
        rows={3}
        style={{ ...inputStyle, marginBottom: 16, resize: "vertical" }}
      />

      <label htmlFor="upload-alt-text" style={labelStyle}>
        Alt text
      </label>
      <textarea
        id="upload-alt-text"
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

      <div style={{ marginBottom: 8 }}>
        <LocationSection
          theme={theme}
          lat={lat}
          lon={lon}
          onChange={handleLocationChange}
          badge={
            gpsSource === "exif"
              ? "From photo EXIF"
              : gpsSource === "manual"
                ? "Set manually"
                : null
          }
          revert={
            exifCoords && (lat !== exifCoords.lat || lon !== exifCoords.lon)
              ? {
                  label: "Revert to EXIF",
                  title: `Back to the photo's own coordinates (${exifCoords.lat}, ${exifCoords.lon})`,
                  onRevert: revertToExif,
                }
              : null
          }
        />
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          marginBottom: 4,
        }}
      >
        <label
          style={{ fontSize: 13, fontWeight: 500, color: c.text }}
        >
          Date &amp; Time
        </label>
        {exifDate && (
          <span
            style={{
              fontSize: 11,
              padding: "2px 7px",
              borderRadius: 0,
              background: c.chipBg,
              color: c.chipText,
            }}
          >
            From photo EXIF
          </span>
        )}
      </div>
      <input
        value={exifDate ?? date}
        onChange={(e) => setDate(e.target.value)}
        disabled={exifDate !== null}
        title={
          exifDate
            ? "The photo's own date is used. Change it after upload from the Manage tab."
            : undefined
        }
        type="datetime-local"
        style={{
          ...inputStyle,
          marginBottom: 16,
          opacity: exifDate ? 0.6 : 1,
        }}
      />

      {conflict && (
        <div role="alert" style={{ border: `1px solid ${c.inputBorder}`, padding: 12, marginBottom: 12, fontSize: 13, color: c.text }}>
          <p style={{ margin: "0 0 10px" }}>
            {conflict.result === "same_shot" ? "This shot is already posted." : "That slug is used by another photo."}
          </p>
          {conflict.matches.map((m) => (
            <div key={m.friendly_name} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={m.thumb_url} alt="" width={48} height={48} style={{ objectFit: "cover" }} />
              <span style={{ flex: 1, overflowWrap: "anywhere" }}>
                {m.friendly_name}
                {m.status !== "published" && " (draft)"}
              </span>
              <button
                type="button"
                className="text-btn ul"
                onClick={() => handleUpload({ friendly_name: m.friendly_name, if_exists: "replace", if_same_shot: "allow" })}
              >
                Replace
              </button>
            </div>
          ))}
          <div style={{ display: "flex", gap: 16 }}>
            <button
              type="button"
              className="text-btn ul"
              onClick={() => handleUpload({ friendly_name: conflict.suggested_name, if_exists: "fail", if_same_shot: "allow" })}
            >
              Upload as new ({conflict.suggested_name})
            </button>
            <button type="button" className="text-btn ul" onClick={() => setConflict(null)}>
              Skip
            </button>
          </div>
        </div>
      )}

      <button
        onClick={() => handleUpload()}
        disabled={!file || !friendlyName || uploading || conflict !== null}
        style={{
          width: "100%",
          padding: "10px",
          background: c.btn,
          color: c.btnText,
          border: "none",
          borderRadius: 0,
          fontSize: 14,
          cursor:
            !file || !friendlyName || uploading ? "not-allowed" : "pointer",
          opacity: !file || !friendlyName || uploading ? 0.5 : 1,
        }}
      >
        {uploading ? "Uploading…" : "Upload"}
      </button>

      <Hint theme={theme} keyboard style={{ marginTop: 8, justifyContent: "center" }}>
        <span>Press</span>
        <Kbd theme={theme}>{mod}</Kbd>
        <Kbd theme={theme}>↵</Kbd>
        <span>to upload from anywhere on this tab.</span>
      </Hint>

      {uploading && (
        <div
          style={{
            marginTop: 12,
            background: c.progressBg,
            borderRadius: 0,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              height: 3,
              background: c.progressFill,
              width: `${progress}%`,
              transition: "width 0.4s ease",
            }}
          />
        </div>
      )}

      {statusMsg && (
        <p
          style={{
            marginTop: 16,
            fontSize: 13,
            color: statusMsg.startsWith("Error") ? c.danger : c.muted,
          }}
        >
          {statusMsg}
        </p>
      )}
    </div>
  );
}
