import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { PermitRequestForm } from "./permit-request-form.tsx";
import { emptyPermitRequestDetails, permitAssigneeCaption, permitRequestSummary } from "../lib/permits.ts";

const html = renderToStaticMarkup(
  <PermitRequestForm
    jobCode="BJ110426-A"
    jobLine="Dana Whitfield · 410 Shady Oaks Ln, Trinidad, TX"
    type="reroof"
    onType={() => {}}
    jurisdiction="City of Trinidad, TX"
    onJurisdiction={() => {}}
    showJobAddressHint
    changedFromJobAddress=""
    neededBy="2026-12-14"
    onNeededBy={() => {}}
    presets={[
      { id: "asap", label: "ASAP", selected: false, disabled: false },
      { id: "this_week", label: "This week", selected: false, disabled: false },
      { id: "before_build", label: "Before build", selected: true, disabled: false },
    ]}
    onPreset={() => {}}
    jobSource={{
      requestor: "Brady Jones · PM",
      requestorEmailOnFile: true,
      clientName: "Jens Whitby",
      phoneOnFile: true,
      emailOnFile: true,
      address: "110 Falcon Court, Argyle, TX 76226",
    }}
    editingContact={false}
    canEditContact
    onEditContact={() => {}}
    contactDraft={{ name: "Jens Whitby", phone: "", email: "" }}
    onContactDraft={() => {}}
    onSaveContact={() => {}}
    contactBusy={false}
    scope={{ ...emptyPermitRequestDetails(), layers: "tear_off", homestead: true, buildingCount: "1", storyCount: "1" }}
    onScope={() => {}}
    requestKey={0}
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
assert.match(html, /From the job/);
assert.match(html, /Brady Jones · PM/);
assert.match(html, /Jens Whitby/);
assert.match(html, /110 Falcon Court, Argyle, TX 76226/);
assert.match(html, /On file/);
assert.match(html, /Edit contact/);
assert.match(html, /Scope of work/);
assert.match(html, /Value of work must match the IAF or SOW/);
assert.match(html, /aria-pressed="true"[^>]*>Tear-off to deck/);
assert.match(html, /Residence has gas/);
assert.match(html, /Residence has a tankless water heater/);
assert.match(html, /City of Trinidad requirements/);
assert.match(html, /Number of buildings/);
assert.match(html, /Homestead exemption/);
assert.match(html, /aria-pressed="true"[^>]*>Yes/);
assert.match(html, /Search the Permits group/);
assert.match(html, /Permits group/);
assert.doesNotMatch(html, /Search everyone/);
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
