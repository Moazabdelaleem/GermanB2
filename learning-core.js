/* Pure learning-domain logic. No DOM, provider SDK, or learner data access. */
(() => {
  const normalize = value => String(value ?? '')
    .normalize('NFC')
    .toLocaleLowerCase('de-DE')
    .trim()
    .replace(/[.,!?;:()[\]{}“”„"']/g, '')
    .replace(/\s+/g, ' ');

  function gradeQuestion(question, submitted) {
    if (question?.ambiguous || question?.verificationStatus === 'awaiting-review') {
      return { status: 'needs-review', correct: null, explanation: question.explanation || 'This item needs content review.' };
    }
    if (!question || question.answer === undefined || !question.explanation) {
      return { status: 'needs-review', correct: null, explanation: 'This item is missing a verified answer or explanation.' };
    }
    if (question.type === 'mcq' || question.type === 'tf') {
      const correct = submitted === question.answer;
      return { status: correct ? 'correct' : 'incorrect', correct, explanation: question.explanation };
    }
    const accepted = question.acceptedAnswers ?? (Array.isArray(question.answer) ? question.answer : [question.answer]);
    if (!Array.isArray(accepted) || accepted.length === 0) {
      return { status: 'needs-review', correct: null, explanation: 'No accepted response is configured.' };
    }
    const value = normalize(submitted);
    const correct = !!value && accepted.some(answer => normalize(answer) === value);
    return { status: correct ? 'correct' : 'incorrect', correct, explanation: question.explanation };
  }

  function practiceAccuracy(attempts, skill) {
    const rows = (attempts || []).filter(a => a.skill === skill && a.correct !== null && a.correct !== undefined);
    if (!rows.length) return { attempted: 0, correct: 0, accuracy: null };
    const correct = rows.filter(a => a.correct).length;
    return { attempted: rows.length, correct, accuracy: Math.round(correct / rows.length * 100) };
  }

  function recommendNext({ lessons = [], progress = {}, mistakes = [], attempts = [] } = {}) {
    const open = lessons.filter(l => l.status === 'published' && progress[l.id]?.status !== 'completed');
    const canStart = l => (l.prerequisites || []).every(id => progress[id]?.status === 'completed');
    const repeated = [...mistakes]
      .filter(m => m.status !== 'mastered' && m.lessonId && lessons.some(l => l.id === m.lessonId && l.status === 'published'))
      .sort((a, b) => (b.count || 1) - (a.count || 1))[0];
    if (repeated) return { type: 'remediation', lesson: lessons.find(l => l.id === repeated.lessonId), reason: 'Prioritize a recurring saved mistake.' };
    const failed = [...attempts].reverse().find(a => a.correct === false && a.lessonId && lessons.some(l => l.id === a.lessonId && l.status === 'published') && !mistakes.some(m => m.questionId === a.questionId && m.status === 'mastered'));
    if (failed) return { type: 'remediation', lesson: lessons.find(l => l.id === failed.lessonId), reason: 'Review a lesson with a recent incorrect attempt.' };
    const next = open.find(canStart);
    if (next) return { type: 'curriculum', lesson: next, reason: 'Next available lesson in the prerequisite sequence.' };
    return { type: 'complete', lesson: null, reason: 'No published, prerequisite-ready lesson remains.' };
  }

  function makeAttempt({ question, learnerAnswer, result, lessonId, durationMs = null, now = new Date() }) {
    const id = globalThis.crypto?.randomUUID?.() || `attempt-${now.getTime()}-${Math.random().toString(36).slice(2)}`;
    return {
      clientAttemptId: id,
      questionId: question?.id || null,
      lessonId: lessonId || question?.lessonId || null,
      skill: question?.skill || null,
      topic: question?.topic || null,
      learnerAnswer: learnerAnswer ?? null,
      correct: result?.correct ?? null,
      status: result?.status || 'needs-review',
      durationMs,
      occurredAt: now.toISOString()
    };
  }

  window.HUB_LEARNING_CORE = Object.freeze({ normalize, gradeQuestion, practiceAccuracy, recommendNext, makeAttempt });
})();
