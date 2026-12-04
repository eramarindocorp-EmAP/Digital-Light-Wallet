# Digital Light Wallet — Activation Status

**Package:** v2.0.1
**Review date:** 4 December 2026

## Completed in this workspace

- Rebuilt the application package and added the security test suite.
- `node doctor.js`: project structure passed; cloud configuration values are intentionally not present.
- JavaScript syntax checks: passed for frontend, API handlers, CLI scripts, and tests.
- `npm test`: 8/8 tests passed.
- Local static HTTP smoke check: `/`, `index.html`, `styles.css`, `app.js`, `manifest.json`, and `sw.js` returned HTTP 200.
- ZIP build and archive integrity check: passed. The builder excludes `.env*` secrets, `.clasp.json`, `.clasprc.json`, `node_modules`, `.git`, and prior ZIP output.

## External account discovery

- GitHub repository found: https://github.com/eramarindocorp-EmAP/Digital-Light-Wallet
- Its `main` branch currently contains only the initial `.github`, `Code`, and `index` entries. No v2.0.1 commit or pull request has been created in this activation run.
- The connected Vercel account returned no projects. No Vercel project or production deployment has been created.
- Google Apps Script is not configured: the local project still has a template Script ID, no Web App `/exec` URL, and no API secret.

## Required owner-side activation

1. On the owner's computer, extract this package and run `node connect.js`.
2. Enter the real Google Apps Script Script ID. Leave Web App URL and API secret empty at first setup. Set a unique access password of at least 16 characters.
3. Run `node deploy-all.js`, complete Google authentication, and push the Apps Script project.
4. In Apps Script, run `setupWallet()` once and then `generateApiSecret()` once. Store the generated `DLW_API_SECRET` in Script Properties.
5. Deploy the Apps Script Web App as **Execute as: Me**, access **Anyone**, and copy the `/exec` URL. This endpoint is protected by the backend API secret; do not expose that secret in browser code.
6. Run `node connect.js` again to save the `/exec` URL and API secret locally. Add the four server-side values (`APPS_SCRIPT_URL`, `DLW_API_SECRET`, `DLW_ACCESS_PASSWORD`, `DLW_SESSION_SECRET`) to the Vercel project's Production Environment Variables.
7. Connect the dedicated GitHub repository and Vercel project, then deploy only after verifying the four Production variables and testing with dummy transactions.

## Security and operational notes

- Never send `.env.local`, the API secret, access password, session secret, Google login files, or Vercel/GitHub tokens in chat or commit them to GitHub.
- The app's local mode stores records in browser `localStorage` and does not sync across devices.
- Cloud wallet operations are not ready until Apps Script, the Vercel environment variables, and the production deployment are all configured and tested.
- This package has not been connected to a real Google Spreadsheet or tested against live Google Apps Script, GitHub deployment automation, or Vercel Production.
