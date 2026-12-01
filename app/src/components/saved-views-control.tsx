"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  applySavedView,
  createSavedView,
  DEFAULT_REQUEST_VIEW,
  parseSavedViews,
  SAVED_VIEWS_KEY,
  serializeSavedViews,
  type RequestViewState,
  type SavedView,
} from "@/lib/saved-views";

export function SavedViewsControl({
  current,
  onApply,
}: {
  current: RequestViewState;
  onApply: (view: RequestViewState) => void;
}) {
  const [views, setViews] = useState<SavedView[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [name, setName] = useState("");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const raw = window.localStorage.getItem(SAVED_VIEWS_KEY);
        if (raw !== null) setViews(parseSavedViews(raw));
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not load saved views.");
      } finally {
        setReady(true);
      }
    });
    return () => { active = false; };
  }, []);

  const persist = (next: SavedView[]) => {
    try {
      window.localStorage.setItem(SAVED_VIEWS_KEY, serializeSavedViews(next));
      setViews(next);
      setError("");
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save this view.");
      return false;
    }
  };

  const saveAs = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      const view = createSavedView(name, current);
      if (views.some((entry) => entry.name.toLocaleLowerCase() === view.name.toLocaleLowerCase())) {
        throw new Error("A saved view with that name already exists.");
      }
      if (persist([...views, view])) {
        setSelectedId(view.id);
        setName(view.name);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save this view.");
    }
  };

  const selected = views.find((view) => view.id === selectedId);
  const updateSelected = () => {
    if (!selected) return;
    if (persist(views.map((view) => view.id === selected.id
      ? { ...view, query: current.query, filters: structuredClone(current.filters), sort: { ...current.sort } }
      : view))) {
      setError("");
    }
  };
  const renameSelected = () => {
    if (!selected) return;
    const normalizedName = name.trim();
    if (!normalizedName) {
      setError("Enter a name for this saved view.");
      return;
    }
    if (views.some((view) => view.id !== selected.id && view.name.toLocaleLowerCase() === normalizedName.toLocaleLowerCase())) {
      setError("A saved view with that name already exists.");
      return;
    }
    if (persist(views.map((view) => view.id === selected.id ? { ...view, name: normalizedName } : view))) {
      setError("");
    }
  };
  const deleteSelected = () => {
    if (!selected) return;
    if (persist(views.filter((view) => view.id !== selected.id))) {
      setSelectedId("");
      setName("");
    }
  };

  return <div className="saved-views-control" aria-label="Saved views">
    <select aria-label="Apply saved view" value={selectedId} disabled={!ready}
      onChange={(event) => {
        const id = event.target.value;
        setSelectedId(id);
        const view = views.find((entry) => entry.id === id);
        if (view) {
          setName(view.name);
          onApply(applySavedView(view));
        } else {
          setName("");
          onApply(structuredClone(DEFAULT_REQUEST_VIEW));
        }
      }}>
      <option value="">Default view</option>
      {views.map((view) => <option key={view.id} value={view.id}>{view.name}</option>)}
    </select>
    <form onSubmit={saveAs}>
      <label className="sr-only" htmlFor="saved-view-name">Saved view name</label>
      <input id="saved-view-name" value={name} maxLength={60} placeholder="Name this view"
        onChange={(event) => setName(event.target.value)} />
      <button type="submit" className="button button-quiet button-small" disabled={!ready}>Save as</button>
    </form>
    {selected && <>
      <button type="button" className="button button-quiet button-small" onClick={updateSelected}>Update</button>
      <button type="button" className="button button-quiet button-small" onClick={renameSelected}>Rename</button>
      <button type="button" className="button button-quiet button-small" onClick={deleteSelected}>Delete</button>
    </>}
    <span className="saved-view-local-note">Saved in this browser</span>
    {error && <span className="saved-view-error" role="alert">{error}</span>}
  </div>;
}
