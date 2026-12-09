"use client";

import { SettingsAdminGate } from "@/components/settings-nav";
import { PhotoChecklistSettings } from "@/components/photo-checklist-settings";
import { RecordErrorBoundary } from "@/components/record-error-boundary";

export default function PhotoChecklistSettingsPage() {
  return (
    <SettingsAdminGate
      title="Photo checklists are restricted"
      description="Only a company admin can change the photos a crew is asked to capture."
    >
      <RecordErrorBoundary
        fallbackTitle="Photo checklists would not open"
        fallbackDescription="Reload Settings → Photo checklists. Jobs keep the photos already on them."
      >
        <PhotoChecklistSettings />
      </RecordErrorBoundary>
    </SettingsAdminGate>
  );
}
