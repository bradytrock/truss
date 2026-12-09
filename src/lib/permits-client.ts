"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { mapPermit, mapPermitEvent, mapPermitInspection, type Permit, type PermitEvent, type PermitInspection } from "@/lib/permits";

export async function postPermit(body: Record<string, unknown>) {
  const response = await fetch("/api/permits", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as { error?: string; permit?: Permit };
  if (!response.ok) throw new Error(payload.error || "Could not save the permit.");
  return payload;
}

export async function uploadPermitFile(file: File, path: string) {
  const form = new FormData();
  form.set("kind", "job-files");
  form.set("path", path);
  form.set("file", file);
  const response = await fetch("/api/storage/upload", { method: "POST", body: form });
  const payload = (await response.json().catch(() => ({}))) as { error?: string; path?: string; storagePath?: string; url?: string };
  if (!response.ok) throw new Error(payload.error || "Could not upload that file.");
  return {
    name: file.name,
    path: payload.path || payload.storagePath || path,
    url: payload.url || "",
  };
}

export function permitStoragePath(folder: string, file: File) {
  const clean = file.name.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^\.+/, "").slice(0, 80) || "file";
  return `permits/${folder}/${Date.now()}-${clean}`;
}

export function usePermits(jobId?: string) {
  const [permits, setPermits] = useState<Permit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      setPermits([]);
      setLoading(false);
      setError("");
      return;
    }
    setLoading(true);
    const supabase = createClient();
    let query = supabase.from("permits").select("*").order("created_at", { ascending: false });
    if (jobId) query = query.eq("job_id", jobId);
    const { data, error: loadError } = await query;
    if (loadError) {
      setError(loadError.message);
      setLoading(false);
      return;
    }
    setPermits((data ?? []).map((row) => mapPermit(row as unknown as Record<string, unknown>)).filter((item): item is Permit => Boolean(item)));
    setError("");
    setLoading(false);
  }, [jobId]);

  useEffect(() => {
    // The request resolves before any setState in reload().
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
    const onReload = () => void reload();
    window.addEventListener("permits:reload", onReload);
    return () => window.removeEventListener("permits:reload", onReload);
  }, [reload]);

  return { permits, loading, error, reload };
}

export function usePermitHistory(permitId: string | null) {
  const [inspections, setInspections] = useState<PermitInspection[]>([]);
  const [events, setEvents] = useState<PermitEvent[]>([]);

  const reload = useCallback(async () => {
    if (!permitId || !isSupabaseConfigured()) {
      setInspections([]);
      setEvents([]);
      return;
    }
    const supabase = createClient();
    const [inspectionRes, eventRes] = await Promise.all([
      supabase.from("permit_inspections").select("*").eq("permit_id", permitId).order("inspected_on", { ascending: false }),
      supabase.from("permit_events").select("*").eq("permit_id", permitId).order("created_at", { ascending: false }),
    ]);
    setInspections(
      (inspectionRes.data ?? [])
        .map((row) => mapPermitInspection(row as unknown as Record<string, unknown>))
        .filter((item): item is PermitInspection => Boolean(item)),
    );
    setEvents(
      (eventRes.data ?? [])
        .map((row) => mapPermitEvent(row as unknown as Record<string, unknown>))
        .filter((item): item is PermitEvent => Boolean(item)),
    );
  }, [permitId]);

  useEffect(() => {
    // The request resolves before any setState in reload().
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
  }, [reload]);

  return { inspections, events, reload };
}
