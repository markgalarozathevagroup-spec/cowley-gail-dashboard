# Changelog

## 2026-12-29 (e)

### Added — SOPs
- New page `/sops`: SOPs listed as cards; open one to read it with section shortcuts and tables, change its approval status, edit its text, and leave comments (on a section or on selected text) that can be resolved.
- `GET/POST/PATCH /api/sops` and `/api/sops/comments`. Data lives in the new "SOPs" and "SOP Comments" tabs of the Google Sheet. The text is a copy kept in the sheet; changes to the source Google Doc are not pulled in automatically.

## 2026-12-29 (d)

### Added — sorting by date on Denver's Tasks
- A sort menu and clickable **Date added** and **Due** headers: newest or oldest first, earliest or latest due. Tasks with no due date stay at the bottom. The default order (priority, then due date) is unchanged.

## 2026-12-29 (c)

### Added — Care & Protection on Clients & Websites
- A list of clients on the Care & Protection Plan, a badge and filter in the website table, and a badge on client cards. Read from the client manager; it is switched on or off there.

## 2026-12-29 (b)

### Changed — Proposals
- Overview now has a Proposals panel: active proposals with due date, budget, status and who they are waiting on.
- Two new fields, "Proposal Must Include" and "Key Dates", and sheet entries filled in from the proposal files attached to email.

## 2026-12-29

### Added — Proposals
- New page `/proposals` (`GET/POST/PATCH /api/proposals`): each proposal's request, targets, question and proposal deadlines, budget or value, who it is waiting on and the next step. Add and edit from the page; nothing is deleted.
- Data lives in a new "Proposals" tab of the Google Sheet, first filled from email on Dec 29. Email is not read automatically.

## 2026-12-28

### Changed — Denver's Tasks
- New **Date added** column showing when each task was added (it was previously in small text under the task).

## 2026-12-23

### Added — Clients & Websites
- New page `/clients` (`GET /api/clients`) showing clients, contacts, websites, platform, SSL expiry, launch date and audit PDFs from the Cowley client manager. Read-only.
- Needs `CLIENTMANAGER_USER` and `CLIENTMANAGER_PASSWORD` in `.env.local` and in Vercel. The login is used on the server only.
- Server details are left out on purpose: server records and IP addresses, PHP and CMS versions, risk ratings, verification notes and website notes. Client or contact notes that mention such things are withheld.
- Reads `clientmanager/api/data.php?action=active` (what the client manager page itself uses; `data.json` returns 403) and `audits/manifest.json`.

## 2026-12-22 (b)

### Added — HubSpot Activities on the dashboard
- The HubSpot contact and company pages now have an **Activities** tab that shows the record's notes, emails, calls, tasks and meetings in one timeline, newest first, with type tabs, search and "Load more".
- You can **add** a note, call, task or meeting, **edit** them, and tick a task complete; each change is saved straight to HubSpot and linked to the record. Emails are shown but are read-only. Nothing can be deleted from the dashboard.
- `GET/POST/PATCH /api/hubspot/activities`. Bodies are shown as plain text only. Editing a note saves it as plain text, which drops any rich formatting from the original.
- Emails need one more HubSpot permission: add the `sales-email-read` scope to the HubSpot private app. Until then the tab shows a notice where the emails would be.

## 2026-12-22

### Changed
- The task tracker is now titled "Denver's Tasks" (sidebar, page title, Overview). The sheet tab is still named `December Tasks`.
- Loaded 14 action items from the Dec 21 call with Gail into the tracker (lead emails, Christmas video, accessibility email follow-ups, Township Commons proposal, open proposals on the dashboard, Performance summary, HubSpot activity view, subscriptions review, client calendar template). Task titles and details now wrap and grow to fit.

## 2026-12-21

### Changed — Gail Approval is now the December Tasks tracker
- New `/tasks` page ("December Tasks" in the sidebar, in place of Gail Approval; `/gail-approval` redirects to it). Add tasks with a name, details, owner, priority and due date; edit any field inline (saves to the sheet on change or when you leave the field); tick the circle to mark a task Completed, or set the status to To Do / In Progress / Completed / Closed. Filter by status or owner, search, and see open, in-progress and overdue counts.
- Tasks live in a new `December Tasks` tab (Task ID, Date Added, Task, Details, Owner, Priority, Due Date, Status, Notes, Last Updated, Completed On). Tasks are never deleted: close them instead. The existing `Gail Approval` tab is untouched and no longer read by the dashboard.
- `GET/POST/PATCH /api/tasks`. Edits are checked against the task ID so a stale row is never overwritten. The Overview insight now reports open and overdue tasks.

## 2026-12-15

### Added
- Performance: "Revenue by Client Type" panel groups every client by status as of the latest timesheet, and status updates itself from the timesheets: New business (started in the last ~6 months, first time logged after January, no 2024/2025 project codes) becomes Current after about 6 months; Current or New becomes Slowing after 60 days without time and Lost after 90; any client returns to Current as soon as time is logged again. Each card shows a plain-language definition, year fees, fees in the selected period and QuickBooks sales, and opens a client list.
- Performance: QuickBooks revenue is back next to Function Fox. The panel compares QuickBooks "Sales by Customer Summary" (invoiced) with Function Fox fees for the same dates, with a per-client comparison. `GET /api/performance` now returns `revenue` and `quickbooks`; if the QuickBooks tab cannot be read, the rest of the page still loads.

## 2026-12-09 (b)

### Added
- Mailchimp: "‹ Prev" / "Next ›" buttons beside the Year and Month filters step through campaigns one month at a time (across year boundaries). They stop at the first month with campaigns and at the current month; from All Months they step relative to the current month.

## 2026-12-09

### Changed — Mailchimp now live from the Mailchimp API
- New `lib/mailchimp.ts` reads the audience (subscribers, unsubscribes, cleaned, average rates) and every sent campaign's report from the Mailchimp Marketing API, returning the same shape the page already uses. Cached for 5 minutes.
- Footer now reads "Live data: Mailchimp, HubSpot & Google Sheets".
- Enabled by the `MAILCHIMP_API_KEY` env var (optional `MAILCHIMP_AUDIENCE_ID`); with no key the page keeps reading the Google Sheet tab.

## 2026-12-08

### Changed
- Mailchimp campaign filter now opens on the current month and year (reset on every refresh or page open). "Reset" still clears it to All Years / All Months. The current year is always listed even if no campaigns have been sent in it yet.

## 2026-12-04

### Changed — Sales & Hours is now Performance (Function Fox timesheets)
- The `Function Fox Hours` tab now holds one row per timesheet entry (date, client, project, task, person, hours, note, billable, fees). The page was rebuilt around it; the old `Sales by Customer Summary` parser and Sales & Hours page were removed.
- `GET /api/performance?gran=week|month|quarter|year&period=…` (defaults to the latest complete period) returns summary, previous-period comparison, trend, clients, team, work categories and computed insights. `GET /api/performance/log` serves the paged, searchable activity log.
- Performance page: weekly / monthly / quarterly / yearly toggle with period picker (weeks run Sunday to Saturday, matching Function Fox reports), executive cards, "Where the hours went", clickable trend chart, "What the numbers say", and Clients / Team / Work Performed / Activity Log tabs with timesheet notes.
- Profit needs a cost that is not in the sheet: the page shows fees earned per worked hour as the break-even cost, and an optional "Staff cost per hour" box (kept only in the browser) turns it into an estimated profit or loss.
- Totals are checked against the sheet's own `Total (N rows)` line; the page warns if they differ.
- Overview now shows year-to-date fees, hours worked and utilization from the same data.
- The nav item is now "Performance" (same URL, `/sales-hours`).

## 2026-11-16

### Added
- Next.js app, Cowley sidebar/layout, light high-contrast design tokens
- Server-only Google Sheets helper (`lib/googleSheets.ts`)
- `GET /api/mailchimp` (standard `{success,data}` / `{success,error}` responses)
- Mailchimp page: audience cards, Year/Month filters + Reset, sortable campaigns, Industry Performance Comparison
- Loading skeletons, error state with Retry, 20s request timeout
- Placeholder pages for later phases

### Phase 2 — Leads
- `GET /api/leads` (all rows, no limit, columns located by header name) and `PATCH /api/leads` (validates row, lead ID match, and status; writes only the Status cell)
- Leads page: segment + status filters (default Pending Review), summary cards, light accessible detail modal with large Approve / Not Approved buttons
- Sheet values `approved` / `rejected` / blank are read as Approved / Not Approved / Pending Review; new writes use "Approved" and "Not Approved"

### Phase 3 — Sales & Hours
- `GET /api/sales-hours` combines `Sales by Customer Summary` and `Function Fox Hours`; TOTAL/SUBTOTAL rows are filtered out before any calculation
- Executive Summary cards and four tabs: Client Detail, Service Pattern Analysis, Function Fox Hours, Key Observations & Flags (all sortable tables, all computed from live data)
- FunctionFox projects are classified into service categories by keyword (`lib/salesHours.ts`); FunctionFox and QuickBooks client names are matched by normalised name, with a small alias list in `lib/constants.ts` (RMS, Young & Franklin/Tactair)
- Internal "1000-Cowley Associates" time counts toward total hours but not External Client Hours or client lists
- Gap = QuickBooks billed minus FunctionFox fees

### Phase 4 — Campaign Calendar
- `GET /api/campaign-calendar` (columns found by header) and `PATCH /api/campaign-calendar` (validates row, theme match, status, feedback length; writes only the Status and "Gail's Feedback" cells)
- Page: status filter buttons (default Pending Review), Approve / Not Approved buttons, editable Gail's Feedback with explicit Save, link to the draft PDF
- Sheet statuses other than approved/not approved (e.g. "Draft - for Gail review") display as Pending Review

### Phase 5 — Document Library & Gail Approval
- `GET/PATCH/POST /api/documents`: summary cards that filter the list, inline editing of title/purpose/link, status dropdown, "+ Add Document" (appends a Pending Review row; links must be http/https)
- `GET/PATCH /api/gail-approval`: Needs Gail / In Review / Done / Not Needed cards, editable status and notes; shown as its own sidebar item under Documents
- All writes validate row, a name guard against stale rows, allowed fields/statuses, and payload types

### Phase 6 — Overview
- Overview page: 8 stat cards (Mailchimp, Revenue, HubSpot, Leads), each source fetched independently; a failing source shows "Unable to load" + Retry on its own cards only
- Smart Insights computed from whichever sources loaded
- `GET /api/hubspot` (parses the stacked CONTACTS / COMPANIES sections; ignores HubSpot's sample contacts)
- "Best campaign" now requires 100+ emails sent (Overview and Mailchimp) so tiny sends can't top the ranking

### Design port — Apps Script look and layout
- Ported the Apps Script dashboard's design (Cowley teal theme, 220px sidebar with emoji nav, topbar with live tag, footer, Light/Dark toggle) into `app/globals.css`
- Restyled every page to match: Overview (hero, stat cards with sparklines, Smart Insights, Key Highlights), Mailchimp (hero, snapshot panels, benchmark table, filters, sort, rate pills), Sales & Hours, Leads (banner, stat cards, segment pills, light modal with Pitch Intelligence), Campaign Calendar (feedback box, detail modal with newsletter PDF preview), Documents
- New Hubspot page (Contacts / Companies tabs, search, sortable); `/api/hubspot` now also returns contacts
- Gail Approval moved onto the Documents page (as in the Apps Script version); `/gail-approval` redirects there
- Sidebar becomes a top bar on narrow screens instead of disappearing
- Kept live-data behaviour: independent loading per section, error + Retry states, write-back to the sheets. Observation flags are calculated, not hard-coded. PDF upload to Drive was not ported (Apps Script only).

### Login
- Shared-password sign-in for the whole dashboard (`proxy.ts`, `/login`, `/api/login`, `/api/logout`); pages redirect to the login page and `/api/*` returns 401 until signed in
- Session cookie is HttpOnly, 30 days, derived from `DASHBOARD_PASSWORD` + `AUTH_SECRET` (changing the password signs everyone out); production fails closed if either is missing
- "Sign out" button in the sidebar

### HubSpot as the live source
- `/api/hubspot` now reads Cowley's HubSpot directly (server-side search, sort and paging, 50 per page); the old sheet-based Hubspot tab is no longer used
- Hubspot page: live companies and contacts, search, sortable columns, links to the HubSpot record, and editing saved straight to HubSpot (company: lead status, lifecycle, project status, industry, city, state; contact: title, company, lifecycle). Only those fields can be changed; enum values are checked against HubSpot's allowed options
- Leads: Approve / Not Approved also sets the new company property "Dashboard Approval Status" on the HubSpot company with the same website domain (never creates companies; says when none or several match)
- Overview "HubSpot Companies" now comes from HubSpot totals
- New env var: `HUBSPOT_ACCESS_TOKEN`

### HubSpot-style views
- Hubspot list now mirrors HubSpot's index: object switch (Contacts / Companies), "All contacts" view tab, search, lifecycle-stage and lead-status filters, sort, HubSpot's default columns, numbered pagination and 25/50/100 per page
- New record page `/hubspot/{contacts|companies}/{id}` laid out like HubSpot (left: header + Key information; centre: About tab + profile card; right: associated companies/contacts). Each card has its own Edit button and edits/saves only that card to HubSpot, with a banner naming the card being edited
- `PATCH /api/hubspot` now takes `{type, id, properties}`; every field is validated (allowed fields only, email / phone / domain formats, enum choices, length)
- Not included (needs extra HubSpot permissions): owners, deals, tickets, activity timeline. The Activities tab and "Open in HubSpot" link out to HubSpot

### Create contacts and companies
- "+ Create contact" / "+ Create company" button on the Hubspot list opens a form (light modal, Escape to close) and adds the record to HubSpot, then opens its record page
- `POST /api/hubspot`: same field checks as edits; requires an email or name (contacts) or a name or domain (companies); refuses duplicates (existing email or domain) and links to the existing record

### Documents split
- Document Library (`/documents`) and Gail Approval (`/gail-approval`) are separate pages, each with its own item under the Documents group in the sidebar

### Browser tab icon
- Replaced the default Next.js icon with the Cowley "C" mark (`app/icon.png`, `app/apple-icon.png`), cropped from the logo
