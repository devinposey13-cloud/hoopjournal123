# Project rules

- Courtside access is decided only inside the `public.hj_courtside` database function; the `hj_courtside` tables stay unreachable from the app and the screens never grant or widen access themselves. Why: one audited place for team permissions.
- Every way of joining a Courtside team (approved request, invitation, direct grant) ends in a row in `hj_courtside.grants`, which is read-only and filtered to finalized games. Why: new join paths cannot expose more than existing viewers see.
