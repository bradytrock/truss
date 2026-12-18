"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { SettingsCard, SettingsPageHeader } from "@/components/settings-chrome";
import { useCrm } from "@/lib/crm-store";
import {
  deleteChecklistTemplate,
  fetchChecklistTemplates,
  saveChecklistTemplate,
} from "@/lib/photo-checklist-client";
import {
  PHOTO_CHECKLIST_MIGRATION,
  ROOF_REPLACEMENT_SEED_KEY,
  ROOF_REPLACEMENT_TEMPLATE,
  templateDraftError,
  type PhotoChecklistTemplate,
} from "@/lib/photo-checklist";
import { TRADE_LABELS, TRADES, type Trade } from "@/lib/types";
import { confirmDialog } from "@/components/ui/confirm-dialog";

type DraftItem = {
  key: string;
  id?: string;
  name: string;
  description: string;
  required: boolean;
};

type DraftTemplate = {
  key: string;
  id?: string;
  seedKey: string | null;
  name: string;
  description: string;
  trade: string;
  items: DraftItem[];
};

function blankItem(): DraftItem {
  return { key: crypto.randomUUID(), name: "", description: "", required: true };
}

function blankTemplate(seed?: typeof ROOF_REPLACEMENT_TEMPLATE): DraftTemplate {
  return {
    key: crypto.randomUUID(),
    seedKey: null,
    name: seed?.name ?? "",
    description: seed?.description ?? "",
    trade: seed?.trade ?? "any",
    items: seed
      ? seed.items.map((item) => ({
          key: crypto.randomUUID(),
          name: item.name,
          description: item.description,
          required: item.required,
        }))
      : [blankItem()],
  };
}

function toDraft(template: PhotoChecklistTemplate): DraftTemplate {
  return {
    key: template.id,
    id: template.id,
    seedKey: template.seedKey,
    name: template.name,
    description: template.description,
    trade: template.trade ?? "any",
    items: template.items.map((item) => ({
      key: item.id,
      id: item.id,
      name: item.name,
      description: item.description,
      required: item.required,
    })),
  };
}

const TRADE_OPTIONS = [
  { value: "any", label: "Any job" },
  ...TRADES.map((trade) => ({ value: trade, label: TRADE_LABELS[trade] })),
];

export function PhotoChecklistSettings() {
  const crm = useCrm();
  const [drafts, setDrafts] = useState<DraftTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const templates = await fetchChecklistTemplates();
      if (templates === "missing") {
        setSchemaMissing(true);
        setDrafts([]);
        return;
      }
      setSchemaMissing(false);
      setDrafts(templates.map(toDraft));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load photo checklists.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    void fetchChecklistTemplates()
      .then((templates) => {
        if (cancelled) return;
        if (templates === "missing") {
          setSchemaMissing(true);
          setDrafts([]);
          setLoading(false);
          return;
        }
        setSchemaMissing(false);
        setDrafts(templates.map(toDraft));
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setError(caught instanceof Error ? caught.message : "Could not load photo checklists.");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function patch(key: string, update: (draft: DraftTemplate) => DraftTemplate) {
    setDrafts((current) => current.map((draft) => (draft.key === key ? update(draft) : draft)));
  }

  async function save(draft: DraftTemplate) {
    const problem = templateDraftError(draft);
    if (problem) {
      toast.error(problem);
      return;
    }
    setBusyKey(draft.key);
    try {
      await saveChecklistTemplate(crm.user.companyId, {
        id: draft.id,
        name: draft.name,
        description: draft.description,
        trade: draft.trade === "any" ? null : (draft.trade as Trade),
        items: draft.items.map((item) => ({
          id: item.id,
          name: item.name,
          description: item.description,
          required: item.required,
        })),
      });
      toast.success("Photo checklist saved.");
      await load();
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : "Could not save the checklist.");
    } finally {
      setBusyKey(null);
    }
  }

  async function remove(draft: DraftTemplate) {
    if (!draft.id) {
      setDrafts((current) => current.filter((item) => item.key !== draft.key));
      return;
    }
    if (!(await confirmDialog(`Delete “${draft.name.trim() || "this checklist"}”? Jobs that already use it keep the shots they have.`))) {
      return;
    }
    setBusyKey(draft.key);
    try {
      await deleteChecklistTemplate(draft.id);
      toast.success("Photo checklist deleted.");
      await load();
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : "Could not delete the checklist.");
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-6">
      <SettingsPageHeader
        title="Photo checklists"
        description="Shots the crew has to capture on a job. A checklist can apply to one trade, or to every job. New jobs pick up the current list. Jobs that already have it keep their own copy."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="bg-white" onClick={() => setDrafts((current) => [blankTemplate(ROOF_REPLACEMENT_TEMPLATE), ...current])}>
              Start from roof replacement
            </Button>
            <Button type="button" onClick={() => setDrafts((current) => [blankTemplate(), ...current])}>
              <Plus data-icon="inline-start" />
              New checklist
            </Button>
          </div>
        }
      />
      {loading ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
      {schemaMissing ? (
        <p className="text-sm text-muted-foreground">
          Photo checklists need {PHOTO_CHECKLIST_MIGRATION} on this database.
        </p>
      ) : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {drafts.map((draft) => {
        const busy = busyKey === draft.key;
        return (
          <SettingsCard key={draft.key} className="space-y-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">
                {draft.name.trim() || "New checklist"}
                {draft.seedKey === ROOF_REPLACEMENT_SEED_KEY ? (
                  <span className="ml-2 text-xs font-normal text-muted-foreground">Default</span>
                ) : null}
              </p>
              <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void remove(draft)}>
                <Trash2 data-icon="inline-start" />
                Delete
              </Button>
            </div>
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_12rem]">
              <label className="text-sm">
                <span className="mb-1 block text-xs text-muted-foreground">Name</span>
                <Input value={draft.name} onChange={(event) => patch(draft.key, (row) => ({ ...row, name: event.target.value }))} />
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-xs text-muted-foreground">Trade</span>
                <Select
                  value={draft.trade}
                  onValueChange={(value) => {
                    if (value) patch(draft.key, (row) => ({ ...row, trade: value }));
                  }}
                  items={TRADE_OPTIONS}
                >
                  <SelectTrigger className="w-full bg-white" aria-label="Trade">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TRADE_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
            </div>
            <label className="block text-sm">
              <span className="mb-1 block text-xs text-muted-foreground">Description</span>
              <Textarea
                value={draft.description}
                rows={2}
                onChange={(event) => patch(draft.key, (row) => ({ ...row, description: event.target.value }))}
              />
            </label>
            <div className="space-y-3">
              {draft.items.map((item, index) => (
                <div key={item.key} className="grid gap-2 rounded-xl border p-3 md:grid-cols-[auto_minmax(0,1fr)]">
                  <div className="flex gap-1 md:flex-col">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Move ${item.name || "photo"} up`}
                      disabled={index === 0}
                      onClick={() =>
                        patch(draft.key, (row) => {
                          const items = [...row.items];
                          const [moved] = items.splice(index, 1);
                          if (!moved) return row;
                          items.splice(index - 1, 0, moved);
                          return { ...row, items };
                        })
                      }
                    >
                      <ChevronUp />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Move ${item.name || "photo"} down`}
                      disabled={index === draft.items.length - 1}
                      onClick={() =>
                        patch(draft.key, (row) => {
                          const items = [...row.items];
                          const [moved] = items.splice(index, 1);
                          if (!moved) return row;
                          items.splice(index + 1, 0, moved);
                          return { ...row, items };
                        })
                      }
                    >
                      <ChevronDown />
                    </Button>
                  </div>
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-3">
                      <Input
                        value={item.name}
                        placeholder="Photo name"
                        aria-label="Photo name"
                        className="min-w-48 flex-1"
                        onChange={(event) =>
                          patch(draft.key, (row) => ({
                            ...row,
                            items: row.items.map((entry) =>
                              entry.key === item.key ? { ...entry, name: event.target.value } : entry,
                            ),
                          }))
                        }
                      />
                      <label className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={item.required}
                          onCheckedChange={(value) =>
                            patch(draft.key, (row) => ({
                              ...row,
                              items: row.items.map((entry) =>
                                entry.key === item.key ? { ...entry, required: value === true } : entry,
                              ),
                            }))
                          }
                        />
                        Required
                      </label>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          patch(draft.key, (row) => ({
                            ...row,
                            items: row.items.filter((entry) => entry.key !== item.key),
                          }))
                        }
                      >
                        Remove
                      </Button>
                    </div>
                    <Input
                      value={item.description}
                      placeholder="Optional note for the crew"
                      aria-label="Photo note"
                      onChange={(event) =>
                        patch(draft.key, (row) => ({
                          ...row,
                          items: row.items.map((entry) =>
                            entry.key === item.key ? { ...entry, description: event.target.value } : entry,
                          ),
                        }))
                      }
                    />
                  </div>
                </div>
              ))}
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="bg-white"
                onClick={() => patch(draft.key, (row) => ({ ...row, items: [...row.items, blankItem()] }))}
              >
                <Plus data-icon="inline-start" />
                Add photo
              </Button>
            </div>
            <div>
              <Button type="button" disabled={busy} onClick={() => void save(draft)}>
                {busy ? "Saving…" : "Save checklist"}
              </Button>
            </div>
          </SettingsCard>
        );
      })}
    </div>
  );
}
