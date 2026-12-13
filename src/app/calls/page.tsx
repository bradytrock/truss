import { redirect } from "next/navigation";
import { CallsDesk } from "@/components/calls-desk";
import { CALLING_UI_ENABLED } from "@/lib/calls/feature";

export default function CallsPage() {
  if (!CALLING_UI_ENABLED) redirect("/");
  return <CallsDesk />;
}
