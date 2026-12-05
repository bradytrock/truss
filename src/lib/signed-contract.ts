import { isSignaturePng } from "@/lib/estimate-signature";
import {
  nextEstimateSignature,
  signatureFieldsForRole,
  type EstimateSigner,
} from "@/lib/estimate-signers";
import type { Estimate } from "@/lib/types";

export const PAPER_CONTRACT_CONSENT_VERSION = "paper-2026-12-03";

export function paperContractConsentText(fileName: string) {
  const name = fileName.trim() || "the uploaded file";
  return `Staff recorded a paper contract already signed by the homeowner. File: ${name}.`;
}

export function isContractScan(file: { name: string; mimeType?: string | null }) {
  const mime = (file.mimeType ?? "").toLowerCase();
  if (mime === "application/pdf" || mime.startsWith("image/")) return true;
  return /\.(pdf|jpe?g|png|gif|webp|heic|heif)$/i.test(file.name);
}

/** Why this proposal cannot take a paper contract, or null when it can. */
export function paperContractBlock(
  estimate: Pick<Estimate, "status" | "archivedAt" | "signedContractFileId" | "jobId">,
) {
  if (!estimate.jobId) return "This proposal needs a job before a signed contract can be attached.";
  if (estimate.archivedAt) return "This proposal is archived.";
  if (estimate.status === "declined") return "A declined proposal cannot take a signed contract.";
  if (estimate.signedContractFileId) return "This proposal already has a signed contract on file.";
  return null;
}

export function estimatesForPaperContract<T extends Estimate>(estimates: T[], jobId: string) {
  return estimates
    .filter((estimate) => estimate.jobId === jobId && !paperContractBlock(estimate))
    .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
}

export function signedContractForFile<
  T extends { number: string; signedContractFileId?: string | null },
>(estimates: T[], fileId: string) {
  const id = fileId.trim();
  if (!id) return null;
  return estimates.find((estimate) => estimate.signedContractFileId === id) ?? null;
}

export function signedContractFileName(
  estimate: Pick<Estimate, "signedContractFileId" | "signedContractFileName">,
  files: Array<{ id: string; name: string }>,
) {
  if (!estimate.signedContractFileId) return "";
  return (
    files.find((file) => file.id === estimate.signedContractFileId)?.name.trim() ||
    estimate.signedContractFileName?.trim() ||
    ""
  );
}

export function withSignedContractName<
  T extends Pick<Estimate, "signedContractFileId" | "signedContractFileName">,
>(estimate: T, files: Array<{ id: string; name: string }>): T {
  const name = signedContractFileName(estimate, files);
  if (!name || name === (estimate.signedContractFileName ?? "")) return estimate;
  return { ...estimate, signedContractFileName: name };
}

type PaperEvent = {
  signerRole: "primary" | "second";
  signerName: string;
  contactId: string | null;
};

export type PaperContractPatch =
  | {
      ok: true;
      attachOnly: boolean;
      role: EstimateSigner;
      patch: Partial<Estimate>;
      events: PaperEvent[];
    }
  | { ok: false; error: string };

export function paperContractPatch(input: {
  estimate: Estimate;
  fileId: string;
  signerName: string;
  coversBoth: boolean;
  secondName?: string | null;
  now: string;
  terms: string;
}): PaperContractPatch {
  const blocked = paperContractBlock(input.estimate);
  if (blocked) return { ok: false, error: blocked };
  const fileId = input.fileId.trim();
  if (!fileId) return { ok: false, error: "Choose the signed contract." };
  const signerName = input.signerName.trim();
  if (signerName.length < 2) return { ok: false, error: "Type the name that should print under the signature." };

  if (input.estimate.status === "accepted") {
    return {
      ok: true,
      attachOnly: true,
      role: "primary",
      patch: {
        signedContractFileId: fileId,
        sentAt: input.estimate.sentAt ?? input.now,
      },
      events: [
        {
          signerRole: "primary",
          signerName,
          contactId: input.estimate.contactId,
        },
      ],
    };
  }

  const role: EstimateSigner = input.coversBoth && input.estimate.secondContactId ? "both" : "primary";
  const keptImage = isSignaturePng(input.estimate.signatureImage) ? input.estimate.signatureImage : "";
  const signedFields = signatureFieldsForRole(input.estimate, {
    role,
    name: signerName,
    image: keptImage,
    secondName: input.secondName,
  });
  const next = nextEstimateSignature({ ...input.estimate, ...signedFields }, role, input.now);
  const events: PaperEvent[] =
    role === "both"
      ? [
          {
            signerRole: "primary",
            signerName: signedFields.signatureName || signerName,
            contactId: input.estimate.contactId,
          },
          {
            signerRole: "second",
            signerName: signedFields.secondSignatureName || input.secondName?.trim() || signerName,
            contactId: input.estimate.secondContactId,
          },
        ]
      : [
          {
            signerRole: "primary",
            signerName: signedFields.signatureName || signerName,
            contactId: input.estimate.contactId,
          },
        ];
  return {
    ok: true,
    attachOnly: false,
    role,
    patch: {
      ...next,
      ...signedFields,
      terms: input.terms,
      sentAt: input.estimate.sentAt ?? input.now,
      signedContractFileId: fileId,
    },
    events,
  };
}

export async function sha256Hex(bytes: BufferSource) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((part) => part.toString(16).padStart(2, "0"))
    .join("");
}

export async function sha256OfFileUrl(url: string) {
  const trimmed = url.trim();
  if (!trimmed) return "";
  try {
    const response = await fetch(trimmed, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return "";
    return sha256Hex(await response.arrayBuffer());
  } catch {
    return "";
  }
}
