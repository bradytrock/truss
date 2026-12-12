/** Ask the server to email the job's project manager and the Closeouts group. */
export async function requestCloseoutEmail(jobId: string) {
  try {
    const response = await fetch("/api/closeouts/notify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobId }),
    });
    const body = (await response.json().catch(() => null)) as { sent?: number; skipped?: number } | null;
    if (!response.ok) return { sent: 0, skipped: 0 };
    return { sent: Number(body?.sent) || 0, skipped: Number(body?.skipped) || 0 };
  } catch {
    return { sent: 0, skipped: 0 };
  }
}
