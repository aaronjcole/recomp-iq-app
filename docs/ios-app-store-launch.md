# iOS App Store launch: who does what

The path from the current `main` to RecompOne live on the App Store, split between
**you** (anything that needs your Apple, Expo or Base44 login, or a real iPhone) and
**the coding agent** (verification, release preparation, and authorized uploads).
Work top to bottom. The background is in [apple-premium-launch.md](apple-premium-launch.md),
[deploy-1-5.md](deploy-1-5.md), [release-checklist.md](release-checklist.md) and
[expo-ios/README.md](../expo-ios/README.md).

Fixed identifiers: bundle ID `com.base6a68bb922bf88da5ec767da3.app`, App Store Connect app
`6803546092`, EAS project `@promptlabllc/recompone-app`.

## December 2, 2026 Apple draft checkpoint

### AI scan deferral — latest owner direction

The owner has now explicitly authorized deferring **both AI food-photo and
body-composition scans**, marking them Coming soon, disabling uploads and
processing, and updating Premium/App Store copy. This supersedes every older
"keep AI scans for launch" instruction/checkpoint below. Do not submit for review
until the remaining privacy gates are resolved.

Implementation: `base44/shared/aiPhotoScanRelease.js` fixes the launch lock to
false. The three scan handlers reject before reading a body or initializing the
SDK; Secrets, Premium and tester access cannot override it. `getPremiumAccess`
and client normalization both clamp release flags false; direct component imports
show a Coming soon notice without mounting upload controls. The upload helper
also refuses without a network call. Dormant analysis code remains for a future
reviewed migration, behind the code lock and pre-existing gates. No existing
Premium purchase/access is revoked. Barcode lookup and IndexedDB/on-device photo
comparisons remain available. This change does **not** purge old private files.

Apple version 1.0/build 9: saved description and reviewer notes excluding scans,
describing comparisons as on-device. Both subscription descriptions already say
"Adaptive plans, insights, and coaching." and private review notes only promise
on-device comparisons, not AI scans. No subscription price/product/trial changed.
No new binary was prepared: these changes are in the hosted app. Publication and
live verification of all four functions plus the frontend are still required.
Apple draft remains unsubmitted; Mac/Vision Pro remain disabled.

Verification for this deferral: security 516/516, contract 15/15 and fitness
345/345; local build, lint and typecheck pass. Final focused browser run passed
46/46 (billing, restores, 320/390px at 200% text, forced-on stale scan flags,
direct scanner component, meal overlays, account export/deletion and paywall).
The first browser runs had cold-start timeouts and one genuine long-label overflow;
the wrapping fix and clean rerun resolved those. Store tests use synthetic
accounts/catalog responses, not real Apple charges or production data. Existing
iPhone nutrition/progress marketing images were visually checked and do not
promise AI scans; no new consumer artwork was uploaded.
Four additional authenticated smoke checks passed: tester Premium catalog,
visual-tools navigation, on-device Visual Progress Check, and blocked body scans.

### Remaining privacy audit — not launch-cleared

1. **Hosted fitness records / training (blocking):** non-Enterprise Base44 terms
   permit training on workspace data. Human ticket #6b0f1a3a explicitly includes
   stored profile/daily-log/analysis values, not just image inference. Removing
   scans does not solve this. Obtain a binding adequate exclusion or migrate
   sensitive storage/processing. Quote-only Enterprise request is pending; do
   not purchase/accept a contract automatically. Consent/policy wording alone is
   not a substitute for appropriate processing. Apple 5.1.3(i) warrants careful
   review for fitness-context data; this is a release-risk assessment, not a
   legal determination that every form of model training is prohibited.
2. **Text AI remains (blocking):** `coachReply` sends profile, preferences,
   strategy, recent logs/sessions, check-in and chat context through InvokeLLM;
   `generateAdaptiveMealPlan` mode `ai_variety` sends targets, diet and check-in
   context. `lifestyleCoachReply` is separately disabled. No provider-specific
   permission gate was found in Coach or meal variety. Before retaining text AI,
   confirm actual configured recipients/retention/training and add explicit,
   revocable permission before sending. Alternatively request owner direction to
   defer text AI too; deterministic meal/training/weekly-planning paths can
   remain. Do not silently disable these additional features. This alone still
   would not resolve item 1. Apple's 5.1.2(i) covers third-party AI sharing.
3. **Deletion/retention (blocking factual gaps):** owner-bound entity cascade and
   export exist and are covered by tests. Hosted table/account deletion is not
   proof of file, platform-log, backup or inference-copy deletion. Historic
   `AnalysisUpload` rows reference files that are not deleted by the cascade;
   Support must coordinate a verified request. Do not enumerate/delete real
   files without appropriate authority. Public Base44 docs also say activity
   logs cannot be deleted by builders; documented backups are 7 days on Elite
   and 28 on Business/Enterprise, analytics 60 days. Those are not a confirmed
   end-to-end retention schedule for this app/current plan. SDK `deleteMany`
   purge semantics vs Recently deleted also need written confirmation. Updated
   policy removes the unsupported limited-retention/30-day-purge implication
   and states the scan deferral and known limitations explicitly.
4. **Apple labels (blocking reconciliation):** live page still shows 15 types,
   published 3 months ago, without Purchase History. Premium entitlement records
   retain account-linked transaction/product/status details: add linked Purchase
   History for App Functionality. Health/Fitness/Other User Content/User ID/
   Name/Email remain relevant. Photos or Videos may be removable for this release
   only after deployed scans are verified off and other upload paths/legacy
   collection are accounted for; on-device-only processing is not collection.
   Review Device ID, Usage, Diagnostics and Coarse Location against actual native,
   auth, hosting and SDK behavior; disabled custom analytics alone is insufficient
   evidence to remove them. No incomplete privacy answers were published.
5. **Voice and platform services:** dictation is optional and requires explicit
   start; recognized text is reviewed before logging, with no RecompOne audio
   recording storage in code. Apple/browser speech may process audio online.
   Keep the purpose/permission notice and verify actual native provider behavior.
   Barcode camera capture is not itself a retained AI image upload. Telemetry
   defaults off and client analytics is disabled; verify deployed environment
   and native SDK behavior before making absolute no-collection claims.
6. **Release verification:** owner must publish the synced frontend + four
   functions, then verify all POST paths refuse with `AI_PHOTO_SCANS_COMING_SOON`
   even for Premium/tester accounts. Check Fuel/Photos/Premium on TestFlight build
   9; do not submit based only on local tests or the Apple Ready for Review badge.

Primary sources checked December 2:
[Base44 training](https://docs.base44.com/Community-and-support/Privacy-and-security),
[Base44 deletion](https://docs.base44.com/Community-and-support/Deleting-user-data),
[Base44 possible AI providers](https://docs.base44.com/Community-and-support/ai-service-providers),
[Apple 5.1.1–5.1.3](https://developer.apple.com/app-store/review/guidelines/), and
[Apple privacy definitions](https://developer.apple.com/app-store/app-privacy-details/).
Provider inventory is not proof of which provider a particular InvokeLLM request
uses. Do not claim this audit is legal approval or final App Review acceptance.

### Incidental dependency alerts during push

GitHub reported 10 repository dependency alerts on December 2 (2 critical,
2 high, 5 moderate, 1 low). This is not a count of confirmed exploitable iOS
runtime vulnerabilities. Read-only `npm audit --omit=dev` found 4 affected web
packages in one `ws` advisory chain (`@base44/sdk` → socket.io-client →
engine.io-client → ws), and 8 affected packages in the Expo dependency tree.
Expo includes CLI/build dependencies as production dependencies, so omit-dev
does not establish what is in the shipped iOS binary. Its critical cross-spawn
finding concerns Windows batch-file execution; npm ls places it under Expo CLI/
spawn/debugger tooling, not an observed iPhone execution path. `ws` also appears
under React Native/dev tooling; verify actual bundling/reachability before
assigning shipped-runtime impact. Other findings include zod, glob, minimatch,
node-forge and terser. No dependency versions, lockfiles, build 9 or paid build
resources were changed. These need separate patch/reachability verification;
passing app tests is not a vulnerability-clearance claim. Do not run npm's
suggested major SDK downgrade as an automatic fix.

Advisories:
[ws](https://github.com/advisories/GHSA-37g9-w4hg-h9qr),
[cross-spawn](https://github.com/advisories/GHSA-ghv9-86vm-4v8m).
Local audit JSON: `/tmp/recompone-launch-runtime-audit.json` and
`/tmp/recompone-launch-native-runtime-audit.json` (temporary, not committed).

Latest authorized setup changes: added subscription group 22372382, Monthly
6810363138 and Annual 6810364460 to the existing iOS draft. Apple's draft modal
now shows **Items Ready to Submit (4)**: app 1.0/build 9, group and two
subscriptions. Did not click Submit for Review. Disabled both Apple Silicon Mac
and Apple Vision Pro distribution, saved, reloaded, and verified both checkboxes
remain false. US-only availability was preserved. The owner reports successful
reviewer login and saved credentials; the fields are populated with Save disabled.
Apple redacts the reviewer username in automation, so an exact email comparison
cannot be independently confirmed from that redacted value. Never read or log
the reviewer password. The version is now Ready for Review in an unsubmitted draft.

Non-AWS privacy follow-up: on December 2 at 8:32 AM Chicago, sent a request in
ticket #6b0f1a3a for the lowest-cost written Enterprise option, monthly price,
minimum term/seats and total minimum commitment, plus explicit coverage/gaps for
database no-training, named scan processors, image/log/backup retention and
verifiable deletion. Asked for Sales routing; only sending the request is verified,
not a quote, human response or successful Sales routing. No purchase, plan change,
contract acceptance, account creation or user-record access was authorized.

Decision still needed after the quote: the least code change is a sufficient
Base44 Enterprise agreement, but its custom price is unknown and Enterprise alone
is not verified to solve retention/deletion. A lower recurring-cost engineering
candidate is Cloudflare Workers + D1 with a direct paid AI API. Workers Paid has a
$5/month minimum, D1 has included usage, and model/auth/email/other usage can add
costs. Free tiers are useful for evaluation, not a promise of free production.
This candidate needs a genuine backend migration of sensitive records, scan
transport and related processing, not just a scan proxy. Preserve existing users,
Premium/Apple purchase bindings, deletion/export and ownership checks; no migration
or paid deployment has been approved. Do not promise a same-day migration or full
privacy clearance. No AWS account management is proposed; review subprocessors
separately if the owner means no AWS infrastructure anywhere.

Cost references: https://developers.cloudflare.com/workers/platform/pricing/ and
https://developers.cloudflare.com/d1/platform/pricing/. Direct OpenAI API data is
not used for training by default, but standard abuse-monitoring retention is up
to 30 days with safety/legal exceptions. `store:false` is not zero retention.
Any eventual policy/consent must match actual provider configuration, including
image-safety exceptions. Moving future processing does not delete old Base44 data.
Current privacy labels still lack Purchase History and require reconciliation
before publication; do not publish a no-training/no-retention claim on Builder.

Reviewer signup follow-up: owner authorized sharing the intended reviewer email
and app ID with Base44 Support. Authentication ticket `#6b1015d8` was opened
December 2 at 6:58 AM Chicago time, requesting a delivery/bounce/suppression trace
without bypassing verification or accessing health records. The automated support
assistant reports the address is already verified, not disabled, not blocked from
email, and has no pending sign-in code; it attributes the generic signup/resend
success to account-enumeration protection. These are support-assistant claims,
not an independently verified delivery trace or human confirmation. Next safe
owner step is normal Login using the existing password, not another signup. If
unknown, the owner can use Forgot password; support warns a reset signs the account
out on all devices. Do not reset credentials or enter them on the owner's behalf.
Login success is not yet verified, and Apple reviewer credentials remain pending.

Privacy ticket `#6b0f1a3a` now has a December 1, 3:14 PM Chicago human reply from
Naethan: Builder training rights cover hosted database records including fitness
profiles, daily logs and saved analysis values, even if images/inference move
elsewhere. No binding non-Enterprise opt-out/add-on/per-app setting is offered.
Provider/retention/deletion contractual details require an Enterprise agreement;
support did not clear those requirements. No plan change or record access occurred.
This supersedes older notes below that the ordinary-records question awaits a
human answer; launch privacy remains unresolved.

The owner stopped the AWS route and explicitly chose **keep AI scans; finish
Apple draft only**. Do not implement the proposed migration, disable scans,
publish unresolved privacy claims, or submit to App Review on that basis.

- EAS submission `46da3925-a32d-4054-8a84-fd8451c10093` is now `FINISHED`
  (completed December 1 at 20:15:57 UTC). Apple exposes build **9** (`1.0.0`,
  Apple build ID `3d8329c4-7fb9-49b7-aab2-cfac27b65b34`). Build 9 was selected
  and saved on the version 1.0 draft; manual release remains selected.
- Media Manager shows five iPhone Face ID large-display screenshots inherited
  by the required Dynamic Island medium slot, and five iPad 13-inch screenshots.
  No new consumer marketing screenshots or header artwork were uploaded.
- Monthly and Annual now have their private review screenshot uploaded and
  saved. Annual processing completed; Monthly's persisted screenshot resource
  was verified by revisiting the product. Both remain Prepare for Submission.
- Review notes identify the image as current app UI rendered with a synthetic
  account/StoreKit catalog, not a completed purchase or physical-iPhone capture.
  U.S. prices match the configured $4.99/month and $39.99/year. The illustration
  intentionally has no eligible trial; notes explain account eligibility.
- The local screenshot test `tests/e2e/apple-review-assets.spec.js` passed
  (1 test). It creates `/tmp/recompone-apple-paywall-review.png` with no live
  purchase or production record. No application feature code changed.
- The owner enabled Chrome extension file access and explicitly authorized
  the image uploads. Reviewer account is reportedly ready, but its email/password
  have not been supplied or entered. Owner must enter credentials directly in
  App Store Connect > RecompOne > Distribution > iOS App 1.0 > App Review
  Information > Sign-In Information, then Save. Never ask for the password in chat.

Remaining: reviewer credentials, final privacy resolution/disclosures, and final
submission validation including first-subscription association with the app
version. Do not report the entire launch draft as submission-ready or submitted.
The December 1 architecture comparison below is historical investigation only.

## December 1, 2026 Apple setup and AI privacy checkpoint

This checkpoint supersedes older statements below that the initial human privacy
answer is still pending. Base44 ticket `#6b004c48` includes a November 20 human
reply; that ticket was closed November 23. The reply confirms the Builder plan
does not exclude private uploads or InvokeLLM image inputs/outputs from training;
Enterprise is the route offered for training exclusion. Deleting an entity/user
does not delete its stored upload. There is no self-service live-upload deletion
API, Customer Care deletion has no published timeline, and InvokeLLM image
retention is undocumented. Enterprise alone does not resolve retention/deletion.

The authenticated workspace is Aaron's Workspace, Builder, US data residency.
Follow-up Compliance & Legal ticket `#6b0f1a3a` is open for written processor,
training-exclusion, retention and deletion terms. Only the app name/ID and generic
questions were sent, with no photos, health records, credentials or permission to
access user records. No paid plan change was requested. The automated escalation
is not a human compliance clearance.

Keep AI photo scans in the intended launch scope, as the owner requested, but do
not represent their privacy review as complete or enable them based on generic
consent alone. The body-composition flow lacks an explicit consent checkbox;
the food-photo flow has generic provider consent. Neither supplies the missing
processor/retention assurances. Account deletion currently removes AnalysisUpload
rows without deleting the underlying files; preserve a supported cleanup path
before promising complete deletion. Reconcile the public policy and Apple data
purposes with actual processing before publishing privacy answers. Investigating
an alternative photo-processing architecture is awaiting owner direction; no
provider account, photo transfer or migration is authorized by this checkpoint.

Apple age rating was saved as **18+**, matching the adults-only privacy policy;
the age-suitability URL is `https://recomp-iq.base44.app/privacy`. Content Rights
was saved with the owner's confirmed rights attestation. Purchase History is an unpublished
App Privacy draft, not a completed published disclosure. The app version still
has no selected build or reviewer credentials. Both subscriptions still lack
their required review screenshots. U.S. pricing was verified: $4.99 for one month,
and $39.99 for one year with an introductory two-week free trial. Trial display
must remain conditional on Apple's actual account eligibility.

Private build 9's EAS submission remains queued at this checkpoint; do not
duplicate it or claim it is installable. The owner's report of successful phone
testing did not identify the build number. The owner is creating an ordinary
reviewer account; enter its password directly in Apple's private review fields,
not in chat or source control. No public App Review submission has been made.

Sources: Base44's authenticated support conversations above, and
[privacy/security](https://docs.base44.com/Community-and-support/Privacy-and-security),
[live-upload deletion](https://docs.base44.com/Building-your-app/Using-media),
[AI service providers](https://docs.base44.com/Community-and-support/ai-service-providers),
and [Apple review guidelines](https://developer.apple.com/app-store/review/guidelines/).

### Low-cost photo-processing recommendation (investigation, not deployed)

The owner confirmed they do not currently have an AWS account. Account creation,
billing setup and acceptance of provider terms remain owner-only actions after
architecture/spending approval. The owner authorized investigating alternatives, not creating provider accounts,
incurring new charges, transferring photos, or implementing a migration. Apple
Content Rights now visibly reports saved. No photo-processing code was changed.

**Preferred candidate:** a dedicated AWS Lambda endpoint calling Amazon Bedrock
Converse with an allowlisted Nova vision model. Keep Base44 authentication,
Premium checks and existing logging UI; remove Base44 UploadPrivateFile,
CreateFileSignedUrl and InvokeLLM from the scan path. This is a targeted integration,
not an app rewrite. Use one approved US Region/inference geography and verify
actual regional availability and access before scheduling a launch.

| Candidate | Relevant privacy tradeoff | Decision |
| --- | --- | --- |
| Bedrock Nova + Lambda | No-training service posture; configure retention mode `none`, disable invocation/payload logs; safety/legal exceptions still apply | Preferred privacy/cost candidate, pending account access and quality tests |
| Direct OpenAI API + separate endpoint | No training by default; standard abuse-monitoring retention up to 30 days; approved enhanced controls needed to change defaults; image-safety exceptions | Viable alternative if honestly disclosed, not zero retention by setting `store:false` |
| Paid Gemini API + separate endpoint | Paid API project excludes product-improvement use, but provider still logs content for a limited safety period; unpaid US use can train and receive human review | Not first choice while exact image retention remains unresolved |
| Base44 Enterprise | Sales/contract change; training exclusion does not itself fix uploaded-file deletion or image retention | Do not upgrade merely to unblock scans |
| On-device/self-hosted model | Can avoid sending photos to a model vendor, but deployment, device support and quality evaluation are substantially more work | Not the fastest credible launch route |

Suggested data flow after explicit migration approval:

1. Both scan dialogs obtain specific consent naming AWS/Bedrock, the image data
   and purpose, optional nature, retention/safety limits, and estimate limitations.
   No upload occurs on choosing a photo. Decline leaves manual logging/local
   progress-photo comparisons usable. The current body flow needs a consent gate.
2. Existing Base44 auth, Premium and safety checks authorize a short-lived,
   purpose-bound signed capability. It carries no photos, login token, email,
   weight, nutrition targets or free-form health context. Never put it in a URL.
   Prefer asymmetric signing so AWS holds only a public verification key.
3. The app re-encodes/resizes images locally to strip EXIF and constrain dimensions
   and total bytes; keep camera/HEIC orientation handling under physical-iPhone
   testing. Send image bytes directly to the separate endpoint over HTTPS.
   Existing 10 MB-per-image limits cannot simply carry over to a buffered Lambda
   request, especially with three photos and transport base64 overhead.
4. AWS validates signature, audience, expiry, purpose, byte limits, MIME signatures,
   consent version and single use before inference. An atomic metadata-only nonce
   store prevents replay; TTL is housekeeping, not the expiration check. Enforce
   per-user/global request and token ceilings with authoritative reservations.
   Never send the Base44 service role or user session token to AWS.
5. Configure the dedicated Bedrock account/project in the selected Region to
   retention mode `none`; fail closed for incompatible models. Keep model
   invocation logging off. No S3 image bucket, Files API, request-body logging,
   prompt/result logging, disk writes, async queue, automatic provider fallback or
   content-bearing tracing. Lambda/app errors expose only redacted metadata.
   Do not describe memory release as guaranteed secure erasure or promise that
   safety-flagged images are never retained.
6. Return schema-validated estimates to the requesting client. Reuse and test
   existing response normalizers; do not save raw photos or raw model transcripts
   in Base44. Persist only user-reviewed diary values through existing log paths.
   Body estimates should have an unable-to-estimate outcome rather than forcing
   a numerical body-fat range. Keep general-wellness, non-diagnostic limits and
   safety protections. No precise accuracy claim without relevant validation.

Cost planning, not a quote or spending authorization: AWS's published Nova example
rates are $0.06/$0.24 per million input/output tokens for Lite and $0.80/$3.20 for
Pro. At an assumed **4,000 total input tokens (including images) + 600 output
tokens**, 1,000 requests would cost approximately **$0.384 Lite / $5.12 Pro** for
the model alone. Real image token counts, three-photo requests, refusals, retries,
Region and model selection change that. At 512 MB and 10 seconds per request,
1,000 Lambda calls add roughly $0.084 before free-tier allowances, plus gateway,
nonce-store, transfer and monitoring costs. Do not rely on trial credits or
classify this as free. A $10/month initial operating target is a proposed owner
choice, not a guaranteed hard total-cloud-bill ceiling. Budget alerts alone do
not enforce a cap; use app-side token/request limits, throttling and concurrency
limits too. Recheck actual model/Region pricing before any paid deployment.

Before enabling either feature: owner approves architecture/budget; account and
terms setup are completed by the owner; inspect actual Bedrock retention/logging
configuration; synthetic-fixture tests establish photo transport never contacts
Base44 upload/AI services and logs never contain payloads; test unauthorized,
expired/replayed and wrong-purpose tickets, malformed/oversized images, quota
races, cancellation, timeout and provider failures; evaluate food recognition,
editable portions and safe body-photo refusal behavior on consented test inputs;
perform actual iPhone checks; update policy/consent and Apple's disclosures to
match deployed behavior. Existing Base44-uploaded photos still require a separate
support-led deletion plan; a new pipeline does not delete old files.

**Separate unresolved issue:** Base44's use of ordinary hosted health/fitness
records and generated outputs needs written clarification under Apple's health
data rules. Moving image bytes alone is not a blanket privacy clearance for the
rest of the application. Do not claim app-wide compliance or publish final data
labels until that processing scope is reconciled.
The ordinary-records training-scope question was sent in ticket `#6b0f1a3a`
on December 1 at 2:07 PM Chicago time, with no records attached and no permission
to access records or change the plan. No human answer to that follow-up is verified.
The private EAS upload was checked again and remains `IN_QUEUE`; no duplicate
upload or new build was started.

Primary references checked December 1, 2026:

- [Bedrock data protection](https://docs.aws.amazon.com/bedrock/latest/userguide/data-protection.html),
  [retention modes](https://docs.aws.amazon.com/bedrock/latest/userguide/data-retention.html),
  [safety exceptions](https://docs.aws.amazon.com/bedrock/latest/userguide/abuse-detection.html),
  [optional invocation logging](https://docs.aws.amazon.com/bedrock/latest/userguide/model-invocation-logging.html).
- [Nova model specifications](https://docs.aws.amazon.com/nova/latest/userguide/what-is-nova.html),
  [AWS published model cost examples](https://aws.amazon.com/blogs/machine-learning/prompting-for-the-best-price-performance/),
  [current Bedrock pricing](https://aws.amazon.com/bedrock/pricing/),
  [Lambda pricing](https://aws.amazon.com/lambda/pricing/),
  [gateway pricing](https://aws.amazon.com/api-gateway/pricing/).
- [OpenAI API data controls](https://developers.openai.com/api/docs/guides/your-data),
  [Gemini API paid/unpaid terms](https://aistudio.google.com/docs/terms),
  [Apple sections 5.1.2 and 5.1.3](https://developer.apple.com/app-store/review/guidelines/).

## December 1, 2026 billing-checklist verification

Reviewed the newer Base44-synced `main` at `4cf55d4`, not just the November checkout.
The live `/assets/Premium-CGw4YfbK.js` bundle contains its updated verification and
restore messaging. The owner approved the additional web-only enlarged-text and
active-subscriber Restore fixes. Restore reuses the same authenticated verification
and transaction-finishing path; no new billing endpoint or entitlement bypass was added.
The fix commit is `cd45c11`; the owner published it. Verified the live
`/assets/Premium-BVrp5B5t.js` contains restore-only mode, the responsive preview grid
and wrapping purchase buttons. No further Base44 publish is needed for that code.

Automated evidence: 510 security, 345 fitness, 15 contract, 22 native and 56 browser
checks pass. The final responsive preview-grid adjustment also passed all four
320px/390px default/200%-text layout cases. Browser checks include Monthly/Annual
verification-before-finish, reload persistence, cancellation/retry, rejected
verification, successful and repeated Restore, wrong-account/no-purchase refusal,
bounded price loading and free-account navigation/footer clearance on all five tabs.
These are simulated StoreKit/API responses, NOT successful live Apple transactions.
Browser font scaling is not proof of physical-iPhone accessibility or safe areas.

Native build **9**, source `4cf55d4`, includes Base44's newer restore-without-product-
catalog and purchase-event fixes that build 8 lacks. EAS build
`bfc751c3-d085-4de4-9a80-05fbdc05ca13` finished using included December credits
(0/15 iOS builds used beforehand). Private upload
`46da3925-a32d-4054-8a84-fd8451c10093` targets existing internal group **Beta**;
at this checkpoint it is queued. Do not call it installable until Apple reports
`VALID`/`IN_BETA_TESTING`. No public App Review submission/release was requested.

Owner-only checks remaining, using a regular non-tester account:

1. Publish the additional web fixes in Base44; install build 9 once available.
2. Before purchasing, inspect both Apple purchase sheets and cancel; confirm the
   app stays locked and can retry. With no purchase history, Restore must stay locked.
3. Complete Monthly in TestFlight; compare actual price/period, confirm unlock,
   force-close/reopen, then test Restore twice. Keep the same RecompOne and Apple accounts.
4. Confirm recovery after reinstall (sync any pending logs first; do not delete the
   RecompOne account). A different non-Premium RecompOne account must not inherit access.
5. Test Annual purchase/trial with an independently eligible Apple sandbox identity;
   a second RecompOne login alone does not create Apple trial eligibility.
6. Check actual notch/home-indicator clearance, enlarged text and readable messages.

No real Apple purchase, production health-data write, account reset or deletion was
performed by the agent. Live Apple server credentials/allowlist behavior still need
a real TestFlight transaction; automated mocks do not validate those secrets.

Incidental audit result: ESLint's development-only `cross-spawn@7.0.6` has a newly
reported [Windows batch-command advisory](https://github.com/advisories/GHSA-ghv9-86vm-4v8m).
This is not an iPhone runtime dependency; no unrelated dependency changes were made
as part of the approved UI fixes. Do not characterize the entire dependency audit as clean.

## November 20, 2026 readiness review

### Premium price-loading follow-up

Removed the native paywall's purchasable USD fallback. StoreKit prices now load
with a 12-second overall web deadline, explicit Retry, late-bridge detection and
stale-response protection. Native startup/paywall lookups coalesce with a
9-second deadline; failures and empty results can retry. Trial eligibility runs
separately and cannot block prices; unknown eligibility never advertises a trial.
The native changes require a replacement TestFlight binary. A real-device price,
purchase, verification and Restore test is still required; automated mocks do not
prove Apple's product configuration or the phone's connection works.

The broad security run also found a stale assertion expecting a draggable mobile
selector. Updated it to protect the stationary dialog fix already confirmed by
the owner; no selector behavior was changed in this follow-up.

Release verification for this follow-up:

- Code pushed to `main`: `fe4a76f`; owner published Base44. The live
  `/assets/Premium-BHvL8dOa.js` bundle contains Retry prices and the 12-second bound.
- All 509 security, 345 fitness, 15 contract, 22 native and 8 paywall browser
  tests pass, along with lint, root/native TypeScript and the configured production build.
- EAS iOS build **8**: `15635fe1-8030-4cb2-8e9c-5aa07b2915bd`, source `fe4a76f`,
  finished November 20 using included credits (1/15 iOS builds used beforehand).
- Private upload: `c1d1bb54-cd47-4434-ad1c-a8c2afb1c311`, finished at
  `2026-11-20T18:39:23Z`. App Store Connect reports build 8 `VALID` and
  `IN_BETA_TESTING`; requested existing internal group **Beta**. No public review
  submission or release was performed. Owner should install build 8 for device QA.

Reviewed current `main` at `a017ead`, not the October checkout. Fixed the generated MFA
components' missing UI imports and JavaScript typing errors using the existing adaptive select;
this does not enable or change the deployed MFA policy. Removed the disabled Lifestyle Coach
from the current Premium purchase promises. Apple refund/revocation handling now ignores an
older subscription period when a newer paid period is recorded, and a genuinely newer signed
renewal can restore access without replaying the refunded period.

Verification: 869 unit/security/contract tests, 222 browser scenarios, and 8 targeted MFA/paywall
checks pass. Root lint, root and native TypeScript, the configured production build, 19 native
tests, and all 21 offline Expo Doctor checks pass. Root dependency audit has zero advisories;
the native tooling dependency tree still has three advisory entries (@expo/cli/zod and
node-forge), which are not native runtime purchase code. Do not force an incompatible Zod
major upgrade into Expo to suppress its audit report.

Fixes were pushed to `main` as `54df608`; the owner confirmed publishing them in Base44.
Both signed-out deployed smoke checks passed again after that publication. Authenticated
production purchase and photo flows have not been proven by these public smoke checks.

The owner accepted the updated Apple Developer Program agreement; its warning disappeared.
The separate **Paid Apps Agreement remains unsigned** in App Store Connect Business. The owner
must review/sign it and complete any tax/banking requirements; the agent must not accept it.

Saved App Store draft changes: support URL; subscription disclosure and Terms/Privacy links in
the description; accurate app and subscription review notes; approved private review contact;
manual release instead of automatic release; and US-only app availability. Game Center is off.
Privacy/deletion URLs now point to the actual Base44-hosted routes. Five existing screenshots
and both subscription product IDs are present. Subscription review screenshots, a permanent
reviewer login, age/content-rights declarations, and privacy label reconciliation remain.
With the owner's explicit confirmation, Apple saved the declaration that this app is not a
regulated medical device in any country or region. The current label omits Purchase History
despite server-stored subscription records;
its existing SDK/diagnostic categories also need verification rather than blind removal.

iPhone-only version 1.0.0 **build 7** completed using existing credentials and the included
November allowance (0/15 used before this build):

- EAS build: `5e80ba49-40ad-446b-aeb6-a43040b3d98b`, source `54df608`.
- Private upload: `02868961-5916-496f-aac1-203ce54e3efd`, finished November 20.
- App Store Connect visibly lists build 7 as **Processing**; no build is attached to the draft
  version, no tester group was added, and no public App Review submission/release was performed.

The owner requests **both AI photo scans for launch**, not their removal. They have not been
enabled by this review. Account deletion currently removes AnalysisUpload records but cannot
delete their private stored files, losing the references needed for provider-assisted deletion.
Base44's current [media guidance](https://docs.base44.com/Building-your-app/Using-media#removing-live-app-uploads)
directs developers to Customer Care for deletion of live-app uploads. Before enabling, establish
a verified deletion/retention process, align consent and privacy statements (including the
inference provider), reconcile Apple's disclosures, and test against isolated data.

With the owner's permission, Base44 Support ticket **#6b004c48** was opened from the workspace
containing RecompOne and visibly marked **Handled by a support specialist**. The request asks
for supported private-file deletion after analysis/account deletion, storage/backup/inference
retention periods, and a documented API or Customer Care workflow/SLA. A follow-up asks about
model-training use, opt-out, and subprocessor controls. Only the app name/ID and generic platform
questions were sent, with no files, health records, or credentials, and an explicit request not
to access user records. A substantive human answer is still pending; do not treat the initial
automated reply as verified retention or training-policy confirmation. No scan release flag was
changed during this work; verify deployed flag values and keep the features gated until cleared.

## 0. Unblock the cloud session (you, about 10 minutes)

This historical section applies only to a restricted cloud runner. The current desktop session
already has authorized Apple browser and Expo access; do not create new tokens or keys for it.

A cloud session can't sign in to Apple or Expo through a browser. Its network policy also
blocks Expo, App Store Connect and the live app.

- [ ] Environment settings (cloud environment menu → Edit → Network access): allow
      `api.expo.dev`, `exp.host`, `storage.googleapis.com` (EAS project upload),
      `api.appstoreconnect.apple.com` and `recomp-iq.base44.app`.
- [ ] Create an Expo access token, preferably for a robot user on the `promptlabllc` account.
      Add it in the same settings as the environment variable `EXPO_TOKEN`. Never paste it into chat.
- [ ] Make sure EAS has an App Store Connect **Team** API key with the App Manager role, for uploads.
      Add it on your Mac with `npx eas-cli credentials` so the `.p8` never enters the container.
      The key in the Base44 secrets is for the App Store Server API and is probably an In-App
      Purchase key, which can't upload builds.
- [ ] Start a **new** session. Environment changes don't reach a running one.

## 1. Decisions only you can make (tell the agent before the build)

- [ ] **Is any version of app `6803546092` already on the App Store** (for example from Base44's
      own wrapper)? If yes, `version` in `expo-ios/app.json` (currently `1.0.0`) must go above it.
      Also, if that version ran natively on iPad, App Store Connect rejects an update that drops
      iPad, so `supportsTablet` would have to go back to `true`.
- [x] **iPad: dropped.** `supportsTablet` is `false`, so the app is iPhone-only and no iPad
      screenshots are needed. iPads can still run it in iPhone compatibility mode, and App Review
      may test it that way.
- [ ] **Photo scans:** keep `ENABLE_FOOD_PHOTO_SCAN` and `ENABLE_BODY_COMPOSITION_SCAN` off for
      launch unless their privacy review is done. Whatever is on has to be declared in App Privacy.

## 2. App Store Connect (you, in a browser on your Mac)

- [ ] **Business:** the Paid Apps agreement is active and tax and banking are complete (account
      holder only). Until then StoreKit returns no products, even in the sandbox.
- [ ] **Subscriptions:** in one group, `recompone_premium_monthly` at $4.99 and
      `recompone_premium_annual` at $39.99 with a 14-day free-trial introductory offer. Each needs a
      display name, a description and a review screenshot, and must reach *Ready to Submit*.
- [ ] **Server notifications:** set the Production and Sandbox URLs to
      `https://recomp-iq.base44.app/functions/appleStoreNotification`, Version 2. Then use
      *Request a Test Notification* and confirm the Base44 log shows a 200.
- [ ] **Sandbox tester:** create one in Users and Access → Sandbox. Use a fresh one to test the trial.
- [ ] **App Privacy:** declare what the app actually collects, matching `/privacy`: email, health and
      fitness entries, AI Coach messages, purchase history, user ID, and photos if a scan is on.
      None of it is used for tracking.
- [ ] **Age rating:** answer for the free-form AI Coach and the nutrition and training guidance.
- [ ] **Version page:**
  - Screenshots: 6.9" iPhone only (the app is iPhone-only).
  - Description and keywords.
  - Support URL `https://recomp-iq.base44.app/support` and privacy URL `https://recomp-iq.base44.app/privacy`.
  - A Terms of Use link (`/terms`) in the description, or the custom EULA field. Guideline 3.1.2
    requires this for auto-renewing subscriptions.
- [ ] **App Review information:**
  - A permanent demo account. Don't rely on the tester-email bypass, because the reviewer has to
    be able to make a real sandbox purchase.
  - Notes: sign-in options, the paywall at More → Premium features, that core tracking is free,
    and account deletion at More → Account deletion.
  - List the native features: StoreKit, the system sign-in sheet, barcode camera and voice input.

## 3. Base44 dashboard (you)

- [ ] Confirm steps 1–4 of [deploy-1-5.md](deploy-1-5.md) are done in production, in order. That
      includes `verifyApplePurchase` republished with `appleJwsVerify.js`.
- [ ] **Secrets:**
  - `APPLE_BUNDLE_ID` is exactly `com.base6a68bb922bf88da5ec767da3.app`.
  - `APPLE_ISSUER_ID`, `APPLE_KEY_ID` and `APPLE_PRIVATE_KEY` are set.
  - `APPLE_SANDBOX_ALLOWED_USER_IDS` holds your testers' Base44 user IDs **and the demo
    account's**. While it is unset, every sandbox purchase grants Premium.
- [ ] Republish `verifyApplePurchase` after changing secrets. Functions read secrets only when they start.
- [ ] Name a primary and a backup owner for the `AiContentReport` moderation queue.

## 4. Build and TestFlight (agent, with the owner's authorization)

- [ ] Run `eas whoami` and `project:info`, and check that the distribution certificate and
      provisioning profile are valid.
- [ ] Run `eas account:usage promptlabllc` and confirm the build allowance or cost with you.
- [ ] Run `eas build --platform ios --profile production --freeze-credentials --non-interactive`.
- [ ] With your go-ahead, run `eas submit --platform ios --id <verified-build-id>` to upload
      that exact archive privately. Do not rely on `--latest` or auto-submit for App Review.
- [ ] Run `npm run test:e2e:deployed` and `npm run verify:android:live` against production.

## 5. Test on a real iPhone with the TestFlight build (you)

- [ ] Continue with Google and Continue with Apple open the system sheet and finish signed in on
      the starting page. Cancelling the sheet returns to the login page.
- [ ] Email sign-up, the one-time code, login and logout all work inside the app.
- [ ] The paywall shows StoreKit prices in local currency, and a fresh sandbox Apple ID sees the trial.
- [ ] A monthly purchase unlocks Premium, and a `PremiumEntitlement` row with source `apple_store`
      and status `active` appears.
- [ ] After a delete and reinstall, Restore Purchases brings Premium back.
- [ ] Ask to Buy (an interrupted purchase) releases the paywall within about 30 s with the waiting
      message. A second tap doesn't say "already in progress".
- [ ] Expiring and then refunding in the sandbox moves the entitlement to `expired`, then `revoked`.
- [ ] The barcode camera preview works, and denying the camera permission is handled.
- [ ] Voice meal input handles grant and deny, Stop and Cancel.
- [ ] Launching offline shows the "Try again" screen.
- [ ] More → Account deletion removes a throwaway account.
- [ ] Take the review screenshot of the paywall showing both prices and Restore Purchases.
- [ ] If you have an iPad, open the app there once. It runs in iPhone compatibility mode, which
      App Review may use, so sign-in and the paywall should still work.

## 6. Submit (you click it, or the agent uses App Store Connect with your OK)

- [ ] On the version page, attach the tested build and both subscriptions. The first
      subscriptions must go out with an app version.
- [ ] Choose **manual release** so you decide when it goes live, then submit for review.

## 7. Release day (you)

- [ ] Clear `PREMIUM_TESTER_EMAILS` and revoke the `source: tester` records that shouldn't survive.
      Do this after approval, not before review.
- [ ] Release the version.
- [ ] Set `VITE_APP_STORE_URL` to the `apps.apple.com` listing and republish the frontend.
- [ ] Watch the `verifyApplePurchase` and `appleStoreNotification` logs for the first real purchases.

## Most likely reasons for rejection

- **4.2 Minimum functionality.** The app is a WebView shell around the hosted web app. The native
  StoreKit, sign-in sheet, camera and voice input are the counter-argument, so state them plainly
  in the review notes.
- **2.1 App completeness.** The reviewer's sandbox purchase fails because the demo account isn't in
  `APPLE_SANDBOX_ALLOWED_USER_IDS`, the Paid Apps agreement isn't active, or a subscription
  isn't attached to the version.
- **3.1.2 Subscriptions.** The Terms of Use link is missing from the metadata. The in-app terms,
  Restore control and auto-renewal text already exist.
