import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codePattern, freshSlide, quizProblem } from '../lib/model';
import { gameCode, grade, leaderboard, phaseAt, publicSlide } from '../lib/rules';

test('joining codes use the permitted six-character alphabet', () => {
  for (let index = 0; index < 100; index++) assert.match(gameCode(), codePattern);
});
test('timer closes the question at the server deadline and respects pause', () => {
  assert.equal(phaseAt('question', 5000, 4999), 'question');
  assert.equal(phaseAt('question', 5000, 5000), 'reveal');
  assert.equal(phaseAt('paused', null, 5000), 'paused');
});
test('choice scoring honors fixed values, speed and incorrect answers', () => {
  const slide = { ...freshSlide(), choices: ['a', 'b'], correct: [0] };
  assert.deepEqual(grade(slide, [0], 0, false), { correct: true, points: 1000 });
  assert.deepEqual(grade(slide, [0], 15000, true), { correct: true, points: 1125 });
  assert.deepEqual(grade(slide, [1], 0, true), { correct: false, points: 0 });
  assert.equal(grade(slide, [0, 1], 0, false), null);
});
test('multiple select is an exact set, short answers are normalized and polls award no points', () => {
  const multi = { ...freshSlide('multiple'), choices: ['a', 'b', 'c'], correct: [0, 2] };
  assert.equal(grade(multi, [2, 0], 0, false)?.correct, true);
  assert.equal(grade(multi, [0], 0, false)?.correct, false);
  assert.equal(grade(multi, [0, 0], 0, false), null);
  assert.equal(grade({ ...freshSlide('short'), accepted: ['New York'] }, ' new  YORK ', 0, false)?.correct, true);
  assert.deepEqual(grade(freshSlide('poll'), [0], 0, true), { correct: null, points: 0 });
});
test('preflight catches invalid keys and active slides never expose their keys or explanation', () => {
  const slide = { ...freshSlide(), title: 'Question', choices: ['a', 'b'], correct: [0], explanation: 'Why' };
  assert.equal(quizProblem([slide]), '');
  assert.match(quizProblem([{ ...slide, correct: [3] }]), /answer key/);
  assert.equal('correct' in publicSlide(slide, false), false);
  assert.equal('accepted' in publicSlide(slide, false), false);
  assert.equal('explanation' in publicSlide(slide, false), false);
  assert.deepEqual(publicSlide(slide, true).correct, [0]);
});
test('leaderboard computes order, deterministic ties and rank movement', () => {
  const result = leaderboard([
    { id: 'a', nickname: 'A', previous: 50, points: 50 },
    { id: 'b', nickname: 'B', previous: 0, points: 100 },
    { id: 'c', nickname: 'C', previous: 0, points: 50 },
  ]);
  assert.deepEqual(result.map(({ id, rank, change }) => [id, rank, change]), [['b', 1, 1], ['a', 2, -1], ['c', 3, 0]]);
});
