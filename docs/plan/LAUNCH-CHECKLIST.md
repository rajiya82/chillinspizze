# Launch checklist

Do these before building the app for real customers.

- [ ] **Turn testing mode off.** In Supabase's SQL Editor, run `update public.settings set testing = false where id;`. Until then, the database lets admins mark deliveries before the delivery day.
- [ ] **Check that it is off.** `select testing from public.settings;` must show `false`. In the production app, the Delivery List must show "You can mark deliveries from ..." and no buttons before the delivery day.
- [ ] **Use Clerk's production keys.** The app still uses development keys, which have strict limits.
- [ ] **Remove test data:** test menus, orders and customers.
- [ ] **Make a backup, and practise restoring it** in a second free Supabase project. See [BACKUP.md](../BACKUP.md).
