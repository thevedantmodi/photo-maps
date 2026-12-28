"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { useTheme } from "../hooks/useTheme";
import SiteHeader from "../components/SiteHeader";
import UploadTab from "./UploadTab";
import ManageTab from "./ManageTab";
import PlacesTab from "./PlacesTab";
import BackfillTab from "./BackfillTab";
import LandingPhotoTab from "./LandingPhotoTab";
import ShareCardsTab from "./ShareCardsTab";
import WrappedEmailTab from "./WrappedEmailTab";
import StraysTab from "./StraysTab";
// Mapbox needs the browser; the tab only mounts once picked.
const HomeViewTab = dynamic(() => import("./HomeViewTab"), { ssr: false });

/**
 * The admin's tools in three groups: the photos themselves, how the site presents them,
 * and one-off jobs. Wide screens list them all; phones pick from a menu.
 */
const SECTIONS = [
  {
    label: "Photos",
    tabs: [
      { id: "upload", label: "Upload" },
      { id: "manage", label: "Manage" },
    ],
  },
  {
    label: "Site",
    tabs: [
      { id: "places", label: "Places" },
      { id: "home", label: "Home view" },
      { id: "landing", label: "Landing photo" },
    ],
  },
  {
    label: "Tools",
    tabs: [
      { id: "backfill", label: "Camera backfill" },
      { id: "cards", label: "Share cards" },
      { id: "wrapped", label: "Wrapped email" },
      { id: "strays", label: "Stray uploads" },
    ],
  },
] as const;

type TabId = (typeof SECTIONS)[number]["tabs"][number]["id"];
const TAB_IDS: readonly string[] = SECTIONS.flatMap((s) => s.tabs.map((t) => t.id));
const isTab = (id: string): id is TabId => TAB_IDS.includes(id);

export default function AdminPage() {
  const [theme] = useTheme();
  const [tab, setTab] = useState<TabId>("upload");

  // The open tab lives in the address (#manage), so a reload, or reopening the home-screen
  // app, comes back to it.
  useEffect(() => {
    const fromHash = () => {
      const id = window.location.hash.slice(1);
      if (isTab(id)) setTab(id);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);
  const open = (id: TabId) => {
    setTab(id);
    history.replaceState(null, "", `#${id}`);
  };

  return (
    <main className="admin">
      <SiteHeader current="admin" />
      <div className="admin-head">
        <h1 className="label">Admin</h1>
        <nav className="admin-tabs" aria-label="Admin sections">
          {SECTIONS.map((s) => (
            <div key={s.label} className="admin-tab-group">
              <span className="admin-tab-group-label">{s.label}</span>
              {s.tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="text-btn ul"
                  aria-current={tab === t.id ? "page" : undefined}
                  onClick={() => open(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <label className="admin-tab-picker">
          <span className="sr-only">Admin section</span>
          <select value={tab} onChange={(e) => isTab(e.target.value) && open(e.target.value)}>
            {SECTIONS.map((s) => (
              <optgroup key={s.label} label={s.label}>
                {s.tabs.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      </div>
      <div className="admin-body">
        {tab === "upload" && <UploadTab theme={theme} />}
        {tab === "manage" && <ManageTab theme={theme} />}
        {tab === "places" && <PlacesTab theme={theme} />}
        {tab === "home" && <HomeViewTab theme={theme} />}
        {tab === "backfill" && <BackfillTab theme={theme} />}
        {tab === "landing" && <LandingPhotoTab theme={theme} />}
        {tab === "cards" && <ShareCardsTab theme={theme} />}
        {tab === "wrapped" && <WrappedEmailTab theme={theme} />}
        {tab === "strays" && <StraysTab theme={theme} />}
      </div>
    </main>
  );
}
