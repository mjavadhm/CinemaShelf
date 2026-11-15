import * as Dialog from "@radix-ui/react-dialog";
import { SelectField } from "./ui/SelectField";
import React, { useState, useRef } from "react";
import {
  Upload,
  X,
  CheckCircle,
  AlertCircle,
  Loader2,
  FileText,
  RefreshCw,
  FolderSync,
  Globe,
  ExternalLink,
} from "lucide-react";
import { useLetterboxdSync } from "../hooks/useLetterboxdSync";
import { ImportSummary } from "../types/api";

interface LetterboxdImportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const LetterboxdImportModal: React.FC<LetterboxdImportModalProps> = ({
  isOpen,
  onClose,
}) => {
  const {
    importFile,
    isImporting,
    importError,
    syncLocalHtml,
    isSyncingLocal,
    localSyncError,
    syncViaBrowser,
    isSyncingBrowser,
    browserSyncError,
    openBrowser,
    isOpeningBrowser,
  } = useLetterboxdSync();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const [activeTab, setActiveTab] = useState<"LOCAL_FILES" | "BROWSER">(
    "LOCAL_FILES",
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localFolderPath, setLocalFolderPath] =
    useState<string>("for scraping");
  const [username, setUsername] = useState<string>("javadhm");
  const [includeWatchlist, setIncludeWatchlist] = useState<boolean>(true);
  const [maxPages, setMaxPages] = useState<number>(20);

  const [conflictPolicy, setConflictPolicy] = useState<
    "PRESERVE_LOCAL" | "OVERWRITE_LOCAL"
  >("PRESERVE_LOCAL");
  const [scaleMode, setScaleMode] = useState<"RAW" | "TEN_POINT">("TEN_POINT");
  const [result, setResult] = useState<ImportSummary | null>(null);

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next =
      event.key === "Home"
        ? "LOCAL_FILES"
        : event.key === "End"
          ? "BROWSER"
          : activeTab === "LOCAL_FILES"
            ? "BROWSER"
            : "LOCAL_FILES";
    setActiveTab(next);
    event.currentTarget
      .querySelector<HTMLButtonElement>(
        next === "LOCAL_FILES" ? "#file-tab" : "#browser-tab",
      )
      ?.focus();
  };

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setSelectedFile(e.target.files[0]);
      setResult(null);
    }
  };

  const handleImportFile = async () => {
    if (!selectedFile) return;
    try {
      const summary = await importFile({
        file: selectedFile,
        conflictPolicy,
        scaleMode,
      });
      setResult(summary);
    } catch (err) {
      console.error("Letterboxd file import failed:", err);
    }
  };

  const handleSyncLocalFolder = async () => {
    try {
      const summary = await syncLocalHtml({
        folderPath: localFolderPath || "for scraping",
        conflictPolicy,
        scaleMode,
      });
      setResult(summary);
    } catch (err) {
      console.error("Letterboxd local HTML sync failed:", err);
    }
  };

  const handleSyncBrowser = async () => {
    if (!username.trim()) return;
    try {
      const summary = await syncViaBrowser({
        username: username.trim(),
        includeWatchlist,
        maxPages: Number(maxPages) || 20,
        conflictPolicy,
        scaleMode,
      });
      setResult(summary);
    } catch (err) {
      console.error("Letterboxd browser sync failed:", err);
    }
  };

  const handleOpenBrowser = async () => {
    try {
      await openBrowser("https://letterboxd.com");
    } catch (err) {
      console.error("Failed to open Letterboxd browser:", err);
    }
  };

  const isBusy =
    isImporting || isSyncingLocal || isSyncingBrowser || isOpeningBrowser;
  const currentError = importError || localSyncError || browserSyncError;

  return (
    <Dialog.Root
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className="import-dialog"
          onOpenAutoFocus={() => {
            returnFocusRef.current = document.activeElement as HTMLElement;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            returnFocusRef.current?.focus();
          }}
        >
          <header className="dialog-header">
            <div className="dialog-heading-icon">
              <RefreshCw size={20} />
            </div>
            <div className="min-w-0 flex-1">
              <Dialog.Title className="dialog-title">
                Import from Letterboxd
              </Dialog.Title>
              <Dialog.Description className="dialog-description">
                Bring your films, ratings, and watchlist together.
              </Dialog.Description>
            </div>
            <Dialog.Close className="dialog-close" aria-label="Close dialog">
              <X size={18} />
            </Dialog.Close>
          </header>

          {!result && (
            <div
              className="import-tab-row"
              onKeyDown={handleTabKeyDown}
              role="tablist"
              aria-label="Import method"
            >
              <button
                type="button"
                role="tab"
                id="file-tab"
                aria-controls="file-panel"
                tabIndex={activeTab === "LOCAL_FILES" ? 0 : -1}
                aria-selected={activeTab === "LOCAL_FILES"}
                onClick={() => setActiveTab("LOCAL_FILES")}
              >
                <FolderSync size={16} />
                Import files
              </button>
              <button
                type="button"
                role="tab"
                id="browser-tab"
                aria-controls="browser-panel"
                tabIndex={activeTab === "BROWSER" ? 0 : -1}
                aria-selected={activeTab === "BROWSER"}
                onClick={() => setActiveTab("BROWSER")}
              >
                <Globe size={16} />
                Browser sync
              </button>
            </div>
          )}

          <div className="dialog-body">
            {!result ? (
              <>
                {activeTab === "BROWSER" ? (
                  <div
                    role="tabpanel"
                    id="browser-panel"
                    aria-labelledby="browser-tab"
                    className="import-panel"
                  >
                    <section className="import-browser-card">
                      <div className="import-section-heading">
                        <span className="import-small-icon">
                          <Globe size={18} />
                        </span>
                        <h3>Connect your account</h3>
                      </div>
                      <p>
                        Your sign-in is saved in a dedicated local browser
                        profile. Open the browser and sign in before your first
                        sync.
                      </p>
                      <button
                        type="button"
                        className="ui-button ui-button-secondary self-start"
                        onClick={handleOpenBrowser}
                        disabled={isBusy}
                      >
                        {isOpeningBrowser ? (
                          <Loader2 size={15} className="animate-spin" />
                        ) : (
                          <ExternalLink size={15} />
                        )}
                        Open browser to sign in
                      </button>
                    </section>
                    <label className="ui-field" htmlFor="letterboxd-username">
                      <span>Letterboxd username</span>
                      <input
                        id="letterboxd-username"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Your username"
                        autoComplete="off"
                        spellCheck={false}
                        className="ui-input"
                      />
                    </label>
                    <div className="import-sync-options">
                      <label
                        className="ui-field"
                        htmlFor="letterboxd-page-limit"
                      >
                        <span>Page limit per list</span>
                        <input
                          id="letterboxd-page-limit"
                          type="number"
                          min={1}
                          max={100}
                          value={maxPages}
                          onChange={(e) => setMaxPages(Number(e.target.value))}
                          className="ui-input"
                        />
                        <small>Up to 72 films on each page.</small>
                      </label>
                      <label className="import-checkbox-card">
                        <input
                          type="checkbox"
                          checked={includeWatchlist}
                          onChange={(e) =>
                            setIncludeWatchlist(e.target.checked)
                          }
                        />
                        <span>
                          <strong>Include watchlist</strong>
                          <small>Import your next watches, too.</small>
                        </span>
                      </label>
                    </div>
                  </div>
                ) : (
                  <div
                    role="tabpanel"
                    id="file-panel"
                    aria-labelledby="file-tab"
                    className="import-panel"
                  >
                    <section className="import-browser-card">
                      <div className="import-section-heading">
                        <span className="import-small-icon">
                          <FolderSync size={18} />
                        </span>
                        <h3>Saved HTML pages</h3>
                        <span className="import-offline-badge">Offline</span>
                      </div>
                      <p>
                        Import watched films and ratings from Letterboxd pages
                        saved on this computer.
                      </p>
                      <label
                        className="ui-field"
                        htmlFor="letterboxd-html-folder"
                      >
                        <span>Folder path</span>
                        <input
                          id="letterboxd-html-folder"
                          value={localFolderPath}
                          onChange={(e) => setLocalFolderPath(e.target.value)}
                          placeholder="for scraping"
                          className="ui-input"
                        />
                      </label>
                      <button
                        type="button"
                        className="ui-button ui-button-secondary self-start"
                        onClick={handleSyncLocalFolder}
                        disabled={isBusy}
                      >
                        {isSyncingLocal ? (
                          <Loader2 size={15} className="animate-spin" />
                        ) : (
                          <FolderSync size={15} />
                        )}
                        Import folder
                      </button>
                    </section>
                    <div className="import-divider">
                      <span>or use your Letterboxd export</span>
                    </div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      onChange={handleFileChange}
                      accept=".zip,.csv"
                      className="hidden"
                      aria-label="Choose Letterboxd export"
                    />
                    <button
                      type="button"
                      className="import-upload"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isBusy}
                    >
                      <span className="import-upload-icon">
                        {selectedFile ? (
                          <FileText size={22} />
                        ) : (
                          <Upload size={22} />
                        )}
                      </span>
                      <strong>
                        {selectedFile
                          ? selectedFile.name
                          : "Choose a ZIP or CSV file"}
                      </strong>
                      <span>
                        {selectedFile
                          ? `${(selectedFile.size / 1024).toFixed(1)} KB`
                          : "Supports watchlist, ratings, diary, and full ZIP exports."}
                      </span>
                    </button>
                  </div>
                )}

                <div className="import-preferences">
                  <label className="ui-field" htmlFor="import-conflict">
                    <span>Existing data</span>
                    <SelectField
                      id="import-conflict"
                      value={conflictPolicy}
                      onValueChange={(value) =>
                        setConflictPolicy(value as typeof conflictPolicy)
                      }
                      options={[
                        {
                          value: "PRESERVE_LOCAL",
                          label: "Keep local changes",
                        },
                        {
                          value: "OVERWRITE_LOCAL",
                          label: "Use imported values",
                        },
                      ]}
                    />
                  </label>
                  <label className="ui-field" htmlFor="import-rating-scale">
                    <span>Rating scale</span>
                    <SelectField
                      id="import-rating-scale"
                      value={scaleMode}
                      onValueChange={(value) =>
                        setScaleMode(value as typeof scaleMode)
                      }
                      options={[
                        { value: "TEN_POINT", label: "10-point scale" },
                        { value: "RAW", label: "5-star scale" },
                      ]}
                    />
                  </label>
                </div>
                {isSyncingBrowser && (
                  <div className="import-notice" role="status">
                    <Loader2 size={17} className="animate-spin shrink-0" />
                    <div>
                      <strong>Sync in progress</strong>
                      <p>
                        Reading pages and matching films may take a few minutes.
                        Keep this window open.
                      </p>
                    </div>
                  </div>
                )}
                {currentError && (
                  <div
                    className="import-notice import-notice-error"
                    role="alert"
                  >
                    <AlertCircle size={17} className="shrink-0" />
                    <span>
                      {(currentError as any)?.response?.data?.error?.message ||
                        (currentError as any)?.message ||
                        "Unable to process the import."}
                    </span>
                  </div>
                )}
              </>
            ) : (
              <div className="import-panel">
                <div className="import-section-heading text-emerald-400">
                  <CheckCircle size={22} />
                  <h3>Import finished</h3>
                </div>
                <p className="text-sm leading-6 text-slate-400">
                  {result.message}
                </p>
                <div className="import-result-grid">
                  {[
                    ["Items processed", result.total_items],
                    ["Watched films", result.watched_count],
                    ["Ratings found", result.ratings_count],
                    ["Watchlist", result.watchlist_count],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <span>{label}</span>
                      <strong>{value ?? 0}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <footer className="dialog-footer">
            <Dialog.Close className="ui-button ui-button-ghost">
              {result ? "Close" : "Cancel"}
            </Dialog.Close>
            {!result && activeTab === "BROWSER" && (
              <button
                type="button"
                className="ui-button ui-button-primary"
                onClick={handleSyncBrowser}
                disabled={isBusy || !username.trim()}
              >
                {isSyncingBrowser ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <RefreshCw size={16} />
                )}
                {isSyncingBrowser ? "Syncing…" : "Start browser sync"}
              </button>
            )}
            {!result && activeTab === "LOCAL_FILES" && selectedFile && (
              <button
                type="button"
                className="ui-button ui-button-primary"
                onClick={handleImportFile}
                disabled={isBusy}
              >
                {isImporting ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Upload size={16} />
                )}
                Import file
              </button>
            )}
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
