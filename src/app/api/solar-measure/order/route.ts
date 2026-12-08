import { NextResponse } from "next/server";
import { loadProfileCompany } from "@/lib/eagleview-server";
import { lookupParcelNear, mapsConfigured, parcelConfigured, streetViewConfigured } from "@/lib/parcel-server";
import { geocodeAddress } from "@/lib/geocode-server";
import { isValidLatLng, jobSiteQuery } from "@/lib/project-map-logic";
import { solarConfigured } from "@/lib/solar-measure-server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const supabase = await createClient();
  const { profile, error: authError } = await loadProfileCompany(supabase);
  if (!profile) return NextResponse.json({ error: authError || "Unauthorized." }, { status: 401 });
  const jobId = new URL(request.url).searchParams.get("jobId")?.trim() ?? "";
  if (!jobId) return NextResponse.json({ error: "Pick a job." }, { status: 400 });

  const { data: job, error } = await supabase
    .from("jobs")
    .select(
      "id, code, name, status, street, city, state, postal_code, location, lat, lng, owner_staff_id, client_id, primary_contact_id, project_manager, sales_rep",
    )
    .eq("id", jobId)
    .eq("company_id", profile.company_id)
    .maybeSingle();
  if (error || !job) return NextResponse.json({ error: error?.message || "That job was not found." }, { status: 404 });

  const site = {
    street: job.street,
    city: job.city,
    state: job.state,
    postalCode: job.postal_code,
    location: job.location,
  };
  let lat = job.lat;
  let lng = job.lng;
  if (!isValidLatLng(lat ?? Number.NaN, lng ?? Number.NaN)) {
    const query = jobSiteQuery(site);
    const hit = query ? await geocodeAddress(query) : null;
    if (hit) {
      lat = hit.lat;
      lng = hit.lng;
      await supabase
        .from("jobs")
        .update({ lat, lng, geocoded_at: new Date().toISOString(), geocode_query: query })
        .eq("id", jobId)
        .eq("company_id", profile.company_id);
    }
  }

  const [{ data: ownerProfile }, { data: client }, { data: payAtClose }] = await Promise.all([
    job.owner_staff_id
      ? supabase
          .from("profiles")
          .select("full_name, staff_id")
          .eq("company_id", profile.company_id)
          .eq("staff_id", job.owner_staff_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    job.client_id
      ? supabase.from("clients").select("id, name").eq("id", job.client_id).eq("company_id", profile.company_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from("job_pay_at_close")
      .select("property")
      .eq("job_id", jobId)
      .eq("company_id", profile.company_id)
      .maybeSingle(),
  ]);

  const property = (payAtClose?.property && typeof payAtClose.property === "object" && !Array.isArray(payAtClose.property)
    ? payAtClose.property
    : {}) as Record<string, unknown>;
  const ownerNames = Array.isArray(property.ownerNames)
    ? property.ownerNames.filter((name): name is string => typeof name === "string" && name.trim().length > 0)
    : [];
  const yearBuilt = typeof property.yearBuilt === "number" ? property.yearBuilt : null;
  const lotSqFt = typeof property.lotSqFt === "number" ? property.lotSqFt : null;

  let parcel = null as Awaited<ReturnType<typeof lookupParcelNear>>;
  if (parcelConfigured() && isValidLatLng(lat ?? Number.NaN, lng ?? Number.NaN)) {
    parcel = await lookupParcelNear({
      lat: lat as number,
      lng: lng as number,
      addressLabel: [job.street, job.city].filter(Boolean).join(", "),
    });
  }

  return NextResponse.json({
    job: {
      id: job.id,
      code: job.code,
      name: job.name,
      status: job.status,
      street: job.street,
      city: job.city,
      state: job.state,
      postalCode: job.postal_code,
      location: job.location,
      lat,
      lng,
      customerName: client?.name || job.name,
      ownerName: ownerProfile?.full_name || job.project_manager || job.sales_rep || "",
    },
    property: {
      ownerOfRecord: ownerNames[0] || "",
      yearBuilt,
      lotSqFt,
      county: typeof property.county === "string" ? property.county : "",
      hailAtAddress: null as { sizeIn: number; date: string } | null,
    },
    parcel,
    features: {
      solarConfigured: solarConfigured(),
      parcelLines: parcelConfigured(),
      streetView: streetViewConfigured(),
      maps: mapsConfigured(),
    },
  });
}
