import { renderQuizView, renderStudyView, stopSpeech } from './study.js';
import {
  buildTodayStudyWords,
  getCompletedDays,
  getHomeDashboardSummary,
  getWrongWords,
  syncOnSignIn,
} from './storage.js';
import {
  onAuthChange,
  signInWithGoogle,
  signOutUser,
} from './firebase.js';

const COURSES = [
  { id: 'middle', name: '중학', description: '중학교 필수 기초 어휘' },
  { id: 'csat', name: '수능', description: '수능 대비 핵심 어휘' },
  { id: 'toeic', name: '토익', description: '토익 빈출 실전 어휘' },
  { id: 'travel', name: '여행회화', description: '여행 상황별 필수 표현' },
];

const appEl = document.getElementById('app');
const courseCache = new Map();

let selectedCourse = null;
let currentUser = null;
let currentView = 'home'; // 'home' | 'day' | 'other'
let noticeMessage = '';
let syncedUid = null;

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function setNotice(message) {
  noticeMessage = message;
  const existing = document.getElementById('app-notice');
  if (existing) {
    if (!message) {
      existing.remove();
    } else {
      existing.querySelector('.notice-text').textContent = message;
    }
    return;
  }
  if (message) {
    const container = appEl.querySelector('.app-container');
    if (container) {
      const banner = document.createElement('div');
      banner.id = 'app-notice';
      banner.className = 'notice-banner';
      banner.setAttribute('role', 'alert');
      banner.innerHTML = `
        <span class="notice-text"></span>
        <button type="button" class="notice-close" aria-label="안내 닫기">닫기</button>
      `;
      banner.querySelector('.notice-text').textContent = message;
      banner.querySelector('.notice-close').addEventListener('click', () => {
        noticeMessage = '';
        banner.remove();
      });
      container.prepend(banner);
    }
  }
}

function renderNoticeHtml() {
  if (!noticeMessage) return '';
  return `
    <div id="app-notice" class="notice-banner" role="alert">
      <span class="notice-text">${escapeHtml(noticeMessage)}</span>
      <button type="button" class="notice-close" aria-label="안내 닫기">닫기</button>
    </div>
  `;
}

function bindNoticeClose() {
  const banner = document.getElementById('app-notice');
  if (!banner) return;
  const closeBtn = banner.querySelector('.notice-close');
  if (closeBtn) {
    closeBtn.addEventListener('click', () => {
      noticeMessage = '';
      banner.remove();
    });
  }
}

function renderAuthBarHtml() {
  if (currentUser) {
    const label = currentUser.displayName || currentUser.email || '로그인됨';
    return `
      <div class="auth-bar" aria-label="계정 상태">
        <span class="auth-user">${escapeHtml(label)}</span>
        <button type="button" class="auth-btn" id="logout-btn">
          로그아웃
        </button>
      </div>
    `;
  }

  return `
    <div class="auth-bar" aria-label="계정 상태">
      <span class="auth-user">로그인 없이도 기기에 저장됩니다</span>
      <button type="button" class="auth-btn auth-btn-primary" id="login-btn">
        Google 로그인
      </button>
    </div>
  `;
}

function bindAuthEvents() {
  const loginBtn = document.getElementById('login-btn');
  if (loginBtn) {
    loginBtn.addEventListener('click', async () => {
      loginBtn.disabled = true;
      try {
        await signInWithGoogle();
      } catch {
        setNotice('Google 로그인에 실패했습니다. 팝업 차단 여부와 네트워크를 확인해 주세요.');
        loginBtn.disabled = false;
      }
    });
  }

  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      logoutBtn.disabled = true;
      try {
        await signOutUser();
      } catch {
        setNotice('로그아웃 중 문제가 발생했습니다. 다시 시도해 주세요.');
        logoutBtn.disabled = false;
      }
    });
  }
}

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
  currentView = 'home';
  stopSpeech();
  const wrongCount = getWrongWords().length;
  const summary = getHomeDashboardSummary();

  const cardsHtml = COURSES.map((course) => {
    const info = summary.perCourse[course.id];
    return `
      <button
        type="button"
        class="course-card"
        data-course-id="${escapeHtml(course.id)}"
      >
        <span class="course-name">${escapeHtml(course.name)}</span>
        <span class="course-desc">${escapeHtml(course.description)}</span>
        <span class="course-meta">
          수준: ${escapeHtml(info.level.label)} · 외운 단어 ${Number(info.memorized)}개 · 복습 ${Number(info.dueToday)}개
        </span>
      </button>
    `;
  }).join('');

  appEl.innerHTML = `
    <div class="app-container">
      ${renderNoticeHtml()}
      ${renderAuthBarHtml()}
      <header class="page-header">
        <h1 class="page-title">영어 단어 학습</h1>
        <p class="page-subtitle">학습할 과정을 선택하세요.</p>
      </header>
      <section class="home-stats" aria-label="학습 현황 요약">
        <div class="stat-box">
          <span class="stat-label">수준</span>
          <span class="stat-value">${escapeHtml(summary.overallLevelLabel)}</span>
        </div>
        <div class="stat-box">
          <span class="stat-label">외운 단어</span>
          <span class="stat-value">${Number(summary.memorizedTotal)}개</span>
        </div>
        <div class="stat-box">
          <span class="stat-label">오늘 복습</span>
          <span class="stat-value">${Number(summary.dueTodayTotal)}개</span>
        </div>
      </section>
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

  bindNoticeClose();
  bindAuthEvents();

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
  currentView = 'other';
  const wrongWords = getWrongWords();
  if (wrongWords.length === 0) {
    appEl.innerHTML = `
      <div class="app-container">
        ${renderNoticeHtml()}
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
    bindNoticeClose();
    document.getElementById('back-to-home').addEventListener('click', renderHome);
    return;
  }

  renderQuizView({
    container: appEl,
    title: '틀린 단어 복습',
    course: { id: 'review', name: '틀린 단어 복습' },
    words: wrongWords,
    isReview: true,
    onBack: renderHome,
    onSaveError: setNotice,
  });
}

async function renderDaySelect() {
  if (!selectedCourse) {
    renderHome();
    return;
  }
  currentView = 'day';

  appEl.innerHTML = `
    <div class="app-container">
      ${renderNoticeHtml()}
      <div class="top-bar">
        <button type="button" class="back-btn" id="back-to-home">
          ← 뒤로가기
        </button>
      </div>
      <header class="page-header">
        <h1 class="page-title">${escapeHtml(selectedCourse.name)} · Day 선택</h1>
        <p class="page-subtitle">${escapeHtml(selectedCourse.description)}</p>
      </header>
      <section class="day-placeholder" aria-live="polite">
        단어 목록을 불러오는 중입니다...
      </section>
    </div>
  `;

  bindNoticeClose();

  document.getElementById('back-to-home').addEventListener('click', () => {
    selectedCourse = null;
    renderHome();
  });

  try {
    const allWords = await loadCourseWords(selectedCourse.id);
    if (!selectedCourse || currentView !== 'day') return;

    const completedDays = getCompletedDays(selectedCourse.id);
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
        const isDone = completedDays.includes(day);
        const safeDay = Number(day);
        return `
          <div class="day-card">
            <div class="day-card-info">
              <span class="day-title">Day ${safeDay} ${isDone ? '✓' : ''}</span>
              <span class="day-count">${count}개</span>
            </div>
            <div class="day-card-actions">
              <button
                type="button"
                class="day-action-btn"
                data-action="study"
                data-day="${safeDay}"
              >
                단어 카드
              </button>
              <button
                type="button"
                class="day-action-btn day-action-quiz"
                data-action="quiz"
                data-day="${safeDay}"
              >
                뜻 퀴즈
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    const todayPlan = buildTodayStudyWords(selectedCourse.id, allWords, 20);
    const todayCount = todayPlan.words.length;
    const modeNote = todayPlan.levelInfo.mixChoiceReview
      ? ' · 객관식 복습 포함'
      : '';
    const todaySub =
      todayCount > 0
        ? `복습 ${todayPlan.dueUsed}개 · 새 단어 ${todayPlan.newUsed}개 (총 ${todayCount}문제${modeNote})`
        : '오늘 복습할 단어와 새 단어를 모두 마쳤습니다';

    const section = appEl.querySelector('.day-placeholder');
    section.outerHTML = `
      <section class="today-study-section" aria-label="오늘의 학습">
        <button
          type="button"
          class="today-study-btn"
          id="today-study-btn"
          ${todayCount === 0 ? 'disabled' : ''}
        >
          <span class="course-name">오늘의 학습 · ${escapeHtml(todayPlan.levelInfo.label)}</span>
          <span class="course-desc">${escapeHtml(todaySub)}</span>
        </button>
      </section>
      <section class="day-grid" aria-label="Day 목록">
        ${dayCardsHtml}
      </section>
    `;

    const todayBtn = document.getElementById('today-study-btn');
    if (todayBtn && todayCount > 0) {
      todayBtn.addEventListener('click', () => {
        currentView = 'other';
        renderQuizView({
          container: appEl,
          title: `${selectedCourse.name} · 오늘의 학습`,
          course: selectedCourse,
          words: todayPlan.words,
          poolWords: allWords,
          mixChoiceReview: todayPlan.levelInfo.mixChoiceReview,
          onBack: renderDaySelect,
          onSaveError: setNotice,
        });
      });
    }

    appEl.querySelectorAll('.day-action-btn').forEach((button) => {
      button.addEventListener('click', () => {
        currentView = 'other';
        const day = Number(button.dataset.day);
        const dayWords = allWords.filter((item) => item.day === day);
        if (button.dataset.action === 'quiz') {
          renderQuizView({
            container: appEl,
            title: `${selectedCourse.name} · Day ${day} 퀴즈`,
            course: selectedCourse,
            day,
            words: dayWords,
            onBack: renderDaySelect,
            onSaveError: setNotice,
          });
        } else {
          renderStudyView({
            container: appEl,
            course: selectedCourse,
            day,
            words: dayWords,
            onBack: renderDaySelect,
            onSaveError: setNotice,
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

onAuthChange(async (user) => {
  currentUser = user;
  if (!user) {
    syncedUid = null;
    if (currentView === 'home') renderHome();
    return;
  }

  if (syncedUid !== user.uid) {
    syncedUid = user.uid;
    try {
      await syncOnSignIn(user.uid);
    } catch {
      setNotice(
        '클라우드 기록을 불러오거나 합치는 데 실패했습니다. 기기(로컬) 기록으로 계속 학습할 수 있습니다.'
      );
    }
  }

  if (currentView === 'home') {
    renderHome();
  } else if (currentView === 'day') {
    renderDaySelect();
  }
});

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
