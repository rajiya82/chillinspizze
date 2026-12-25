# Order My Meal: Implementation Plan

| | |
|---|---|
| **Version** | 1.0 |
| **Date** | 24 December 2026 |
| **Based on** | [PRODUCT-PLAN.md](PRODUCT-PLAN.md) version 1.1 |
| **Target** | Lamprais live in both stores by Friday 26 February 2027 |
| **Status** | Awaiting owner approval to start Phase 1 |

## 1. Phases at a glance

| Phase | Result | Finish by |
|---|---|---|
| 0. Decisions and accounts | Nothing outside the code is blocking us | Mon 4 Jan (starts now, runs alongside) |
| 1. Foundation | Database, access rules and empty app working together | Mon 4 Jan |
| 2. Accounts and addresses | People can sign up, log in and save addresses | Fri 8 Jan |
| 3. Menus | Admins publish menus and customers see them | Wed 13 Jan |
| 4. Ordering | Customers order; admins accept or reject | Wed 20 Jan |
| 5. Kitchen operations | Cooking list, delivery list, payments, blacklist | Mon 25 Jan |
| 6. Notifications | Phones are alerted at the right moments | Thu 28 Jan |
| 7. Hardening and store testing | Safe for real customers; Google's test running | Fri 12 Feb |
| 8. Pilot | Real lamprais orders on two weekends | Sun 21 Feb |
| 9. Store launch | Lamprais open to everyone | **Fri 26 Feb** |
| 10. Weekday lunch | Mon, Wed and Fri lunches open | From Mon 1 Mar, **if SFA allows it** |

Each phase ends with something you can try on a phone. The next phase starts after you approve it.

### What sets these dates

Writing the code is not the slow part: Claude can write each build phase in hours. The dates allow for your reviews, your designs, testing on real phones, and waiting on Apple and Google.

**The date that matters most is Friday 29 January**, when Google's 14-day test should start:

| Date | Step |
|---|---|
| Fri 29 Jan | Google test starts with 12+ Android testers |
| Fri 12 Feb | 14 days completed; apply to Google for release |
| 12-26 Feb | Google and Apple reviews, and time to fix anything they raise |
| Fri 26 Feb | Launch |

If the test starts after Friday 5 February, the February launch is unlikely. Chinese New Year (6-8 February) falls inside this period, so avoid relying on testers or replies that weekend.

## 2. Phase 0: Decisions and accounts (owner)

| Needed | By | Why |
|---|---|---|
| Ask SFA in writing about weekday lunches from a home kitchen | Now | Decides whether Phase 10 can happen |
| Ask HDB/URA about using outside riders | Now | Affects delivery |
| Decide the postal areas for CBD, East and West | 4 Jan | See the note below |
| Free Supabase account | 4 Jan | Phase 1 |
| Screen layouts, colours and theme | 8 Jan | Later is possible, but means redoing screens |
| Final app name | 8 Jan | Store listing. The app's internal ID can't be changed after release |
| Register the business | 15 Jan | Before taking orders through the app |
| Google Play account ($25) | 15 Jan | Identity checks can take several days |
| Apple Developer account ($99 a year) | 15 Jan | iPhone test builds and notifications |
| 12 or more **Android** testers, ideally 15 | 22 Jan | iPhone users do not count for Google |
| Web domain for email | 22 Jan | Sending login emails reliably |
| Supabase Pro ($25 a month) | 10 Feb | Backups before real orders |

**Regions:** customers may pick the wrong region. We recommend working it out from the first two digits of the Singapore postal code. An address outside CBD, East and West can still order lamprais, but not lunch.

## 3. Phase 1: Foundation

**Build**
- Expo SDK 58 and TypeScript project structure, with navigation for customer and admin areas
- Central theme file, so your colours and fonts can be added later in one place
- Two Supabase projects in Singapore: one for development, one for live use
- Database tables from the product plan, created through versioned migration files
- Access rules on every table: customers see only their own data, admins see everything
- Automatic checks on every code change: types, code style and tests

**Done when**
- The app opens on Android and iPhone and reads from the database
- Tests prove one customer cannot read another's orders or address

## 4. Phase 2: Accounts and addresses

**Build**
- Sign-up, email verification, login, logout and password reset
- Home and Work addresses, with the region worked out from the postal code
- Profile editing and account deletion, which Apple requires
- Admin role for two accounts, set only from the database and never from the app

**Done when**
- A new person can sign up and save an address in about two minutes
- A customer cannot make themselves an admin

## 5. Phase 3: Menus

**Build**
- Admin: create, preview, publish and edit lamprais and lunch menus
- Prices, delivery fee, deadline and optional meal limit
- Copy a previous menu, because the menu changes every week
- Rules: lamprais on Saturday or Sunday; lunch on any weekday, with a region
- Customer: list of open menus, menu details and time left to order

**Done when**
- An admin can publish a repeat menu in under two minutes
- Invalid dates, prices and deadlines are refused by the server

## 6. Phase 4: Ordering

This is the most important phase and gets the most testing.

**Build**
- Cart with several meals, each with a protein and optional note
- Checkout with one address, checked against the lunch region
- One server function that checks the deadline, region, prices, limit and blacklist, then saves the whole order or nothing
- Automatic acceptance without notes; admin approval with notes
- Change or cancel until the deadline
- Order history and live status

**Done when**
- Totals match worked examples, including the S$35 example in the product plan
- An order one second late is refused, even if the phone's clock is wrong
- Tapping "Place order" twice, or losing signal, never creates two orders
- 200 orders in the last few minutes before a deadline are all handled correctly
- With a meal limit set, the kitchen is never oversold

## 7. Phase 5: Kitchen operations

**Build**
- Approval queue, with accept and reject reasons
- Cooking list: totals by protein, and every note
- Delivery list for riders, grouped by area, to share through WhatsApp or print. It shows name, phone, address and meals only
- Out for delivery and delivered statuses
- PayNow tracking: order reference, "I've paid", admin confirmation, list of unpaid orders
- Blacklist and unblock, with a reason

**Done when**
- The cooking list always matches the accepted orders
- An admin can run a practice delivery day from start to finish without WhatsApp messages or a spreadsheet

## 8. Phase 6: Notifications

**Build**
- New menu published, deadline approaching, order accepted or rejected, out for delivery
- Alerts to both admins for orders waiting for approval and any left at the deadline
- Settings to turn off menu announcements
- Failed messages are retried, and nobody gets the same one twice

**Done when**
- Every notification arrives on a real iPhone and a real Android phone, and opens the right screen
- The app still works fully if notifications are turned off

## 9. Phase 7: Hardening and store testing

**Build and check**
- Start Google's 14-day test on Friday 29 January, then keep updating the test app
- iPhone testing through Apple's TestFlight
- Security review of access rules, login and admin actions
- Clear screens for no internet, slow networks, errors and empty lists
- Readability: large text, contrast and screen readers
- Error reporting, so problems are seen before customers report them
- Privacy policy, store descriptions, screenshots and the stores' data questions
- Move live data to Supabase Pro, and practise restoring a backup

**Done when**
- No known problems that could lose an order, show a wrong price or leak data
- Both flows pass on real phones, including an older one
- A backup has been restored successfully

## 10. Phase 8: Pilot

- 15-20 WhatsApp customers order lamprais on the weekends of 13-14 and 20-21 February
- WhatsApp ordering stays open as a backup
- After each weekend, review mistakes, unpaid orders and customer comments, then fix them

**Done when** both weekends finish with every order cooked, delivered and recorded correctly.

## 11. Phase 9: Store launch

- Submit to Apple in the week of 15 February; apply to Google from 12 February
- Before the production build, finish [LAUNCH-CHECKLIST.md](LAUNCH-CHECKLIST.md)
- Release in both stores by Friday 26 February
- Share the links in the WhatsApp group, and watch the first open weekend closely

**Done when** any customer can install the app from either store and order lamprais.

**If a store is late:** launch on the one that's ready, and keep taking the other customers' orders on WhatsApp.

## 12. Phase 10: Weekday lunch

**Do not start until SFA confirms it is allowed.** The feature is built and tested in Phases 3-5, but no lunch menu is published before then.

- Week 1: Monday CBD only
- Then add Wednesday East and Friday West once Monday runs smoothly

**Done when** all three days run for two weeks without missed or late orders.

If SFA says no, lamprais continues while you arrange a licensed kitchen.

## 13. How we work

- **Your approval:** at the end of each phase, you try it on your phone and approve it or ask for changes.
- **Free plans:** used until the pilot, apart from the store accounts.
- **Testing:** prices, deadlines and access rules have automated tests, which must pass before each phase ends.
- **Library versions:** checked against current documentation when each one is installed.
- **Changes:** new ideas go to a later version unless something else is removed, to protect the launch date.

## 14. Technical notes

- Money is stored as whole cents, and all dates use Singapore time.
- Order rules live in database functions, so the app cannot bypass them.
- Each order attempt carries a unique key, which prevents duplicates.
- Prices and addresses are copied into orders.
- Notifications are queued in the database, then sent by a Supabase function through Expo's push service.
- Android notifications need a development build, because Expo Go does not support them.
- Styling uses Tailwind CSS through Uniwind, as in the first version. This is an assumption.
- A payment step can be added after acceptance without changing the order design.

## 15. What could delay us

| Risk | Effect | Response |
|---|---|---|
| Fewer than 12 Android testers | Google release blocked | Recruit 15 or more by 22 January |
| Store account checks are slow | Testing starts late | Apply by 15 January |
| Designs arrive late | Screens redone | Build plain screens first, using the central theme |
| A store rejects the app | Launch slips by days | Two weeks allowed for reviews and fixes |
| SFA does not allow lunches | Phase 10 blocked | Launch does not depend on it |
