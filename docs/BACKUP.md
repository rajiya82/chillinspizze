# Backups

Supabase's free plan makes no backups, so we make our own. Do it **once a week**, and **before running any SQL** in Supabase.

## Make a backup

1. Open a terminal in the project folder and run `npm run backup`.
2. The first time only, it asks for a connection string. In Supabase, open the project, click **Connect**, and copy the **Session pooler** string. Leave `[YOUR-PASSWORD]` in it as it is.
3. Type the **database password**. It stays hidden, and is never saved.

If you don't know the database password, reset it in Supabase's database settings. The app does not use it, so nothing stops working.

Backups are saved in `Documents\ChilliSpizze Backups`:

| File | What it holds |
|---|---|
| `backup-<date>-<time>.sql` | Everything in the database: customers, addresses, menus, orders, payments and admins |
| `photos` | Menu and protein photos uploaded by admins |
| `connection.txt` | The connection string, without the password |

**Keep this folder private.** It holds customers' names, phone numbers and addresses. Never put it on GitHub or send it to anyone. Delete backups you no longer need.

Not included: login emails and passwords, which are kept by Clerk.

## Put a backup back

Restoring **replaces everything** in the database. Orders placed after the backup are lost, so only do it when something is badly wrong.

1. Make a new backup first, even of the broken data.
2. In a **new** Supabase project only: run every file in `supabase/migrations` first, in order of their names.
3. Open the backup file, copy all of it into Supabase's **SQL Editor**, and run it. Supabase warns that it deletes data, which is expected.
4. If it shows an error, nothing was changed.
5. If photos are missing, upload the files in `photos` to the `menu-photos` bucket in Supabase **Storage**, with the same names.

Customers get no notifications from a restore. If the file is too large for the SQL Editor, ask a developer to run it with `psql`.

The backup must match the database's structure. If migrations were added after the backup was made, ask a developer before restoring.
