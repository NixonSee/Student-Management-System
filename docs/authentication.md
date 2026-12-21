# Shared authentication — Stage 5B

## Assignment fit

The brief describes ABC University's reliable, secure SMS for students, lecturers,
administrators and management. Part 1 requires a simplified prototype of one
selected functional requirement per member, with an 8–10 minute individual
demonstration. Authentication is shared infrastructure supporting those selected
functions, not a fifth functional requirement. No extra admin-management module,
manager portal, timetable, attendance or payment functionality is added.

Member D remains responsible for lecturer assessment creation, draft mark entry,
submission and release. Member C retains final course-result calculation and publication.
Part 2 also requires the team to design a revised automated build/test/security,
containerisation, staging and production deployment, monitoring and rollback
pipeline, plus documentation and evaluation. Adding authentication alone does not
complete Part 2 or guarantee a distinction. Declare and verify GenAI-assisted work.

## Shared contract

- One `/login` page; the verified Users.role determines where to go.
- LECTURER -> `/lecturer/marks/overview`.
- ADMIN -> `/admin`; STUDENT -> `/student`. Both are minimal, protected landing
  pages until the respective teammates connect their modules. The original
  `/portal` route redirects to the verified role home. No extra admin module.
- The existing nine application tables are unchanged. Only active accounts may log in.
  Lecturers also require an active lecturer profile; students require a linked profile.
- Passwords provisioned by the new auth flow use a unique salt and versioned scrypt
  (N=131072, r=8, p=1) via Node crypto. Legacy disabled seed hashes are not accepted.
  For future Member A account creation, call `hashPassword()` on the server; never
  save a plaintext password or expose passwordHash in an API.
- The session cookie is HttpOnly, SameSite=Lax, Path=/, Secure in production, and
  expires after one hour; HTTPS is required in deployment. HMAC-SHA256 authenticates
  the opaque account ID, expiry and credential-version binding. The token contains
  no password or password hash. Every protected server read/action must call
  `requireUser()` or `requireRole(role)`, which rechecks the account. A password or
  account update invalidates existing sessions.
- Use `requireRole("ADMIN")`, `requireRole("LECTURER")` or
  `requireRole("STUDENT")` from `@/lib/auth/server` in server components and
  server actions. For data/mutations also verify ownership/assignment and validate
  inputs close to the database. Do not trust a role, lecturer ID or student ID from
  client form data.
- `PortalShell` now accepts optional `accountName` and `signOutAction` props so
  all members can reuse the same sidebar and logout control.

## Local setup

Keep the existing `DATABASE_URL` pointing to the private local sms_db; the shared
initial migration and development seed must already have been applied. Do not
replace or commit your .env. Add a unique private 64-character random hex secret.
PowerShell (run only if .env exists and no secret is set):

```powershell
if (-not (Select-String -Path .env -Pattern '^\s*SMS_SESSION_SECRET\s*=' -Quiet)) {
    $smsSessionKey = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
    Add-Content -Path .env -Value ("`r`nSMS_SESSION_SECRET=" + $smsSessionKey)
    Remove-Variable smsSessionKey
}
```

Use a distinct strong secret in staging and production via the deployment platform's
secret configuration. Never add it to .env.example, source control, screenshots or
logs. No usable passwords are inserted by the original seed. Activate only the
desired local synthetic account using a private password of 15–128 characters:

```powershell
$smsPassword = Read-Host "Choose a private password (15-128 characters)" -AsSecureString
$env:SMS_LOCAL_ACCOUNT_PASSWORD = [System.Net.NetworkCredential]::new("", $smsPassword).Password
$env:SMS_ALLOW_LOCAL_ACCOUNT = "1"
try {
    npx tsx scripts/provision-local-account.ts lecturer
} finally {
    Remove-Item Env:SMS_LOCAL_ACCOUNT_PASSWORD -ErrorAction SilentlyContinue
    Remove-Item Env:SMS_ALLOW_LOCAL_ACCOUNT -ErrorAction SilentlyContinue
    Remove-Variable smsPassword -ErrorAction SilentlyContinue
}
```

Use `lecturer@demo.invalid` and the password you chose. The local script only
activates specific disabled synthetic accounts in local sms_db. Repeat activation
is refused; an explicit `--reset` after the role permits replacing the password
of that specific active local synthetic account, invalidating its outstanding
sessions. To test the admin or student path, rerun the block with argument
`admin` or `student` and choose a separate password; emails are `admin@demo.invalid` and `demo001@demo.invalid`.
No usable passwords are placed in the repository or automatically created.

Run `npm run dev` and open http://localhost:3000. In local development, the cookie
is allowed on HTTP localhost. In a production build the Secure flag requires HTTPS.
Test sign-in, incorrect password, direct protected-page access while signed out,
attempted lecturer-page access by an admin/student, and sign-out.

## Verification

```powershell
npm run db:generate
npm run lint
npm run build
node --import tsx --test tests/auth/session.test.ts tests/lecturer/assessment-validation.test.ts tests/lecturer/mark-workflow.test.ts tests/lecturer/portal-summary.test.ts
```

The opt-in `tests/auth/auth-service.integration.test.ts` and
`tests/lecturer/database-service.integration.test.ts` require a migrated isolated
local sms_test database, using SMS_TEST_DATABASE_URL. Refer to
`docs/lecturer-database-services.md` for how to create and migrate it safely.
They create unique test fixtures and clean up only their own records.

## Limitations and next steps

- The lecturer pages are login-protected but still use the prototype data provider
  in this stage. They do not yet save marks in PostgreSQL through the interface.
  Stage 5C will replace it with actual authorized workspace queries and actions.
- Admin and student routes contain protected welcome pages only. Their module
  integrations are the respective members' responsibility.
- The stateless signed session avoids modifying the approved schema. Sign-out
  removes the current browser cookie; a stolen copy can remain valid until expiry
  or account/password change. Production assessment should consider revocable
  server-side sessions and a standard maintained auth library, with team approval
  for schema/dependency changes.
- The login throttler is per-process only (5 attempts per normalized email per
  10 minutes, two simultaneous password verifications). Multi-instance deployment
  requires distributed/edge rate limiting, operational monitoring, audit controls
  and secret management. No claim of production-grade security or scalability.
- Tested using real Next.js production HTTP routes and Prisma's adapter against
  isolated PGlite PostgreSQL-compatible data; actual Windows PostgreSQL, browser
  rendering and full end-to-end UI persistence remain to be verified.

## References

- Next.js Authentication guide: https://nextjs.org/docs/app/guides/authentication
- Next.js Data Security guide: https://nextjs.org/docs/app/guides/data-security
- OWASP Password Storage Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
