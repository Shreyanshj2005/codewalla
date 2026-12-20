# CodingWalla

One Campus. One Platform. Infinite Possibilities.

This source archive contains the CodingWalla interface and its existing Supabase-backed application code. The portal registry and academic workflow screens were added to the supplied source.

## Local development

1. Install a current Node.js release supported by Vite.
2. Install dependencies with `npm install`.
3. Supply the project's Supabase environment values through your local environment using the variable names expected by the existing integration. The original environment file is deliberately excluded from this archive.
4. Run `npm run dev`.

## Verification

Run `npm test`, `npx tsc --noEmit`, and `npm run build` after installing dependencies.

Dependency installation could not complete in the preparation environment because the npm registry was unreachable. The application build, browser behavior, and live database workflows have therefore not been verified. The source should be treated as a development handoff.

## Scope and limitations

The added pages cover class and subject lists, attendance entry and history, assignments and submissions, marks, fee records, performance, and reports. Reports include CSV and PDF export. Live behavior depends on the existing database schema and service configuration.

Payment gateway confirmation, scheduled reminders, complete analytics filters and charts, and end-to-end integration remain unverified. A production readiness assessment is still required. No live institution data was changed.
