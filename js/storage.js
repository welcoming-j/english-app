// 로컬 저장소(localStorage) 및 Firestore 동기화·복습 주기(SRS)·수준 측정 관리
import {
  fetchCourseProgress,
  getCurrentUser,
  writeCourseProgress,
} from './firebase.js';

const WRONG_WORDS_KEY = 'english_app_wrong_words';
const COMPLETED_DAYS_KEY = 'english_app_completed_days';
const WORD_STATS_KEY = 'english_app_word_stats';
const COURSE_HISTORY_KEY = 'english_app_course_history';
const TRAVEL_MAP_KEY = 'english_app_travel_map';
const DAILY_GOAL_KEY = 'english_app_daily_goal';
const LAST_STUDY_KEY = 'english_app_last_study';
const WEEKLY_STATS_KEY = 'english_app_weekly_stats';
const SOUND_ENABLED_KEY = 'english_app_sound_enabled';
const TRAVEL_DEST_KEY = 'english_app_travel_dest';
const TRAVEL_TRACK_KEY = 'english_app_travel_track';
const COURSE_IDS = ['middle', 'csat', 'toeic', 'travel'];
const STAGE_INTERVALS = [0, 1, 3, 7, 14, 30];

export const TRAVEL_PLACES = [
  { id: 'airport', name: '공항', stampTitle: '공항 마스터', icon: '✈️', souvenir: '비행기 배지', souvenirIcon: '✈️' },
  { id: 'immigration', name: '입국심사', stampTitle: '입국심사 마스터', icon: '🛂', souvenir: '여권 커버', souvenirIcon: '📘' },
  { id: 'hotel', name: '호텔', stampTitle: '호텔 마스터', icon: '🧳', souvenir: '호텔 키', souvenirIcon: '🔑' },
  { id: 'restaurant', name: '식당', stampTitle: '식당 마스터', icon: '🍽️', souvenir: '미니 메뉴판', souvenirIcon: '📜' },
  { id: 'directions', name: '길 찾기', stampTitle: '길 찾기 마스터', icon: '🧭', souvenir: '황금 나침반', souvenirIcon: '🧭' },
  { id: 'shopping', name: '쇼핑', stampTitle: '쇼핑 마스터', icon: '🛍️', souvenir: '기념품 에코백', souvenirIcon: '👜' },
  { id: 'cafe', name: '카페', stampTitle: '카페 마스터', icon: '☕', souvenir: '라떼 아트 컵', souvenirIcon: '☕' },
  { id: 'transit', name: '교통·렌터카', stampTitle: '교통 마스터', icon: '🚆', souvenir: '교통 패스', souvenirIcon: '🚆' },
  { id: 'sightseeing', name: '관광지', stampTitle: '관광 마스터', icon: '🎟️', souvenir: '관광 티켓', souvenirIcon: '🎟️' },
  { id: 'hospital', name: '병원·약국', stampTitle: '응급 마스터', icon: '🏥', souvenir: '구급 파우치', souvenirIcon: '🩹' },
];

export function getLocalDateString(offsetDays = 0) {
  const now = new Date();
  const target = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + offsetDays
  );
  const year = target.getFullYear();
  const month = String(target.getMonth() + 1).padStart(2, '0');
  const day = String(target.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function inferCourseIdFromWordId(wordId) {
  if (!wordId) return null;
  if (wordId.startsWith('tr') || wordId.startsWith('tx') || wordId.startsWith('ta')) {
    return 'travel';
  }
  if (wordId.startsWith('m')) return 'middle';
  if (wordId.startsWith('c')) return 'csat';
  if (wordId.startsWith('t')) return 'toeic';
  return null;
}

export function getWrongWords() {
  try {
    const raw = localStorage.getItem(WRONG_WORDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveWrongWords(list) {
  try {
    localStorage.setItem(WRONG_WORDS_KEY, JSON.stringify(list));
  } catch {
    // 저장소 용량 초과 등 예외 시 앱 중단 방지
  }
}

function getAllCompletedDays() {
  try {
    const raw = localStorage.getItem(COMPLETED_DAYS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getCompletedDays(courseId) {
  const all = getAllCompletedDays();
  return Array.isArray(all[courseId]) ? all[courseId] : [];
}

function saveCompletedDays(all) {
  try {
    localStorage.setItem(COMPLETED_DAYS_KEY, JSON.stringify(all));
  } catch {
    // 저장소 용량 초과 등 예외 시 앱 중단 방지
  }
}

export function markDayCompleted(courseId, day) {
  if (!courseId || typeof day !== 'number') return;
  const all = getAllCompletedDays();
  const current = Array.isArray(all[courseId]) ? all[courseId] : [];
  if (!current.includes(day)) {
    all[courseId] = [...current, day].sort((a, b) => a - b);
    saveCompletedDays(all);
  }
}

export function getAllWordStats() {
  try {
    const raw = localStorage.getItem(WORD_STATS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveAllWordStats(statsMap) {
  try {
    localStorage.setItem(WORD_STATS_KEY, JSON.stringify(statsMap));
  } catch {
    // 저장소 용량 초과 등 예외 시 앱 중단 방지
  }
}

function getAllCourseHistory() {
  try {
    const raw = localStorage.getItem(COURSE_HISTORY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveAllCourseHistory(historyMap) {
  try {
    localStorage.setItem(COURSE_HISTORY_KEY, JSON.stringify(historyMap));
  } catch {
    // 저장소 용량 초과 등 예외 시 앱 중단 방지
  }
}

export function recordCourseAttempt(courseId, isNoHintCorrect) {
  if (!COURSE_IDS.includes(courseId)) return;
  const all = getAllCourseHistory();
  const prev = Array.isArray(all[courseId]) ? all[courseId] : [];
  all[courseId] = [...prev, Boolean(isNoHintCorrect)].slice(-50);
  saveAllCourseHistory(all);
}

export function getCourseLevelInfo(courseId) {
  const all = getAllCourseHistory();
  const history = Array.isArray(all[courseId]) ? all[courseId].slice(-50) : [];
  const count = history.length;

  if (count < 20) {
    return {
      status: 'measuring',
      label: '측정 중',
      accuracy: null,
      count,
      newWordLimit: 10,
      mixChoiceReview: false,
    };
  }

  const noHintCorrect = history.filter(Boolean).length;
  const accuracy = Math.round((noHintCorrect / count) * 100);

  if (accuracy < 60) {
    return {
      status: 'low',
      label: `기초 (${accuracy}%)`,
      accuracy,
      count,
      newWordLimit: 5,
      mixChoiceReview: true,
    };
  }

  if (accuracy <= 85) {
    return {
      status: 'mid',
      label: `보통 (${accuracy}%)`,
      accuracy,
      count,
      newWordLimit: 10,
      mixChoiceReview: false,
    };
  }

  return {
    status: 'high',
    label: `우수 (${accuracy}%)`,
    accuracy,
    count,
    newWordLimit: 15,
    mixChoiceReview: false,
  };
}

export function getHomeDashboardSummary() {
  const allStats = getAllWordStats();
  const today = getLocalDateString(0);

  let memorizedTotal = 0;
  let dueTodayTotal = 0;
  const perCourse = {};

  for (const cid of COURSE_IDS) {
    perCourse[cid] = {
      memorized: 0,
      dueToday: 0,
      level: getCourseLevelInfo(cid),
    };
  }

  for (const [wordId, stat] of Object.entries(allStats)) {
    const cid = inferCourseIdFromWordId(wordId);
    const isMemorized = (stat.stage || 0) >= 1;
    const isDue = Boolean(stat.nextReview && stat.nextReview <= today);

    if (isMemorized) memorizedTotal += 1;
    if (isDue) dueTodayTotal += 1;

    if (cid && perCourse[cid]) {
      if (isMemorized) perCourse[cid].memorized += 1;
      if (isDue) perCourse[cid].dueToday += 1;
    }
  }

  const measuredCourses = COURSE_IDS.map((cid) => perCourse[cid].level).filter(
    (info) => info.status !== 'measuring'
  );

  let overallLevelLabel = '측정 중';
  if (measuredCourses.length > 0) {
    const avg = Math.round(
      measuredCourses.reduce((sum, item) => sum + item.accuracy, 0) /
        measuredCourses.length
    );
    if (avg < 60) overallLevelLabel = `기초 (${avg}%)`;
    else if (avg <= 85) overallLevelLabel = `보통 (${avg}%)`;
    else overallLevelLabel = `우수 (${avg}%)`;
  }

  return {
    overallLevelLabel,
    memorizedTotal,
    dueTodayTotal,
    perCourse,
  };
}

export function recordWordAttempt(wordId, { isCorrect, usedHint }) {
  if (!wordId) return null;
  const all = getAllWordStats();
  const wasUntouched = !all[wordId] || ((all[wordId].correct || 0) === 0 && (all[wordId].wrong || 0) === 0);
  const prev = all[wordId] || {
    correct: 0,
    wrong: 0,
    stage: 0,
    nextReview: null,
  };

  let nextStat;
  if (isCorrect) {
    if (usedHint) {
      nextStat = {
        correct: (prev.correct || 0) + 1,
        wrong: prev.wrong || 0,
        stage: prev.stage || 0,
        nextReview: getLocalDateString(1),
      };
    } else {
      const nextStage = Math.min(5, (prev.stage || 0) + 1);
      const waitDays = STAGE_INTERVALS[nextStage];
      nextStat = {
        correct: (prev.correct || 0) + 1,
        wrong: prev.wrong || 0,
        stage: nextStage,
        nextReview: getLocalDateString(waitDays),
      };
    }
    recordWeeklyActivity({
      isNewWord: wasUntouched,
      isReviewCorrect: !wasUntouched,
    });
  } else {
    nextStat = {
      correct: prev.correct || 0,
      wrong: (prev.wrong || 0) + 1,
      stage: 0,
      nextReview: getLocalDateString(0),
    };
    recordWeeklyActivity();
  }

  all[wordId] = nextStat;
  saveAllWordStats(all);
  return nextStat;
}

export function buildTodayStudyWords(courseId, allWords, totalLimit = 20) {
  const today = getLocalDateString(0);
  const allStats = getAllWordStats();
  const levelInfo = getCourseLevelInfo(courseId);

  const dueWords = [];
  const newWords = [];

  for (const item of allWords) {
    const stat = allStats[item.id];
    if (!stat || ((stat.correct || 0) === 0 && (stat.wrong || 0) === 0)) {
      newWords.push({ ...item, isReviewTarget: false });
    } else if (stat.nextReview && stat.nextReview <= today) {
      dueWords.push({
        item: { ...item, isReviewTarget: true },
        nextReview: stat.nextReview,
      });
    }
  }

  dueWords.sort((a, b) => a.nextReview.localeCompare(b.nextReview));

  const selectedDue = dueWords.slice(0, totalLimit).map((entry) => entry.item);
  const remainingSlots = Math.max(0, totalLimit - selectedDue.length);
  const allowedNewCount = Math.min(levelInfo.newWordLimit, remainingSlots);
  const selectedNew = newWords.slice(0, allowedNewCount);

  return {
    words: [...selectedDue, ...selectedNew],
    dueUsed: selectedDue.length,
    newUsed: selectedNew.length,
    levelInfo,
  };
}

function isSameEntry(entry, target) {
  if (entry.id && target.id) {
    return entry.id === target.id;
  }
  return entry.courseId === target.courseId && entry.word === target.word;
}

export function addWrongWord(item) {
  const list = getWrongWords();
  const exists = list.some((entry) => isSameEntry(entry, item));
  if (exists) return;

  list.push({
    id: item.id,
    courseId: item.courseId,
    courseName: item.courseName,
    word: item.word,
    meaning: item.meaning,
    example: item.example,
    exampleKo: item.exampleKo,
    answer: item.answer,
    day: item.day,
  });
  saveWrongWords(list);
}

export function removeWrongWord(target) {
  const list = getWrongWords();
  const filtered = list.filter((entry) => !isSameEntry(entry, target));
  saveWrongWords(filtered);
}

function mergeWrongWords(cloudList, localList) {
  const merged = [...cloudList];
  let addedFromLocal = false;

  for (const localItem of localList) {
    const existsInCloud = merged.some((cloudItem) =>
      isSameEntry(cloudItem, localItem)
    );
    if (!existsInCloud) {
      merged.push(localItem);
      addedFromLocal = true;
    }
  }
  return { merged, addedFromLocal };
}

function mergeCourseWordStats(cloudStats, localStats) {
  const merged = { ...cloudStats };
  let updatedFromLocal = false;

  for (const [wordId, localStat] of Object.entries(localStats)) {
    const cloudStat = merged[wordId];
    if (!cloudStat) {
      merged[wordId] = localStat;
      updatedFromLocal = true;
    } else {
      const localTotal = (localStat.correct || 0) + (localStat.wrong || 0);
      const cloudTotal = (cloudStat.correct || 0) + (cloudStat.wrong || 0);
      if (localTotal > cloudTotal) {
        merged[wordId] = localStat;
        updatedFromLocal = true;
      }
    }
  }
  return { merged, updatedFromLocal };
}

export function getCurrentWeekKey() {
  const now = new Date();
  const dayOfWeek = now.getDay(); // 0=Sun..6=Sat
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + diffToMonday
  );
  const y = monday.getFullYear();
  const m = String(monday.getMonth() + 1).padStart(2, '0');
  const d = String(monday.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getWeeklyStats() {
  const weekKey = getCurrentWeekKey();
  try {
    const raw = localStorage.getItem(WEEKLY_STATS_KEY);
    if (!raw) {
      return { weekKey, days: [], newCount: 0, reviewCount: 0, targetDays: 7 };
    }
    const parsed = JSON.parse(raw);
    if (parsed?.weekKey !== weekKey) {
      return { weekKey, days: [], newCount: 0, reviewCount: 0, targetDays: 7 };
    }
    return {
      weekKey,
      days: Array.isArray(parsed.days) ? parsed.days : [],
      newCount: Number(parsed.newCount) || 0,
      reviewCount: Number(parsed.reviewCount) || 0,
      targetDays: 7,
    };
  } catch {
    return { weekKey, days: [], newCount: 0, reviewCount: 0, targetDays: 7 };
  }
}

export function recordWeeklyActivity({ isNewWord = false, isReviewCorrect = false } = {}) {
  const stats = getWeeklyStats();
  const today = getLocalDateString(0);
  if (!stats.days.includes(today)) {
    stats.days = [...stats.days, today];
  }
  if (isNewWord) stats.newCount += 1;
  if (isReviewCorrect) stats.reviewCount += 1;
  try {
    localStorage.setItem(WEEKLY_STATS_KEY, JSON.stringify(stats));
  } catch {
    // 저장소 예외 무시
  }
}

export function getSelectedTravelDest() {
  return localStorage.getItem(TRAVEL_DEST_KEY) || 'usa';
}

export function setSelectedTravelDest(destId) {
  try {
    localStorage.setItem(TRAVEL_DEST_KEY, destId);
  } catch {
    // 무시
  }
}

export function getSelectedTravelTrack() {
  return localStorage.getItem(TRAVEL_TRACK_KEY) || 'all';
}

export function setSelectedTravelTrack(trackId) {
  try {
    localStorage.setItem(TRAVEL_TRACK_KEY, trackId);
  } catch {
    // 무시
  }
}

export function isSoundEnabled() {
  return localStorage.getItem(SOUND_ENABLED_KEY) !== 'false';
}

export function setSoundEnabled(enabled) {
  try {
    localStorage.setItem(SOUND_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // 무시
  }
}

export function getDailyGoalMinutes() {
  const val = Number(localStorage.getItem(DAILY_GOAL_KEY));
  return [3, 5, 10].includes(val) ? val : 5;
}

export function setDailyGoalMinutes(minutes) {
  if ([3, 5, 10].includes(minutes)) {
    try {
      localStorage.setItem(DAILY_GOAL_KEY, String(minutes));
    } catch {
      // 무시
    }
  }
}

export function getLastStudyLocation() {
  try {
    const raw = localStorage.getItem(LAST_STUDY_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setLastStudyLocation(info) {
  try {
    localStorage.setItem(LAST_STUDY_KEY, JSON.stringify(info));
  } catch {
    // 무시
  }
}

export function getTravelMap() {
  try {
    const raw = localStorage.getItem(TRAVEL_MAP_KEY);
    if (!raw) return { stones: {}, stamps: {}, dialogues: {}, studyDates: [] };
    const parsed = JSON.parse(raw);
    return {
      stones: parsed?.stones && typeof parsed.stones === 'object' ? parsed.stones : {},
      stamps: parsed?.stamps && typeof parsed.stamps === 'object' ? parsed.stamps : {},
      dialogues:
        parsed?.dialogues && typeof parsed.dialogues === 'object'
          ? parsed.dialogues
          : {},
      studyDates: Array.isArray(parsed?.studyDates) ? parsed.studyDates : [],
    };
  } catch {
    return { stones: {}, stamps: {}, dialogues: {}, studyDates: [] };
  }
}

function saveTravelMap(mapData) {
  try {
    localStorage.setItem(TRAVEL_MAP_KEY, JSON.stringify(mapData));
  } catch {
    // 저장소 용량 초과 등 예외 시 앱 중단 방지
  }
}

export function recordTravelStudyDate() {
  const map = getTravelMap();
  const today = getLocalDateString(0);
  if (!map.studyDates.includes(today)) {
    map.studyDates = [...map.studyDates, today].sort();
    saveTravelMap(map);
  }
}

export function getTravelStreak(studyDates) {
  const set = new Set(studyDates || []);
  if (set.size === 0) return 0;

  let offset = 0;
  if (!set.has(getLocalDateString(0))) {
    if (set.has(getLocalDateString(-1))) {
      offset = -1;
    } else {
      return 0;
    }
  }

  let streak = 0;
  while (set.has(getLocalDateString(offset))) {
    streak += 1;
    offset -= 1;
  }
  return streak;
}

export function isStoneUnlocked(travelMap, placeIndex, stone) {
  const place = TRAVEL_PLACES[placeIndex];
  if (!place) return false;
  if (placeIndex === 0 && stone === 1) return true;
  if (stone > 1) {
    return (travelMap.stones[`${place.id}-${stone - 1}`]?.stars || 0) >= 1;
  }
  const prevPlace = TRAVEL_PLACES[placeIndex - 1];
  return (travelMap.stones[`${prevPlace.id}-5`]?.stars || 0) >= 1;
}

export function getCurrentFrontierStone(travelMap) {
  for (let pIdx = 0; pIdx < TRAVEL_PLACES.length; pIdx += 1) {
    const place = TRAVEL_PLACES[pIdx];
    for (let stone = 1; stone <= 5; stone += 1) {
      const unlocked = isStoneUnlocked(travelMap, pIdx, stone);
      const stars = travelMap.stones[`${place.id}-${stone}`]?.stars || 0;
      if (unlocked && stars === 0) {
        return { placeId: place.id, stone };
      }
    }
  }
  const lastPlace = TRAVEL_PLACES[TRAVEL_PLACES.length - 1];
  return { placeId: lastPlace.id, stone: 5 };
}

export function recordStoneResult({ placeId, stone, firstTryNoHintCorrectCount }) {
  const map = getTravelMap();
  const today = getLocalDateString(0);
  if (!map.studyDates.includes(today)) {
    map.studyDates = [...map.studyDates, today].sort();
  }

  if (firstTryNoHintCorrectCount < 7) {
    saveTravelMap(map);
    return { passed: false, stars: 0, earnedStamp: null };
  }

  const stars =
    firstTryNoHintCorrectCount >= 10
      ? 3
      : firstTryNoHintCorrectCount === 9
        ? 2
        : 1;

  const key = `${placeId}-${stone}`;
  const prevStars = map.stones[key]?.stars || 0;
  map.stones[key] = { stars: Math.max(prevStars, stars) };

  let earnedStamp = null;
  if (stone === 5) {
    const placeObj = TRAVEL_PLACES.find((p) => p.id === placeId);
    if (placeObj && !map.stamps[placeId]) {
      map.stamps[placeId] = {
        title: placeObj.stampTitle,
        date: today,
        souvenir: placeObj.souvenir,
        souvenirIcon: placeObj.souvenirIcon,
      };
      earnedStamp = map.stamps[placeId];
    } else if (placeObj) {
      if (!map.stamps[placeId].souvenir) {
        map.stamps[placeId].souvenir = placeObj.souvenir;
        map.stamps[placeId].souvenirIcon = placeObj.souvenirIcon;
      }
      earnedStamp = map.stamps[placeId];
    }
  }

  saveTravelMap(map);
  return { passed: true, stars, earnedStamp };
}

export function recordDialogueResult({ dialogueId, firstTryCount, total }) {
  const map = getTravelMap();
  const today = getLocalDateString(0);
  if (!map.studyDates.includes(today)) {
    map.studyDates = [...map.studyDates, today].sort();
  }

  const passed = firstTryCount >= 4;
  if (passed && dialogueId) {
    const prev = map.dialogues[dialogueId];
    map.dialogues[dialogueId] = {
      passed: true,
      score: Math.max(prev?.score || 0, firstTryCount),
      total,
      date: prev?.date || today,
    };
  }

  saveTravelMap(map);
  return { passed, firstTryCount, total };
}

export function buildStone4Words(placeWords, limit = 10) {
  const allStats = getAllWordStats();
  const scored = placeWords.map((item) => {
    const stat = allStats[item.id];
    const wrong = stat?.wrong || 0;
    const correct = stat?.correct || 0;
    return { item, wrong, correct };
  });
  scored.sort((a, b) => {
    if (b.wrong !== a.wrong) return b.wrong - a.wrong;
    return a.correct - b.correct;
  });
  return scored.slice(0, limit).map((x) => x.item);
}

export async function syncOnSignIn(uid) {
  const localWrongAll = getWrongWords();
  const localDaysAll = getAllCompletedDays();
  const localStatsAll = getAllWordStats();
  const localHistoryAll = getAllCourseHistory();
  const localTravelMap = getTravelMap();

  const nextWrongAll = localWrongAll.filter(
    (item) => !COURSE_IDS.includes(item.courseId)
  );
  const nextDaysAll = { ...localDaysAll };
  const nextStatsAll = { ...localStatsAll };
  const nextHistoryAll = { ...localHistoryAll };

  for (const courseId of COURSE_IDS) {
    const cloudData = await fetchCourseProgress(uid, courseId);
    const cloudWrong = Array.isArray(cloudData?.wrongWords)
      ? cloudData.wrongWords
      : [];
    const cloudDays = Array.isArray(cloudData?.completedDays)
      ? cloudData.completedDays
      : [];
    const cloudStats =
      cloudData?.wordStats && typeof cloudData.wordStats === 'object'
        ? cloudData.wordStats
        : {};
    const cloudHistory = Array.isArray(cloudData?.recentAttempts)
      ? cloudData.recentAttempts
      : [];

    const localWrong = localWrongAll.filter(
      (item) => item.courseId === courseId
    );
    const localDays = Array.isArray(localDaysAll[courseId])
      ? localDaysAll[courseId]
      : [];
    const localCourseStats = {};
    for (const [wordId, stat] of Object.entries(localStatsAll)) {
      if (inferCourseIdFromWordId(wordId) === courseId) {
        localCourseStats[wordId] = stat;
      }
    }
    const localHistory = Array.isArray(localHistoryAll[courseId])
      ? localHistoryAll[courseId]
      : [];

    const { merged: mergedWrong, addedFromLocal: wrongAdded } = mergeWrongWords(
      cloudWrong,
      localWrong
    );

    const daySet = new Set(cloudDays);
    let daysAdded = false;
    for (const d of localDays) {
      if (!daySet.has(d)) {
        daySet.add(d);
        daysAdded = true;
      }
    }
    const mergedDays = [...daySet].sort((a, b) => a - b);

    const { merged: mergedStats, updatedFromLocal: statsAdded } =
      mergeCourseWordStats(cloudStats, localCourseStats);

    let mergedHistory = cloudHistory;
    let historyAdded = false;
    if (cloudHistory.length === 0 && localHistory.length > 0) {
      mergedHistory = localHistory.slice(-50);
      historyAdded = true;
    } else if (localHistory.length > cloudHistory.length) {
      mergedHistory = localHistory.slice(-50);
      historyAdded = true;
    }

    nextWrongAll.push(...mergedWrong);
    if (mergedDays.length > 0) {
      nextDaysAll[courseId] = mergedDays;
    }
    Object.assign(nextStatsAll, mergedStats);
    if (mergedHistory.length > 0) {
      nextHistoryAll[courseId] = mergedHistory;
    }

    let travelMapAdded = false;
    let mergedTravelMap = null;
    if (courseId === 'travel') {
      const cloudMap = cloudData?.travelMap || {
        stones: {},
        stamps: {},
        studyDates: [],
      };
      const mergedStones = { ...(cloudMap.stones || {}) };
      for (const [k, v] of Object.entries(localTravelMap.stones || {})) {
        if ((v?.stars || 0) > (mergedStones[k]?.stars || 0)) {
          mergedStones[k] = { stars: v.stars };
          travelMapAdded = true;
        }
      }
      const mergedStamps = { ...(cloudMap.stamps || {}) };
      for (const [k, v] of Object.entries(localTravelMap.stamps || {})) {
        if (!mergedStamps[k] && v) {
          mergedStamps[k] = v;
          travelMapAdded = true;
        }
      }
      const mergedDialogues = { ...(cloudMap.dialogues || {}) };
      for (const [k, v] of Object.entries(localTravelMap.dialogues || {})) {
        if (!mergedDialogues[k] && v) {
          mergedDialogues[k] = v;
          travelMapAdded = true;
        } else if (
          v?.score &&
          (mergedDialogues[k]?.score || 0) < v.score
        ) {
          mergedDialogues[k] = { ...mergedDialogues[k], score: v.score };
          travelMapAdded = true;
        }
      }
      const dateSet = new Set(cloudMap.studyDates || []);
      for (const d of localTravelMap.studyDates || []) {
        if (!dateSet.has(d)) {
          dateSet.add(d);
          travelMapAdded = true;
        }
      }
      mergedTravelMap = {
        stones: mergedStones,
        stamps: mergedStamps,
        dialogues: mergedDialogues,
        studyDates: [...dateSet].sort(),
      };
      saveTravelMap(mergedTravelMap);
    }

    if (wrongAdded || daysAdded || statsAdded || historyAdded || travelMapAdded) {
      const writePayload = {
        wrongWords: mergedWrong,
        completedDays: mergedDays,
        wordStats: mergedStats,
        recentAttempts: mergedHistory,
      };
      if (courseId === 'travel' && mergedTravelMap) {
        writePayload.travelMap = mergedTravelMap;
      }
      await writeCourseProgress(uid, courseId, writePayload);
    }
  }

  saveWrongWords(nextWrongAll);
  saveCompletedDays(nextDaysAll);
  saveAllWordStats(nextStatsAll);
  saveAllCourseHistory(nextHistoryAll);
}

export async function saveProgressForCourses(courseIds) {
  const user = getCurrentUser();
  if (!user) return { saved: false, reason: 'guest' };

  const uniqueCourseIds = [...new Set(courseIds)].filter((id) =>
    COURSE_IDS.includes(id)
  );
  if (uniqueCourseIds.length === 0) return { saved: false, reason: 'empty' };

  const allWrong = getWrongWords();
  const allStats = getAllWordStats();
  const allHistory = getAllCourseHistory();

  for (const courseId of uniqueCourseIds) {
    const courseWrong = allWrong.filter((item) => item.courseId === courseId);
    const courseDays = getCompletedDays(courseId);
    const courseStats = {};
    for (const [wordId, stat] of Object.entries(allStats)) {
      if (inferCourseIdFromWordId(wordId) === courseId) {
        courseStats[wordId] = stat;
      }
    }
    const courseHistory = Array.isArray(allHistory[courseId])
      ? allHistory[courseId].slice(-50)
      : [];

    const payload = {
      wrongWords: courseWrong,
      completedDays: courseDays,
      wordStats: courseStats,
      recentAttempts: courseHistory,
    };
    if (courseId === 'travel') {
      payload.travelMap = getTravelMap();
    }

    await writeCourseProgress(user.uid, courseId, payload);
  }
  return { saved: true };
}
