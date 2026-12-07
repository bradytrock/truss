# Photon + LiveKit calling runbook

Truss places and receives calls on the office Photon iMessage line through **LiveKit Cloud SIP**, with a web softphone in the app. Multi-ring can include softphones and staff cells. Missed-call intake uses **ElevenLabs voice agents** (People → Voice) as the voicemail / after-hours path.

## Prerequisites

1. Photon project linked under **Settings → Photon** (project id + secret).
2. Photon iMessage line with Voice enabled.
3. Host env:
   - `LIVEKIT_URL`
   - `LIVEKIT_API_KEY`
   - `LIVEKIT_API_SECRET`
4. SQL migrations applied:
   - `supabase/migrations/20261001180000_calling.sql`
   - `supabase/migrations/20261001210000_calling_policy_lock_order.sql`
   - `supabase/migrations/20261207211000_calling_compliance_recordings.sql`
5. Voice agents (optional missed-call intake): `supabase/migrations/20260922190000_voice_agents.sql`

## One-time provisioning

1. Open **Settings → Calling**.
2. Enter the office Photon line (E.164).
3. Click **Save and provision LiveKit SIP trunks**.
   - Creates a LiveKit **outbound** trunk to `sip.spectrum.photon.codes:5061` (TLS).
   - Auth username = Photon project id, password = project secret.
   - Registration stays **off** (Photon and LiveKit both require this).
   - Media encryption is **disabled** so Photon RTP can negotiate.
   - Creates an **inbound** trunk + per-call room dispatch rule.
   - If LiveKit already has an inbound trunk for that number (no `AllowedNumbers`), provisioning reuses it. A second open trunk on the same number is rejected.
4. Copy the **LiveKit webhook** URL into the LiveKit project webhook settings (room/participant events).
5. In the **Photon** dashboard, set the line’s inbound SIP URI to the LiveKit SIP endpoint (`sips:…:5061`). Use the hint on Settings → Calling; confirm the hostname in LiveKit Cloud SIP docs for your project.
6. Register the Photon business profile before production outbound volume.
7. Set the **consent notice** under Calling (Texas two-party recording). Softphone recordings need LiveKit egress storage (not fully wired yet); voice-agent transcripts already write from ElevenLabs tools.

## Spike checklist (audio proof)

- [ ] Outbound: dial a personal cell from **Calls** in Truss; hear two-way audio.
- [ ] Inbound: call the Photon line; softphone rings (sidebar + banner); answer in browser.
- [ ] Multi-ring: enable cell + softphone for a seat; both ring; first answer cancels the other.
- [ ] Decline softphone while cell keeps ringing.
- [ ] Cold transfer to another seat’s cell.
- [ ] Warm transfer consult, then complete.
- [ ] No-answer queue fallback to an ElevenLabs voice agent number (optional).

## Routing model

| Object | Role |
| --- | --- |
| `call_endpoints` | Per-seat softphone / cell / app flags |
| `call_queues` | Simultaneous ring groups + no-answer fallback |
| `call_routes` | Dialed number → queue or seat |
| `call_sessions` / `call_legs` | CRM call history and multi-ring race |
| `voice_agents` | ElevenLabs missed-call intake + transcript tools |

Rooms are named `call_{companyIdCompact}_{callIdCompact}`.

## Transfers

- **Cold:** LiveKit `TransferSIPParticipant` (SIP REFER) to a teammate cell or entered number. This is the transfer the softphone bar exposes.
- **Warm:** API still mints a consult room, but the softphone does not join it yet, so the bar does not offer Warm. No-answer uses an in-process timer plus a sweep on `/api/calls/incoming` after `ringUntil`, so a restart does not leave the caller ringing forever.

## Recordings, transcripts, voicemail

- **Softphone recordings:** Session columns `recording_url`, `transcript`, `recording_status` exist. Enable the consent toggle under Calling when you are ready to capture. LiveKit Cloud egress → Truss storage is not shipped yet; leave the toggle off until Brady wires egress credentials/storage.
- **Voice-agent transcripts:** ElevenLabs tools POST to `/api/voice/*` and land on the job/opportunity activity.
- **Voicemail:** Use queue fallback **Forward to voice agent** with the PM’s inbound ElevenLabs number. That is the production missed-call path (not a separate Photon mailbox).

## Mobile (later)

Reuse `/api/calls/*` and the same endpoint kinds. Native clients join with LiveKit mobile SDKs as the `app` endpoint; add push for incoming rings. The mobile app is a separate project.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Cannot provision trunks | LiveKit env vars; Photon linked; office line set |
| Conflicting inbound SIP trunks for the office number | An inbound trunk already owns that number without `AllowedNumbers`. Provision reuses that trunk instead of creating `<new>`. |
| Outbound fails immediately | Photon project owns the From line; TLS 5061; registration off |
| Inbound never rings Truss | Photon inbound `sips:` URI; LiveKit webhook URL; calling enabled |
| Softphone rings but no Answer UI | Softphone ready in sidebar; Calls desk / global banner; softphone endpoint enabled for the seat |
| No remote audio | Softphone attaches subscribed audio tracks; browser mic permission; Photon RTP vs encryption — trunks use `SIP_MEDIA_ENCRYPT_DISABLE` |
| Softphone never prompts for mic | Browser permission; `microphone=(self)` Permissions-Policy |

## Related settings

- **Settings → Photon** — messaging + SIP credentials source
- **Settings → Calling** — trunks, queues, routes, consent
- **Settings → People → Calling** — per-seat endpoints
- **Settings → People → Voice** — ElevenLabs missed-call / no-answer agents

## PR #70

`cursor/reuse-inbound-sip-trunk-312c` (reuse conflicting LiveKit trunks) already landed on `main` as `src/lib/calls/trunks.ts` via commit `ff069ed`. Close PR #70 as superseded; do not merge it onto the old dialer base branch.
