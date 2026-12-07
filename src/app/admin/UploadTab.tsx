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
  const inputRef = useRef<HTMLInputElement>(null);

  const slugify = (name: string) =>
    name
      .toLowerCase()
      .replace(/\.[^.]+$/, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

  const handleFile = (f: File) => {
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

  const handleUpload = useCallback(async () => {
    if (!file || !friendlyName) return;
    setUploading(true);
    setProgress(10);
    try {
      const ext = file.name.substring(file.name.lastIndexOf("."));
      const originalKey = `originals/${friendlyName}${ext}`;

      setStatusMsg("Getting upload URL…");
      const urlRes = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: originalKey, contentType: file.type }),
      });
      if (!urlRes.ok) throw new Error("Failed to get upload URL");
      const { uploadUrl } = await urlRes.json();

      setStatusMsg("Uploading to R2…");
      setProgress(35);
      const putRes = await fetch(uploadUrl, {
        method: "PUT",
        body: file,
        headers: { "Content-Type": file.type },
      });
      if (!putRes.ok) throw new Error("R2 upload failed");

      setStatusMsg("Processing image…");
      setProgress(70);
      const latNum = parseLat(lat);
      const lonNum = parseLon(lon);
      const processRes = await fetch("/api/admin/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: originalKey,
          friendly_name: friendlyName,
          original_name: file.name,
          caption,
          alt_text: altText.trim() || null,
          lat: latNum,
          lon: lonNum,
          // The photo had GPS and the operator removed it: don't let the
          // server put the EXIF coordinates back.
          gps_cleared:
            exifCoords !== null && (latNum === null || lonNum === null),
          date: exifDate ? null : date || null,
        }),
      });
      if (!processRes.ok) {
        const err = await processRes.json();
        throw new Error(err.error || "Processing failed");
      }

      setProgress(100);
      setStatusMsg("Done! Photo published.");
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
  }, [file, friendlyName, caption, altText, lat, lon, exifCoords, date, exifDate]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        handleUpload();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [handleUpload]);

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
          accept="image/*"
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
        onChange={(e) => setFriendlyName(e.target.value)}
        placeholder="city-landmark"
        style={{ ...inputStyle, marginBottom: 16 }}
      />

      <label style={labelStyle}>
        Caption
      </label>
      <textarea
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        placeholder="Optional caption"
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

      <button
        onClick={handleUpload}
        disabled={!file || !friendlyName || uploading}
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
