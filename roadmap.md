# Courtside Staging

## School / AAU or Club team field (this draft only)
- [x] Load the owner's full school list as the source: 37,622 unique schools, 50 states + DC, 10 MPSC 2026-27 members, ids kept as text.
- [x] Add the School / AAU or Club name field to both create-team forms, with "Use [typed name]" always available and club search honestly labelled unavailable.
- [x] Verify: Courtside tests pass; browser walkthroughs with made-up coaches at desktop (keyboard), phone and iPad sizes (taps), including an unreachable school list. Physical devices not checked.
- [ ] Not accepted, merged or published: waiting on the owner's review.

## Team management
- [x] Add team-name editing and confirmed roster removal; preserve recorded games and read-only access.
- [x] Add confirmed team deletion including roster, schedule and saved games, per the owner's choice.
- [x] Clear deleted teams' sharing access through the existing owner-protected save.
- [x] Keep multiple teams and yearly seasons separate, with clearly labelled name/season creation, editing and switching.
- [x] Verify team management: all 102 Courtside tests passed; fictional-team browser checks passed at desktop, phone and iPad sizes; disposable PostgreSQL checks confirmed revision protection, sharing cleanup and other-team/coach isolation. Physical installed devices not checked.

## Live quarter controls
- [x] Add visible Q1–Q4 navigation and a confirmed End game action without leaving live stats.
- [x] Verify quarter-scoped recording, shot filtering, finalization and layouts: 23 tests passed; live controls checked in a browser at desktop, tablet, phone landscape and portrait sizes using fictional games.

- [x] Remove the two sample links from the sign-in menu.
- [x] Verify updated sign-in, retired Team Mode address and Courtside sign-in in the browser; all 33 tests and startup checks pass.
- [x] Remove old Team Mode screens and retire its address; keep Courtside, Track a team, saved scorebooks and PDFs.

- [x] Apply simpler sign-in and navigation patch exactly in this draft only.
- [x] Run the full test suite and startup checks.
- [x] Test sign-in, both starting choices and the old-scorebook link with existing fictional accounts and outside services blocked.
- [x] Apply the one-file previous-login rollback exactly in this draft only.
- [x] Verify the restored sign-in screen with outside services blocked and confirm startup checks pass.
- [x] Apply the team profile onboarding patch exactly in this draft only.
- [x] Verify both starting choices, team setup, roster add/skip, dashboard return and parent read-only access with fictional accounts.
- [x] Fix team setup "Continue to roster" and "Add player" with plain buttons and key handlers; scorebook frame restrictions unchanged.
- [x] Verify with real clicks, taps and keyboard using the fictional accounts.
- [x] Read-only check: how the owner can sign in to this draft on their own device.
- [ ] Owner sign-in to this draft on their own device: waiting on the owner to choose an approach (nothing changed yet).

## Courtside Home: teams for everyone (this draft only)

- [x] Remove the read-only sample link and its "Explore sample dashboard" promotion from Courtside Home; the sample address itself still opens.
- [x] Any signed-in account can create a team with the existing two-step setup and owns only that team.
- [x] Private team code and join link; requests wait until the team's owner approves or declines.
- [x] Single-use, 7-day invitation links bound to one email, copied or shared by the owner; no emails sent.
- [x] Courtside dashboard matched to the standalone Courtside project, with view-only labels and real empty states.
- [x] Checked with made-up accounts at desktop and phone size: create with and without roster, join pending / approve / decline, valid, wrong-account, reused, turned-off and expired invitations, two teams, viewer isolation.
- [ ] Not accepted, merged or published: waiting on the owner's review.

## One layout and one palette for My Game and Courtside (this draft only)

- [x] Inventory every My Game control and access path before editing; parity checked afterwards at desktop, tablet and phone size.
- [x] Shared shell: same mode switcher, context row, menu row and spacing in both modes; My Game menu at the top like Courtside, on every My Game page.
- [x] My Game dashboard in the Courtside hierarchy: player/season hero with the existing log/live action, stat strip, first-class quick links, up next, recent activity.
- [x] Hoop Journal palette (existing theme tokens, light and dark) across both modes, including the Courtside scorebook; team colours only on crest, stripe, faces and score markers; live scoreboard always uses the dark set.
- [x] Reported preview startup error: not reproducible on a fresh load; the app now reloads once by itself if its code fails to download.
- [x] Side-by-side fixture walkthroughs at desktop, tablet and phone size with outside services blocked.
- [ ] Owner to confirm in the editor preview (it cannot be opened from the build environment).
- [x] Phone menu position: owner chose the top, like Courtside.
- [ ] Not accepted, merged or published: waiting on the owner's review.

## Draft 4 (unpublished; no accept, merge or publish)
- [x] Coach invites a parent to view one player (Invite parent on the roster); parent lands on that player's read-only summary; "Take this beyond the box score" card with Explore My Game and opt-in linking. Checked with made-up accounts: 51 server checks, browser at desktop and phone size. Not checked in a browser: the linked row on the My Game dashboard (made-up accounts stop at the existing age confirmation screen).
- [x] Courtside roster import from a photo in team setup and the roster editor: Take photo and Choose photo or file, editable review, unreadable and duplicate lines flagged, existing players never changed, photo not kept. Checked with a fixture reader at desktop and phone size; refusals for signed-out, viewer and other-team callers checked on the real function. Not run: a real photo through the live reader (kept off by request) and a physical phone camera.
- [x] Courtside team schedule import in Games: calendar or RSS address through the existing fetcher (its allowed hosts only), pasted feed or calendar text, photo or screenshot through the existing reader; review with edits, deselect, duplicate checks; adds upcoming games only, never scored games; MaxPreps pages refused with guidance. Checked with made-up feeds and stubbed fetch and photo reading at desktop and phone size. Not available: Atom feeds, any MaxPreps feed, automatic re-import. Not run: live fetch or live photo reading.
- [x] Halftime Brief in the live scorer: one tap from the footer, ready cue at halftime that opens nothing by itself, one-tap return that keeps the scorer as it was; score, two top recorded patterns with numbers and what they rest on, one conditional next step; first half only, built on the device from saved plays (works offline), coaches only. Checked with made-up games in tests and in a browser at phone-landscape, tablet and desktop size. Not built: optional Coach AI wording. Note: Courtside scores in quarters only today; the brief also handles a halves game but there is no halves option to pick.
- [x] My Game live stats capture redesign in the Courtside scorer arrangement for one personal player: compact header, tappable half-court (tap spot, then Made/Miss, 2/3 suggestion with override), large core controls, portrait and landscape layouts; keep every existing stat, undo, photo, save/resume/offline and old sessions; chart locations stored on the attempt (additive, draft-only if schema work is needed); becomes the default only after parity
  - Landscape-first (owner clarification): court in the centre, all current stat controls in two side columns, compact top line (player/opponent, points/period, camera, undo), every stat visible without scrolling in landscape; rotate hint plus a usable compact portrait fallback; no forced rotation; Courtside layout unchanged
  - Done and checked with made-up games in tests and a browser (667x375, 844x390, 375x667, 390x844, 1024x768, 768x1024, desktop). Not checked: a physical phone, the photo upload, and adding pins to an already-saved game via Resume Live Stats (rule unit-tested only).

## My Game live capture: court left, stats right (this draft only)

- [x] Sideways: court about 55% on the left with one Made/Miss pair, every other stat on the right; upright fallback with the court on top.
- [x] Field goals only by tapping the court; the spot alone decides 2 or 3 (owner's choice); standalone 2PT/3PT Made/Miss buttons removed everywhere; FT Made/Miss kept.
- [x] Checked with the made-up player at 844x390, 667x375, tablet and upright: made 2, missed 3, made 3, free throws, move/cancel/undo, rotation, save and reload.
- [ ] Not accepted, merged or published: waiting on the owner's review.

## Draft 6: My Game dashboard link, single logo, shot charts (this draft only)

- [x] Dashboard link (menu and logo) and the back-to-dashboard buttons inside My Game stay in My Game for an account that starts in Courtside; Back returns in one press.
- [x] One Hoop Journal logo on every My Game page at every screen size.
- [x] Shots view in Progress → Stats: shot locations with made/missed, zone efficiency, hot spots, trend by game, one-game view, Season / Last 3 / 5 / 10.
- [x] Checked with two made-up players on one account: 17 new tests, and a browser at desktop, tablet and phone size.
- [ ] Not checked: recording a new game in Live Stats and then opening Shots (covered by tests and by reloading saved games only); a physical phone.
- [ ] Not accepted, merged or published: waiting on the owner's review.

## Draft 7: Voice Mode in the My Game live scorer (this draft only)

- [x] Optional Voice Mode: explicit start per game, Listening / Paused / Off, Pause and Stop, hands-free and push-to-talk, browser speech recognition only, nothing spoken stored.
- [x] Clear calls logged through the normal recording and undo; unclear, negated, other-player and low-confidence speech held for an OK; per-call undo; court tap to place a spoken shot.
- [x] Checked with a stand-in microphone and made-up phrases: 55 new tests, and the real scorer in a browser at 844x390, 667x375, 390x844 and desktop.
- [ ] Not checked: a real microphone or real speech anywhere, a physical iPhone or Android phone, the installed app, a gym.
- [ ] Not accepted, merged or published: waiting on the owner's review.
