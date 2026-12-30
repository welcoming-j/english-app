import { renderQuizView, renderStudyView, stopSpeech } from './study.js';
import { getWrongWords } from './storage.js';

const COURSES = [
  { id: 'middle', name: '중학', description: '중학교 필수 기초 어휘' },
  { id: 'csat', name: '수능', description: '수능 대비 핵심 어휘' },
  { id: 'toeic', name: '토익', description: '토익 빈출 실전 어휘' },
  { id: 'travel', name: '여행회화', description: '여행 상황별 필수 표현' },
];

const appEl = document.getElementById('app');
const courseCache = new Map();

let selectedCourse = null;

async function loadCourseWords(courseId) {
  if (courseCache.has(courseId)) {
    return courseCache.get(courseId);
  }
  const response = await fetch(`data/${courseId}.json`);
  if (!response.ok) {
    throw new Error('단어 데이터를 불러오지 못했습니다.');
  }
  const data = await response.json();
  courseCache.set(courseId, data);
  return data;
}

function renderHome() {
  stopSpeech();
  const wrongCount = getWrongWords().length;

  const cardsHtml = COURSES.map(
    (course) => `
      <button
        type="button"
        class="course-card"
        data-course-id="${course.id}"
      >
        <span class="course-name">${course.name}</span>
        <span class="course-desc">${course.description}</span>
      </button>
    `
  ).join('');

  appEl.innerHTML = `
    <div class="app-container">
      <header class="page-header">
        <h1 class="page-title">영어 단어 학습</h1>
        <p class="page-subtitle">학습할 과정을 선택하세요.</p>
      </header>
      <section class="course-grid" aria-label="과정 선택">
        ${cardsHtml}
      </section>
      <section class="review-menu" aria-label="복습 메뉴">
        <button type="button" class="review-card" id="open-review-btn">
          <span class="course-name">틀린 단어 복습</span>
          <span class="course-desc">
            ${
              wrongCount > 0
                ? `저장된 단어 ${wrongCount}개를 퀴즈로 다시 풀기`
                : '아직 저장된 틀린 단어가 없습니다'
            }
          </span>
        </button>
      </section>
    </div>
  `;

  appEl.querySelectorAll('.course-card').forEach((button) => {
    button.addEventListener('click', () => {
      const course = COURSES.find((c) => c.id === button.dataset.courseId);
      if (course) {
        selectedCourse = course;
        renderDaySelect();
      }
    });
  });

  document.getElementById('open-review-btn').addEventListener('click', () => {
    renderReviewScreen();
  });
}

function renderReviewScreen() {
  const wrongWords = getWrongWords();
  if (wrongWords.length === 0) {
    appEl.innerHTML = `
      <div class="app-container">
        <div class="top-bar">
          <button type="button" class="back-btn" id="back-to-home">
            ← 뒤로가기
          </button>
        </div>
        <header class="page-header">
          <h1 class="page-title">틀린 단어 복습</h1>
        </header>
        <section class="day-placeholder">
          틀린 단어가 아직 없습니다. 퀴즈를 풀다 틀린 단어가 여기에 저장됩니다.
        </section>
      </div>
    `;
    document.getElementById('back-to-home').addEventListener('click', renderHome);
    return;
  }

  const cachedPool = [...courseCache.values()].flat();
  const poolWords = cachedPool.length > 0 ? cachedPool : wrongWords;

  renderQuizView({
    container: appEl,
    title: '틀린 단어 복습',
    course: { id: 'review', name: '틀린 단어 복습' },
    words: wrongWords,
    poolWords,
    isReview: true,
    onBack: renderHome,
  });
}

async function renderDaySelect() {
  if (!selectedCourse) {
    renderHome();
    return;
  }

  appEl.innerHTML = `
    <div class="app-container">
      <div class="top-bar">
        <button type="button" class="back-btn" id="back-to-home">
          ← 뒤로가기
        </button>
      </div>
      <header class="page-header">
        <h1 class="page-title">${selectedCourse.name} · Day 선택</h1>
        <p class="page-subtitle">${selectedCourse.description}</p>
      </header>
      <section class="day-placeholder" aria-live="polite">
        단어 목록을 불러오는 중입니다...
      </section>
    </div>
  `;

  document.getElementById('back-to-home').addEventListener('click', () => {
    selectedCourse = null;
    renderHome();
  });

  try {
    const allWords = await loadCourseWords(selectedCourse.id);
    if (!selectedCourse) return;

    const dayNumbers = [...new Set(allWords.map((item) => item.day))].sort(
      (a, b) => a - b
    );

    if (dayNumbers.length === 0) {
      appEl.querySelector('.day-placeholder').textContent =
        '등록된 단어가 없습니다.';
      return;
    }

    const dayCardsHtml = dayNumbers
      .map((day) => {
        const count = allWords.filter((item) => item.day === day).length;
        return `
          <div class="day-card">
            <div class="day-card-info">
              <span class="day-title">Day ${day}</span>
              <span class="day-count">${count}개</span>
            </div>
            <div class="day-card-actions">
              <button
                type="button"
                class="day-action-btn"
                data-action="study"
                data-day="${day}"
              >
                단어 카드
              </button>
              <button
                type="button"
                class="day-action-btn day-action-quiz"
                data-action="quiz"
                data-day="${day}"
              >
                뜻 퀴즈
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    const section = appEl.querySelector('.day-placeholder');
    section.outerHTML = `
      <section class="day-grid" aria-label="Day 목록">
        ${dayCardsHtml}
      </section>
    `;

    appEl.querySelectorAll('.day-action-btn').forEach((button) => {
      button.addEventListener('click', () => {
        const day = Number(button.dataset.day);
        const dayWords = allWords.filter((item) => item.day === day);
        if (button.dataset.action === 'quiz') {
          renderQuizView({
            container: appEl,
            title: `${selectedCourse.name} · Day ${day} 퀴즈`,
            course: selectedCourse,
            words: dayWords,
            poolWords: allWords,
            onBack: renderDaySelect,
          });
        } else {
          renderStudyView({
            container: appEl,
            course: selectedCourse,
            day,
            words: dayWords,
            onBack: renderDaySelect,
          });
        }
      });
    });
  } catch (error) {
    const statusEl = appEl.querySelector('.day-placeholder');
    if (statusEl) {
      statusEl.textContent =
        '단어를 불러올 수 없습니다. 로컬 서버 또는 GitHub Pages 환경에서 열어주세요.';
    }
  }
}

renderHome();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    let isRefreshing = false;
    const hadController = Boolean(navigator.serviceWorker.controller);

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || isRefreshing) return;
      isRefreshing = true;
      window.location.reload();
    });

    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then((registration) => {
        registration.update();
      })
      .catch(() => {
        // 서비스 워커 등록 실패 시 일반 웹앱으로 동작 유지
      });
  });
}
