import React, { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import {
  Film,
  BookmarkCheck,
  HardDrive,
  Download,
  Search,
  Disc,
  AlertTriangle,
  Plus,
  FolderOpen,
  BarChart2,
  Brain,
  Menu,
  X,
  ArrowUpRight,
} from "lucide-react";
import { useStorageVolumes } from "../hooks/useStorageVolumes";
import { useDownloadQueue } from "../hooks/useDownloadQueue";
import { useWatchlistWorks } from "../hooks/usePersonalActions";
import { AddWorkModal } from "./AddWorkModal";
import { ManageLibrariesModal } from "./ManageLibrariesModal";
import { AnalyticsAndShortcutsModal } from "./AnalyticsAndShortcutsModal";
import { LLMSettingsModal } from "./LLMSettingsModal";

export const AppLayout: React.FC<{
  searchQuery: string;
  setSearchQuery: (q: string) => void;
}> = ({ searchQuery, setSearchQuery }) => {
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isManageLibrariesOpen, setIsManageLibrariesOpen] = useState(false);
  const [isAnalyticsOpen, setIsAnalyticsOpen] = useState(false);
  const [isLLMSettingsOpen, setIsLLMSettingsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const { volumes, disconnectedVolumes, hasDisconnectedVolumes } =
    useStorageVolumes();
  const { speedMbps, activeCount, isOnline } = useDownloadQueue();
  const { data: watchlistItems } = useWatchlistWorks();
  const navItems = [
    { to: "/", label: "Library", icon: Film, badge: undefined },
    {
      to: "/watchlist",
      label: "Watchlist & downloads",
      icon: BookmarkCheck,
      badge: watchlistItems?.length,
    },
  ];

  return (
    <div className="app-shell min-h-screen flex text-slate-100">
      {menuOpen && (
        <button
          aria-label="Close navigation"
          className="fixed inset-0 z-30 bg-black/70 backdrop-blur-sm lg:hidden"
          onClick={() => setMenuOpen(false)}
        />
      )}
      <aside
        id="main-navigation"
        className={`app-sidebar fixed inset-y-0 left-0 z-40 w-64 shrink-0 border-r border-white/[0.07] flex flex-col p-5 overflow-y-auto transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${menuOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className="flex items-center justify-between mb-12 px-1">
          <NavLink
            to="/"
            onClick={() => setMenuOpen(false)}
            className="flex items-center gap-3"
            aria-label="CinemaShelf home"
          >
            <div className="brand-mark">
              <Disc className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">
                CinemaShelf<span className="text-shelf-amber">.</span>
              </h1>
              <p className="text-[10px] text-slate-500 tracking-[0.15em] uppercase mt-0.5">
                Your personal cinema
              </p>
            </div>
          </NavLink>
          <button
            className="lg:hidden p-1 text-slate-400"
            aria-label="Close navigation"
            onClick={() => setMenuOpen(false)}
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <nav aria-label="Main navigation" className="space-y-1.5">
          <p className="nav-eyebrow">Collection</p>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) =>
                  `sidebar-link ${isActive ? "sidebar-link-active" : ""}`
                }
              >
                <Icon className="w-[18px] h-[18px] shrink-0" />
                <span className="flex-1">{item.label}</span>
                {Boolean(item.badge) && (
                  <span className="rounded-md bg-white/[0.07] px-1.5 py-0.5 text-[10px] tabular-nums">
                    {item.badge}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>
        <div className="mt-8 space-y-1.5">
          <p className="nav-eyebrow">Workspace</p>
          <button
            onClick={() => {
              setIsManageLibrariesOpen(true);
              setMenuOpen(false);
            }}
            className="sidebar-link w-full"
          >
            <FolderOpen className="w-[18px] h-[18px]" />
            <span>Libraries & folders</span>
          </button>
          <button
            onClick={() => {
              setIsAnalyticsOpen(true);
              setMenuOpen(false);
            }}
            className="sidebar-link w-full"
          >
            <BarChart2 className="w-[18px] h-[18px]" />
            <span>Insights & shortcuts</span>
          </button>
          <button
            onClick={() => {
              setIsLLMSettingsOpen(true);
              setMenuOpen(false);
            }}
            className="sidebar-link w-full"
          >
            <Brain className="w-[18px] h-[18px]" />
            <span>AI & models</span>
          </button>
        </div>
        <div className="mt-auto pt-10">
          <div className="flex items-center justify-between mb-3 px-2">
            <p className="nav-eyebrow !mb-0 !px-0">Storage</p>
            <button
              onClick={() => setIsManageLibrariesOpen(true)}
              className="text-slate-500 hover:text-shelf-amber p-1"
              aria-label="Manage storage"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-2">
            {volumes.length === 0 && (
              <p className="text-xs text-slate-500 px-2">
                No storage connected yet.
              </p>
            )}
            {volumes.map((drive) => {
              const percent =
                drive.total_bytes > 0
                  ? Math.min(
                      100,
                      Math.round((drive.used_bytes / drive.total_bytes) * 100),
                    )
                  : 0;
              return (
                <div
                  key={drive.id}
                  className="rounded-xl bg-white/[0.025] border border-white/[0.06] p-3 space-y-2.5"
                >
                  <div className="flex items-center gap-2 text-xs">
                    <HardDrive className="w-3.5 h-3.5 text-slate-500" />
                    <span
                      className="truncate flex-1 font-medium"
                      title={drive.mount_path}
                    >
                      {drive.label}
                    </span>
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${drive.is_online ? "bg-emerald-400" : "bg-rose-400"}`}
                      aria-label={
                        drive.is_online ? "Connected" : "Disconnected"
                      }
                    />
                  </div>
                  <div className="h-1 bg-white/5 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${drive.is_online ? (percent > 90 ? "bg-amber-400" : "bg-shelf-amber/70") : "bg-rose-400/40"}`}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] text-slate-500 tabular-nums">
                    <span>
                      {drive.is_online
                        ? `${(drive.used_bytes / 1024 ** 3).toFixed(1)} GB used`
                        : "Disconnected"}
                    </span>
                    <span>{(drive.total_bytes / 1024 ** 3).toFixed(1)} GB</span>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-5 pt-4 border-t border-white/[0.06] flex items-center gap-2 px-2 text-[10px] text-slate-500">
            <span className="w-1.5 h-1.5 rounded-full bg-shelf-amber/70" />
            Local library. Yours to keep.
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="app-header sticky top-0 z-20 flex items-center gap-3 sm:gap-5 h-[76px] px-4 sm:px-8 border-b border-white/[0.06]">
          <button
            className="lg:hidden p-2 text-slate-300"
            onClick={() => setMenuOpen(true)}
            aria-label="Open navigation"
            aria-expanded={menuOpen}
            aria-controls="main-navigation"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="relative flex-1 max-w-lg">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search your collection..."
              aria-label="Search your collection"
              className="search-input w-full pl-10 pr-4 py-2.5 text-sm"
            />
          </div>
          <div className="ml-auto flex items-center gap-3 shrink-0">
            <NavLink
              to="/watchlist"
              className="hidden xl:flex items-center gap-2 text-[11px] text-slate-500 hover:text-slate-200 transition"
              title={
                isOnline ? "Open download queue" : "Aria2 is not connected"
              }
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {isOnline
                  ? `${speedMbps} MB/s${activeCount ? ` · ${activeCount} active` : ""}`
                  : "Downloads offline"}
              </span>
            </NavLink>
            <button
              aria-label="Add film"
              onClick={() => setIsAddModalOpen(true)}
              className="button-primary !py-2.5"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Add film</span>
            </button>
            <NavLink
              to="/watchlist"
              className="hidden md:flex w-9 h-9 rounded-full border border-shelf-amber/20 bg-shelf-amber/10 text-shelf-amber items-center justify-center"
              aria-label="Open watchlist"
            >
              <ArrowUpRight className="w-4 h-4" />
            </NavLink>
          </div>
        </header>
        {hasDisconnectedVolumes && (
          <div className="mx-4 sm:mx-8 mt-5 px-4 py-3 rounded-xl bg-amber-500/5 border border-amber-500/15 flex items-start gap-3 text-xs text-amber-200/80">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              <strong>
                {disconnectedVolumes[0]?.label || "External drive"}
              </strong>{" "}
              is disconnected. Your films stay in the library; reconnect the
              drive to play them.
            </span>
          </div>
        )}
        <main className="p-4 sm:p-8 flex-1 w-full max-w-[1800px] mx-auto">
          <Outlet />
        </main>
      </div>
      <ManageLibrariesModal
        isOpen={isManageLibrariesOpen}
        onClose={() => setIsManageLibrariesOpen(false)}
      />
      <AddWorkModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
      />
      <AnalyticsAndShortcutsModal
        isOpen={isAnalyticsOpen}
        onClose={() => setIsAnalyticsOpen(false)}
      />
      <LLMSettingsModal
        isOpen={isLLMSettingsOpen}
        onClose={() => setIsLLMSettingsOpen(false)}
      />
    </div>
  );
};
