# Cassio on iMessage

Each person connects their own ZeroSettle number. ZeroSettle hosts Cassio on that number. Cassio can look up that person's estimates and text them when a homeowner opens one. Client texts stay on the office Photon line. This number does not send those.

## Before you connect

1. Apply these SQL files in the Supabase SQL editor, in this order:
   - `supabase/migrations/20261117170000_cassio_zerosettle_lines.sql`
   - `supabase/migrations/20261117180000_cassio_book.sql`
   - `supabase/migrations/20261117190000_cassio_actions.sql`
   - `supabase/migrations/20261117200000_cassio_note_on_job.sql`
   - `supabase/migrations/20261117210000_cassio_draft_estimate.sql`
   - `supabase/migrations/20261208220000_cassio_crm.sql`
   - `supabase/migrations/20261208233000_cassio_sender.sql`
   - `supabase/migrations/20261209013000_cassio_lump_estimate.sql`
2. Deploy this app so `/api/cassio/mcp` is on the public https site.
3. On the host, set `SUPABASE_SERVICE_ROLE_KEY`. Lookups work without it. The text Cassio sends when a homeowner opens an estimate needs it.
4. In ZeroSettle, the line is paid and the API token comes from that same account. Open [the ZeroSettle console](https://portal.zerosettle.io/imessage), mint an API token, and copy it. Do not paste it into chat or into source.

## Connect

1. Open the live site in a browser. A localhost address cannot be the book lookup, because ZeroSettle has to call it over public https.
2. Go to **Settings → Cassio on iMessage**. It is under You, on your own seat.
3. Paste the API token and press **Connect Cassio**. If the number is already connected, leave the token blank and press **Update Cassio**. That refreshes the brief and the book lookup.
4. The page should name the number and say it can look up whether an estimate was opened. If it tells you to run SQL, run the book and actions files above and press Update again.
5. Text that number from your own phone. Ask: `Has Bryce Jones opened their estimate?` Cassio should answer from your book, not from the conversation.

## What Cassio can see

- Cassio reads the phone number on the incoming text and matches it to the phone on a person's profile in this company. That person's role is the book Cassio uses.
- A company admin, director, or accountant sees the company. A team lead or team admin sees their team. Business development sees the leads they sourced, without dollar amounts. Everyone else sees their own jobs. A locked profile cannot use the number.
- The phone saved on the profile has to be the phone they text from.
- For a match: estimate number and name, status, when it was sent, how many times it was opened, and the last open time.
- Opens from the last 14 days when you ask what is new.
- Cassio does not text a proposal, an invoice, or a payment to a homeowner. Those still go out from the office line.

Book questions are answered in a private text when the sending phone matches a profile, and in the one Seeds group you verify when that sender's phone matches a profile. In any other group, or if Truss cannot match the phone to a profile, Cassio is told to stay silent and the tools return no facts. Dollar amounts stay out of the Seeds group, and out of a private text with business development. A note or an appointment is saved from the private text after a short yes, such as yes or yes save it.

## Run the book from the text

In the private text, Cassio can look up the book and, after a short yes, save the change.

- Search a person, job, estimate, or invoice, and ask what is on the schedule today or tomorrow.
- Open a lead. Give a first and last name, a phone or email, and how they found the company.
- Add or update a person.
- Change a job's name, address, project manager, or description, and move it on the board.
- Log a note, call, or text, and book an appointment.
- Draft an estimate from a template. It is not sent.
- Save a draft invoice. It is not sent.
- Log a cost that has been incurred, a forecast that has not, or a payment.

Mail, job photos, and Pay at Close records stay in the app. Press **Update Cassio** after this change so the new tools are turned on, and run the CRM SQL file above.

## Draft an estimate

Text Cassio the job and a breakdown of the work with a lump-sum price, such as tear-off, new architectural shingles, flashing, and $18,500. Cassio saves a draft with those lines and that price. Line prices stay hidden. It does not send the proposal.

Text Cassio the job, such as `Estimate Jones`, to build from a template instead. Cassio reads the notes on that job and asks only for what is missing, usually the square count and which estimate template to use. After the answer, it saves a draft on the job for review. The total is in the private text. The Seeds group can hear the estimate number and the lines, without the total.

A lump-sum draft does not need a template. A template draft does, and a line measured in squares uses the square count. Press **Update Cassio** so the draft tool is turned on, and run the lump-sum SQL file above.

## Communications and appointments

In that private text, ask Cassio to log a note, call, or text. It saves that on the person's open job, or on the contact only when there is no open job. Ask it to book an appointment on a job the same way. It repeats the change and waits for a short yes, including yes save it. Then it saves.

## Seeds group

1. On **Settings → Cassio on iMessage**, press **Create phrase**.
2. Add the Cassio number to the Seeds group and send that phrase in the group.
3. Press **I sent it**. Truss saves the group id from the message that contains the phrase.
4. Lead status changes on leads you own are posted to that group within about 15 minutes, without dollar amounts. You can also ask Cassio in the private text to share a lead status, then reply YES.
5. Ask a book question in that same group, with Cassio named in the message. Cassio answers there. Press **Update Cassio** after this change so the assistant is told it may reply in that group.

A phrase found in more than one group is refused. Forgetting the group stops the posts. Cassio does not choose a group, and it does not type the update into a chat itself.

## When a homeowner opens an estimate

Truss still texts and emails you on the office line, the same as before, when proposal-opened texts are on.

If the service role key is set, Cassio also texts the mobile on your profile, from your Cassio number, with the same update. The phone on your profile should be the phone you use to text Cassio. Proposal-opened texts have to be on under **Settings → Notifications**. If you turn those texts off, neither number sends the update.

## Checks when an answer looks wrong

- "This ZeroSettle line is not paid yet" means that token's line has not finished checkout. Use the token from the paid account and connect again.
- Cassio says it cannot see estimate activity. Press **Update Cassio** on the live site so the new brief and the book lookup are saved. Then ask again.
- The page says to open the live site. You connected from an address ZeroSettle cannot call. Open the production site and press Update.
- No match for a person you can see in the app. That estimate is not on your jobs, or your role is not admin or director. Open the job and check the owner and project manager.
- A homeowner opened an estimate and only the office number texted you. Set `SUPABASE_SERVICE_ROLE_KEY`, keep proposal-opened texts on, and confirm the mobile on your profile.
- ZeroSettle says the assistant is out of credits. Each reply Cassio sends uses one credit. That is separate from a paid line.

Disconnect in Truss stops Truss from updating the assistant. The assistant keeps answering in ZeroSettle until you turn it off there.
