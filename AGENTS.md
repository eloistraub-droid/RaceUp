# RaceUp development instructions

The Second Final Project brief calls for an independent, original classroom game. Develop one vertical feature at a time, review and test changes before committing, work on feature branches, and keep PLAN.md and TESTUNIT.md current. The developer reviews access rules and learns the purpose of each important file before the demonstration.

## Requirements

- Public homepage with original RaceUp branding, animated background, how to play, direct student join, teacher registration and login, light and dark themes, and responsive accessible UI.
- Teacher registration requires first and last names, email, matching passwords and visibility toggles. School is optional. Login includes remember me, password reset and logout. Students join without an account using a nickname and six-character code and can reconnect after refresh.
- A private teacher dashboard supports search and organization, draft and published quizzes or polls, edit, delete, duplicate, host, and history with individual performance. The editor supports multiple choice, true/false, polls, short answer, multiple select and informational slides. Support title, description, choices, keys, timer, points, themes, backgrounds, image, explanation, add, edit, delete, duplicate, drag reorder, accessible reorder, preview and database autosave.
- A host creates a unique code and QR, sees lobby nicknames and live participation, and can remove participants, start, pause, resume, reveal, inspect counts and charts, advance, show leaderboard or end. Students follow automatically and see score, rank, feedback and final results. Animate countdowns and the final top-three podium. Correct keys stay server-side until a question closes.
- Polls store votes and show counts, percentages and bars. Support anonymous votes and either immediate or post-close student visibility. Scoring is server-side, with fixed points, optional speed bonus, zero for incorrect and at most one answer per student per slide.
- Persist data across restarts and support independent concurrent games. Subscribe to live updates. Enforce ownership and participant-scoped credentials, validate inputs, throttle abuse, keep secrets server-side and collect only necessary student data.
- Maintain README.md, PLAN.md, AGENTS.md and TESTUNIT.md. Test core logic, full browser flows, accessibility, multiple competitions and two independent physical devices. Use GitHub as the source repository, Actions to test, and an independent HTTPS host to deploy after tests. Record the public URL and AI/developer contributions.

## Data and access

Better Auth manages user, account, session, verification and rate-limit tables. PostgreSQL migrations in `db/` define quizzes (teacher FK), questions (quiz FK, ordered slide and choices), game_sessions (teacher FK and optional quiz FK, immutable slide snapshot and runtime phase), participants (game FK and hashed browser token), responses (composite participant/game FK, unique question response and awarded points), pdf_slide_pages (teacher FK and rendered JPEG), and request_limits. PDF page images are authorized for the teacher who uploaded them and for viewers of the current game slide. Results derive from persisted responses and participant records. App routes use parameterized SQL and check teacher ownership or the participant's scoped cookie. Do not provide browser database access or grant these tables to public roles.

## Structure and standards

- `app/` has routes, React UI and CSS. `lib/` has validation, authentication, storage, live delivery and scoring. `scripts/` runs migrations and local verification. `tests/` has executable unit and browser tests.
- Use TypeScript, server validation, transactions for game mutations, readable CSS, keyboard-accessible semantic UI, and reduced-motion support. Avoid exposing old or future answer keys. Test with `npm test`, `npm run build` and `npm run test:local`.
