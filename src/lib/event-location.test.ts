import assert from "node:assert/strict";
import {
  eventLocationPlaces,
  jobMatchingAddress,
  mergeEventLocationSuggestions,
  resolveTypedEventLink,
  searchEventLocations,
  suggestionFromLookup,
  type EventLocationJob,
  type EventLocationParty,
} from "./event-location.ts";

const contacts: EventLocationParty[] = [
  { id: "con_dana", name: "Dana Alvarez" },
  { id: "con_helen", name: "Helen Cho" },
  { id: "con_ivy", name: "Ivy Calder" },
  { id: "con_wes", name: "Wes Calder" },
  { id: "con_jordan", name: "Jordan Ellison" },
];

const clients: EventLocationParty[] = [
  { id: "cli_copperline", name: "Copperline Retail Group" },
  { id: "cli_hale", name: "Hale + Moss Architects" },
];

const jobs: EventLocationJob[] = [
  {
    id: "job_alvarez",
    name: "Alvarez hail roof",
    clientId: null,
    primaryContactId: "con_dana",
    relatedContactIds: ["con_jordan"],
    street: "2841 Forest St",
    city: "Denver",
    state: "CO",
    postalCode: "80205",
    location: "2841 Forest St, Denver, CO",
  },
  {
    id: "job_copper",
    name: "Copperline — Suite 200 TI",
    clientId: "cli_copperline",
    primaryContactId: "con_helen",
    street: "299 Milwaukee St",
    city: "Denver",
    state: "CO",
    postalCode: "80206",
    location: "299 Milwaukee St, Denver, CO",
  },
  {
    id: "job_ivy",
    name: "Calder siding",
    clientId: null,
    primaryContactId: "con_ivy",
    street: "1844 Grove St",
    city: "Boulder",
    state: "CO",
    postalCode: "",
    location: "1844 Grove St, Boulder, CO",
  },
  {
    id: "job_wes",
    name: "Calder windows",
    clientId: null,
    primaryContactId: "con_wes",
    street: "10 Main St",
    city: "Louisville",
    state: "CO",
    postalCode: "",
    location: "10 Main St, Louisville, CO",
  },
  {
    id: "job_dead",
    name: "Dana Alvarez old roof",
    clientId: null,
    primaryContactId: "con_dana",
    street: "1 Gone St",
    city: "Denver",
    state: "CO",
    postalCode: "",
    location: "1 Gone St, Denver, CO",
    deletedAt: "2026-01-01T00:00:00.000Z",
  },
];

const places = eventLocationPlaces({ jobs, clients, contacts });

const alvarez = searchEventLocations("Alvarez", places);
assert.equal(alvarez.length, 1);
assert.equal(alvarez[0]?.kind, "job");
assert.equal(alvarez[0]?.title, "Dana Alvarez");
assert.equal(alvarez[0]?.jobId, "job_alvarez");
assert.match(alvarez[0]?.subtitle ?? "", /Alvarez hail roof/);
assert.match(alvarez[0]?.location ?? "", /2841 Forest St/);

const dana = resolveTypedEventLink("Dana Alvarez", places);
assert.equal(dana?.jobId, "job_alvarez");
assert.match(dana?.location ?? "", /2841 Forest St, Denver, CO 80205/);

const related = searchEventLocations("Jordan", places);
assert.equal(related[0]?.jobId, "job_alvarez");
assert.equal(related[0]?.title, "Jordan Ellison");

const company = searchEventLocations("Copperline", places);
assert.equal(company[0]?.kind, "job");
assert.equal(company[0]?.jobId, "job_copper");
assert.equal(company[0]?.title, "Copperline Retail Group");

const helen = resolveTypedEventLink("Helen Cho", places);
assert.equal(helen?.jobId, "job_copper");
assert.equal(helen?.clientId, "cli_copperline");

const calders = searchEventLocations("Calder", places);
assert.equal(calders.length, 2);
assert.equal(resolveTypedEventLink("Calder", places), null);

const byAddress = searchEventLocations("2841 Forest", places);
assert.equal(byAddress[0]?.kind, "address");
assert.equal(byAddress[0]?.jobId, "job_alvarez");
assert.match(byAddress[0]?.location ?? "", /2841 Forest St/);

const partialAddress = resolveTypedEventLink("2841 Forest", places);
assert.equal(partialAddress?.jobId, "job_alvarez");
assert.match(partialAddress?.location ?? "", /80205/);

assert.equal(searchEventLocations("Fannin", places).length, 0);
assert.equal(resolveTypedEventLink("Fannin", places), null);
assert.equal(searchEventLocations("a", places).length, 0);
assert.equal(
  searchEventLocations("Dana", places).some((row) => row.jobId === "job_dead"),
  false,
);

const lookedUp = suggestionFromLookup(
  {
    id: "osm-1",
    label: "2841 Forest Street, Denver, CO, 80205",
    street: "2841 Forest Street",
    city: "Denver",
    state: "CO",
    postalCode: "80205",
  },
  places,
);
assert.equal(lookedUp.kind, "address");
assert.equal(lookedUp.jobId, "job_alvarez");
assert.match(lookedUp.subtitle, /Alvarez hail roof/);

const otherCity = suggestionFromLookup(
  {
    id: "osm-2",
    label: "100 Fannin St, Dallas, TX, 75201",
    street: "100 Fannin St",
    city: "Dallas",
    state: "TX",
    postalCode: "75201",
  },
  places,
);
assert.equal(otherCity.jobId, null);
assert.equal(otherCity.location, "100 Fannin St, Dallas, TX, 75201");

const merged = mergeEventLocationSuggestions(byAddress, [lookedUp, otherCity]);
assert.equal(merged.filter((row) => row.jobId === "job_alvarez").length, 1);
assert.equal(merged.some((row) => row.key === "lookup:osm-2"), true);

assert.equal(
  jobMatchingAddress({ street: "299 Milwaukee Street", city: "Denver" }, places)?.jobId,
  "job_copper",
);
assert.equal(
  jobMatchingAddress({ street: "10 Main Street", city: "Boulder" }, places),
  null,
);

const haleJob: EventLocationJob = {
  id: "job_hale",
  name: "Hale studio",
  clientId: "cli_hale",
  primaryContactId: null,
  street: "400 Wazee St",
  city: "Denver",
  state: "CO",
  postalCode: "",
  location: "",
};
const halePlaces = eventLocationPlaces({ jobs: [haleJob], clients, contacts });
assert.equal(searchEventLocations("Hale + Moss", halePlaces)[0]?.jobId, "job_hale");
assert.equal(resolveTypedEventLink("trailer", places), null);
