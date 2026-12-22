import { formatMinutes12h, formatMinutesCompact } from './parser.js';
import { SAMPLE_ROUTINE } from './sample-data.js';

const STORAGE_TEACHER_KEY = 'sgc_bengali_teacher_v1';
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const COLLEGE_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const state = {
  routine: structuredClone(SAMPLE_ROUTINE),
  selectedTeacher: 'AH',
  selectedDay: 'Monday',
};

const el = {
  liveDay: document.getElementById('live-day'),
  dayChip: document.getElementById('day-chip'),
  liveClock: document.getElementById('live-clock'),
  upcomingPill: document.getElementById('upcoming-pill'),
  teacherPills: document.getElementById('teacher-pills'),
  slotsMain: document.getElementById('slots-main'),
  bottomDayTabs: document.getElementById('bottom-day-tabs'),
};

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtDur(mins) {
  const m = Math.max(0, Math.round(mins));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem === 0 ? `${h}h` : `${h}h ${rem}m`;
}

function semClass(sem) {
  const s = String(sem || '').toLowerCase();
  if (s.includes('1')) return 'sem-1';
  if (s.includes('3')) return 'sem-3';
  if (s.includes('5')) return 'sem-5';
  return 'sem-g';
}

function isMajorCategory(cat) {
  return String(cat || '').trim().toLowerCase() === 'major';
}

async function loadRoutine() {
  try {
    const res = await fetch('./routine-data.json', { cache: 'no-cache' });
    if (res.ok) {
      const data = await res.json();
      if (data && Array.isArray(data.classes) && data.classes.length > 0) return data;
    }
  } catch {}
  return structuredClone(SAMPLE_ROUTINE);
}

function readTeacherFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const q = params.get('teacher') || params.get('t');
  if (q) return q.trim().toUpperCase();
  if (window.location.hash) {
    const h = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const ht = h.get('teacher') || h.get('t');
    if (ht) return ht.trim().toUpperCase();
  }
  return null;
}

function getTeacherClasses(dayName) {
  return (state.routine?.classes || [])
    .filter((c) => c.day === dayName && c.teacher === state.selectedTeacher)
    .sort((a, b) => a.startMin - b.startMin);
}

function getTomorrowDay(todayName) {
  const idx = WEEKDAYS.indexOf(todayName);
  const next = WEEKDAYS[(idx + 1) % 7];
  return next === 'Sunday' ? 'Monday' : next;
}

function findNextClassDay(todayName) {
  const startIdx = WEEKDAYS.indexOf(todayName);
  for (let offset = 1; offset <= 7; offset++) {
    const nextDay = WEEKDAYS[(startIdx + offset) % 7];
    const slots = getTeacherClasses(nextDay);
    if (slots.length > 0) {
      return { day: nextDay, isTomorrow: offset === 1, slots };
    }
  }
  return null;
}

function renderTeachers() {
  const teachers = state.routine?.teachers || [];
  el.teacherPills.innerHTML = teachers
    .map((code) => {
      const active = state.selectedTeacher === code;
      return `<button type="button" role="radio" aria-checked="${active}" class="teacher-pill ${active ? 'is-active' : ''}" data-teacher="${esc(code)}">${esc(code)}</button>`;
    })
    .join('');

  el.teacherPills.querySelectorAll('.teacher-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedTeacher = btn.dataset.teacher;
      try { localStorage.setItem(STORAGE_TEACHER_KEY, state.selectedTeacher); } catch {}
      render();
    });
  });
}

function renderBottomTabs(todayName, todayLive = false) {
  el.bottomDayTabs.innerHTML = COLLEGE_DAYS.map((day) => {
    const isActive = state.selectedDay === day;
    const isToday = todayName === day;
    return `
      <button type="button" role="tab" aria-selected="${isActive}" class="day-tab ${isActive ? 'is-active' : ''}" data-day="${day}">
        <span>${day.slice(0, 3)}</span>
        ${isToday ? `<span class="today-dot ${todayLive ? 'today-dot--live' : ''}" aria-label="Today"></span>` : ''}
      </button>
    `;
  }).join('');

  el.bottomDayTabs.querySelectorAll('.day-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedDay = btn.dataset.day;
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });
}

function renderSlots() {
  const now = new Date();
  const todayName = WEEKDAYS[now.getDay()];
  const tomorrowName = getTomorrowDay(todayName);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const isViewingToday = state.selectedDay === todayName;
  const isViewingTomorrow = state.selectedDay === tomorrowName && !isViewingToday;

  el.liveDay.textContent = state.selectedDay;
  el.liveClock.textContent = formatMinutes12h(nowMinutes);

  if (isViewingToday) {
    el.dayChip.textContent = 'Today';
    el.dayChip.hidden = false;
  } else if (isViewingTomorrow) {
    el.dayChip.textContent = 'Tomorrow';
    el.dayChip.hidden = false;
  } else {
    el.dayChip.hidden = true;
  }

  const todayLive = getTeacherClasses(todayName).some((c) => nowMinutes >= c.startMin && nowMinutes < c.endMin);
  renderBottomTabs(todayName, todayLive);

  const daySlots = getTeacherClasses(state.selectedDay);
  const liveSlots = isViewingToday ? daySlots.filter((c) => nowMinutes >= c.startMin && nowMinutes < c.endMin) : [];
  const upcomingSlots = isViewingToday ? daySlots.filter((c) => c.startMin > nowMinutes) : daySlots;
  const firstUpcomingKey = upcomingSlots.length > 0 ? `${upcomingSlots[0].startMin}-${upcomingSlots[0].room}` : null;

  const liveIconSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none"/><path d="M16.24 7.76a6 6 0 0 1 0 8.49"/><path d="M7.76 16.24a6 6 0 0 1 0-8.49"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/><path d="M4.93 19.07a10 10 0 0 1 0-14.14"/></svg>`;

  // Upcoming / Class Count Pill
  el.upcomingPill.classList.remove('is-zero', 'is-live');
  if (isViewingToday) {
    if (liveSlots.length > 0) {
      el.upcomingPill.classList.add('is-live');
      const liveText = upcomingSlots.length > 0 ? `Live · ${upcomingSlots.length} upcoming` : 'Live now';
      el.upcomingPill.innerHTML = `<span class="pill-live-icon">${liveIconSvg}</span>${esc(liveText)}`;
    } else if (upcomingSlots.length > 0) {
      el.upcomingPill.textContent = `${upcomingSlots.length} upcoming`;
    } else {
      el.upcomingPill.classList.add('is-zero');
      el.upcomingPill.textContent = '0 upcoming';
    }
  } else {
    if (daySlots.length > 0) {
      el.upcomingPill.textContent = isViewingTomorrow
        ? `${daySlots.length} upcoming`
        : `${daySlots.length} ${daySlots.length === 1 ? 'class' : 'classes'}`;
    } else {
      el.upcomingPill.classList.add('is-zero');
      el.upcomingPill.textContent = 'No classes';
    }
  }

  let html = '';

  if (daySlots.length === 0) {
    html = `<div class="empty-card">No classes on ${esc(state.selectedDay)}</div>`;
  } else {
    html = daySlots
      .map((c) => {
        const isLive = isViewingToday && nowMinutes >= c.startMin && nowMinutes < c.endMin;
        const isDone = isViewingToday && nowMinutes >= c.endMin;
        const isNext = isViewingToday && !isLive && !isDone && `${c.startMin}-${c.room}` === firstUpcomingKey;
        const toneClass = isMajorCategory(c.category) ? 'slot-card--major' : 'slot-card--other';
        const sClass = semClass(c.semester);
        const stateClass = isLive ? 'slot-card--live' : isDone ? 'slot-card--done' : '';

        const pct = isLive
          ? Math.min(100, Math.max(6, Math.round(((nowMinutes - c.startMin) / Math.max(1, c.endMin - c.startMin)) * 100)))
          : 0;

        let metaStatus = '';
        if (isDone) {
          metaStatus = `<span class="done-tag">&#10003; Done</span>`;
        } else if (isViewingToday && !isLive) {
          const eta = fmtDur(c.startMin - nowMinutes);
          metaStatus = `<span class="eta-tag">${isNext ? `Next · in ${esc(eta)}` : `in ${esc(eta)}`}</span>`;
        }

        return `
          <article class="slot-card ${toneClass} ${sClass} ${stateClass}">
            ${
              isLive
                ? `<div class="slot-status-bar">
                    <span class="live-indicator"><span class="live-icon">${liveIconSvg}</span>LIVE</span>
                    <span class="live-remaining">${esc(fmtDur(c.endMin - nowMinutes))} left</span>
                  </div>`
                : ''
            }
            <div class="slot-row">
              <div class="slot-time">
                <span class="slot-start">${esc(formatMinutesCompact(c.startMin))}</span>
                <span class="slot-end">${esc(formatMinutesCompact(c.endMin))}</span>
              </div>
              <div class="slot-info">
                <div class="slot-sem">${esc(c.semester)}</div>
                <div class="slot-meta">
                  <span class="cat-tag">${esc(c.category)}</span>
                  ${metaStatus}
                </div>
              </div>
              <div class="room-badge">${esc(c.room)}</div>
            </div>
            ${
              isLive
                ? `<div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>`
                : ''
            }
          </article>
        `;
      })
      .join('');
  }

  // On Today view, add tappable "Upcoming Tomorrow" card when today has no remaining classes (or anytime on Sunday)
  if (isViewingToday && liveSlots.length === 0 && upcomingSlots.length === 0) {
    const nextDay = findNextClassDay(todayName);
    if (nextDay) {
      const first = nextDay.slots[0];
      const label = nextDay.isTomorrow ? 'Upcoming Tomorrow' : `Upcoming ${nextDay.day}`;
      html += `
        <button type="button" class="tomorrow-btn" id="btn-view-tomorrow" data-target-day="${esc(nextDay.day)}">
          <div>
            <div class="tomorrow-kicker">${esc(label)} &middot; ${nextDay.slots.length} ${nextDay.slots.length === 1 ? 'class' : 'classes'}</div>
            <div class="tomorrow-title">${esc(formatMinutes12h(first.startMin))} &middot; ${esc(first.semester)} ${esc(first.category)} &middot; ${esc(first.room)}</div>
          </div>
          <span class="tomorrow-right">View all &rsaquo;</span>
        </button>
      `;
    }
  }

  el.slotsMain.innerHTML = html;

  const btnTomorrow = document.getElementById('btn-view-tomorrow');
  if (btnTomorrow) {
    btnTomorrow.addEventListener('click', () => {
      state.selectedDay = btnTomorrow.dataset.targetDay;
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }
}

function render() {
  renderTeachers();
  renderSlots();
}

async function init() {
  state.routine = await loadRoutine();
  const teachers = state.routine.teachers || [];
  const urlT = readTeacherFromUrl();
  const savedT = localStorage.getItem(STORAGE_TEACHER_KEY);

  if (urlT && teachers.includes(urlT)) state.selectedTeacher = urlT;
  else if (savedT && teachers.includes(savedT)) state.selectedTeacher = savedT;
  else state.selectedTeacher = teachers.includes('AH') ? 'AH' : teachers[0];

  const todayName = WEEKDAYS[new Date().getDay()];
  state.selectedDay = COLLEGE_DAYS.includes(todayName) ? todayName : 'Monday';

  render();
  setInterval(renderSlots, 20000);

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

init();
