"use client";

import { useParams } from "next/navigation";
import { OrderRoofMeasurement } from "@/components/order-roof-measurement";

export default function OrderRoofMeasurementPage() {
  const params = useParams<{ id: string }>();
  const jobId = typeof params.id === "string" ? params.id : "";
  if (!jobId) return null;
  return <OrderRoofMeasurement key={jobId} jobId={jobId} />;
}
