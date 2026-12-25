# Chilli & Spizze: Product Plan

| | |
|---|---|
| **Version** | 2.24 |
| **Date** | 25 December 2026 |
| **Status** | Approved for planning. Build steps are in [IMPLEMENTATION-PLAN.md](IMPLEMENTATION-PLAN.md). All designed customer and admin screens are built. Phone notifications are built, but need Expo, Firebase and Apple accounts before they can be sent. |
| **Target launch** | End of February 2027 |

This file is always the current plan. See [CHANGELOG.md](CHANGELOG.md) for what changed and how versions work.

## 1. Product

An iPhone and Android app for Singapore's Sri Lankan community to pre-order home-cooked meals. It replaces ordering over WhatsApp.

It must do two things well:

1. **For customers:** make ordering fast.
2. **For the kitchen:** keep accurate records of orders, customers, payments and deliveries.

**Users:** customers (50+ today, 100-200 expected within two months of starting weekday lunch, then 3-5% growth a month) and two admins. Riders have no login.

## 2. What is sold

| | Weekend lamprais | Weekday lunch |
|---|---|---|
| **Days** | Saturday **or** Sunday. The admin decides which when publishing. | Any weekday, Monday to Friday. The admin decides which when publishing. |
| **Area** | Island-wide | One region per menu. The admin can publish the same lunch to several regions at once, which makes one menu for each, with its own meal limit. A lunch can also be island-wide: one menu that any address can order. Each region can have its own lunch on the same day. |
| **Meal** | Lamprais | Rice, 3 curries and 1 salad, sold as one combo |
| **Protein** | Chicken only | Customer picks one per meal from those offered (one or more) |
| **Price** | One price per lamprais | Combo price + price of the chosen protein |
| **Delivery fee** | Set by the admin, can be S$0 | Set by the admin |
| **Delivery time** | 10:30 am to 12:30 pm | 10:30 am to 12:30 pm |

Lamprais is never sold on weekdays, and lunch is never sold at weekends.

### How a lunch order is priced

> Order total = (combo price + protein price) for each meal, + one delivery fee

Example with made-up prices: combo S$8, chicken S$3, egg S$1, delivery S$4. Two chicken meals and one egg meal cost (8+3) + (8+3) + (8+1) + 4 = **S$35**.

Prices and fees can change with every menu.

## 3. Scope

| In version 1 | Not in version 1 |
|---|---|
| Weekend lamprais and weekday lunch | Event orders (only after licensing) |
| Sign-up, and up to 5 addresses | Cakes and bakery items |
| Cart with one or more meals, and notes | Payment inside the app |
| Order approval, blacklist | Rider login and live tracking |
| PayNow payment tracking | Web app |
| Notifications, rider delivery list | Languages other than English |

## 4. Core flows

### Customer

1. Signs up with first name, last name, phone, email, password, and adds up to 5 addresses (Home, Work or Other). To add a sixth, they delete one.
2. Opens a published menu and adds one or more meals to the cart. Each meal has one protein and an optional note.
3. Chooses one delivery address. For weekday lunch, it must be in that menu's region (see "Address check" below).
4. Places the order before the deadline.
   - **No notes:** accepted automatically.
   - **Any note:** waits for an admin to accept or reject it.
5. Can cancel until the deadline, unless they have said they paid. To change an order, they cancel it and order again.
6. Pays by PayNow outside the app, by scanning the QR code, saving it to the gallery for their bank app, or using the mobile number, then taps "I've paid".

### Admin

1. Publishes a menu:
   - **Lunch:** date, one or more regions, 3 curries, salad, combo price, one or more proteins each with a price, delivery fee, deadline.
   - **Lamprais:** Saturday or Sunday date, price, delivery fee, deadline.
   - **Either:** an optional meal limit.
   - **After publishing:** a menu cannot be changed. It can be deleted until the deadline if nobody has paid.
   - **Again:** can filter all menus by active or closed, date, type and region, and publish a closed one again with a new date and deadline.
2. Accepts or rejects orders with a reason. Can reject any order, including one accepted automatically.
3. Opens any published menu to see what to cook: the dishes, how many meals by protein, and notes.
4. Shares the delivery address list with riders.
5. Marks orders as out for delivery or delivered.
6. Checks the bank account for each PayNow payment, outside the app, then accepts the payment or rejects it with a reason.
7. Blacklists or unblocks customers.
8. Looks through every order, upcoming and past, by delivery status, payment status, region, name, phone or order number.

### Statuses

- **Order:** pending, accepted, rejected, cancelled, out for delivery, delivered
- **Payment (separate):** unpaid, customer says paid, confirmed by admin. A rejected payment goes back to unpaid, with the reason

## 5. Data

| Record | Holds |
|---|---|
| **Customer** | Name, phone, email, blacklist status |
| **Admin** | Clerk user ID. Added by the owner in Supabase, never from the app |
| **Address** | Home, Work or Other, full address, region |
| **Menu** | Type, date, region (lunch only), dishes, base price, delivery fee, deadline, optional limit |
| **Menu protein** | Name and price for that menu |
| **Order** | Customer, menu, address, delivery fee, total, order status, payment status, admin's reason |
| **Order meal** | Protein, price, note |

**Admin access**

- Everyone signs up as a customer with the same form. It has no admin option, because anyone could choose it.
- The owner makes someone an admin by adding their Clerk user ID to the `admins` table in Supabase, and removes access by deleting that row.
- Admins see the kitchen screens after signing in. The database checks admin access again on every admin action.

**Address check when booking**

- **Weekend lamprais:** any Singapore address is accepted.
- **Weekday lunch:** the address must be in the region the menu serves. If it isn't, the app tells the customer, names the region being served, and lets them choose another address. The order can't be placed with the wrong address.
- The app checks as soon as an address is selected, and the server checks again when the order is placed.

**Lunch regions,** by the first two digits of the postal code (confirmed by the owner):

| Region | Postal codes starting with |
|---|---|
| Central | 01-08, 17-30 |
| South-West | 09-16 |
| City Fringe | 31-41 |
| East | 42-52, 81 |
| North-East | 53-57, 82 |
| West | 58-71 |
| North | 72-80 |

The app shows these with their key areas from Profile and the address screen. Customers can enter a postal code there to check its region. Menus show their region but do not say whether they deliver to the customer's saved addresses, because the customer can always add another address.

Rules:

- One order can have up to 20 meals, and notes up to 200 characters.
- Deliveries can be marked only from the delivery day, one step at a time, and each step can be undone. Testing mode allows any day. It must be off before launch: see [LAUNCH-CHECKLIST.md](LAUNCH-CHECKLIST.md).
- Admins share one list of proteins, starting with 10. They can add, change or delete proteins with photos, and choose one or more for each lunch. Menus already published do not change.
- A menu shows a standard photo unless the admin uploads another one. Lunch has three standard photos, mixed across days and regions. Lamprais has one.
- Every customer sees every active menu, whatever their address. To order for another region, they add an address there.
- An island-wide lunch and lunches for single regions can be published for the same day.
- Customers stop seeing a menu when its deadline passes. Admins still see it.
- In All Orders, upcoming means delivery today or later.
- A menu can be deleted until its deadline if none of its orders has a payment. A payment still to check or to refund counts too. Its orders are deleted for everyone, and customers still waiting for a meal are notified. After the deadline, only a menu without orders can be deleted.
- Rejecting a payment does not reject the order. The customer sees the reason and can pay again. The admin can reject the order separately.
- A rejected order that was paid stays in Payments until an admin marks it refunded.
- Blocked customers can sign in and see their orders, but cannot place new ones. They are asked to contact us.
- Every customer is told about every new menu, whatever their region. Menus published together are announced in one message.
- Notifications show inside the app, and on the phone if the customer allows them. Setting up phone notifications is on hold.
- Customers can delete their account once their orders are delivered and paid. Past orders are kept without their name, phone number or address. Admin accounts cannot be deleted in the app.
- A second order for the same menu and address has no delivery fee. If the order that paid the fee is cancelled, the fee moves to the other unpaid order.
- Prices and the address are copied into each order, so later edits never change past orders.
- The server checks the deadline, prices, region and blacklist. The phone is never trusted for these.
- The weekday or weekend rule is checked when a menu is published.

## 6. Technology

| Part | Choice |
|---|---|
| App | React Native, Expo SDK 58, TypeScript |
| Database, live updates | Supabase, Singapore region (`ap-southeast-1`) |
| Login method | Email and password, through Clerk (stores login data in the US) |
| Notifications | New menu, deadline approaching, order accepted or rejected, out for delivery |

WhatsApp announcements continue alongside the app. Screen layouts, colours and theme are in `screen_ref/`.

**Considered and not chosen:** Convex (no Singapore region) and Supabase login (replaced by Clerk in version 2.0).

## 7. Costs

Prices in US dollars, checked 24 December 2026. Taxes may be added.

| Item | While building | From the pilot |
|---|---|---|
| [Supabase](https://supabase.com/pricing) | Free | Free for the first few months, then **$25 a month** (Pro, one project) |
| [Expo app builds](https://expo.dev/pricing) | Free: up to 15 Android and 15 iPhone builds | Free to start; Starter is $19 a month plus usage |
| [Email sending](https://resend.com/pricing), such as Resend | Free | Free up to 3,000 emails a month, 100 a day |
| [Google Play account](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en) | Not needed yet | **$25 once** |
| [Apple Developer account](https://developer.apple.com/help/account/membership/program-enrollment/) | See note | **$99 a year** |

- **While on Supabase's free plan:** about **$124** in the first year ($99 Apple + $25 Google), then $99 a year.
- **On Supabase Pro:** $25 a month more, so about **$399** for a full year.
- **Not included:** business registration (about S$115 for the first year), a web domain for sending email, and any future payment gateway fees.
- **Starting on Supabase's free plan:** it has no backups, so the owner runs [our own backup](../BACKUP.md) every week and before every database change. It pauses after a week without use, but there is at least one menu a week.
- **When to move to Pro:** when losing a week of orders would really hurt (about 20 orders a week), when downloads pass 4 GB a month, or before closing for more than a week.
- **Why a separate email service:** Supabase's built-in email is for testing only and is limited to 2 messages an hour.
- **Apple note:** the paid account is needed to install test builds on iPhones and to test iPhone notifications, so it may be needed before the pilot.

## 8. Rollout

1. Build and test on free plans.
2. Pay for the store accounts, and make and test the first backup.
3. Run Google's required test for new personal accounts: at least 12 **Android** testers for 14 days in a row.
4. Pilot lamprais with 15-20 WhatsApp customers.
5. Release in both stores by the end of February 2027.
6. Start weekday lunch once the licensing question is answered.

**Version 1 is done when** both flows work on real iPhones and Android phones, with tests covering deadlines, prices, regions and who can see what.

## 9. Assumptions

Not confirmed by the owner. Correct any that are wrong.

1. Anyone can sign up without approval, but must verify their email.
2. Both admins have equal powers.
3. Each cart is for one menu.
4. Notes are per meal. One note sends the whole order for approval.
5. Orders still waiting at the deadline stay pending, and both admins are alerted.
6. Changing a note after acceptance needs approval again.
7. Payment is due by the end of the delivery day.
8. Blacklisted customers see "Please contact us" and cannot order.
9. Confirmed by the owner on 25 December 2026: a second order for the same menu and address has no delivery fee.
10. The admin always chooses the lunch region. Nothing is suggested.
11. Lamprais is offered on one day per weekend, not both.
12. Meals are unlimited unless the admin sets a limit.
13. Refunds happen outside the app.

## 10. Open questions and risks

| # | Item | What to do |
|---|---|---|
| 1 | **Licensing (highest risk).** SFA says home-based food businesses cannot offer catering, and includes packed meals in that. This could affect weekday lunch. | Ask SFA in writing before starting weekday lunch |
| 2 | **Helpers and riders.** The home business scheme covers household members only. | Check with HDB/URA before using outside riders |
| 3 | **Launch date.** End of February 2027 leaves little spare time, because of Google's 14-day test and store reviews. | Start the Google test by 29 January, and no later than 5 February |
| 4 | **Business registration.** The owner is a citizen, and the business is not registered yet. | Register before launch |
| 5 | **Seller name.** With an individual Apple account, the owner's legal name shows in the App Store. | Accept for now, revisit if a company is formed |
| 6 | **Unpaid orders.** Payment comes after delivery, and is checked by hand. | Watch during the pilot |
| 7 | **Personal data.** The app holds names, phone numbers and addresses, and riders see some of them. | Privacy policy, PDPA check, account deletion in the app |
| 8 | **Adoption.** Customers may prefer to stay on WhatsApp. | Measure during the pilot |
| 9 | **Design.** Layouts and theme are still to come and may change the flows. | Owner to provide |

Rule sources: [SFA requirements for home-based food businesses](https://www.sfa.gov.sg/food-retail/businesses-that-currently-do-not-need-licence-permit/home-based-food-businesses/requirements-for-home-based-food-businesses), [home business schemes](https://www.gobusiness.gov.sg/home-based-businesses/determine-your-home-business-scheme), [Google testing rule](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en), [Apple enrolment](https://developer.apple.com/programs/enroll/). The SFA and home business rules were read from search summaries, so confirm them directly.

## 11. Later versions

Payment gateway (pay after acceptance), event orders, cakes and bakery items, rider login, central kitchen, more regions and days.
