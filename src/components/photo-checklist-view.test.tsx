import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { PhotoChecklistBadge, PhotoChecklistView } from "./photo-checklist-view.tsx";
import { checklistProgress, groupJobChecklist, type JobChecklistItem, type PhotoChecklistTemplate } from "../lib/photo-checklist.ts";

function item(partial: Partial<JobChecklistItem> & Pick<JobChecklistItem, "id" | "name">): JobChecklistItem {
  return {
    jobId: "job-1",
    templateId: "roof",
    templateItemId: partial.id,
    description: "",
    required: true,
    sortOrder: 10,
    naReason: "",
    naAt: null,
    ...partial,
  };
}

const template: PhotoChecklistTemplate = {
  id: "roof",
  name: "Roof replacement",
  description: "",
  trade: "roofing",
  seedKey: "roof_replacement",
  items: [],
};

const items = [
  item({ id: "front", name: "Front elevation", sortOrder: 10 }),
  item({
    id: "deck",
    name: "Decking",
    sortOrder: 20,
    naAt: "2026-12-09T00:00:00.000Z",
    naReason: "Deck was already replaced",
  }),
];
const links = [{ id: "link-1", jobId: "job-1", itemId: "front", photoId: "photo-1" }];
const photos = [{ id: "photo-1", caption: "Front", imageUrl: "/front.jpg", companycamPhotoId: "cc-1" }];
const progress = checklistProgress(items, links, new Set(["photo-1"]));

const badge = renderToStaticMarkup(
  <PhotoChecklistBadge progress={progress} onOpen={() => {}} />,
);
assert.match(badge, /Photos complete/);

const open = checklistProgress([item({ id: "front", name: "Front elevation" })], [], new Set());
const missingBadge = renderToStaticMarkup(
  <PhotoChecklistBadge progress={open} onOpen={() => {}} />,
);
assert.match(missingBadge, /Photos 0\/1/);

const html = renderToStaticMarkup(
  <PhotoChecklistView
    progress={progress}
    groups={groupJobChecklist(items, [template])}
    photos={photos}
    links={links}
    templates={[template]}
    pendingByTemplate={{}}
    onApply={() => {}}
    onSync={() => {}}
    onRemove={() => {}}
    onUpload={() => {}}
    onLink={() => {}}
    onUnlink={() => {}}
    onMarkNa={() => {}}
    onClearNa={() => {}}
  />,
);
assert.match(html, /2\/2 required/);
assert.match(html, /Front elevation/);
assert.match(html, /Captured/);
assert.match(html, /CompanyCam/);
assert.match(html, /Decking/);
assert.match(html, /N\/A/);
assert.match(html, /Deck was already replaced/);
assert.match(html, /Roof replacement/);

console.log("photo-checklist-view.test.tsx ok");
