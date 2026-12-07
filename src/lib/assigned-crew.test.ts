import assert from "node:assert/strict";
import { assignedCrewPatch } from "./job-record.ts";

const staff = [
  { name: "Ada Lopez", role: "project_manager" },
  { name: "Ben Park", role: "project_manager" },
  { name: "Cara Diaz", role: "estimator" },
  { name: "Sam Lee", role: "superintendent" },
  { name: "Tess Nolan", role: "superintendent" },
];

// Adding a second project manager keeps the first as PM and does not make the
// newcomer the superintendent.
assert.deepEqual(
  assignedCrewPatch(["Ada Lopez", "Ben Park"], staff, {
    assigned: ["Ada Lopez"],
    projectManager: "Ada Lopez",
    superintendent: "",
  }),
  { assigned: ["Ada Lopez", "Ben Park"] },
);

// Three people, none of them a superintendent: nobody is forced into the slot.
assert.deepEqual(
  assignedCrewPatch(["Ada Lopez", "Ben Park", "Cara Diaz"], staff, {
    assigned: ["Ada Lopez", "Ben Park"],
    projectManager: "Ada Lopez",
    superintendent: "",
  }),
  { assigned: ["Ada Lopez", "Ben Park", "Cara Diaz"] },
);

// A real superintendent still lands in the superintendent slot when it is empty.
assert.deepEqual(
  assignedCrewPatch(["Ada Lopez", "Sam Lee"], staff, {
    assigned: ["Ada Lopez"],
    projectManager: "Ada Lopez",
    superintendent: "",
  }),
  { assigned: ["Ada Lopez", "Sam Lee"], superintendent: "Sam Lee" },
);

// A second superintendent does not displace the current one.
assert.deepEqual(
  assignedCrewPatch(["Ada Lopez", "Sam Lee", "Tess Nolan"], staff, {
    assigned: ["Ada Lopez", "Sam Lee"],
    projectManager: "Ada Lopez",
    superintendent: "Sam Lee",
  }),
  { assigned: ["Ada Lopez", "Sam Lee", "Tess Nolan"] },
);

// Removing the superintendent clears the slot (or hands it to another superintendent).
assert.deepEqual(
  assignedCrewPatch(["Ada Lopez"], staff, {
    assigned: ["Ada Lopez", "Sam Lee"],
    projectManager: "Ada Lopez",
    superintendent: "Sam Lee",
  }),
  { assigned: ["Ada Lopez"], superintendent: "" },
);
assert.deepEqual(
  assignedCrewPatch(["Ada Lopez", "Tess Nolan"], staff, {
    assigned: ["Ada Lopez", "Sam Lee", "Tess Nolan"],
    projectManager: "Ada Lopez",
    superintendent: "Sam Lee",
  }),
  { assigned: ["Ada Lopez", "Tess Nolan"], superintendent: "Tess Nolan" },
);

// Removing the project manager hands the job to another lead-role assignee,
// falling back to whoever is left.
assert.deepEqual(
  assignedCrewPatch(["Cara Diaz", "Ben Park"], staff, {
    assigned: ["Ada Lopez", "Cara Diaz", "Ben Park"],
    projectManager: "Ada Lopez",
    superintendent: "",
  }),
  { assigned: ["Cara Diaz", "Ben Park"], projectManager: "Ben Park" },
);
assert.deepEqual(
  assignedCrewPatch(["Cara Diaz"], staff, {
    assigned: ["Ada Lopez", "Cara Diaz"],
    projectManager: "Ada Lopez",
    superintendent: "",
  }),
  { assigned: ["Cara Diaz"], projectManager: "Cara Diaz" },
);
assert.deepEqual(
  assignedCrewPatch([], staff, { assigned: ["Ada Lopez"], projectManager: "Ada Lopez", superintendent: "" }),
  { assigned: [], projectManager: "" },
);

// A PM who is not on the crew list keeps the job when crew is added.
assert.deepEqual(
  assignedCrewPatch(["Cara Diaz"], staff, { assigned: [], projectManager: "Ada Lopez", superintendent: "" }),
  { assigned: ["Cara Diaz"] },
);

// An empty PM slot is filled by the first lead-role assignee, else the first name.
assert.deepEqual(
  assignedCrewPatch(["Cara Diaz", "Ben Park"], staff, { assigned: [], projectManager: "", superintendent: "" }),
  { assigned: ["Cara Diaz", "Ben Park"], projectManager: "Ben Park" },
);
assert.deepEqual(
  assignedCrewPatch(["Cara Diaz"], staff, { assigned: [], projectManager: "", superintendent: "" }),
  { assigned: ["Cara Diaz"], projectManager: "Cara Diaz" },
);

// Without the current job, behave as if both slots were empty.
assert.deepEqual(assignedCrewPatch(["Ada Lopez", "Ben Park"], staff), {
  assigned: ["Ada Lopez", "Ben Park"],
  projectManager: "Ada Lopez",
});

// Duplicate and blank names are collapsed.
assert.deepEqual(
  assignedCrewPatch(["Ada Lopez", " ada lopez ", ""], staff, {
    assigned: ["Ada Lopez"],
    projectManager: "Ada Lopez",
    superintendent: "",
  }),
  { assigned: ["Ada Lopez"] },
);

console.log("assigned-crew.test.ts ok");
