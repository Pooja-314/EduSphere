import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { createApp } from '../src/app';
import { prisma } from '../src/config/prisma';

const app = createApp();

/**
 * Isolated, non-destructive regression & QA audit suite for the EduSphere Assessment Engine.
 * Creates its own temporary learners & temporary assessment and removes ONLY
 * those temporary records in afterAll. Never touches seeded learners or attempts.
 */
describe('Assessment Engine Regression & Security Suite (Isolated)', () => {
  const createdUserIds: string[] = [];
  let courseId = '';
  let testAssessmentId = '';
  let learnerAToken = '';
  let learnerAId = '';
  let learnerBToken = '';
  let learnerBId = '';
  let unenrolledToken = '';
  let instructorToken = '';

  let qMcqId = '';
  let mcqCorrectId = '';
  let mcqWrongId = '';

  let qMultiId = '';
  let multiCorrectIds: string[] = [];
  let multiWrongId = '';

  let qTfId = '';
  let tfCorrectId = '';
  let tfWrongId = '';

  async function createTempUser(tag: string, roleName: 'LEARNER' | 'INSTRUCTOR', enroll: boolean) {
    const role = await prisma.role.findUniqueOrThrow({ where: { name: roleName } });
    const email = `qa.audit.${tag.toLowerCase()}.${Date.now()}.${Math.floor(Math.random() * 1000)}@edusphere.edu`;
    const password = 'AuditPassword123!';
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(password, 6),
        firstName: 'QA',
        lastName: tag,
        roleId: role.id,
      },
    });
    createdUserIds.push(user.id);
    if (enroll) {
      await prisma.enrollment.create({
        data: { userId: user.id, courseId, status: 'ACTIVE' },
      });
    }
    const loginRes = await request(app).post('/api/v1/auth/login').send({ email, password });
    expect(loginRes.status).toBe(200);
    return { userId: user.id, token: loginRes.body.data.accessToken as string };
  }

  beforeAll(async () => {
    const course = await prisma.course.findUniqueOrThrow({ where: { slug: 'enterprise-ai-rag-engineering' } });
    courseId = course.id;

    const assessment = await prisma.assessment.create({
      data: {
        courseId,
        title: `QA Audit Isolated Quiz ${Date.now()}`,
        description: 'Isolated audit quiz — deleted in afterAll',
        status: 'PUBLISHED',
        timeLimitMinutes: 20,
        maxAttempts: 25,
        passingScorePercent: 70,
        questions: {
          create: [
            {
              prompt: 'Audit Q1 MCQ',
              type: 'MCQ',
              points: 10,
              orderIndex: 0,
              explanation: 'Secret MCQ explanation',
              options: {
                create: [
                  { text: 'Correct MCQ', isCorrect: true, orderIndex: 0 },
                  { text: 'Wrong MCQ', isCorrect: false, orderIndex: 1 },
                ],
              },
            },
            {
              prompt: 'Audit Q2 Multi-select',
              type: 'MULTI_SELECT',
              points: 15,
              orderIndex: 1,
              explanation: 'Secret Multi explanation: A, B, and C are required',
              options: {
                create: [
                  { text: 'Correct A', isCorrect: true, orderIndex: 0 },
                  { text: 'Correct B', isCorrect: true, orderIndex: 1 },
                  { text: 'Correct C', isCorrect: true, orderIndex: 2 },
                  { text: 'Wrong D', isCorrect: false, orderIndex: 3 },
                ],
              },
            },
            {
              prompt: 'Audit Q3 True/False',
              type: 'TRUE_FALSE',
              points: 10,
              orderIndex: 2,
              explanation: 'Secret TF explanation',
              options: {
                create: [
                  { text: 'True', isCorrect: true, orderIndex: 0 },
                  { text: 'False', isCorrect: false, orderIndex: 1 },
                ],
              },
            },
          ],
        },
      },
      include: { questions: { orderBy: { orderIndex: 'asc' }, include: { options: { orderBy: { orderIndex: 'asc' } } } } },
    });

    testAssessmentId = assessment.id;
    const [q1, q2, q3] = assessment.questions;
    qMcqId = q1.id;
    mcqCorrectId = q1.options[0].id;
    mcqWrongId = q1.options[1].id;

    qMultiId = q2.id;
    multiCorrectIds = [q2.options[0].id, q2.options[1].id, q2.options[2].id];
    multiWrongId = q2.options[3].id;

    qTfId = q3.id;
    tfCorrectId = q3.options[0].id;
    tfWrongId = q3.options[1].id;

    const a = await createTempUser('A', 'LEARNER', true);
    learnerAId = a.userId;
    learnerAToken = a.token;

    const b = await createTempUser('B', 'LEARNER', true);
    learnerBId = b.userId;
    learnerBToken = b.token;

    const u = await createTempUser('Unenrolled', 'LEARNER', false);
    unenrolledToken = u.token;

    const inst = await createTempUser('Inst', 'INSTRUCTOR', false);
    instructorToken = inst.token;
  });

  afterAll(async () => {
    if (testAssessmentId) {
      await prisma.grade.deleteMany({ where: { sourceId: testAssessmentId } });
      await prisma.assessment.delete({ where: { id: testAssessmentId } }).catch(() => {});
    }
    if (createdUserIds.length > 0) {
      await prisma.learningActivity.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
  });

  async function takeAndSubmit(
    token: string,
    answers: Array<{ questionId: string; selectedOptionIds: string[] }>,
    extraBody?: Record<string, unknown>
  ) {
    const start = await request(app)
      .post(`/api/v1/assessments/${testAssessmentId}/attempts`)
      .set('Authorization', `Bearer ${token}`);
    expect(start.status).toBe(201);
    const attemptId = start.body.data.id as string;

    const submit = await request(app)
      .post(`/api/v1/assessments/attempts/${attemptId}/submit`)
      .set('Authorization', `Bearer ${token}`)
      .send({ answers, ...extraBody });
    return { attemptId, submit };
  }

  it('1. Grades all-correct MCQ, Multi-Select, and True/False as 35/35 (100%, passed=true) and returns explanations + selected options', async () => {
    const { submit } = await takeAndSubmit(learnerAToken, [
      { questionId: qMcqId, selectedOptionIds: [mcqCorrectId] },
      { questionId: qMultiId, selectedOptionIds: [...multiCorrectIds] },
      { questionId: qTfId, selectedOptionIds: [tfCorrectId] },
    ]);
    expect(submit.status).toBe(200);
    expect(submit.body.data.attempt.score).toBe(35);
    expect(submit.body.data.attempt.maxScore).toBe(35);
    expect(submit.body.data.attempt.scorePercent).toBe(100);
    expect(submit.body.data.attempt.passed).toBe(true);
    expect(submit.body.data.results[1].explanation).toContain('Secret Multi explanation');
    expect(submit.body.data.results[1].selectedOptionTexts).toEqual(['Correct A', 'Correct B', 'Correct C']);
  });

  it('2. Incorrect MCQ & Incorrect True/False award 0 pts each', async () => {
    const { submit } = await takeAndSubmit(learnerAToken, [
      { questionId: qMcqId, selectedOptionIds: [mcqWrongId] },
      { questionId: qMultiId, selectedOptionIds: [...multiCorrectIds] },
      { questionId: qTfId, selectedOptionIds: [tfWrongId] },
    ]);
    expect(submit.status).toBe(200);
    expect(submit.body.data.results[0].pointsAwarded).toBe(0);
    expect(submit.body.data.results[1].pointsAwarded).toBe(15);
    expect(submit.body.data.results[2].pointsAwarded).toBe(0);
    expect(submit.body.data.attempt.score).toBe(15);
    expect(submit.body.data.attempt.passed).toBe(false);
  });

  it('3. Multi-select edge cases: missing 1 correct, +1 wrong, all wrong, and unanswered all grade strictly all-or-nothing', async () => {
    // Missing 1 correct
    const missing = await takeAndSubmit(learnerAToken, [
      { questionId: qMcqId, selectedOptionIds: [mcqCorrectId] },
      { questionId: qMultiId, selectedOptionIds: [multiCorrectIds[0], multiCorrectIds[1]] },
      { questionId: qTfId, selectedOptionIds: [tfCorrectId] },
    ]);
    expect(missing.submit.body.data.results[1].pointsAwarded).toBe(0);
    expect(missing.submit.body.data.attempt.score).toBe(20);

    // All 3 correct + 1 wrong (exact 20/35 = 57.1% scenario)
    const extraWrong = await takeAndSubmit(learnerAToken, [
      { questionId: qMcqId, selectedOptionIds: [mcqCorrectId] },
      { questionId: qMultiId, selectedOptionIds: [...multiCorrectIds, multiWrongId] },
      { questionId: qTfId, selectedOptionIds: [tfCorrectId] },
    ]);
    expect(extraWrong.submit.body.data.results[1].pointsAwarded).toBe(0);
    expect(extraWrong.submit.body.data.attempt.scorePercent).toBe(57.1);

    // Completely wrong multi-select
    const allWrong = await takeAndSubmit(learnerAToken, [
      { questionId: qMultiId, selectedOptionIds: [multiWrongId] },
    ]);
    expect(allWrong.submit.body.data.results[1].pointsAwarded).toBe(0);

    // Unanswered
    const empty = await takeAndSubmit(learnerAToken, []);
    expect(empty.submit.body.data.attempt.score).toBe(0);
  });

  it('4. Server-side score calculation ignores client-tampered score/passed fields', async () => {
    const { submit } = await takeAndSubmit(
      learnerAToken,
      [{ questionId: qMcqId, selectedOptionIds: [mcqWrongId] }],
      { score: 35, scorePercent: 100, passed: true }
    );
    expect(submit.status).toBe(200);
    expect(submit.body.data.attempt.score).toBe(0);
    expect(submit.body.data.attempt.passed).toBe(false);
  });

  it('5. Explanation & isCorrect redaction for learners before submission; staff retain authorized access', async () => {
    const learnerGet = await request(app)
      .get(`/api/v1/assessments/${testAssessmentId}`)
      .set('Authorization', `Bearer ${learnerBToken}`);
    expect(learnerGet.status).toBe(200);
    for (const q of learnerGet.body.data.questions) {
      expect(q.explanation).toBeUndefined();
      for (const o of q.options) {
        expect(o.isCorrect).toBeUndefined();
      }
    }

    const staffGet = await request(app)
      .get(`/api/v1/assessments/${testAssessmentId}`)
      .set('Authorization', `Bearer ${instructorToken}`);
    expect(staffGet.status).toBe(200);
    expect(staffGet.body.data.questions[1].explanation).toContain('Secret Multi explanation');
    expect(staffGet.body.data.questions[0].options[0].isCorrect).toBe(true);

    // Unenrolled learner blocked
    const unenr = await request(app)
      .get(`/api/v1/assessments/${testAssessmentId}`)
      .set('Authorization', `Bearer ${unenrolledToken}`);
    expect(unenr.status).toBe(403);
  });

  it('6. Answer selection validation rejects invalid option IDs, cross-question option injection, and multiple selections on MCQ / TRUE_FALSE', async () => {
    const start = await request(app)
      .post(`/api/v1/assessments/${testAssessmentId}/attempts`)
      .set('Authorization', `Bearer ${learnerAToken}`);
    const attemptId = start.body.data.id as string;

    // Invalid (non-existent) option ID
    const badOpt = await request(app)
      .post(`/api/v1/assessments/attempts/${attemptId}/submit`)
      .set('Authorization', `Bearer ${learnerAToken}`)
      .send({ answers: [{ questionId: qMcqId, selectedOptionIds: [crypto.randomUUID()] }] });
    expect(badOpt.status).toBe(400);
    expect(badOpt.body.error.code).toBe('INVALID_OPTION_ID');

    // Cross-question option injection (supplying Q2 option ID for Q1)
    const crossOpt = await request(app)
      .post(`/api/v1/assessments/attempts/${attemptId}/submit`)
      .set('Authorization', `Bearer ${learnerAToken}`)
      .send({ answers: [{ questionId: qMcqId, selectedOptionIds: [multiCorrectIds[0]] }] });
    expect(crossOpt.status).toBe(400);
    expect(crossOpt.body.error.code).toBe('INVALID_OPTION_ID');

    // Multiple selections on MCQ
    const multiOnMcq = await request(app)
      .post(`/api/v1/assessments/attempts/${attemptId}/submit`)
      .set('Authorization', `Bearer ${learnerAToken}`)
      .send({ answers: [{ questionId: qMcqId, selectedOptionIds: [mcqCorrectId, mcqWrongId] }] });
    expect(multiOnMcq.status).toBe(400);
    expect(multiOnMcq.body.error.code).toBe('INVALID_ANSWER_SELECTION');

    // Multiple selections on TRUE_FALSE
    const multiOnTf = await request(app)
      .post(`/api/v1/assessments/attempts/${attemptId}/submit`)
      .set('Authorization', `Bearer ${learnerAToken}`)
      .send({ answers: [{ questionId: qTfId, selectedOptionIds: [tfCorrectId, tfWrongId] }] });
    expect(multiOnTf.status).toBe(400);
    expect(multiOnTf.body.error.code).toBe('INVALID_ANSWER_SELECTION');

    // Attempt remains IN_PROGRESS after rejected malformed payloads and can still be validly submitted
    const valid = await request(app)
      .post(`/api/v1/assessments/attempts/${attemptId}/submit`)
      .set('Authorization', `Bearer ${learnerAToken}`)
      .send({ answers: [{ questionId: qMcqId, selectedOptionIds: [mcqCorrectId] }] });
    expect(valid.status).toBe(200);
  });

  it('7. Concurrent submissions: exactly one succeeds (200), duplicate returns 409, and only 1 Grade + 1 LearningActivity are created', async () => {
    const start = await request(app)
      .post(`/api/v1/assessments/${testAssessmentId}/attempts`)
      .set('Authorization', `Bearer ${learnerBToken}`);
    const attemptId = start.body.data.id as string;

    const gradesBefore = await prisma.grade.count({ where: { userId: learnerBId, sourceId: testAssessmentId } });
    const activitiesBefore = await prisma.learningActivity.count({
      where: { userId: learnerBId, activityType: 'ASSESSMENT_SUBMITTED' },
    });

    const [r1, r2] = await Promise.all([
      request(app)
        .post(`/api/v1/assessments/attempts/${attemptId}/submit`)
        .set('Authorization', `Bearer ${learnerBToken}`)
        .send({ answers: [{ questionId: qMcqId, selectedOptionIds: [mcqCorrectId] }] }),
      request(app)
        .post(`/api/v1/assessments/attempts/${attemptId}/submit`)
        .set('Authorization', `Bearer ${learnerBToken}`)
        .send({ answers: [{ questionId: qMcqId, selectedOptionIds: [mcqCorrectId] }] }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const gradesAfter = await prisma.grade.count({ where: { userId: learnerBId, sourceId: testAssessmentId } });
    const activitiesAfter = await prisma.learningActivity.count({
      where: { userId: learnerBId, activityType: 'ASSESSMENT_SUBMITTED' },
    });
    expect(gradesAfter - gradesBefore).toBe(1);
    expect(activitiesAfter - activitiesBefore).toBe(1);
  });

  it('8. Expired attempt submission is rejected (400 ATTEMPT_EXPIRED), persisted as EXPIRED, and creates 0 Grade records', async () => {
    const start = await request(app)
      .post(`/api/v1/assessments/${testAssessmentId}/attempts`)
      .set('Authorization', `Bearer ${learnerBToken}`);
    const expId = start.body.data.id as string;

    // Backdate expiresAt beyond the 5-second grace period
    await prisma.assessmentAttempt.update({
      where: { id: expId },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    const gradesBefore = await prisma.grade.count({ where: { userId: learnerBId, sourceId: testAssessmentId } });
    const submitExp = await request(app)
      .post(`/api/v1/assessments/attempts/${expId}/submit`)
      .set('Authorization', `Bearer ${learnerBToken}`)
      .send({ answers: [{ questionId: qMcqId, selectedOptionIds: [mcqCorrectId] }] });
    expect(submitExp.status).toBe(400);
    expect(submitExp.body.error.code).toBe('ATTEMPT_EXPIRED');

    const persisted = await prisma.assessmentAttempt.findUniqueOrThrow({ where: { id: expId } });
    expect(persisted.status).toBe('EXPIRED');
    expect(persisted.score).toBeNull();

    const gradesAfter = await prisma.grade.count({ where: { userId: learnerBId, sourceId: testAssessmentId } });
    expect(gradesAfter).toBe(gradesBefore);
  });

  it('9. Active attempt recovery & expired IN_PROGRESS transition on startAttempt', async () => {
    // Active attempt recovery: calling startAttempt twice returns the exact same IN_PROGRESS attempt
    const first = await request(app)
      .post(`/api/v1/assessments/${testAssessmentId}/attempts`)
      .set('Authorization', `Bearer ${learnerBToken}`);
    const second = await request(app)
      .post(`/api/v1/assessments/${testAssessmentId}/attempts`)
      .set('Authorization', `Bearer ${learnerBToken}`);
    expect(first.body.data.id).toBe(second.body.data.id);

    // Expire that IN_PROGRESS attempt and call startAttempt again -> old transitions to EXPIRED, new attempt created
    await prisma.assessmentAttempt.update({
      where: { id: first.body.data.id },
      data: { expiresAt: new Date(Date.now() - 10_000) },
    });

    const third = await request(app)
      .post(`/api/v1/assessments/${testAssessmentId}/attempts`)
      .set('Authorization', `Bearer ${learnerBToken}`);
    expect(third.status).toBe(201);
    expect(third.body.data.id).not.toBe(first.body.data.id);

    const oldAttempt = await prisma.assessmentAttempt.findUniqueOrThrow({ where: { id: first.body.data.id } });
    expect(oldAttempt.status).toBe('EXPIRED');

    // Cross-learner hijack check on third attempt
    const hijack = await request(app)
      .post(`/api/v1/assessments/attempts/${third.body.data.id}/submit`)
      .set('Authorization', `Bearer ${learnerAToken}`)
      .send({ answers: [] });
    expect(hijack.status).toBe(403);

    // Cleanly submit third attempt
    const close = await request(app)
      .post(`/api/v1/assessments/attempts/${third.body.data.id}/submit`)
      .set('Authorization', `Bearer ${learnerBToken}`)
      .send({ answers: [] });
    expect(close.status).toBe(200);
  });

  it('10. Attempt limit enforcement cannot be bypassed via direct API calls', async () => {
    const limited = await prisma.assessment.create({
      data: {
        courseId,
        title: `QA Audit Limited ${Date.now()}`,
        status: 'PUBLISHED',
        timeLimitMinutes: 10,
        maxAttempts: 2,
        passingScorePercent: 70,
        questions: {
          create: [
            {
              prompt: 'Limit Q1',
              type: 'TRUE_FALSE',
              points: 10,
              orderIndex: 0,
              options: { create: [{ text: 'True', isCorrect: true, orderIndex: 0 }, { text: 'False', isCorrect: false, orderIndex: 1 }] },
            },
          ],
        },
      },
    });
    try {
      for (let i = 1; i <= 2; i++) {
        const s = await request(app).post(`/api/v1/assessments/${limited.id}/attempts`).set('Authorization', `Bearer ${learnerBToken}`);
        expect(s.status).toBe(201);
        const sub = await request(app)
          .post(`/api/v1/assessments/attempts/${s.body.data.id}/submit`)
          .set('Authorization', `Bearer ${learnerBToken}`)
          .send({ answers: [] });
        expect(sub.status).toBe(200);
      }
      const third = await request(app).post(`/api/v1/assessments/${limited.id}/attempts`).set('Authorization', `Bearer ${learnerBToken}`);
      expect(third.status).toBe(403);
      expect(third.body.error.code).toBe('ATTEMPT_LIMIT_REACHED');
    } finally {
      await prisma.grade.deleteMany({ where: { sourceId: limited.id } });
      await prisma.assessment.delete({ where: { id: limited.id } });
    }
  });
});
