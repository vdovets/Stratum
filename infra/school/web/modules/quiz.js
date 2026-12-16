/**
 * Проверка урока: собирает ответы, считает процент, показывает оценку,
 * сохраняет прогресс и тетрадь ошибок (через SchoolProgress).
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

  function renderFeedback(container, data, chosen, correctKeys) {
    container.innerHTML = '';
    data.quiz.forEach(function (question) {
      var item = document.createElement('li');
      var isCorrect = chosen[question.id] === question.answer;
      var mark = document.createElement('span');
      mark.className = isCorrect ? 'good' : 'wrong';
      mark.textContent = isCorrect ? '✓ ' : '✗ ';
      item.appendChild(mark);
      var text = document.createElement('span');
      var chosenIndex = chosen[question.id];
      var chosenText = chosenIndex === undefined || !question.options[chosenIndex]
        ? 'нет ответа'
        : question.options[chosenIndex];
      text.textContent = question.question + ' — выбран ответ: «' + chosenText + '». ' + question.explain;
      item.appendChild(text);
      container.appendChild(item);
    });
  }

  function initQuiz(form) {
    var data = readJson('quiz-data');
    if (!data || !Array.isArray(data.quiz)) return;
    var lessonId = form.getAttribute('data-lesson-id') || data.id;
    var result = form.querySelector('[data-result]');
    var submit = form.querySelector('button[type="submit"]');
    var retry = form.querySelector('[data-retry]');

    function collect() {
      var chosen = {};
      data.quiz.forEach(function (question) {
        var checked = form.querySelector('input[name="' + question.id + '"]:checked');
        if (checked) chosen[question.id] = Number(checked.value);
      });
      return chosen;
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var chosen = collect();
      var unanswered = data.quiz.filter(function (question) {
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
      data.quiz.forEach(function (question) {
        var chosenIndex = chosen[question.id];
        var key = lessonId + ':' + question.id;
        if (chosenIndex === question.answer) {
          correct += 1;
          correctKeys.push(key);
        } else {
          wrongItems.push({
            key: key,
            lessonId: lessonId,
            question: question.question,
            chosen: question.options[chosenIndex],
            answer: question.answer,
            correctText: question.options[question.answer],
            explain: question.explain
          });
        }
      });
      var percent = Math.round((correct / data.quiz.length) * 100);
      var saved = window.SchoolProgress.recordLesson(lessonId, percent, wrongItems, correctKeys);
      var grade = saved.grade;

      result.hidden = false;
      result.className = 'quiz-result ' + (grade.passed ? 'ok' : 'fail');
      result.innerHTML = '';
      var title = document.createElement('div');
      title.className = 'grade';
      title.textContent = 'Оценка ' + grade.grade + ' — ' + grade.label + ' · ' + percent + '%';
      result.appendChild(title);
      var summary = document.createElement('p');
      var lessonState = saved.state.lessons[lessonId];
      var bestPercent = lessonState && typeof lessonState.best === 'number' ? lessonState.best : percent;
      var summaryText = grade.passed
        ? 'Верно ' + correct + ' из ' + data.quiz.length + '. Урок засчитан, можно идти дальше.'
        : (lessonState && lessonState.passed
          ? 'Верно ' + correct + ' из ' + data.quiz.length + '. Урок уже засчитан ранее (лучший ' + bestPercent + '%), попытка не улучшила результат.'
          : 'Верно ' + correct + ' из ' + data.quiz.length + '. Нужно 60% — повтори урок и попробуй ещё раз.');
      summary.textContent = summaryText;
      result.appendChild(summary);
      var list = document.createElement('ul');
      list.className = 'feedback';
      renderFeedback(list, data, chosen, correctKeys);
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

  window.SchoolQuiz = { init: initQuiz, readJson: readJson };
})();
