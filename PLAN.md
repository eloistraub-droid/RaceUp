# RaceUp project plan

## Milestones

| Stage | Deliverable | Status |
| --- | --- | --- |
| 1 | Isolated Git project, teacher authentication, PostgreSQL migrations, reusable validation and rules | Implemented |
| 2 | Responsive public homepage, original identity, and student game-code entry | Implemented |
| 3 | Private library, drafts, six slide formats, autosave, drag/keyboard ordering, preview | Implemented |
| 4 | Teacher lobby and QR, participant sessions, controls, live synchronization and timers | Implemented |
| 5 | Server scoring, results charts, leaderboard, podium and durable history | Implemented |
| 6 | Unit and browser checks, deployment workflow, and internal test records | Implemented |
| 7 | Public HTTPS release and production PostgreSQL | Deployed to raceup.vercel.app with a dedicated PostgreSQL database |
| 8 | Link GitHub to Vercel for automated releases from main | Configured |
| 9 | Verify reset email and test on two physical devices | Pending email configuration and device access |

## Front end and back end

React renders a public landing page and distinct teacher and student screens. Teachers manage games through authenticated Next.js route handlers. Student requests carry a game-scoped, HTTP-only cookie bearing a random token. Teacher identities come from Better Auth sessions. The application hashes student tokens before storing them and keeps the password hash in Better Auth storage.

The database constraints and transactional route logic enforce ownership, safe game transitions, and at most one response per question and participant. Games receive a snapshot of published slides, keeping live and historical gameplay consistent as a teacher edits the quiz later. The server scores each validated response using its own synchronized deadline, current phase, and accumulated active time. Optional speed bonuses are capped at 25% of the base points.

## Database structure

- Better Auth manages teacher accounts, sessions, password reset verification tokens, and account throttling.
- `quizzes` references its teacher owner and stores publishing state and revision. A quiz owns ordered `questions`, with typed slide content and choices in JSONB.
- `game_sessions` references its teacher and optionally the original quiz. It stores the immutable slide snapshot, unique active join code, current phase, timer data, and timestamps.
- `participants` references a game and stores a display nickname, hashed cookie token, and presence timestamp.
- `responses` references both the game and its participant, using the game, participant, and snapshot question ID as a unique primary key. These durable records drive rankings, response detail and charts.
- `pdf_slide_pages` stores teacher-owned JPEGs of PDF pages rendered in the editor. Quizzes and game snapshots keep page references. The student image route checks the participant session and current slide before returning the JPEG.
- `request_limits` stores throttling counters. Application-level access checks scope teacher and student requests; these tables grant no public database privileges.

## Live communication

A room opens an EventSource request. A PostgreSQL transaction notifies the process after commits that change game state. Each Node process listens on a direct PostgreSQL connection and writes only the authorized game view to the browser. The server gives each scored question or poll an eight-second preview before starting its answer timer. A scheduled update opens the choices on both screens, and the deadline closes the question even with no incoming answers. Single-choice answers lock in as soon as the student taps them. When every joined student has answered, the server closes the timer and records a five-second reveal before advancing. A teacher can move on or open the leaderboard during the reveal. A heartbeat repairs missed notifications and updates presence; browsers reopen recycled streams automatically. On refresh, the scoped cookie restores the student's seat. In the host lobby, new names pop into the player area below the join details and controls. The runbook in README uses a host that supports streamed Node responses.

## Verification and release

- Unit checks cover code format, scoring, deadline behavior, answer-key filtering, and leaderboard movement.
- Browser checks use a real PostgreSQL instance and isolated teacher and student sessions. They cover accounts, quiz authoring, mobile accessibility, timing, polls, presence, refresh, reports and tenant isolation.
- GitHub Actions runs type checks, migrations, build, unit tests, and browser tests. Vercel builds commits on main and requires unit tests, type checking, build and production migrations to succeed before release.
- The final acceptance check uses a physical teacher computer and phone or tablet against the public URL.
