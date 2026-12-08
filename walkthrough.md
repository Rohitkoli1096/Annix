# MessMate Platform Upgrade & Security Hardening Walkthrough

Handcrafted by Rohit Koli (`rohitkoli97p@gmail.com`).

## Core Functional Upgrades
1. **Plan-Based Pricing & Real Server/UI Service Gating (`₹99/mo` Pro & `₹299/mo` Campus Scale)**:
   - **Community Starter (`FREE`, ₹0/month)**: Up to 30 active member seats, up to 2 active staff accounts, Lunch/Dinner QR attendance & pass check-in, meal ON/OFF switches, daily food ratings, rebate calculation, UPI QR/UTR & cash billing, daily expense entry, notices, tickets, and polls.
   - **MessMate Pro (`PRO`, ₹99/month · ₹990/year)**: Unlocks unlimited active members & staff logins, custom Daily QR counter rotation (`POST /api/qr/daily/rotate`), Kitchen Pantry inventory management (`/api/inventory`), Admin Note-Down Logbook (`/api/admin-notes`), AI Menu Planner & Demand Forecast (`/api/ai/menu-planner`, `/api/ai/demand-forecast`), and formatted Excel (`.xlsx`) exports across Billing, Members, Attendance, Menu, Expenses, and Operations.
   - **Campus Scale (`ENTERPRISE`, ₹299/month · ₹2,990/year)**: Unlocks everything in Pro plus Real Email Dispatch (welcome credentials, monthly fee-due email blasts, test verification), WhatsApp Cloud Alerts & OTP Sender Verification, Autonomous IST AI Menu & Ops Guard, and AI Monthly Margin Digest.
2. **Real Email Delivery System (`server/integrations.ts`, `server.ts`, `SettingsView.tsx`, `BillingView.tsx`, `MembersView.tsx`)**:
   - Supports Resend HTTP API (`RESEND_API_KEY` + `MAIL_FROM`) or Nodemailer SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`) strictly via server environment secrets.
   - Includes Admin email preferences (`enabled`, `notifyMemberWelcome`, `notifyFeeDue`, `notifyMealOff`, `replyToEmail`), live test email dispatch (`POST /api/email/test`), bulk monthly due reminders (`POST /api/email/send-due-reminders`), automatic welcome emails on member creation (`POST /api/members`), and a 200-entry dispatch audit log (`GET /api/email/logs`).
3. **Admin-Only Member Provisioning & Hidden Packaging Paths**:
   - Removed member self-registration (`REGISTER_MEMBER`) from the landing page, login modal, and backend (`POST /api/auth/register` returns HTTP `403`, and Google/Firebase OAuth rejects unregistered diner accounts). Members are provisioned exclusively by their Mess Admin inside the Mess Console.
   - Removed internal `apk/` filesystem path disclosures from `/api/download/apk-status`, landing cards, and modal copy while keeping Android APK/Web installer flows intact.
4. **Landing Page Refinement & Security Overview Page (`src/components/AuthScreen.tsx`)**:
   - Refined the hero virtual workspace dashboard and mobile phone preview proportions (wider horizontal workspace, tighter vertical height), kept the single-row centered navigation bar, and added a dedicated **Security** overview page detailing tenant isolation, authentication, and payment integrity.

---

# Security Summary
- **Strict Website Owner Tenant Isolation (`server.ts`, `server/auth.ts`, `SuperAdminConsole.tsx`, `App.tsx`)**: Removed all platform-owner impersonation and cross-tenant member access. `SUPER_ADMIN` accounts manage B2B mess workspaces, subscription tiers, GST orders, co-owners, and commercial inquiries only—never mess member rosters, attendance logs, food ratings, notes, tickets, or member payment proofs. Removed the `SUPER_ADMIN` bypass from `requireRole` so mess-scoped routes strictly verify workspace ownership.
- **Session, Password & OAuth Hardening (`server/auth.ts`, `server/integrations.ts`, `server.ts`)**: Eliminated disk-persisted `.jwt_secret` fallback in favor of environment/ephemeral secrets, enforced minimum 8-character passwords platform-wide, required verified Google `email_verified` claims, and protected all cookie-authenticated mutations with `HttpOnly; SameSite=None; Secure; Partitioned` cookies and `X-Requested-With: MessMate-Client` CSRF validation.
- **Authenticated Uploads, Cryptographic QRs & Formula-Safe Exports (`server.ts`, `server/qr.ts`, `src/lib/excel.ts`)**: Restricted `GET /api/uploads/:filename` to authenticated owners/admins/staff (blocking unauthenticated access and cross-mess file enumeration), enforced server-side HMAC-SHA256 verification on QR payloads, validated Razorpay captures and UTR uniqueness (`409 Conflict`), rate-limited sensitive auth/email/QR/payment routes, and escaped spreadsheet formula prefixes (`=`, `+`, `-`, `@`, tab, CR) in `.xlsx` cells.

## PoC Verification
1. **Production Build & TypeScript Verification (`compile_applet` & `lint_applet` / `tsc --noEmit`)**:
   - Observed: Production Vite + PWA bundle compiled cleanly and `tsc --noEmit` completed with exit code `0` and zero TypeScript errors.
2. **Plan Pricing & Catalog Endpoint (`GET /api/public/showcase`)**:
   - Observed: Returned HTTP `200` with `Community Starter` (`₹0`), `MessMate Pro` (`₹99/mo`, `₹990/yr`), and `Campus Scale` (`₹299/mo`, `₹2,990/yr`).
3. **Member Self-Registration Blocked (`POST /api/auth/register`)**:
   - Command: `POST http://127.0.0.1:3000/api/auth/register` with JSON payload.
   - Observed: HTTP `403` (`SELF_REGISTRATION_DISABLED` — new members must be added by the Mess Admin).
4. **Hidden Packaging Path Check (`GET /api/download/apk-status`)**:
   - Observed: HTTP `200` returning clean download metadata without exposing internal filesystem directory strings.
5. **Authentication, Tenant Isolation & CSRF Enforcement (`http://127.0.0.1:3000`)**:
   - Observed: Unauthenticated requests to `GET /api/uploads/payment_proof_test.png`, `GET /api/super-admin/overview`, and `GET /api/email/status` all returned HTTP `401`; `POST /api/email/test` with a cookie and without the required CSRF header returned HTTP `403`.
6. **Health & Integration Telemetry (`GET /api/health`)**:
   - Observed: HTTP `200` reporting `database: "cloudsql"`, `firebaseAuth: true`, `gemini: true`, `razorpay: true` (`live`), `googleOAuth: true`, `cloudinary: true`, and `emailProvider` readiness without exposing secrets.
