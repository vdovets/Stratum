/**
 * Общий запуск страниц школы: прогресс на главной, экспорт/импорт,
 * привязка quiz/exam, service worker.
 */
(function () {
  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function el(tag, text, className) {
    var node = document.createElement(tag);
    if (text !== undefined && text !== null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function initFolds() {
    var nodes = document.querySelectorAll('details[data-persist]');
    if (!nodes.length) return;
    var prefix = 'stratum-school-fold-v1:';
    Array.prototype.forEach.call(nodes, function (node) {
      var key = prefix + node.getAttribute('data-persist');
      try {
        var saved = window.localStorage.getItem(key);
        if (saved === '1') node.open = true;
        else if (saved === '0') node.open = false;
      } catch (error) {
        // localStorage может быть недоступен — просто не запоминаем состояние.
      }
      node.addEventListener('toggle', function () {
        try { window.localStorage.setItem(key, node.open ? '1' : '0'); } catch (error) { /* без сохранения */ }
      });
    });
  }

  function findNextLesson(state, school) {
    var blocks = school.blocks || [];
    for (var b = 0; b < blocks.length; b++) {
      var block = blocks[b];
      for (var l = 0; l < (block.lessons || []).length; l++) {
        var lesson = block.lessons[l];
        var done = state.lessons[lesson.id] && state.lessons[lesson.id].passed;
        if (!done) return { href: lesson.href, title: lesson.title };
      }
      var examDone = state.exams[block.exam.id] && state.exams[block.exam.id].passed;
      if (!examDone && block.exam && block.exam.href) {
        return { href: block.exam.href, title: block.exam.title };
      }
    }
    return null;
  }

  function renderIndex() {
    var summary = $('#progress-summary');
    if (!summary || !window.SchoolProgress || !window.SCHOOL) return;
    var school = window.SCHOOL;
    var state = window.SchoolProgress.load();
    var totalLessons = 0;
    var passedLessons = 0;
    (school.blocks || []).forEach(function (block) {
      (block.lessons || []).forEach(function (lesson) {
        totalLessons += 1;
        if (state.lessons[lesson.id] && state.lessons[lesson.id].passed) passedLessons += 1;
      });
    });
    var level = window.SchoolProgress.levelOf(state, school.totalBlocks || (school.blocks || []).length || 6);

    summary.innerHTML = '';
    var pct = totalLessons ? Math.round((passedLessons / totalLessons) * 100) : 0;
    var bar = el('div', null, 'progress-bar');
    var fill = el('span');
    fill.style.width = pct + '%';
    bar.appendChild(fill);
    summary.appendChild(bar);
    summary.appendChild(el('p', 'Уровень: ' + level.n + ' — ' + level.title, 'meta'));
    summary.appendChild(el('p', 'Пройдено уроков: ' + passedLessons + ' из ' + totalLessons + ' (' + pct + '%).', 'meta'));

    var next = findNextLesson(state, school);
    var continueLink = $('#continue-link');
    if (continueLink) {
      if (next) {
        continueLink.href = next.href;
        continueLink.textContent = 'Продолжить: ' + next.title;
      } else {
        continueLink.href = 'program.html';
        continueLink.textContent = 'Программа обучения';
      }
    }

    var details = $('#progress-details');
    if (details) {
      details.innerHTML = '';
      var list = el('ul', null, 'checklist');
      (school.blocks || []).forEach(function (block) {
        (block.lessons || []).forEach(function (lesson) {
          var info = state.lessons[lesson.id];
          var li = el('li');
          var title = el('a', lesson.title);
          title.href = lesson.href;
          li.appendChild(title);
          var status = el('span', info && info.passed
            ? 'оценка ' + info.grade + ' · ' + info.best + '%'
            : (info ? 'лучший ' + info.best + '%' : 'не начат'), 'meta');
          li.appendChild(status);
          list.appendChild(li);
        });
        if (block.exam) {
          var info = state.exams[block.exam.id];
          var li = el('li');
          var link = el('a', block.exam.title + ' (экзамен)');
          link.href = block.exam.href;
          li.appendChild(link);
          li.appendChild(el('span', info && info.passed
            ? 'сдан · ' + info.best + '%'
            : (info ? 'не сдан · лучший ' + info.best + '%' : 'не сдан'), 'meta'));
          list.appendChild(li);
        }
      });
      details.appendChild(list);
    }

    var badges = $('#badges');
    if (badges) {
      badges.innerHTML = '';
      (school.badges || []).forEach(function (badge) {
        var earned = Boolean(state.badges[badge.id]);
        var span = el('span', (earned ? '★ ' : '☆ ') + badge.title, 'badge' + (earned ? ' earned' : ''));
        span.title = badge.text || '';
        badges.appendChild(span);
      });
    }

    var errors = $('#errors');
    if (errors) {
      errors.innerHTML = '';
      var keys = Object.keys(state.errors || {});
      if (keys.length === 0) {
        errors.appendChild(el('p', 'Тетрадь ошибок пуста — так и держать.', 'meta'));
      } else {
        var ul = el('ul', null, 'checklist');
        keys.forEach(function (key) {
          var item = state.errors[key];
          var li = el('li');
          li.appendChild(el('span', item.question));
          var when = '';
          if (item.reviewAt) {
            var due = new Date(item.reviewAt);
            when = due.getTime() <= Date.now()
              ? 'пора повторить'
              : 'повторить ' + due.toLocaleDateString('ru-RU');
          }
          var text = el('span', [item.lessonId ? 'тема: ' + item.lessonId : '', when].filter(Boolean).join(' · '), 'meta');
          li.appendChild(text);
          ul.appendChild(li);
        });
        errors.appendChild(ul);
      }
    }

    var exportBtn = $('#export-progress');
    if (exportBtn) {
      exportBtn.addEventListener('click', function () {
        var blob = new Blob([window.SchoolProgress.exportJson()], { type: 'application/json' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'school-progress.json';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      });
    }

    var importInput = $('#import-progress');
    if (importInput) {
      importInput.addEventListener('change', function () {
        var file = importInput.files && importInput.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function () {
          var msg = $('#import-message');
          try {
            window.SchoolProgress.importJson(String(reader.result || ''));
            if (msg) msg.textContent = 'Прогресс импортирован. Обнови страницу.';
          } catch (e) {
            if (msg) msg.textContent = 'Не получилось импортировать: ' + e.message;
          }
          importInput.value = '';
        };
        reader.readAsText(file);
      });
    }
  }

  function init() {
    var quizForm = document.querySelector('form[data-quiz]');
    if (quizForm && window.SchoolQuiz) window.SchoolQuiz.init(quizForm);
    var examForm = document.querySelector('form[data-exam]');
    if (examForm && window.SchoolExam) window.SchoolExam.init(examForm);
    initFolds();
    renderIndex();

    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      navigator.serviceWorker.register('/sw.js').catch(function () {
        // Офлайн-кэш не обязателен для работы уроков.
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
