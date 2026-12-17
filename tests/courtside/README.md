# Courtside in Hoop Journal

Open the app at the root to choose Player or Courtside. Existing player navigation and deep links bypass the chooser. The mode switch stays visible on dashboards. The standalone prototype supplies the isolated scorebook UI. Its sandbox has no Supabase credentials. Hoop Journal owns authentication and all RPC calls.

## Staging rollout

1. Use a staging copy of Hoop Journal with its normal auth configuration. Apply the new migration before enabling the client. No standalone database or user credentials are required.
2. An administrator provisions the approved, verified Hoop Journal account using its auth user ID. Run the following in the database administration console after replacing the placeholder. Do not commit user identifiers or use service credentials in the app.

```sql
insert into hj_courtside.coaches(id)
select id from auth.users
where id = '<verified-coach-uuid>'::uuid
  and email_confirmed_at is not null and not coalesce(is_anonymous,false)
on conflict do nothing;
```

3. Open /mode/courtside. Create a team, or use Access & import for the original Courtside JSON format. Review the imported roster and scores. New teams only, no sample teams. This does not migrate the independent Lovable database. The legacy device scorebook remains at /team-mode.
4. Use fictional accounts. Grant a verified email whole-team access or one athlete. Each grant replaces any prior grant for that team and email. Confirm the Family screen reflects only finals, including corrected scores, within one successful 15-second refresh. Revoke and confirm the next refresh clears the team. No invitation messages are sent.
5. For an athlete grant, choose an owned profile from the Family view. Confirm Player shows the linked PPG and games with a link to progress. Verified stats remain separate from editable personal stats, XP, and personal season totals.
6. Test native OAuth redirects and landscape on iOS and Android. Review the database policies and the app's youth-data permissions before rollout. Deploy through the existing Hoop Journal release path. Roll back the UI independently of the database to retain scorebooks.

## Limits

One coach edits a book at a time. The server compares revisions and rejects stale writes. A pending draft is stored per account on the device when space allows. Wait for Synced before closing or switching devices. A conflict requires backing up local edits and reconciling them manually. Offline cold starts need a connection. The RPC stores the whole book including images with a 12 MB JSON limit. Measure payloads and move media to private object storage before larger deployments. Read-only feeds omit imagery and private notes. Account deletion cascades to owned books.

## Team access

Any verified account can create a team: saving a first valid scorebook makes that account the owner of the teams in it and of nothing else. No administrator step is needed, and the provisioning statement above is now optional. People join a team in one of three ways, and each ends in the same read-only access to finalized games:

- **Team code.** The owner turns on a private 16-character code for one team under Team access. A code only opens a pending request and shows the requester the team's name and season. The owner approves or declines. Replacing or turning off the code stops the old one.
- **Invitation link.** The owner creates a link for one email. It lasts 7 days, works once, can be turned off, and only works for the account with that verified email. Only a digest is stored, so the link is shown once. No email is sent.
- **Direct grant.** As before, for an email the owner already knows.

Limits enforced by the database function: 50 teams per scorebook, 100 players per team, 10 open requests per person, 100 open requests and 50 open invitations per team, one request per person and one open invitation per email for each team.

## Tests

Run Vitest for the scorebook import checks. Inside a draft, `bun tests/courtside/team-access.ts` exercises the team access rules as real signed-in fixture accounts against the draft's own data; it refuses to run anywhere else. In a disposable empty PostgreSQL database only, run mock.sql, then both Courtside migrations in order, then cloud.sql with assertions enabled. Never run mock.sql against Supabase. The SQL tests simulate authenticated roles and check team boundaries, read-only access, email verification, profile linking, corrections, stale saves and revocation.
