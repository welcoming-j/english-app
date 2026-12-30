// 단어 카드 학습 및 예문 빈칸 주관식·객관식 혼합 퀴즈 화면
import {
  addWrongWord,
  inferCourseIdFromWordId,
  markDayCompleted,
  recordCourseAttempt,
  recordWordAttempt,
  removeWrongWord,
  saveProgressForCourses,
} from './storage.js';

const FALLBACK_MEANINGS = [
  '기억하다',
  '도착하다',
  '분석하다',
  '유지하다',
  '승인하다',
  '확인하다',
  '보존하다',
  '협력하다',
];

function speakWord(text, rate = 1) {
  if (!('speechSynthesis' in window) || !text) {
    return false;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-US';
  utterance.rate = rate;
  const voices = window.speechSynthesis.getVoices();
  const enUsVoice = voices.find((v) => v.lang === 'en-US');
  if (enUsVoice) {
    utterance.voice = enUsVoice;
  }
  window.speechSynthesis.speak(utterance);
  return true;
}

function renderSpeakPairHtml({ idPrefix, label, extraClass = '' }) {
  return `
    <div class="speak-pair ${extraClass}">
      <button
        type="button"
        class="icon-speak-btn"
        id="${idPrefix}-btn"
        aria-label="${label}"
        title="${label}"
      >
        🔊
      </button>
      <button
        type="button"
        class="icon-speak-btn icon-speak-slow"
        id="${idPrefix}-slow-btn"
        aria-label="${label} (0.7배 느리게)"
        title="${label} (0.7배 느리게)"
      >
        🔊 0.7x
      </button>
    </div>
  `;
}

export function stopSpeech() {
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

function shuffleArray(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildBlankSentenceHtml(example, answer) {
  if (!example || !answer) {
    return escapeHtml(example || '');
  }
  const index = example.indexOf(answer);
  if (index === -1) {
    return escapeHtml(example);
  }
  const before = escapeHtml(example.slice(0, index));
  const after = escapeHtml(example.slice(index + answer.length));
  return `${before}<span class="blank-slot" aria-label="빈칸">________</span>${after}`;
}

function normalizeAnswer(value) {
  return String(value || '')
    .trim()
    .toLowerCase();
}

function buildChoices(currentItem, poolWords) {
  const distractors = [];
  const usedMeanings = new Set([currentItem.meaning]);

  for (const candidate of shuffleArray(poolWords || [])) {
    if (!usedMeanings.has(candidate.meaning)) {
      usedMeanings.add(candidate.meaning);
      distractors.push(candidate.meaning);
      if (distractors.length === 3) break;
    }
  }

  for (const fallback of shuffleArray(FALLBACK_MEANINGS)) {
    if (distractors.length === 3) break;
    if (!usedMeanings.has(fallback)) {
      usedMeanings.add(fallback);
      distractors.push(fallback);
    }
  }

  return shuffleArray([currentItem.meaning, ...distractors]);
}

export function renderStudyView({
  container,
  course,
  day,
  words,
  onBack,
  onSaveError,
}) {
  let currentIndex = 0;
  let isRevealed = false;
  let savedSet = false;
  const hasSpeech = 'speechSynthesis' in window;

  function render() {
    const item = words[currentIndex];
    const total = words.length;
    const isFirst = currentIndex === 0;
    const isLast = currentIndex === total - 1;

    container.innerHTML = `
      <div class="app-container">
        <div class="top-bar study-top-bar">
          <button type="button" class="back-btn" id="back-to-days">
            ← 뒤로가기
          </button>
          <span class="progress-badge" aria-label="진행 상황">
            ${currentIndex + 1}/${total}
          </span>
        </div>

        <header class="page-header study-header">
          <h1 class="page-title">${escapeHtml(course.name)} · Day ${day}</h1>
        </header>

        <section class="study-stage" aria-label="단어 학습 카드">
          <div
            class="word-card ${isRevealed ? 'is-revealed' : ''}"
            id="word-card-btn"
            role="button"
            tabindex="0"
            aria-expanded="${isRevealed}"
          >
            <div class="word-row-with-audio">
              <span class="word-text">${escapeHtml(item.word)}</span>
              ${hasSpeech ? renderSpeakPairHtml({ idPrefix: 'speak-word', label: '단어 듣기' }) : ''}
            </div>
            ${
              isRevealed
                ? `
                  <div class="word-details">
                    <p class="word-meaning">${escapeHtml(item.meaning)}</p>
                    <div class="example-row-with-audio">
                      <p class="word-example">${escapeHtml(item.example)}</p>
                      ${hasSpeech ? renderSpeakPairHtml({ idPrefix: 'speak-example', label: '문장 듣기' }) : ''}
                    </div>
                    ${
                      item.exampleKo
                        ? `<p class="word-example-ko">${escapeHtml(item.exampleKo)}</p>`
                        : ''
                    }
                  </div>
                `
                : `<span class="word-hint">카드를 누르면 뜻과 예문이 표시됩니다</span>`
            }
          </div>

          <div class="study-controls">
            <div class="nav-buttons">
              <button
                type="button"
                class="nav-btn"
                id="prev-btn"
                ${isFirst ? 'disabled' : ''}
              >
                ← 이전
              </button>
              <button
                type="button"
                class="nav-btn nav-btn-primary"
                id="next-btn"
                ${isLast ? 'disabled' : ''}
              >
                다음 →
              </button>
            </div>
          </div>
        </section>
      </div>
    `;

    document.getElementById('back-to-days').addEventListener('click', () => {
      stopSpeech();
      onBack();
    });

    const cardEl = document.getElementById('word-card-btn');
    cardEl.addEventListener('click', (event) => {
      if (event.target.closest('.icon-speak-btn')) return;
      isRevealed = !isRevealed;
      render();
    });
    cardEl.addEventListener('keydown', (event) => {
      if (event.target !== cardEl) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        isRevealed = !isRevealed;
        render();
      }
    });

    if (hasSpeech) {
      const speakWordBtn = document.getElementById('speak-word-btn');
      const speakWordSlowBtn = document.getElementById('speak-word-slow-btn');
      if (speakWordBtn) {
        speakWordBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          speakWord(item.word, 1);
        });
      }
      if (speakWordSlowBtn) {
        speakWordSlowBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          speakWord(item.word, 0.7);
        });
      }

      const speakExBtn = document.getElementById('speak-example-btn');
      const speakExSlowBtn = document.getElementById('speak-example-slow-btn');
      if (speakExBtn) {
        speakExBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          speakWord(item.example, 1);
        });
      }
      if (speakExSlowBtn) {
        speakExSlowBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          speakWord(item.example, 0.7);
        });
      }
    }

    document.getElementById('prev-btn').addEventListener('click', () => {
      if (currentIndex > 0) {
        stopSpeech();
        currentIndex -= 1;
        isRevealed = false;
        render();
      }
    });

    document.getElementById('next-btn').addEventListener('click', () => {
      if (currentIndex < total - 1) {
        stopSpeech();
        currentIndex += 1;
        isRevealed = false;
        render();
        if (currentIndex === total - 1 && !savedSet) {
          savedSet = true;
          markDayCompleted(course.id, day);
          saveProgressForCourses([course.id]).catch(() => {
            if (onSaveError) {
              onSaveError(
                '클라우드 저장에 실패했습니다. 기기(로컬)에는 저장되었습니다.'
              );
            }
          });
        }
      }
    });
  }

  render();
}

export function renderQuizView({
  container,
  title,
  course,
  day,
  words,
  poolWords = [],
  mixChoiceReview = false,
  isReview = false,
  onBack,
  onSaveError,
}) {
  const quizItems = shuffleArray(words);
  const hasSpeech = 'speechSynthesis' in window;
  let currentIndex = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let attempts = 0;
  let hintStep = 0;
  let usedAudioHint = false;
  let questionStatus = 'playing'; // 'playing' | 'correct' | 'wrong'

  function renderResult() {
    stopSpeech();
    const total = quizItems.length;
    const summaryText = isReview
      ? `맞힌 단어 ${correctCount}개는 복습 목록에서 제거되었습니다.`
      : wrongCount > 0
        ? `틀린 단어 ${wrongCount}개가 '틀린 단어 복습'에 저장되었습니다.`
        : '모든 단어를 정확히 맞혔습니다!';

    if (!isReview && course?.id && typeof day === 'number') {
      markDayCompleted(course.id, day);
    }

    const affectedCourseIds = [
      ...new Set(
        quizItems
          .map(
            (item) =>
              item.courseId ||
              inferCourseIdFromWordId(item.id) ||
              (course?.id !== 'review' ? course?.id : null)
          )
          .filter(Boolean)
      ),
    ];

    saveProgressForCourses(affectedCourseIds).catch(() => {
      if (onSaveError) {
        onSaveError(
          '클라우드 저장에 실패했습니다. 기기(로컬)에는 저장되었으니 네트워크 확인 후 다시 시도해 주세요.'
        );
      }
    });

    container.innerHTML = `
      <div class="app-container">
        <div class="top-bar">
          <button type="button" class="back-btn" id="quiz-back-btn">
            ← 뒤로가기
          </button>
        </div>

        <section class="quiz-result-card" aria-label="퀴즈 결과">
          <h1 class="page-title">${escapeHtml(title)} 완료</h1>
          <p class="quiz-score">${total}문제 중 ${correctCount}문제 정답</p>
          <p class="page-subtitle">${summaryText}</p>

          <div class="nav-buttons quiz-result-actions">
            <button type="button" class="nav-btn" id="quiz-retry-btn">
              다시 풀기
            </button>
            <button type="button" class="nav-btn nav-btn-primary" id="quiz-done-btn">
              돌아가기
            </button>
          </div>
        </section>
      </div>
    `;

    document.getElementById('quiz-back-btn').addEventListener('click', onBack);
    document.getElementById('quiz-done-btn').addEventListener('click', onBack);
    document.getElementById('quiz-retry-btn').addEventListener('click', () => {
      renderQuizView({
        container,
        title,
        course,
        day,
        words,
        poolWords,
        mixChoiceReview,
        isReview,
        onBack,
        onSaveError,
      });
    });
  }

  function buildHintHtml(item, target) {
    if (hintStep === 0) return '';
    const lines = [];
    if (hintStep >= 1) {
      lines.push(`<li><strong>① 뜻:</strong> ${escapeHtml(item.meaning)}</li>`);
    }
    if (hintStep >= 2) {
      lines.push(
        `<li><strong>② 첫 글자·글자 수:</strong> ${escapeHtml(target.charAt(0))} (${target.length}글자)</li>`
      );
    }
    if (hintStep >= 3) {
      const halfLen = Math.max(1, Math.ceil(target.length / 2));
      const revealed = target.slice(0, halfLen);
      const masked = '_'.repeat(Math.max(0, target.length - halfLen));
      lines.push(
        `<li><strong>③ 앞 절반:</strong> <span class="hint-mono">${escapeHtml(revealed)}${masked}</span></li>`
      );
    }
    return `<ul class="hint-list">${lines.join('')}</ul>`;
  }

  function updateHintSection(item, target) {
    const hintBtn = document.getElementById('quiz-hint-btn');
    const hintBox = document.getElementById('quiz-hint-box');
    if (!hintBtn || !hintBox) return;

    hintBtn.textContent =
      hintStep < 3
        ? `힌트 보기 (${hintStep}/3)`
        : '힌트 모두 공개 (3/3)';
    hintBtn.disabled = hintStep >= 3;
    hintBox.innerHTML = buildHintHtml(item, target);
    hintBox.hidden = hintStep === 0;
  }

  function goToNext() {
    stopSpeech();
    if (currentIndex < quizItems.length - 1) {
      currentIndex += 1;
      attempts = 0;
      hintStep = 0;
      usedAudioHint = false;
      questionStatus = 'playing';
      renderQuestion();
    } else {
      renderResult();
    }
  }

  function renderChoiceQuestion(item) {
    const targetCourseId =
      item.courseId ||
      inferCourseIdFromWordId(item.id) ||
      (course?.id !== 'review' ? course?.id : null);
    const targetCourseName = item.courseName || course?.name || '';
    const choices = buildChoices(item, poolWords);
    let selectedMeaning = null;

    function drawChoice() {
      const isAnswered = selectedMeaning !== null;
      const isCorrect = selectedMeaning === item.meaning;

      const choicesHtml = choices
        .map((choice, idx) => {
          let stateClass = '';
          if (isAnswered) {
            if (choice === item.meaning) stateClass = 'is-correct';
            else if (choice === selectedMeaning) stateClass = 'is-wrong';
          }
          return `
            <button
              type="button"
              class="quiz-option ${stateClass}"
              data-choice-index="${idx}"
              ${isAnswered ? 'disabled' : ''}
            >
              ${escapeHtml(choice)}
            </button>
          `;
        })
        .join('');

      container.innerHTML = `
        <div class="app-container quiz-app-container">
          <div class="top-bar quiz-top-bar">
            <button type="button" class="back-btn" id="quiz-back-btn">
              ← 뒤로가기
            </button>
            <span class="quiz-title-inline">${escapeHtml(title)} · 복습</span>
            <span class="progress-badge" aria-label="진행 상황">
              ${currentIndex + 1}/${quizItems.length}
            </span>
          </div>

          <section class="quiz-stage" aria-label="객관식 복습 문제">
            <div class="quiz-prompt-card">
              <div class="word-row-with-audio">
                <span class="word-text">${escapeHtml(item.word)}</span>
                ${hasSpeech ? renderSpeakPairHtml({ idPrefix: 'choice-speak', label: '단어 듣기' }) : ''}
              </div>
            </div>

            <div class="quiz-options" role="group" aria-label="뜻 보기 4개">
              ${choicesHtml}
            </div>

            ${
              isAnswered
                ? `
                  <div class="quiz-feedback ${isCorrect ? 'is-correct' : 'is-wrong'}" role="status">
                    ${
                      isCorrect
                        ? '정답입니다!'
                        : `오답입니다. 정답: ${escapeHtml(item.meaning)}`
                    }
                  </div>
                  <button type="button" class="nav-btn nav-btn-primary quiz-next-btn" id="quiz-next-btn">
                    ${currentIndex < quizItems.length - 1 ? '다음 문제 →' : '결과 보기'}
                  </button>
                `
                : ''
            }
          </section>
        </div>
      `;

      document.getElementById('quiz-back-btn').addEventListener('click', () => {
        stopSpeech();
        onBack();
      });

      const speakBtn = document.getElementById('choice-speak-btn');
      const speakSlowBtn = document.getElementById('choice-speak-slow-btn');
      if (speakBtn && hasSpeech) {
        speakBtn.addEventListener('click', () => {
          speakWord(item.word, 1);
        });
      }
      if (speakSlowBtn && hasSpeech) {
        speakSlowBtn.addEventListener('click', () => {
          speakWord(item.word, 0.7);
        });
      }

      if (!isAnswered) {
        container.querySelectorAll('.quiz-option').forEach((button) => {
          button.addEventListener('click', () => {
            const idx = Number(button.dataset.choiceIndex);
            selectedMeaning = choices[idx];
            const ok = selectedMeaning === item.meaning;

            recordCourseAttempt(targetCourseId, ok);
            recordWordAttempt(item.id, { isCorrect: ok, usedHint: false });

            if (ok) {
              correctCount += 1;
              if (isReview) {
                removeWrongWord({
                  id: item.id,
                  courseId: targetCourseId,
                  word: item.word,
                });
              }
            } else {
              wrongCount += 1;
              quizItems.push(item);
              addWrongWord({
                id: item.id,
                courseId: targetCourseId,
                courseName: targetCourseName,
                word: item.word,
                meaning: item.meaning,
                example: item.example,
                exampleKo: item.exampleKo,
                answer: item.answer,
                day: item.day,
              });
            }

            drawChoice();
          });
        });
      } else {
        document.getElementById('quiz-next-btn').addEventListener('click', goToNext);
      }
    }

    drawChoice();
  }

  function renderQuestion() {
    const item = quizItems[currentIndex];
    if (mixChoiceReview && item.isReviewTarget) {
      renderChoiceQuestion(item);
      return;
    }

    const target = item.answer || item.word;
    const total = quizItems.length;
    const blankSentenceHtml = buildBlankSentenceHtml(item.example, target);

    container.innerHTML = `
      <div class="app-container quiz-app-container">
        <div class="top-bar quiz-top-bar">
          <button type="button" class="back-btn" id="quiz-back-btn">
            ← 뒤로가기
          </button>
          <span class="quiz-title-inline">${escapeHtml(title)}</span>
          <span class="progress-badge" aria-label="진행 상황">
            ${currentIndex + 1}/${total}
          </span>
        </div>

        <section class="quiz-stage" aria-label="예문 빈칸 퀴즈">
          <div class="quiz-prompt-card quiz-blank-card">
            <p class="quiz-example-en">${blankSentenceHtml}</p>
            ${
              item.exampleKo
                ? `<p class="quiz-example-ko">${escapeHtml(item.exampleKo)}</p>`
                : ''
            }
          </div>

          <form class="quiz-form" id="quiz-form" novalidate>
            <input
              type="text"
              id="quiz-input"
              class="quiz-input"
              placeholder="빈칸에 들어갈 영어 입력"
              autocomplete="off"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
              inputmode="text"
              aria-label="빈칸 정답 입력"
            />
            <button
              type="submit"
              class="nav-btn nav-btn-primary quiz-submit-btn"
              id="quiz-submit-btn"
            >
              확인
            </button>
          </form>

          <div id="quiz-listen-before" class="listen-before-row">
            ${
              hasSpeech
                ? `
                  <button type="button" class="listen-solve-btn" id="listen-solve-btn" aria-label="듣고 풀기 (문장 듣기)">
                    🔊 듣고 풀기
                  </button>
                  <button type="button" class="icon-speak-btn icon-speak-slow" id="listen-solve-slow-btn" aria-label="느리게 듣고 풀기 (0.7배)">
                    🔊 0.7x
                  </button>
                `
                : ''
            }
          </div>
          <div id="quiz-audio-hint-note" class="audio-hint-note" hidden>
            듣고 풀기를 사용해 힌트 사용으로 기록됩니다.
          </div>

          <div id="quiz-feedback-area" aria-live="polite"></div>

          <div class="hint-panel">
            <button type="button" class="hint-btn" id="quiz-hint-btn">
              힌트 보기 (0/3)
            </button>
            <div class="hint-box" id="quiz-hint-box" hidden></div>
          </div>
        </section>
      </div>
    `;

    const formEl = document.getElementById('quiz-form');
    const inputEl = document.getElementById('quiz-input');
    const submitBtn = document.getElementById('quiz-submit-btn');
    const feedbackArea = document.getElementById('quiz-feedback-area');
    const hintBtn = document.getElementById('quiz-hint-btn');
    const listenBeforeEl = document.getElementById('quiz-listen-before');
    const audioHintNoteEl = document.getElementById('quiz-audio-hint-note');

    document.getElementById('quiz-back-btn').addEventListener('click', () => {
      stopSpeech();
      onBack();
    });

    inputEl.addEventListener('focus', () => {
      inputEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });

    if (hasSpeech) {
      const listenSolveBtn = document.getElementById('listen-solve-btn');
      const listenSolveSlowBtn = document.getElementById('listen-solve-slow-btn');
      const triggerListenHint = (rate) => {
        usedAudioHint = true;
        if (audioHintNoteEl) audioHintNoteEl.hidden = false;
        speakWord(item.example, rate);
      };
      if (listenSolveBtn) {
        listenSolveBtn.addEventListener('click', () => triggerListenHint(1));
      }
      if (listenSolveSlowBtn) {
        listenSolveSlowBtn.addEventListener('click', () =>
          triggerListenHint(0.7)
        );
      }
    }

    hintBtn.addEventListener('click', () => {
      if (hintStep < 3) {
        hintStep += 1;
        updateHintSection(item, target);
      }
    });

    function showFinishedState(isCorrect) {
      inputEl.disabled = true;
      submitBtn.disabled = true;
      if (listenBeforeEl) listenBeforeEl.hidden = true;

      const feedbackClass = isCorrect ? 'is-correct' : 'is-wrong';
      const feedbackMsg = isCorrect
        ? `정답입니다! (${escapeHtml(target)})`
        : `오답입니다. 정답: ${escapeHtml(target)}`;

      feedbackArea.innerHTML = `
        <div class="quiz-feedback ${feedbackClass}" role="status">
          ${feedbackMsg}
        </div>
        ${
          hasSpeech
            ? `
              <div class="quiz-audio-after">
                <div class="audio-group">
                  <span class="audio-group-label">단어 듣기</span>
                  ${renderSpeakPairHtml({ idPrefix: 'after-word', label: '단어 듣기' })}
                </div>
                <div class="audio-group">
                  <span class="audio-group-label">문장 듣기</span>
                  ${renderSpeakPairHtml({ idPrefix: 'after-example', label: '문장 듣기' })}
                </div>
              </div>
            `
            : ''
        }
        <div class="quiz-after-actions">
          <button type="button" class="nav-btn nav-btn-primary quiz-next-btn" id="quiz-next-btn">
            ${currentIndex < quizItems.length - 1 ? '다음 문제 →' : '결과 보기'}
          </button>
        </div>
      `;

      if (hasSpeech) {
        document.getElementById('after-word-btn')?.addEventListener('click', () =>
          speakWord(target, 1)
        );
        document
          .getElementById('after-word-slow-btn')
          ?.addEventListener('click', () => speakWord(target, 0.7));
        document
          .getElementById('after-example-btn')
          ?.addEventListener('click', () => speakWord(item.example, 1));
        document
          .getElementById('after-example-slow-btn')
          ?.addEventListener('click', () => speakWord(item.example, 0.7));
      }

      document.getElementById('quiz-next-btn').addEventListener('click', goToNext);
    }

    formEl.addEventListener('submit', (event) => {
      event.preventDefault();
      if (questionStatus !== 'playing') return;

      const userValue = inputEl.value;
      if (!userValue.trim()) {
        feedbackArea.innerHTML = `
          <div class="quiz-feedback is-retry" role="status">
            답을 입력해 주세요.
          </div>
        `;
        inputEl.focus();
        return;
      }

      const targetCourseId =
        item.courseId ||
        inferCourseIdFromWordId(item.id) ||
        (course?.id !== 'review' ? course?.id : null);
      const targetCourseName = item.courseName || course?.name || '';

      if (normalizeAnswer(userValue) === normalizeAnswer(target)) {
        questionStatus = 'correct';
        correctCount += 1;
        const usedHint = hintStep > 0 || usedAudioHint;
        recordCourseAttempt(targetCourseId, !usedHint);
        recordWordAttempt(item.id, {
          isCorrect: true,
          usedHint,
        });
        if (isReview) {
          removeWrongWord({
            id: item.id,
            courseId: targetCourseId,
            word: item.word,
          });
        }
        showFinishedState(true);
        return;
      }

      attempts += 1;
      if (attempts === 1) {
        feedbackArea.innerHTML = `
          <div class="quiz-feedback is-retry" role="status">
            틀렸습니다. 한 번 더 입력해 보세요!
          </div>
        `;
        inputEl.select();
        inputEl.focus();
      } else {
        questionStatus = 'wrong';
        wrongCount += 1;
        recordCourseAttempt(targetCourseId, false);
        recordWordAttempt(item.id, {
          isCorrect: false,
          usedHint: hintStep > 0 || usedAudioHint,
        });
        quizItems.push(item);
        addWrongWord({
          id: item.id,
          courseId: targetCourseId,
          courseName: targetCourseName,
          word: item.word,
          meaning: item.meaning,
          example: item.example,
          exampleKo: item.exampleKo,
          answer: item.answer,
          day: item.day,
        });
        showFinishedState(false);
      }
    });
  }

  renderQuestion();
}
