import { redirect } from "next/navigation";

export default async function ApproveItemPage({
  params,
}: PageProps<"/accounting/approve/[kind]/[id]">) {
  const { kind, id } = await params;
  if (kind === "invoice") {
    redirect(`/accounting?tab=review&invoice=${encodeURIComponent(id)}`);
  }
  if (kind === "expense") {
    redirect(`/accounting?tab=expenses&expense=${encodeURIComponent(id)}`);
  }
  if (kind === "payment") {
    redirect(`/accounting?tab=sync&payment=${encodeURIComponent(id)}`);
  }
  redirect("/accounting?tab=review");
}
