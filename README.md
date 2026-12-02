# RecompOne

Use this repository to run and edit the app locally, then publish changes back through Base44.

Any change pushed to the repo will also be reflected in the Base44 Builder.

## Prerequisites

1. Clone the repository using the project's Git URL.
2. Navigate to the project directory.
3. Install dependencies: `npm install`.
4. Install the Base44 CLI: `npm install -g base44@latest`.

See the [Base44 CLI docs](https://docs.base44.com/developers/references/cli/get-started/overview) if you want to run Base44 commands directly.

## Run Locally

Run the full local development environment from the project root:

```bash
base44 dev
```

`base44 dev` starts the local Base44 development backend and, when this app is configured for it, also starts the frontend dev server for you. Use the frontend URL printed by the command.

For example, when the Base44 project config includes a `serveCommand`, `base44 dev` can launch the frontend too:

```json5
{
  "site": {
    "serveCommand": "npm run dev"
  }
}
```

In a Base44 project this lives in `base44/config.jsonc`.

## Run Only The Frontend

If you only want to work on the frontend against the hosted Base44 backend, run:

```bash
npm run dev
```

Open the local URL printed by Vite.

## Use The Hosted Backend

For frontend-only development, create or update `.env.local` in the project root:

```bash
VITE_BASE44_APP_ID=your_app_id
VITE_BASE44_APP_BASE_URL=https://your-app.base44.app
```

`VITE_BASE44_APP_ID` identifies the Base44 app.

`VITE_BASE44_APP_BASE_URL` tells the Base44 Vite plugin where to send local `/api` requests. Point it at your deployed Base44 app URL when you want the local frontend to use the hosted backend.

**December 2 launch override:** AI food-photo and body-composition scans are deferred.
`base44/shared/aiPhotoScanRelease.js` hard-locks both off, regardless of Secrets,
Premium or tester access. Upload and analysis handlers reject before reading the
body or initializing the SDK; the client also clamps stale server flags to false.
The UI shows Coming soon, with no scan file picker. Publish `getPremiumAccess`,
`uploadAnalysisPhoto`, `analyzeFoodPhoto`, `analyzeBodyComposition` and the frontend
together through the usual GitHub → Base44 publish workflow. Removing this lock
requires a reviewed migration/privacy decision, not simply setting a Secret.
Existing Premium entitlements and on-device photo comparisons are unchanged.
Older private files are not deleted by this change; route deletion through Support.

The dormant body-composition implementation also checks the app Secret `ENABLE_BODY_COMPOSITION_SCAN=true`,
and no Vite build variable. Set it only where private file retention, deletion, and AI-processing
behavior have been accepted. `getPremiumAccess` exposes it to the client as
`releaseFlags.bodyCompositionScan`, which shows the scan in Progress to accounts with the visual
progress Premium feature. While it is off, `analyzeBodyComposition` refuses every request and
`uploadAnalysisPhoto` refuses every `body_composition` upload.

The dormant food-photo implementation also checks the app Secret `ENABLE_FOOD_PHOTO_SCAN=true`, and no
Vite build variable. Keep it unset until the same private-upload, deletion, provider-retention,
consent, and Play Data Safety review is complete. `getPremiumAccess` exposes it to the client as
`releaseFlags.foodPhotoScan`, which shows the entry point to accounts with the food-photo Premium
feature. While it is off, `analyzeFoodPhoto` refuses every request and `uploadAnalysisPhoto` refuses
every `food_photo` upload.

Functions read Secrets when they start. After changing either Secret, republish `getPremiumAccess`,
`uploadAnalysisPhoto` and the matching analyze function (`analyzeBodyComposition` or
`analyzeFoodPhoto`), or the UI and the backend can disagree until they restart.

`uploadAnalysisPhoto` stores a photo only for an analysis that could run: the request must name
its purpose (`food_photo` or `body_composition`), the matching Secret (`ENABLE_FOOD_PHOTO_SCAN` or
`ENABLE_BODY_COMPOSITION_SCAN`) must be `true`, and the account must hold the matching Premium
feature. Entitled accounts are also metered, because the SDK cannot delete a stored photo: each
purpose has its own per-account hourly/daily upload quota and an app-wide daily ceiling
(`base44/shared/coachRateLimitDomain.js`), recorded in `CoachRequestUsage`. Publish the
`CoachRequestUsage` schema together with `uploadAnalysisPhoto`; a deployed schema without the
`*_upload` feature values makes every upload fail closed.

When you use `base44 dev`, the command injects the local Base44 values for you, so `.env.local` is mainly needed for frontend-only workflows.

## Publish Your Changes

After pushing your changes to git, open the Base44 dashboard and publish the app:

```bash
base44 dashboard open
```

## Prepare the Android release

RecompOne uses Base44's managed Android package and AAB generator. Validate the repository contract
and the live package association before generating a store artifact:

```bash
npm run verify:android
npm run verify:android:live
```

See [docs/android-play-release.md](docs/android-play-release.md) for the stable package identity,
AAB inspection command, Play App Signing handoff, and Play Console checklist.

## Docs & Support

Documentation: [https://docs.base44.com/Integrations/Using-GitHub](https://docs.base44.com/Integrations/Using-GitHub)

Base44 CLI command reference: [https://docs.base44.com/developers/references/cli/commands/introduction](https://docs.base44.com/developers/references/cli/commands/introduction)

Support: [https://app.base44.com/support](https://app.base44.com/support)
