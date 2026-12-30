// 단어 카드 학습 및 4지선다 뜻 퀴즈 화면
import { addWrongWord, removeWrongWord } from './storage.js';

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

function speakWord(text) {
  if (!('speechSynthesis' in window)) {
    return false;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-US';
  window.speechSynthesis.speak(utterance);
  return true;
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

function buildChoices(currentItem, poolWords) {
  const distractors = [];
  const usedMeanings = new Set([currentItem.meaning]);

  for (const candidate of shuffleArray(poolWords)) {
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

export function renderStudyView({ container, course, day, words, onBack }) {
  let currentIndex = 0;
  let isRevealed = false;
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
          <h1 class="page-title">${course.name} · Day ${day}</h1>
        </header>

        <section class="study-stage" aria-label="단어 학습 카드">
          <button
            type="button"
            class="word-card ${isRevealed ? 'is-revealed' : ''}"
            id="word-card-btn"
            aria-expanded="${isRevealed}"
          >
            <span class="word-text">${item.word}</span>
            ${
              isRevealed
                ? `
                  <div class="word-details">
                    <p class="word-meaning">${item.meaning}</p>
                    <p class="word-example">${item.example}</p>
                  </div>
                `
                : `<span class="word-hint">카드를 누르면 뜻과 예문이 표시됩니다</span>`
            }
          </button>

          <div class="study-controls">
            <button
              type="button"
              class="tts-btn"
              id="speak-btn"
              ${hasSpeech ? '' : 'disabled'}
            >
              ${hasSpeech ? '발음 듣기 (미국 영어)' : '이 브라우저는 발음 듣기를 지원하지 않습니다'}
            </button>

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

    document.getElementById('word-card-btn').addEventListener('click', () => {
      isRevealed = !isRevealed;
      render();
    });

    const speakBtn = document.getElementById('speak-btn');
    if (hasSpeech && speakBtn) {
      speakBtn.addEventListener('click', () => {
        speakWord(item.word);
      });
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
      }
    });
  }

  render();
}

export function renderQuizView({
  container,
  title,
  course,
  words,
  poolWords,
  isReview = false,
  onBack,
}) {
  const quizItems = shuffleArray(words);
  const hasSpeech = 'speechSynthesis' in window;
  let currentIndex = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let selectedMeaning = null;
  let currentChoices = buildChoices(quizItems[0], poolWords);

  function renderResult() {
    stopSpeech();
    const total = quizItems.length;
    const summaryText = isReview
      ? `맞힌 단어 ${correctCount}개는 복습 목록에서 제거되었습니다.`
      : wrongCount > 0
        ? `틀린 단어 ${wrongCount}개가 '틀린 단어 복습'에 저장되었습니다.`
        : '모든 단어를 정확히 맞혔습니다!';

    container.innerHTML = `
      <div class="app-container">
        <div class="top-bar">
          <button type="button" class="back-btn" id="quiz-back-btn">
            ← 뒤로가기
          </button>
        </div>

        <section class="quiz-result-card" aria-label="퀴즈 결과">
          <h1 class="page-title">${title} 완료</h1>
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
        words,
        poolWords,
        isReview,
        onBack,
      });
    });
  }

  function renderQuestion() {
    const item = quizItems[currentIndex];
    const total = quizItems.length;
    const isAnswered = selectedMeaning !== null;
    const isCorrect = selectedMeaning === item.meaning;

    const choicesHtml = currentChoices
      .map((choice, idx) => {
        let stateClass = '';
        if (isAnswered) {
          if (choice === item.meaning) {
            stateClass = 'is-correct';
          } else if (choice === selectedMeaning) {
            stateClass = 'is-wrong';
          }
        }
        return `
          <button
            type="button"
            class="quiz-option ${stateClass}"
            data-choice-index="${idx}"
            ${isAnswered ? 'disabled' : ''}
          >
            ${choice}
          </button>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="app-container">
        <div class="top-bar study-top-bar">
          <button type="button" class="back-btn" id="quiz-back-btn">
            ← 뒤로가기
          </button>
          <span class="progress-badge" aria-label="진행 상황">
            ${currentIndex + 1}/${total}
          </span>
        </div>

        <header class="page-header study-header">
          <h1 class="page-title">${title}</h1>
        </header>

        <section class="study-stage" aria-label="뜻 고르기 퀴즈">
          <div class="quiz-prompt-card">
            <span class="word-text">${item.word}</span>
            ${
              hasSpeech
                ? `
                  <button type="button" class="tts-btn quiz-tts-btn" id="quiz-speak-btn">
                    발음 듣기 (미국 영어)
                  </button>
                `
                : ''
            }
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
                      : `오답입니다. 정답: ${item.meaning}`
                  }
                </div>
                <button type="button" class="nav-btn nav-btn-primary quiz-next-btn" id="quiz-next-btn">
                  ${currentIndex < total - 1 ? '다음 문제 →' : '결과 보기'}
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

    const speakBtn = document.getElementById('quiz-speak-btn');
    if (hasSpeech && speakBtn) {
      speakBtn.addEventListener('click', () => {
        speakWord(item.word);
      });
    }

    if (!isAnswered) {
      container.querySelectorAll('.quiz-option').forEach((button) => {
        button.addEventListener('click', () => {
          const idx = Number(button.dataset.choiceIndex);
          selectedMeaning = currentChoices[idx];

          const targetCourseId = item.courseId || course.id;
          const targetCourseName = item.courseName || course.name;

          if (selectedMeaning === item.meaning) {
            correctCount += 1;
            if (isReview) {
              removeWrongWord(targetCourseId, item.word);
            }
          } else {
            wrongCount += 1;
            addWrongWord({
              courseId: targetCourseId,
              courseName: targetCourseName,
              word: item.word,
              meaning: item.meaning,
              example: item.example,
              day: item.day,
            });
          }

          renderQuestion();
        });
      });
    } else {
      document.getElementById('quiz-next-btn').addEventListener('click', () => {
        stopSpeech();
        if (currentIndex < total - 1) {
          currentIndex += 1;
          selectedMeaning = null;
          currentChoices = buildChoices(quizItems[currentIndex], poolWords);
          renderQuestion();
        } else {
          renderResult();
        }
      });
    }
  }

  renderQuestion();
}
