import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { PermitRequestForm } from "./permit-request-form.tsx";
import { permitAssigneeCaption, permitRequestSummary } from "../lib/permits.ts";

const html = renderToStaticMarkup(
  <PermitRequestForm
    jobCode="BJ110426-A"
    jobLine="Dana Whitfield · 410 Shady Oaks Ln, Trinidad, TX"
    type="reroof"
    onType={() => {}}
    jurisdiction="City of Trinidad, TX"
    onJurisdiction={() => {}}
    showJobAddressHint
    neededBy="2026-12-14"
    onNeededBy={() => {}}
    presets={[
      { id: "asap", label: "ASAP", selected: false, disabled: false },
      { id: "this_week", label: "This week", selected: false, disabled: false },
      { id: "before_build", label: "Before build", selected: true, disabled: false },
    ]}
    onPreset={() => {}}
    assignees={[
      {
        id: "hailey",
        name: "Hailey Overby",
        selected: true,
        caption: permitAssigneeCaption({ office: true, title: "Permit tech", openCount: 2, roleLabel: "Accounting" }),
      },
      {
        id: "maria",
        name: "Maria Ruiz",
        selected: false,
        caption: permitAssigneeCaption({ office: true, title: "Office manager", openCount: 5, roleLabel: "Team administrator" }),
      },
      {
        id: "kyle",
        name: "Kyle Davis",
        selected: false,
        caption: permitAssigneeCaption({ office: false, title: "Production", openCount: 0, roleLabel: "Project manager" }),
      },
    ]}
    onAssignee={() => {}}
    notes=""
    onNotes={() => {}}
    files={[
      { id: "contract", label: "Signed contract", checked: true },
      { id: "measure", label: "Roof measurement report", checked: true },
      { id: "wind", label: "Windstorm / product approval sheet", checked: false },
    ]}
    onToggleFile={() => {}}
    uploads={[]}
    onRemoveUpload={() => {}}
    onAddUploads={() => {}}
    summary={permitRequestSummary("Hailey Overby", 2)}
    busy={false}
    canSubmit
    onCancel={() => {}}
    onSubmit={(event) => event.preventDefault()}
  />,
);

assert.match(html, /Request permit/);
assert.match(html, /BJ110426-A/);
assert.match(html, /Dana Whitfield · 410 Shady Oaks Ln, Trinidad, TX/);
assert.match(html, /Decking \/ structural/);
assert.match(html, /value="City of Trinidad, TX"/);
assert.match(html, /From the job address/);
assert.match(html, />Change</);
assert.match(html, /Mon, Dec 14/);
assert.match(html, /aria-pressed="true"[^>]*>Before build/);
assert.match(html, /Office staff first/);
assert.match(html, /Hailey Overby/);
assert.match(html, /Office · 2 open/);
assert.match(html, /Maria Ruiz/);
assert.match(html, /Office · 5 open/);
assert.match(html, /Kyle Davis/);
assert.match(html, /Production/);
assert.match(html, /Notes for the permit tech/);
assert.match(html, /HOA approval, gate code, anything the city will ask for/);
assert.match(html, /aria-checked="true"[^>]*>[\s\S]*Signed contract/);
assert.match(html, /Roof measurement report/);
assert.match(html, /aria-checked="false"[^>]*>[\s\S]*Windstorm \/ product approval sheet/);
assert.match(html, /Job files/);
assert.match(html, /Drop files here or/);
assert.match(html, />browse</);
assert.match(html, /Goes to the permits queue as Requested, assigned to Hailey Overby\. 2 files attached\./);
assert.match(html, />Cancel</);
assert.match(html, />Request permit</);

console.log("request-permit-dialog.test.tsx ok");
