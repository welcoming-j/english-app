import {
  renderDialogueView,
  renderQuizView,
  renderStudyView,
  stopSpeech,
} from './study.js';
import {
  TRAVEL_PLACES,
  buildStone4Words,
  buildTodayStudyWords,
  getCompletedDays,
  getCurrentFrontierStone,
  getDailyGoalMinutes,
  getHomeDashboardSummary,
  getLastStudyLocation,
  getSelectedTravelDest,
  getSelectedTravelTrack,
  getTravelMap,
  getWeeklyStats,
  getWrongWords,
  isSoundEnabled,
  isStoneUnlocked,
  recordStoneResult,
  setDailyGoalMinutes,
  setLastStudyLocation,
  setSelectedTravelDest,
  setSelectedTravelTrack,
  setSoundEnabled,
  syncOnSignIn,
} from './storage.js';
import {
  onAuthChange,
  signInWithGoogle,
  signOutUser,
} from './firebase.js';

const COURSES = [
  { id: 'middle', name: '중학', description: '중학교 필수 기초 어휘', defaultTotal: 120 },
  { id: 'csat', name: '수능', description: '수능 대비 핵심 어휘', defaultTotal: 120 },
  { id: 'toeic', name: '토익', description: '토익 빈출 실전 어휘', defaultTotal: 120 },
  { id: 'travel', name: '여행회화', description: '여행 상황별 필수 표현', defaultTotal: 300 },
];

const appEl = document.getElementById('app');
const courseCache = new Map();

let selectedCourse = null;
let currentUser = null;
let currentView = 'home'; // 'home' | 'day' | 'travel' | 'review' | 'passport' | 'quiz'
let activeTab = 'study'; // 'study' | 'travel' | 'review' | 'passport'
let noticeMessage = '';
let syncedUid = null;
let justAdvancedTo = null;
let dialoguesCache = null;
let travelExtraCache = null;

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function loadDialogues() {
  if (dialoguesCache) return dialoguesCache;
  try {
    const res = await fetch('data/dialogues.json');
    if (!res.ok) return [];
    dialoguesCache = await res.json();
    return Array.isArray(dialoguesCache) ? dialoguesCache : [];
  } catch {
    return [];
  }
}

async function loadTravelExtra() {
  if (travelExtraCache) return travelExtraCache;
  try {
    const res = await fetch('data/travel-extra.json');
    if (!res.ok) return { regional: [], advanced: [] };
    travelExtraCache = await res.json();
    return travelExtraCache || { regional: [], advanced: [] };
  } catch {
    return { regional: [], advanced: [] };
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

async function ensureAllCoursesLoaded() {
  await Promise.all(
    COURSES.map((c) => loadCourseWords(c.id).catch(() => []))
  );
}

function setNotice(message) {
  noticeMessage = message;
  const existing = document.getElementById('app-notice');
  if (existing) {
    if (!message) existing.remove();
    else existing.querySelector('.notice-text').textContent = message;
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

function renderAuthActionHtml() {
  const soundIcon = isSoundEnabled() ? '🔊' : '🔇';
  const soundBtn = `
    <button type="button" class="btn-secondary btn-top" id="home-sound-btn" aria-label="효과음 켜고 끄기" title="효과음 켜기/끄기">
      ${soundIcon}
    </button>
  `;
  if (currentUser) {
    const label = currentUser.displayName || currentUser.email || '로그인됨';
    return `
      <div class="auth-actions" aria-label="계정 상태">
        ${soundBtn}
        <span class="auth-user-pill" title="${escapeHtml(label)}">${escapeHtml(label)}</span>
        <button type="button" class="btn-secondary btn-top" id="logout-btn">
          로그아웃
        </button>
      </div>
    `;
  }
  return `
    <div class="auth-actions" aria-label="계정 상태">
      ${soundBtn}
      <button type="button" class="btn-primary btn-top" id="login-btn">
        Google 로그인
      </button>
    </div>
  `;
}

function bindAuthEvents() {
  document.getElementById('home-sound-btn')?.addEventListener('click', (e) => {
    const next = !isSoundEnabled();
    setSoundEnabled(next);
    e.currentTarget.textContent = next ? '🔊' : '🔇';
  });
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

function renderBottomNavHtml() {
  const tabs = [
    { id: 'study', label: '학습', icon: '📚' },
    { id: 'travel', label: '여행 지도', icon: '🗺️' },
    { id: 'review', label: '복습', icon: '🔁' },
    { id: 'passport', label: '내 여권', icon: '🛂' },
  ];

  return `
    <nav class="bottom-nav" aria-label="하단 메뉴">
      ${tabs
        .map(
          (t) => `
          <button
            type="button"
            class="bottom-nav-btn ${activeTab === t.id ? 'is-active' : ''}"
            data-nav-tab="${t.id}"
            aria-current="${activeTab === t.id ? 'page' : 'false'}"
          >
            <span class="bottom-nav-icon" aria-hidden="true">${t.icon}</span>
            <span>${t.label}</span>
          </button>
        `
        )
        .join('')}
    </nav>
  `;
}

function bindBottomNavEvents() {
  appEl.querySelectorAll('.bottom-nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.navTab;
      if (tab === 'study') {
        selectedCourse = null;
        renderHome();
      } else if (tab === 'travel') {
        selectedCourse = COURSES.find((c) => c.id === 'travel');
        renderDaySelect();
      } else if (tab === 'review') {
        renderReviewScreen();
      } else if (tab === 'passport') {
        renderPassportScreen();
      }
    });
  });
}

function getContinueSummary() {
  const last = getLastStudyLocation();
  if (last && last.courseId) {
    return last;
  }
  const travelMap = getTravelMap();
  const frontier = getCurrentFrontierStone(travelMap);
  const placeObj = TRAVEL_PLACES.find((p) => p.id === frontier.placeId);
  return {
    courseId: 'travel',
    courseName: '여행회화',
    placeId: frontier.placeId,
    stone: frontier.stone,
    meta: `${placeObj ? placeObj.name : '공항'} · ${frontier.stone}코스`,
    title: `${placeObj ? placeObj.name : '공항'} 표현 배우기`,
  };
}

async function launchContinueLocation(loc) {
  const words = await loadCourseWords(loc.courseId);
  if (loc.courseId === 'travel' && loc.placeId && loc.stone) {
    const placeObj = TRAVEL_PLACES.find((p) => p.id === loc.placeId);
    const placeWords = words.filter((item) => item.place === loc.placeId);
    const stoneWords =
      loc.stone <= 3
        ? placeWords.filter((item) => item.stone === loc.stone)
        : loc.stone === 4
          ? buildStone4Words(placeWords, 10)
          : placeWords;
    const prevFrontier = getCurrentFrontierStone(getTravelMap());
    currentView = 'quiz';
    renderQuizView({
      container: appEl,
      title: `${placeObj ? placeObj.name : ''} · ${loc.stone}코스`,
      course: COURSES.find((c) => c.id === 'travel'),
      words: stoneWords,
      poolWords: placeWords,
      noHints: loc.stone === 5,
      onQuizComplete: ({ firstTryNoHintCorrectCount }) => {
        const outcome = recordStoneResult({
          placeId: loc.placeId,
          stone: loc.stone,
          firstTryNoHintCorrectCount,
        });
        if (outcome.passed) {
          const nextFrontier = getCurrentFrontierStone(getTravelMap());
          if (
            nextFrontier.placeId !== prevFrontier.placeId ||
            nextFrontier.stone !== prevFrontier.stone
          ) {
            justAdvancedTo = nextFrontier;
          }
        }
        return outcome;
      },
      onBack: renderHome,
      onSaveError: setNotice,
    });
    return;
  }

  const course = COURSES.find((c) => c.id === loc.courseId) || COURSES[0];
  const day = loc.day || 1;
  const dayWords = words.filter((w) => w.day === day);
  currentView = 'quiz';
  renderQuizView({
    container: appEl,
    title: `${course.name} · Day ${day} 퀴즈`,
    course,
    day,
    words: dayWords.length > 0 ? dayWords : words.slice(0, 10),
    poolWords: words,
    onBack: renderHome,
    onSaveError: setNotice,
  });
}

function renderHome() {
  activeTab = 'study';
  currentView = 'home';
  stopSpeech();

  const summary = getHomeDashboardSummary();
  const weekly = getWeeklyStats();
  const dailyGoal = getDailyGoalMinutes();
  const continueInfo = getContinueSummary();
  const allLoaded = COURSES.every((c) => courseCache.has(c.id));

  const weekDotsHtml = [0, 1, 2, 3, 4, 5, 6]
    .map(
      (i) =>
        `<span class="week-dot ${i < weekly.days.length ? 'is-filled' : ''}" aria-hidden="true"></span>`
    )
    .join('');

  const cardsHtml = COURSES.map((course) => {
    const info = summary.perCourse[course.id];
    const totalWords = courseCache.has(course.id)
      ? courseCache.get(course.id).length
      : course.defaultTotal;
    const pct =
      totalWords > 0
        ? Math.min(100, Math.round((info.memorized / totalWords) * 100))
        : 0;

    return `
      <button
        type="button"
        class="course-card"
        data-course-id="${escapeHtml(course.id)}"
      >
        <div class="course-card-top">
          <div>
            <span class="course-name">${escapeHtml(course.name)}</span>
            <span class="course-desc">${escapeHtml(course.description)}</span>
          </div>
          <span class="course-arrow" aria-hidden="true">→</span>
        </div>
        <div class="course-progress-row">
          <div class="course-progress-text">
            <span>진행률 ${pct}%</span>
            <span>${Number(info.memorized)} / ${Number(totalWords)}</span>
          </div>
          <div class="progress-track" aria-hidden="true">
            <div class="progress-fill" style="width: ${pct}%"></div>
          </div>
        </div>
      </button>
    `;
  }).join('');

  appEl.innerHTML = `
    <div class="app-container has-bottom-nav">
      ${renderNoticeHtml()}
      <header class="home-header-row">
        <h1 class="page-title">오늘도 출발해 볼까요?</h1>
        ${renderAuthActionHtml()}
      </header>

      <section class="continue-card" aria-label="이어서 하기">
        <span class="continue-meta">${escapeHtml(continueInfo.meta || continueInfo.courseName)}</span>
        <h2 class="continue-title">${escapeHtml(continueInfo.title || '이어서 학습하기')}</h2>
        <button type="button" class="continue-btn" id="continue-study-btn">
          이어서 하기 ▶
        </button>
      </section>

      <section class="home-card" aria-label="이번 주 학습일">
        <h2 class="home-card-title">이번 주 ${Math.min(weekly.days.length, 7)} / 7일</h2>
        <div class="week-dots" role="img" aria-label="이번 주 학습 ${weekly.days.length}일">
          ${weekDotsHtml}
        </div>
        <p class="home-card-sub">하루 쉬어도 괜찮아요</p>
      </section>

      <section class="home-card" aria-label="하루 목표">
        <h2 class="home-card-title">하루 목표</h2>
        <div class="goal-segment" role="group" aria-label="하루 목표 시간 선택">
          ${[3, 5, 10]
            .map(
              (m) => `
              <button
                type="button"
                class="goal-btn ${dailyGoal === m ? 'is-selected' : ''}"
                data-goal-min="${m}"
                aria-pressed="${dailyGoal === m}"
              >
                ${m}분
              </button>
            `
            )
            .join('')}
        </div>
      </section>

      <section class="home-card" aria-label="이번 주 늘어난 실력">
        <h2 class="home-card-title">이번 주 늘어난 실력</h2>
        <p class="home-card-sub">
          새로 외운 표현 ${Number(weekly.newCount)}개 · 다시 맞힌 표현 ${Number(weekly.reviewCount)}개
        </p>
      </section>

      <section class="course-section" aria-label="과정 선택">
        <div class="course-section-header">
          <h2 class="course-section-title">과정 선택</h2>
          <span class="course-section-hint">눌러서 학습 화면으로 이동</span>
        </div>
        <div class="course-grid">
          ${cardsHtml}
        </div>
      </section>
    </div>
    ${renderBottomNavHtml()}
  `;

  bindNoticeClose();
  bindAuthEvents();
  bindBottomNavEvents();

  document
    .getElementById('continue-study-btn')
    .addEventListener('click', () => {
      launchContinueLocation(continueInfo);
    });

  appEl.querySelectorAll('.goal-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      setDailyGoalMinutes(Number(btn.dataset.goalMin));
      renderHome();
    });
  });

  appEl.querySelectorAll('.course-card').forEach((button) => {
    button.addEventListener('click', () => {
      const course = COURSES.find((c) => c.id === button.dataset.courseId);
      if (course) {
        selectedCourse = course;
        renderDaySelect();
      }
    });
  });

  if (!allLoaded) {
    ensureAllCoursesLoaded().then(() => {
      if (currentView === 'home') {
        renderHome();
      }
    });
  }
}

function renderReviewScreen() {
  activeTab = 'review';
  currentView = 'review';
  stopSpeech();
  const wrongWords = getWrongWords();
  if (wrongWords.length === 0) {
    appEl.innerHTML = `
      <div class="app-container has-bottom-nav">
        ${renderNoticeHtml()}
        <h1 class="page-title">틀린 단어 복습</h1>
        <section class="day-placeholder">
          틀린 단어가 아직 없습니다. 퀴즈를 풀다 틀린 단어가 여기에 저장됩니다.
        </section>
      </div>
      ${renderBottomNavHtml()}
    `;
    bindNoticeClose();
    bindBottomNavEvents();
    return;
  }

  currentView = 'quiz';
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

function renderPassportScreen() {
  activeTab = 'passport';
  currentView = 'passport';
  stopSpeech();
  const travelMap = getTravelMap();
  const weekly = getWeeklyStats();
  const earnedCount = Object.keys(travelMap.stamps || {}).length;

  const stampsHtml = TRAVEL_PLACES.map((place) => {
    const stamp = travelMap.stamps?.[place.id];
    return `
      <div class="passport-stamp-card ${stamp ? 'is-earned' : 'is-empty'}">
        <div class="passport-stamp-icon" aria-hidden="true">${place.icon}</div>
        <div class="passport-stamp-title">${escapeHtml(place.stampTitle)}</div>
        <div class="passport-stamp-date">
          ${stamp ? `획득일: ${escapeHtml(stamp.date)}` : '아직 미획득'}
        </div>
      </div>
    `;
  }).join('');

  const souvenirsHtml = TRAVEL_PLACES.map((place) => {
    const stamp = travelMap.stamps?.[place.id];
    const hasSouvenir = Boolean(stamp);
    return `
      <div class="passport-stamp-card ${hasSouvenir ? 'is-earned' : 'is-empty'}">
        <div class="passport-stamp-icon" aria-hidden="true">${hasSouvenir ? place.souvenirIcon : '🎁'}</div>
        <div class="passport-stamp-title">${escapeHtml(place.souvenir)}</div>
        <div class="passport-stamp-date">${hasSouvenir ? '수집 완료' : '미수집'}</div>
      </div>
    `;
  }).join('');

  appEl.innerHTML = `
    <div class="app-container has-bottom-nav">
      ${renderNoticeHtml()}
      <div class="top-bar">
        <h1 class="page-title">내 여권</h1>
        <span class="progress-badge">도장 ${earnedCount} / ${TRAVEL_PLACES.length}</span>
      </div>

      <section class="home-card" aria-label="이번 주 학습일">
        <h2 class="home-card-title">이번 주 학습일</h2>
        <p class="home-card-sub">
          이번 주 ${Math.min(weekly.days.length, 7)} / 7일 학습했어요 (하루 쉬어도 괜찮아요)
        </p>
      </section>

      <h2 class="home-card-title">여권 도장</h2>
      <section class="passport-grid" aria-label="여권 도장 목록">
        ${stampsHtml}
      </section>

      <h2 class="home-card-title">기념품 모음</h2>
      <section class="passport-grid" aria-label="기념품 목록">
        ${souvenirsHtml}
      </section>
    </div>
    ${renderBottomNavHtml()}
  `;

  bindNoticeClose();
  bindBottomNavEvents();
}

function renderPlaceStones(placeObj, allWords, dialogues = [], travelExtra = { regional: [], advanced: [] }) {
  activeTab = 'travel';
  currentView = 'travel';
  const travelMap = getTravelMap();
  const frontier = getCurrentFrontierStone(travelMap);
  const placeIndex = TRAVEL_PLACES.findIndex((p) => p.id === placeObj.id);
  const stamp = travelMap.stamps?.[placeObj.id];
  const placeDialogues = dialogues.filter((d) => d.place === placeObj.id);
  const advancedWords = (travelExtra.advanced || []).filter(
    (w) => w.place === placeObj.id
  );

  const stonesHtml = [1, 2, 3, 4, 5]
    .map((stone) => {
      const unlocked = isStoneUnlocked(travelMap, placeIndex, stone);
      const stars = travelMap.stones?.[`${placeObj.id}-${stone}`]?.stars || 0;
      const isCurrent =
        frontier.placeId === placeObj.id && frontier.stone === stone;
      const isJumping =
        justAdvancedTo &&
        justAdvancedTo.placeId === placeObj.id &&
        justAdvancedTo.stone === stone;

      const stoneLabel =
        stone === 4 ? '4·복습' : stone === 5 ? '5·도장' : `${stone}코스`;
      const statusText = !unlocked
        ? '🔒'
        : stars > 0
          ? '★'.repeat(stars)
          : '도전';
      const stateClass = !unlocked
        ? 'is-locked'
        : stars > 0
          ? 'is-completed'
          : 'is-available';

      return `
        <div class="stone-slot">
          <button
            type="button"
            class="stone-btn ${stateClass}"
            data-place-id="${escapeHtml(placeObj.id)}"
            data-stone="${stone}"
            ${unlocked ? '' : 'disabled'}
            aria-label="${escapeHtml(placeObj.name)} ${stone}코스 ${!unlocked ? '잠김' : stars > 0 ? `완료 별 ${stars}개` : '도전 가능'}"
          >
            ${
              isCurrent
                ? `<span class="stone-character ${isJumping ? 'is-jumping' : ''}" aria-hidden="true">🧳</span>`
                : ''
            }
            <span class="stone-num">${stoneLabel}</span>
            <span class="stone-status">${statusText}</span>
          </button>
        </div>
      `;
    })
    .join('');

  appEl.innerHTML = `
    <div class="app-container has-bottom-nav">
      ${renderNoticeHtml()}
      <div class="top-bar">
        <button type="button" class="back-btn" id="back-to-map">
          ← 지도로
        </button>
        ${
          stamp
            ? `<span class="place-stamp-pill">✓ ${escapeHtml(stamp.title)}</span>`
            : `<span class="place-stamp-pending">도장 미획득</span>`
        }
      </div>

      <h1 class="page-title">${placeObj.icon} ${escapeHtml(placeObj.name)}</h1>
      <p class="page-subtitle">힌트 없이 7개 이상 맞히면 다음 여정이 열립니다.</p>

      <section class="place-section">
        <div class="stone-path">
          ${stonesHtml}
        </div>
        ${
          advancedWords.length > 0
            ? `
              <button
                type="button"
                class="btn-secondary dialogue-mission-btn"
                id="start-advanced-btn"
              >
                <span>✨ 심화 코스: 정중한 문장 (10문제 / 총 ${advancedWords.length}문제)</span>
                <span class="today-start-count">도전 →</span>
              </button>
            `
            : ''
        }
        ${placeDialogues
          .map((dlg) => {
            const done = Boolean(travelMap.dialogues?.[dlg.id]?.passed);
            return `
              <button
                type="button"
                class="${stamp ? 'btn-primary' : 'btn-secondary'} dialogue-mission-btn"
                data-dialogue-id="${escapeHtml(dlg.id)}"
                ${stamp ? '' : 'disabled'}
              >
                <span>💬 대화 미션: ${escapeHtml(dlg.title)}</span>
                <span class="today-start-count">
                  ${!stamp ? '🔒 도장 필요' : done ? '성공 ✓' : '도전'}
                </span>
              </button>
            `;
          })
          .join('')}
      </section>
    </div>
    ${renderBottomNavHtml()}
  `;

  justAdvancedTo = null;
  bindNoticeClose();
  bindBottomNavEvents();

  document.getElementById('back-to-map').addEventListener('click', () => {
    renderTravelMap(allWords, dialogues, travelExtra);
  });

  document.getElementById('start-advanced-btn')?.addEventListener('click', () => {
    currentView = 'quiz';
    renderQuizView({
      container: appEl,
      title: `${placeObj.name} · 심화 코스`,
      course: selectedCourse,
      words: advancedWords,
      poolWords: [...allWords, ...advancedWords],
      onBack: () => renderPlaceStones(placeObj, allWords, dialogues, travelExtra),
      onSaveError: setNotice,
    });
  });

  appEl
    .querySelectorAll('.dialogue-mission-btn:not(:disabled)')
    .forEach((btn) => {
      btn.addEventListener('click', () => {
        const dlg = dialogues.find((d) => d.id === btn.dataset.dialogueId);
        if (!dlg) return;
        currentView = 'quiz';
        renderDialogueView({
          container: appEl,
          dialogue: dlg,
          onBack: () => renderPlaceStones(placeObj, allWords, dialogues, travelExtra),
          onSaveError: setNotice,
        });
      });
    });

  appEl.querySelectorAll('.stone-btn:not(:disabled)').forEach((btn) => {
    btn.addEventListener('click', () => {
      const stone = Number(btn.dataset.stone);
      const placeWords = allWords.filter((item) => item.place === placeObj.id);

      setLastStudyLocation({
        courseId: 'travel',
        courseName: '여행회화',
        placeId: placeObj.id,
        stone,
        meta: `${placeObj.name} · ${stone}코스`,
        title: `${placeObj.name} 표현 배우기`,
      });

      const stoneWords =
        stone <= 3
          ? placeWords.filter((item) => item.stone === stone)
          : stone === 4
            ? buildStone4Words(placeWords, 10)
            : placeWords;

      const prevFrontier = getCurrentFrontierStone(getTravelMap());
      currentView = 'quiz';

      renderQuizView({
        container: appEl,
        title: `${placeObj.name} · ${stone}코스`,
        course: selectedCourse,
        words: stoneWords,
        poolWords: placeWords,
        noHints: stone === 5,
        onQuizComplete: ({ firstTryNoHintCorrectCount }) => {
          const outcome = recordStoneResult({
            placeId: placeObj.id,
            stone,
            firstTryNoHintCorrectCount,
          });
          if (outcome.passed) {
            const nextFrontier = getCurrentFrontierStone(getTravelMap());
            if (
              nextFrontier.placeId !== prevFrontier.placeId ||
              nextFrontier.stone !== prevFrontier.stone
            ) {
              justAdvancedTo = nextFrontier;
            }
          }
          return outcome;
        },
        onBack: () => renderPlaceStones(placeObj, allWords, dialogues, travelExtra),
        onSaveError: setNotice,
      });
    });
  });
}

const WORLD_DESTINATIONS = [
  { id: 'usa', name: '미국', goLabel: '미국으로 여행하기', city: '뉴욕', flag: '🇺🇸', theme: '공항·호텔 체크인' },
  { id: 'canada', name: '캐나다', goLabel: '캐나다로 여행하기', city: '밴쿠버', flag: '🇨🇦', theme: '여권 분실·긴급 대처' },
  { id: 'uk', name: '영국', goLabel: '영국으로 여행하기', city: '런던', flag: '🇬🇧', theme: '입국심사·길 찾기' },
  { id: 'australia', name: '호주', goLabel: '호주로 여행하기', city: '시드니', flag: '🇦🇺', theme: '식당 주문·쇼핑' },
];

const COUNTRY_TRACKS = {
  usa: [
    {
      id: 'all',
      label: '전체 여정',
      desc: '공항부터 병원·약국까지 10곳 순서대로',
      places: ['airport', 'immigration', 'hotel', 'restaurant', 'directions', 'shopping', 'cafe', 'transit', 'sightseeing', 'hospital'],
    },
    {
      id: 'usa_airport_hotel',
      label: '공항 → 호텔·델리',
      desc: '뉴욕 공항 도착 후 택시 타고 호텔 체크인',
      places: ['airport', 'transit', 'directions', 'hotel'],
      dialogueId: 'd001',
    },
    {
      id: 'usa_convenience',
      label: '편의점·약국 쇼핑',
      desc: '미국 편의점·약국에서 생필품과 약 사기',
      places: ['shopping', 'hospital'],
      keywords: ['pharmacy', 'medication', 'battery', 'snack', 'water', 'tax', 'receipt'],
      dialogueId: 'd019',
    },
    {
      id: 'usa_outlet_tip',
      label: '아울렛 & 팁 계산',
      desc: '미국 아울렛 쇼핑과 식당 팁·세금 계산',
      places: ['restaurant', 'shopping'],
      dialogueId: 'd004',
    },
  ],
  canada: [
    {
      id: 'all',
      label: '전체 여정',
      desc: '공항부터 병원·약국까지 10곳 순서대로',
      places: ['airport', 'immigration', 'hotel', 'restaurant', 'directions', 'shopping', 'cafe', 'transit', 'sightseeing', 'hospital'],
    },
    {
      id: 'ca_airport_restroom',
      label: '공항 화장실 → 호텔',
      desc: '밴쿠버 공항 화장실(washroom)·스카이트레인·숙소',
      places: ['airport', 'directions', 'hotel'],
      keywords: ['washroom', 'restroom', 'skytrain', 'cabin', 'airport', 'hotel', 'check in'],
      dialogueId: 'd002',
    },
    {
      id: 'ca_park_rental',
      label: '국립공원 렌터카·길 찾기',
      desc: '캐나다 렌터카 인수·공원 패스·길 묻기',
      places: ['transit', 'directions', 'sightseeing'],
      dialogueId: 'd016',
    },
    {
      id: 'ca_cafe_winter',
      label: '카페(더블더블) & 쇼핑',
      desc: '캐나다 카페 주문과 방한용품 쇼핑',
      places: ['cafe', 'shopping'],
      dialogueId: 'd013',
    },
  ],
  uk: [
    {
      id: 'all',
      label: '전체 여정',
      desc: '공항부터 병원·약국까지 10곳 순서대로',
      places: ['airport', 'immigration', 'hotel', 'restaurant', 'directions', 'shopping', 'cafe', 'transit', 'sightseeing', 'hospital'],
    },
    {
      id: 'uk_tube_hotel',
      label: '히드로 공항 → 튜브·호텔',
      desc: '런던 입국심사·지하철 튜브(오이스터 카드)·호텔',
      places: ['airport', 'immigration', 'transit', 'hotel'],
      dialogueId: 'd003',
    },
    {
      id: 'uk_pub_takeaway',
      label: '펍·애프터눈 티 & 계산',
      desc: '영국식 식당 주문·포장(takeaway)·계산서',
      places: ['restaurant', 'cafe'],
      dialogueId: 'd010',
    },
    {
      id: 'uk_museum_book',
      label: '박물관·서점 & 길 찾기',
      desc: '런던 박물관 무료 입장·서점(bookshop)·길 묻기',
      places: ['sightseeing', 'directions', 'shopping'],
      dialogueId: 'd017',
    },
  ],
  australia: [
    {
      id: 'all',
      label: '전체 여정',
      desc: '공항부터 병원·약국까지 10곳 순서대로',
      places: ['airport', 'immigration', 'hotel', 'restaurant', 'directions', 'shopping', 'cafe', 'transit', 'sightseeing', 'hospital'],
    },
    {
      id: 'au_tram_hotel',
      label: '시드니 공항 → 트램·호텔',
      desc: '시드니 공항·시티 트램·항구 페리·호텔',
      places: ['airport', 'transit', 'directions', 'hotel'],
      dialogueId: 'd007',
    },
    {
      id: 'au_beach_safety',
      label: '해변 투어 & 약국·응급',
      desc: '선크림·산호초 투어·햇볕 화상 약국',
      places: ['sightseeing', 'hospital'],
      dialogueId: 'd018',
    },
    {
      id: 'au_brunch_shop',
      label: '브런치(플랫화이트) & 쇼핑',
      desc: '호주 브런치 카페 주문과 기념품 쇼핑',
      places: ['cafe', 'restaurant', 'shopping'],
      dialogueId: 'd014',
    },
  ],
};

let flightFromId = null;

function renderTravelMap(allWords, dialogues = [], travelExtra = { regional: [], advanced: [] }) {
  activeTab = 'travel';
  currentView = 'travel';
  const travelMap = getTravelMap();
  const frontier = getCurrentFrontierStone(travelMap);
  const selectedDestId = getSelectedTravelDest();
  const selectedTrackId = getSelectedTravelTrack();
  const activeDest =
    WORLD_DESTINATIONS.find((d) => d.id === selectedDestId) || WORLD_DESTINATIONS[0];
  const regionalWords = (travelExtra.regional || []).filter(
    (w) => w.region === activeDest.id
  );
  const countryTracks = [
    ...(COUNTRY_TRACKS[activeDest.id] || COUNTRY_TRACKS.usa),
    ...(regionalWords.length > 0
      ? [
          {
            id: 'regional',
            label: activeDest.goLabel,
            desc: `${activeDest.name} 현지 문화·특화 표현 (10문제 / 총 ${regionalWords.length}문제)`,
            places: TRAVEL_PLACES.map((p) => p.id),
            isRegional: true,
          },
        ]
      : []),
  ];
  const activeTrack =
    countryTracks.find((t) => t.id === selectedTrackId) || countryTracks[0];

  const isFlying = Boolean(flightFromId);
  flightFromId = null;

  const subwayStations = [
    { id: 'origin', name: '서울', flag: '🇰🇷', selectable: false },
    ...WORLD_DESTINATIONS.map((d) => ({ ...d, selectable: true })),
  ];

  const subwayHtml = subwayStations
    .map((st) => {
      const isActive = st.id === activeDest.id;
      if (!st.selectable) {
        return `
          <div class="subway-station is-origin">
            <span class="subway-dot"></span>
            <span class="subway-label">${st.flag} ${st.name}</span>
          </div>
        `;
      }
      return `
        <button
          type="button"
          class="subway-station ${isActive ? 'is-active' : ''}"
          data-dest-id="${st.id}"
          aria-label="${st.name} ${st.city}"
        >
          ${isActive ? `<span class="subway-plane ${isFlying ? 'is-flying' : ''}" aria-hidden="true">✈️</span>` : ''}
          <span class="subway-dot"></span>
          <span class="subway-label">${st.flag} ${st.name}</span>
        </button>
      `;
    })
    .join('');

  const tracksHtml = countryTracks
    .map(
      (track) => `
      <button
        type="button"
        class="track-chip ${track.id === activeTrack.id ? 'is-selected' : ''}"
        data-track-id="${track.id}"
      >
        ${escapeHtml(track.label)}
      </button>
    `
    )
    .join('');

  const visiblePlaces = TRAVEL_PLACES.filter((p) =>
    activeTrack.places.includes(p.id)
  );

  const nodesHtml = visiblePlaces
    .map((place) => {
      const placeIndex = TRAVEL_PLACES.findIndex((p) => p.id === place.id);
      const unlocked = isStoneUnlocked(travelMap, placeIndex, 1);
      const stamp = travelMap.stamps?.[place.id];
      const stone5Stars = travelMap.stones?.[`${place.id}-5`]?.stars || 0;
      const isCurrent = frontier.placeId === place.id;
      const doneCourses = [1, 2, 3, 4, 5].filter(
        (s) => (travelMap.stones?.[`${place.id}-${s}`]?.stars || 0) > 0
      ).length;

      let stateClass = 'is-locked';
      let statusLine = '이전 장소 완료 시 열림';
      if (stamp) {
        stateClass = 'is-completed';
        statusLine = `도장 획득 ${'★'.repeat(Math.max(1, stone5Stars))}`;
      } else if (isCurrent || unlocked) {
        stateClass = 'is-current';
        statusLine = isCurrent
          ? `현재 위치 · ${frontier.stone} / 5코스`
          : '도전 가능';
      }

      const dotsHtml = [1, 2, 3, 4, 5]
        .map(
          (s) =>
            `<span class="route-mini-dot ${(travelMap.stones?.[`${place.id}-${s}`]?.stars || 0) > 0 ? 'is-done' : ''}"></span>`
        )
        .join('');

      return `
        <div class="route-stop ${stateClass}">
          <div class="route-marker" aria-hidden="true">
            ${unlocked ? place.icon : '🔒'}
          </div>
          <button
            type="button"
            class="route-card ${stateClass}"
            data-place-id="${escapeHtml(place.id)}"
            ${unlocked ? '' : 'disabled'}
            aria-label="${escapeHtml(place.name)} ${statusLine}"
          >
            <div class="route-card-main">
              <span class="route-name">${escapeHtml(place.name)}</span>
              <span class="route-status">${statusLine}</span>
              <div class="route-mini-dots" aria-label="완료 코스 ${doneCourses} / 5">${dotsHtml}</div>
            </div>
            <span class="route-action-pill" aria-hidden="true">
              ${!unlocked ? '잠김' : stamp ? '다시 보기' : '출발 →'}
            </span>
          </button>
        </div>
      `;
    })
    .join('');

  appEl.innerHTML = `
    <div class="app-container has-bottom-nav">
      ${renderNoticeHtml()}
      <div>
        <h1 class="page-title">나의 여행 지도</h1>
        <p class="page-subtitle">나라를 눌러 이동하고 상황별 트랙을 선택해 보세요.</p>
      </div>

      <section class="world-map-card" aria-label="여행 노선">
        <div class="world-map-header">
          <span class="world-location-badge">📍 내 위치: ${activeDest.flag} ${activeDest.name} (${activeDest.city})</span>
          <span class="world-theme-note">${escapeHtml(activeDest.theme)}</span>
        </div>

        <div class="subway-line" role="group" aria-label="나라별 노선도">
          ${subwayHtml}
        </div>
      </section>

      <section class="home-card" aria-label="상황 트랙 선택">
        <h2 class="home-card-title">${activeDest.flag} ${escapeHtml(activeDest.name)} 상황 트랙 선택</h2>
        <div class="track-chips" role="group" aria-label="상황 트랙">
          ${tracksHtml}
        </div>
        <p class="home-card-sub">${escapeHtml(activeTrack.desc)}</p>
        ${
          activeTrack.id !== 'all'
            ? `<button type="button" class="btn-primary" id="start-track-quiz-btn">🎯 ${escapeHtml(activeTrack.label)} ${activeTrack.isRegional ? `(10문제 / 총 ${regionalWords.length}문제)` : '풀기 (10문제)'}</button>`
            : ''
        }
      </section>

      <div class="route-timeline" aria-label="장소별 여정">
        ${nodesHtml}
      </div>
    </div>
    ${renderBottomNavHtml()}
  `;

  bindNoticeClose();
  bindBottomNavEvents();

  const selectDestination = (destId) => {
    if (destId === activeDest.id) return;
    flightFromId = activeDest.id;
    setSelectedTravelDest(destId);
    renderTravelMap(allWords, dialogues, travelExtra);
  };

  appEl.querySelectorAll('[data-dest-id]').forEach((el) => {
    el.addEventListener('click', () => selectDestination(el.dataset.destId));
  });

  appEl.querySelectorAll('[data-track-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setSelectedTravelTrack(btn.dataset.trackId);
      renderTravelMap(allWords, dialogues, travelExtra);
    });
  });

  document
    .getElementById('start-track-quiz-btn')
    ?.addEventListener('click', () => {
      if (activeTrack.isRegional) {
        currentView = 'quiz';
        renderQuizView({
          container: appEl,
          title: `${activeDest.flag} ${activeDest.goLabel}`,
          course: selectedCourse,
          words: regionalWords,
          poolWords: [...allWords, ...regionalWords],
          onBack: () => renderTravelMap(allWords, dialogues, travelExtra),
          onSaveError: setNotice,
        });
        return;
      }
      const placeWords = allWords.filter((w) =>
        activeTrack.places.includes(w.place)
      );
      let trackWords = [...regionalWords.slice(0, 5), ...placeWords];
      if (activeTrack.keywords) {
        const matched = [...regionalWords, ...allWords].filter((w) =>
          activeTrack.keywords.some((kw) =>
            `${w.word} ${w.example}`.toLowerCase().includes(kw)
          )
        );
        if (matched.length >= 6) {
          trackWords = [...matched, ...placeWords];
        }
      }
      const uniqueMap = new Map();
      for (const item of trackWords) {
        if (!uniqueMap.has(item.id)) uniqueMap.set(item.id, item);
      }
      trackWords = [...uniqueMap.values()];
      const followUpDlg = activeTrack.dialogueId
        ? dialogues.find((d) => d.id === activeTrack.dialogueId) || null
        : null;
      currentView = 'quiz';
      renderQuizView({
        container: appEl,
        title: `${activeDest.name} · ${activeTrack.label}`,
        course: selectedCourse,
        words: trackWords,
        poolWords: allWords,
        followUpDialogue: followUpDlg,
        onBack: () => renderTravelMap(allWords, dialogues, travelExtra),
        onSaveError: setNotice,
      });
    });

  appEl.querySelectorAll('.route-card:not(:disabled)').forEach((btn) => {
    btn.addEventListener('click', () => {
      const placeObj = TRAVEL_PLACES.find((p) => p.id === btn.dataset.placeId);
      if (placeObj) {
        renderPlaceStones(placeObj, allWords, dialogues, travelExtra);
      }
    });
  });
}

async function renderDaySelect() {
  if (!selectedCourse) {
    renderHome();
    return;
  }
  activeTab = selectedCourse.id === 'travel' ? 'travel' : 'study';
  currentView = 'day';

  appEl.innerHTML = `
    <div class="app-container has-bottom-nav">
      ${renderNoticeHtml()}
      <div class="top-bar">
        <button type="button" class="back-btn" id="back-to-home">
          ← 뒤로
        </button>
      </div>
      <div>
        <h1 class="page-title">${escapeHtml(selectedCourse.name)} · Day 선택</h1>
        <p class="page-subtitle">${escapeHtml(selectedCourse.description)}</p>
      </div>
      <section class="day-placeholder" aria-live="polite">
        단어 목록을 불러오는 중입니다...
      </section>
    </div>
    ${renderBottomNavHtml()}
  `;

  bindNoticeClose();
  bindBottomNavEvents();

  document.getElementById('back-to-home').addEventListener('click', () => {
    selectedCourse = null;
    renderHome();
  });

  try {
    const allWords = await loadCourseWords(selectedCourse.id);
    if (!selectedCourse || currentView !== 'day') return;

    if (selectedCourse.id === 'travel') {
      const [dialogues, travelExtra] = await Promise.all([
        loadDialogues(),
        loadTravelExtra(),
      ]);
      if (!selectedCourse || currentView !== 'day') return;
      renderTravelMap(allWords, dialogues, travelExtra);
      return;
    }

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
                class="btn-secondary day-action-btn"
                data-action="study"
                data-day="${safeDay}"
              >
                단어 카드
              </button>
              <button
                type="button"
                class="btn-primary day-action-btn"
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

    const todayPlan = buildTodayStudyWords(selectedCourse.id, allWords, 10);
    const todayCount = todayPlan.words.length;

    const section = appEl.querySelector('.day-placeholder');
    section.outerHTML = `
      <button
        type="button"
        class="btn-primary today-start-btn"
        id="today-study-btn"
        ${todayCount === 0 ? 'disabled' : ''}
      >
        <span>오늘의 학습 시작 · ${escapeHtml(todayPlan.levelInfo.label)}</span>
        <span class="today-start-count">
          ${todayCount > 0 ? `${todayCount}문제` : '완료'}
        </span>
      </button>
      <section class="day-grid" aria-label="Day 목록">
        ${dayCardsHtml}
      </section>
    `;

    const todayBtn = document.getElementById('today-study-btn');
    if (todayBtn && todayCount > 0) {
      todayBtn.addEventListener('click', () => {
        currentView = 'quiz';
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
        currentView = 'quiz';
        const day = Number(button.dataset.day);
        const dayWords = allWords.filter((item) => item.day === day);
        setLastStudyLocation({
          courseId: selectedCourse.id,
          courseName: selectedCourse.name,
          day,
          meta: `${selectedCourse.name} · Day ${day}`,
          title: `${selectedCourse.name} Day ${day} 학습`,
        });

        if (button.dataset.action === 'quiz') {
          renderQuizView({
            container: appEl,
            title: `${selectedCourse.name} · Day ${day} 퀴즈`,
            course: selectedCourse,
            day,
            words: dayWords,
            poolWords: allWords,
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
  } else if (currentView === 'day' || currentView === 'travel') {
    renderDaySelect();
  } else if (currentView === 'passport') {
    renderPassportScreen();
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
