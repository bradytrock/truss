"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SettingsPageHeader } from "@/components/settings-chrome";
import { SettingsAdminGate } from "@/components/settings-nav";
import type { ScopeRule } from "@/lib/scope-review/types";
import { SCOPE_PACKET_FRAMING } from "@/lib/scope-review/no-send";

function ScopeRulesForm() {
  const [rules, setRules] = useState<ScopeRule[]>([]);
  const [photoAnalysisEnabled, setPhotoAnalysisEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const response = await fetch("/api/insurance/scope?rules=1");
      const body = (await response.json().catch(() => ({}))) as { rules?: ScopeRule[]; photoAnalysisEnabled?: boolean; error?: string };
      if (!response.ok) {
        setError(body.error || "Could not load scope rules.");
        setLoading(false);
        return;
      }
      setRules(body.rules ?? []);
      setPhotoAnalysisEnabled(body.photoAnalysisEnabled === true);
      setLoading(false);
    })();
  }, []);

  function patch(key: string, partial: Partial<ScopeRule>) {
    setRules((current) => current.map((rule) => (rule.key === key ? { ...rule, ...partial } : rule)));
  }

  async function save() {
    setSaving(true);
    try {
      const response = await fetch("/api/insurance/scope", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rules, photoAnalysisEnabled }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        toast.error(body.error || "Could not save scope rules.");
        return;
      }
      toast.success("Scope rules saved.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <SettingsPageHeader
        title="Scope rules"
        description="Quantities come from the job measurements. These rules set waste, citations, and the company price used when the carrier scope has no unit price."
      />
      <p className="max-w-2xl text-sm text-muted-foreground">{SCOPE_PACKET_FRAMING}</p>
      {loading ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={photoAnalysisEnabled} onCheckedChange={(value) => setPhotoAnalysisEnabled(value === true)} />
        Analyze job photos with AI. Draft notes stay labeled until someone accepts them. Uploads are not blocked.
      </label>
      <div className="space-y-4">
        {rules.map((rule) => (
          <article key={rule.key} className="space-y-3 rounded-xl border bg-card p-4">
            <label className="flex items-center gap-2 text-sm font-medium">
              <Checkbox checked={rule.enabled} onCheckedChange={(value) => patch(rule.key, { enabled: value === true })} />
              {rule.label}
            </label>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="text-sm">
                <span className="mb-1 block text-xs text-muted-foreground">Company unit price</span>
                <Input
                  type="number"
                  min={0}
                  value={rule.companyPrice ?? ""}
                  placeholder="Blank when the carrier price is missing"
                  onChange={(event) => patch(rule.key, { companyPrice: event.target.value === "" ? null : Number(event.target.value) })}
                />
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-xs text-muted-foreground">Citation source</span>
                <Input value={rule.citation.source} onChange={(event) => patch(rule.key, { citation: { ...rule.citation, source: event.target.value } })} />
              </label>
            </div>
            <label className="block text-sm">
              <span className="mb-1 block text-xs text-muted-foreground">Citation</span>
              <Textarea value={rule.citation.text} rows={2} onChange={(event) => patch(rule.key, { citation: { ...rule.citation, text: event.target.value } })} />
            </label>
            <div className="grid gap-3 md:grid-cols-3">
              {Object.entries(rule.params).map(([key, value]) =>
                typeof value === "number" ? (
                  <label key={key} className="text-sm">
                    <span className="mb-1 block text-xs text-muted-foreground">{key}</span>
                    <Input
                      type="number"
                      value={value}
                      onChange={(event) => patch(rule.key, { params: { ...rule.params, [key]: Number(event.target.value) } })}
                    />
                  </label>
                ) : typeof value === "boolean" ? (
                  <label key={key} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={value}
                      onCheckedChange={(checked) => patch(rule.key, { params: { ...rule.params, [key]: checked === true } })}
                    />
                    {key}
                  </label>
                ) : null,
              )}
            </div>
          </article>
        ))}
      </div>
      <Button type="button" disabled={saving || loading} onClick={() => void save()}>
        Save scope rules
      </Button>
    </div>
  );
}

export default function ScopeRulesPage() {
  return (
    <SettingsAdminGate>
      <ScopeRulesForm />
    </SettingsAdminGate>
  );
}
