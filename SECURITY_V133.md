# Gimi security v133

Changes:
- Checked image bindings for wishes, offers, crowds and avatars. Existing unchanged image references remain valid.
- Server validation leases prevent replacement between checking bytes and recording the stored object version.
- A published image cannot be deleted/replaced directly through Storage; detach it first or upload a new path.
- Passwordless deletion uses a short-lived, one-use intent and a NEW Auth session for the SAME account. Refreshing a token is insufficient. Login alone never deletes anything; final confirmation is separate.
- GitHub Pages fallback: the application stays hidden until top-level context is confirmed. In frames it stops and navigates only that frame to about:blank. This is not an HTTP frame-ancestors header; configure that header on a hosting platform that supports it.

Deployment order:
1. Apply security_v133 migration (does not activate mandatory validation yet).
2. Deploy gimi-image-check-v116 and hochu-delete-account-v31 with their relative modules, keeping internal JWT checks.
3. Publish the rebuilt index.html, generated bundles, frame guard and changed source files as one commit.
4. Verify guest navigation, normal top-level launch and framed launch on the published site.
5. Activate mandatory photo checks:
   UPDATE gimi_private.image_check_config_v116 SET required = true, updated_at = clock_timestamp() WHERE id;
6. Read back the flag, check permissions/advisors, verify Edge self-test and authentication rejection.

Leaked password protection (pending owner action):
Supabase organization is currently Free. The native HIBP check requires Pro or higher and Auth configuration access, neither supplied by the database connector. No paid upgrade was made. After the owner chooses Pro, enable Prevent use of leaked passwords under Authentication -> Sign In / Providers -> Email:
https://supabase.com/dashboard/project/vpgzqrwjttyasympoxjm/auth/providers?provider=Email
Alternatively run ops/enable-leaked-password-protection.mjs privately with SUPABASE_ACCESS_TOKEN. It changes only password_hibp_enabled and verifies it, without printing the credential. Do not put this credential in config.js.

Validation:
- Isolated PGlite database migration/permission/lease/reauth tests.
- Edge handler tests with mocked Auth and database; no real account deletion.
- Focused DOM tests for intent creation, wrong-account rejection, separate confirmation and upload retries.
- Chromium guest navigation at 320, 390 and 1440 px; iframe tests with and without sandbox/scripts.
- A physical iPhone and real Telegram/VK/SMS provider flows require a separate check when those providers are connected.

Rollback for an incident must be coordinated: reverting the client while avatar validation remains mandatory will reject old unchecked avatar uploads. Do not weaken RLS or expose service_role to solve upload failures. Keep the new image lease RPCs deployed while the new sanitizer is serving traffic.
