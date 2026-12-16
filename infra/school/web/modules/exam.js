/**
 * Экзамен блока: порог сдачи из данных экзамена, бейдж за сдачу,
 * пересдача с лучшим результатом. Считает SchoolProgress.
 */
(function () {
  function readJson(id) {
    var node = document.getElementById(id);
    if (!node) return null;
    try {
      return JSON.parse(node.textContent || '');
    } catch (e) {
      return null;
    }
  }

  function initExam(form) {
    var data = readJson('exam-data');
    if (!data || !Array.isArray(data.questions)) return;
    var result = form.querySelector('[data-result]');
    var submit = form.querySelector('button[type="submit"]');
    var retry = form.querySelector('[data-retry]');

    function collect() {
      var chosen = {};
      data.questions.forEach(function (question) {
        var checked = form.querySelector('input[name="' + question.id + '"]:checked');
        if (checked) chosen[question.id] = Number(checked.value);
      });
      return chosen;
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var chosen = collect();
      var unanswered = data.questions.filter(function (question) {
        return chosen[question.id] === undefined;
      });
      if (unanswered.length > 0) {
        result.hidden = false;
        result.className = 'quiz-result fail';
        result.textContent = 'Ответь на все вопросы: осталось ' + unanswered.length + '.';
        return;
      }
      var correct = 0;
      var wrongItems = [];
      var correctKeys = [];
      data.questions.forEach(function (question) {
        var chosenIndex = chosen[question.id];
        var key = data.id + ':' + question.id;
        if (chosenIndex === question.answer) {
          correct += 1;
          correctKeys.push(key);
        } else {
          wrongItems.push({
            key: key,
            lessonId: data.id,
            question: question.question,
            chosen: question.options[chosenIndex],
            answer: question.answer,
            correctText: question.options[question.answer],
            explain: question.explain
          });
        }
      });
      var percent = Math.round((correct / data.questions.length) * 100);
      var passPercent = Number(data.passPercent || 70);
      var badgeId = data.badge && data.badge.id ? data.badge.id : null;
      var saved = window.SchoolProgress.recordExam(
        data.id,
        data.block,
        percent,
        passPercent,
        badgeId,
        wrongItems,
        correctKeys
      );
      var grade = saved.grade;
      var passed = saved.passed;

      result.hidden = false;
      result.className = 'quiz-result ' + (passed ? 'ok' : 'fail');
      result.innerHTML = '';
      var title = document.createElement('div');
      title.className = 'grade';
      title.textContent = 'Оценка ' + grade.grade + ' — ' + (passed ? grade.label : 'Пересдать') + ' · ' + percent + '%';
      result.appendChild(title);
      var summary = document.createElement('p');
      var bestPercent = saved.best;
      summary.textContent = passed
        ? 'Экзамен сдан! Верно ' + correct + ' из ' + data.questions.length + '. Порог — ' + passPercent + '%.'
        : (saved.bestPassed
          ? 'Экзамен уже сдан ранее (лучший ' + bestPercent + '%). Эта попытка: ' + percent + '%.'
          : 'Верно ' + correct + ' из ' + data.questions.length + '. Нужно ' + passPercent + '%. Повтори ошибки и пересдай.');
      result.appendChild(summary);
      if (saved.bestPassed && data.badge && data.badge.title) {
        var badge = document.createElement('p');
        badge.textContent = passed
          ? 'Бейдж получен: ' + data.badge.title + '. Прогресс сохранён в этом браузере.'
          : 'Бейдж уже получен ранее: ' + data.badge.title + '. Лучший результат сохранён.';
        result.appendChild(badge);
      }
      var list = document.createElement('ul');
      list.className = 'feedback';
      data.questions.forEach(function (question) {
        var item = document.createElement('li');
        var ok = chosen[question.id] === question.answer;
        var mark = document.createElement('span');
        mark.className = ok ? 'good' : 'wrong';
        mark.textContent = ok ? '✓ ' : '✗ ';
        item.appendChild(mark);
        var text = document.createElement('span');
        text.textContent = question.question + ' — ' + question.explain;
        item.appendChild(text);
        list.appendChild(item);
      });
      result.appendChild(list);
      if (retry) retry.hidden = false;
      if (submit) submit.disabled = true;
    });

    if (retry) {
      retry.addEventListener('click', function () {
        form.reset();
        result.hidden = true;
        if (submit) submit.disabled = false;
        retry.hidden = true;
      });
    }
  }

  window.SchoolExam = { init: initExam };
})();
