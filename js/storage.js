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
const COURSE_IDS = ['middle', 'csat', 'toeic', 'travel'];
const STAGE_INTERVALS = [0, 1, 3, 7, 14, 30];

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
  if (wordId.startsWith('tr')) return 'travel';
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
  } else {
    nextStat = {
      correct: prev.correct || 0,
      wrong: (prev.wrong || 0) + 1,
      stage: 0,
      nextReview: getLocalDateString(0),
    };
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

export async function syncOnSignIn(uid) {
  const localWrongAll = getWrongWords();
  const localDaysAll = getAllCompletedDays();
  const localStatsAll = getAllWordStats();
  const localHistoryAll = getAllCourseHistory();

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

    if (wrongAdded || daysAdded || statsAdded || historyAdded) {
      await writeCourseProgress(uid, courseId, {
        wrongWords: mergedWrong,
        completedDays: mergedDays,
        wordStats: mergedStats,
        recentAttempts: mergedHistory,
      });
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

    await writeCourseProgress(user.uid, courseId, {
      wrongWords: courseWrong,
      completedDays: courseDays,
      wordStats: courseStats,
      recentAttempts: courseHistory,
    });
  }
  return { saved: true };
}
