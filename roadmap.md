# Courtside Staging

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
- [ ] Phone menu position (top like Courtside, or bottom as before): built at the top; waiting on the owner's choice.
- [ ] Not accepted, merged or published: waiting on the owner's review.
