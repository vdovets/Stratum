/**
 * Прогресс школы: localStorage + оценки + бейджи + экспорт/импорт.
 * Без сервера и без ИИ: всё считается в браузере.
 */
(function () {
  var KEY = 'stratum-school-progress-v1';

  function nowIso() {
    return new Date().toISOString();
  }

  function emptyState() {
    return { version: 1, lessons: {}, exams: {}, badges: {}, errors: {}, updatedAt: null };
  }

  function normalize(raw) {
    var state = emptyState();
    if (!raw || typeof raw !== 'object') return state;
    state.lessons = raw.lessons && typeof raw.lessons === 'object' ? raw.lessons : {};
    state.exams = raw.exams && typeof raw.exams === 'object' ? raw.exams : {};
    state.badges = raw.badges && typeof raw.badges === 'object' ? raw.badges : {};
    state.errors = raw.errors && typeof raw.errors === 'object' ? raw.errors : {};
    state.updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : null;
    return state;
  }

  function load() {
    try {
      var raw = window.localStorage.getItem(KEY);
      return raw ? normalize(JSON.parse(raw)) : emptyState();
    } catch (e) {
      return emptyState();
    }
  }

  function save(state) {
    state.updatedAt = nowIso();
    try {
      window.localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      // Приватный режим или переполненное хранилище — страница всё равно покажет результат.
    }
    return state;
  }

  /** Оценка урока: порог зачёта 60%. */
  function gradeOfLesson(percent) {
    if (percent >= 90) return { grade: 5, label: 'Отлично', passed: true };
    if (percent >= 75) return { grade: 4, label: 'Хорошо', passed: true };
    if (percent >= 60) return { grade: 3, label: 'Зачёт', passed: true };
    return { grade: 2, label: 'Повторить', passed: false };
  }

  /** Оценка экзамена: порог сдачи 70% (строже урока). */
  function gradeOfExam(percent) {
    if (percent >= 90) return { grade: 5, label: 'Отлично', passed: true };
    if (percent >= 75) return { grade: 4, label: 'Хорошо', passed: true };
    if (percent >= 70) return { grade: 3, label: 'Зачёт', passed: true };
    return { grade: 2, label: 'Пересдать', passed: false };
  }

  function applyAnswers(state, wrong, correct) {
    var at = nowIso();
    (wrong || []).forEach(function (item) {
      var previous = state.errors[item.key];
      var intervals = [1, 3, 7];
      var stage = previous ? Math.min((previous.stage || 0) + 1, intervals.length - 1) : 0;
      state.errors[item.key] = {
        key: item.key,
        lessonId: item.lessonId || null,
        question: item.question,
        chosen: item.chosen,
        answer: item.answer,
        correctText: item.correctText,
        explain: item.explain,
        at: at,
        stage: stage,
        reviewAt: new Date(Date.now() + intervals[stage] * 24 * 60 * 60 * 1000).toISOString()
      };
    });
    (correct || []).forEach(function (key) {
      delete state.errors[key];
    });
  }

  function recordLesson(lessonId, percent, wrong, correct) {
    var state = load();
    var prev = state.lessons[lessonId] || { attempts: 0, best: 0 };
    var gradeAttempt = gradeOfLesson(percent);
    var best = Math.max(prev.best || 0, percent);
    var bestGrade = gradeOfLesson(best);
    var at = nowIso();
    state.lessons[lessonId] = {
      attempts: (prev.attempts || 0) + 1,
      best: best,
      grade: bestGrade.grade,
      label: bestGrade.label,
      passed: bestGrade.passed,
      last: percent,
      updated: at
    };
    applyAnswers(state, wrong, correct);
    if (bestGrade.passed && !state.badges['first-lesson']) {
      state.badges['first-lesson'] = { at: at };
    }
    save(state);
    return { state: state, grade: gradeAttempt, bestGrade: bestGrade, percent: percent };
  }

  function recordExam(examId, blockId, percent, passPercent, badgeId, wrong, correct) {
    var state = load();
    var prev = state.exams[examId] || { attempts: 0, best: 0 };
    var gradeAttempt = gradeOfExam(percent);
    var best = Math.max(prev.best || 0, percent);
    var bestGrade = gradeOfExam(best);
    var passed = best >= passPercent;
    var attemptPassed = percent >= passPercent;
    var at = nowIso();
    state.exams[examId] = {
      blockId: blockId,
      attempts: (prev.attempts || 0) + 1,
      best: best,
      grade: bestGrade.grade,
      label: passed ? bestGrade.label : 'Пересдать',
      passed: passed,
      last: percent,
      passPercent: passPercent,
      updated: at
    };
    applyAnswers(state, wrong, correct);
    if (passed && badgeId) state.badges[badgeId] = { at: at };
    save(state);
    return {
      state: state,
      grade: gradeAttempt,
      bestGrade: bestGrade,
      passed: attemptPassed,
      bestPassed: passed,
      best: best,
      percent: percent
    };
  }

  /** Уровень по числу сданных экзаменов блоков. */
  function levelOf(state, totalBlocks) {
    var passed = 0;
    Object.keys(state.exams || {}).forEach(function (id) {
      if (state.exams[id] && state.exams[id].passed) passed += 1;
    });
    var total = totalBlocks || 6;
    if (passed >= total && state.finalExamPassed) return { n: 4, title: 'Наставник' };
    if (passed >= 5) return { n: 3, title: 'Инженер' };
    if (passed >= 3) return { n: 2, title: 'Практик' };
    if (passed >= 1) return { n: 1, title: 'Ученик' };
    return { n: 0, title: 'Новичок' };
  }

  function exportJson() {
    return JSON.stringify(load(), null, 2);
  }

  function importJson(text) {
    var parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) {
      throw new Error('Это не файл прогресса Школы ИТ (нужна версия 1)');
    }
    var state = normalize(parsed);
    save(state);
    return state;
  }

  window.SchoolProgress = {
    KEY: KEY,
    load: load,
    save: save,
    emptyState: emptyState,
    gradeOfLesson: gradeOfLesson,
    gradeOfExam: gradeOfExam,
    recordLesson: recordLesson,
    recordExam: recordExam,
    levelOf: levelOf,
    exportJson: exportJson,
    importJson: importJson
  };
})();
