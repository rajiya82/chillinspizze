# Plan changelog

**How versions work:** [PRODUCT-PLAN.md](PRODUCT-PLAN.md) is always the current plan. Before each update, the old version is copied to `archive/PRODUCT-PLAN-v<version>.md`. The implementation plan works the same way and has its own version number.

- **1.1, 1.2:** corrections and details within the same plan
- **2.0:** a change to the base plan, such as scope, business model or technology

## 2.24 (25 December 2026)

- Home shows one card for each day, with the names of all its regions. The menu page has buttons to switch region.

## 2.23 (25 December 2026)

- The app starts on Supabase's free plan, with our own weekly backup, instead of paying for Pro before the pilot.

## 2.22 (25 December 2026)

- Admins can put any number of proteins on a lunch, from one up. Before, it had to be 2 or 3.

## 2.21 (25 December 2026)

- New menus are announced to every customer, not only those in the region. Several regions published together make one message.

## 2.20 (25 December 2026)

- A lunch can be published island-wide, so any address can order it.
- Confirmed by the owner: every customer sees every active menu. The cart has a button to add an address in the menu's region.

## 2.19 (25 December 2026)

- Admins can choose several regions and publish the same lunch to all of them at once. Each region gets its own menu.

## 2.18 (25 December 2026)

- Tapping a menu in Published Menus opens its cooking list, which now also shows the curries and salad. This works for old menus too.

## 2.17 (25 December 2026)

- Admins can no longer change a published menu.
- Admins can delete a menu until its deadline if nobody has paid. Its orders are deleted, and customers are notified.

## 2.16 (25 December 2026)

- A menu disappears for customers when its deadline passes. Admins still see it.
- Admins can change a published menu until its deadline.
- Published Menus can be filtered by active or closed, date, type and region. A closed menu can be published again with a new date and deadline.
- The order deadline is now chosen on Publish Menu, beside the date and region.
- Admins have a list of all orders with filters for upcoming or past, delivery, payment and region, and a search.

## 2.15 (25 December 2026)

- Customers can save the PayNow QR code to their gallery. The app can add this picture but cannot see their photos.

## 2.14 (25 December 2026)

- Testing mode lets admins mark deliveries before the delivery day. It is for development only.
- Added a launch checklist.

## 2.13 (25 December 2026)

- Profile has "Check my region": enter a postal code to see its region, then add the address if wanted.

## 2.12 (25 December 2026)

- Upcoming menus on the customer's home screen show their region.
- The payment screen shows the PayNow name to check before paying.

## 2.11 (25 December 2026)

- The owner's PayNow QR code and mobile number replace the samples. Customers can use either one.
- Confirmed by the owner: an order stays active when its payment is rejected.

## 2.10 (25 December 2026)

- Admins check the bank for each PayNow payment, then accept it or reject it with a reason. The customer is told either way, and can pay again.
- Payments has three lists: To check, Unpaid and Paid.

## 2.9 (25 December 2026)

- Lunch has three standard photos, mixed across days and regions.
- The red chilli logo is the app icon.

## 2.8 (25 December 2026)

- A shared protein list with photos. Admins add to it and choose 2 or 3 for each lunch.
- Admins can upload a photo for each menu, or keep the standard one.
- Privacy text approved by the owner.

## 2.7 (25 December 2026)

- Lunch can be published for any weekday, Monday to Friday.
- New photos for egg, chicken and fish.

## 2.6 (25 December 2026)

- Seven delivery regions covering all of Singapore replace CBD, East and West. CBD is now part of Central.
- The admin chooses the region of each lunch, and each region can have its own lunch on the same day.
- Customers can save up to 5 addresses and delete them. A page lists the regions and their key areas.
- App ID set to `com.cns.app`. Phone notification setup is on hold.

## 2.5 (25 December 2026)

- A second order for the same menu and address has no delivery fee.
- Phone notifications built. Sending them needs Expo, Firebase and Apple accounts.
- Customers can delete their account.
- WhatsApp number added.

## 2.4 (25 December 2026)

- Remaining customer screens built: Menus, Orders, order status, PayNow, Profile, Notifications, Privacy Policy.
- Remaining admin screens built: Kitchen Dashboard, Order Approvals, Customers, Cooking List, Delivery List, Payments, Published Menus.
- Changing an order now means cancelling and ordering again.
- Added rules for deliveries, removing menus, refunds and blocked customers.
- Placeholders until the owner supplies them: PayNow QR and number, WhatsApp number, privacy text.

## 2.3 (25 December 2026)

- Meal and cart screens built, with the database function that checks and places orders.
- Added limits: 20 meals an order and 200 characters a note.

## 2.2 (25 December 2026)

- Decided how admins are created: the owner adds them in Supabase. The sign-up form is unchanged.
- Publish Menu screen and its database functions built.

## 2.1 (25 December 2026)

- Lunch postal areas confirmed by the owner: CBD 01-08; East 38-52 and 81; West 11-13 and 60-68.
- Added the address check when booking: if a weekday lunch address is outside that day's region, the app tells the customer and they must choose another address.

## 2.0 (24 December 2026)

- App name confirmed: **Chilli & Spizze**.
- Login changed from Supabase to **Clerk**. The database stays on Supabase in Singapore.
- Designs added in `screen_ref/`.
- Still to do: update the login steps in the implementation plan, and check Clerk's costs.

## 1.1 (24 December 2026)

- Confirmed: the protein price is added to the combo price.
- Target launch set to the end of February 2027.
- Corrected the rollout: Google's test needs 12 **Android** testers, so iPhone customers in the pilot do not count towards it.
- Added [IMPLEMENTATION-PLAN.md](IMPLEMENTATION-PLAN.md) version 1.0.

## 1.0 (24 December 2026)

First version, from the product interview. Clarifications made after the draft summary:

- Lamprais is sold at weekends only, on Saturday or Sunday. The admin decides which.
- Weekdays are lunch only: Monday CBD, Wednesday East, Friday West.
- Rice, 3 curries and salad have one combined price. Each protein has its own price, and the delivery fee is set per menu.
- Added current costs for Supabase, Expo, email, Apple and Google.
