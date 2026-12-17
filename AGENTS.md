# Project rules

- Courtside access is decided only inside the `public.hj_courtside` database function; the `hj_courtside` tables stay unreachable from the app and the screens never grant or widen access themselves. Why: one audited place for team permissions.
- Every way of joining a Courtside team (approved request, invitation, direct grant) ends in a row in `hj_courtside.grants`, which is read-only and filtered to finalized games. Why: new join paths cannot expose more than existing viewers see.
- My Game and Courtside share one shell: the style constants in `src/features/courtside/ui.ts` and `ModeSwitch`; `Navigation` is the only My Game menu at every screen size. Why: one place to change layout for both modes.
- Colours come from the theme tokens in `src/index.css` in both modes; the Courtside scorebook frame receives them from `Frame.tsx` and maps them in `theme.css`, with team colour limited to crest, stripes, faces and score markers. Why: the frame cannot inherit the host theme, and team colour must never restyle the shell.
