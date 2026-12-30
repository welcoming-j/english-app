// 로컬 저장소(localStorage) 기반 틀린 단어 관리

const WRONG_WORDS_KEY = 'english_app_wrong_words';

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

export function addWrongWord(item) {
  const list = getWrongWords();
  const exists = list.some(
    (entry) => entry.courseId === item.courseId && entry.word === item.word
  );
  if (exists) return;

  list.push({
    courseId: item.courseId,
    courseName: item.courseName,
    word: item.word,
    meaning: item.meaning,
    example: item.example,
    day: item.day,
  });
  saveWrongWords(list);
}

export function removeWrongWord(courseId, word) {
  const list = getWrongWords();
  const filtered = list.filter(
    (entry) => !(entry.courseId === courseId && entry.word === word)
  );
  saveWrongWords(filtered);
}
