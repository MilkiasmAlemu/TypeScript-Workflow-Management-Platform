"use client";

import { useRef, useState } from "react";
import { AlertCircle, Check, Download, FileUp, RotateCcw } from "lucide-react";
import { importBackup, summarizeBackup } from "@/lib/backup";
import type { AppData } from "@/types/domain";
import type { StorageMode } from "@/hooks/use-workflow";

export function BackupPanel({
  data,
  onRestore,
  onExport,
  mode,
  pending,
}: {
  data: AppData;
  onRestore: (data: AppData, rawBackup?: string) => Promise<boolean>;
  onExport: () => Promise<string>;
  mode: StorageMode;
  pending: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<AppData | null>(null);
  const [previewRaw, setPreviewRaw] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);

  const download = async () => {
    setError("");
    setSuccess("");
    setBusy(true);
    try {
      const contents = await onExport();
      const url = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `service-desk-backup-${new Date().toISOString().slice(0, 10)}.json`;
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setSuccess(`Backup exported from ${mode === "database" ? "PostgreSQL" : "browser storage"}. Keep the downloaded JSON file somewhere safe.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not export backup.");
    } finally {
      setBusy(false);
    }
  };

  const selectFile = async (file: File | undefined) => {
    setError("");
    setSuccess("");
    setPreview(null);
    setPreviewRaw(null);
    if (!file) return;
    setBusy(true);
    try {
      const raw = await file.text();
      setPreview(importBackup(raw));
      setPreviewRaw(raw);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not read backup file.");
      if (inputRef.current) inputRef.current.value = "";
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    if (!preview || previewRaw === null) return;
    setError("");
    setSuccess("");
    setBusy(true);
    try {
      if (!await onRestore(preview, previewRaw)) {
        setError("Restore failed. The existing workspace was left unchanged.");
        return;
      }
      setPreview(null);
      setPreviewRaw(null);
      if (inputRef.current) inputRef.current.value = "";
      setSuccess(`Backup restored to ${mode === "database" ? "PostgreSQL" : "browser storage"}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not restore backup.");
    } finally {
      setBusy(false);
    }
  };

  const summary = preview ? summarizeBackup(preview) : null;
  return <section className="backup-page">
    <div className="page-heading"><div><p className="eyebrow">WORKSPACE SETTINGS</p><h1>Settings &amp; Backup</h1>
      <p className="page-subtitle">Export a complete copy or validate a backup before replacing this workspace.</p></div></div>
    {error && <div className="backup-feedback backup-error" role="alert"><AlertCircle size={16} /><span>{error}</span></div>}
    {success && <div className="backup-feedback backup-success" role="status"><Check size={16} /><span>{success}</span></div>}
    <section className="panel backup-panel">
      <div className="panel-heading"><div><h2>Export workspace</h2><p>Download all requests, directory records, categories, archive data, and activity history.</p></div></div>
      <div className="backup-action">
        <div><strong>Versioned JSON backup</strong><small>Includes {data.requests.length} requests and their complete activity history.</small></div>
        <button type="button" className="button button-primary" disabled={busy || pending} onClick={() => void download()}><Download size={15} /> {busy ? "Exporting…" : "Export backup"}</button>
      </div>
    </section>
    <section className="panel backup-panel">
      <div className="panel-heading"><div><h2>Restore workspace</h2><p>Import a valid Service Desk backup. Current data is preserved until you confirm replacement.</p></div></div>
      <div className="backup-action">
        <div><strong>Choose a backup file</strong><small>Only a validated versioned JSON export can be restored.</small></div>
        <input ref={inputRef} className="sr-only" type="file" accept=".json,application/json" aria-label="Choose backup JSON file"
          onChange={(event) => void selectFile(event.currentTarget.files?.[0])} />
        <button type="button" className="button button-quiet" disabled={busy} onClick={() => inputRef.current?.click()}><FileUp size={15} /> {busy ? "Validating…" : "Choose file"}</button>
      </div>
      {summary && <div className="backup-preview" aria-live="polite">
        <div className="backup-preview-title"><div><span className="eyebrow">VALIDATED BACKUP PREVIEW</span><h3>Ready to restore</h3></div><button type="button" className="button button-quiet button-small" onClick={() => { setPreview(null); setPreviewRaw(null); if (inputRef.current) inputRef.current.value = ""; }}>Cancel</button></div>
        <div className="backup-summary-grid">
          <span><strong>{summary.requests}</strong> requests ({summary.archivedRequests} archived)</span>
          <span><strong>{summary.activities}</strong> activity entries</span>
          <span><strong>{summary.staff}</strong> staff records</span>
          <span><strong>{summary.requesters}</strong> requester records</span>
          <span><strong>{summary.categories}</strong> categories</span>
          <span><strong>{summary.subcategories}</strong> subcategories</span>
        </div>
        <div className="backup-warning"><AlertCircle size={15} /><span>Restoring replaces all current workspace data in {mode === "database" ? "PostgreSQL" : "this browser"}.</span></div>
        <button type="button" className="button button-danger" disabled={busy || pending} onClick={() => void restore()}><RotateCcw size={15} /> {busy ? "Restoring…" : "Confirm restore"}</button>
      </div>}
    </section>
  </section>;
}
