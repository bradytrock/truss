"use client";

import dynamic from "next/dynamic";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Phone, X } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { CommandMapBar } from "@/components/command-map-bar";
import { CommandMapPanel, type CommandStormRow } from "@/components/command-map-panel";
import { JobRecordWindow } from "@/components/job-window";
import {
  mapJobStage,
  sortMapJobs,
  type MapJobHail,
  type MapListSort,
} from "@/components/map-job-list";
import { ErrorBanner, LoadingScreen } from "@/components/page-chrome";
import { useCrm } from "@/lib/crm-store";
import { jobAddress, isDeletedJob } from "@/lib/job-record";
import { formatDateShort, initials } from "@/lib/format";
import {
  addressNeedsGeocode,
  crewFreshness,
  GEO_WATCH_COARSE,
  GEO_WATCH_PRECISE,
  geoShareErrorMessage,
  jobHasCoords,
  jobMatchesMapSearch,
  jobMatchesProjectYear,
  parseMapYear,
  projectYears,
  shouldPostPresence,
  shouldStopSharingOnGeoError,
  staffIdsForLiveMap,
  visibleCrew,
  workPinColor,
  workPinLabel,
  type CrewFreshness,
  type MapCrewPing,
} from "@/lib/project-map";
import { missingStormMapMessage } from "@/lib/supabase/schema-errors";
import { alertChips, alertKind, type AlertChip } from "@/lib/weather/alerts";
import { loadStormLayers, sendStormTexts } from "@/lib/weather/client";
import { milesBetween, pointInGeometry } from "@/lib/weather/geometry";
import { hailBin } from "@/lib/weather/hail";
import { formatChicagoClock, formatChipDate, hailAtPoint, headerHit, nearestRadarSite, type HailPopupHit } from "@/lib/weather/hail-point";
import { hailClaimNote } from "@/lib/weather/overlays";
import type { StormLayers } from "@/lib/weather/types";
import { isCompanyLeader, staffForReports } from "@/lib/visibility";
import { type WorkColumn } from "@/lib/work-board";
import { type Job } from "@/lib/types";
import type { CrewOnSite, StormJobPin } from "@/components/storm-popup/job-pin-popup";
import { cn } from "@/lib/utils";

/** A crew phone this close to a job site counts as checked in there. */
const ON_SITE_MILES = 0.25;
/** Storm cells move; re-read the picture this often while the page is open. */
const LAYER_REFRESH_MS = 5 * 60 * 1000;

const StormMap = dynamic(
  () => import("@/components/storm-map").then((mod) => mod.StormMap),
  { ssr: false, loading: () => <div className="flex h-full min-h-0 items-center justify-center text-sm text-[#706e6b]">Loading the map…</div> },
);

export default function MapPage() {
  return (
    <Suspense fallback={<LoadingScreen />}>
      <MapPageInner />
    </Suspense>
  );
}

function MapPageInner() {
  const crm = useCrm();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [coords, setCoords] = useState<Record<string, { lat: number; lng: number; geocodeQuery: string }>>({});
  const [crew, setCrew] = useState<MapCrewPing[]>([]);
  const [showProjects, setShowProjects] = useState(true);
  const [showCrew, setShowCrew] = useState(true);
  const [showWeather, setShowWeather] = useState(true);
  const [showHail, setShowHail] = useState(true);
  const [showOutlook, setShowOutlook] = useState(true);
  const [showWarnings, setShowWarnings] = useState(true);
  const [showCells, setShowCells] = useState(true);
  const [radarFull, setRadarFull] = useState(false);
  const [listTab, setListTab] = useState<"jobs" | "storms" | "warnings">("jobs");
  const [inSwath, setInSwath] = useState(false);
  const [hiddenStorms, setHiddenStorms] = useState<string[]>([]);
  const [stormFocus, setStormFocus] = useState<{ key: string; lat: number; lng: number } | null>(null);
  const [radarLabel, setRadarLabel] = useState("Now");
  const [texting, setTexting] = useState(false);
  const [stormLayers, setStormLayers] = useState<StormLayers | null>(null);
  const [swathError, setSwathError] = useState("");
  const [sharing, setSharing] = useState(false);
  const [mapError, setMapError] = useState("");
  const [geocoding, setGeocoding] = useState(false);
  const [query, setQuery] = useState("");
  const [stages, setStages] = useState<WorkColumn[]>([]);
  const [sort, setSort] = useState<MapListSort>("recent");
  const [listOpen, setListOpen] = useState(false);
  const geocodeTried = useRef(new Set<string>());
  const shareWatch = useRef<number | null>(null);
  const lastPresenceAt = useRef<number | null>(null);
  const popupOpen = useRef(false);
  const radarDeskRef = useRef<HTMLDivElement>(null);
  const selectedStaffId = searchParams.get("crew");
  const jobId = searchParams.get("job");
  const [recordJobId, setRecordJobId] = useState<string | null>(null);

  const jobs = useMemo(
    () =>
      (crm.jobs ?? []).filter((job) => !isDeletedJob(job)).map((job) => {
        const extra = coords[job.id];
        return extra ? { ...job, lat: extra.lat, lng: extra.lng, geocodeQuery: extra.geocodeQuery } : job;
      }),
    [coords, crm.jobs],
  );

  const years = useMemo(() => projectYears(jobs), [jobs]);
  const year = parseMapYear(searchParams.get("year"), years);
  const yearJobs = useMemo(() => jobs.filter((job) => jobMatchesProjectYear(job, year)), [jobs, year]);
  const searchedJobs = useMemo(
    () =>
      yearJobs.filter((job) => {
        const homeowner = crm.getContact(job.primaryContactId)?.name?.trim() || "";
        return jobMatchesMapSearch(job, query, [homeowner, jobAddress(job)]);
      }),
    [crm, query, yearJobs],
  );
  const stageCounts = useMemo(() => {
    const counts: Partial<Record<WorkColumn, number>> = {};
    for (const job of searchedJobs) {
      const column = mapJobStage(job, crm.opportunities);
      counts[column] = (counts[column] ?? 0) + 1;
    }
    return counts;
  }, [crm.opportunities, searchedJobs]);
  const hailByJobId = useMemo(() => {
    const map = new Map<string, MapJobHail>();
    const storms = stormLayers?.hailSwaths ?? [];
    if (!storms.length) return map;
    for (const job of searchedJobs) {
      if (!jobHasCoords(job) || job.lat == null || job.lng == null) continue;
      const top = headerHit(hailAtPoint(storms, job.lat, job.lng));
      if (!top) continue;
      map.set(job.id, {
        inches: top.maxBandIn,
        date: formatChipDate(top.storm.stormDate),
        color: hailBin(top.maxBandIn)?.color ?? "#7e22ce",
      });
    }
    return map;
  }, [searchedJobs, stormLayers]);
  const swathJobCount = useMemo(
    () => searchedJobs.filter((job) => hailByJobId.has(job.id)).length,
    [hailByJobId, searchedJobs],
  );
  const stormRows = useMemo(() => commandStormRows(stormLayers?.hailSwaths ?? [], hiddenStorms), [hiddenStorms, stormLayers]);
  const listedJobs = useMemo(() => {
    const filtered = searchedJobs.filter((job) => {
      if (stages.length && !stages.includes(mapJobStage(job, crm.opportunities))) return false;
      if (inSwath && !hailByJobId.has(job.id)) return false;
      return true;
    });
    return sortMapJobs(filtered, sort);
  }, [crm.opportunities, hailByJobId, inSwath, searchedJobs, sort, stages]);
  const mappedJobs = useMemo(() => listedJobs.filter(jobHasCoords), [listedJobs]);
  const needGeocode = useMemo(() => yearJobs.filter(addressNeedsGeocode), [yearJobs]);
  const selectedJob = jobId ? jobs.find((job) => job.id === jobId) ?? crm.getJob(jobId) : undefined;
  const recordJob = recordJobId
    ? jobs.find((job) => job.id === recordJobId) ?? crm.getJob(recordJobId)
    : undefined;

  const viewer = crm.effectiveStaff;
  const visibleStaffIds = useMemo(() => {
    if (!viewer) return new Set<string>();
    return staffIdsForLiveMap(
      staffForReports(viewer, crm.book.staff).map((member) => member.id),
      [viewer.id, crm.user.staffId],
    );
  }, [crm.book.staff, crm.user.staffId, viewer]);

  const liveCrew = useMemo(() => {
    const now = Date.now();
    return visibleCrew(crew, now)
      .filter((row) => !visibleStaffIds.size || visibleStaffIds.has(row.staffId))
      .map((row) => ({
        ...row,
        name: crm.book.staff.find((member) => member.id === row.staffId)?.name || row.name,
        freshness: crewFreshness(row.updatedAt, now),
        updatedLabel: relativeTime(row.updatedAt, now),
      }));
  }, [crm.book.staff, crew, visibleStaffIds]);

  const selectedCrew = liveCrew.find((row) => row.staffId === selectedStaffId);

  const replaceParams = useCallback(
    (mutate: (params: URLSearchParams) => void) => {
      const params = new URLSearchParams(searchParams.toString());
      mutate(params);
      const qs = params.toString();
      router.replace(qs ? `/map?${qs}` : "/map", { scroll: false });
    },
    [router, searchParams],
  );

  const setYear = useCallback(
    (next: number | "all") => {
      replaceParams((params) => {
        params.set("year", String(next));
        params.delete("job");
      });
      setRecordJobId(null);
    },
    [replaceParams],
  );

  const selectJob = useCallback(
    (id: string) => {
      setRecordJobId(null);
      replaceParams((params) => {
        params.set("job", id);
        params.delete("crew");
      });
    },
    [replaceParams],
  );

  const selectCrew = useCallback(
    (id: string) => {
      replaceParams((params) => {
        params.set("crew", id);
        params.delete("job");
      });
    },
    [replaceParams],
  );

  const toggleStage = useCallback((column: WorkColumn) => {
    setStages((current) =>
      current.includes(column) ? current.filter((item) => item !== column) : [...current, column],
    );
  }, []);

  const clearJob = useCallback(() => {
    setRecordJobId(null);
    replaceParams((params) => {
      params.delete("job");
    });
  }, [replaceParams]);

  const openJobRecord = useCallback((id: string) => {
    setRecordJobId(id);
    replaceParams((params) => {
      params.set("job", id);
      params.delete("crew");
    });
  }, [replaceParams]);

  const closeJobRecord = useCallback(() => {
    setRecordJobId(null);
  }, []);

  const loadCrew = useCallback(async () => {
    const response = await fetch("/api/map/presence", { cache: "no-store" });
    const json = (await response.json()) as { crew?: MapCrewPing[]; error?: string; missing?: boolean };
    if (json.missing) {
      setMapError(missingStormMapMessage());
      return;
    }
    if (!response.ok) {
      setMapError(json.error || "Could not load crew locations.");
      return;
    }
    setCrew(json.crew ?? []);
    if (json.error) setMapError(json.error);
  }, []);

  const geocodeMissing = useCallback(async () => {
    const pending = needGeocode.filter((job) => !geocodeTried.current.has(job.id));
    if (!pending.length) return;
    for (const job of pending) geocodeTried.current.add(job.id);
    setGeocoding(true);
    try {
      const response = await fetch("/api/map/geocode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobIds: pending.map((job) => job.id) }),
      });
      const json = (await response.json()) as {
        jobs?: Array<{ id: string; lat: number; lng: number; geocodeQuery: string }>;
        error?: string;
        missing?: boolean;
      };
      if (json.missing) {
        setMapError(missingStormMapMessage());
        return;
      }
      if (!response.ok) {
        setMapError(json.error || "Could not place those job sites.");
        return;
      }
      if (json.jobs?.length) {
        setCoords((prev) => {
          const next = { ...prev };
          for (const row of json.jobs ?? []) next[row.id] = row;
          return next;
        });
      }
    } finally {
      setGeocoding(false);
    }
  }, [needGeocode]);

  useEffect(() => {
    if (!crm.hydrated) return;
    void loadCrew();
    const timer = window.setInterval(() => void loadCrew(), 15000);
    return () => window.clearInterval(timer);
  }, [crm.hydrated, loadCrew]);

  useEffect(() => {
    if (!crm.hydrated || geocoding || !needGeocode.length) return;
    void geocodeMissing();
  }, [crm.hydrated, geocodeMissing, geocoding, needGeocode.length]);

  const stopSharing = useCallback(() => {
    if (shareWatch.current != null && navigator.geolocation) {
      navigator.geolocation.clearWatch(shareWatch.current);
    }
    shareWatch.current = null;
    setSharing(false);
  }, []);

  const startSharing = useCallback(() => {
    if (!navigator.geolocation) {
      setMapError(geoShareErrorMessage({ unsupported: true }));
      return;
    }
    if (typeof window !== "undefined" && !window.isSecureContext) {
      setMapError(geoShareErrorMessage({ insecure: true }));
      return;
    }
    setSharing(true);
    setMapError("");
    const watch = (options: PositionOptions, fallback: PositionOptions | null) => {
      if (shareWatch.current != null) navigator.geolocation.clearWatch(shareWatch.current);
      shareWatch.current = navigator.geolocation.watchPosition(
        (position) => {
          const now = Date.now();
          if (!shouldPostPresence(lastPresenceAt.current, now)) return;
          lastPresenceAt.current = now;
          void fetch("/api/map/presence", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              lat: position.coords.latitude,
              lng: position.coords.longitude,
              accuracy: position.coords.accuracy,
              heading: Number.isFinite(position.coords.heading) ? position.coords.heading : null,
            }),
          }).then((response) => {
            if (response.ok) void loadCrew();
          });
        },
        (error) => {
          setMapError(geoShareErrorMessage({ code: error.code }));
          if (shouldStopSharingOnGeoError(error.code)) {
            stopSharing();
            return;
          }
          if (fallback) watch(fallback, null);
        },
        options,
      );
    };
    watch(GEO_WATCH_PRECISE, GEO_WATCH_COARSE);
  }, [loadCrew, stopSharing]);

  useEffect(() => () => stopSharing(), [stopSharing]);

  const pins = useMemo(() => mapPins(crm, mappedJobs), [crm, mappedJobs]);
  const crewSites = useMemo(() => {
    const sites: Record<string, CrewOnSite> = {};
    for (const person of liveCrew) {
      if (person.freshness !== "live") continue;
      let best: { id: string; miles: number } | null = null;
      for (const pin of pins) {
        const miles = milesBetween(person, pin);
        if (miles <= ON_SITE_MILES && (!best || miles < best.miles)) best = { id: pin.id, miles };
      }
      if (best && !sites[best.id]) sites[best.id] = { name: person.name, sinceLabel: person.updatedLabel };
    }
    return sites;
  }, [liveCrew, pins]);
  const radarSite = useMemo(() => {
    const fromSwath = stormLayers?.hailSwaths?.[0]?.radarSite;
    if (fromSwath) return fromSwath;
    const pin = pins[0];
    return pin ? nearestRadarSite(pin.lat, pin.lng) : "NEXRAD";
  }, [pins, stormLayers]);
  const alertNotes = useMemo(() => {
    const notes = new Map<string, AlertChip[]>();
    const alerts = stormLayers?.alerts ?? [];
    for (const pin of pins) {
      const hits = alerts.filter((alert) => pointInGeometry(pin.lng, pin.lat, alert.geometry));
      const chips = alertChips(hits);
      if (chips.length) notes.set(pin.id, chips);
    }
    return notes;
  }, [pins, stormLayers]);
  const watchWarningCount = useMemo(
    () =>
      (stormLayers?.alerts ?? []).filter((alert) => {
        const kind = alert.kind ?? alertKind(alert.event);
        return kind === "warning" || kind === "watch";
      }).length,
    [stormLayers],
  );

  useEffect(() => {
    if (!crm.hydrated) return;
    let cancel = false;
    const points = mappedJobs.map((job) => ({
      id: job.id,
      lat: job.lat as number,
      lng: job.lng as number,
      state: job.state,
    }));
    const states = [crm.company.state, ...points.map((point) => point.state || "")];
    const load = (force: boolean) =>
      loadStormLayers(points, states, force)
        .then((layers) => {
          if (cancel) return;
          setStormLayers(layers);
          setSwathError(layers.errors.find((item) => /hail/i.test(item)) ?? "");
        })
        .catch((error: unknown) => {
          if (cancel) return;
          if (!force) setStormLayers(null);
          setSwathError(error instanceof Error ? error.message : "The hail swath did not load.");
        });
    void load(false);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(true);
    }, LAYER_REFRESH_MS);
    return () => {
      cancel = true;
      window.clearInterval(timer);
    };
  }, [crm.company.state, crm.hydrated, mappedJobs]);

  const leaveRadar = useCallback(() => {
    setRadarFull(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  }, []);

  const enterRadar = useCallback(() => {
    setRadarFull(true);
    const node = radarDeskRef.current;
    if (node?.requestFullscreen) void node.requestFullscreen().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!radarFull) return;
    const onChange = () => {
      if (!document.fullscreenElement) setRadarFull(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || popupOpen.current) return;
      leaveRadar();
    };
    document.addEventListener("fullscreenchange", onChange);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [leaveRadar, radarFull]);

  if (!crm.hydrated) return <LoadingScreen />;

  const selectedOpportunity = selectedJob?.opportunityId ? crm.getOpportunity(selectedJob.opportunityId) : undefined;
  const selectedPhone = selectedJob ? crm.getContact(selectedJob.primaryContactId)?.phone?.trim() || "" : "";

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {crm.hydrateError ? <ErrorBanner message={crm.hydrateError} onRetry={() => void crm.reload()} /> : null}
      {mapError ? <ErrorBanner message={mapError} onRetry={() => { setMapError(""); void loadCrew(); void geocodeMissing(); }} /> : null}
      <div
        ref={radarDeskRef}
        className={cn(
          "relative min-h-0 flex-1 bg-[#efece6]",
          radarFull && "fixed inset-0 z-[70]",
        )}
      >
          <StormMap
            pins={pins}
            showRadar={showWeather}
            showHail={showHail}
            showOutlook={showOutlook}
            showWarnings={showWarnings}
            showPins={showProjects}
            showCells={showCells}
            crew={liveCrew}
            crewSites={crewSites}
            showCrew={showCrew}
            selectedStaffId={selectedStaffId}
            onSelectCrew={selectCrew}
            canNotify={isCompanyLeader(crm.user.role)}
            focusId={jobId}
            outlooks={stormLayers?.outlooks}
            alerts={stormLayers?.alerts}
            reports={stormLayers?.reports}
            cells={stormLayers?.cells}
            liveStorms={stormLayers?.hailSwaths}
            swathReady={stormLayers != null && !swathError}
            swathNote={swathCaption(stormLayers, swathError)}
            embedded
            fullscreen={radarFull}
            radarSite={radarSite}
            hiddenStormIds={hiddenStorms}
            focusPoint={stormFocus}
            onRadarFrame={(frame) => setRadarLabel(frame.label)}
            onPopupChange={(open) => {
              popupOpen.current = open;
            }}
            fitTo="pins"
            fitKey={`${year}|${query}|${stages.join(",")}|${inSwath}|${showProjects}|${showCrew}|${showHail}|${pins.length}|${liveCrew.length}`}
            onDropLead={(lat, lng) => dropLead(crm, lat, lng)}
            onOpenJob={openJobRecord}
            onWarnCrew={() => textCrew(setTexting)}
            onNotifyWarning={() => textCrew(setTexting)}
            onAttachHail={(id, hit) => attachHail(crm, id, hit)}
          />
          <div className="absolute inset-x-3 top-3 z-30">
            <CommandMapBar
              query={query}
              onQuery={setQuery}
              showRadar={showWeather}
              showHail={showHail}
              showWarnings={showWarnings}
              showOutlook={showOutlook}
              showCells={showCells}
              showPins={showProjects}
              showCrew={showCrew}
              onLayer={(layer, next) => {
                if (layer === "radar") setShowWeather(next);
                else if (layer === "warnings") setShowWarnings(next);
                else if (layer === "hail") setShowHail(next);
                else if (layer === "pins") setShowProjects(next);
                else if (layer === "cells") setShowCells(next);
                else setShowOutlook(next);
              }}
              onToggleCrew={() => setShowCrew((value) => !value)}
              warningCount={watchWarningCount}
              jobCount={searchedJobs.length}
              radarSite={radarSite}
              radarLabel={radarLabel}
              fullscreen={radarFull}
              onToggleFullscreen={() => (radarFull ? leaveRadar() : enterRadar())}
              sharing={sharing}
              onToggleShare={sharing ? stopSharing : startSharing}
            />
          </div>
          <div
            className={cn(
              "absolute z-20 flex min-h-0 flex-col overflow-hidden rounded-2xl border border-black/5 bg-white shadow-[0_12px_40px_rgba(0,0,0,0.14)]",
              listOpen ? "inset-x-3 bottom-3 h-[62%]" : "inset-x-3 bottom-3 h-[9.5rem]",
              "lg:inset-x-auto lg:top-[4.75rem] lg:bottom-24 lg:left-3 lg:h-auto lg:w-[22.5rem]",
            )}
          >
            <CommandMapPanel
              expanded={listOpen}
              onToggleExpanded={() => setListOpen((value) => !value)}
              tab={listTab}
              onTab={(tab) => {
                setListTab(tab);
                if (tab !== "jobs") setListOpen(true);
              }}
              jobCount={searchedJobs.length}
              stormCount={stormRows.length}
              warningCount={watchWarningCount}
              jobs={listedJobs}
              opportunities={crm.opportunities}
              hailByJob={hailByJobId}
              hailReady={stormLayers != null && !swathError}
              selectedJobId={jobId}
              notes={alertNotes}
              onSelectJob={(id) => {
                selectJob(id);
                setListOpen(false);
              }}
              swathCount={swathJobCount}
              inSwath={inSwath}
              onToggleSwath={() => setInSwath((value) => !value)}
              stages={stages}
              onToggleStage={toggleStage}
              stageCounts={stageCounts}
              year={year}
              years={years}
              onYear={setYear}
              sort={sort}
              onSort={setSort}
              storms={stormRows}
              onFocusStorm={(storm) => {
                setStormFocus({ key: `${storm.id}:${Date.now()}`, lat: storm.lat, lng: storm.lng });
                setListOpen(false);
              }}
              onToggleStorm={(id) => {
                setHiddenStorms((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
              }}
              swathNote={swathCaption(stormLayers, swathError)}
              alerts={stormLayers?.alerts ?? []}
              alertJobs={pins.map((pin) => ({ id: pin.id, title: pin.customer || pin.name, address: pin.address, lat: pin.lat, lng: pin.lng }))}
              canTextCrew={isCompanyLeader(crm.user.role)}
              texting={texting}
              textCrew={() => void textCrew(setTexting)}
              footer={selectedCrew ? (
                <div className="px-1 pb-2">
                  <CrewCard
                    name={selectedCrew.name}
                    freshness={selectedCrew.freshness}
                    updatedLabel={selectedCrew.updatedLabel}
                    nearby={nearbyJobs(listedJobs, selectedCrew.lat, selectedCrew.lng)}
                    onSelectJob={selectJob}
                  />
                </div>
              ) : null}
            />
          </div>
          {selectedJob ? (
            <div className={cn("absolute right-3 z-20 hidden lg:block", "bottom-24")}>
              <SelectedJobCard
                job={selectedJob}
                stage={workPinLabel(selectedJob, selectedOpportunity)}
                stageColor={workPinColor(selectedJob, selectedOpportunity)}
                phone={selectedPhone}
                onOpen={() => openJobRecord(selectedJob.id)}
                onClose={clearJob}
              />
            </div>
          ) : null}
          {geocoding || needGeocode.length ? (
            <p className="pointer-events-none absolute bottom-24 left-3 z-20 rounded-full bg-white/95 px-3 py-1 text-xs text-[#706e6b] shadow-sm lg:left-[24.5rem]">
              {geocoding ? "Mapping sites…" : `${needGeocode.length} still looking up`}
            </p>
          ) : null}
        </div>
      {recordJob ? <JobRecordWindow key={recordJob.id} job={recordJob} onClose={closeJobRecord} /> : null}
    </div>
  );
}

function SelectedJobCard({
  job,
  stage,
  stageColor,
  phone,
  onOpen,
  onClose,
}: {
  job: Job;
  stage: string;
  stageColor: string;
  phone: string;
  onOpen: () => void;
  onClose: () => void;
}) {
  const address = jobAddress(job);
  const raw = job.startDate || job.geocodedAt || job.substantialCompletion || "";
  const dateLabel = raw && formatDateShort(raw) !== "—" ? formatDateShort(raw) : "";
  const tel = phone.replace(/[^\d+]/g, "");
  return (
    <div className="w-[min(19rem,calc(100vw-1.5rem))] rounded-xl border bg-background p-3 shadow-lg">
      <div className="flex items-start justify-between gap-2">
        <p className="font-semibold text-[#181818]">{job.name.trim() || address || "Untitled"}</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close job details"
          className="text-muted-foreground hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>
      <p className="mt-1 text-sm text-[#706e6b]">{address || "No site yet"}</p>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="inline-flex min-w-0 items-center gap-1.5 text-xs">
          <span className="size-2 shrink-0 rounded-full" style={{ background: stageColor }} />
          <span className="truncate font-medium">{stage}</span>
          {job.code ? <span className="truncate font-mono text-[#706e6b]">{job.code}</span> : null}
        </span>
        {dateLabel ? <span className="shrink-0 text-xs text-[#706e6b]">{dateLabel}</span> : null}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <Button onClick={onOpen}>Open job</Button>
        {address ? (
          <a
            href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: "outline" })}
          >
            Directions
          </a>
        ) : null}
        {tel ? (
          <a
            href={`tel:${tel}`}
            aria-label={`Call ${phone}`}
            className={buttonVariants({ variant: "outline", size: "icon" })}
          >
            <Phone />
          </a>
        ) : null}
      </div>
    </div>
  );
}

function CrewCard({
  name,
  freshness,
  updatedLabel,
  nearby,
  onSelectJob,
}: {
  name: string;
  freshness: CrewFreshness;
  updatedLabel: string;
  nearby: Job[];
  onSelectJob: (id: string) => void;
}) {
  return (
    <div className="border border-[#c9c9c9] bg-white px-4 py-3 shadow-[0_2px_2px_rgba(0,0,0,0.05)]">
      <div className="flex items-center gap-2">
        <span className={`flex size-8 items-center justify-center rounded-full text-xs font-semibold text-white ${freshness === "live" ? "bg-[#111]" : "bg-[#6b7280]"}`}>
          {initials(name) || "?"}
        </span>
        <div>
          <p className="font-medium text-[#181818]">{name}</p>
          <p className="text-xs text-[#706e6b]">{freshness === "live" ? "Live" : "Last seen"} · {updatedLabel}</p>
        </div>
      </div>
      {nearby.length ? (
        <div className="mt-3 space-y-1.5">
          <p className="text-[11px] font-semibold tracking-wide text-[#706e6b] uppercase">Jobs near them</p>
          {nearby.map((job) => (
            <button
              key={job.id}
              type="button"
              onClick={() => onSelectJob(job.id)}
              className="block w-full text-left text-sm text-[#181818] hover:underline"
            >
              {job.code || job.name}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function swathCaption(layers: StormLayers | null, error: string) {
  if (!layers) return error || "Reading the NOAA hail grid…";
  if (error && !layers.hailSwaths?.length) return error;
  if (!layers.hailSwaths?.length) return "No penny-size hail in the last 24 hours.";
  if (layers.swathValid && !Number.isNaN(Date.parse(layers.swathValid))) {
    return `NOAA MRMS · last 24 hours · through ${formatChicagoClock(layers.swathValid)}`;
  }
  return "NOAA MRMS · last 24 hours";
}

function mapPins(crm: ReturnType<typeof useCrm>, jobs: Job[]): StormJobPin[] {
  return jobs.filter(jobHasCoords).map((job) => {
    const opportunity = job.opportunityId ? crm.opportunities.find((item) => item.id === job.opportunityId) : undefined;
    const contact = crm.contacts.find((item) => item.id === job.primaryContactId);
    return {
      id: job.id,
      code: job.code,
      name: job.name,
      customer: contact?.name?.trim() || job.name,
      address: jobAddress(job),
      city: job.city?.trim() || "",
      lat: job.lat as number,
      lng: job.lng as number,
      color: workPinColor(job, opportunity),
      stage: workPinLabel(job, opportunity),
      phone: contact?.phone?.trim() || "",
    };
  });
}

/** The radar hail estimate goes on the job as a note the adjuster can read. */
async function attachHail(crm: ReturnType<typeof useCrm>, jobId: string, hit: HailPopupHit) {
  const job = crm.getJob(jobId);
  await crm.addActivity({
    entityType: "job",
    entityId: jobId,
    type: "note",
    body: hailClaimNote(hit, job ? jobAddress(job) : ""),
  });
  toast.success("Hail report attached to the job.");
}

async function dropLead(crm: ReturnType<typeof useCrm>, lat: number, lng: number) {
  let place = {
    street: "",
    city: "",
    state: crm.company.state || "",
    postalCode: "",
    label: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
  };
  try {
    const response = await fetch(`/api/map/reverse?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`);
    if (response.ok) {
      const body = (await response.json()) as typeof place;
      if (body.label) place = body;
    }
  } catch {
    place = { ...place };
  }
  const created = await crm.addOpportunity({
    name: place.street ? `Storm lead · ${place.street}` : "Storm lead",
    clientId: null,
    primaryContactId: "",
    stage: "pursuing",
    value: 0,
    bidDueAt: null,
    preBidWalkAt: null,
    location: place.label,
    projectType: "roofing",
    market: "residential",
    deliveryMethod: "insurance_claim",
    estimator: crm.user.name,
    ownerStaffId: crm.user.staffId,
    nextStep: "Call the homeowner.",
    leadSource: "storm",
    referralContactId: null,
    street: place.street,
    city: place.city,
    state: place.state,
    postalCode: place.postalCode,
    notes: `Dropped on the map at ${lat.toFixed(4)}, ${lng.toFixed(4)}.`,
  });
  if (created.costingJob) {
    const saved = await crm.updateJob(created.costingJob.id, {
      lat,
      lng,
      street: place.street,
      city: place.city,
      state: place.state,
      postalCode: place.postalCode,
      location: place.label,
      geocodedAt: new Date().toISOString(),
      geocodeQuery: place.label,
      ownerStaffId: crm.user.staffId,
      projectManager: crm.user.name,
    });
    if (!saved) return;
  }
  toast.success("Lead dropped.");
}

async function textCrew(setSending: (value: boolean) => void) {
  setSending(true);
  try {
    const result = await sendStormTexts();
    if (result.skipped) toast.message(result.skipped);
    else if ((result.texts ?? 0) === 0) toast.message("Nobody new to text. Warnings already went out, or none cover a job.");
    else if ((result.mocked ?? 0) > 0 && result.mocked === result.texts) toast.message("Office text isn't connected, so the message was not delivered.");
    else toast.success(`Texted ${result.texts}.`);
  } catch (err) {
    toast.error(err instanceof Error ? err.message : "The storm text did not send.");
  } finally {
    setSending(false);
  }
}

function commandStormRows(
  storms: Array<{ id: string; stormMaxIn: number; stormDate: string; radarSite: string; track: Array<[number, number]> }>,
  hidden: string[],
): CommandStormRow[] {
  return storms.map((storm) => {
    const mid = storm.track[Math.floor(storm.track.length / 2)] ?? storm.track[0];
    return {
      id: storm.id,
      inches: storm.stormMaxIn,
      color: hailBin(storm.stormMaxIn)?.color ?? "#dc2626",
      date: formatChipDate(storm.stormDate),
      site: storm.radarSite || "NEXRAD",
      lat: mid ? mid[1] : 32.9,
      lng: mid ? mid[0] : -97.15,
      hidden: hidden.includes(storm.id),
    };
  });
}

function nearbyJobs(jobs: Job[], lat: number, lng: number) {
  return jobs
    .filter(jobHasCoords)
    .map((job) => ({ job, miles: haversineMiles(lat, lng, job.lat as number, job.lng as number) }))
    .filter((row) => row.miles <= 8)
    .sort((left, right) => left.miles - right.miles)
    .slice(0, 4)
    .map((row) => row.job);
}

function haversineMiles(lat1: number, lng1: number, lat2: number, lng2: number) {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function relativeTime(value: string, now = Date.now()) {
  const at = Date.parse(value);
  if (!Number.isFinite(at)) return "unknown";
  const minutes = Math.max(0, Math.round((now - at) / 60000));
  if (minutes < 1) return "just now";
  if (minutes === 1) return "1 min ago";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours === 1 ? "1 hr ago" : `${hours} hr ago`;
}

