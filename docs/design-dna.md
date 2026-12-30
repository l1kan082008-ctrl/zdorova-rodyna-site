# Design DNA — «Здорова Родина»

## Character

Warm, trustworthy and precise medical care. The public site feels calm and human; the admin panel feels efficient, compact and unambiguous. Every screen belongs to one system.

## Visual language

- Primary ink: `#073f45`
- Brand teal: `#087f82`
- Accent orange: shared site token `--orange` (`#ff7900`) for brand accents and primary actions
- On orange action surfaces, text and arrows are white, never dark (owner preference, 2026-09-05). Preserve this in default, hover and focus states.
- Soft surface: alias of `--surface-neutral` (`#f1f3f5`)
- Neutral information surface: `--surface-neutral: #f1f3f5`, shared by pale public information panels, preparation blocks, schedules, price headers and disclosure backgrounds. Avoid separate mint/grey default fills and decorative gradients on these surfaces. White canvas/cards, brand panels, semantic selection/hover/error/success states and image treatments remain independent.
- Canvas: `#ffffff`
- Border: `#d5e4e2`
- Muted text: `#587276` on white; lighter teal-grey values are reserved for non-text decoration
- Danger: `#a0443b`
- Typeface: Manrope, using the existing project font stack.
- Spacing follows a 4/8 px rhythm. Dense admin layouts use 8, 12, 16, 24 and 32 px gaps.
- Controls are 44–48 px high with 11–12 px radii. Content cards use 18–20 px radii.
- Shadows are subtle and functional; gradients and glass effects are not used in admin interfaces.

## Components

- Header dropdowns use one explicit open state: desktop mouse entry opens a category and leaving it closes it; click or Enter/Space toggles it. Switching closes the previous category. Outside click, leaving navigation focus and Escape dismiss it. Touch uses clicks. CSS hover and focus styling must not independently keep panels or backdrops open.

- Homepage services precede the promotional carousel. Mobile hero art and advantages are compact; the approved doctor fan and its scrolling remain unchanged. Quick actions use real links, and priced cards offer booking directly.

- Home search starts with quick directions, uses full-width readable result groups, preserves doctor queries, and keeps the selection summary sticky. Result counts distinguish shown items from total matches. Arrow keys focus result links; Enter opens the focused result (or first result from the search input).

- One button system: teal primary, quiet outlined secondary, red outlined destructive action.
- One form system: label above control, consistent height, border, focus ring and error placement.
- One card system: white surface, fine teal-grey border, restrained shadow.
- Icons are simple, single-colour and aligned to the same optical box.
- Browser and search favicons use the supplied orange/teal emblem on a tightly framed square canvas. Preserve transparent backgrounds and internal gaps, including on dark browser tabs (owner preference, 2026-09-28). Keep stable SVG, ICO and 96px PNG URLs plus a 180px Apple home-screen icon with a white background; preserve the full header logo separately.
- Lists expose state and hierarchy without decorative noise.
- Admin booking categories have stable semantic colours shared by statistics, row rails and labelled category badges. New requests use a subtle full-row opacity pulse (3.6 seconds) beneath stationary text. Pause the pulse while a row is hovered, focused or expanded; provide a remembered pause control and static highlighting for reduced motion. Processed requests keep their category colour without pulsing.
- Admin supports an explicit light/dark switch in the sidebar and login screen. Light remains the default; a first-party preference cookie scoped to `/admin` restores the selected theme during server rendering. The owner requests deep black without a green cast (2026-10-27): dark canvas `#000000`, neutral panel `#101010`, hover `#181818`, selection `#202020`, ink `#f3f3f3` and muted text `#b5b5b5`. Input outlines use neutral `#666666`; overlays are black. Teal `#75d5cf` is reserved for action accents and focus; semantic category colours are preserved. Filled primary buttons retain dark teal with white text. Theme scope includes admin portals and is removed when leaving the admin; public pages, photographs and public-facing content previews retain their original palette.

## Responsive behavior

- Public pages: header, footer, hero banners, catalogs and editorial sections share `--site-content-width`, capped at 1240 px with 24 px side gutters (16 px at 760 px and below). Nested sections use their parent width without subtracting the gutters again. Mobile header/footer surfaces stay full-bleed while their content uses the same gutter. Admin editor workspaces keep their independent widths.
- Tablet below 1180 px: workspace stacks while preserving preview and action order.
- Mobile below 760 px: all paired fields become one column; actions remain touch-friendly and never overflow.
- Small mobile below 430 px: horizontal padding and typography tighten without hiding core actions.

## Motion and accessibility

- Interactive overlays share `--overlay-blur: 24px` on a transparent background without tint, edge gradients or backdrop fade (owner preference, 2026-09-18). Do not stack content blur with backdrop blur. Decorative photo filters remain independent.

- State transitions last 150–220 ms and animate opacity/transform only where possible.
- On desktop (above 1080 px), booking, callback and calculator dialogs fade in while the blur increases from 0 to 24 px over the same 200 ms ease-out interval. The panels stay centered at full size and close immediately. Booking and callback forms include any after-hours notice in the first frame. Other dialogs and mobile forms retain the 300 ms ease entrance with .975–1 scale and a 16 px upward reveal. Reduced motion shows the final panel and blur immediately.
- Focus-visible rings are always present; controls retain semantic labels and keyboard behavior.
- Destructive actions require confirmation.
- Loading disables repeated submission and communicates progress.
- `prefers-reduced-motion` removes non-essential transitions.

## Quality gate

Substantial UI work is complete only after desktop and mobile visual QA, interaction-state checks, responsive overflow checks and a score of at least 90/100 from the repository UI quality rubric.

## Public banner typography

- Public hero and promotional headings share Manrope, weight 450 and letter-spacing -0.02em. The general banner tokens in globals.css use line-height 1.14; service banners use the approved 1.16 scale below.
- Service hero titles and the All Services intro follow the approved wart-removal scale: clamp(36px, 3.4vw, 48px), weight 450, line-height 1.16 and tracking -0.02em; at <=760px use clamp(28px, 7.2vw, 32px). Shared service-banner tokens live in service-banners.css. Descriptions use 17px/1.62 (15px/1.5 mobile), kickers 12px (10px mobile), and hero actions 19px/700 with 54px minimum height (14px/48px mobile), all in Manrope. Keep route-specific artwork and button colours. The homepage retains its own slogan scale.
- Preserve room for Ukrainian accents and descenders; do not restore compressed line heights below 1 or page-specific negative tracking overrides.

## Teal information panels
- Large teal information and support panels use the shared `--brand-panel-gradient`, matching the About page: a restrained upper-right radial highlight over the deep teal diagonal gradient. Apply to NSZU, consultation support, preparation contact panels, and CT/MRI closing calls to action. Keep existing image-backed heroes and control states independent.

## Service hero geometry
All service heroes share app/service-banners.css: 640px desktop, 700px tablet, 760px mobile (800px at 360px and below), with natural growth for enlarged text. Hero outer width follows `--site-content-width`, including 16px mobile gutters; desktop content padding is 48px (32px on tablet). On mobile, the top gap is 12px, corners 24px and content padding 28px 20px 240px, reserving space for the artwork. Photography and colour treatment remain service-specific. CT/MRI use the same geometry via explicit shared classes.

Service information sections use one editorial treatment at every viewport: white canvas, orange markers, unboxed preparation and process rows, and fine teal-grey separators. Desktop keeps paired information columns and three process columns; mobile uses one column. Important notes keep their semantic label/icon without a separate coloured card.

Laboratory directions use a centered section heading and three equal, unboxed topic groups across the shared content width. At tablet sizes, groups stack with two-column lists; mobile lists use one column. Preparation follows in its own centered section with two columns and an odd final item spanning both, keeping the same editorial markers and dividers.

The laboratory service page states that samples at the centre are collected without an appointment, in a live queue. Its closing panel reuses the shared CTA styling with a call action for preparation and collection hours; do not show the generic appointment/time-selection copy here. Home nurse visits retain their separate scheduled flow.

A calculator selection containing only laboratory categories offers “Уточнити аналізи”, retaining the chosen studies, CITO and estimate in the shared contact form. Its heading, consent and confirmation describe a callback about studies, cost and preparation, with an explicit walk-in notice. Treat this as a laboratory request when choosing branches and saving its service. Mixed selections and home collection keep their existing scheduling flow.

Public directory framing uses neutral #dedfe1 borders and black-alpha shadows, without teal tint. Contact action buttons use the shared pill radius; call actions are labelled Зателефонувати. Preserve approved mint selection surfaces and location-hover gradients.

The contacts address selector uses photo cards at every viewport. Each card shows the branch's gallery cover in a stable 3:2 frame, followed by its address, type, hours and service tags on white. Prefer a verified facade; existing entrance/interior photographs may stand in until a facade is available. Kostopil's legacy reception cover uses its verified gallery facade until an administrator changes the cover. Do not substitute another branch's building. Keep 16px card spacing, 20px corners, a quiet teal selected border, visible keyboard focus and the existing branch/map/gallery actions. Omit the enclosing list card to avoid nested frames. Above 1080px, use two card columns beside the map/details panel; cities with one branch retain a visible photo card beside that panel. At <=1080px, use one full-width column with details and actions expanding inside the selected photo card; keep the tapped card at the same viewport position when another card closes. Repeat taps collapse it. On mobile, service tags stay in the card header in both states; hide their detail-panel copy so closing animations never show duplicate tags. Animate opening and closing over 400ms with a soft ease, keeping outgoing content inert until it is fully hidden. Fast repeat taps continue from the current visual height; reduced motion skips the animation. Hold the selected card steady only while the visitor is not scrolling or interacting. A city with one branch shows a single expanded card without a redundant disclosure control or repeated address, hours and services. Show the full address including its room number in the mobile header. The map expands on demand inside that card; retain only one map and mount the gallery only when opened. All six branch text panels remain in the initial server HTML. At 761–1080px, use a shallower 2:1 photo frame. Use responsive, lazy-loaded images sized for each layout and gracefully omit unavailable photographs.

Public editorial section headings share 36px desktop / 28px mobile, 1.15 line height, weight 450. Section rhythm is 64px desktop / 48px mobile, with a 24px heading-to-content gap. These tokens exclude hero titles, card titles, footer navigation, and bespoke CT/MRI/cardiology/family sections.

The preparation guide reuses FAQ disclosure cards, including their radius, surfaces, typography, spacing, orange numbers, and plus/minus controls. Expanded recommendations and visit checklists have no nested cards. Its closing panel reuses ServiceBookingCta with preparation-specific copy.

Public floating dialogs share white surfaces, neutral #e5e7eb borders, a grey 0 24px 70px rgba(25,32,45,.16) shadow, 28px corners and 60px padding. At <=760px use 24px corners and 24px/20px vertical/horizontal padding. Branch dialogs apply the padding to their header and content panels.

The branch photo gallery is an exception on phones (<=760px, also landscape <=1080px when height <=500px): a transparent, borderless viewport viewer with no card shadow or rounded image frames. Keep the location heading available to assistive technology, a safe-area-aware close button, uncropped photographs and an unframed thumbnail strip. Photos move with native horizontal swipe and scroll snapping; hide arrow buttons on phones while retaining desktop arrows and keyboard navigation. Synchronize thumbnail selection with scrolling without interrupting the gesture, preserve pinch zoom and respect reduced motion for programmatic navigation. Selection uses opacity plus an accessible pressed state; keyboard focus remains visible. Preserve the shared mobile blur/portal behavior and the desktop gallery layout.

Public overlay scrollbars use one neutral treatment: 4px in WebKit/Blink, thin in Firefox, transparent track, #d5d8dd thumb and #b8bec6 on hover, without decorative gradients or arrow buttons.

Booking and callback fields share 48px height, 12px corners, 16px text, neutral #c9ced5 borders and a #087f82 focus border with a restrained 3px teal-alpha ring. Composite phone fields render focus only around their outer wrapper. Textareas retain natural multiline height and error states retain semantic red.

Public appointment, callback, family declaration and screening forms share a quiet after-hours notice before submission and in the successful confirmation. Use the neutral information surface, a 20px outline clock, compact readable text and the administrator schedule from site settings. Determine working hours in Europe/Kyiv, refresh while the form is open, and retain the submission-time state in the confirmation. Unsupported schedule text uses a neutral working-hours reminder without claiming the office is closed. The notice never blocks submission, uses no animation and does not promise an exact callback time.

Directory search controls (prices, doctors and FAQ) use a separate spacious capsule treatment: 62px height and 999px radius, matching the price toolbar and CITO control. Booking fields retain their compact 48px/12px geometry.

## Public page start spacing

All public routes use `--page-start-gap`: 40px desktop/tablet, 24px at 720px and below. Text intros use top padding; visual banners use top margin. Patient wrappers own this spacing so nested introductions and breadcrumbs do not double it. Defined in `app/page-spacing.css`.

## Mobile overlay rendering

At <=1080px, public floating dialogs and navigation blur the normal-flow main element with filter: blur(24px). All panels, including booking, are body portals; wrappers use display: contents and dismissal targets are empty transparent elements. Booking must use the same section/role=dialog structure as callback, rather than the native dialog top layer, which produces a different Safari toolbar boundary. Shared focus trapping and background inertness preserve modal accessibility. Do not add full-screen backdrop-filter surfaces, edge gradients or delayed blur transitions: these break Safari toolbar continuity. Keep safe-area spacing on controls and restore scroll/focus when closing. Desktop retains backdrop-filter overlays.

Mobile booking cards use the existing neutral border without an outer shadow: a tall fixed card would cast that shadow across Safari's toolbar boundary. Booking grid tracks and native selects have explicit inline-size constraints; branch options use city + branch name while the full address remains readable below at every viewport size.

Keep price search and CITO visible while browsing the catalogue. On phones the 52px search field and a compact CITO button stay below the header. Fade scrolling content at the toolbar edges to preserve the shadows of adjacent cards. A new query from deep in the list brings the first results into view.

The selected-price summary uses a solid brand-teal floating bar with “Обрано 3 послуги”, a prominent white total and an orange “Переглянути” action. Stack count and total below 560px. It retains a 48px mobile tap target, safe-area bottom clearance and space after the catalog. Render it in a body portal so it stays fixed to the viewport when the mobile background blurs. Keep the header in flow and lock viewport scrolling while the calculator is open.

Price categories, inline study lists and the mobile category menu expand and collapse over 260ms with a 200ms fade. Keep the bottom toggle in place when a long list closes. Collapsed rows are inert. Respect reduced motion by switching states immediately.

The calculator uses one overlay for editing the selection, entering contact details and confirming receipt. Show the selected services and estimated total with any CITO surcharge. Collapse lists longer than two items. Lab-only selections use the inquiry form. The back action retains the draft in memory until dismissal and asks for fresh consent. Keep the primary button visible while the form body scrolls on mobile.

CT/MRI body-area navigation uses compact three-column cards (196px minimum height, 14px gaps) with natural content growth; tablet retains two columns and mobile one column at 176px minimum. Keep the artwork, readable descriptions and full-card links; never duplicate a tall minimum height on the inner content.

Within the shared public frame, mobile header logos may shrink while action targets remain at least 44px. At 360px and below home advantages stack and long city/benefit labels retain room. Family medicine feature-panel headings cap at 56px and their point titles at 24px; declaration fields stack at 900px and below to stay inside the panel.

CT/MRI body-area cards have no decorative border in default or hover states. Their shadows use neutral black alpha (.055 at rest, .10 on hover), without a teal cast. Preserve the visible keyboard-only focus outline and the original anatomy artwork.

At <=760px, the booking form uses 18px side padding, 12px between blocks and 6px label gaps. Keep the title and submit action visible while the middle scrolls. Start with a short callback explanation, including after-hours timing when applicable. Show selected services and full addresses on white with neutral dividers. Allow editing in place and keep optional comments and long lists collapsed initially. Keep required fields visible, 48px inputs and submit actions, 44px minimum touch targets and Safari safe areas. Desktop dialog spacing is unchanged.

The family declaration application retains its approved mint background (#edf6f5) with a subtle upper-right radial teal highlight (rgba(42,165,164,.16), fading at 34%). This is an intentional exception to neutral information surfaces.

Homepage search fields and result panels have opaque white fills (#fff). The closed field and result panel use neutral black-alpha shadows; the open field sits above the panel and has no shadow of its own, so neither shadow can tint the adjacent white surface. Keep the full-screen mobile panel above the original field.

Homepage search frames use the same light neutral card border in default, focused and expanded states, without darkening on click. The CSS magnifier is optically raised by 4px to centre its circle and descending handle together at every size.

Homepage search rectangular surfaces and controls share --radius-card (20px): search fields, desktop result panel, suggestion buttons and action buttons. Keep circular icon controls and portraits circular; the full-screen mobile panel has square viewport edges. Search results use white unboxed rows with thin neutral separators; a faint neutral tint appears only on pointer hover or keyboard focus within the row.

The homepage About section uses a full-width neutral-grey band. Its copy and reception image remain inside the shared content width and responsive gutters; only the image retains rounded corners.

Homepage Services uses the white canvas; About retains the neutral-grey full-width surface (--surface-neutral, #f1f3f5). Both use 32px vertical padding on desktop/tablet and 24px at <=760px. Service card surfaces and their legibility gradients remain white.

Booking dialogs begin directly with their functional title; omit the redundant “Зворотний зв’язок” eyebrow for doctor, service, calculator and home-visit bookings. The calculator also starts with “Калькулятор вартості”, without the “Ваш вибір” eyebrow. Keep submission status messages and descriptive page-section labels.

The family declaration introduction follows the public editorial scale (36px/28px headings, 16px body copy) and shared 64px/48px section rhythm. Its three steps are a semantic ordered list on white with neutral dividers and orange numbers: three columns on desktop/tablet, compact rows on mobile. Keep the approved mint declaration form and teal NSZU panel independent.

Mobile modal panels retain the shared 300ms entrance on their own surface. The portalled navigation uses a 400ms ease entrance (opacity and 28px translation, without scaling). Closing is immediate: remove the panel and background blur together, release the focus trap and scroll lock, and restore focus without an exit animation. Background blur remains immediate on opening. The selected-services icon uses a brief 220ms entrance. Reduced motion disables these reveals. Mobile submenus expand to their natural content height without clipping or long per-item delays.

Doctor directory search and specialty selection are separate modes: typing a name or specialty searches all doctors and resets the category; selecting a category clears the query. Saved links with a nonblank search prioritize that search over a stale category. Clear, reload, profile return links and browser navigation keep the URL and controls in sync.

Directory filters are derived from the URL during the initial render, including server rendering. Profile return links retain the selected specialty or search and the doctor's card anchor; render the filtered list before native anchor scrolling, without a delayed full-list-to-filtered-list layout change or forced scrolling that overrides browser history.

Programme doctors expose a secondary outlined “Скринінг 40+” action above regular consultation booking in directory cards and profiles, keeping the orange “Записатися” action at the bottom. Focused mobile portraits use the same order with screening spanning the row above profile and booking; photo actions disappear above 720px when the detailed card is visible. The action opens the shared booking dialog with the programme, verified doctor and Стельмаха, 18-М address fixed. Use the programme's full-name and consent requirements, retain normal consultation booking separately, and block submission while the selected doctor cannot be verified.

## Image delivery

The Screening 40+ hero shows the programme's original white vertical SVG mark only at <=760px, in the open space left of the couple below the actions. Preserve its 211:267 aspect ratio and outlined lettering. Its width is clamp(72px, 21vw, 92px). A gentle 3.2s repeating cycle varies opacity from .72 to 1 and lifts the mark by 3px, so the animation remains visible after page load without changing its proportions; reduced motion disables it. The <=360px photo crop leaves both faces clear of the mark. Asset: `public/promo/screening-40-mark-white.svg`, unchanged from the [official programme logo pack](https://drive.google.com/drive/folders/1u2JcPXr7tUJGTTyJW7RxbE1fvPyQkIoR), white vertical SVG [source](https://drive.google.com/uc?export=download&id=1Nquj1JklWoPZ8HllqDMNhqoWmxlIKOB7).

Preserve original public assets and approved crops. Public raster images use Next Image at quality 85 (brand marks 90), accurate responsive sizes and lazy loading below the fold; preload only prominent above-the-fold media. CSS promotional and managed editorial backgrounds use responsive image-set URLs from the same optimizer. Prepare current and adjacent promo images near the viewport, and autoplay only while visible. Resolve the known public image redirect routes to their trusted Vercel Blob source before optimization. Admin uploads retain existing byte limits, validate the complete raster, reject animation, auto-orient and resize without enlargement (1600px doctors, 2400px other images); use WebP quality 88 only when resizing is needed or the result is smaller.

Homepage promotional banners advance every four seconds with a 400ms eased slide transition. Restart the full interval after manual selection; pause outside the viewport and during hover or keyboard focus, and disable autoplay for reduced motion.

Promotional banners follow primary-pointer dragging directly, with grab/grabbing feedback and a six-pixel horizontal intent threshold. Release snaps to a neighbouring banner or back to the current one; the first and last slides loop through inert visual neighbours without a long rewind. Pause autoplay throughout contact, preserve vertical touch scrolling and pinch zoom, and suppress the click generated by a drag while keeping ordinary links and keyboard controls available. Reduced motion retains direct manipulation but removes animated snapping.

The homepage doctor ribbon supports primary-button mouse dragging with a 6px horizontal threshold, grab/grabbing feedback and a short glide capped at 220px. Dragging cancels pending automatic alignment and suppresses the resulting pointer click; normal card selection, profile links, keyboard and native touch scrolling remain available. Reduced motion removes the glide.

## Admin interface — 2026-09-21

The admin shell and history portals use the scoped `admin-ui` design language: Manrope, white panels on #f1f3f5, #087f82 primary actions, quiet secondary actions and red outlined destructive actions. Controls have a 44px minimum target and 12px radius; panels use 20px corners and light neutral borders/shadows. Sidebar icons share one 20px SVG stroke style. The mobile navigation is a focus-trapped dialog with Escape, focus restoration and inert closed content.

Admin sessions return to the password screen after 30 minutes of inactivity or the existing eight-hour maximum. Only actual interaction extends inactivity; background data loading and session checks do not. The login screen explains that the session ended and returns to the previous section after sign-in. Existing recoverable form drafts are flushed before automatic navigation, which bypasses leave warnings. Temporary network or service failures alone do not trigger a logout.

Booking detail deletion uses the shared ghost button with a trash outline icon and muted “Видалити” label, without a coloured frame at rest. The danger intent appears on hover or keyboard focus; the 44px target, visible focus and confirmation remain. “Не відповідає” is a separate follow-up status for unanswered calls. Historical closed records remain “Завершено”; show their statistics/filter only when relevant and do not offer that legacy status for new transitions.

Booking periods use one calendar button in the statistics header, available even when statistics are collapsed. Its anchored dialog shows quick presets and two consecutive months on desktop; at <=1000px it uses one month and a compact preset selector. The selected interval has a quiet continuous tint and solid teal endpoints in both light and deep-black themes. Date inputs accept Ukrainian day-month-year notation and eight numeric digits. A single day or inclusive range changes both statistics and the list only after “Застосувати”; Cancel, outside click and Escape discard the draft and restore focus. Preserve category, status and search, and return pagination to page one. Future dates are unavailable. Calendar arrows, Home/End and PageUp/PageDown support keyboard navigation; resizing preserves the focused date. Use the shared admin tokens, outline icons, visible focus and modal focus trap without adding a calendar dependency.

Booking rows display the saved indicative amount below the study name, with the same amount in expanded details. Imaging requests without a saved amount show a quiet “Вартість не збережена” label; never substitute today's catalogue price for a historical request. Single CT/MRI/ultrasound bookings show the selected study's estimate beneath the existing service selector, then resolve and save the price from the active server catalogue on submission. Preserve the existing compact row rhythm, full study title in details, theme tokens and calculator totals.

Doctor management includes 44px list portraits with initials fallback, separate primary/repeat consultation prices, a location selector using published branch addresses, and one searchable multi-specialty picker for create/edit. Academic titles have a separate optional checkbox group for degrees and titles; preserve existing labels and include selected titles alongside the public specialty. Academic titles and age qualifiers are not suggested as specialties. Pulmonologist and phthisiatrist choices are available before a profile uses them. New doctors are only created after submitting the form. Safe drafts, navigation guards, Ctrl+S and revision restore remain supported. Price fields normalize to the saved server values; empty prices mean unspecified, not zero.

Doctor branches use one labelled checkbox group in both create and edit, with full wrapping addresses, 44px rows, a selected count and clear action. Preserve saved legacy addresses, including when the location list fails to load. Public profiles show each assigned address on a separate line; appointment forms offer the selected doctor's assigned locations.

QA: production build; browser checks at 360, 390, 768 and 1440px; create/edit/clear prices and specialty validation with isolated in-memory UI fixtures. Persistent doctor CRUD, legacy schema migration and revision restore are covered with isolated SQLite tests; PostgreSQL adapter translation is checked without a live connection. No production records, live migrations or deployment were performed.


Doctor visibility and ordering use the same create/edit save flow: a labelled switch, a nonnegative numeric rank (lower first), and a separate visibility filter alongside search. Hidden profiles remain editable with a muted portrait and explicit status badge. Keep the existing homepage priority during migration; published consumers share the saved order and never restore hidden records from default content after a database failure.

The Settings section owns the common site phone, email, address, working hours and optional social links. It follows the existing admin panels, 44px controls, save feedback, Ctrl+S and recoverable drafts. Per-branch contacts stay in Locations. Shared public contacts are supplied from the server through a context provider, without an extra browser fetch.

Follow-up QA: 91 automated checks and production build passed; desktop 1440px, tablet 768px and mobile 390/360px inspected. Isolated browser fixtures verified hide/save/filter, rank zero, settings save/error/retry, Ctrl+S, optional social clearing, draft recovery, mobile navigation Escape/focus return and no horizontal overflow. Native leave-confirmation automation stalled in the preview browser, so its dismissal path was not fully verified in this pass. No real data was modified and nothing was deployed.
