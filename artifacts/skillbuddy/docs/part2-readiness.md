# Part 2 readiness — deferred items (no feature code written)

Status of the four deferred items, what exists today and exactly what is needed
to build each one. Nothing in this document was implemented in Part 1.

## Existing auth stack (for all four)

* Email + password signup (`POST /api/v1/auth/signup`), e-mail verification
  screen, forgot/reset password, login with JWT access+refresh tokens stored in
  `expo-secure-store` (`context/AuthContext`, `services/api` interceptors).
* No OTP login, no social login (the Google/Apple buttons show a placeholder
  Alert), no captcha, no MFA.
* Libraries installed that matter: `expo-auth-session`, `expo-crypto`,
  `expo-secure-store`, `expo-web-browser`, `expo-linking`. **Not installed:**
  `expo-apple-authentication`, `@react-native-google-signin/google-signin`,
  `react-native-webview`, `expo-device`/`expo-application`.
* Backend is FastAPI; there is no admin UI in the app.

## Item 5 — Captcha / human validator on signup

**Exists:** nothing. Signup has only client-side validation.

**Options**

| Option | Fit | Keys / setup | Native impact |
|---|---|---|---|
| Cloudflare Turnstile | invisible/managed widget, GDPR-friendly, free | site key (public) + secret key (server) | WebView widget in RN → needs `react-native-webview` (native) OR the hosted page flow; Turnstile has no official RN SDK |
| hCaptcha | has an RN SDK | site key + secret | `@hcaptcha/react-native-hcaptcha` (wraps WebView) → native rebuild |
| reCAPTCHA v3 | score-based, no user interaction | site key + secret, domain allow-list | WebView again; no first-party RN support |

**Required work:** backend `POST /auth/signup` accepts `captcha_token`, verifies
it server-side with the provider secret, rejects with `CAPTCHA_FAILED`; rate
limit signup per IP/e-mail (slowapi or the API gateway); app renders the widget
before submitting and blocks the button until a token exists.

**Expo implication:** all three options need a WebView (native module), so this
is a **new APK**, not an OTA. Turnstile's "managed" mode can be hosted on the
web signup only, with the app using a device check instead — a product decision.

**Needed from the company:** provider choice + site key + secret key (secret
only on the server).

## Item 6b — Sign up with Google

**Exists:** a disabled button and a placeholder Alert. `expo-auth-session` is
installed (usable for the web/browser OAuth flow without new native code).

**Required:**

1. Google Cloud project, OAuth consent screen, **three client IDs**: Android
   (package `com.ibraheem1122.skillbuddy` + SHA-1), iOS (bundle id), Web (used by
   the Expo proxy flow).
2. SHA-1 of the EAS keystore: `eas credentials -p android` (Play upload key and
   the EAS build key are different — get the one that signs the APK).
3. Library: `expo-auth-session` for the browser flow (no new native module,
   OTA-able) **or** `@react-native-google-signin/google-signin` for the native
   account picker (new APK).
4. Backend: `POST /auth/google` receives the ID token, verifies signature +
   audience + issuer with Google's JWKS, then links by **verified e-mail**:
   existing password account with the same e-mail → link after the user proves
   ownership (or require password login first); new e-mail → create account with
   `email_verified=true`. Never merge silently across providers.

**Needed from the company:** the three client IDs, the SHA-1, and the linking
policy confirmation.

## Item 6c — Sign up with Apple

**Exists:** a disabled button and a placeholder Alert.

**Required:** Apple Developer Program membership; an App ID + **Service ID** for
the web/Android flow; a `.p8` key (Key ID + Team ID) kept on the server. On iOS
use `expo-apple-authentication` (native, requires a new iOS build); on Android
Apple offers only the web flow (browser + redirect), which can ride on
`expo-auth-session`. Backend verifies the identity token against Apple's JWKS
and applies the same e-mail-linking rules as Google. Apple requires the button
only if other social logins exist on iOS; since there is no iOS release yet,
this can wait until the iOS build.

**Needed from the company:** Apple Developer account, Service ID, `.p8` key.

## Item 4b — Automatic liveness / face matching

**Exists:** a 3-second muted front-camera clip uploaded to the private KYC
storage and a manual review state. No automated liveness, no face match.

**Options**

| Option | What it gives | Cost / effort | Native impact |
|---|---|---|---|
| Managed KYC (Stripe Identity, Veriff, Onfido, Persona) | liveness + document authenticity + face match, hosted UI/SDK | per-verification fee, contract, DPA | their SDK is native (new APK) or a hosted web flow (WebView) |
| AWS Rekognition Face Liveness | liveness score + face compare | per-session pricing, AWS account, region choice | native Amplify/SDK or WebView |
| On-device ML Kit via `react-native-vision-camera` | face detection + simple motion checks | free, but custom quality work | `react-native-vision-camera` replaces expo-camera → new APK, and still needs a server decision |

**GDPR (must be decided by the company):** face video is biometric data under
Art. 9 — explicit consent (the app now records it with a policy version),
a DPIA before launch, a defined retention period and deletion job, EU data
residency for the storage/processor, and a documented legal basis. The current
placeholder consent text must be replaced with lawyer-approved wording.

**Recommendation to discuss:** start with the manual review that exists today,
then pick one managed provider for liveness; do not build custom matching.

**Needed from the company:** provider choice + budget, DPIA, retention policy,
EU-region confirmation, approved consent text.
