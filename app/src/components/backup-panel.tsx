"use client";

import { useRef, useState } from "react";
import { AlertCircle, Check, Download, FileUp, RotateCcw } from "lucide-react";
import { exportBackup, importBackup, summarizeBackup } from "@/lib/backup";
import type { AppData } from "@/types/domain";

export function BackupPanel({
  data,
  onRestore,
}: {
  data: AppData;
  onRestore: (data: AppData) => { ok: boolean; error?: string };
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<AppData | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);

  const download = () => {
    setError("");
    setSuccess("");
    try {
      const contents = exportBackup(data);
      const url = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `service-desk-backup-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      setSuccess("Backup exported. Keep the downloaded JSON file somewhere safe.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not export backup.");
    }
  };

  const selectFile = async (file: File | undefined) => {
    setError("");
    setSuccess("");
    setPreview(null);
    if (!file) return;
    setBusy(true);
    try {
      setPreview(importBackup(await file.text()));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not read backup file.");
      if (inputRef.current) inputRef.current.value = "";
    } finally {
      setBusy(false);
    }
  };

  const restore = () => {
    if (!preview) return;
    setError("");
    setSuccess("");
    const result = onRestore(preview);
    if (!result.ok) {
      setError(result.error ?? "Could not restore backup.");
      return;
    }
    setPreview(null);
    if (inputRef.current) inputRef.current.value = "";
    setSuccess("Backup restored and saved to this browser.");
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
        <button type="button" className="button button-primary" onClick={download}><Download size={15} /> Export backup</button>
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
        <div className="backup-preview-title"><div><span className="eyebrow">VALIDATED BACKUP PREVIEW</span><h3>Ready to restore</h3></div><button type="button" className="button button-quiet button-small" onClick={() => { setPreview(null); if (inputRef.current) inputRef.current.value = ""; }}>Cancel</button></div>
        <div className="backup-summary-grid">
          <span><strong>{summary.requests}</strong> requests ({summary.archivedRequests} archived)</span>
          <span><strong>{summary.activities}</strong> activity entries</span>
          <span><strong>{summary.staff}</strong> staff records</span>
          <span><strong>{summary.requesters}</strong> requester records</span>
          <span><strong>{summary.categories}</strong> categories</span>
          <span><strong>{summary.subcategories}</strong> subcategories</span>
        </div>
        <div className="backup-warning"><AlertCircle size={15} /><span>Restoring replaces all current workspace data in this browser.</span></div>
        <button type="button" className="button button-danger" onClick={restore}><RotateCcw size={15} /> Confirm restore</button>
      </div>}
    </section>
  </section>;
}
