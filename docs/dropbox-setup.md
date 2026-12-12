# Dropbox (transition)

Each person connects their own Dropbox. A job can point at one Dropbox folder. Files uploaded there stay in Dropbox. Copying a file onto the job writes a separate row on the Files tab. The two lists are not synced.

This is temporary. When the move off Dropbox is done, remove the app keys and the Dropbox tab can go away. Files already copied onto a job stay in Azure.

## 1. Create the Dropbox app

1. Open [Dropbox App Console](https://www.dropbox.com/developers/apps) and create an app.
2. Choose **Scoped access** and **Full Dropbox** (an app folder cannot see the job folders you already have).
3. Name it something the team will recognize on the consent screen, such as `Truss`.
4. Under **Permissions**, enable:
   - `account_info.read`
   - `files.metadata.read`
   - `files.content.read`
   - `files.content.write`
5. Under **Settings → OAuth 2 → Redirect URIs**, add every origin the CRM is served from:
   - `https://myroofingtools.com/api/dropbox/callback`
   - `http://localhost:3847/api/dropbox/callback` for local work
6. Copy the **App key** and **App secret**.

If the app is in development status, add each teammate under **Settings → Development users** (Dropbox allows a limited number until you apply for production).

## 2. Put the keys on the host

On Azure App Service → Configuration for **TheRoofingCRM**, add:

```
DROPBOX_APP_KEY=your-app-key
DROPBOX_APP_SECRET=your-app-secret
```

Leave the secret server-side. Do not prefix it with `NEXT_PUBLIC_`.

The redirect defaults to `{the request origin}/api/dropbox/callback`. Set `DROPBOX_REDIRECT_URI` only when that default is wrong.

Redeploy or restart the app so the process picks up the new settings. Apply the database migration [`supabase/migrations/20261212120000_dropbox.sql`](../supabase/migrations/20261212120000_dropbox.sql) (Supabase SQL editor or your usual migration path) before anyone connects.

## 3. What each person does

1. Settings → Dropbox → **Connect your Dropbox**, and sign in as themselves.
2. Open a job → **Dropbox** → choose the existing job folder → **Use this folder**. On a Dropbox Business team, the picker starts in the team space and lists the team folders that person can open. A folder they can only pass through stays visible so they can reach a nested folder, and it cannot be linked.
3. **Upload to Dropbox** or **From job files** sends a copy into that folder and does not change the Files tab.
4. **Copy to Files** downloads that Dropbox file into the job’s Files tab. The Dropbox original stays put.

Someone who has not connected sees a connect button and cannot browse or move files with another person’s token. Viewing the CRM as another seat blocks Dropbox actions.

The audit list on the job shows the staff name, the Dropbox email, and whether they uploaded or copied. On a Dropbox Business team, Dropbox’s own event log attributes the API call to that member as well.
