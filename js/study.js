// 단어 카드 학습 및 예문 빈칸 주관식·객관식 혼합 퀴즈 화면
import {
  addWrongWord,
  inferCourseIdFromWordId,
  isSoundEnabled,
  markDayCompleted,
  recordCourseAttempt,
  recordDialogueResult,
  recordWordAttempt,
  removeWrongWord,
  saveProgressForCourses,
  setSoundEnabled,
} from './storage.js';

const SET_SIZE = 10;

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

let sharedAudioCtx = null;

function playToneSequence(notes) {
  if (!isSoundEnabled()) return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  try {
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume();
    }
    const now = sharedAudioCtx.currentTime;
    notes.forEach(({ freq, start, duration, type = 'sine', gainVal = 0.14 }) => {
      const osc = sharedAudioCtx.createOscillator();
      const gain = sharedAudioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(0.001, now + start);
      gain.gain.exponentialRampToValueAtTime(gainVal, now + start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + duration);
      osc.connect(gain);
      gain.connect(sharedAudioCtx.destination);
      osc.start(now + start);
      osc.stop(now + start + duration + 0.02);
    });
  } catch {
    // 오디오 재생 불가 환경 무시
  }
}

function playCorrectSound() {
  playToneSequence([
    { freq: 523.25, start: 0, duration: 0.14 },
    { freq: 659.25, start: 0.1, duration: 0.2 },
  ]);
}

function playStampSound() {
  playToneSequence([
    { freq: 523.25, start: 0, duration: 0.14, type: 'triangle' },
    { freq: 659.25, start: 0.11, duration: 0.14, type: 'triangle' },
    { freq: 783.99, start: 0.22, duration: 0.28, type: 'triangle' },
  ]);
}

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
  const safeLabel = escapeHtml(label);
  return `
    <div class="speak-pair ${extraClass}">
      <button
        type="button"
        class="icon-speak-btn"
        id="${idPrefix}-btn"
        aria-label="${safeLabel}"
        title="${safeLabel}"
      >
        🔊
      </button>
      <button
        type="button"
        class="icon-speak-btn icon-speak-slow"
        id="${idPrefix}-slow-btn"
        aria-label="${safeLabel} (0.7배 느리게)"
        title="${safeLabel} (0.7배 느리게)"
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
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeAlnum(value) {
  return String(value || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase();
}

function buildBlankSlotsHtml(answer) {
  const words = String(answer || '').split(/\s+/).filter(Boolean);
  let slotIndex = 0;

  const wordGroupsHtml = words
    .map((word) => {
      const charsHtml = [...word]
        .map((ch) => {
          if (/[a-zA-Z0-9]/.test(ch)) {
            const idx = slotIndex;
            slotIndex += 1;
            const activeClass = idx === 0 ? ' is-active' : '';
            return `<span class="blank-char${activeClass}" data-slot-index="${idx}" data-expected="${escapeHtml(ch)}"></span>`;
          }
          return `<span class="blank-punct">${escapeHtml(ch)}</span>`;
        })
        .join('');
      return `<span class="blank-word-group">${charsHtml}</span>`;
    })
    .join('');

  return {
    html: `<span class="blank-phrase" id="blank-phrase" aria-label="정답 빈칸">${wordGroupsHtml}</span>`,
    letterCount: slotIndex,
  };
}

function buildBlankSentenceHtml(example, answer) {
  if (!example || !answer) {
    return { html: escapeHtml(example || ''), letterCount: 0 };
  }
  const index = example.indexOf(answer);
  if (index === -1) {
    return { html: escapeHtml(example), letterCount: 0 };
  }
  const before = escapeHtml(example.slice(0, index));
  const after = escapeHtml(example.slice(index + answer.length));
  const { html: slotsHtml, letterCount } = buildBlankSlotsHtml(answer);
  return {
    html: `${before}${slotsHtml}${after}`,
    letterCount,
  };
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
        <div class="top-bar">
          <button type="button" class="back-btn" id="back-to-days">
            ← 뒤로
          </button>
          <span class="progress-badge" aria-label="진행 상황">
            ${currentIndex + 1}/${total}
          </span>
        </div>

        <h1 class="page-title">${escapeHtml(course.name)} · Day ${Number(day)}</h1>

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
                class="btn-secondary"
                id="prev-btn"
                ${isFirst ? 'disabled' : ''}
              >
                ← 이전
              </button>
              <button
                type="button"
                class="btn-primary"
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
      document.getElementById('speak-word-btn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        speakWord(item.word, 1);
      });
      document
        .getElementById('speak-word-slow-btn')
        ?.addEventListener('click', (e) => {
          e.stopPropagation();
          speakWord(item.word, 0.7);
        });
      document
        .getElementById('speak-example-btn')
        ?.addEventListener('click', (e) => {
          e.stopPropagation();
          speakWord(item.example, 1);
        });
      document
        .getElementById('speak-example-slow-btn')
        ?.addEventListener('click', (e) => {
          e.stopPropagation();
          speakWord(item.example, 0.7);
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
  noHints = false,
  isReview = false,
  followUpDialogue = null,
  onQuizComplete = null,
  onBack,
  onSaveError,
}) {
  const hasSpeech = 'speechSynthesis' in window;
  const rawSlice = shuffleArray(words).slice(0, SET_SIZE);
  const initialSet = rawSlice.map((item, idx) => {
    if (noHints || isReview || item.isReviewTarget) {
      return { ...item, questionMode: 'blank' };
    }
    const wordTokens = String(item.example || '').trim().split(/\s+/);
    if ((idx === 2 || idx === 6) && hasSpeech) {
      return { ...item, questionMode: 'dictation' };
    }
    if ((idx === 4 || idx === 8) && wordTokens.length >= 3) {
      return { ...item, questionMode: 'order' };
    }
    return { ...item, questionMode: 'blank' };
  });

  let quizItems = [...initialSet];
  let missedItems = [];
  let isExtraReviewRound = false;
  let currentIndex = 0;
  let correctCount = 0;
  let firstTryNoHintCorrectCount = 0;
  let streakCombo = 0;
  let wrongCount = 0;
  let attempts = 0;
  let hintStep = 0;
  let usedAudioHint = false;
  let questionStatus = 'playing'; // 'playing' | 'correct' | 'wrong'
  let nextUnlockTimer = null;

  function clearUnlockTimer() {
    if (nextUnlockTimer !== null) {
      clearTimeout(nextUnlockTimer);
      nextUnlockTimer = null;
    }
  }

  function renderResult() {
    clearUnlockTimer();
    stopSpeech();
    const total = initialSet.length;
    const summaryText = isReview
      ? `맞힌 단어 ${correctCount}개는 복습 목록에서 제거되었습니다.`
      : wrongCount > 0
        ? `틀린 단어 ${wrongCount}개가 '틀린 단어 복습'에 저장되었습니다.`
        : '모든 단어를 정확히 맞혔습니다!';

    if (!isReview && course?.id && typeof day === 'number') {
      markDayCompleted(course.id, day);
    }

    const stoneOutcome = onQuizComplete
      ? onQuizComplete({
          firstTryNoHintCorrectCount,
          totalInitial: total,
        })
      : null;

    if (stoneOutcome?.earnedStamp) {
      playStampSound();
    }

    const affectedCourseIds = [
      ...new Set(
        initialSet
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

    const starsCount = stoneOutcome?.stars || 0;
    const starsDisplayHtml = stoneOutcome
      ? `<div class="result-stars" aria-label="별 ${starsCount}개">${'★'.repeat(starsCount)}${'☆'.repeat(Math.max(0, 3 - starsCount))}</div>`
      : '';

    const learnedSamples = initialSet.slice(0, 2);
    const learnedHtml =
      learnedSamples.length > 0
        ? `
          <div class="learned-sentences-card" aria-label="오늘 배운 문장">
            <h2 class="home-card-title">오늘 배운 문장</h2>
            ${learnedSamples
              .map(
                (s) => `
                <div class="learned-sentence-item">
                  <p class="learned-en">${escapeHtml(s.example)}</p>
                  ${s.exampleKo ? `<p class="learned-ko">${escapeHtml(s.exampleKo)}</p>` : ''}
                </div>
              `
              )
              .join('')}
          </div>
        `
        : '';

    const stoneBannerHtml = stoneOutcome
      ? stoneOutcome.passed
        ? `
          ${
            stoneOutcome.earnedStamp
              ? `
                <div class="stamp-celebration" role="status">
                  <div class="stamp-seal">${escapeHtml(stoneOutcome.earnedStamp.title)} · 통과</div>
                  <span class="stamp-date">획득일: ${escapeHtml(stoneOutcome.earnedStamp.date)}</span>
                </div>
                ${
                  stoneOutcome.earnedStamp.souvenir
                    ? `
                      <div class="souvenir-banner" role="status">
                        🎁 기념품 <strong>${escapeHtml(stoneOutcome.earnedStamp.souvenir)}</strong>을 받았어요!
                      </div>
                    `
                    : ''
                }
              `
              : `
                <div class="stone-result-badge is-passed">
                  통과! (힌트 없이 첫 시도 ${firstTryNoHintCorrectCount}/${total}개 정답)
                </div>
              `
          }
        `
        : `
          <div class="stone-result-badge is-failed">
            아쉽네요! 힌트 없이 첫 시도 7개 이상 맞히면 통과합니다 (${firstTryNoHintCorrectCount}/${total}개)
          </div>
        `
      : '';

    container.innerHTML = `
      <div class="app-container">
        <div class="top-bar">
          <button type="button" class="back-btn" id="quiz-back-btn">
            ← 뒤로
          </button>
        </div>

        <section class="quiz-result-card" aria-label="퀴즈 결과">
          <h1 class="page-title">
            ${stoneOutcome?.earnedStamp ? escapeHtml(stoneOutcome.earnedStamp.title) + '!' : escapeHtml(title) + ' 완료'}
          </h1>
          ${starsDisplayHtml}
          <p class="quiz-score">${total}문제 중 ${correctCount}문제 정답</p>
          ${stoneBannerHtml}
          ${learnedHtml}
          <p class="page-subtitle">${summaryText}</p>

          <div class="nav-buttons quiz-result-actions">
            <button type="button" class="btn-secondary" id="quiz-retry-btn">
              다시 풀기
            </button>
            <button type="button" class="btn-primary" id="quiz-done-btn">
              ${followUpDialogue ? '대화 정리 시작 ▶' : '다음 ▶'}
            </button>
          </div>
        </section>
      </div>
    `;

    document.getElementById('quiz-back-btn').addEventListener('click', onBack);
    document.getElementById('quiz-done-btn').addEventListener('click', () => {
      if (followUpDialogue) {
        renderDialogueView({
          container,
          dialogue: followUpDialogue,
          onBack,
          onSaveError,
        });
      } else {
        onBack();
      }
    });
    document.getElementById('quiz-retry-btn').addEventListener('click', () => {
      renderQuizView({
        container,
        title,
        course,
        day,
        words,
        poolWords,
        mixChoiceReview,
        noHints,
        isReview,
        followUpDialogue,
        onQuizComplete,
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
      const alnumLen = normalizeAlnum(target).length;
      lines.push(
        `<li><strong>② 첫 글자·글자 수:</strong> ${escapeHtml(target.charAt(0))} (${alnumLen}글자)</li>`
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
        ? `힌트 더 보기 (${hintStep}/3)`
        : '힌트 모두 공개';
    hintBtn.disabled = hintStep >= 3;
    hintBox.innerHTML = buildHintHtml(item, target);
    hintBox.hidden = hintStep === 0;
  }

  function goToNext() {
    clearUnlockTimer();
    stopSpeech();
    if (currentIndex < quizItems.length - 1) {
      currentIndex += 1;
      attempts = 0;
      hintStep = 0;
      usedAudioHint = false;
      questionStatus = 'playing';
      renderQuestion();
    } else if (!isExtraReviewRound && missedItems.length > 0) {
      isExtraReviewRound = true;
      quizItems = [...missedItems];
      missedItems = [];
      currentIndex = 0;
      attempts = 0;
      hintStep = 0;
      usedAudioHint = false;
      questionStatus = 'playing';
      renderQuestion();
    } else if (followUpDialogue) {
      renderDialogueView({
        container,
        dialogue: followUpDialogue,
        onBack,
        onSaveError,
      });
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

    const roundLabel = isExtraReviewRound ? `${title} · 추가 복습` : `${title} · 복습`;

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
        <div class="app-container">
          <div class="top-bar">
            <button type="button" class="back-btn" id="quiz-back-btn">
              ← 뒤로
            </button>
            <span class="progress-badge" aria-label="진행 상황">
              ${isExtraReviewRound ? '<span class="extra-review-tag">추가 복습</span>' : ''}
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
                  <button type="button" class="btn-primary quiz-next-btn" id="quiz-next-btn">
                    ${
                      currentIndex < quizItems.length - 1
                        ? '다음 문제 →'
                        : !isExtraReviewRound && missedItems.length > 0
                          ? '추가 복습 시작 →'
                          : '결과 보기'
                    }
                  </button>
                `
                : ''
            }
          </section>
        </div>
      `;

      document.getElementById('quiz-sound-toggle')?.addEventListener('click', (e) => {
      const next = !isSoundEnabled();
      setSoundEnabled(next);
      e.currentTarget.textContent = next ? '🔊' : '🔇';
    });

    document.getElementById('dictation-play-btn')?.addEventListener('click', () => {
      speakWord(item.example, 1);
    });
    document.getElementById('dictation-slow-btn')?.addEventListener('click', () => {
      speakWord(item.example, 0.7);
    });
    document.getElementById('dictation-skip-btn')?.addEventListener('click', () => {
      if (questionStatus !== 'playing') return;
      goToNext();
    });

    if (isDictation && hasSpeech) {
      speakWord(item.example, 1);
    }

    document.getElementById('quiz-back-btn').addEventListener('click', () => {
        clearUnlockTimer();
        stopSpeech();
        onBack();
      });

      document.getElementById('choice-speak-btn')?.addEventListener('click', () => {
        speakWord(item.word, 1);
      });
      document
        .getElementById('choice-speak-slow-btn')
        ?.addEventListener('click', () => {
          speakWord(item.word, 0.7);
        });

      if (!isAnswered) {
        container.querySelectorAll('.quiz-option').forEach((button) => {
          button.addEventListener('click', () => {
            const idx = Number(button.dataset.choiceIndex);
            selectedMeaning = choices[idx];
            const ok = selectedMeaning === item.meaning;

            if (!isExtraReviewRound) {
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
                missedItems.push(item);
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

  function renderOrderQuestion(item) {
    const tokens = String(item.example || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const shuffledTokens = shuffleArray(
      tokens.map((word, idx) => ({ id: idx, word }))
    );
    const selectedIds = [];
    let orderFinished = false;
    let orderAttempts = 0;

    const targetCourseId =
      item.courseId ||
      inferCourseIdFromWordId(item.id) ||
      (course?.id !== 'review' ? course?.id : null);
    const targetCourseName = item.courseName || course?.name || '';

    function drawOrder() {
      const selectedWords = selectedIds.map(
        (id) => shuffledTokens.find((t) => t.id === id)?.word || ''
      );
      const selectedHtml = selectedIds
        .map((id) => {
          const tok = shuffledTokens.find((t) => t.id === id);
          return `<button type="button" class="order-chip is-selected" data-remove-id="${id}" ${orderFinished ? 'disabled' : ''}>${escapeHtml(tok.word)}</button>`;
        })
        .join('');

      const poolHtml = shuffledTokens
        .map((tok) => {
          const isUsed = selectedIds.includes(tok.id);
          return `<button type="button" class="order-chip ${isUsed ? 'is-used' : ''}" data-pick-id="${tok.id}" ${isUsed || orderFinished ? 'disabled' : ''}>${escapeHtml(tok.word)}</button>`;
        })
        .join('');

      container.innerHTML = `
        <div class="app-container">
          <div class="top-bar">
            <button type="button" class="back-btn" id="quiz-back-btn">← 뒤로</button>
            <span class="progress-badge">
              ${isExtraReviewRound ? '<span class="extra-review-tag">추가 복습</span>' : ''}
              단어 순서 · ${currentIndex + 1}/${quizItems.length}
            </span>
          </div>

          <section class="quiz-stage" aria-label="단어 순서 맞추기">
            <div class="quiz-blank-card" id="order-card">
              <p class="quiz-example-ko">${escapeHtml(item.exampleKo || item.meaning)}</p>
              <div class="order-tray" aria-label="선택한 단어">${selectedHtml || '<span class="order-placeholder">아래 단어를 순서대로 눌러 문장을 만드세요</span>'}</div>
            </div>

            <div class="order-pool" aria-label="단어 보기">${poolHtml}</div>

            <div id="order-feedback-area" aria-live="polite"></div>

            ${
              !orderFinished
                ? `
                  <div class="nav-buttons">
                    <button type="button" class="btn-secondary" id="order-clear-btn">초기화</button>
                    <button type="button" class="btn-primary" id="order-submit-btn" ${selectedWords.length === 0 ? 'disabled' : ''}>확인</button>
                  </div>
                `
                : `
                  ${
                    hasSpeech
                      ? `
                        <div class="audio-group">
                          <span class="audio-group-label">문장 듣기</span>
                          ${renderSpeakPairHtml({ idPrefix: 'order-example', label: '문장 듣기' })}
                        </div>
                      `
                      : ''
                  }
                  <button type="button" class="btn-primary quiz-next-btn" id="quiz-next-btn">
                    ${currentIndex < quizItems.length - 1 ? '다음 문제 →' : !isExtraReviewRound && missedItems.length > 0 ? '추가 복습 시작 →' : '결과 보기'}
                  </button>
                `
            }
          </section>
        </div>
      `;

      document.getElementById('quiz-back-btn').addEventListener('click', () => {
        clearUnlockTimer();
        stopSpeech();
        onBack();
      });

      container.querySelectorAll('[data-pick-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedIds.push(Number(btn.dataset.pickId));
          drawOrder();
        });
      });

      container.querySelectorAll('[data-remove-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const rid = Number(btn.dataset.removeId);
          const idx = selectedIds.indexOf(rid);
          if (idx !== -1) selectedIds.splice(idx, 1);
          drawOrder();
        });
      });

      document.getElementById('order-clear-btn')?.addEventListener('click', () => {
        selectedIds.length = 0;
        drawOrder();
      });

      document.getElementById('order-submit-btn')?.addEventListener('click', () => {
        const userJoined = normalizeAlnum(selectedWords.join(' '));
        const expectedJoined = normalizeAlnum(tokens.join(' '));
        const fbEl = document.getElementById('order-feedback-area');

        if (userJoined === expectedJoined) {
          orderFinished = true;
          streakCombo += 1;
          playCorrectSound();
          if (!isExtraReviewRound) {
            correctCount += 1;
            if (orderAttempts === 0) firstTryNoHintCorrectCount += 1;
            recordCourseAttempt(targetCourseId, true);
            recordWordAttempt(item.id, { isCorrect: true, usedHint: false });
            if (isReview) {
              removeWrongWord({ id: item.id, courseId: targetCourseId, word: item.word });
            }
          }
          drawOrder();
          const newFb = document.getElementById('order-feedback-area');
          if (newFb) {
            newFb.innerHTML = `
              ${streakCombo >= 3 ? `<div class="combo-badge">🔥 ${streakCombo}연속 정답!</div>` : ''}
              <div class="quiz-feedback is-correct">정답입니다!</div>
            `;
          }
          document.getElementById('order-card')?.classList.add('is-correct-card');
          return;
        }

        orderAttempts += 1;
        if (orderAttempts === 1) {
          fbEl.innerHTML = `<div class="quiz-feedback is-retry">순서를 한 번 더 맞춰 보세요!</div>`;
        } else {
          orderFinished = true;
          streakCombo = 0;
          if (!isExtraReviewRound) {
            wrongCount += 1;
            recordCourseAttempt(targetCourseId, false);
            recordWordAttempt(item.id, { isCorrect: false, usedHint: false });
            missedItems.push(item);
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
          drawOrder();
          const newFb = document.getElementById('order-feedback-area');
          if (newFb) {
            newFb.innerHTML = `<div class="quiz-feedback is-wrong">다시 만나요! 정답: ${escapeHtml(item.example)}</div>`;
          }
        }
      });

      document.getElementById('order-example-btn')?.addEventListener('click', () => {
        speakWord(item.example, 1);
      });
      document
        .getElementById('order-example-slow-btn')
        ?.addEventListener('click', () => {
          speakWord(item.example, 0.7);
        });

      document.getElementById('quiz-next-btn')?.addEventListener('click', goToNext);
    }

    drawOrder();
  }

  function renderQuestion() {
    clearUnlockTimer();
    const item = quizItems[currentIndex];
    if (mixChoiceReview && item.isReviewTarget) {
      renderChoiceQuestion(item);
      return;
    }
    if (item.questionMode === 'order' && !isExtraReviewRound) {
      renderOrderQuestion(item);
      return;
    }

    const isDictation = item.questionMode === 'dictation' && !isExtraReviewRound;
    const target = item.answer || item.word;
    const total = quizItems.length;
    const { html: blankSentenceHtml, letterCount } = buildBlankSentenceHtml(
      item.example,
      target
    );
    const roundTitle = isExtraReviewRound ? `${title} · 추가 복습` : title;

    const sentenceSizeClass =
      item.example && item.example.length > 62
        ? 'is-long-sentence'
        : item.example && item.example.length > 44
          ? 'is-medium-sentence'
          : '';

    container.innerHTML = `
      <div class="app-container">
        <div class="top-bar">
          <button type="button" class="back-btn" id="quiz-back-btn">
            ← 뒤로
          </button>
          <div class="top-bar-right">
            <button type="button" class="back-btn" id="quiz-sound-toggle" aria-label="효과음 켜고 끄기">
              ${isSoundEnabled() ? '🔊' : '🔇'}
            </button>
            <span class="progress-badge" aria-label="진행 상황">
              ${isExtraReviewRound ? '<span class="extra-review-tag">추가 복습</span>' : ''}
              ${isDictation ? '<span class="extra-review-tag">듣고 쓰기</span>' : ''}
              ${currentIndex + 1}/${total}
            </span>
          </div>
        </div>

        <section class="quiz-stage" aria-label="예문 빈칸 퀴즈">
          <div class="quiz-blank-card" id="quiz-blank-card">
            <div class="sparkle-layer" aria-hidden="true">
              <span class="sparkle-star s1">✦</span>
              <span class="sparkle-star s2">✦</span>
              <span class="sparkle-star s3">✦</span>
            </div>
            ${
              isDictation
                ? `
                  <div class="dictation-prompt">
                    <div class="speak-pair">
                      <button type="button" class="btn-secondary btn-top" id="dictation-play-btn">🔊 문장 듣기</button>
                      <button type="button" class="icon-speak-btn icon-speak-slow" id="dictation-slow-btn">0.7x</button>
                    </div>
                    <p class="quiz-example-en ${sentenceSizeClass}">${blankSentenceHtml}</p>
                    ${
                      item.exampleKo
                        ? `<p class="quiz-example-ko">${escapeHtml(item.exampleKo)}</p>`
                        : ''
                    }
                  </div>
                `
                : `
                  <p class="quiz-example-en ${sentenceSizeClass}">${blankSentenceHtml}</p>
                  ${
                    item.exampleKo
                      ? `<p class="quiz-example-ko">${escapeHtml(item.exampleKo)}</p>`
                      : ''
                  }
                `
            }
          </div>

          <form class="quiz-form" id="quiz-form" novalidate>
            <input
              type="text"
              id="quiz-input"
              class="quiz-input"
              placeholder="알파벳·숫자 입력 (${letterCount}글자)"
              autocomplete="off"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
              inputmode="text"
              aria-label="빈칸 정답 입력"
            />
            <button
              type="submit"
              class="btn-primary quiz-submit-btn"
              id="quiz-submit-btn"
            >
              확인
            </button>
          </form>

          ${
            noHints
              ? `<p class="no-hints-notice">도장 시험: 힌트와 듣고 풀기를 사용할 수 없습니다.</p>`
              : isDictation
                ? `
                  <div class="quiz-half-actions">
                    <button type="button" class="btn-secondary" id="quiz-hint-btn">
                      힌트 더 보기
                    </button>
                    <button type="button" class="btn-secondary" id="dictation-skip-btn">
                      건너뛰기 →
                    </button>
                  </div>
                `
                : `
                <div class="quiz-half-actions">
                  <button type="button" class="btn-secondary" id="quiz-hint-btn">
                    힌트 더 보기
                  </button>
                  <div class="quiz-listen-wrap" id="quiz-listen-before">
                    ${
                      hasSpeech
                        ? `
                          <button type="button" class="btn-secondary listen-solve-btn" id="listen-solve-btn" aria-label="듣고 풀기 (문장 듣기)">
                            🔊 듣고 풀기
                          </button>
                          <button type="button" class="icon-speak-btn icon-speak-slow" id="listen-solve-slow-btn" aria-label="느리게 듣고 풀기 (0.7배)">
                            0.7x
                          </button>
                        `
                        : `<button type="button" class="btn-secondary listen-solve-btn" disabled>🔊 지원 안 됨</button>`
                    }
                  </div>
                </div>
              `
          }

          <div id="quiz-audio-hint-note" class="audio-hint-note" hidden>
            듣고 풀기를 사용해 힌트 사용으로 기록됩니다.
          </div>

          <div class="hint-box" id="quiz-hint-box" hidden></div>

          <div id="quiz-feedback-area" aria-live="polite"></div>
        </section>
      </div>
    `;

    const blankCardEl = document.getElementById('quiz-blank-card');
    const formEl = document.getElementById('quiz-form');
    const inputEl = document.getElementById('quiz-input');
    const submitBtn = document.getElementById('quiz-submit-btn');
    const feedbackArea = document.getElementById('quiz-feedback-area');
    const hintBtn = document.getElementById('quiz-hint-btn');
    const listenBeforeEl = document.getElementById('quiz-listen-before');
    const audioHintNoteEl = document.getElementById('quiz-audio-hint-note');
    const slotEls = [...container.querySelectorAll('.blank-char')];

    function syncSlotsFromInput() {
      const cleanedInput = inputEl.value.replace(/[^a-zA-Z0-9 ]/g, '');
      if (inputEl.value !== cleanedInput) {
        inputEl.value = cleanedInput;
      }
      const lettersOnly = cleanedInput
        .replace(/[^a-zA-Z0-9]/g, '')
        .slice(0, letterCount);
      slotEls.forEach((slotEl, idx) => {
        const ch = lettersOnly[idx] || '';
        slotEl.textContent = ch;
        slotEl.classList.toggle('is-filled', Boolean(ch));
        slotEl.classList.toggle('is-active', idx === lettersOnly.length);
        slotEl.classList.remove('is-slot-correct', 'is-slot-wrong');
      });
    }

    function highlightSlotDiff(userRaw) {
      const lettersOnly = String(userRaw || '').replace(/[^a-zA-Z0-9]/g, '');
      let matchedPrefix = 0;
      let prefixBroken = false;
      slotEls.forEach((slotEl, idx) => {
        const expected = (slotEl.dataset.expected || '').toLowerCase();
        const typed = (lettersOnly[idx] || '').toLowerCase();
        if (!typed) {
          prefixBroken = true;
          slotEl.classList.remove('is-slot-correct', 'is-slot-wrong');
          return;
        }
        const isMatch = typed === expected;
        if (isMatch && !prefixBroken) {
          matchedPrefix += 1;
        } else {
          prefixBroken = true;
        }
        slotEl.classList.toggle('is-slot-correct', isMatch);
        slotEl.classList.toggle('is-slot-wrong', !isMatch);
      });
      return matchedPrefix;
    }

    function fillSlotsWithCorrectAnswer() {
      slotEls.forEach((slotEl) => {
        slotEl.textContent = slotEl.dataset.expected || '';
        slotEl.classList.add('is-filled', 'is-completed');
        slotEl.classList.remove('is-active');
      });
    }

    document.getElementById('quiz-sound-toggle')?.addEventListener('click', (e) => {
      const next = !isSoundEnabled();
      setSoundEnabled(next);
      e.currentTarget.textContent = next ? '🔊' : '🔇';
    });

    document.getElementById('dictation-play-btn')?.addEventListener('click', () => {
      speakWord(item.example, 1);
    });
    document.getElementById('dictation-slow-btn')?.addEventListener('click', () => {
      speakWord(item.example, 0.7);
    });
    document.getElementById('dictation-skip-btn')?.addEventListener('click', () => {
      if (questionStatus !== 'playing') return;
      goToNext();
    });

    if (isDictation && hasSpeech) {
      speakWord(item.example, 1);
    }

    document.getElementById('quiz-back-btn').addEventListener('click', () => {
      clearUnlockTimer();
      stopSpeech();
      onBack();
    });

    blankCardEl.addEventListener('click', () => {
      if (questionStatus === 'playing') {
        inputEl.focus();
      }
    });

    inputEl.addEventListener('input', syncSlotsFromInput);
    inputEl.addEventListener('focus', () => {
      inputEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });

    if (!noHints && hasSpeech) {
      const triggerListenHint = (rate) => {
        usedAudioHint = true;
        if (audioHintNoteEl) audioHintNoteEl.hidden = false;
        speakWord(item.example, rate);
      };
      document
        .getElementById('listen-solve-btn')
        ?.addEventListener('click', () => triggerListenHint(1));
      document
        .getElementById('listen-solve-slow-btn')
        ?.addEventListener('click', () => triggerListenHint(0.7));
    }

    if (hintBtn) {
      hintBtn.addEventListener('click', () => {
        if (hintStep < 3) {
          hintStep += 1;
          updateHintSection(item, target);
        }
      });
    }

    function showFinishedState(isCorrect) {
      inputEl.disabled = true;
      submitBtn.disabled = true;
      if (listenBeforeEl) listenBeforeEl.hidden = true;

      if (isCorrect) {
        fillSlotsWithCorrectAnswer();
        blankCardEl.classList.add('is-correct-card');
      }

      const nextBtnLabel =
        currentIndex < quizItems.length - 1
          ? '다음 문제 →'
          : !isExtraReviewRound && missedItems.length > 0
            ? '추가 복습 시작 →'
            : '결과 보기';

      const feedbackClass = isCorrect ? 'is-correct' : 'is-wrong';
      const feedbackMsg = isCorrect
        ? '정답입니다!'
        : `다시 만나요! 정답: ${escapeHtml(target)}`;
      const comboHtml =
        isCorrect && streakCombo >= 3
          ? `<div class="combo-badge">🔥 ${streakCombo}연속 정답!</div>`
          : '';

      feedbackArea.innerHTML = `
        ${comboHtml}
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
          <button
            type="button"
            class="btn-primary quiz-next-btn"
            id="quiz-next-btn"
            ${isCorrect ? 'disabled' : ''}
          >
            ${nextBtnLabel}
          </button>
        </div>
      `;

      if (hasSpeech) {
        document
          .getElementById('after-word-btn')
          ?.addEventListener('click', () => speakWord(target, 1));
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

      const nextBtn = document.getElementById('quiz-next-btn');
      nextBtn.addEventListener('click', goToNext);

      if (isCorrect) {
        nextUnlockTimer = setTimeout(() => {
          nextUnlockTimer = null;
          if (nextBtn) {
            nextBtn.disabled = false;
          }
        }, 1500);
      }
    }

    formEl.addEventListener('submit', (event) => {
      event.preventDefault();
      if (questionStatus !== 'playing') return;

      const userValue = inputEl.value;
      if (!normalizeAlnum(userValue)) {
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

      if (normalizeAlnum(userValue) === normalizeAlnum(target)) {
        questionStatus = 'correct';
        streakCombo += 1;
        playCorrectSound();
        if (!isExtraReviewRound) {
          correctCount += 1;
          const usedHint = hintStep > 0 || usedAudioHint;
          if (attempts === 0 && !usedHint) {
            firstTryNoHintCorrectCount += 1;
          }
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
        }
        showFinishedState(true);
        return;
      }

      attempts += 1;
      if (attempts === 1) {
        const matchedCount = highlightSlotDiff(userValue);
        const hintMsg =
          matchedCount > 0
            ? `앞 ${matchedCount}글자는 맞았어요! 빨간색 부분만 고쳐 보세요.`
            : '틀린 부분을 고쳐서 한 번 더 입력해 보세요!';
        feedbackArea.innerHTML = `
          <div class="quiz-feedback is-retry" role="status">
            ${hintMsg}
          </div>
        `;
        inputEl.focus();
      } else {
        questionStatus = 'wrong';
        streakCombo = 0;
        if (!isExtraReviewRound) {
          wrongCount += 1;
          recordCourseAttempt(targetCourseId, false);
          recordWordAttempt(item.id, {
            isCorrect: false,
            usedHint: hintStep > 0 || usedAudioHint,
          });
          missedItems.push(item);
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
        showFinishedState(false);
      }
    });
  }

  renderQuestion();
}

export function renderDialogueView({
  container,
  dialogue,
  onBack,
  onSaveError,
}) {
  const turns = dialogue.turns || [];
  const hasSpeech = 'speechSynthesis' in window;

  let currentTurnIndex = 0;
  let attempts = 0;
  let firstTryCount = 0;
  let turnStatus = 'playing'; // 'playing' | 'done'
  const chatHistory = []; // { role: 'staff' | 'user', text, ko?, revealKo?, isHint? }

  function pushCurrentStaffTurn() {
    const turn = turns[currentTurnIndex];
    if (!turn) return;
    chatHistory.push({
      role: 'staff',
      text: turn.staff,
      ko: turn.staffKo,
      revealKo: false,
    });
  }

  pushCurrentStaffTurn();

  function renderFinishedDialogue() {
    const outcome = recordDialogueResult({
      dialogueId: dialogue.id,
      firstTryCount,
      total: turns.length,
    });

    saveProgressForCourses(['travel']).catch(() => {
      if (onSaveError) {
        onSaveError(
          '클라우드 저장에 실패했습니다. 기기(로컬)에는 저장되었으니 네트워크 확인 후 다시 시도해 주세요.'
        );
      }
    });

    const historyHtml = chatHistory
      .filter((msg) => !msg.isHint)
      .map(
        (msg, idx) => `
          <div class="chat-row ${msg.role === 'staff' ? 'is-staff' : 'is-user'}">
            <div class="chat-bubble ${msg.role === 'staff' ? 'is-staff' : 'is-user'}">
              <div class="chat-bubble-top">
                <p class="chat-text">${escapeHtml(msg.text)}</p>
                ${
                  hasSpeech
                    ? `<button type="button" class="icon-speak-btn chat-speak-btn" data-msg-idx="${idx}" aria-label="대사 듣기">🔊</button>`
                    : ''
                }
              </div>
              ${
                msg.ko
                  ? `<button type="button" class="chat-ko-toggle" data-ko-idx="${idx}">${msg.revealKo ? escapeHtml(msg.ko) : '해석 보기'}</button>`
                  : ''
              }
            </div>
          </div>
        `
      )
      .join('');

    container.innerHTML = `
      <div class="app-container">
        <div class="top-bar">
          <button type="button" class="back-btn" id="dlg-back-btn">
            ← 뒤로
          </button>
          <span class="progress-badge">완료</span>
        </div>

        <section class="quiz-result-card" aria-label="대화 미션 결과">
          <h1 class="page-title">${escapeHtml(dialogue.title)}</h1>
          <p class="quiz-score">${turns.length}개 중 ${firstTryCount}개 첫 시도 정답</p>
          ${
            outcome.passed
              ? `<div class="dialogue-success-badge" role="status">🎉 대화 성공!</div>`
              : `<div class="stone-result-badge is-failed">4개 이상 첫 시도에 맞히면 성공입니다.</div>`
          }
        </section>

        <section class="chat-log is-review" aria-label="전체 대화 다시 보기">
          ${historyHtml}
        </section>

        <div class="nav-buttons">
          <button type="button" class="btn-secondary" id="dlg-retry-btn">
            다시 도전
          </button>
          <button type="button" class="btn-primary" id="dlg-done-btn">
            지도로 돌아가기
          </button>
        </div>
      </div>
    `;

    const visibleMsgs = chatHistory.filter((msg) => !msg.isHint);
    container.querySelectorAll('.chat-speak-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const msg = visibleMsgs[Number(btn.dataset.msgIdx)];
        if (msg) speakWord(msg.text, 1);
      });
    });

    container.querySelectorAll('.chat-ko-toggle').forEach((btn) => {
      btn.addEventListener('click', () => {
        const msg = visibleMsgs[Number(btn.dataset.koIdx)];
        if (msg) {
          msg.revealKo = !msg.revealKo;
          btn.textContent = msg.revealKo ? msg.ko : '해석 보기';
        }
      });
    });

    document.getElementById('dlg-back-btn').addEventListener('click', () => {
      stopSpeech();
      onBack();
    });
    document.getElementById('dlg-done-btn').addEventListener('click', () => {
      stopSpeech();
      onBack();
    });
    document.getElementById('dlg-retry-btn').addEventListener('click', () => {
      stopSpeech();
      renderDialogueView({ container, dialogue, onBack, onSaveError });
    });
  }

  function renderTurn() {
    const turn = turns[currentTurnIndex];
    const { html: blankReplyHtml } = buildBlankSentenceHtml(
      turn.user,
      turn.answer
    );

    const chatHtml = chatHistory
      .map((msg, idx) => {
        const isStaff = msg.role === 'staff';
        return `
          <div class="chat-row ${isStaff ? 'is-staff' : 'is-user'}">
            <div class="chat-bubble ${isStaff ? 'is-staff' : 'is-user'} ${msg.isHint ? 'is-sorry' : ''}">
              <div class="chat-bubble-top">
                <p class="chat-text">${escapeHtml(msg.text)}</p>
                ${
                  hasSpeech && !msg.isHint
                    ? `<button type="button" class="icon-speak-btn chat-speak-btn" data-msg-idx="${idx}" aria-label="${isStaff ? '직원 대사 듣기' : '내 대사 듣기'}">🔊</button>`
                    : ''
                }
              </div>
              ${
                msg.ko
                  ? `<button type="button" class="chat-ko-toggle" data-ko-idx="${idx}">${msg.revealKo ? escapeHtml(msg.ko) : '해석 보기'}</button>`
                  : ''
              }
            </div>
          </div>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="app-container dialogue-app-container">
        <div class="top-bar">
          <button type="button" class="back-btn" id="dlg-back-btn">
            ← 뒤로
          </button>
          <span class="progress-badge">${currentTurnIndex + 1}/${turns.length}</span>
        </div>

        <div class="chat-log" id="chat-log" aria-label="대화 내용">
          ${chatHtml}
        </div>

        <section class="chat-composer" aria-label="내 답변 입력">
          <p class="chat-prompt-ko">할 말: ${escapeHtml(turn.userKo)}</p>
          <p class="chat-blank-preview">${blankReplyHtml}</p>
          <div id="dlg-feedback" aria-live="polite"></div>
          ${
            turnStatus === 'playing'
              ? `
                <form class="quiz-form" id="dlg-form" novalidate>
                  <input
                    type="text"
                    id="dlg-input"
                    class="quiz-input"
                    placeholder="빈칸 단어 입력"
                    autocomplete="off"
                    autocorrect="off"
                    autocapitalize="none"
                    spellcheck="false"
                    inputmode="text"
                    aria-label="대화 빈칸 입력"
                  />
                  <button type="submit" class="btn-primary quiz-submit-btn">
                    확인
                  </button>
                </form>
              `
              : `
                <button type="button" class="btn-primary quiz-next-btn" id="dlg-next-btn">
                  ${currentTurnIndex < turns.length - 1 ? '다음 대화 →' : '결과 보기'}
                </button>
              `
          }
        </section>
      </div>
    `;

    const chatLogEl = document.getElementById('chat-log');
    if (chatLogEl) {
      chatLogEl.scrollTop = chatLogEl.scrollHeight;
    }

    document.getElementById('dlg-back-btn').addEventListener('click', () => {
      stopSpeech();
      onBack();
    });

    container.querySelectorAll('.chat-speak-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const msg = chatHistory[Number(btn.dataset.msgIdx)];
        if (msg) speakWord(msg.text, 1);
      });
    });

    container.querySelectorAll('.chat-ko-toggle').forEach((btn) => {
      btn.addEventListener('click', () => {
        const msg = chatHistory[Number(btn.dataset.koIdx)];
        if (msg) {
          msg.revealKo = !msg.revealKo;
          btn.textContent = msg.revealKo ? msg.ko : '해석 보기';
        }
      });
    });

    if (turnStatus === 'playing') {
      const formEl = document.getElementById('dlg-form');
      const inputEl = document.getElementById('dlg-input');
      const feedbackEl = document.getElementById('dlg-feedback');
      const slotEls = [...container.querySelectorAll('.blank-char')];

      inputEl.addEventListener('input', () => {
        const cleanedInput = inputEl.value.replace(/[^a-zA-Z0-9 ]/g, '');
        if (inputEl.value !== cleanedInput) {
          inputEl.value = cleanedInput;
        }
        const lettersOnly = cleanedInput.replace(/[^a-zA-Z0-9]/g, '');
        slotEls.forEach((slotEl, idx) => {
          const ch = lettersOnly[idx] || '';
          slotEl.textContent = ch;
          slotEl.classList.toggle('is-filled', Boolean(ch));
          slotEl.classList.toggle('is-active', idx === lettersOnly.length);
        });
      });

      inputEl.addEventListener('focus', () => {
        inputEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });

      formEl.addEventListener('submit', (event) => {
        event.preventDefault();
        const userNorm = normalizeAlnum(inputEl.value);
        if (!userNorm) {
          feedbackEl.innerHTML = `<div class="quiz-feedback is-retry">답을 입력해 주세요.</div>`;
          inputEl.focus();
          return;
        }

        const acceptedSet = [
          normalizeAlnum(turn.answer),
          ...(turn.accept || []).map((a) => normalizeAlnum(a)),
        ];

        if (acceptedSet.includes(userNorm)) {
          if (attempts === 0) {
            firstTryCount += 1;
          }
          turnStatus = 'done';
          chatHistory.push({
            role: 'user',
            text: turn.user,
            ko: turn.userKo,
            revealKo: false,
          });
          if (hasSpeech) {
            speakWord(turn.user, 1);
          }
          renderTurn();
          return;
        }

        attempts += 1;
        if (attempts === 1) {
          const alnumLen = normalizeAlnum(turn.answer).length;
          chatHistory.push({
            role: 'staff',
            text: `Sorry? (힌트: 첫 글자 '${turn.answer.charAt(0)}', ${alnumLen}글자)`,
            isHint: true,
          });
          if (hasSpeech) {
            speakWord('Sorry?', 1);
          }
          renderTurn();
          const newInput = document.getElementById('dlg-input');
          if (newInput) newInput.focus();
        } else {
          turnStatus = 'done';
          chatHistory.push({
            role: 'user',
            text: `${turn.user} (정답: ${turn.answer})`,
            ko: turn.userKo,
            revealKo: false,
          });
          renderTurn();
        }
      });
    } else {
      document.getElementById('dlg-next-btn').addEventListener('click', () => {
        stopSpeech();
        if (currentTurnIndex < turns.length - 1) {
          currentTurnIndex += 1;
          attempts = 0;
          turnStatus = 'playing';
          pushCurrentStaffTurn();
          renderTurn();
        } else {
          renderFinishedDialogue();
        }
      });
    }
  }

  renderTurn();
}
