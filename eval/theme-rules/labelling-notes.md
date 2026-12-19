# Labelling notes

Written before the sheet for each test app was read.

## First test app: `com.zegoggles.smssync` (SMS Backup+)

- The app copies messages to Gmail. A complaint that a backup or restore fails gets `reliability-`, and
  also `export-`, whose definition covers saving and exporting. This follows the rehearsal rule for
  the Wi-Fi app, where a Wi-Fi failure got `reliability-` and `connectivity-`.
- Failing to sign in to or be authorised by the Google account is `login-`. Failing to reach the
  server is `connectivity-`.
- Because the app is about one function, `export` could dominate. The result is also reported
  without that theme.
- Only complaints are labelled in this set. Praise isn't scored, so marking it would add nothing.
- Named in a removed or never-built feature (WhatsApp, MMS restore): `features-`. Said to be broken:
  `reliability-` and `export-`.
