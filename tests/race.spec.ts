import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
const api = '/api/raceup';
import { freshSlide, type Quiz, type View } from '../lib/model';

const origin = process.env.BETTER_AUTH_URL ?? 'http://localhost:3000';
const headers = { origin };
const password = 'RaceUp test password 49!';
const accountId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;

async function signup(page: Page) {
  const email = accountId();
  await page.goto('/account/signup');
  await page.getByLabel('First name').fill('Test');
  await page.getByLabel('Last name').fill('Teacher');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Confirm password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Classroom library' })).toBeVisible();
  return email;
}

async function seed(request: APIRequestContext, title: string) {
  const created = await request.post(api + '/quizzes', { headers, data: { title } });
  expect(created.status()).toBe(201);
  const quiz: Quiz = await created.json();
  const score = { ...freshSlide(), title: 'What is 2 + 2?', choices: ['4', '5'], correct: [0], seconds: 30, points: 400, explanation: 'Two plus two equals four.' };
  const poll = { ...freshSlide('poll'), title: 'Favorite season?', choices: ['Spring', 'Fall'], liveResults: true, anonymous: true };
  const timer = { ...freshSlide('true-false'), title: 'Lightning round', seconds: 5, correct: [0] };
  const slides = [score, poll, timer];
  expect((await request.put(`${api}/quizzes/${quiz.id}`, { headers, data: { ...quiz, slides, draft: false } })).ok()).toBeTruthy();
  const hosting = await request.post(`${api}/quizzes/${quiz.id}/host`, { headers, data: {} });
  expect(hosting.status()).toBe(201);
  const game = await hosting.json() as { id: string };
  return { quiz, game, slides };
}
async function join(page: Page, code: string, nickname: string) {
  await page.goto('/?code=' + code);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByRole('button', { name: 'Join game' }).click();
  await expect(page.getByRole('heading', { name: `You’re in, ${nickname}!` })).toBeVisible();
}

test('homepage supports keyboard focus, mobile layout and WCAG checks', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Ready, set, RaceUp.' })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations).toEqual([]);
  await page.getByRole('button', { name: 'Use light mode' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Use dark mode' })).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations).toEqual([]);
});

test('teacher account validation, login, autosave, reorder and library management', async ({ page }) => {
  await page.goto('/account/signup');
  const email = accountId();
  await page.getByLabel('First name').fill('Alex');
  await page.getByLabel('Last name').fill('Teacher');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Show password', exact: true }).click();
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text');
  await page.getByLabel('Confirm password', { exact: true }).fill('A different password.');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Passwords must match.' })).toBeVisible();
  const invalid = await page.request.post('/api/auth/sign-up/email', { headers, data: {
    email, name: 'Alex Teacher', firstName: 'Alex', lastName: 'Teacher', password: 'short', confirmPassword: 'short',
  } });
  expect(invalid.ok()).toBeFalsy();
  await page.getByLabel('Confirm password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Classroom library' })).toBeVisible();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL('/');
  await page.goto('/account/login');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Remember me').check();
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('button', { name: 'New quiz' }).click();
  await page.getByLabel('Presentation title').fill('Math review');
  await page.getByRole('button', { name: 'Add your first slide' }).click();
  await page.getByLabel('Slide type').selectOption('true-false');
  await page.getByLabel('Slide title').fill('First question');
  await page.getByLabel('Mark choice 1 correct').check();
  await page.getByRole('button', { name: 'Add slide' }).click();
  await page.getByLabel('Slide type').selectOption('info');
  await page.getByLabel('Slide title').fill('Introduction');
  await page.getByRole('button', { name: 'Move slide up' }).click();
  await expect(page.getByRole('button', { name: /1. Introduction/ })).toBeVisible();
  await expect(page.getByText('All changes saved')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: /1. Introduction/ })).toBeVisible();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('Published', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back to library' }).click();
  await page.getByRole('button', { name: 'Duplicate Math review' }).click();
  await page.getByLabel('Search library').fill('(copy)');
  await expect(page.getByRole('heading', { name: 'Math review (copy)' })).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Delete Math review (copy)' }).click();
  await expect(page.getByRole('heading', { name: 'No matching quizzes' })).toBeVisible();
});

test('isolated host and mobile player sync over SSE and save scores and anonymous poll results', async ({ browser, page }) => {
  test.setTimeout(60_000);
  await signup(page);
  const { game, slides } = await seed(page.request, 'Live classroom race');
  await page.goto('/host/' + game.id);
  const code = await page.getByTestId('game-code').innerText();
  await expect(page.getByRole('img', { name: 'QR code for joining this game' })).toBeVisible();
  const playerContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, baseURL: origin });
  const player = await playerContext.newPage();
  await join(player, code, 'Nova');
  await expect(page.getByText('1 connected · 1 joined')).toBeVisible();
  const roster = page.getByRole('region', { name: 'Players' });
  const nickname = roster.getByRole('listitem').filter({ hasText: 'Nova' });
  await expect(nickname).toBeVisible();
  await expect(nickname).toHaveCSS('animation-name', 'lobby-player-pop');
  const rosterBox = await roster.boundingBox();
  const startBox = await page.getByRole('button', { name: 'Start game' }).boundingBox();
  const qrBox = await page.getByRole('img', { name: 'QR code for joining this game' }).boundingBox();
  expect(rosterBox!.y).toBeGreaterThan(Math.max(startBox!.y + startBox!.height, qrBox!.y + qrBox!.height));
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(player.getByRole('heading', { name: 'What is 2 + 2?' })).toBeVisible({ timeout: 2500 });
  const playerPath = `${api}/play/${game.id}`;
  await expect(player.getByText('Read the question. Answers are coming up.')).toBeVisible();
  await expect(player.getByRole('button', { name: '4', exact: true })).toHaveCount(0);
  expect((await player.request.post(playerPath + '/answer', { headers, data: { questionId: slides[0].id, answer: [0] } })).status()).toBe(409);
  await expect(player.getByTestId('timer-value')).toBeVisible({ timeout: 11_000 });
  const open: View = await (await player.request.get(playerPath)).json();
  expect(open.slide?.correct).toBeUndefined();
  expect(open.slide?.explanation).toBeUndefined();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(player.getByText('Paused', { exact: true })).toBeVisible({ timeout: 2500 });
  expect((await player.request.post(playerPath + '/answer', { headers, data: { questionId: slides[0].id, answer: [0] } })).status()).toBe(409);
  await page.getByRole('button', { name: 'Resume' }).click();
  await player.getByRole('button', { name: '4', exact: true }).click();
  await expect(player.getByText('Answer locked in.')).toBeVisible();
  expect((await player.request.post(playerPath + '/answer', { headers, data: { questionId: slides[0].id, answer: [0] } })).status()).toBe(409);
  await player.reload();
  await expect(player.getByText('Answer locked in.')).toBeVisible();
  await page.getByRole('button', { name: 'Reveal answer' }).click();
  await expect(player.getByText('Correct! +400 points')).toBeVisible({ timeout: 2500 });
  await expect(player.getByRole('button', { name: '4 ✓ Correct' })).toHaveAttribute('data-correct', 'true');
  await page.getByRole('button', { name: 'Show leaderboard' }).click();
  await expect(player.getByRole('heading', { name: 'Leaderboard' })).toBeVisible({ timeout: 2500 });
  await page.getByRole('button', { name: 'Next slide' }).click();
  await expect(player.getByRole('heading', { name: 'Favorite season?' })).toBeVisible({ timeout: 2500 });
  await player.getByRole('button', { name: 'Spring', exact: true }).click({ timeout: 11_000 });
  await expect(page.getByText('1 · 100%')).toBeVisible({ timeout: 2500 });
  await expect(player.getByText('1 · 100%')).toBeVisible({ timeout: 2500 });
  await page.getByRole('button', { name: 'Close voting' }).click();
  await page.getByRole('button', { name: 'Next slide' }).click();
  await expect(player.getByRole('heading', { name: 'Lightning round' })).toBeVisible({ timeout: 2500 });
  await expect(player.getByText('No answer submitted.')).toBeVisible({ timeout: 16_000 });
  await page.getByRole('button', { name: 'Finish race' }).click();
  await expect(player.getByRole('heading', { name: 'Final results' })).toBeVisible({ timeout: 2500 });
  await expect(player.getByRole('heading', { name: 'Nova' })).toBeVisible();
  expect((await player.request.post(api + '/join', { headers, data: { code, nickname: 'Late student' } })).status()).toBe(404);
  await page.getByRole('link', { name: 'Review saved results' }).click();
  await page.getByLabel('Participant').selectOption({ label: 'Nova' });
  await expect(page.getByText('4 · 400 pts')).toBeVisible();
  await expect(page.getByText('Anonymous poll', { exact: true })).toBeVisible();
  await playerContext.close();
});

test('parallel games and permission boundaries keep quizzes and players isolated', async ({ browser, page }) => {
  await signup(page);
  const first = await seed(page.request, 'First race');
  const otherContext = await browser.newContext({ baseURL: origin });
  const other = await otherContext.newPage();
  await signup(other);
  const second = await seed(other.request, 'Second race');
  const firstView: View = await (await page.request.get(`${api}/host/${first.game.id}`)).json();
  const secondView: View = await (await other.request.get(`${api}/host/${second.game.id}`)).json();
  expect(firstView.code).not.toBe(secondView.code);
  expect((await other.request.get(`${api}/quizzes/${first.quiz.id}`)).status()).toBe(404);
  expect((await other.request.get(`${api}/host/${first.game.id}`)).status()).toBe(404);

  const student = await browser.newContext({ baseURL: origin });
  expect((await student.request.get(api + '/quizzes')).status()).toBe(401);
  expect((await student.request.post(api + '/join', { headers, data: { code: firstView.code, nickname: 'Guest' } })).status()).toBe(201);
  expect((await student.request.get(`${api}/play/${second.game.id}`)).status()).toBe(401);
  const secondParticipants = await (await other.request.get(`${api}/host/${second.game.id}`)).json() as View;
  expect(secondParticipants.participantCount).toBe(0);
  await page.goto('/host/' + first.game.id);
  await expect(page.getByRole('button', { name: 'Remove Guest' })).toBeVisible();
  await page.getByRole('button', { name: 'Remove Guest' }).click();
  await expect.poll(async () => (await student.request.get(`${api}/play/${first.game.id}`)).status()).toBe(404);
  await student.close();
  await otherContext.close();
});
