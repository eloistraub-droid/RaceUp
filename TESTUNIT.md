# RaceUp verification

## Objectives

Verify that teachers can build and run quizzes, students can participate from independent sessions, and the server handles scoring, privacy, and persistence. Check keyboard navigation, narrow screens, and both color modes.

## Automated tests

| Test | Expected result | Observed result |
| --- | --- | --- |
| Code generation and deadline boundary | Every code has six permitted characters. At expiry the question closes, while a paused timer stays paused. | Pass |
| Scoring and validation | Incorrect answers score zero. Choice, multiple select, normalized short answer, speed bonuses, and polls follow their scoring rules. | Pass |
| Key filtering and ranking | Active student payload omits answer keys and explanations. Rankings sort by points and report movement. | Pass |
| Mobile homepage and accessibility | The 390 px layout fits without horizontal scrolling. Skip link receives keyboard focus. axe reports no WCAG A/AA violations in both tested modes. | Pass |
| Teacher and quiz library | Sign-up and login work with a valid password. Mismatch and short passwords are rejected. Autosave survives refresh and teachers can reorder, publish, duplicate and delete quizzes. | Pass |
| Live game and voting | A separate mobile-sized browser joins by code, receives each transition without manual reload, pauses and resumes, rejects repeat submissions, restores the seat after refresh, receives points, updates vote bars, closes on deadline, and receives the podium. | Pass |
| Host lobby arrivals | A joining student appears live below the QR code and teacher controls, using a pop-in animation. The host layout fits at 390 px. | Pass |
| Question pacing and submission | The host and student see the question preview before choices open. Early answers are rejected. A single tap saves the answer, the clock shows seconds, and the reveal marks the correct choice. | Pass |
| PDF page images | The teacher can select the second page of a local PDF, see its preview, reopen the saved slide, and show the same page during a game. Students cannot use the editor image URL. | Pass |
| Automatic advancement | A timed question stays open while a student has yet to answer. The final answer stops the clock and reveals results. Both screens advance automatically, including to final results after the last question. | Pass |
| Saved game report | The teacher can see a scored answer and points after the competition. The anonymous poll exposes aggregates without displaying each participant's choice. | Pass |
| Concurrent game and role isolation | Two teachers get distinct codes. Teacher and student requests remain scoped to their own quizzes and game; a removed student cannot reopen the seat. | Pass |
| Database migrations | The PostgreSQL migration runs on a fresh database, then safely runs a second time. | Pass |
| PostgreSQL restart | Counts of persisted teacher accounts, quizzes, finished games and responses are identical after a clean shutdown and restart. | Pass |

Six unit tests and six Playwright tests run against the production build. The browser run used desktop Chrome for the host and a separate mobile-sized browser context for the student.

## Failed runs and fixes

- The first browser run could not launch because the bundled Chromium binary was missing. Running with installed Chrome allowed browser tests to execute.
- Two initial browser assertions matched more than one element. The alert assertion now selects the password validation message, and the lobby assertion selects the named remove control. The corrected suite passed.

## Physical devices and production

Two physical devices are required by the brief. The automated verification used separate browser contexts on one computer. The public production smoke test passed at raceup.vercel.app. It used a disposable account to verify teacher registration, live SSE updates on a separate student session, answering, scoring, and the saved report against the production PostgreSQL database. Password reset email delivery and testing with two physical devices are still pending.

1. On a computer, sign in as a teacher, open a published quiz with a scored question and a poll, and choose Host game.
2. On a separate phone or tablet, scan the QR code and join with a nickname. Check that the host count updates.
3. Start the game, compare both timers, pause and resume, submit an answer, and reveal points. Verify both devices advance without refreshing.
4. Cast a poll vote and verify the host's chart. Refresh the phone once to test reconnection. Finish and compare the podium and report.
5. Record the URL, date, devices, browsers, and each outcome here.
