# Apexwings

The website uses Apexwings Logistics branding and the selected blue A/wing logo
from the bottom-left option in the supplied logo sheet. `images/apexwings-logo.png`
contains the full logo and tagline; `images/apexwings-symbol.png` is the compact
symbol used beside the website wordmark. Shared sizing lives in `brand.css`.
Existing contact details, storage keys and infrastructure names are retained
for compatibility.

Run the local app with `python server.py`, then open `http://localhost:8080`.
Restart the server after changing Python code.

## Delivery QR labels and scanning

Every delivery has a unique tracking code and a QR label. In the vendor delivery
details or admin order details, use **Download label** or **Print label** and
attach the label to its parcel. Batch deliveries have separate labels per order.
Website express booking confirmations also offer a label. Existing valid tracking
codes and links stay unchanged. Startup migration fills missing codes and repairs
duplicate codes; creation checks collisions before saving a new code.

- **Vendors:** open **My Deliveries → Scan delivery label** to find an owned
  delivery and open its tracking page. A phone's normal camera can also open the
  tracking URL encoded in the label.
- **Admins:** open **Orders → Scan delivery label** to inspect the matching order.
  The API requires the existing `view_orders` permission.
- **Riders:** use **Scan parcel to complete** on the dashboard. Only assigned
  orders can be opened. When an order is on delivery, scanning opens its proof
  form and binds the scanned tracking code to completion. The rider still
  confirms the recipient and supplies all required proof, including any OTP,
  photo, signature or GPS checks. Scanning alone never marks an order delivered.

Camera scanning needs HTTPS (localhost is supported for development) and camera
permission. Image selection and manual code entry provide alternatives. The camera
stops when the scanner closes, the page is hidden or a label is read. QR encoding
and image/camera decoding use version-pinned local libraries under `vendor/` and
do not upload label images to an external scanning service. Labels contain only
the tracking URL, order reference and tracking code, with no addresses or PINs.
Private lookup remains scoped to the signed-in vendor, assigned rider or authorised
admin. Public tracking retains its existing limited view.

Restart the Python server after updating. Generate production labels on the live
domain: labels downloaded from a local preview point to that local preview.
No database migration or additional Python package is required.

Checks: `python -B tests/delivery_code_checks.py` and
`node --test tests/delivery_code_ui_checks.cjs`. The Node checks encode a real label
and decode its QR with the bundled scanner, and exercise manual scanning, denied
camera access, late permission responses, cancellation and role-scoped lookup.
`python -B tests/delivery_code_checks.py --serve` runs a temporary test-only preview
on port 8098. Physical phone-camera and printer testing is still needed before
using labels in dispatch operations.

## Light and dark appearance

The moon/sun button switches the public website, vendor portal, admin portal and
rider portal between light and dark mode, including login and recovery screens.
It stays available on smaller screens. `theme.js` applies the saved browser preference
before rendering, follows the device appearance until the visitor chooses a mode,
and keeps other tabs in sync. Switching still works if browser storage is blocked.
Shared colours and controls are in `theme.css`; `portal-theme.css` extends them
to portal navigation, forms, tables, delivery details, payments and dialogs.
Both vendor login and dashboard controls share the same saved preference and
stay in sync. Switching modes does not change authentication or application data.

## Careers, rider applications and transport partners

Open `careers.html` from the public navigation or footer to read about rider and
bulk haulage opportunities. Registration buttons open separate pages:
`rider-application.html` for motorcycle riders and `haulage-registration.html`
for transport partners. Each form page links back to its opportunity on Careers.
The Careers page contains opportunity details and registration links only.
Apexwings accepts rider
applications from all areas of Lagos. Riders must have access to a motorcycle
they own or are authorised to use and provide a guarantor. Riders keep 85% of each assigned delivery fee; Apexwings
receives 15%.
The transport partner form accepts haulage and passenger charter registrations.
The vehicle partner form first asks whether the applicant is registering for
Bulk haulage, Charter or Both. This required `registrationService` choice is
saved with the application and displayed to admin reviewers. Existing records
without a selection show Not specified. The form then has three initial sections:

- **Personal:** full name, WhatsApp phone, required email, residential/business
  area, ownership declaration, and individual/business status. Business name is
  required only for registered businesses. Non-owners must confirm authorisation.
- **Vehicle:** mini bus (Korope), Toyota Hiace, Toyota Coaster, luxury bus,
  Sienna/MPV, cargo van, pickup truck, box truck or Other with a description;
  year, registration number, colour, rated payload in kg,
  condition, photos and optional fleet details. It asks about enclosed cargo
  space, removable seats where lawful and declared goods suitability.
- **Operations:** current base, multiple preferred areas, interstate work,
  owner/employed driver, daily/weekday/weekend/on-request availability, goods
  categories, same-day bookings and loading/offloading assistance. Goods
  categories are required only when the vehicle is offered for goods transport.

Buses, luxury buses and MPVs require a whole-number `passengerCapacity` from
1 to 1,000, excluding the driver. Passenger-only vehicles may enter 0 kg and
decline goods transport. A vehicle offered for goods transport needs a positive
rated payload. All new applications have `cargoApprovalStatus=pending_review`;
owner declarations, submitted documents and partner review status do not grant
cargo approval. Reviewers must check vehicle suitability and applicable documents
separately. Older records remain reviewable without new fields being inferred.

Rates and payment terms are agreed per job; rider commission terms do not apply
to this form.
Registration does not guarantee work or create an account. Submissions go to
`/api/haulage-partners` and return an `AW-HP-` reference. Failed requests preserve
answers and retries are deduplicated. Verification documents are deferred;
bank details are not collected.
The contact page links
prospective riders directly to this form.

The rider form collects contact details (email optional), date of birth and
emergency contact name, phone and relationship. Motorcycle questions cover
personal/company/rented/third-party ownership, type, registration number,
delivery box, declared roadworthiness and licence status. Coverage includes
Mainland/Island/Both, optional exclusions and Lagos route familiarity. Work
preferences include independent/full-time/part-time, weekdays/weekends/every day,
morning/afternoon/evening/flexible hours, same-day and multiple deliveries, earliest
start date, Google Maps, WhatsApp, smartphone and guarantor availability.

The supplied **Rider Declaration & Registration Agreement** appears before the
submit button. The required acknowledgement records `declarationAccepted`,
`declarationVersion=rider-declaration-v1` and `declarationAcceptedAt`, together with
the privacy consent version and timestamp. Date of birth must be a valid past
date; no automatic age or hiring decision is made. Non-personal motorcycle
ownership and No answers to capability questions are recorded for review.
Failed requests retain answers; retries do not create a second record.

The public rider application contains no file inputs and rejects photographs
and verification documents. Personal data and emergency contacts are restricted
to authorised reviewers. It does not collect guarantor details or bank details.

The haulage form requires front and back vehicle photos. Haulage applicants can also add
an optional interior/cargo-area photo for vans or other enclosed vehicles. For a
fleet, the initial photos show one representative vehicle. JPEG, PNG and WebP
photos are accepted up to 5 MB each, with a preview before submission. Uploads
are validated server-side and stored privately under `DATA_DIR/proof` locally
or in the existing PostgreSQL `proof_files` table. Only photo metadata is saved
with the application. Photos are viewed in the application review panel through
`/api/admin/application-photos/`, restricted to `manage_riders` administrators.
Retries compare image digests and do not create duplicate files. Existing
applications without photos remain reviewable. Only haulage registration accepts
a larger initial JSON body for images. Rider photos use the post-screening
verification process below. No database migration is needed.

In **Admin → Rider & transport applications**, owners and administrators with `manage_riders`
can search, filter and paginate applications, inspect answers, and record New,
Reviewing, Contacted, Shortlisted, Not selected or Hired statuses (Approved for
transport partners). Filter by rider or transport partner; search also covers
business names, vehicles and routes. Both registration types use the same
permission checks and private review workflow. Updates are
audited and reject outdated concurrent edits. Applications use the existing
`submissions` collection in JSON or PostgreSQL; no database migration is needed.
Hiring status does not create a rider login. Create the rider account separately
after completing your checks. This version does not send recruitment emails;
applications are reviewed in the dashboard.

**Section D: verification after initial review.** In a vehicle partner's admin
review, change New to an appropriate review status, select applicable documents
and create a private upload link. The defaults request vehicle registration,
vehicle licence, roadworthiness, motor insurance, driver's licence and ownership
or owner authorisation. The inspection report is optional unless selected by the
reviewer. The initial application does not request these uploads.

**Rider verification after screening.** Save Contacted, Shortlisted or Hired after
initial screening before creating a rider upload link. New and Reviewing do not
enable rider document requests. The rider checklist contains driver's licence,
Lagos Rider's Card/applicable permit, motorcycle vehicle licence, roadworthiness,
insurance, front and back motorcycle photographs and valid identity document.
Rider and vehicle partner checklists are validated separately server-side.
Emergency contact is already recorded as structured information, not requested
as an uploaded document. Previously saved motorcycle photos remain private and
reviewable; new photographs are uploaded through the restricted link only.

Share the generated link privately with the applicant; the application sends no
message automatically. Links expire after 72 hours; replacement links invalidate
the previous link. Rejected applications cannot use their upload links. Tokens
are stored as hashes, travel in URL fragments and are removed from the address
bar when `partner-verification.html` opens. The link only accepts the selected
document types; it does not allow viewing previously submitted documents.
Identical retries confirm the original upload without duplicate files.

Verification documents accept PDF/JPEG/PNG/WebP up to 5 MB per file; motorcycle
photographs accept JPEG/PNG/WebP only. Files use the existing
private proof-file storage in JSON or PostgreSQL mode. Reviewers with
`manage_riders` download them through the protected admin endpoint. Uploading
does not validate document authenticity or approve cargo use. The database
backup/import tool includes PDF documents and checks application file references.
No database migration is required. Both the frontend files and restarted Python
server must be deployed together for the updated form and private upload routes.

Restart `python server.py` after updating the server code. Run
`python -B tests/rider_application_checks.py` for isolated submission, retry,
permission, review, concurrency and filtering checks. `--serve` provides a
temporary preview on port 8097 with test data only.
Run `node --test tests/rider_application_ui_checks.cjs` for form retries,
confirmation, double-submit protection, safe rendering and review error handling.
Run `python -B tests/haulage_partner_checks.py` for transport registration,
vehicle validation, partner filtering, approvals, permissions and retry checks.
Run `python -B tests/application_photo_checks.py` for upload validation, large
photos, private photo access, retry deduplication and legacy application checks.
Run `python -B tests/partner_document_checks.py` for review-issued links,
expiry/rotation, private downloads, upload validation, retries and backup support.

## Installable Apexwings app

The website includes a web app manifest, branded home screen icons and an install
banner on all main pages. Deploy the updated files to the existing HTTPS host.
Chrome/Edge can offer a native install prompt when eligible; iPhone users receive
Safari Add to Home Screen instructions. Browsers control native prompt availability.
The banner can be dismissed for three days and is hidden in standalone app mode.
The app opens the homepage and keeps the existing booking, tracking and portal flows.
It requires internet access; the service worker displays an offline retry page and
does not cache customer pages or API data. This is a web app installation, not an
App Store or Play Store listing. Local testing works at http://localhost:8080.
Run `node --test tests/app_install_checks.cjs` to check install banner behavior.

## Admin team access and email setup

**Admin → Team** supports role changes, access revocation/restoration, deletion,
password-reset emails, invitation resends, search, last sign-in (Lagos time),
MFA status and a permission summary for each role. The original Owner and your
own role/access cannot be removed or changed here. Other Super Admin accounts
can be managed by an Owner or Super Admin. Legacy Staff is displayed separately
with its actual permissions. Role changes sign the affected person out.

Choose **Email invitation** to send a 24-hour setup link. An invited account
cannot sign in until its owner sets a password. Failed invitations remain
pending and can be resent. **Temporary password** remains available for manual
setup; the admin must choose a different password on first login.

Configure these server environment variables to enable email invitations and
password resets (the app does not automatically load `.env`):

```text
APP_BASE_URL=https://YOUR-DOMAIN
EMAIL_PROVIDER=smtp
EMAIL_FROM=accounts@YOUR-DOMAIN
SMTP_HOST=your-provider-smtp-host
SMTP_PORT=587
SMTP_SECURITY=starttls
SMTP_USERNAME=your-provider-username
SMTP_PASSWORD=your-provider-password
```

Use your provider's real SMTP settings and authorized sender. Implicit TLS uses
`SMTP_SECURITY=ssl` and `SMTP_PORT=465`. Production requires an HTTPS base URL;
local development may use an HTTP localhost URL. The Team page shows whether
email is configured and disables email-only actions when it is unavailable.
Delivery failures are reported without claiming a successful send.

Public admin recovery always returns the same acknowledgement for known and
unknown accounts, without exposing a link. Admin links are stored as hashes,
scoped to admin setup/recovery, single-use and time-limited. Older shared
customer/rider reset links cannot reset an admin account. Resending replaces
the previous admin link. Links travel in URL fragments and are removed from
the address bar when opened. Recovery preserves MFA, revokes existing sessions
and pending login challenges, and requires a fresh login. Revoking or deleting
an account invalidates its links; restored pending invitations must be resent.

`python -B tests/admin_team_checks.py` verifies account lifecycle, recovery,
invitations, session invalidation, SMTP transport and concurrency using temporary
records and mocked email. `node --test tests/admin_team_ui_checks.cjs` checks
Team controls, permission display, legacy roles and recovery page behavior.

## Charter enquiries

The Services page includes bus and luxury bus charter services. Its enquiry link
and the About page's charter button open
`get-started.html?service=charter#get-started`, which selects Charter alongside
Monthly subscription deliveries and Bulk haulage in the service dropdown.

Charter enquiries collect name, phone, email, optional company/group name,
passenger count, bus/luxury bus preference, pickup and destination, travel date
and time, one-way/return trip, and optional luggage or special requests. Return
dates and times are required only for return trips and cannot precede departure.
No vendor account, password or subscription plan is required for an enquiry.

Continue on WhatsApp prepares the trip details for the customer to send. It does
not save a website booking or create an account. Dispatch confirms the quote,
seating capacity, bus availability and itinerary before a booking is agreed.
Run `node --test tests/get_started_services_checks.cjs` for charter enquiry,
return-trip validation, service switching and subscription/haulage regression
checks with no real requests or messages.

## Bulk haulage payments

Open **Admin → Payments overview → Bulk haulage payments**. Haulage enquiries
still go through WhatsApp; they are not automatically saved as paid bookings.
After agreeing a quote, an owner or finance administrator can record the customer,
route, load, agreed amount and dates. Record each deposit or balance payment with
the actual received date, method and optional reference. Each booking shows the
quote, received total, remaining customer balance, payment status and receipt history.
Search by customer, booking reference or route, or filter by payment status.
Admins with financial viewing access can inspect the register without changing it.

Confirmed haulage receipts count in the overview's monthly and annual receipts,
using Lagos payment dates. An unpaid quote does not count as revenue. Outstanding
haulage includes balances across all bookings, independently of the month selected.
Use **Record a van payment or other expense** to record amounts already paid
against a job. Categories include van payments, fuel, loading/unloading,
tolls/parking and other expenses. Record the amount, paid date, recipient,
description, method and optional reference. Multiple entries support van deposits
and balance payments. Fully paid and unpaid customer bookings both accept expenses;
costs may exceed receipts or the agreed quote. No expense is inferred from a quote.

Each booking shows van payments, other expenses, total paid expenses and
**net received = customer receipts − paid expenses**. Customer debt remains
**agreed quote − customer receipts**; spending money does not reduce what the
customer owes. Expense history retains the paid date and recording administrator.
Monthly and annual cost totals use the Lagos paid date, independently of when
customer receipts arrive, so a month or job can show a negative net received.
The overview's **After recorded costs** subtracts rider costs and paid haulage
expenses from receipts. Unrecorded operating costs are excluded, so this is not
net profit. Existing bookings without expenses start at zero costs on read,
without rewriting their records. Duplicate retries are idempotent,
overpayments and reused payment references are rejected, and changes are audited.

Records use `DATA_DIR/haulage_bookings.json` locally or the `haulage_bookings`
PostgreSQL collection. The additive schema creates the table during server startup
and includes it in database imports and backups. No previous WhatsApp payments
are imported automatically. Restart the server after updating the application.

`python -B tests/haulage_payment_checks.py` verifies partial and full receipts,
van payments, expense categories, negative net receipts, legacy records,
permissions, concurrency, persistence, monthly/annual totals and invalid input using
temporary records. `node --test tests/haulage_payment_ui_checks.cjs` checks the
payment view, search, receipt form, read-only access and failed-request retries.

## Express delivery bookings

The express form on `get-started.html#quick-express` offers WhatsApp enquiries
and website bookings without an account. Website bookings collect pickup and
recipient contacts, addresses and delivery areas, and show an estimate at
₦2,000 per route unit. No subscription units are deducted. Customers can choose
**Pay online** through Paystack or **Arrange payment with dispatch**. Online
checkout asks for a receipt email and charges the saved delivery total. Bookings
are saved as pending Express orders with a tracking code;
retries of the same submission do not create another order.

In **Admin → Orders**, select **Website express bookings**, open an order and
use **Assign Rider**. The rider must be signed in and available under the
existing dispatch rules. The assigned booking appears in that rider's dashboard
and notifications. Assignment is performed by dispatch and depends on availability.

After receiving an express customer's payment, an owner or finance administrator
can open the order and select **Mark payment received**, recording cash, bank
transfer or POS and an optional reference. The saved payment status then shows
**Payment received**. Booking or completing a delivery alone does not mark it paid.

To enable online checkout, set `PAYMENTS_ENABLED=true`, `PAYMENT_PROVIDER=paystack`
and `PAYSTACK_SECRET_KEY` in the server environment, then restart the server.
Use a Paystack test key to test checkout before using live credentials. Configure
the Paystack webhook URL as `https://YOUR-DOMAIN/api/payments/paystack/webhook`.
The app does not load `.env` automatically. Never put secret keys in frontend
files or commit them. When payment settings are absent, the form clearly shows
online checkout as unavailable and still supports arranging payment with dispatch.

Successful checkout returns to the booking confirmation. Both that return and
the signed webhook independently verify the reference, amount, currency and
customer with Paystack before recording payment on the order. Confirmed online
receipts feed the Payments overview automatically. Failed or cancelled checkout
keeps the original booking for retry; an ambiguous payment stays unconfirmed.
Duplicate initialization reuses the checkout, and late extra payments are flagged
for review instead of crediting the same delivery twice.

**Admin → Payments overview** combines paid subscriptions and confirmed website
express payments, with separate monthly totals, year-to-date receipts and unpaid
website bookings. Receipts use the payment date in Lagos time. Completed-delivery
rider costs are attributed to the completion date; the remaining amount excludes
other business expenses. Subscription summaries contain only subscription receipts
and subscription delivery rider costs. Existing confirmed express receipts are
included automatically without re-entering payments.

Run `python -B tests/payment_overview_checks.py` for isolated summary checks.

Run `python -B tests/express_delivery_checks.py` for isolated booking-to-delivery checks.

## PostgreSQL and Render hosting

Apexwings now supports Render Postgres. Set `DATABASE_URL` on the server to use
PostgreSQL for app records and proof uploads. Set `REQUIRE_DATABASE=true` in
production so a missing connection URL cannot start file-storage mode.
Without `DATABASE_URL`, local development continues to use JSON files.

See [Render database setup and migration](docs/RENDER_DATABASE.md) for creating
the database, importing existing records, backups and managing it with pgAdmin.
The supplied `render.yaml` defines paid resources for review; it has not been
deployed. Existing data is never imported automatically on startup.

Install database dependencies with `python -B -m pip install -r requirements.txt`.
Validate a JSON backup without writing data with
`python -B manage_database.py import-json --source data`.

## Trying delivery areas and batch groups

Open **Admin → Settings → Pricing zones, delivery areas & batch groups**.

The **Location and zone directory** lists every location beside its pricing zone
and delivery area. Search by location, zone or area, or filter by pricing zone.
New locations and assignment/name edits update the directory immediately; the
status identifies unsaved changes. Use **Save routing rules** to keep changes.
The directory uses the shared routing list, so saved additions appear on reload.

Delivery areas now use each location's name. Opebi, Oregun and Maryland share
**Ikeja** with Ikeja itself. Existing broad areas are split once when settings
load, including custom locations. Pricing zones, route units and booked orders
are preserved. Explicit combinations of multiple areas are carried forward;
destinations that only shared a broad delivery area become separate batch groups.
The merged Ikeja area uses the existing Ikeja pickup rules. Later saved admin
edits are retained. Restart the server after updating Python code.

When adding a location, **Same name as location (automatic)** creates its matching
delivery area by default. You can still choose an existing area explicitly.
`python -B tests/delivery_area_naming_checks.py` checks the one-time rollout,
Ikeja exceptions, pricing, custom locations, pickup rules and saved edits.

In **Pricing zone names and route units**, rename any pricing zone and set
2–7 units for every pair of zones. Prices are symmetric: a route has the same
units in either direction. A zone paired with itself controls journeys between
different locations within that zone. Matching pickup and delivery location IDs
always cost **1 unit**, such as Egbeda → Egbeda. Different locations cost at least
**2 units**, including Ikeja → Opebi even though both share a delivery area.
Use **Delivery areas and location assignments** to change the pricing zone
of any standard or custom location. Save with **Save routing rules**.

Existing saved 1-unit zone rates upgrade to 2 on read. Higher saved rates, zone
names, location assignments, delivery areas and explicit batch groups are
preserved. The pricing-policy version is retained when rules are saved. Invalid
old configurations still fail validation; this migration does not repair them.
New same-location quotes use 1 unit even if the saved within-zone rate is higher.
Existing bookings and payment amounts retain their booked values. Restart the
server after updating Python code; customers must review fresh batch quotes.

Batch discounts round up to whole units and respect each delivery's floor:
1 unit for matching locations and 2 for different locations. A group of 2-unit
routes can have a discount tier but no unit saving. Larger routes can still
receive savings. Express surcharges and rider payouts use the existing rules.
`python -B tests/same_location_pricing_checks.py` checks every ordered location
pair across all three plans, legacy upgrades, all batch tiers, customer booking
flows, invalid admin rates, stale quotes and preserved booked prices.

The original Lekki zone is split into **Lekki Corridor 1** (Ikate, Ilasan,
Marwa, Jakande, Osapa London, Chevron, Ikota and Orchid Road) and **Lekki
Corridor 2** (VGC, Ajah, Abraham Adesanya, Sangotedo and Lekki Phase 2).
Lekki Phase 1 remains in Central Island. These assignments are editable.
Both corridors inherit the former zone's route units until edited. Existing
routing files receive the split, names and route units when read, without
changing their delivery areas, batch groups or stored orders.

**Mainland North-West** starts with Ayobo, Ipaja, Abule Egba, Agbado and
Alagbado. **Mainland North-East** starts with Agege and Ifako-Ijaiye. Mainland
North retains Egbeda, Shasha, Igando, Idimu and Ikotun. Ikeja and Kosofe stay
in Mainland East. These are editable operational groups, not measured road
distance boundaries.

Existing eight-zone settings are upgraded on read. Original zone-pair rates
and custom zone names are preserved; only unchanged old default labels are
updated. Standard locations move to the new northern zones only if they still
have their former default assignment. Explicit assignments elsewhere are kept.
New rows inherit the highest saved North/West rate for their constituent
locations, with a minimum of 2 units, including within-zone journeys. With the
original rates, Egbeda–Ipaja, Egbeda–Ifako-Ijaiye and within the new northern
zones start at 3 units. Review and edit these starting charges before launch.
Saved orders, delivery areas and batch discount groups are unchanged.

**Mainland South** covers Surulere, Mushin and Oshodi-Isolo.
**Mainland South-West** covers Apapa, Amuwo-Odofin, Ajegunle,
Ajeromi-Ifelodun, Festac Town, Satellite Town and Mile 2.
**Mainland South-East** covers Gbagada, Shomolu, Bariga and Ilupeju.
Magodo stays in Mainland East; Ojo stays in Mainland West.
These are editable dispatch pricing groups, rather than measured distances.

Existing eight- and ten-zone settings receive the three southern zones on read.
Locations move only from the listed groups' old default zones; assignments to
other zones are retained. Existing rates and custom labels are preserved.
New southern rows inherit the highest saved rate between their parent zones,
with a starting minimum of 2 units, including within-zone journeys. With the
original rates, Gbagada–Magodo, Surulere–Yaba and Apapa–Ojo each start at 2 units.
Later admin changes to these assignments or rates are retained. Existing orders
keep their booked prices. Restart the server after updating the code.

Expand **Review matching-location journeys: 1 unit** inside the pricing section
to see every location paired with itself. New locations and renamed locations
appear automatically. Moving a location to another zone does not change its
same-location price.

`python -B tests/southern_pricing_checks.py` checks the rollout, all old route
prices, custom settings, symmetric quotes, express/single/batch booking,
permissions and saved order prices. `node --test tests/routing_pricing_ui_checks.cjs`
checks the zone choices, 1-unit review, live edits and read-only access.

1. Review the proposed delivery areas. Each supported location belongs to one
   area. You can rename areas, add an area and move locations into it, or remove
   an area after moving its locations elsewhere.
   To add a missing neighbourhood or town, use **Add a location** in this section:
   enter its name, choose its pricing zone and optionally an existing delivery area, then select
   **Add location to draft**. The pricing zone determines normal route units;
   the area determines batch grouping. Custom location names and all location
   pricing zones can be edited in the location list.
2. Choose a pickup area. Destination areas start in separate discount groups.
   Give two or more areas the same group name to combine them for that pickup
   area only. Validate combinations with your dispatcher before saving.
3. Use **Try a batch without booking** to compare pickup locations and delivery
   counts against your current edits. Tests use Basic plan pricing and next-day
   delivery; they do not save rules, create orders or deduct units.
4. Select **Save routing rules** to apply the configuration to new quotes.
   Saved locations appear in the public delivery calculator and in both single
   and batch pickup/destination dropdowns when the customer refreshes the page
   or returns to its browser tab. Full
   street addresses are still entered separately for each delivery.

The Lagos catalog includes 30 additional neighbourhoods across the mainland,
island and both Lekki corridors. Existing settings receive these once, without
overwriting saved prices, location assignments or batch groups. Matching IDs or
names already added by an administrator are retained. New locations initially
have matching delivery areas, with Opebi, Oregun and Maryland under Ikeja.
All 30 names, pricing zones and area assignments are editable in the location
list above. Berger is clarified to Ojodu Berger, keeping its existing ID and zone.
The catalog version is saved with routing settings so later admin edits persist.

For example, test three Lekki Phase 1, three Chevron and three Sangotedo
deliveries from Egbeda. They initially form three groups. For the Egbeda pickup
area, assign Lekki Phase 1 and Chevron the same test group name.
The dry run then shows two groups from Egbeda, while a pickup in Ikeja still
produces three. This demonstrates the rule mechanism, not a validated dispatch
recommendation.

Owners and operations managers can save rules. Dispatchers and analysts can
inspect and test them. Concurrent admin edits require reloading saved rules.
If rules or quoted prices change after a customer previews a batch, the customer
must review a fresh quote before confirming. Existing orders retain their saved
prices, group labels and routing version.

Pricing zones, route units, rules and the shared location list are stored in `DATA_DIR/batch_routing.json`, using the same persistent
storage root as orders. A missing file uses the proposed defaults; an invalid
file stops location loading and delivery quoting until repaired. Older routing
files automatically receive the standard location list when read, preserving
their area assignments and pickup rules. Grouping uses selected locations and
configured areas, without GPS, traffic or automatic road routing.

## Verification

`python -B tests/lagos_location_checks.py` checks the 30-location rollout,
existing settings and duplicate preservation, public quotes, express/batch
bookings, and persisted admin edits without changing existing orders.

`python -B tests/pricing_zone_checks.py` checks both corridors, legacy migration,
all original route prices, editable route units and location assignments,
draft previews, public/express/subscriber/batch pricing, invalid input,
permissions, concurrent edits, stale quotes and preserved booking snapshots.

`python -B tests/batch_delivery_checks.py` checks pricing, allocation and booking.
`python -B tests/batch_routing_checks.py` checks pickup-specific grouping,
configuration validation, permissions, persistence and outdated quote handling.
Both use temporary storage.
`python -B tests/delivery_location_checks.py` checks adding locations, legacy
settings, public dropdown data, pricing and single/batch booking.
`node --test tests/services_calculator_checks.cjs` checks public calculator
location loading, saved-location updates, selected routes, CSRF and error recovery.

For browser checks, run `python -B tests/batch_delivery_checks.py --serve` and a
headless Chromium/Edge browser with a temporary profile and debugging port 9224.
Run `node tests/batch_browser_checks.cjs`, followed by
`node tests/batch_routing_browser_checks.cjs`. All bookings and configuration edits
in these checks target the isolated fixture at port 8093.
