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
- ADMIN -> `/admin` for an overview and `/admin/students` for registration, search
  and profile editing. STUDENT -> `/student` to view their own profile and edit their phone number and address.
  The original `/portal` route redirects to the verified role home.
- The existing nine application tables are unchanged. Only active accounts may log in.
  Lecturers also require an active lecturer profile; students require a linked profile.
- Passwords provisioned by the new auth flow use a unique salt and versioned scrypt
  (N=131072, r=8, p=1) via Node crypto. Legacy disabled seed hashes are not accepted.
  Registration creates an active academic profile and a disabled student account
  with a randomly generated password hashed on the server. Academic status and
  sign-in access are separate. Changing the university email changes the login
  address and invalidates existing sessions.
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

## Registering a student

1. In **Student management**, choose **Register student**. Enter the student ID,
   names, university email, programme, intake and year of study. The university
   email is stored in `Users.email`. Prisma creates both records in one write.
2. Open the new profile and select **Create activation code**. Share the code
   privately with the student via their verified university email. The prototype
   has no automatic email delivery. Creating a replacement invalidates the old code.
3. Students select **Activate your account** on `/login`, enter the university email
   and code, choose a password and sign in. Only an active academic profile with
   a disabled student login can be activated. The code expires after 24 hours.
4. Students can edit their own phone number and address on `/student`. Administrators
   manage official details from the student directory. If a record changes while
   a form is open, reopen the form before saving.

While awaiting activation, the disabled login's `passwordHash` holds a versioned
digest of the random code, email and expiry. The sign-in verifier rejects this
format. Activation replaces it with the student's scrypt password hash and sets
the login to active in one conditional write. The code is never included in a URL.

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

For `admin@demo.invalid`, the PowerShell shortcut below prompts twice for a
private password and runs the same local provisioning script. Choose one command.

```powershell
.\scripts\admin-password.ps1         # First activation of the disabled demo admin
.\scripts\admin-password.ps1 -Reset  # Replace an active demo admin's password
```

Run `npm run dev` and open http://localhost:3000. In local development, the cookie
is allowed on HTTP localhost. In a production build the Secure flag requires HTTPS.
Test sign-in, incorrect password, direct protected-page access while signed out,
attempted lecturer-page access by an admin/student, and sign-out.

## Verification

```powershell
npm run db:generate
npm run lint
npm run build
node --import tsx --test tests/student/profile.test.ts tests/auth/session.test.ts tests/lecturer/assessment-validation.test.ts tests/lecturer/mark-workflow.test.ts tests/lecturer/portal-summary.test.ts
```

### Student integration tests

Run `npm run test:student` from the project folder. The command uses a separate,
migrated local PostgreSQL database named `sms_test`. It uses `SMS_TEST_DATABASE_URL`
when set. Otherwise it takes the local `sms_db` connection from `.env` and switches
the database name to `sms_test` for the test process only. It does not edit `.env`.
The test verifies the connected database name before writing and removes its own
temporary records afterward. No development seed is needed.

The tests cover disabled logins, expired and replaced activation codes, concurrent
redemption, administrator permissions, student profile ownership, duplicate IDs
and emails, conflicting updates and persistence through a fresh Prisma connection.

For a new machine, follow the local database setup in
`docs/lecturer-database-services.md`. The integration tests under `tests/auth`
and `tests/lecturer` also use `SMS_TEST_DATABASE_URL`.

## Limitations and next steps

- The lecturer pages are login-protected but still use the prototype data provider
  in this stage. They do not yet save marks in PostgreSQL through the interface.
  Stage 5C will replace it with actual authorized workspace queries and actions.
- Activation requires an administrator to deliver the code privately. The local
  demo password script remains limited to the original development fixtures.
- The stateless signed session avoids modifying the approved schema. Sign-out
  removes the current browser cookie; a stolen copy can remain valid until expiry
  or account/password change. Production assessment should consider revocable
  server-side sessions and a standard maintained auth library, with team approval
  for schema/dependency changes.
- The login throttler is per-process only (5 attempts per normalized email per
  10 minutes, two simultaneous password verifications). Multi-instance deployment
  requires distributed/edge rate limiting, operational monitoring, audit controls
  and secret management. No claim of production-grade security or scalability.
- Student registration, activation, sign-in, profile persistence and conflicting
  edits were also tested in Chrome with temporary local PostgreSQL records.

## References

- Next.js Authentication guide: https://nextjs.org/docs/app/guides/authentication
- Next.js Data Security guide: https://nextjs.org/docs/app/guides/data-security
- OWASP Password Storage Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
