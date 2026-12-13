import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  BarChart2,
  Brain,
  Download,
  FolderOpen,
  HardDrive,
  Images,
  Plus,
  Search,
  Settings2,
  X,
} from "lucide-react";
import { useStorageVolumes } from "../hooks/useStorageVolumes";
import { useDownloadQueue } from "../hooks/useDownloadQueue";
import { useWatchlistWorks } from "../hooks/usePersonalActions";
import { ArtworkVersions } from "../hooks/useArtworkUrl";
import { ArtworkStorage } from "./ArtworkStorage";
import { AddWorkModal } from "./AddWorkModal";
import { ManageLibrariesModal } from "./ManageLibrariesModal";
import { AnalyticsAndShortcutsModal } from "./AnalyticsAndShortcutsModal";
import { LLMSettingsModal } from "./LLMSettingsModal";

type Panel = "tools" | "artwork" | "add" | "folders" | "insights" | "models" | null;

export function AppLayout({
  searchQuery,
  setSearchQuery,
}: {
  searchQuery: string;
  setSearchQuery: (value: string) => void;
}) {
  const [panel, setPanel] = useState<Panel>(null);
  const [versions, setVersions] = useState(new Map<string, number>());
  const markReady = (paths: string[]) => {
    setVersions(previous => {
      const updated = new Map(previous);
      for (const path of paths) updated.set(path, Date.now());
      return updated;
    });
  };
  const close = () => setPanel(null);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { volumes, disconnectedVolumes } = useStorageVolumes();
  const { isOnline, speedMbps, activeCount } = useDownloadQueue();
  const { data: watchlist } = useWatchlistWorks();
  const offline = disconnectedVolumes.length;

  return (
    <div className="app-shell">
      <header className="site-bar">
        <div className="site-bar-inner">
          <NavLink className="wordmark" to="/" aria-label="CinemaShelf home">
            <span className="shelf-mark" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            CinemaShelf
          </NavLink>
          <nav className="destinations" aria-label="Main navigation">
            <NavLink to="/" end>Home</NavLink>
            <NavLink to="/library">
              Library
            </NavLink>
            <NavLink to="/watchlist">
              Watchlist <span>{watchlist?.length}</span>
            </NavLink>
          </nav>
          <div className="site-search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              aria-label="Search your collection"
              placeholder="Search films…"
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                if (pathname !== "/library") navigate("/library");
              }}
            />
          </div>
          <button
            className="button-primary"
            onClick={() => setPanel("add")}
            aria-label="Add film"
          >
            <Plus size={16} />
            <span>Add film</span>
          </button>
          <Dialog.Root
            open={panel === "tools"}
            onOpenChange={(open) => setPanel(open ? "tools" : null)}
          >
            <Dialog.Trigger asChild>
              <button
                className="tools-trigger"
                aria-label={
                  offline
                    ? `Library tools and storage, ${offline} drives offline`
                    : "Library tools and storage"
                }
                title={
                  offline
                    ? `Library tools and storage (${offline} offline)`
                    : "Library tools and storage"
                }
              >
                <Settings2 size={20} />
                {offline > 0 && (
                  <span
                    className="drive-indicator"
                    title={`${offline} drives offline`}
                  />
                )}
              </button>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="dialog-overlay" />
              <Dialog.Content
                className="tools-drawer"
                aria-describedby={undefined}
              >
                <div className="tools-heading">
                  <Dialog.Title>Library tools</Dialog.Title>
                  <Dialog.Close
                    className="dialog-close"
                    aria-label="Close library tools"
                  >
                    <X size={18} />
                  </Dialog.Close>
                </div>
                <div className="tools-actions">
                  <button onClick={() => setPanel("folders")}>
                    <FolderOpen />
                    Libraries &amp; folders
                  </button>
                  <button onClick={() => { close(); navigate("/matching"); }}><Search /> Match Center</button>
                  <button onClick={() => setPanel("artwork")}>
                    <Images />
                    Offline artwork
                  </button>
                  <button onClick={() => setPanel("insights")}>
                    <BarChart2 />
                    Insights &amp; shortcuts
                  </button>
                  <button onClick={() => setPanel("models")}>
                    <Brain />
                    AI &amp; models
                  </button>
                </div>
                <h3>Storage</h3>
                {volumes.length === 0 && <p>No drives listed.</p>}
                {volumes.map((drive) => (
                  <div
                    className="drive-row"
                    key={drive.id}
                    title={drive.mount_path}
                  >
                    <HardDrive size={17} />
                    <div>
                      <strong>{drive.label}</strong>
                      <p>
                        {drive.is_online ? "Connected" : "Disconnected"}
                        {drive.is_online &&
                          drive.total_bytes > 0 &&
                          ` • ${(drive.used_bytes / 1024 ** 3).toFixed(1)} of ${(drive.total_bytes / 1024 ** 3).toFixed(1)} GB used`}
                      </p>
                    </div>
                  </div>
                ))}
                {offline > 0 && <p>Reconnect a drive to play its films.</p>}
                <NavLink
                  to="/watchlist#downloads"
                  className="queue-link"
                  onClick={close}
                >
                  <Download size={17} />
                  {isOnline
                    ? `Downloads: ${speedMbps} MB/s (${activeCount} active)`
                    : "Downloads offline"}
                </NavLink>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        </div>
      </header>
      <main className="site-main">
        <ArtworkVersions.Provider value={versions}>
          <Outlet />
        </ArtworkVersions.Provider>
      </main>
      <footer className="site-footer">
        <button onClick={() => setPanel("tools")}>
          <HardDrive size={15} />
          {offline
            ? `${offline} ${offline === 1 ? "drive" : "drives"} offline`
            : "Storage"}
        </button>
        <NavLink to="/watchlist#downloads">
          <Download size={15} />
          Downloads
        </NavLink>
      </footer>
      <ArtworkStorage
        open={panel === "artwork"}
        onClose={close}
        onOpen={() => setPanel("artwork")}
        onReady={markReady}
      />
      <ManageLibrariesModal isOpen={panel === "folders"} onClose={close} />
      <AddWorkModal isOpen={panel === "add"} onClose={close} />
      <AnalyticsAndShortcutsModal
        isOpen={panel === "insights"}
        onClose={close}
      />
      <LLMSettingsModal isOpen={panel === "models"} onClose={close} />
    </div>
  );
}
