# RaceUp

RaceUp is a live classroom competition app. Teachers build and host quizzes, polls, and presentations. Students join from a web browser using a six-character code and nickname. The goal is to give a teacher immediate feedback on how the class is doing and give students an accessible way to participate.

**Public HTTPS URL** — [raceup.vercel.app](https://raceup.vercel.app)

**Source** — [eloistraub-droid/RaceUp](https://github.com/eloistraub-droid/RaceUp)

## Features

- Teacher sign-up, login, remember me, logout, and password reset email.
- Private quiz library, drafts, search, duplication, autosave, slide ordering, and presentation preview.
- Multiple choice, true/false, short answer, multiple select, polls, and informational slides.
- Original RaceUp logo, three competition themes, custom slide colors, image links, light and dark mode, and reduced-motion support.
- Lobby with QR code and nickname moderation, teacher-controlled progression, timed questions, and student reconnection.
- Live charts, optional speed bonuses, animated final standings, and saved reports with individual performance and anonymized poll reporting.

## Technologies

Next.js, React, TypeScript, CSS, Better Auth, PostgreSQL, Server-Sent Events, Zod, and a QR-code encoder. Automated verification uses Node's test runner, Playwright, axe, and GitHub Actions. PostgreSQL provides persistence and transactional notifications.

## Run locally

Use Node.js 24 or later. Install dependencies and build.

```sh
npm ci
npm run build
npm run preview:local
```

Open **http://127.0.0.1:3090**. The preview launches a separate local PostgreSQL instance. It stores RaceUp data under the ignored `.raceup-local/` directory so accounts, quizzes, and scores are available on a later run. Stop the preview with Ctrl+C.

To use your own PostgreSQL instance, create a dedicated RaceUp database, copy `.env.example` to `.env.local`, fill in `DATABASE_URL` and the matching `BETTER_AUTH_URL`, and generate a unique `BETTER_AUTH_SECRET` with `openssl rand -hex 32`. Provide `DATABASE_URL_UNPOOLED` when the regular URL uses transaction pooling.

```sh
npm run db:migrate
npm run dev
```

The development app defaults to http://localhost:3000. For hosted password recovery, set `RESEND_API_KEY` and `RACEUP_FROM_EMAIL` using a verified sender. Local accounts and demo results belong to the local database.

## Test

```sh
npm test
npm run typecheck
npm run build
npx playwright install chromium
npm run test:local
```

With installed desktop Chrome, you can use `PLAYWRIGHT_CHANNEL=chrome npm run test:local`. The test suite starts its own temporary PostgreSQL database and checks migrations, browser sessions, and stored game data. See [TESTUNIT.md](TESTUNIT.md) for the results and physical-device test.

## Production

1. Connect the RaceUp GitHub repository to a separate Next.js project in Vercel, using Node 24+ and a dedicated PostgreSQL database.
2. Add the database URLs and Better Auth credentials to the production Vercel environment. Set `BETTER_AUTH_URL` to the assigned HTTPS domain. Configure the mail sender for password recovery.
3. Set GitHub variables `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `RACEUP_PUBLIC_URL`, and `RACEUP_DEPLOY_ENABLED=true`. Add the production secrets `VERCEL_TOKEN`, `DATABASE_URL_UNPOOLED`, and `BETTER_AUTH_SECRET` using GitHub's production environment.
4. Push to `main` through the repository workflow. The deploy job waits for tests, applies migrations and verifies the HTTPS app and database health. The repository disables Vercel's independent Git-triggered builds so deployments run through the test gate.
5. Set the public URL at the top of this README and run the two-device walkthrough in [TESTUNIT.md](TESTUNIT.md).

Deployment implementation follows [Vercel's GitHub Actions deployment guide](https://vercel.com/kb/guide/how-can-i-use-github-actions-with-vercel) and [streaming documentation](https://vercel.com/docs/functions/streaming-functions).

## Contributions

The developer supplied the project requirements and Project 1 starting point. Codex adapted the Better Auth/PostgreSQL setup and authored the RaceUp app, logo, schema, tests, and project documentation. Developer code changes will be recorded here as they are made.
