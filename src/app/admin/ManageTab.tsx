"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import AdminSkeleton from "./Skeletons";
import { colors, type Theme } from "./theme";
import EditModal, { type AdminPhoto } from "./EditModal";
import { photoAlt } from "@/lib/alt";
import { GROUPS, SORTS, groupPhotos, sortPhotos, type Dir, type GroupKey, type SortKey } from "@/lib/adminView";
import { getLocationGroups } from "@/lib/locationGroups";
import { reverseGeocode } from "@/lib/mapboxGeocode";
import type { CustomPlace } from "@/lib/customPlaces";
import type { Photo } from "../types";

// The Manage grid's sort and grouping, remembered in this browser.
const VIEW_KEY = "photo-maps:admin-view";
interface ManageView {
  sort: SortKey;
  dir: Dir;
  group: GroupKey;
}
const DEFAULT_VIEW: ManageView = { sort: "taken", dir: "desc", group: "none" };
function loadView(): ManageView {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? "null");
    if (v && v.sort in SORTS && v.group in GROUPS && (v.dir === "asc" || v.dir === "desc")) return v;
  } catch {
    // Unreadable or blocked storage: the default view.
  }
  return DEFAULT_VIEW;
}
// How each sort reads either way, for the button that reverses it.
const DIR_LABEL: Record<SortKey, [asc: string, desc: string]> = {
  taken: ["Oldest first", "Newest first"],
  uploaded: ["Oldest first", "Newest first"],
  name: ["A–Z", "Z–A"],
  caption: ["A–Z", "Z–A"],
  place: ["A–Z", "Z–A"],
  alt: ["A–Z", "Z–A"],
};

export default function ManageTab({ theme }: { theme: Theme }) {
  const c = colors(theme);
  const [photos, setPhotos] = useState<AdminPhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<AdminPhoto | null>(null);
  // Narrow the grid to the photos that still need a date, to fill them in through Edit.
  const [onlyUndated, setOnlyUndated] = useState(false);
  const anyUndated = photos.some((p) => p.date == null);
  // Likewise the drafts waiting to be published.
  const [onlyDrafts, setOnlyDrafts] = useState(false);
  const anyDrafts = photos.some((p) => p.status !== "published");
  const listed = useMemo(
    () =>
      photos.filter(
        (p) => !(onlyUndated && anyUndated && p.date != null) && !(onlyDrafts && anyDrafts && p.status === "published"),
      ),
    [photos, onlyUndated, anyUndated, onlyDrafts, anyDrafts],
  );

  const [view, setView] = useState<ManageView>(DEFAULT_VIEW);
  useEffect(() => setView(loadView()), []);
  const changeView = (next: Partial<ManageView>) => {
    setView((v) => {
      const merged = { ...v, ...next };
      try {
        localStorage.setItem(VIEW_KEY, JSON.stringify(merged));
      } catch {
        // Not remembered; it still applies now.
      }
      return merged;
    });
  };

  // Place names, by the same groups the map and Directory use, looked up only once a sort
  // or grouping by place needs them (custom places first, then Mapbox, cached).
  const usesPlace = view.sort === "place" || view.group === "place";
  const placeGroups = useMemo(() => {
    const byPhoto = new Map<string, string>();
    const groups = getLocationGroups(photos as unknown as Photo[]);
    for (const g of groups) for (const id of g.photoIds) byPhoto.set(id, g.id);
    return { byPhoto, groups };
  }, [photos]);
  const [placeNames, setPlaceNames] = useState<Record<string, string>>({});
  useEffect(() => {
    const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
    if (!usesPlace || !token) return;
    let cancelled = false;
    (async () => {
      const places: CustomPlace[] = await fetch("/api/admin/places")
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => []);
      let next = 0;
      const worker = async () => {
        while (!cancelled && next < placeGroups.groups.length) {
          const g = placeGroups.groups[next++];
          const name = await reverseGeocode(g.longitude, g.latitude, token, places);
          if (cancelled) return;
          setPlaceNames((prev) => ({ ...prev, [g.id]: name }));
        }
      };
      await Promise.all(Array.from({ length: Math.min(3, placeGroups.groups.length) }, worker));
    })();
    return () => {
      cancelled = true;
    };
  }, [usesPlace, placeGroups]);
  const placeOf = useCallback(
    (p: { id: string }) => {
      const g = placeGroups.byPhoto.get(p.id);
      return g ? (placeNames[g] ?? null) : null;
    },
    [placeGroups, placeNames],
  );

  const grouped = useMemo(
    () => groupPhotos(sortPhotos(listed, view.sort, view.dir, placeOf), view.group, view.dir, placeOf),
    [listed, view, placeOf],
  );

  // loading starts true, so there is nothing to set before the fetch resolves.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetch("/api/admin/photos");
      const data = await res.json();
      if (cancelled) return;
      setPhotos(data);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // From the edit window: the delete sits there now, away from the grid's tap targets.
  const handleDelete = async (photo: AdminPhoto) => {
    if (!confirm(`Delete "${photo.friendly_name}"? This can't be undone.`)) return;
    const res = await fetch(`/api/admin/photos/${photo.id}`, { method: "DELETE" });
    if (!res.ok) {
      alert(`Couldn't delete "${photo.friendly_name}" (HTTP ${res.status}).`);
      return;
    }
    setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
    setEditing(null);
  };

  const handleSaved = (updated: AdminPhoto) => {
    setPhotos((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  if (loading) return <AdminSkeleton shape="grid" />;

  return (
    <>
      {editing && (
        <EditModal
          photo={editing}
          theme={theme}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
          onDelete={() => handleDelete(editing)}
          onRotated={(files) => {
            setPhotos((prev) => prev.map((p) => (p.id === editing.id ? { ...p, ...files } : p)));
            setEditing((prev) => (prev ? { ...prev, ...files } : prev));
          }}
        />
      )}
      <div className="admin-view">
        <label className="admin-view-field">
          <span className="label">Sort</span>
          <select value={view.sort} onChange={(e) => changeView({ sort: e.target.value as SortKey })}>
            {(Object.keys(SORTS) as SortKey[]).map((k) => (
              <option key={k} value={k}>
                {SORTS[k]}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="text-btn"
            onClick={() => changeView({ dir: view.dir === "asc" ? "desc" : "asc" })}
            aria-label={`${DIR_LABEL[view.sort][view.dir === "asc" ? 0 : 1]}. Reverse the order`}
          >
            {DIR_LABEL[view.sort][view.dir === "asc" ? 0 : 1]} ↕
          </button>
        </label>
        <label className="admin-view-field">
          <span className="label">Group</span>
          <select value={view.group} onChange={(e) => changeView({ group: e.target.value as GroupKey })}>
            {(Object.keys(GROUPS) as GroupKey[]).map((k) => (
              <option key={k} value={k}>
                {GROUPS[k]}
              </option>
            ))}
          </select>
        </label>
        {anyUndated && (
          <label className="admin-view-field">
            <span className="label">Show</span>
            <select value={onlyUndated ? "undated" : "all"} onChange={(e) => setOnlyUndated(e.target.value === "undated")}>
              <option value="all">All</option>
              <option value="undated">Needs a date</option>
            </select>
          </label>
        )}
        {anyDrafts && (
          <label className="admin-view-field">
            <span className="label">Status</span>
            <select value={onlyDrafts ? "drafts" : "all"} onChange={(e) => setOnlyDrafts(e.target.value === "drafts")}>
              <option value="all">All</option>
              <option value="drafts">Drafts</option>
            </select>
          </label>
        )}
        <span className="admin-view-count" style={{ color: c.muted }}>
          {listed.length} {listed.length === 1 ? "photo" : "photos"}
        </span>
      </div>
      {grouped.map((g) => (
        <section key={g.key} className="admin-group" aria-label={g.label || "Photos"}>
          {view.group !== "none" && (
            <h2 className="admin-group-head">
              <span>{g.label}</span>
              <span className="admin-group-count">{g.photos.length}</span>
            </h2>
          )}
          <div className="admin-grid">
            {g.photos.map((photo) => {
              // What the site would miss, besides the date (it has its own line). Alt text
              // falls back to the caption, so only both missing counts.
              const missing = [
                (photo.lat == null || photo.lon == null) && "location",
                !photo.alt_text && !photo.caption && "alt text",
              ].filter(Boolean);
              return (
                <button
                  key={photo.id}
                  type="button"
                  className="admin-card"
                  onClick={() => setEditing(photo)}
                  aria-label={`Edit ${photo.friendly_name}`}
                  style={{ background: c.cardBg, color: c.text }}
                >
                  <img src={photo.thumb_url} alt={photoAlt(photo)} />
                  <span className="admin-card-meta">
                    <span className="admin-card-name">{photo.friendly_name}</span>
                    {photo.status !== "published" && (
                      <span className="admin-card-line" style={{ color: c.danger, fontWeight: 600 }}>
                        Draft
                      </span>
                    )}
                    {photo.caption && (
                      <span className="admin-card-line" style={{ color: c.captionText }}>
                        {photo.caption}
                      </span>
                    )}
                    <span
                      className="admin-card-line"
                      style={{
                        // Missing, it stands out: an undated photo drops out of every year filter.
                        color: photo.date != null ? c.muted : c.danger,
                        fontWeight: photo.date != null ? undefined : 600,
                      }}
                    >
                      {photo.date != null ? new Date(photo.date).toLocaleDateString() : "No date"}
                    </span>
                    {missing.length > 0 && (
                      <span className="admin-card-line" style={{ color: c.muted }}>
                        No {missing.join(", ")}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}
