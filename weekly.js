/* weekly.js : 오픈형 협업 주간업무보고(전주 이월 컬러링 · 공통 KPI · 사진 Ctrl+V · 원본 8시트 무손실 .xlsx) · 공정 S-Curve · 회의 안건 · 설계 엑셀 일괄 업로드 (R09) */
(function () {
  'use strict';

  const WR = {
    openMode: false,
    scope: '', // '' (uses admin config) | 'cm' (CM+4 sites preset) | 'all' (full 12)
    portalConfig: {
      visibleSections: [],
      presets: {
        cm: ['hq_cm', 'site_k8hh1', 'site_k8ct1', 'site_tht', 'site_k2ct1'],
        all: [],
      },
    },
    sub: 'report', // 'report' | 'scurve' | 'agenda'
    weeks: [],
    scurve: [],
    curWeek: '',
    report: null,
    prevReport: null,
    sections: [],
    prevSections: {},
    notes: [],
    noteComposerOpen: false,
    noteColor: 'yellow',
    schema: [],
    headcountCols: [],
    isAdmin: false,
    selKey: 'hq_plan',
    photoCache: {}, // key(driveFileId or tpl:sec:slot) -> dataUrl
    loading: false,
    toastMsg: '',
    toastBad: false,
    scurveSite: 'all',
    scurveProj: '',
    agendaText: '',
    agendaCounts: null,
    authorName: '',
    dirtyMap: {}, // secKey -> true when edited in current view
    draftMap: {}, // secKey -> { actualText, planText, blocks, prog, photos, commonKpi } preserved across tab switches
    aiResultBySec: {}, // secKey -> { model, summary, issues, costUsd, dismissed }
    aiCheckingKey: '',
  };

  try { WR.authorName = localStorage.getItem('decv_wr_note_author') || localStorage.getItem('decv_wr_author') || ''; } catch (_) {}

  function h(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }

  function isAuthed() {
    if (typeof hasAuth === 'function') return hasAuth();
    return typeof KEY !== 'undefined' && !!KEY;
  }

  function isExternal() {
    if (typeof EXTERNAL !== 'undefined' && EXTERNAL) return true;
    return !!(typeof PERMS !== 'undefined' && PERMS && PERMS.external);
  }

  function wrAllowed() {
    return isAuthed() && !isExternal();
  }

  function notifyMsg(msg, bad) {
    if (WR.openMode) {
      WR.toastMsg = msg;
      WR.toastBad = !!bad;
      const el = document.getElementById('wr-open-toast');
      if (el) {
        el.textContent = msg;
        el.className = 'wr-toast' + (bad ? ' bad' : '');
        el.hidden = !msg;
      }
      return;
    }
    if (typeof setSave === 'function') setSave(msg, !!bad);
  }

  async function publicApi(action, payload) {
    const base = window.DECV_API || (typeof API !== 'undefined' && API) || (window.BOARD_CONFIG && (window.BOARD_CONFIG.API_URL || window.BOARD_CONFIG.URL)) || '';
    if (!base) throw new Error('API 주소 설정(config.js)이 없습니다.');
    const res = await fetch(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ action }, payload || {})),
    });
    const j = await res.json().catch(() => ({ ok: false, error: '서버 응답을 해석하지 못했습니다.' }));
    if (!res.ok || !j.ok) throw new Error(j.error || `요청 실패 (${res.status})`);
    return j;
  }

  function wrApi(action, payload, opts) {
    if (WR.openMode) return publicApi(action, payload);
    return api(action, payload, opts);
  }

  function b64Download(b64, fileName, mime) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], { type: mime || 'application/octet-stream' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
  }

  function resizePhoto(file, maxDim, quality) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const w = img.naturalWidth || img.width || 0;
        const ht = img.naturalHeight || img.height || 0;
        if (!w || !ht) return resolve({ blob: file, width: 0, height: 0, name: file.name || 'photo.jpg' });
        const sc = Math.min(1, maxDim / Math.max(w, ht));
        const tw = Math.max(1, Math.round(w * sc));
        const th = Math.max(1, Math.round(ht * sc));
        const cv = document.createElement('canvas');
        cv.width = tw; cv.height = th;
        cv.getContext('2d').drawImage(img, 0, 0, tw, th);
        cv.toBlob((blob) => {
          const base = String(file.name || 'site_photo').replace(/\.[^.]+$/, '');
          resolve({ blob: blob || file, width: tw, height: th, name: base + '.jpg' });
        }, 'image/jpeg', quality);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve({ blob: file, width: 0, height: 0, name: file.name || 'photo.jpg' });
      };
      img.src = url;
    });
  }

  function blobToB64(blob) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => {
        const s = String(fr.result || '');
        const idx = s.indexOf(',');
        resolve(idx >= 0 ? s.slice(idx + 1) : s);
      };
      fr.onerror = () => reject(new Error('파일을 읽지 못했습니다.'));
      fr.readAsDataURL(blob);
    });
  }

  function fmtMdRange(s, e) {
    if (!s) return '';
    const md = (x) => {
      const p = String(x || '').split('-');
      return p.length === 3 ? `${Number(p[1])}/${Number(p[2])}` : x;
    };
    return `${md(s)}~${md(e || s)}`;
  }

  function addDays(isoStr, days) {
    if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return '';
    const d = new Date(isoStr + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }

  function lineCount(txt) {
    const s = String(txt || '').replace(/\r\n/g, '\n');
    if (!s.trim()) return 0;
    const arr = s.split('\n');
    while (arr.length && arr[arr.length - 1] === '') arr.pop();
    return arr.length;
  }

  function schemaFor(key) {
    return WR.schema.find((x) => x.key === key) || null;
  }

  function wrSyncTab() {
    if (WR.openMode) return;
    const tb = document.getElementById('tabWR');
    if (tb) tb.hidden = !wrAllowed();
    if (!wrAllowed() && typeof view !== 'undefined' && view === 'weekly') {
      document.body.classList.remove('weekly');
      if (typeof showHome === 'function') showHome();
    }
  }

  function applyPortalConfig(pc) {
    if (pc && typeof pc === 'object') {
      const allFallback = WR.schema.length ? WR.schema.map((x) => x.key) : WR.sections.map((x) => x.key);
      const presets = pc.presets && typeof pc.presets === 'object' ? pc.presets : {};
      WR.portalConfig = {
        visibleSections: Array.isArray(pc.visibleSections) && pc.visibleSections.length ? pc.visibleSections : allFallback,
        presets: {
          cm: Array.isArray(presets.cm) && presets.cm.length ? presets.cm : ['hq_cm', 'site_k8hh1', 'site_k8ct1', 'site_tht', 'site_k2ct1'],
          all: Array.isArray(presets.all) && presets.all.length ? presets.all : allFallback,
        },
      };
    }
  }

  function getVisibleSectionKeySet() {
    const allKeys = WR.sections.map((s) => s.key);
    const cmPreset = (WR.portalConfig && WR.portalConfig.presets && Array.isArray(WR.portalConfig.presets.cm))
      ? WR.portalConfig.presets.cm
      : ['hq_cm', 'site_k8hh1', 'site_k8ct1', 'site_tht', 'site_k2ct1'];
    if (WR.openMode && WR.scope === 'cm') return new Set(cmPreset);
    if (WR.openMode && WR.scope === 'all') return new Set(allKeys);
    const cfgKeys = WR.portalConfig && Array.isArray(WR.portalConfig.visibleSections) && WR.portalConfig.visibleSections.length
      ? WR.portalConfig.visibleSections
      : allKeys;
    const valid = cfgKeys.filter((k) => allKeys.includes(k));
    return new Set(valid.length ? valid : allKeys);
  }

  /* ==================== Standalone Open Portal Entry (?wr=weekly) ==================== */
  async function wrStartOpenPortal() {
    WR.openMode = true;
    WR.sub = 'report';
    const qs = new URLSearchParams(location.search);
    const rawScope = String(qs.get('scope') || '').trim().toLowerCase();
    WR.scope = (rawScope === 'cm' || rawScope === 'all') ? rawScope : '';
    document.title = WR.scope === 'cm' ? 'DECV 주간업무보고 (CM · 현장)' : 'DECV 주간업무보고 작성';
    document.body.classList.remove('home', 'design', 'lessons', 'admin');
    document.body.classList.add('wr-open', 'weekly');
    const urlSec = qs.get('sec');
    if (urlSec) WR.selKey = urlSec;
    await loadOpenPortal();
  }

  async function loadOpenPortal() {
    WR.loading = true;
    renderWeekly();
    try {
      const d = await publicApi('wr_public_get', {});
      WR.report = d.report;
      WR.prevReport = d.prevReport || null;
      WR.sections = Array.isArray(d.sections) ? d.sections : [];
      WR.prevSections = d.prevSections && typeof d.prevSections === 'object' ? d.prevSections : {};
      WR.notes = Array.isArray(d.notes) ? d.notes : [];
      WR.schema = Array.isArray(d.schema) ? d.schema : [];
      WR.headcountCols = Array.isArray(d.headcountColumns) ? d.headcountColumns : [];
      applyPortalConfig(d.portalConfig);
      WR.curWeek = WR.report ? WR.report.weekStart : '';
      WR.dirtyMap = {};
      WR.draftMap = {};
      const vis = getVisibleSectionKeySet();
      const firstVis = WR.sections.find((s) => vis.has(s.key));
      if (firstVis && (!WR.selKey || !vis.has(WR.selKey))) {
        WR.selKey = firstVis.key;
      }
    } catch (e) {
      notifyMsg('주간보고를 불러오지 못했습니다: ' + ((e && e.message) || ''), true);
    } finally {
      WR.loading = false;
      renderWeekly();
    }
  }

  /* ==================== Authenticated Board Entry ==================== */
  async function showWeekly(subTab) {
    if (WR.openMode) return;
    if (!wrAllowed()) return;
    if (subTab) WR.sub = subTab;
    if (typeof view !== 'undefined') view = 'weekly';
    if (typeof llLbClose === 'function') llLbClose();
    document.body.classList.remove('home', 'design', 'lessons', 'admin');
    document.body.classList.add('weekly');
    if (typeof setTabs === 'function') setTabs();
    renderWeekly();
    if (!WR.weeks.length) {
      await loadWeeklyList();
    } else if (!WR.report && WR.curWeek) {
      await loadWeeklyDetail(WR.curWeek);
    } else {
      renderWeekly();
    }
  }

  async function loadWeeklyList(keepWeek) {
    WR.loading = true;
    renderWeekly();
    try {
      const r = await api('wr_list', {}, { flow: '주간보고 목록' });
      WR.weeks = Array.isArray(r.weeks) ? r.weeks : [];
      WR.scurve = Array.isArray(r.scurve) ? r.scurve : [];
      WR.schema = Array.isArray(r.schema) ? r.schema : [];
      WR.headcountCols = Array.isArray(r.headcountColumns) ? r.headcountColumns : [];
      WR.isAdmin = !!r.isAdmin;
      applyPortalConfig(r.portalConfig);
      if (!keepWeek || !WR.weeks.some((w) => w.weekStart === keepWeek)) {
        const openW = WR.weeks.find((w) => w.openActive);
        WR.curWeek = openW ? openW.weekStart : (WR.weeks.length ? WR.weeks[0].weekStart : '');
      } else {
        WR.curWeek = keepWeek;
      }
      if (WR.curWeek) {
        await fetchDetailIntoState(WR.curWeek);
      } else {
        WR.report = null;
        WR.sections = [];
      }
    } catch (e) {
      notifyMsg('주간보고 불러오기 실패: ' + ((e && e.message) || ''), true);
    } finally {
      WR.loading = false;
      renderWeekly();
    }
  }

  async function fetchDetailIntoState(weekStart) {
    const d = await api('wr_get', { weekStart }, { flow: '주간보고 조회' });
    WR.report = d.report;
    WR.prevReport = d.prevReport || null;
    WR.sections = Array.isArray(d.sections) ? d.sections : [];
    WR.prevSections = d.prevSections && typeof d.prevSections === 'object' ? d.prevSections : {};
    WR.notes = Array.isArray(d.notes) ? d.notes : [];
    if (Array.isArray(d.schema) && d.schema.length) WR.schema = d.schema;
    if (Array.isArray(d.headcountColumns) && d.headcountColumns.length) WR.headcountCols = d.headcountColumns;
    WR.isAdmin = !!d.isAdmin;
    applyPortalConfig(d.portalConfig);
    WR.dirtyMap = {};
    WR.draftMap = {};
    if (WR.sections.length && !WR.sections.some((s) => s.key === WR.selKey)) {
      WR.selKey = WR.sections[0].key;
    }
  }

  async function loadWeeklyDetail(weekStart) {
    WR.curWeek = weekStart;
    WR.loading = true;
    renderWeekly();
    try {
      await fetchDetailIntoState(weekStart);
      WR.agendaText = '';
    } catch (e) {
      notifyMsg('주차 조회 실패: ' + ((e && e.message) || ''), true);
    } finally {
      WR.loading = false;
      renderWeekly();
    }
  }

  /* ==================== Photo Preview Loader ==================== */
  function loadSlotThumb(imgWrap, ph, secKey, slotIdx) {
    const cacheKey = ph && ph.driveFileId ? `drv:${ph.driveFileId}` : `tpl:${secKey}:${slotIdx}`;
    const showImg = (src) => {
      imgWrap.replaceChildren();
      const im = document.createElement('img');
      im.src = src;
      im.alt = (ph && ph.caption) || '현장 사진';
      const tag = h('span', 'wr-phtag' + (ph && ph.driveFileId ? ' new' : ''), ph && ph.driveFileId ? '금주 업로드' : '전주 사진');
      imgWrap.append(im, tag);
    };
    if (WR.photoCache[cacheKey]) {
      showImg(WR.photoCache[cacheKey]);
      return;
    }
    imgWrap.textContent = '사진 불러오는 중...';
    const act = WR.openMode ? 'wr_public_photo_get' : 'wr_photo_get';
    const req = ph && ph.driveFileId
      ? { driveFileId: ph.driveFileId }
      : { templateSectionKey: secKey, slot: slotIdx };
    wrApi(act, req, { flow: '주간보고 사진', bg: true }).then((r) => {
      if (r && r.dataB64) {
        const src = `data:${r.mime || 'image/jpeg'};base64,${r.dataB64}`;
        WR.photoCache[cacheKey] = src;
        showImg(src);
      } else {
        imgWrap.textContent = '사진 없음 (클릭 · Ctrl+V)';
      }
    }).catch(() => {
      imgWrap.textContent = '사진 없음 (클릭 · Ctrl+V)';
    });
  }

  /* ==================== Shared Post-it Helpers, Selection Pill & Line Popover (R10.5) ==================== */
  const NOTE_COLORS = [
    ['yellow', '질문/확인'],
    ['pink', '수정요청'],
    ['blue', '의견/참고'],
    ['green', '답변/완료'],
  ];
  const NOTE_COLOR_LABEL = Object.fromEntries(NOTE_COLORS);

  function fmtNoteTime(ts) {
    const s = String(ts || '');
    const m = s.match(/(\d{2})-(\d{2})\s+(\d{2}:\d{2})/);
    return m ? `${Number(m[1])}/${Number(m[2])} ${m[3]}` : s.slice(5, 16);
  }

  function resolveNoteLineIdx(note, lines) {
    if (!lines || !lines.length) return 0;
    const rawIdx = note && note.lineNo != null ? Number(note.lineNo) - 1 : 0;
    const clamped = Math.max(0, Math.min(lines.length - 1, Number.isFinite(rawIdx) ? rawIdx : 0));
    const anchor = String((note && note.anchorText) || '').trim();
    if (!anchor) return clamped;
    const prefix = anchor.length > 20 ? anchor.slice(0, 20) : anchor;
    if (lines[clamped].includes(anchor) || lines[clamped].includes(prefix)) return clamped;
    const exactIdx = lines.findIndex((ln) => ln.includes(anchor));
    if (exactIdx >= 0) return exactIdx;
    const prefIdx = lines.findIndex((ln) => ln.includes(prefix));
    if (prefIdx >= 0) return prefIdx;
    return clamped;
  }

  function lineIdxFromPos(text, pos) {
    const upTo = String(text || '').slice(0, Math.max(0, pos)).replace(/\r\n/g, '\n');
    let n = 0;
    for (let i = 0; i < upTo.length; i++) if (upTo.charCodeAt(i) === 10) n++;
    return n;
  }

  let _selBarEl = null;
  let _lpopEl = null;
  let _lpopCleanup = null;

  function hideSelPill() {
    if (_selBarEl) { _selBarEl.remove(); _selBarEl = null; }
  }

  function showSelPill(clientX, clientY, onAttach) {
    hideSelPill();
    const bar = h('div', 'wr-selbar');
    const btn = h('button', 'wr-selbar-btn', '📌 포스트잇 붙이기');
    btn.type = 'button';
    btn.onmousedown = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      hideSelPill();
      onAttach();
    };
    bar.append(btn);
    document.body.append(bar);
    const bw = bar.offsetWidth || 150;
    const bh = bar.offsetHeight || 34;
    const left = Math.max(8, Math.min(window.innerWidth - bw - 8, Math.round(clientX - bw / 2)));
    const top = Math.max(8, Math.min(window.innerHeight - bh - 8, Math.round(clientY - bh - 12)));
    bar.style.left = left + 'px';
    bar.style.top = top + 'px';
    _selBarEl = bar;
  }

  function closeLinePopover() {
    if (_lpopCleanup) { _lpopCleanup(); _lpopCleanup = null; }
    if (_lpopEl) { _lpopEl.remove(); _lpopEl = null; }
  }

  function positionPopoverNear(pop, anchorEl) {
    const rect = anchorEl && anchorEl.getBoundingClientRect ? anchorEl.getBoundingClientRect() : null;
    const pw = Math.min(340, window.innerWidth - 16);
    pop.style.width = pw + 'px';
    const ph = pop.offsetHeight || 260;
    let left = 12;
    let top = 80;
    if (rect) {
      if (window.innerWidth <= 900) {
        left = Math.max(8, Math.round((window.innerWidth - pw) / 2));
        top = Math.max(8, Math.min(window.innerHeight - ph - 8, Math.round(rect.bottom + 8)));
        if (rect.bottom + 8 + ph > window.innerHeight - 8 && rect.top - ph - 8 >= 8) {
          top = Math.round(rect.top - ph - 8);
        }
      } else {
        left = Math.round(rect.right + 10);
        if (left + pw > window.innerWidth - 12) {
          left = Math.max(12, Math.round(rect.left - pw - 10));
        }
        top = Math.max(12, Math.min(window.innerHeight - ph - 12, Math.round(rect.top - 10)));
      }
    }
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
  }

  function openLinePopover(opts) {
    closeLinePopover();
    hideSelPill();
    const {
      anchorEl,
      secKey,
      targetCol,
      blockKey,
      lineNo,
      anchorText,
      colLabel,
      lines,
      openCompose,
      isReadOnly,
      captureBeforeMutate,
    } = opts;

    let composeVisible = Boolean(openCompose && !isReadOnly);

    const buildPop = () => {
      if (_lpopEl) { _lpopEl.remove(); _lpopEl = null; }
      const matched = WR.notes.filter((n) => {
        if (n.sectionKey !== secKey || n.targetCol !== targetCol) return false;
        if ((n.blockKey || '') !== (blockKey || '')) return false;
        return resolveNoteLineIdx(n, lines) === (lineNo - 1);
      });
      const openNotes = matched.filter((n) => !n.resolved);
      const doneNotes = matched.filter((n) => n.resolved);

      const pop = h('div', 'wr-lpop');
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', `${colLabel} ${lineNo}줄 포스트잇 메모`);

      const hd = h('div', 'wr-lpop-hd');
      hd.append(h('b', '', `${colLabel} · ${lineNo}줄`), h('span', 'grow'));
      if (!isReadOnly && !composeVisible) {
        const bAdd = h('button', 'icon', '+ 메모 추가');
        bAdd.type = 'button';
        bAdd.onclick = () => {
          composeVisible = true;
          buildPop();
          const ta = pop.querySelector('#wr-lpop-ta') || document.getElementById('wr-lpop-ta');
          if (ta) ta.focus();
        };
        hd.append(bAdd);
      }
      const bX = h('button', 'icon', '✕');
      bX.type = 'button';
      bX.onclick = closeLinePopover;
      hd.append(bX);
      pop.append(hd);

      const qText = String(anchorText || (lines[lineNo - 1] || '')).trim();
      if (qText) {
        pop.append(h('div', 'wr-lpop-quote', `"${qText.slice(0, 110)}${qText.length > 110 ? '...' : ''}"`));
      }

      const renderCard = (n) => {
        const card = h('article', `wr-postit c-${n.color || 'yellow'}` + (n.resolved ? ' done' : ''));
        const ch = h('div', 'wr-pi-hd');
        ch.append(
          h('span', 'wr-pi-tag', NOTE_COLOR_LABEL[n.color] || '메모'),
          h('span', 'wr-pi-who', n.authorName || '익명'),
          h('span', 'grow'),
          h('span', 'wr-pi-time', fmtNoteTime(n.createdAt))
        );
        card.append(ch, h('div', 'wr-pi-body', n.body));
        if (!isReadOnly) {
          const ft = h('div', 'wr-pi-ft');
          const bTog = h('button', 'icon', n.resolved ? '다시 열기' : '확인완료');
          bTog.type = 'button';
          bTog.onclick = async () => {
            bTog.disabled = true;
            try {
              if (captureBeforeMutate) captureBeforeMutate();
              const act = WR.openMode ? 'wr_public_note_toggle' : 'wr_note_toggle';
              const r = await wrApi(act, { weekStart: WR.curWeek, id: n.id, resolved: !n.resolved }, { flow: '포스트잇 상태 변경' });
              if (r && r.note) {
                const idx = WR.notes.findIndex((x) => x.id === n.id);
                if (idx >= 0) WR.notes[idx] = r.note;
              }
              closeLinePopover();
              renderWeekly();
            } catch (e) {
              notifyMsg((e && e.message) || '상태 변경에 실패했습니다.', true);
              bTog.disabled = false;
            }
          };
          const bDel = h('button', 'icon', '삭제');
          bDel.type = 'button';
          bDel.onclick = async () => {
            bDel.disabled = true;
            try {
              if (captureBeforeMutate) captureBeforeMutate();
              const act = WR.openMode ? 'wr_public_note_delete' : 'wr_note_delete';
              await wrApi(act, { weekStart: WR.curWeek, id: n.id }, { flow: '포스트잇 삭제' });
              WR.notes = WR.notes.filter((x) => x.id !== n.id);
              notifyMsg('포스트잇 메모를 삭제했습니다.');
              closeLinePopover();
              renderWeekly();
            } catch (e) {
              notifyMsg((e && e.message) || '삭제에 실패했습니다.', true);
              bDel.disabled = false;
            }
          };
          ft.append(h('span', 'grow'), bTog, bDel);
          card.append(ft);
        }
        return card;
      };

      if (openNotes.length) {
        const list = h('div', 'wr-lpop-list');
        openNotes.forEach((n) => list.append(renderCard(n)));
        pop.append(list);
      }

      if (composeVisible && !isReadOnly) {
        const form = h('div', 'wr-note-form wr-lpop-form');
        const swWrap = h('div', 'wr-colors');
        let pickedColor = WR.noteColor || 'yellow';
        const swBtns = [];
        NOTE_COLORS.forEach(([ck, clb]) => {
          const sw = h('button', `wr-csw c-${ck}` + (pickedColor === ck ? ' on' : ''), clb);
          sw.type = 'button';
          sw.setAttribute('aria-pressed', String(pickedColor === ck));
          sw.onclick = () => {
            pickedColor = ck;
            WR.noteColor = ck;
            swBtns.forEach((b, i) => {
              const on = NOTE_COLORS[i][0] === ck;
              b.classList.toggle('on', on);
              b.setAttribute('aria-pressed', String(on));
            });
          };
          swBtns.push(sw);
          swWrap.append(sw);
        });
        const nAuth = h('input', 'wr-note-author');
        nAuth.type = 'text';
        nAuth.placeholder = '이름 (비워도 됨)';
        nAuth.maxLength = 40;
        nAuth.value = WR.authorName;
        nAuth.oninput = () => {
          WR.authorName = nAuth.value.trim();
          try { localStorage.setItem('decv_wr_note_author', WR.authorName); } catch (_) {}
        };
        const nTa = h('textarea', 'wr-note-ta');
        nTa.id = 'wr-lpop-ta';
        nTa.rows = 3;
        nTa.maxLength = 1000;
        nTa.placeholder = '이 문장에 대한 질문 · 수정요청 · 의견 (Ctrl+Enter 등록)';

        const actRow = h('div', 'rowx');
        const bPost = h('button', 'primary', '포스트잇 붙이기');
        bPost.type = 'button';
        const submit = async () => {
          const text = nTa.value.trim();
          if (!text) {
            notifyMsg('포스트잇 메모 내용을 입력해 주세요.', true);
            nTa.focus();
            return;
          }
          bPost.disabled = true;
          try {
            if (captureBeforeMutate) captureBeforeMutate();
            const act = WR.openMode ? 'wr_public_note_add' : 'wr_note_add';
            const r = await wrApi(act, {
              weekStart: WR.curWeek,
              sectionKey: secKey,
              targetCol,
              blockKey: blockKey || '',
              lineNo,
              anchorText: qText.slice(0, 120),
              authorName: nAuth.value.trim(),
              color: pickedColor,
              body: text,
            }, { flow: '줄 포스트잇 추가' });
            if (r && r.note) WR.notes.unshift(r.note);
            notifyMsg(`${colLabel} ${lineNo}줄에 포스트잇을 붙였습니다.`);
            closeLinePopover();
            renderWeekly();
          } catch (e) {
            notifyMsg((e && e.message) || '메모 저장에 실패했습니다.', true);
            bPost.disabled = false;
          }
        };
        bPost.onclick = submit;
        nTa.addEventListener('keydown', (ev) => {
          if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
            ev.preventDefault();
            submit();
          }
        });
        actRow.append(h('span', 'note', 'Ctrl+Enter'), h('span', 'grow'), bPost);
        form.append(swWrap, nAuth, nTa, actRow);
        pop.append(form);
      }

      if (doneNotes.length) {
        const dDet = h('details', 'wr-res-det');
        dDet.append(h('summary', '', `확인 완료 (${doneNotes.length}건)`));
        const dList = h('div', 'wr-lpop-list');
        doneNotes.forEach((n) => dList.append(renderCard(n)));
        dDet.append(dList);
        pop.append(dDet);
      }

      pop.append(h('div', 'wr-lpop-foot', '포스트잇은 화면 협업용이며 엑셀 결과물에는 포함되지 않습니다.'));
      document.body.append(pop);
      _lpopEl = pop;
      positionPopoverNear(pop, anchorEl);
      if (composeVisible && !isReadOnly) {
        const ta = pop.querySelector('#wr-lpop-ta');
        if (ta) setTimeout(() => ta.focus(), 10);
      }
    };

    buildPop();

    const onKey = (ev) => { if (ev.key === 'Escape') closeLinePopover(); };
    const onDocDown = (ev) => {
      if (_lpopEl && _lpopEl.contains(ev.target)) return;
      if (anchorEl && anchorEl.contains && anchorEl.contains(ev.target)) return;
      closeLinePopover();
    };
    setTimeout(() => {
      document.addEventListener('keydown', onKey);
      document.addEventListener('mousedown', onDocDown);
    }, 0);
    _lpopCleanup = () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDocDown);
    };
  }

  /* ==================== Main Render ==================== */
  function renderWeekly() {
    closeLinePopover();
    hideSelPill();
    const root = document.getElementById('wr-root');
    if (!root) return;
    root.replaceChildren();

    // Open Mode top bar
    if (WR.openMode) {
      const ob = h('header', 'wr-open-bar');
      ob.append(h('h1', '', 'DECV 주간업무보고 작성'));
      if (WR.report) {
        const wEnd = WR.report.weekEnd || addDays(WR.report.weekStart, 4);
        const nStart = addDays(WR.report.weekStart, 7);
        const nEnd = addDays(wEnd, 7);
        ob.append(
          h('span', 'wr-wktag', `실적 ${fmtMdRange(WR.report.weekStart, wEnd)} | 계획 ${fmtMdRange(nStart, nEnd)}`),
          h('span', 'wr-lktag' + (WR.report.isLocked ? ' locked' : ''), WR.report.isLocked ? '취합 마감 (읽기 전용)' : '작성 가능')
        );
        if (WR.scope === 'cm') ob.append(h('span', 'wr-scopetag', 'CM · 현장 전용'));
        else if (WR.scope === 'all') ob.append(h('span', 'wr-scopetag all', '전체 12곳'));
      }
      const toast = h('span', 'wr-toast' + (WR.toastBad ? ' bad' : ''), WR.toastMsg || '');
      toast.id = 'wr-open-toast';
      toast.hidden = !WR.toastMsg;

      const bOpenXlsx = h('button', 'wr-open-xlsx', '엑셀 다운로드 (.xlsx)');
      bOpenXlsx.type = 'button';
      bOpenXlsx.disabled = !WR.report;
      bOpenXlsx.title = '현재 작성된 내용을 원본 8시트 DECV 법인 엑셀 양식(.xlsx)으로 내려받습니다. (포스트잇 제외)';
      bOpenXlsx.onclick = async () => {
        bOpenXlsx.disabled = true;
        bOpenXlsx.textContent = '8시트 취합 중...';
        try {
          const r = await publicApi('wr_public_export_xlsx', {});
          b64Download(r.dataB64, r.fileName, r.mime);
          notifyMsg(`원본 양식 엑셀을 내려받았습니다: ${r.fileName}`);
        } catch (e) {
          notifyMsg('엑셀 생성 실패: ' + ((e && e.message) || ''), true);
        } finally {
          bOpenXlsx.disabled = !WR.report;
          bOpenXlsx.textContent = '엑셀 다운로드 (.xlsx)';
        }
      };

      const bRef = h('button', 'icon', '새로 고침');
      bRef.type = 'button';
      bRef.onclick = () => loadOpenPortal();

      ob.append(h('span', 'grow'), toast, bOpenXlsx, bRef);
      root.append(ob);
    }

    const wrap = h('div', 'wr-wrap');

    // Authenticated board header + sub-tabs
    if (!WR.openMode) {
      const head = h('div', 'wr-head');
      const titleBox = h('div');
      titleBox.append(
        h('h2', '', '주간업무보고 · 공정 S-Curve · 회의 안건'),
        h('div', 'note', '오픈 링크로 28명 이상이 동시 작성하고, 원본 8시트 DECV 법인 엑셀 양식(.xlsx) 그대로 1클릭 취합합니다.')
      );
      const subTabs = h('div', 'tabs wr-subtabs');
      [['report', '협업 주간업무보고'], ['scurve', '공정 S-Curve · 진도 추이'], ['agenda', '주간 회의 안건']].forEach(([k, lb]) => {
        const b = h('button', '', lb);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(WR.sub === k));
        b.onclick = () => { WR.sub = k; renderWeekly(); };
        subTabs.append(b);
      });
      head.append(titleBox, h('span', 'grow'), subTabs);
      wrap.append(head);
    }

    if (WR.loading) {
      wrap.append(h('div', 'dbox note', '주간업무보고 데이터를 불러오는 중입니다...'));
      root.append(wrap);
      return;
    }

    if (WR.openMode || WR.sub === 'report') renderReportTab(wrap);
    else if (WR.sub === 'scurve') renderScurveTab(wrap);
    else renderAgendaTab(wrap);

    root.append(wrap);
  }

  /* ==================== Sub-tab 1 & Open Portal: 협업 주간업무보고 ==================== */
  function renderReportTab(wrap) {
    // Compute visible section set (respects admin toggle config AND ?scope=cm|all overrides)
    const visSet = getVisibleSectionKeySet();
    const enabledCount = WR.sections.filter((s) => visSet.has(s.key)).length;

    // Admin / Board toolbar (hidden in open portal)
    if (!WR.openMode) {
      const bar = h('div', 'dbox wr-bar');
      const wSel = h('select');
      wSel.setAttribute('aria-label', '주간보고 주차 선택');
      if (!WR.weeks.length) {
        const o = h('option', '', '등록된 주차 없음'); o.value = ''; wSel.append(o);
      } else {
        WR.weeks.forEach((w) => {
          const flags = [];
          if (w.openActive) flags.push('오픈중');
          if (w.isLocked) flags.push('마감');
          const tag = flags.length ? ` [${flags.join(' · ')}]` : '';
          const o = h('option', '', `${w.weekStart} ~ ${w.weekEnd} (${w.doneSections}/${w.totalSections} 완료)${tag}`);
          o.value = w.weekStart;
          wSel.append(o);
        });
        wSel.value = WR.curWeek;
      }
      wSel.onchange = () => { if (wSel.value) loadWeeklyDetail(wSel.value); };

      const doneCnt = WR.sections.filter((s) => s.status === '완료').length;
      const progBadge = h('span', 'wr-pbadge', WR.sections.length ? `완료 ${doneCnt} / ${WR.sections.length}` : '주차 없음');

      const bLink = h('button', '', '오픈 작성 링크 복사');
      bLink.type = 'button';
      bLink.title = '로그인 없이 누구나 금주 주간보고만 작성할 수 있는 전용 주소를 복사합니다.';
      bLink.onclick = () => {
        const u = new URL(location.href);
        u.search = '?wr=weekly';
        u.hash = '';
        const link = u.toString();
        if (typeof copyText === 'function') copyText(link, '오픈 작성 링크를 복사했습니다. Zalo 공지방에 붙여 넣어 공유하세요.');
        else navigator.clipboard.writeText(link);
      };

      let bVis = null;
      if (WR.isAdmin) {
        bVis = h('button', '', `표시 구역 설정 (${enabledCount}/${WR.sections.length || 12})`);
        bVis.type = 'button';
        bVis.title = '오픈 페이지에 표시할 부서 · 현장을 켜고 끕니다. (CM+현장 파일럿 / 전체 12곳 프리셋 지원)';
        bVis.onclick = () => openPortalConfigModal();
      }

      const pendingSecs = WR.sections.filter((s) => visSet.has(s.key) && (s.status !== '완료' || s.carriedOver));
      const bNudge = h('button', '', pendingSecs.length ? `미작성 독촉 복사 (${pendingSecs.length}곳)` : '전체 작성 완료');
      bNudge.type = 'button';
      bNudge.disabled = !WR.report || !pendingSecs.length || !!WR.report.isLocked;
      bNudge.title = '미작성 부서 · 현장 목록과 오픈 작성 링크를 Zalo 공지용으로 복사합니다.';
      bNudge.onclick = () => {
        const wEnd = WR.report.weekEnd || addDays(WR.report.weekStart, 4);
        const nStart = addDays(WR.report.weekStart, 7);
        const nEnd = addDays(wEnd, 7);
        const grpOrder = ['본사', '법인', '현장', '공통'];
        const byGrp = {};
        pendingSecs.forEach((s) => {
          const sc = schemaFor(s.key);
          const g = (sc && sc.group) || '공통';
          (byGrp[g] = byGrp[g] || []).push(s.name);
        });
        const grpLines = grpOrder.filter((g) => byGrp[g] && byGrp[g].length).map((g) => `- ${g}: ${byGrp[g].join(', ')}`);
        const u = new URL(location.href);
        u.search = '?wr=weekly';
        u.hash = '';
        const msg = [
          '[DECV 주간업무보고 작성 요청]',
          `대상 주차: 실적 ${fmtMdRange(WR.report.weekStart, wEnd)} / 계획 ${fmtMdRange(nStart, nEnd)}`,
          `진행 현황: ${WR.sections.length - pendingSecs.length}/${WR.sections.length} 완료 (미작성 ${pendingSecs.length}곳)`,
          '',
          '미작성 구역:',
          ...grpLines,
          '',
          '작성 링크 (로그인 불필요):',
          u.toString(),
          '* 본인 구역 선택 후 수정하고 [저장 · 작성완료] 클릭 부탁드립니다. (질문 · 의견은 포스트잇 메모로 남겨 주세요)',
        ].join('\n');
        if (typeof copyText === 'function') copyText(msg, `미작성 ${pendingSecs.length}곳 독촉 메시지를 복사했습니다. Zalo 공지방에 붙여 넣어 주세요.`);
        else navigator.clipboard.writeText(msg);
      };

      const bNew = h('button', '', '+ 새 주차 생성');
      bNew.type = 'button';
      bNew.onclick = () => openCreateWeekModal();

      const bXlsx = h('button', 'primary', '원본 양식 엑셀 다운로드 (.xlsx)');
      bXlsx.type = 'button';
      bXlsx.disabled = !WR.curWeek;
      bXlsx.onclick = async () => {
        bXlsx.disabled = true;
        bXlsx.textContent = '원본 8시트 취합 중...';
        try {
          const r = await api('wr_export_xlsx', { weekStart: WR.curWeek }, { flow: '주간보고 엑셀 생성' });
          b64Download(r.dataB64, r.fileName, r.mime);
          notifyMsg(`원본 양식 엑셀을 내려받았습니다: ${r.fileName}`);
        } catch (e) {
          notifyMsg('엑셀 생성 실패: ' + ((e && e.message) || ''), true);
        } finally {
          bXlsx.disabled = false;
          bXlsx.textContent = '원본 양식 엑셀 다운로드 (.xlsx)';
        }
      };

      bar.append(h('span', 'note', '보고 주차'), wSel, progBadge, h('span', 'grow'));
      if (bVis) bar.append(bVis);
      bar.append(bLink, bNudge);

      if (WR.isAdmin && WR.report) {
        if (!WR.report.openActive) {
          const bOpen = h('button', '', '오픈 주차로 지정');
          bOpen.type = 'button';
          bOpen.onclick = async () => {
            bOpen.disabled = true;
            try {
              await api('wr_set_week_flags', { weekStart: WR.curWeek, openActive: true, isLocked: false }, { flow: '오픈 주차 지정' });
              notifyMsg(`${WR.curWeek} 주차를 오픈 작성 주차로 지정했습니다.`);
              await loadWeeklyList(WR.curWeek);
            } catch (e) { notifyMsg(e.message || '변경 실패', true); bOpen.disabled = false; }
          };
          bar.append(bOpen);
        }
        const bLock = h('button', WR.report.isLocked ? '' : 'danger', WR.report.isLocked ? '마감 해제' : '금주 마감');
        bLock.type = 'button';
        bLock.onclick = async () => {
          bLock.disabled = true;
          try {
            await api('wr_set_week_flags', { weekStart: WR.curWeek, isLocked: !WR.report.isLocked }, { flow: '주차 마감 토글' });
            notifyMsg(WR.report.isLocked ? '마감을 해제했습니다.' : '금주 주간보고를 마감했습니다 (오픈 링크 읽기 전용 전환).');
            await loadWeeklyList(WR.curWeek);
          } catch (e) { notifyMsg(e.message || '변경 실패', true); bLock.disabled = false; }
        };
        bar.append(bLock);
      }

      const bRef = h('button', 'icon', '새로 고침');
      bRef.type = 'button';
      bRef.onclick = () => loadWeeklyList(WR.curWeek);

      bar.append(bNew, bXlsx, bRef);
      wrap.append(bar);
    }

    if (!WR.report || !WR.sections.length) {
      const em = h('div', 'dbox');
      em.append(h('b', '', '현재 열려 있는 주간업무보고가 없습니다.'), h('div', 'note', '관리자가 새 주차를 생성하면 바로 작성할 수 있습니다.'));
      wrap.append(em);
      return;
    }

    // Open mode filters sidebar/editor to visible sections; admin board shows all with '숨김' badge
    const displaySections = WR.openMode ? WR.sections.filter((s) => visSet.has(s.key)) : WR.sections;
    const sec = displaySections.find((s) => s.key === WR.selKey) || displaySections[0] || WR.sections[0];
    WR.selKey = sec.key;
    const schema = schemaFor(sec.key) || { key: sec.key, name: sec.name, group: '', maxLines: 20, photoSlots: [] };
    const prevSec = WR.prevSections[sec.key] || null;
    const isReadOnly = WR.openMode && !!WR.report.isLocked;

    // 2-pane wireframe layout: Left grouped navy sidebar + Right workspace
    const grid = h('div', 'wr-grid wr-portal');

    // --- Left Sidebar (desktop >900px) + Collapsible Switcher (mobile <=900px) ---
    const navWrap = h('div', 'wr-navwrap');
    const nav = h('div', 'dbox wr-nav wr-navy');
    const doneTotal = displaySections.filter((s) => s.status === '완료' && !s.carriedOver).length;
    const navH = h('div', 'wr-navh');
    navH.append(h('span', '', WR.scope === 'cm' ? 'CM · 현장 바로가기' : '부서 · 현장 바로가기'), h('b', 'mono', `${doneTotal}/${displaySections.length}`));
    nav.append(navH);

    const secStatusLabel = (s) => {
      if (WR.dirtyMap[s.key]) return '수정됨';
      if (s.status === '완료' && !s.carriedOver) return '완료';
      return '미작성';
    };
    const mobDet = h('details', 'wr-mob-nav');
    const mobSum = h('summary', 'wr-mob-sum');
    mobSum.append(
      h('span', 'wr-mob-cur', `${schema.group ? schema.group + ' · ' : ''}${sec.name}`),
      h('span', 'wr-mob-st ' + (WR.dirtyMap[sec.key] ? 'dirty' : (sec.status === '완료' && !sec.carriedOver ? 'ok' : '')), secStatusLabel(sec)),
      h('span', 'grow'),
      h('span', 'mono wr-mob-cnt', `${doneTotal}/${displaySections.length} 완료`)
    );
    const mobGrid = h('div', 'wr-mob-grid');
    mobDet.append(mobSum, mobGrid);

    const groups = ['본사', '법인', '현장', '공통'];
    const secByKey = new Map(displaySections.map((s) => [s.key, s]));
    const orderedKeys = WR.schema.length ? WR.schema.map((x) => x.key) : displaySections.map((x) => x.key);

    let captureDraft = () => {};

    const openNoteCount = (secKey) => WR.notes.filter((n) => n.sectionKey === secKey && !n.resolved).length;
    const secNotes = WR.notes.filter((n) => n.sectionKey === sec.key);
    const openSecNotes = secNotes.filter((n) => !n.resolved);
    const doneSecNotes = secNotes.filter((n) => n.resolved);

    const switchSection = (nextKey, fromMobile) => {
      if (nextKey !== sec.key && WR.dirtyMap[sec.key]) captureDraft();
      if (nextKey !== sec.key) WR.noteComposerOpen = false;
      WR.selKey = nextKey;
      renderWeekly();
      if (fromMobile) {
        const edEl = document.querySelector('#wr-root .wr-ed');
        if (edEl && edEl.scrollIntoView) edEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    };

    groups.forEach((grp) => {
      const grpItems = orderedKeys
        .map((k) => ({ s: secByKey.get(k), sc: schemaFor(k) }))
        .filter((x) => x.s && ((x.sc && x.sc.group) || '공통') === grp);
      if (!grpItems.length) return;
      nav.append(h('div', 'wr-nav-grp', grp));
      const mobGrp = h('div', 'wr-mob-grp', grp);
      mobGrid.append(mobGrp);
      grpItems.forEach(({ s }) => {
        const isDone = s.status === '완료' && !s.carriedOver;
        const isDirty = !!WR.dirtyMap[s.key];
        const nCnt = openNoteCount(s.key);
        const item = h('button', 'wr-sitem' + (s.key === sec.key ? ' on' : '') + (isDone ? ' done' : '') + (isDirty ? ' dirty' : ''));
        item.type = 'button';
        const top = h('div', 'wr-sitop');
        const rightIcons = h('span', 'wr-siicons');
        if (!WR.openMode && !visSet.has(s.key)) {
          const hb = h('span', 'wr-hidtag', '숨김');
          hb.title = '오픈 기본 링크(?wr=weekly)에서 현재 숨겨져 있습니다.';
          rightIcons.append(hb);
        }
        if (nCnt > 0) {
          const nb = h('span', 'wr-nbadge', String(nCnt));
          nb.title = `미확인 포스트잇 메모 ${nCnt}건`;
          rightIcons.append(nb);
        }
        const chk = h('span', 'wr-chk' + (isDone ? ' ok' : isDirty ? ' dirty' : ''), isDone ? '✓' : isDirty ? '●' : '');
        rightIcons.append(chk);
        top.append(h('span', 'wr-sname', s.name), rightIcons);
        const meta = [];
        if (s.type === 'site' && s.progressPct != null) meta.push(`공정 ${s.progressPct}%`);
        if (isDirty) meta.push('수정 중 (미저장)');
        else if (isDone) meta.push('작성완료');
        else if (s.carriedOver || s.status === '미작성') meta.push('전주 이월 (미작성)');
        if (nCnt > 0) meta.push(`메모 ${nCnt}`);
        item.append(top, h('div', 'wr-smeta', meta.join(' · ')));
        item.onclick = () => switchSection(s.key, false);
        nav.append(item);

        const mItem = h('button', 'wr-mob-btn' + (s.key === sec.key ? ' on' : '') + (isDone ? ' done' : '') + (isDirty ? ' dirty' : ''));
        mItem.type = 'button';
        const mRight = h('span', 'wr-siicons');
        if (nCnt > 0) mRight.append(h('span', 'wr-nbadge', String(nCnt)));
        mRight.append(h('span', 'wr-chk' + (isDone ? ' ok' : isDirty ? ' dirty' : ''), isDone ? '✓' : isDirty ? '●' : ''));
        mItem.append(h('span', '', s.name), mRight);
        mItem.onclick = () => { mobDet.open = false; switchSection(s.key, true); };
        mobGrid.append(mItem);
      });
    });

    navWrap.append(mobDet, nav);

    // Load unsaved draft if user edited this section earlier before switching tabs!
    const draft = WR.draftMap[sec.key] || null;

    // --- Right Workspace Panel ---
    const isInitiallyMuted = (sec.carriedOver || sec.status === '미작성') && !WR.dirtyMap[sec.key];
    const isInitiallyDone = sec.status === '완료' && !sec.carriedOver && !WR.dirtyMap[sec.key];
    const ed = h('section', 'dbox wr-ed ' + (isInitiallyDone ? 'st-done' : isInitiallyMuted ? 'st-muted' : 'st-editing'));

    // Section Header Strip
    const edHead = h('div', 'wr-edh');
    const titleBox = h('div');
    const hRow = h('div'); hRow.style.display = 'flex'; hRow.style.alignItems = 'center'; hRow.style.gap = '8px'; hRow.style.flexWrap = 'wrap';
    const stPill = h('span', 'wr-stpill ' + (isInitiallyDone ? 'done' : isInitiallyMuted ? 'muted' : 'editing'),
      isInitiallyDone ? '작성완료' : isInitiallyMuted ? '미작성 · 전주 이월 (수정한 문장이 파란색으로 표시됩니다)' : '수정됨 · 저장 필요');
    hRow.append(h('h3', '', schema.fullName || sec.name), stPill);
    titleBox.append(
      hRow,
      h('div', 'note', `판 v${sec.version}${sec.updatedAt ? ` · 최근 저장: ${sec.updatedAt}` : ' · 전주 내용에서 바뀐 부분만 고치고 저장하세요'}`)
    );

    const bNote = h('button', 'wr-notebtn' + (openSecNotes.length ? ' has' : ''),
      openSecNotes.length ? `포스트잇 (${openSecNotes.length})` : '+ 포스트잇 메모');
    bNote.type = 'button';
    bNote.disabled = isReadOnly && !secNotes.length;
    bNote.title = '이 구역에 질문 · 수정요청 · 의견 포스트잇을 붙입니다.';
    bNote.onclick = () => {
      if (WR.dirtyMap[sec.key]) captureDraft();
      WR.noteComposerOpen = !WR.noteComposerOpen;
      renderWeekly();
      if (WR.noteComposerOpen) {
        const nt = document.getElementById('wr-note-ta');
        if (nt) nt.focus();
      }
    };

    const bCopyPlan = h('button', '', '전주 계획 -> 금주 실적 복사');
    bCopyPlan.type = 'button';
    bCopyPlan.disabled = isReadOnly || !prevSec;

    const bNoChange = h('button', '', '변동 없음 · 완료 처리');
    bNoChange.type = 'button';
    bNoChange.hidden = !isInitiallyMuted || isReadOnly;

    const bRev = h('button', '', '이력 · 복구');
    bRev.type = 'button';
    bRev.hidden = WR.openMode;
    bRev.onclick = () => openRevisionsModal(WR.curWeek, sec);

    const isCheckingThis = WR.aiCheckingKey === sec.key;
    const bAiProof = h('button', 'wr-aibtn', isCheckingThis ? '✦ 검사 중...' : '✦ AI 맞춤법 검사');
    bAiProof.type = 'button';
    bAiProof.disabled = isReadOnly || isCheckingThis;
    bAiProof.title = 'Claude Opus로 오타 · 띄어쓰기 · 맞춤법 · 날짜/수치 오류를 검사합니다.';

    const bSave = h('button', 'primary', '저장 · 작성완료');
    bSave.type = 'button';
    bSave.disabled = isReadOnly;

    edHead.append(titleBox, h('span', 'grow'), bNote, bCopyPlan, bNoChange, bRev, bAiProof, bSave);
    ed.append(edHead);

    // Subtle tip banner reminding contributors that Excel auto-indents □/ㅇ/-
    ed.append(h('div', 'wr-indent-tip', '편하게 내용만 입력하세요 : 엑셀 다운로드 시 정본 양식의 앞 띄어쓰기(□ · ㅇ · -)와 소제목 굵기가 자동 정렬됩니다.'));

    // AI proofread result banner (shown when background auto-check finds suggestions)
    const curAiRes = WR.aiResultBySec[sec.key];
    let applyAiFixesFromState = () => {};
    if (curAiRes && !curAiRes.dismissed && Array.isArray(curAiRes.issues) && curAiRes.issues.length > 0) {
      const aiBar = h('div', 'wr-ai-bar');
      aiBar.append(
        h('b', '', `✦ AI 맞춤법 · 오류 제안 ${curAiRes.issues.length}건`),
        h('span', 'note', curAiRes.summary || '')
      );
      const bOpenAi = h('button', 'wr-aibtn', '확인 · 1클릭 수정');
      bOpenAi.type = 'button';
      bOpenAi.onclick = () => openProofreadModal(sec, curAiRes, (checked, saveNow) => applyAiFixesFromState(checked, saveNow));
      const bDismissAi = h('button', 'icon', '닫기');
      bDismissAi.type = 'button';
      bDismissAi.onclick = () => { curAiRes.dismissed = true; renderWeekly(); };
      aiBar.append(h('span', 'grow'), bOpenAi, bDismissAi);
      ed.append(aiBar);
    }

    // --- Split Post-it notes: section-wide vs line/phrase-anchored ---
    const sectionWideNotes = secNotes.filter((n) => !n.targetCol);
    const openSectionWide = sectionWideNotes.filter((n) => !n.resolved);
    const doneSectionWide = sectionWideNotes.filter((n) => n.resolved);
    const lineNotes = secNotes.filter((n) => !!n.targetCol);
    const editorRegistry = [];
    const colLabelOf = (n) => {
      const colTxt = n.targetCol === 'plan' ? '차주 계획' : '금주 실적';
      if (n.blockKey && schema.blocks) {
        const blk = schema.blocks.find((b) => b.key === n.blockKey);
        if (blk) return `${blk.label} · ${colTxt}`;
      }
      return colTxt;
    };

    // --- Per-Section Post-it Pinboard (ONLY shown when section-wide notes exist OR header button toggled open) ---
    if (sectionWideNotes.length > 0 || WR.noteComposerOpen) {
      const pin = h('div', 'wr-pinboard');
      const pinHd = h('div', 'wr-pin-hd');
      pinHd.append(
        h('b', '', `포스트잇 메모 · 확인 필요 ${openSecNotes.length}건`),
        h('span', 'note', '본문 문구를 드래그하거나 줄을 클릭해 [+ 메모]를 누르면 해당 줄에 바로 붙습니다. (엑셀 미포함)')
      );
      if (!isReadOnly && !WR.noteComposerOpen) {
        const bAddMore = h('button', 'icon', '+ 구역 메모 추가');
        bAddMore.type = 'button';
        bAddMore.onclick = () => {
          if (WR.dirtyMap[sec.key]) captureDraft();
          WR.noteComposerOpen = true;
          renderWeekly();
          const nt = document.getElementById('wr-note-ta');
          if (nt) nt.focus();
        };
        pinHd.append(h('span', 'grow'), bAddMore);
      }
      pin.append(pinHd);

      // Clickable jump list for all line/phrase-anchored Post-its in this section
      if (WR.noteComposerOpen && lineNotes.length > 0) {
        const jumpWrap = h('div', 'wr-jumps');
        lineNotes.forEach((ln) => {
          const btn = h('button', `wr-jumpchip c-${ln.color || 'yellow'}` + (ln.resolved ? ' done' : ''));
          btn.type = 'button';
          const tagTxt = `${colLabelOf(ln)} · ${ln.lineNo || 1}줄`;
          const snippet = ln.anchorText ? `"${ln.anchorText.slice(0, 22)}${ln.anchorText.length > 22 ? '...' : ''}" ` : '';
          btn.append(
            h('span', 'wr-jc-loc', tagTxt),
            h('span', 'wr-jc-txt', `${snippet}: ${ln.body.slice(0, 34)}${ln.body.length > 34 ? '...' : ''}`),
            h('span', 'wr-jc-go', '해당 줄 보기 ->')
          );
          btn.onclick = () => {
            const reg = editorRegistry.find((e) => e.targetCol === ln.targetCol && (e.blockKey || '') === (ln.blockKey || ''));
            if (reg) reg.jumpToNote(ln);
          };
          jumpWrap.append(btn);
        });
        pin.append(jumpWrap);
      }

      if (WR.noteComposerOpen && !isReadOnly) {
        const form = h('div', 'wr-note-form');
        const topRow = h('div', 'wr-note-top');
        const swWrap = h('div', 'wr-colors');
        let pickedColor = WR.noteColor || 'yellow';
        const swBtns = [];
        NOTE_COLORS.forEach(([ck, clb]) => {
          const sw = h('button', `wr-csw c-${ck}` + (pickedColor === ck ? ' on' : ''), clb);
          sw.type = 'button';
          sw.setAttribute('aria-pressed', String(pickedColor === ck));
          sw.onclick = () => {
            pickedColor = ck;
            WR.noteColor = ck;
            swBtns.forEach((b, i) => {
              const on = NOTE_COLORS[i][0] === ck;
              b.classList.toggle('on', on);
              b.setAttribute('aria-pressed', String(on));
            });
          };
          swBtns.push(sw);
          swWrap.append(sw);
        });

        const nAuth = h('input', 'wr-note-author');
        nAuth.type = 'text';
        nAuth.placeholder = '이름 (비워도 됨)';
        nAuth.maxLength = 40;
        nAuth.value = WR.authorName;
        nAuth.oninput = () => {
          WR.authorName = nAuth.value.trim();
          try { localStorage.setItem('decv_wr_note_author', WR.authorName); } catch (_) {}
        };
        topRow.append(swWrap, h('span', 'grow'), nAuth);

        const nTa = h('textarea', 'wr-note-ta');
        nTa.id = 'wr-note-ta';
        nTa.rows = 2;
        nTa.maxLength = 1000;
        nTa.placeholder = '구역 전체 공통 메모 (특정 문장은 본문 드래그 후 [📌 포스트잇 붙이기]를 쓰세요)';

        const actRow = h('div', 'rowx');
        const bCancel = h('button', '', '닫기');
        bCancel.type = 'button';
        bCancel.onclick = () => {
          if (WR.dirtyMap[sec.key]) captureDraft();
          WR.noteComposerOpen = false;
          renderWeekly();
        };
        const bPost = h('button', 'primary', '구역 메모 붙이기');
        bPost.type = 'button';
        const submitNote = async () => {
          const text = nTa.value.trim();
          if (!text) {
            notifyMsg('포스트잇 메모 내용을 입력해 주세요.', true);
            nTa.focus();
            return;
          }
          bPost.disabled = true;
          try {
            if (WR.dirtyMap[sec.key]) captureDraft();
            const act = WR.openMode ? 'wr_public_note_add' : 'wr_note_add';
            const r = await wrApi(act, {
              weekStart: WR.curWeek,
              sectionKey: sec.key,
              authorName: nAuth.value.trim(),
              color: pickedColor,
              body: text,
            }, { flow: '포스트잇 추가' });
            if (r && r.note) WR.notes.unshift(r.note);
            WR.noteComposerOpen = false;
            notifyMsg('포스트잇 메모를 붙였습니다.');
            renderWeekly();
          } catch (e) {
            notifyMsg((e && e.message) || '메모 저장에 실패했습니다.', true);
            bPost.disabled = false;
          }
        };
        bPost.onclick = submitNote;
        nTa.addEventListener('keydown', (ev) => {
          if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
            ev.preventDefault();
            submitNote();
          }
        });
        actRow.append(h('span', 'note', 'Ctrl+Enter 바로 등록 · 엑셀 미포함'), h('span', 'grow'), bCancel, bPost);
        form.append(topRow, nTa, actRow);
        pin.append(form);
      }

      const renderNoteCard = (n) => {
        const card = h('article', `wr-postit c-${n.color || 'yellow'}` + (n.resolved ? ' done' : ''));
        const head = h('div', 'wr-pi-hd');
        head.append(
          h('span', 'wr-pi-tag', NOTE_COLOR_LABEL[n.color] || '메모'),
          h('span', 'wr-pi-who', n.authorName || '익명'),
          h('span', 'grow'),
          h('span', 'wr-pi-time', fmtNoteTime(n.createdAt))
        );
        const bodyEl = h('div', 'wr-pi-body', n.body);
        card.append(head, bodyEl);
        if (!isReadOnly) {
          const ft = h('div', 'wr-pi-ft');
          const bTog = h('button', 'icon', n.resolved ? '다시 열기' : '확인완료');
          bTog.type = 'button';
          bTog.onclick = async () => {
            bTog.disabled = true;
            try {
              if (WR.dirtyMap[sec.key]) captureDraft();
              const act = WR.openMode ? 'wr_public_note_toggle' : 'wr_note_toggle';
              const r = await wrApi(act, { weekStart: WR.curWeek, id: n.id, resolved: !n.resolved }, { flow: '포스트잇 상태 변경' });
              if (r && r.note) {
                const idx = WR.notes.findIndex((x) => x.id === n.id);
                if (idx >= 0) WR.notes[idx] = r.note;
              }
              renderWeekly();
            } catch (e) {
              notifyMsg((e && e.message) || '상태 변경에 실패했습니다.', true);
              bTog.disabled = false;
            }
          };
          const bDel = h('button', 'icon', '삭제');
          bDel.type = 'button';
          bDel.onclick = async () => {
            bDel.disabled = true;
            try {
              if (WR.dirtyMap[sec.key]) captureDraft();
              const act = WR.openMode ? 'wr_public_note_delete' : 'wr_note_delete';
              await wrApi(act, { weekStart: WR.curWeek, id: n.id }, { flow: '포스트잇 삭제' });
              WR.notes = WR.notes.filter((x) => x.id !== n.id);
              notifyMsg('포스트잇 메모를 삭제했습니다.');
              renderWeekly();
            } catch (e) {
              notifyMsg((e && e.message) || '삭제에 실패했습니다.', true);
              bDel.disabled = false;
            }
          };
          ft.append(h('span', 'grow'), bTog, bDel);
          card.append(ft);
        }
        return card;
      };

      if (openSectionWide.length) {
        const gridEl = h('div', 'wr-postits');
        openSectionWide.forEach((n) => gridEl.append(renderNoteCard(n)));
        pin.append(gridEl);
      }

      if (doneSectionWide.length) {
        const rDet = h('details', 'wr-res-det');
        rDet.append(h('summary', '', `확인 완료된 구역 메모 (${doneSectionWide.length}건)`));
        const rGrid = h('div', 'wr-postits');
        doneSectionWide.forEach((n) => rGrid.append(renderNoteCard(n)));
        rDet.append(rGrid);
        pin.append(rDet);
      }

      ed.append(pin);
    }

    // Local editing state helpers -> switch muted gray to crisp editing border & snapshot draft!
    const taStacks = [];
    const markEditing = () => {
      if (isReadOnly) return;
      WR.dirtyMap[sec.key] = true;
      ed.classList.remove('st-muted', 'st-done');
      ed.classList.add('st-editing');
      stPill.className = 'wr-stpill editing';
      stPill.textContent = '수정됨 · 저장 버튼을 눌러 완료하세요';
      taStacks.forEach((st) => {
        st.classList.remove('is-muted', 'is-done');
        st.classList.add('is-editing');
      });
      captureDraft();
    };

    // --- Collapsible Previous Week Original Comparison (DEFAULT COLLAPSED -> zero wasted height!) ---
    if (prevSec) {
      const pDet = h('details', 'wr-prevdet');
      const pRange = WR.prevReport ? fmtMdRange(WR.prevReport.weekStart, WR.prevReport.weekEnd) : '전주';
      pDet.append(h('summary', '', `전주 원문 비교 보기 (${pRange}) - 필요할 때만 펼쳐서 대조하세요`));
      const pBody = h('div', 'wr-prevbody');
      const pLeft = h('div'); pLeft.append(h('b', '', '전주 실적'), h('pre', 'wr-prevpre', prevSec.actualText || '(없음)'));
      const pRight = h('div'); pRight.append(h('b', '', '전주 계획'), h('pre', 'wr-prevpre', prevSec.planText || '(없음)'));
      pBody.append(pLeft, pRight);
      pDet.append(pBody);
      ed.append(pDet);
    }

    // --- Shared 공통 (매출 · 인원 현황) Editor for 본사기획 & 본사재무 ---
    let kpiState = null;
    let kpiDirty = !!(draft && draft.kpiDirty);
    if (schema.hasCommonKpi) {
      kpiState = (draft && draft.commonKpi)
        ? JSON.parse(JSON.stringify(draft.commonKpi))
        : JSON.parse(JSON.stringify(WR.report.commonKpi || {}));
      if (!kpiState.sales) kpiState.sales = { contract: {}, service: {} };
      if (!kpiState.headcount) kpiState.headcount = { ko: {}, vn: {} };

      const kDet = h('details', 'wr-kpi-det');
      kDet.append(h('summary', '', '공통 : 매출 현황 · 인원 현황 숫자표 (본사기획 · 본사재무 공통 편집)'));
      const kBody = h('div', 'wr-kpi-body');

      // Labels bar
      const lBar = h('div', 'rowx');
      const inM = h('input'); inM.type = 'text'; inM.value = kpiState.salesMonthLabel || ''; inM.placeholder = '전월 (2026.11)'; inM.disabled = isReadOnly;
      const inY = h('input'); inY.type = 'text'; inY.value = kpiState.salesYearLabel || ''; inY.placeholder = "'26년 누계"; inY.disabled = isReadOnly;
      const inH = h('input'); inH.type = 'text'; inH.value = kpiState.headcountDateLabel || ''; inH.placeholder = '11/30기준 (단위 : 명)'; inH.disabled = isReadOnly;
      inM.oninput = () => { kpiState.salesMonthLabel = inM.value; kpiDirty = true; markEditing(); };
      inY.oninput = () => { kpiState.salesYearLabel = inY.value; kpiDirty = true; markEditing(); };
      inH.oninput = () => { kpiState.headcountDateLabel = inH.value; kpiDirty = true; markEditing(); };
      lBar.append(h('span', 'note', '전월 라벨'), inM, h('span', 'note', '누계 라벨'), inY, h('span', 'note', '인원 기준'), inH);
      kBody.append(lBar);

      // Sales Table (천 USD) with live auto-calculated sum & achievement %
      const sTbl = h('table', 'wr-kpitbl');
      sTbl.innerHTML = '<thead><tr><th>매출 구분 (천 USD)</th><th>전월 계획</th><th>전월 실적</th><th>전월 달성률</th><th>누계 계획</th><th>누계 실적</th><th>누계 달성률</th></tr></thead>';
      const sTb = h('tbody');
      const pctFmt = (a, p) => (Number(p) > 0 ? ((Number(a) / Number(p)) * 100).toFixed(1) + '%' : '-');
      const sumRow = h('tr');
      const sumCells = {};
      const recalcSales = () => {
        const c = kpiState.sales.contract, sv = kpiState.sales.service;
        const mP = (Number(c.mPlan) || 0) + (Number(sv.mPlan) || 0);
        const mA = (Number(c.mAct) || 0) + (Number(sv.mAct) || 0);
        const yP = (Number(c.yPlan) || 0) + (Number(sv.yPlan) || 0);
        const yA = (Number(c.yAct) || 0) + (Number(sv.yAct) || 0);
        if (sumCells.cM) sumCells.cM.textContent = pctFmt(c.mAct, c.mPlan);
        if (sumCells.cY) sumCells.cY.textContent = pctFmt(c.yAct, c.yPlan);
        if (sumCells.sM) sumCells.sM.textContent = pctFmt(sv.mAct, sv.mPlan);
        if (sumCells.sY) sumCells.sY.textContent = pctFmt(sv.yAct, sv.yPlan);
        sumRow.replaceChildren(
          h('td', '', '합계 (수식 자동)'),
          h('td', 'mono', mP.toFixed(1)),
          h('td', 'mono', mA.toFixed(1)),
          h('td', 'mono', pctFmt(mA, mP)),
          h('td', 'mono', yP.toFixed(1)),
          h('td', 'mono', yA.toFixed(1)),
          h('td', 'mono', pctFmt(yA, yP))
        );
      };
      [['contract', '도급사업', 'cM', 'cY'], ['service', '용역 및 기타사업', 'sM', 'sY']].forEach(([k, lb, mKey, yKey]) => {
        const tr = h('tr');
        tr.append(h('td', '', lb));
        const obj = kpiState.sales[k] || (kpiState.sales[k] = {});
        const mkIn = (fld) => {
          const td = h('td');
          const inp = h('input'); inp.type = 'number'; inp.step = '0.01'; inp.value = obj[fld] ?? ''; inp.disabled = isReadOnly;
          inp.oninput = () => { obj[fld] = inp.value === '' ? 0 : Number(inp.value); kpiDirty = true; markEditing(); recalcSales(); };
          td.append(inp);
          return td;
        };
        const mPct = h('td', 'mono'); sumCells[mKey] = mPct;
        const yPct = h('td', 'mono'); sumCells[yKey] = yPct;
        tr.append(mkIn('mPlan'), mkIn('mAct'), mPct, mkIn('yPlan'), mkIn('yAct'), yPct);
        sTb.append(tr);
      });
      sTb.append(sumRow);
      sTbl.append(sTb);
      recalcSales();
      const sWrap = h('div', 'dtwrap'); sWrap.append(sTbl);
      kBody.append(sWrap);

      // Headcount Table
      const hcCols = WR.headcountCols.length ? WR.headcountCols : [];
      if (hcCols.length) {
        const hTbl = h('table', 'wr-kpitbl hc');
        const hTh = h('tr');
        hTh.append(h('th', '', '인원 (명)'));
        hcCols.forEach((c) => hTh.append(h('th', '', c.label)));
        hTh.append(h('th', '', '계'));
        const hThead = h('thead'); hThead.append(hTh); hTbl.append(hThead);
        const hTb = h('tbody');
        const totKo = h('td', 'mono'), totVn = h('td', 'mono'), totAll = h('td', 'mono');
        const colSums = {};
        const recalcHc = () => {
          let koS = 0, vnS = 0;
          hcCols.forEach((c) => {
            const k = Number(kpiState.headcount.ko?.[c.key]) || 0;
            const v = Number(kpiState.headcount.vn?.[c.key]) || 0;
            koS += k; vnS += v;
            if (colSums[c.key]) colSums[c.key].textContent = String(k + v);
          });
          totKo.textContent = String(koS);
          totVn.textContent = String(vnS);
          totAll.textContent = String(koS + vnS);
        };
        [['ko', '아국인', totKo], ['vn', '현지인', totVn]].forEach(([rk, rlb, totTd]) => {
          const tr = h('tr');
          tr.append(h('td', '', rlb));
          const rowObj = kpiState.headcount[rk] || (kpiState.headcount[rk] = {});
          hcCols.forEach((c) => {
            const td = h('td');
            const inp = h('input'); inp.type = 'number'; inp.step = '1'; inp.min = '0';
            inp.value = rowObj[c.key] ?? 0; inp.disabled = isReadOnly;
            inp.oninput = () => { rowObj[c.key] = inp.value === '' ? 0 : Math.round(Number(inp.value)); kpiDirty = true; markEditing(); recalcHc(); };
            td.append(inp); tr.append(td);
          });
          tr.append(totTd);
          hTb.append(tr);
        });
        const trSum = h('tr');
        trSum.append(h('td', '', '합계'));
        hcCols.forEach((c) => { const td = h('td', 'mono'); colSums[c.key] = td; trSum.append(td); });
        trSum.append(totAll);
        hTb.append(trSum);
        hTbl.append(hTb);
        recalcHc();
        const hWrap = h('div', 'dtwrap'); hWrap.append(hTbl);
        kBody.append(hWrap);
      }

      kDet.append(kBody);
      ed.append(kDet);
    }

    // --- Site Progress Numeric Bar (only for 4 sites) ---
    let progInputs = null;
    if (sec.type === 'site') {
      const pbox = h('div', 'wr-progbox');
      const mkNum = (lb, val, step) => {
        const l = h('label', 'wr-pfld'); l.append(h('span', '', lb));
        const inp = h('input'); inp.type = 'number'; inp.step = step || '0.01';
        inp.value = val != null ? String(val) : ''; inp.disabled = isReadOnly;
        inp.oninput = () => markEditing();
        l.append(inp);
        return { wrap: l, inp };
      };
      const fElDays = mkNum('경과일 (일)', draft && draft.prog ? draft.prog.elapsedDays : sec.elapsedDays, '1');
      const fTotDays = mkNum('전체공기 (일)', draft && draft.prog ? draft.prog.totalDays : sec.totalDays, '1');
      const fElPct = mkNum('공기경과율 (%)', draft && draft.prog ? draft.prog.elapsedPct : sec.elapsedPct, '0.01');
      const fPrPct = mkNum('실적 공정률 (%)', draft && draft.prog ? draft.prog.progressPct : sec.progressPct, '0.01');
      pbox.append(fElDays.wrap, fTotDays.wrap, fElPct.wrap, fPrPct.wrap);
      let fPlanEl = null, fPlanPr = null;
      if (schema.hasPlanProgress) {
        fPlanEl = mkNum('차주 공기경과율 (%)', draft && draft.prog ? draft.prog.planElapsedPct : sec.planElapsedPct, '0.01');
        fPlanPr = mkNum('차주 목표 공정률 (%)', draft && draft.prog ? draft.prog.planProgressPct : sec.planProgressPct, '0.01');
        pbox.append(fPlanEl.wrap, fPlanPr.wrap);
      }
      const autoEl = () => {
        const d = Number(fElDays.inp.value), t = Number(fTotDays.inp.value);
        if (d > 0 && t > 0) fElPct.inp.value = ((d / t) * 100).toFixed(2);
      };
      fElDays.inp.addEventListener('input', autoEl);
      fTotDays.inp.addEventListener('input', autoEl);
      ed.append(pbox);
      progInputs = { fElDays, fTotDays, fElPct, fPrPct, fPlanEl, fPlanPr };
    }

    // --- 2-Column Editor (금주 실적 | 차주 계획) with Blue Diff + Drag-Select & Row-Pinned Post-its ---
    const stackStateCls = isInitiallyDone ? 'is-done' : isInitiallyMuted ? 'is-muted' : 'is-editing';
    const makeTaWithCounter = (label, value, maxLines, rowsHint, prevValue, meta) => {
      const targetCol = (meta && meta.targetCol) || 'actual';
      const blockKey = (meta && meta.blockKey) || '';
      const shortColLabel = (meta && meta.colLabel) || (targetCol === 'plan' ? '차주 계획' : '금주 실적');

      const box = h('div', 'wr-tafld');
      const hd = h('div', 'wr-ta-head');
      const modCnt = h('span', 'wr-modcnt');
      modCnt.hidden = true;
      const cnt = h('span', 'wr-rowcnt');
      hd.append(h('span', '', label), modCnt, cnt);

      const prevLineSet = new Set(
        String(prevValue || '')
          .replace(/\r\n/g, '\n')
          .split('\n')
          .map((ln) => ln.trim())
          .filter(Boolean)
      );

      const stack = h('div', 'wr-ta-stack ' + stackStateCls);
      const bg = h('div', 'wr-ta-bg');
      bg.setAttribute('aria-hidden', 'true');
      const gutter = h('div', 'wr-ta-gutter');
      const ta = h('textarea', 'wr-ta wr-ta-fg');
      ta.spellcheck = false;
      ta.rows = Math.max(4, Math.min(maxLines, 6));
      ta.value = value || '';
      ta.disabled = isReadOnly;

      let activeLineIdx = -1;
      let curLines = [];
      let bucketByLine = new Map();
      let pairSync = null;

      const openForLine = (lnIdx, anchorEl, compose, overrideText) => {
        const lineText = String(overrideText || curLines[lnIdx] || '').trim().slice(0, 120);
        openLinePopover({
          anchorEl: anchorEl || ta,
          secKey: sec.key,
          targetCol,
          blockKey,
          lineNo: lnIdx + 1,
          anchorText: lineText,
          colLabel: shortColLabel,
          lines: curLines,
          openCompose: compose,
          isReadOnly,
          captureBeforeMutate: () => { if (WR.dirtyMap[sec.key]) captureDraft(); },
        });
      };

      const syncGutter = () => {
        gutter.replaceChildren();
        const spans = bg.querySelectorAll('span[data-ln]');

        const pins = new Set();
        bucketByLine.forEach((arr, lnIdx) => {
          const sp = spans[lnIdx];
          if (!sp) return;
          const top = Math.max(2, Math.round(sp.offsetTop));
          const openList = arr.filter((n) => !n.resolved);
          const topNote = openList[0] || arr[0];
          const isAllDone = openList.length === 0;
          const btn = h(
            'button',
            `wr-gpin c-${topNote.color || 'yellow'}` + (isAllDone ? ' done' : ''),
            openList.length > 1 ? `📌${openList.length}` : '📌'
          );
          btn.type = 'button';
          btn.dataset.ln = String(lnIdx);
          btn.style.top = top + 'px';
          btn.title = `[${NOTE_COLOR_LABEL[topNote.color] || '메모'} · ${topNote.authorName || '익명'}] ${topNote.body}`;
          btn.onmousedown = (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            openForLine(lnIdx, btn, false, topNote.anchorText);
          };
          gutter.append(btn);
          pins.add(lnIdx);
        });

        // Focused line quick "+ 메모" button (desktop & mobile non-drag fallback)
        if (!isReadOnly && activeLineIdx >= 0 && activeLineIdx < spans.length && !pins.has(activeLineIdx)) {
          const sp = spans[activeLineIdx];
          const top = Math.max(2, Math.round(sp.offsetTop));
          const addBtn = h('button', 'wr-gadd', '+');
          addBtn.type = 'button';
          addBtn.title = `${activeLineIdx + 1}줄에 포스트잇 붙이기`;
          addBtn.style.top = top + 'px';
          addBtn.onmousedown = (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            openForLine(activeLineIdx, addBtn, true, curLines[activeLineIdx]);
          };
          gutter.append(addBtn);
        }
      };

      const syncScroll = () => {
        bg.scrollTop = ta.scrollTop;
        bg.scrollLeft = ta.scrollLeft;
        hideSelPill();
        syncGutter();
      };

      const syncCnt = () => {
        const n = lineCount(ta.value);
        cnt.textContent = `${n} / ${maxLines}줄`;
        cnt.className = 'wr-rowcnt' + (n > maxLines ? ' over' : n >= maxLines - 1 ? ' warn' : '');

        curLines = String(ta.value || '').replace(/\r\n/g, '\n').split('\n');
        bucketByLine = new Map();
        const edNotes = lineNotes.filter((nt) => nt.targetCol === targetCol && (nt.blockKey || '') === blockKey);
        edNotes.forEach((nt) => {
          const li = resolveNoteLineIdx(nt, curLines);
          if (!bucketByLine.has(li)) bucketByLine.set(li, []);
          bucketByLine.get(li).push(nt);
        });

        const frag = document.createDocumentFragment();
        let modCount = 0;
        for (let i = 0; i < curLines.length; i++) {
          const ln = curLines[i];
          const trimmed = ln.trim();
          const isMod = Boolean(trimmed && (!prevSec || !prevLineSet.has(trimmed)));
          const lineBucket = bucketByLine.get(i) || [];
          const topOpen = lineBucket.find((x) => !x.resolved) || null;

          const sp = document.createElement('span');
          sp.dataset.ln = String(i);
          sp.className = isMod ? 'wr-ln-mod' : 'wr-ln-same';
          if (isMod) modCount++;

          if (topOpen) {
            const phrase = String(topOpen.anchorText || '').trim();
            const matchIdx = (phrase && ln) ? ln.indexOf(phrase) : -1;
            if (matchIdx >= 0) {
              if (matchIdx > 0) sp.appendChild(document.createTextNode(ln.slice(0, matchIdx)));
              const mk = document.createElement('mark');
              mk.className = `wr-hl-note c-${topOpen.color || 'yellow'}`;
              mk.textContent = phrase;
              sp.appendChild(mk);
              const after = ln.slice(matchIdx + phrase.length);
              if (after) sp.appendChild(document.createTextNode(after));
            } else {
              sp.classList.add('wr-ln-note', `c-${topOpen.color || 'yellow'}`);
              sp.textContent = ln;
            }
          } else {
            sp.textContent = ln;
          }

          frag.appendChild(sp);
          frag.appendChild(document.createTextNode('\n'));
        }
        bg.replaceChildren(frag);
        syncScroll();

        if (modCount > 0) {
          modCnt.textContent = `수정 ${modCount}줄`;
          modCnt.hidden = false;
        } else {
          modCnt.textContent = '';
          modCnt.hidden = true;
        }
        if (pairSync) pairSync();
      };

      const checkSelectionPill = (clientX, clientY) => {
        if (isReadOnly) return;
        const s = ta.selectionStart;
        const e = ta.selectionEnd;
        if (typeof s !== 'number' || typeof e !== 'number' || e <= s) {
          hideSelPill();
          return;
        }
        const rawSel = ta.value.slice(s, e);
        const firstNonEmpty = rawSel.replace(/\r\n/g, '\n').split('\n').map((x) => x.trim()).find(Boolean) || '';
        const cleanSel = firstNonEmpty.replace(/\s+/g, ' ').trim().slice(0, 120);
        if (!cleanSel) {
          hideSelPill();
          return;
        }
        const lnIdx = lineIdxFromPos(ta.value, s);
        activeLineIdx = lnIdx;
        syncGutter();

        let cx = clientX;
        let cy = clientY;
        if (!cx || !cy) {
          const rect = ta.getBoundingClientRect();
          const sp = bg.querySelector(`span[data-ln="${lnIdx}"]`);
          cx = rect.left + Math.min(220, rect.width / 2);
          cy = rect.top + (sp ? (sp.offsetTop - ta.scrollTop) : 20);
        }
        showSelPill(cx, cy, () => {
          const sp = bg.querySelector(`span[data-ln="${lnIdx}"]`);
          const pinAnchor = gutter.querySelector(`[data-ln="${lnIdx}"]`) || sp || ta;
          openForLine(lnIdx, pinAnchor, true, cleanSel);
        });
      };

      const updateActiveLine = () => {
        if (typeof ta.selectionStart !== 'number') return;
        const nextIdx = lineIdxFromPos(ta.value, ta.selectionStart);
        if (nextIdx !== activeLineIdx) {
          activeLineIdx = nextIdx;
          syncGutter();
        }
      };

      syncCnt();
      ta.addEventListener('input', () => { updateActiveLine(); syncCnt(); markEditing(); });
      ta.addEventListener('scroll', syncScroll);
      ta.addEventListener('click', () => { updateActiveLine(); });
      ta.addEventListener('focus', () => { updateActiveLine(); });
      ta.addEventListener('mouseup', (ev) => {
        updateActiveLine();
        setTimeout(() => checkSelectionPill(ev.clientX, ev.clientY), 0);
      });
      ta.addEventListener('keyup', (ev) => {
        updateActiveLine();
        if (ev.key === 'Escape') { hideSelPill(); return; }
        if (ev.shiftKey) checkSelectionPill(0, 0);
        else if (ta.selectionEnd === ta.selectionStart) hideSelPill();
      });
      ta.addEventListener('blur', () => {
        setTimeout(() => {
          activeLineIdx = -1;
          syncGutter();
          hideSelPill();
        }, 160);
      });

      if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(() => syncGutter());
        ro.observe(ta);
      }

      editorRegistry.push({
        targetCol,
        blockKey,
        jumpToNote(note) {
          const lnIdx = resolveNoteLineIdx(note, curLines);
          const sp = bg.querySelector(`span[data-ln="${lnIdx}"]`);
          if (sp) {
            ta.scrollTop = Math.max(0, sp.offsetTop - Math.round((ta.clientHeight || 200) / 3));
            syncScroll();
          }
          if (stack.scrollIntoView) stack.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setTimeout(() => {
            const pinEl = gutter.querySelector(`[data-ln="${lnIdx}"]`) || stack;
            openForLine(lnIdx, pinEl, false, note.anchorText);
          }, 220);
        },
      });

      taStacks.push(stack);
      stack.append(bg, gutter, ta);
      box.append(hd, stack);
      return {
        box,
        ta,
        syncCnt,
        syncGutter,
        maxLines,
        setPairSync(fn) { pairSync = fn; },
      };
    };

    const bindPairAutoSize = (aEd, pEd, colsEl, isSingle) => {
      const run = () => {
        const wrRoot = document.getElementById('wr-root');
        const prevRootTop = wrRoot ? wrRoot.scrollTop : 0;
        const prevWinY = window.scrollY;
        const minH = Math.max(110, Math.min(aEd.maxLines || 6, 6) * 21 + 22);

        aEd.ta.style.minHeight = '0px';
        pEd.ta.style.minHeight = '0px';
        aEd.ta.style.height = 'auto';
        pEd.ta.style.height = 'auto';

        if (window.innerWidth > 800) {
          const targetH = Math.max(minH, aEd.ta.scrollHeight + 8, pEd.ta.scrollHeight + 8);
          if (isSingle && window.innerWidth > 900) {
            aEd.ta.style.minHeight = targetH + 'px';
            pEd.ta.style.minHeight = targetH + 'px';
            aEd.ta.style.height = '100%';
            pEd.ta.style.height = '100%';
          } else {
            aEd.ta.style.height = targetH + 'px';
            pEd.ta.style.height = targetH + 'px';
          }
        } else {
          aEd.ta.style.height = Math.max(minH, aEd.ta.scrollHeight + 8) + 'px';
          pEd.ta.style.height = Math.max(minH, pEd.ta.scrollHeight + 8) + 'px';
        }

        if (wrRoot) wrRoot.scrollTop = prevRootTop;
        if (window.scrollY !== prevWinY) window.scrollTo(0, prevWinY);
        aEd.syncGutter();
        pEd.syncGutter();
      };
      aEd.setPairSync(run);
      pEd.setPairSync(run);
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
      else setTimeout(run, 0);
      if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(() => run());
        ro.observe(colsEl);
      }
    };

    let singleEditors = null;
    let blockEditors = null;

    const wEnd = WR.report.weekEnd || addDays(WR.report.weekStart, 4);
    const nStart = addDays(WR.report.weekStart, 7);
    const nEnd = addDays(wEnd, 7);
    const actRangeLb = `금주 실적 (${fmtMdRange(WR.report.weekStart, wEnd)})`;
    const plnRangeLb = `차주 계획 (${fmtMdRange(nStart, nEnd)})`;

    if (schema.blocks && schema.blocks.length) {
      blockEditors = {};
      const blkData = (draft && draft.blocks) ? draft.blocks : ((sec.extra && sec.extra.blocks) ? sec.extra.blocks : {});
      const prevBlks = (prevSec && prevSec.extra && prevSec.extra.blocks) ? prevSec.extra.blocks : {};
      schema.blocks.forEach((b) => {
        const card = h('div', 'wr-blk');
        card.append(h('div', 'wr-blkh', `${b.label} (엑셀 고정 ${b.maxLines}줄)`));
        const cols = h('div', 'wr-cols2');
        const curB = blkData[b.key] || { actual: '', plan: '' };
        const pvB = prevBlks[b.key] || { actual: '', plan: '' };
        const aEd = makeTaWithCounter(actRangeLb, curB.actual, b.maxLines, Math.min(b.maxLines + 1, 9), pvB.actual, { targetCol: 'actual', blockKey: b.key, colLabel: `${b.label} · 금주 실적` });
        const pEd = makeTaWithCounter(plnRangeLb, curB.plan, b.maxLines, Math.min(b.maxLines + 1, 9), pvB.plan, { targetCol: 'plan', blockKey: b.key, colLabel: `${b.label} · 차주 계획` });
        cols.append(aEd.box, pEd.box);
        card.append(cols);
        ed.append(card);
        bindPairAutoSize(aEd, pEd, cols);
        blockEditors[b.key] = { actual: aEd, plan: pEd };
      });
    } else {
      const cols = h('div', 'wr-cols2 is-single');
      const maxL = schema.maxLines || 20;
      const aVal = draft && draft.actualText !== undefined ? draft.actualText : sec.actualText;
      const pVal = draft && draft.planText !== undefined ? draft.planText : sec.planText;
      const pvAct = prevSec ? (prevSec.actualText || '') : '';
      const pvPln = prevSec ? (prevSec.planText || '') : '';
      const aEd = makeTaWithCounter(actRangeLb, aVal, maxL, Math.min(Math.max(12, maxL), 18), pvAct, { targetCol: 'actual', blockKey: '', colLabel: '금주 실적' });
      const pEd = makeTaWithCounter(plnRangeLb, pVal, maxL, Math.min(Math.max(12, maxL), 18), pvPln, { targetCol: 'plan', blockKey: '', colLabel: '차주 계획' });
      cols.append(aEd.box, pEd.box);
      ed.append(cols);
      bindPairAutoSize(aEd, pEd, cols, true);
      singleEditors = { actual: aEd, plan: pEd };
    }

    // [전주 계획 -> 금주 실적 복사] handler
    bCopyPlan.onclick = () => {
      if (!prevSec || isReadOnly) return;
      if (blockEditors && schema.blocks) {
        const prevBlks = (prevSec.extra && prevSec.extra.blocks) || {};
        schema.blocks.forEach((b) => {
          const pv = prevBlks[b.key];
          if (pv && pv.plan != null) {
            blockEditors[b.key].actual.ta.value = pv.plan;
            blockEditors[b.key].actual.syncCnt();
          }
        });
      } else if (singleEditors) {
        singleEditors.actual.ta.value = prevSec.planText || '';
        singleEditors.actual.syncCnt();
      }
      markEditing();
      notifyMsg('전주 차주계획을 금주 실적 초안으로 가져왔습니다. 수정 후 저장해 주세요.');
    };

    // --- Bottom Photo Strip (only for 4 sites [4 slots] & 법인 흥옌 [2 map slots]) ---
    const slotDefs = Array.isArray(schema.photoSlots) ? schema.photoSlots : [];
    const basePhotos = (draft && Array.isArray(draft.photos)) ? draft.photos : (sec.photos || []);
    const curPhotos = slotDefs.map((sd) => {
      const found = basePhotos.find((p) => Number(p.slot) === sd.slot) || basePhotos[sd.slot];
      return found
        ? Object.assign({}, found, { slot: sd.slot })
        : { id: `tpl_${sec.key}_${sd.slot}`, slot: sd.slot, driveFileId: '', templateDefault: true, caption: sd.label, fileName: '' };
    });

    // Wire draft snapshot function now that all editors are initialized
    captureDraft = () => {
      const snap = { photos: slotDefs.length ? curPhotos.map((p) => Object.assign({}, p)) : undefined };
      if (blockEditors && schema.blocks) {
        snap.blocks = {};
        schema.blocks.forEach((b) => {
          snap.blocks[b.key] = {
            actual: blockEditors[b.key].actual.ta.value,
            plan: blockEditors[b.key].plan.ta.value,
          };
        });
      } else if (singleEditors) {
        snap.actualText = singleEditors.actual.ta.value;
        snap.planText = singleEditors.plan.ta.value;
      }
      if (progInputs) {
        snap.prog = {
          elapsedDays: progInputs.fElDays.inp.value,
          totalDays: progInputs.fTotDays.inp.value,
          elapsedPct: progInputs.fElPct.inp.value,
          progressPct: progInputs.fPrPct.inp.value,
          planElapsedPct: progInputs.fPlanEl ? progInputs.fPlanEl.inp.value : '',
          planProgressPct: progInputs.fPlanPr ? progInputs.fPlanPr.inp.value : '',
        };
      }
      if (kpiState) {
        snap.commonKpi = JSON.parse(JSON.stringify(kpiState));
        snap.kpiDirty = kpiDirty;
      }
      WR.draftMap[sec.key] = snap;
    };

    if (slotDefs.length) {
      const phSec = h('div', 'wr-phsec');
      const phHd = h('div', 'wr-phhd');
      phHd.append(
        h('b', '', sec.key === 'corp_tcc' ? '토지보상 현황 지도 (2칸)' : '현장전경 및 공사 현황 사진 (4칸)'),
        h('span', 'note', '각 사진 칸을 클릭하거나 파일을 끌어다 놓거나, 캡처 후 Ctrl+V 로 바로 붙여넣으세요.')
      );
      phSec.append(phHd);

      const phGrid = h('div', 'wr-phgrid');
      if (slotDefs.length === 2) phGrid.style.gridTemplateColumns = 'repeat(auto-fill,minmax(280px,1fr))';

      slotDefs.forEach((sd, idx) => {
        const ph = curPhotos[idx];
        const card = h('div', 'wr-phslot' + (ph.driveFileId ? ' fresh' : ''));
        card.tabIndex = 0;

        const imgWrap = h('div', 'wr-phimg');
        loadSlotThumb(imgWrap, ph, sec.key, sd.slot);

        const capIn = h('input', 'wr-phcap');
        capIn.type = 'text';
        capIn.value = ph.caption || '';
        capIn.placeholder = `${sd.label} 설명`;
        capIn.disabled = isReadOnly;
        capIn.oninput = () => { ph.caption = capIn.value; markEditing(); };

        const fIn = h('input');
        fIn.type = 'file';
        fIn.accept = 'image/*';
        fIn.hidden = true;

        const uploadFile = async (file) => {
          if (!file || isReadOnly) return;
          imgWrap.textContent = '사진 압축 · 업로드 중...';
          try {
            const rs = await resizePhoto(file, 1280, 0.85);
            const b64 = await blobToB64(rs.blob);
            const act = WR.openMode ? 'wr_public_photo_upload' : 'wr_photo_upload';
            const r = await wrApi(act, {
              weekStart: WR.curWeek,
              sectionKey: sec.key,
              slot: sd.slot,
              authorName: WR.authorName || '작성자',
              name: rs.name,
              mime: 'image/jpeg',
              caption: capIn.value || sd.label,
              width: rs.width,
              height: rs.height,
              data: b64,
            }, { flow: '주간보고 사진 업로드' });
            Object.assign(ph, r.photo, { slot: sd.slot, caption: capIn.value || r.photo.caption });
            WR.photoCache[`drv:${ph.driveFileId}`] = `data:image/jpeg;base64,${b64}`;
            card.classList.add('fresh');
            loadSlotThumb(imgWrap, ph, sec.key, sd.slot);
            markEditing();
            notifyMsg(`[${sd.label}] 사진을 올렸습니다. [저장 · 작성완료]를 눌러 확정하세요.`);
          } catch (e) {
            loadSlotThumb(imgWrap, ph, sec.key, sd.slot);
            notifyMsg('사진 업로드 실패: ' + ((e && e.message) || ''), true);
          }
        };

        fIn.onchange = () => { if (fIn.files && fIn.files[0]) uploadFile(fIn.files[0]); fIn.value = ''; };
        imgWrap.onclick = () => { if (!isReadOnly) fIn.click(); };

        // Drag & drop
        card.addEventListener('dragover', (ev) => { ev.preventDefault(); if (!isReadOnly) card.classList.add('drag'); });
        card.addEventListener('dragleave', () => card.classList.remove('drag'));
        card.addEventListener('drop', (ev) => {
          ev.preventDefault();
          card.classList.remove('drag');
          const f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
          if (f && f.type.startsWith('image/')) uploadFile(f);
        });

        // Clipboard Ctrl+V paste right onto the focused photo slot!
        card.addEventListener('paste', (ev) => {
          if (isReadOnly) return;
          const items = (ev.clipboardData && ev.clipboardData.items) || [];
          for (let i = 0; i < items.length; i++) {
            if (items[i].type && items[i].type.startsWith('image/')) {
              ev.preventDefault();
              const f = items[i].getAsFile();
              if (f) uploadFile(f);
              return;
            }
          }
        });

        const ft = h('div', 'rowx');
        const bPick = h('button', 'icon', '사진 교체'); bPick.type = 'button'; bPick.disabled = isReadOnly;
        bPick.onclick = () => fIn.click();
        ft.append(h('span', 'note', sd.label), h('span', 'grow'), bPick);

        card.append(imgWrap, capIn, ft, fIn);
        phGrid.append(card);
      });

      phSec.append(phGrid);
      ed.append(phSec);
    }

    // --- AI Proofread helper (manual button + non-blocking auto-check after save) ---
    const getEditorContentsPayload = () => {
      const out = { weekStart: WR.curWeek, sectionKey: sec.key };
      if (blockEditors && schema.blocks) {
        out.blocks = {};
        schema.blocks.forEach((b) => {
          out.blocks[b.key] = {
            actual: blockEditors[b.key].actual.ta.value,
            plan: blockEditors[b.key].plan.ta.value,
          };
        });
      } else if (singleEditors) {
        out.actualText = singleEditors.actual.ta.value;
        out.planText = singleEditors.plan.ta.value;
      }
      return out;
    };

    const applyCheckedIssues = async (checkedIssues, saveNow) => {
      if (!Array.isArray(checkedIssues) || !checkedIssues.length) return;
      const replaceLine = (ta, lineNo, original, suggested) => {
        const arr = String(ta.value || '').replace(/\r\n/g, '\n').split('\n');
        let idx = lineNo - 1;
        if (idx < 0 || idx >= arr.length || arr[idx].trim() !== original.trim()) {
          const found = arr.findIndex((ln) => ln.trim() === original.trim());
          if (found < 0) return false;
          idx = found;
        }
        const lead = (arr[idx].match(/^\s*/) || [''])[0];
        arr[idx] = lead + suggested;
        ta.value = arr.join('\n');
        return true;
      };
      let applied = 0;
      const touched = new Set();
      checkedIssues.forEach((it) => {
        let edPair = null;
        if (blockEditors && it.blockKey && blockEditors[it.blockKey]) {
          edPair = blockEditors[it.blockKey][it.col === 'plan' ? 'plan' : 'actual'];
        } else if (singleEditors) {
          edPair = singleEditors[it.col === 'plan' ? 'plan' : 'actual'];
        }
        if (edPair && replaceLine(edPair.ta, it.lineNo, it.original, it.suggested)) {
          applied++;
          touched.add(edPair);
        }
      });
      if (applied > 0) {
        touched.forEach((edp) => edp.syncCnt());
        markEditing();
        delete WR.aiResultBySec[sec.key];
        if (saveNow) {
          await doSave({ skipAutoProofread: true });
        } else {
          notifyMsg(`AI 수정 제안 ${applied}건을 반영했습니다. [저장 · 작성완료]를 눌러 확정하세요.`);
        }
      }
    };
    applyAiFixesFromState = applyCheckedIssues;

    const runProofread = async (payloadOverride, opts) => {
      const { openModalOnDone, secName } = opts || {};
      const targetKey = (payloadOverride && payloadOverride.sectionKey) || sec.key;
      WR.aiCheckingKey = targetKey;
      if (openModalOnDone) {
        bAiProof.disabled = true;
        bAiProof.textContent = '✦ 검사 중...';
        notifyMsg(`✦ Claude Opus가 [${secName || sec.name}] 오타 · 띄어쓰기 · 날짜를 검사 중입니다...`);
      }
      try {
        const act = WR.openMode ? 'wr_public_proofread' : 'wr_proofread';
        const r = await wrApi(act, payloadOverride || getEditorContentsPayload(), { flow: 'AI 맞춤법 검사', bg: !openModalOnDone });
        const resultObj = {
          model: r.model || 'claude-opus-5-6',
          summary: r.summary || '',
          issues: Array.isArray(r.issues) ? r.issues : [],
          costUsd: Number(r.costUsd || 0),
          dismissed: false,
        };
        WR.aiResultBySec[targetKey] = resultObj;
        WR.aiCheckingKey = '';
        if (openModalOnDone) {
          notifyMsg(resultObj.issues.length ? `✦ AI 검사 완료 : 수정 제안 ${resultObj.issues.length}건` : '✦ AI 검사 완료 : 오류 없음!');
          openProofreadModal(sec, resultObj, (checked, saveNow) => applyCheckedIssues(checked, saveNow));
        } else {
          if (resultObj.issues.length) {
            notifyMsg(`저장 완료 · ✦ AI 수정 제안 ${resultObj.issues.length}건 (상단 배지에서 1클릭 적용)`);
          } else {
            notifyMsg(`[${secName || sec.name}] 저장 완료 · ✦ AI 검사 오류 없음!`);
          }
          renderWeekly();
        }
      } catch (e) {
        WR.aiCheckingKey = '';
        if (openModalOnDone) {
          notifyMsg('AI 맞춤법 검사 실패: ' + ((e && e.message) || ''), true);
        }
      } finally {
        if (openModalOnDone) {
          bAiProof.disabled = isReadOnly;
          bAiProof.textContent = '✦ AI 맞춤법 검사';
        }
      }
    };

    bAiProof.onclick = () => runProofread(getEditorContentsPayload(), { openModalOnDone: true, secName: sec.name });

    // --- Unified Save Handler (both [저장 · 작성완료] and [변동 없음 · 완료 처리]) ---
    const doSave = async (opts) => {
      if (isReadOnly) return;
      const hadChanges = Boolean(WR.dirtyMap[sec.key]);
      const proofPayload = getEditorContentsPayload();

      bSave.disabled = true;
      bNoChange.disabled = true;
      try {
        const payload = {
          weekStart: WR.curWeek,
          sectionKey: sec.key,
          authorName: WR.openMode ? '' : (WR.authorName || ''),
          baseVersion: sec.version,
          status: '완료',
          photos: slotDefs.length ? curPhotos : sec.photos,
        };
        if (blockEditors && schema.blocks) {
          const blocks = {};
          schema.blocks.forEach((b) => {
            blocks[b.key] = {
              actual: blockEditors[b.key].actual.ta.value,
              plan: blockEditors[b.key].plan.ta.value,
            };
          });
          payload.extra = { blocks };
        } else if (singleEditors) {
          payload.actualText = singleEditors.actual.ta.value;
          payload.planText = singleEditors.plan.ta.value;
        }
        if (progInputs) {
          payload.elapsedDays = progInputs.fElDays.inp.value === '' ? null : Number(progInputs.fElDays.inp.value);
          payload.totalDays = progInputs.fTotDays.inp.value === '' ? null : Number(progInputs.fTotDays.inp.value);
          payload.elapsedPct = progInputs.fElPct.inp.value === '' ? null : Number(progInputs.fElPct.inp.value);
          payload.progressPct = progInputs.fPrPct.inp.value === '' ? null : Number(progInputs.fPrPct.inp.value);
          if (progInputs.fPlanEl) payload.planElapsedPct = progInputs.fPlanEl.inp.value === '' ? null : Number(progInputs.fPlanEl.inp.value);
          if (progInputs.fPlanPr) payload.planProgressPct = progInputs.fPlanPr.inp.value === '' ? null : Number(progInputs.fPlanPr.inp.value);
        }
        if (kpiState && kpiDirty) payload.commonKpi = kpiState;

        const act = WR.openMode ? 'wr_public_save' : 'wr_section_save';
        const r = await wrApi(act, payload, { flow: '주간보고 저장' });
        const idx = WR.sections.findIndex((x) => x.key === sec.key);
        if (idx >= 0 && r.section) WR.sections[idx] = r.section;
        if (r.commonKpi && WR.report) WR.report.commonKpi = r.commonKpi;
        delete WR.dirtyMap[sec.key];
        delete WR.draftMap[sec.key];
        notifyMsg(hadChanges && !(opts && opts.skipAutoProofread)
          ? `[${sec.name}] 저장 완료! ✦ AI가 맞춤법을 자동 확인 중...`
          : `[${sec.name}] 작성 완료로 저장했습니다!`);
        if (!WR.openMode) {
          api('wr_list', {}, { flow: '주간보고 목록', bg: true }).then((lr) => {
            if (lr && Array.isArray(lr.weeks)) WR.weeks = lr.weeks;
            if (lr && Array.isArray(lr.scurve)) WR.scurve = lr.scurve;
          }).catch(() => {});
        }
        renderWeekly();
        if (hadChanges && !(opts && opts.skipAutoProofread) && !isReadOnly) {
          runProofread(proofPayload, { openModalOnDone: false, secName: sec.name });
        }
      } catch (e) {
        notifyMsg((e && e.message) || '저장에 실패했습니다.', true);
        bSave.disabled = false;
        bNoChange.disabled = false;
      }
    };

    bSave.onclick = doSave;
    bNoChange.onclick = doSave;

    grid.append(navWrap, ed);
    wrap.append(grid);
  }

  /* ==================== AI Proofread Review Modal (Claude Opus, R10.8 / Inline Yellow Diff R10.9) ==================== */
  function buildInlineDiffFrags(origStr, suggStr) {
    const a = String(origStr || '');
    const b = String(suggStr || '');
    const n = a.length;
    const m = b.length;
    const markA = new Uint8Array(n);
    const markB = new Uint8Array(m);
    const isWordCh = (ch) => /[0-9A-Za-z가-힣]/.test(ch);

    if (n * m <= 90000) {
      // Character-level LCS DP for exact multi-spot typo & spacing diffs
      const cols = m + 1;
      const dp = new Uint16Array((n + 1) * cols);
      for (let i = n - 1; i >= 0; i--) {
        const rowOff = i * cols;
        const nextRowOff = (i + 1) * cols;
        for (let j = m - 1; j >= 0; j--) {
          if (a.charCodeAt(i) === b.charCodeAt(j)) {
            dp[rowOff + j] = dp[nextRowOff + j + 1] + 1;
          } else {
            const down = dp[nextRowOff + j];
            const right = dp[rowOff + j + 1];
            dp[rowOff + j] = down >= right ? down : right;
          }
        }
      }
      let i = 0;
      let j = 0;
      while (i < n && j < m) {
        if (a.charCodeAt(i) === b.charCodeAt(j)) {
          i++;
          j++;
        } else if (dp[(i + 1) * cols + j] >= dp[i * cols + j + 1]) {
          markA[i] = 1;
          if (j > 0 && isWordCh(b[j - 1])) markB[j - 1] = 1;
          if (j < m && isWordCh(b[j])) markB[j] = 1;
          i++;
        } else {
          markB[j] = 1;
          if (i > 0 && isWordCh(a[i - 1])) markA[i - 1] = 1;
          if (i < n && isWordCh(a[i])) markA[i] = 1;
          j++;
        }
      }
      while (i < n) { markA[i++] = 1; }
      while (j < m) { markB[j++] = 1; }
    } else {
      // Fallback common prefix/suffix for very long lines
      let p = 0;
      while (p < n && p < m && a[p] === b[p]) p++;
      let s = 0;
      while (s < n - p && s < m - p && a[n - 1 - s] === b[m - 1 - s]) s++;
      for (let i = p; i < n - s; i++) markA[i] = 1;
      for (let j = p; j < m - s; j++) markB[j] = 1;
    }

    // Expand marks outward to whole words so 1-char typos & spacing fixes stand out clearly
    const expandToWords = (str, arr) => {
      const out = new Uint8Array(arr);
      const len = str.length;
      for (let k = 0; k < len; k++) {
        if (!arr[k]) continue;
        let l = k;
        while (l > 0 && isWordCh(str[l - 1])) { l--; out[l] = 1; }
        let r = k;
        while (r + 1 < len && isWordCh(str[r + 1])) { r++; out[r] = 1; }
      }
      return out;
    };

    const expA = expandToWords(a, markA);
    const expB = expandToWords(b, markB);

    const toFrag = (str, mask, cls) => {
      const frag = document.createDocumentFragment();
      let idx = 0;
      while (idx < str.length) {
        const isHi = mask[idx] === 1;
        let end = idx + 1;
        while (end < str.length && (mask[end] === 1) === isHi) end++;
        const chunk = str.slice(idx, end);
        if (isHi) {
          const mk = document.createElement('mark');
          mk.className = cls;
          mk.textContent = chunk;
          frag.appendChild(mk);
        } else {
          frag.appendChild(document.createTextNode(chunk));
        }
        idx = end;
      }
      return frag;
    };

    return {
      origFrag: toFrag(a, expA, 'wr-ai-hl-orig'),
      suggFrag: toFrag(b, expB, 'wr-ai-hl-sugg'),
    };
  }

  function openProofreadModal(sec, res, onApply) {
    let dlg = document.getElementById('wr-aidlg');
    if (dlg) dlg.remove();
    dlg = h('dialog', 'wr-xlsdlg');
    dlg.id = 'wr-aidlg';

    const issues = Array.isArray(res && res.issues) ? res.issues : [];
    const hd = h('div', 'mfield-hd');
    hd.append(h('b', '', `✦ AI 맞춤법 · 오류 검수 : ${sec.name}`), h('span', 'grow'));
    const xb = h('button', 'icon', '✕'); xb.type = 'button'; xb.onclick = () => dlg.close();
    hd.append(xb);

    const body = h('div', 'mfield-body');
    const costTxt = res && res.costUsd ? ` · \$${Number(res.costUsd).toFixed(4)}` : '';
    body.append(h('div', 'note', `${(res && res.summary) || '검사 완료'} (${(res && res.model) || 'claude-opus-5-6'}${costTxt})`));

    const chkItems = [];
    if (!issues.length) {
      body.append(h('div', 'wr-ai-clean', '발견된 오타 · 띄어쓰기 · 맞춤법 · 날짜 오류가 없습니다!'));
    } else {
      issues.forEach((it) => {
        const card = h('label', 'wr-ai-item');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = true;
        chkItems.push({ cb, it });

        const content = h('div', 'wr-ai-body');
        const meta = h('div', 'wr-ai-meta');
        meta.append(
          h('span', 'wr-ai-type', it.type || '맞춤법'),
          h('span', 'wr-ai-loc', `${it.colLabel || (it.col === 'plan' ? '차주 계획' : '금주 실적')} · ${it.lineNo}줄`),
          h('span', 'note', it.reason || '')
        );
        const { origFrag, suggFrag } = buildInlineDiffFrags(it.original, it.suggested);
        const diff = h('div', 'wr-ai-diff');
        const rowOrig = h('div', 'wr-ai-row orig');
        const txtOrig = h('span', 'wr-ai-rtxt'); txtOrig.appendChild(origFrag);
        rowOrig.append(h('span', 'wr-ai-rlb orig', '원문'), txtOrig);
        const rowSugg = h('div', 'wr-ai-row sugg');
        const txtSugg = h('span', 'wr-ai-rtxt'); txtSugg.appendChild(suggFrag);
        rowSugg.append(h('span', 'wr-ai-rlb sugg', '수정'), txtSugg);
        diff.append(rowOrig, rowSugg);
        content.append(meta, diff);
        card.append(cb, content);
        body.append(card);
      });
    }

    const ft = h('div', 'mfield-ft');
    const cBtn = h('button', '', '닫기'); cBtn.type = 'button'; cBtn.onclick = () => dlg.close();
    ft.append(cBtn);
    if (issues.length) {
      const bFill = h('button', '', '편집창에만 반영');
      bFill.type = 'button';
      bFill.onclick = async () => {
        const picked = chkItems.filter((x) => x.cb.checked).map((x) => x.it);
        dlg.close();
        if (picked.length && onApply) await onApply(picked, false);
      };
      const bSaveFix = h('button', 'primary', '선택 항목 적용 후 저장');
      bSaveFix.type = 'button';
      bSaveFix.onclick = async () => {
        const picked = chkItems.filter((x) => x.cb.checked).map((x) => x.it);
        dlg.close();
        if (picked.length && onApply) await onApply(picked, true);
      };
      ft.append(bFill, bSaveFix);
    }
    dlg.append(hd, body, ft);
    document.body.append(dlg);
    dlg.showModal();
  }

  /* ==================== Admin Portal Visibility & Dual-Link Config Modal (R10.7) ==================== */
  function openPortalConfigModal() {
    let dlg = document.getElementById('wr-visdlg');
    if (dlg) dlg.remove();
    dlg = h('dialog', 'wr-xlsdlg');
    dlg.id = 'wr-visdlg';

    const hd = h('div', 'mfield-hd');
    hd.append(h('b', '', '주간보고 표시 구역 설정 (버전 · 부서 ON/OFF)'), h('span', 'grow'));
    const xb = h('button', 'icon', '✕'); xb.type = 'button'; xb.onclick = () => dlg.close();
    hd.append(xb);

    const body = h('div', 'mfield-body');
    body.append(h('div', 'note', '기본 오픈 링크(?wr=weekly)에 보일 부서 · 현장을 켜고 끕니다. 숨긴 구역도 엑셀 다운로드 시 원본 8시트 양식과 기존 내용이 그대로 보존됩니다.'));

    const allKeys = WR.sections.map((s) => s.key);
    const cmKeys = (WR.portalConfig && WR.portalConfig.presets && Array.isArray(WR.portalConfig.presets.cm))
      ? WR.portalConfig.presets.cm
      : ['hq_cm', 'site_k8hh1', 'site_k8ct1', 'site_tht', 'site_k2ct1'];
    const curSet = new Set(
      WR.portalConfig && Array.isArray(WR.portalConfig.visibleSections) && WR.portalConfig.visibleSections.length
        ? WR.portalConfig.visibleSections
        : allKeys
    );

    const chkMap = new Map();
    const applyPreset = (keys) => {
      const s = new Set(keys);
      chkMap.forEach((inp, k) => { inp.checked = s.has(k); });
    };

    const pBar = h('div', 'wr-vis-presets');
    const bCm = h('button', '', `CM + 현장 파일럿 (${cmKeys.length}곳)`);
    bCm.type = 'button';
    bCm.onclick = () => applyPreset(cmKeys);
    const bAll = h('button', '', `전체 전사 (${allKeys.length}곳)`);
    bAll.type = 'button';
    bAll.onclick = () => applyPreset(allKeys);
    pBar.append(h('span', 'note', '빠른 프리셋'), bCm, bAll);
    body.append(pBar);

    const groups = ['본사', '법인', '현장', '공통'];
    const orderedKeys = WR.schema.length ? WR.schema.map((x) => x.key) : allKeys;
    const secByKey = new Map(WR.sections.map((s) => [s.key, s]));
    groups.forEach((grp) => {
      const items = orderedKeys
        .map((k) => ({ s: secByKey.get(k), sc: schemaFor(k) }))
        .filter((x) => x.s && ((x.sc && x.sc.group) || '공통') === grp);
      if (!items.length) return;
      body.append(h('div', 'wr-vis-grp', grp));
      const gWrap = h('div', 'wr-vis-grid');
      items.forEach(({ s }) => {
        const lbl = h('label', 'wr-vis-chk');
        const inp = document.createElement('input');
        inp.type = 'checkbox';
        inp.checked = curSet.has(s.key);
        chkMap.set(s.key, inp);
        lbl.append(inp, h('span', '', s.name));
        gWrap.append(lbl);
      });
      body.append(gWrap);
    });

    // Ready-to-share dual URLs
    const mkUrl = (search) => {
      const u = new URL(location.href);
      u.search = search;
      u.hash = '';
      return u.toString();
    };
    const lBox = h('div', 'wr-vis-links');
    lBox.append(h('b', '', '바로 쓰는 배포 주소 (2개 버전 동시 운영 가능)'));
    [
      ['설정 연동 기본 링크', '?wr=weekly'],
      ['CM + 현장 전용 고정 링크', '?wr=weekly&scope=cm'],
      ['전체 12곳 고정 링크', '?wr=weekly&scope=all'],
    ].forEach(([lb, qs]) => {
      const url = mkUrl(qs);
      const row = h('div', 'wr-vis-lrow');
      const code = h('code', 'mono', url);
      const cp = h('button', 'icon', '복사');
      cp.type = 'button';
      cp.onclick = () => {
        if (typeof copyText === 'function') copyText(url, `${lb}를 복사했습니다.`);
        else navigator.clipboard.writeText(url);
      };
      row.append(h('span', 'wr-vis-llb', lb), code, cp);
      lBox.append(row);
    });
    body.append(lBox);

    const ft = h('div', 'mfield-ft');
    const cBtn = h('button', '', '취소'); cBtn.type = 'button'; cBtn.onclick = () => dlg.close();
    const sBtn = h('button', 'primary', '저장');
    sBtn.type = 'button';
    sBtn.onclick = async () => {
      const next = [];
      chkMap.forEach((inp, k) => { if (inp.checked) next.push(k); });
      if (!next.length) {
        notifyMsg('최소 1개 이상의 부서 · 현장을 선택해 주세요.', true);
        return;
      }
      sBtn.disabled = true;
      try {
        const r = await api('wr_set_portal_config', { visibleSections: next }, { flow: '표시 구역 저장' });
        applyPortalConfig(r.portalConfig);
        notifyMsg(`오픈 주간보고 표시 구역을 저장했습니다. (${next.length}/${allKeys.length}곳 표시)`);
        dlg.close();
        renderWeekly();
      } catch (e) {
        notifyMsg((e && e.message) || '설정 저장에 실패했습니다.', true);
        sBtn.disabled = false;
      }
    };
    ft.append(cBtn, sBtn);
    dlg.append(hd, body, ft);
    document.body.append(dlg);
    dlg.showModal();
  }

  /* ==================== Revision History & 1-Click Admin Rollback Modal ==================== */
  async function openRevisionsModal(weekStart, sec) {
    let dlg = document.getElementById('wr-revdlg');
    if (dlg) dlg.remove();
    dlg = h('dialog', 'wr-xlsdlg');
    dlg.id = 'wr-revdlg';

    const hd = h('div', 'mfield-hd');
    hd.append(h('b', '', `[${sec.name}] 수정 이력 · 1클릭 복구 (${weekStart})`), h('span', 'grow'));
    const xb = h('button', 'icon', '✕'); xb.type = 'button'; xb.onclick = () => dlg.close();
    hd.append(xb);

    const body = h('div', 'mfield-body');
    body.append(h('div', 'note', '누가 덮어썼거나 실수로 지웠을 때 직전 버전을 즉시 복구할 수 있습니다. (복구 시 현재 내용도 자동 백업됩니다)'));
    const listBox = h('div', '', '이력을 불러오는 중...');
    body.append(listBox);

    const ft = h('div', 'mfield-ft');
    const cBtn = h('button', '', '닫기'); cBtn.type = 'button'; cBtn.onclick = () => dlg.close();
    ft.append(cBtn);
    dlg.append(hd, body, ft);
    document.body.append(dlg);
    dlg.showModal();
    dlg.addEventListener('click', (ev) => { if (ev.target === dlg) dlg.close(); });

    try {
      const r = await api('wr_revisions_list', { weekStart, sectionKey: sec.key }, { flow: '주간보고 이력' });
      const revs = Array.isArray(r.revisions) ? r.revisions : [];
      listBox.replaceChildren();
      if (!revs.length) {
        listBox.append(h('div', 'dbox note', '아직 저장된 이전 수정 이력이 없습니다.'));
        return;
      }
      const tbl = h('table', 'dt');
      tbl.innerHTML = '<thead><tr><th>판</th><th>저장 시각</th><th>저장자</th><th>경로</th><th>실적 미리보기</th><th></th></tr></thead>';
      const tb = h('tbody');
      revs.forEach((rv) => {
        const tr = h('tr');
        const tdAct = h('td');
        if (WR.isAdmin) {
          const bRest = h('button', 'icon', '이 버전 복구');
          bRest.type = 'button';
          bRest.onclick = async () => {
            bRest.disabled = true;
            try {
              const rr = await api('wr_revision_restore', { revisionId: rv.id }, { flow: '주간보고 복구' });
              const idx = WR.sections.findIndex((x) => x.key === sec.key);
              if (idx >= 0 && rr.section) WR.sections[idx] = rr.section;
              notifyMsg(`[${sec.name}] v${rv.version} 버전으로 복구했습니다.`);
              dlg.close();
              renderWeekly();
            } catch (e) {
              notifyMsg(e.message || '복구 실패', true);
              bRest.disabled = false;
            }
          };
          tdAct.append(bRest);
        }
        tr.append(
          h('td', 'mono', `v${rv.version}`),
          h('td', 'mono', rv.createdAt || ''),
          h('td', '', rv.savedBy || '-'),
          h('td', 'note', rv.source === 'open' ? '오픈링크' : rv.source === 'restore_backup' ? '복구전백업' : '메인보드'),
          h('td', 'note', (rv.actualPreview || '(비어 있음)').replace(/\n/g, ' ')),
          tdAct
        );
        tb.append(tr);
      });
      tbl.append(tb);
      const tw = h('div', 'dtwrap'); tw.append(tbl);
      listBox.append(tw);
    } catch (e) {
      listBox.textContent = '이력 조회 실패: ' + ((e && e.message) || '');
    }
  }

  /* ==================== Create Week Modal ==================== */
  function openCreateWeekModal() {
    let dlg = document.getElementById('wr-newdlg');
    if (dlg) dlg.remove();
    dlg = h('dialog', 'mfield-dlg');
    dlg.id = 'wr-newdlg';
    const hd = h('div', 'mfield-hd');
    hd.append(h('b', '', '새 주간업무보고 주차 생성'), h('span', 'grow'));
    const xb = h('button', 'icon', '✕'); xb.type = 'button'; xb.onclick = () => dlg.close();
    hd.append(xb);

    const body = h('div', 'mfield-body');
    const latest = WR.weeks[0];
    const nextMon = latest ? addDays(latest.weekStart, 7) : new Date().toISOString().slice(0, 10);
    const nextFri = addDays(nextMon, 4);

    const inS = h('input'); inS.type = 'date'; inS.value = nextMon;
    const inE = h('input'); inE.type = 'date'; inE.value = nextFri;
    const cbCopy = h('input'); cbCopy.type = 'checkbox'; cbCopy.checked = true; cbCopy.style.width = 'auto';
    const cbOpen = h('input'); cbOpen.type = 'checkbox'; cbOpen.checked = true; cbOpen.style.width = 'auto';

    const r1 = h('div', 'mfield-row2');
    const f1 = h('label', 'mfield-fld'); f1.append(h('span', '', '시작일 (월요일)'), inS);
    const f2 = h('label', 'mfield-fld'); f2.append(h('span', '', '종료일 (금요일)'), inE);
    r1.append(f1, f2);
    const f3 = h('label'); f3.style.display = 'inline-flex'; f3.style.alignItems = 'center'; f3.style.gap = '8px'; f3.style.fontSize = '13px';
    f3.append(cbCopy, document.createTextNode('전주 내용을 미작성(연한 회색 이월) 초안으로 자동 복사'));
    const f4 = h('label'); f4.style.display = 'inline-flex'; f4.style.alignItems = 'center'; f4.style.gap = '8px'; f4.style.fontSize = '13px';
    f4.append(cbOpen, document.createTextNode('생성 즉시 오픈 작성 링크(?wr=weekly)의 활성 주차로 전환'));
    const st = h('div', 'mfield-st');
    body.append(r1, f3, f4, st);

    const ft = h('div', 'mfield-ft');
    const cBtn = h('button', '', '취소'); cBtn.type = 'button'; cBtn.onclick = () => dlg.close();
    const goBtn = h('button', 'primary', '주차 생성'); goBtn.type = 'button';
    goBtn.onclick = async () => {
      goBtn.disabled = true;
      try {
        const r = await api('wr_create_week', {
          weekStart: inS.value,
          weekEnd: inE.value,
          copyPrev: cbCopy.checked,
          setOpenActive: cbOpen.checked,
        }, { flow: '새 주차 생성' });
        dlg.close();
        notifyMsg(`${r.weekStart} 주간업무보고를 생성했습니다.`);
        await loadWeeklyList(r.weekStart);
      } catch (e) {
        st.textContent = (e && e.message) || '생성에 실패했습니다.';
        st.className = 'mfield-st bad';
        goBtn.disabled = false;
      }
    };
    ft.append(cBtn, goBtn);
    dlg.append(hd, body, ft);
    document.body.append(dlg);
    dlg.showModal();
  }

  /* ==================== Sub-tab 2: 현장별 공정 S-Curve · 진도 추이 ==================== */
  function buildSvgLineChart({ labels, series, yMax = 100, todayIdx = -1, height = 250 }) {
    const W = 760, H = height, padL = 46, padR = 24, padT = 22, padB = 34;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const n = Math.max(1, labels.length);
    const xAt = (i) => padL + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);
    const yAt = (v) => padT + plotH - (Math.max(0, Math.min(yMax, Number(v) || 0)) / yMax) * plotH;

    let svg = `<svg viewBox="0 0 ${W} ${H}" class="wr-svg" role="img" aria-label="공정률 S-Curve 차트">`;
    for (let g = 0; g <= 5; g++) {
      const val = Math.round((yMax / 5) * g);
      const y = yAt(val);
      svg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--rule)" stroke-dasharray="${g === 0 ? '' : '3,3'}"/>`;
      svg += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${val}%</text>`;
    }
    if (todayIdx >= 0 && todayIdx < n) {
      const tx = xAt(todayIdx);
      svg += `<line x1="${tx}" y1="${padT}" x2="${tx}" y2="${H - padB}" stroke="var(--late)" stroke-width="1.5" stroke-dasharray="4,3"/>`;
      svg += `<text x="${tx + 4}" y="${padT + 12}" font-size="10.5" font-weight="700" fill="var(--late)">오늘</text>`;
    }
    const step = n > 10 ? Math.ceil(n / 8) : 1;
    labels.forEach((lb, i) => {
      if (i % step !== 0 && i !== n - 1) return;
      svg += `<text x="${xAt(i)}" y="${H - 10}" text-anchor="middle" font-size="11" fill="var(--muted)">${lb}</text>`;
    });
    series.forEach((sr, sIdx) => {
      const pts = [];
      sr.values.forEach((v, i) => {
        if (v != null && Number.isFinite(Number(v))) pts.push({ x: xAt(i), y: yAt(v), v: Number(v), i });
      });
      if (!pts.length) return;
      const d = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
      svg += `<path d="${d}" fill="none" stroke="${sr.color}" stroke-width="${sr.width || 2.5}" ${sr.dash ? `stroke-dasharray="${sr.dash}"` : ''}/>`;
      pts.forEach((p, idx) => {
        svg += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="${sr.color}" stroke="var(--surface)" stroke-width="1.5"><title>${sr.name} (${labels[p.i]}): ${p.v}%</title></circle>`;
        if (pts.length <= 8 || idx === pts.length - 1) {
          const dy = sIdx === 0 ? -9 : 15;
          svg += `<text x="${p.x.toFixed(1)}" y="${(p.y + dy).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="600" fill="${sr.color}">${p.v}%</text>`;
        }
      });
    });
    svg += '</svg>';
    return svg;
  }

  function renderScurveTab(wrap) {
    const secA = h('section', 'dbox');
    const hdA = h('div', 'dsec');
    hdA.append(h('h3', '', '1. 현장별 주간 진도율 추이 (공기경과율 vs 실적 공정률)'), h('span', 'note', '주간업무보고에 입력된 현장 공정률 기준'));
    secA.append(hdA);

    if (!WR.scurve.length) {
      secA.append(h('div', 'note', '아직 누적된 현장 공정률 데이터가 없습니다.'));
    } else {
      const tbl = h('table', 'dt');
      const th = h('tr');
      ['현장명', '기준 주차', '공기경과율', '실적 공정률', '진도 편차', '전주 대비', '진도 막대'].forEach((t) => th.append(h('th', '', t)));
      const thead = h('thead'); thead.append(th); tbl.append(thead);
      const tbody = h('tbody');
      WR.scurve.forEach((site) => {
        const last = site.points[site.points.length - 1];
        const prev = site.points.length > 1 ? site.points[site.points.length - 2] : null;
        const gap = (last.elapsedPct != null && last.progressPct != null) ? (last.progressPct - last.elapsedPct) : null;
        const delta = (prev && prev.progressPct != null && last.progressPct != null) ? (last.progressPct - prev.progressPct) : null;
        const tr = h('tr');
        tr.style.cursor = 'pointer';
        tr.onclick = () => { WR.scurveSite = site.key; renderWeekly(); };
        const barCell = h('td');
        const barWrap = h('div', 'wr-pbar');
        const elMark = h('i', 'wr-pbar-el'); elMark.style.left = `${Math.min(100, last.elapsedPct || 0)}%`;
        const prFill = h('span', 'wr-pbar-pr'); prFill.style.width = `${Math.min(100, last.progressPct || 0)}%`;
        barWrap.append(prFill, elMark);
        barCell.append(barWrap);

        const gTd = h('td', 'mono ' + (gap != null && gap < -5 ? 'wr-bad' : gap != null && gap < 0 ? 'wr-warn' : 'wr-ok'),
          gap != null ? `${gap >= 0 ? '+' : ''}${gap.toFixed(2)}%p` : '-');
        const dTd = h('td', 'mono', delta != null ? `${delta >= 0 ? '+' : ''}${delta.toFixed(2)}%p` : '-');
        tr.append(
          h('td', '', site.name),
          h('td', 'mono', last.week),
          h('td', 'mono', last.elapsedPct != null ? `${last.elapsedPct}%` : '-'),
          h('td', 'mono', last.progressPct != null ? `${last.progressPct}%` : '-'),
          gTd, dTd, barCell
        );
        tbody.append(tr);
      });
      tbl.append(tbody);
      const tw = h('div', 'dtwrap'); tw.append(tbl);
      secA.append(tw);

      const chips = h('div', 'chips wr-schips');
      if (WR.scurveSite === 'all' || !WR.scurve.some((s) => s.key === WR.scurveSite)) WR.scurveSite = WR.scurve[0].key;
      WR.scurve.forEach((site) => {
        const b = h('button', '', site.name);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(WR.scurveSite === site.key));
        b.onclick = () => { WR.scurveSite = site.key; renderWeekly(); };
        chips.append(b);
      });
      secA.append(chips);

      const active = WR.scurve.find((s) => s.key === WR.scurveSite) || WR.scurve[0];
      const leg = h('div', 'wr-leg');
      leg.innerHTML = '<span><i style="background:#14213a;border-top:2px dashed #14213a"></i>공기경과율 (%)</span>'
        + '<span><i style="background:#2563eb"></i>실적 공정률 (%)</span>';
      const svgBox = h('div', 'wr-svgbox');
      const maxVal = Math.max(10, ...active.points.flatMap((p) => [Number(p.elapsedPct || 0), Number(p.progressPct || 0)]));
      const yMaxAuto = maxVal <= 15 ? 20 : maxVal <= 40 ? 50 : 100;
      svgBox.innerHTML = buildSvgLineChart({
        labels: active.points.map((p) => p.week.slice(5)),
        yMax: yMaxAuto,
        series: [
          { name: '공기경과율', color: '#475569', dash: '6,4', width: 2, values: active.points.map((p) => p.elapsedPct) },
          { name: '실적 공정률', color: '#2563eb', width: 3, values: active.points.map((p) => p.progressPct) },
        ],
      });
      secA.append(leg, svgBox);
    }
    wrap.append(secA);

    const secB = h('section', 'dbox');
    const hdB = h('div', 'dsec');
    hdB.append(h('h3', '', '2. 사업 일정표 기반 계획 vs 실적 누적 S-Curve'), h('span', 'note', '프로젝트 일정표(종료일 · 완료일 기준) 자동 산출'));
    secB.append(hdB);

    const projs = (typeof PROJECTS !== 'undefined' && Array.isArray(PROJECTS)) ? PROJECTS : [];
    const validProjs = projs.filter((p) => {
      try { const s = projSummary(p); return s && s.n > 0; } catch (_) { return false; }
    });
    if (!validProjs.length) {
      secB.append(h('div', 'note', '업무가 등록된 사업이 없습니다.'));
    } else {
      if (!WR.scurveProj || !validProjs.includes(WR.scurveProj)) WR.scurveProj = validProjs[0];
      const pSel = h('select');
      pSel.setAttribute('aria-label', 'S-Curve 사업 선택');
      validProjs.forEach((p) => { const o = h('option', '', p); o.value = p; pSel.append(o); });
      pSel.value = WR.scurveProj;
      pSel.onchange = () => { WR.scurveProj = pSel.value; renderWeekly(); };
      const topRow = h('div', 'rowx'); topRow.style.marginBottom = '10px';
      topRow.append(h('span', 'note', '대상 사업'), pSel);
      secB.append(topRow);

      const s = projSummary(WR.scurveProj);
      const leaves = s.ids.filter((id) => s.R[id] && !s.R[id].grp).map((id) => ({ t: s.b.T[id], r: s.R[id] }));
      let minD = Infinity, maxD = -Infinity;
      leaves.forEach(({ r }) => {
        if (Number.isFinite(r.S)) minD = Math.min(minD, r.S);
        if (Number.isFinite(r.E)) maxD = Math.max(maxD, r.E);
        if (Number.isFinite(r.e)) maxD = Math.max(maxD, r.e);
      });
      if (Number.isFinite(minD) && Number.isFinite(maxD) && maxD >= minD) {
        const span = Math.max(7, maxD - minD);
        const stepDays = span > 180 ? 14 : 7;
        const buckets = [];
        for (let d = minD; d <= maxD; d += stepDays) buckets.push(d);
        if (buckets[buckets.length - 1] < maxD) buckets.push(maxD);
        const tot = leaves.length;
        const todayNum = typeof NOW !== 'undefined' ? NOW : Math.floor(Date.now() / 864e5);
        let todayIdx = -1;
        const planVals = [], actVals = [];
        buckets.forEach((bd, idx) => {
          if (todayIdx < 0 && bd >= todayNum) todayIdx = idx;
          const pCnt = leaves.filter(({ r }) => r.E <= bd).length;
          planVals.push(Number(((pCnt / tot) * 100).toFixed(1)));
          if (bd <= todayNum + stepDays) {
            const aCnt = leaves.filter(({ t, r }) => {
              if (r.st !== 'done') return false;
              const dd = t.doneDate && typeof day === 'function' ? day(t.doneDate) : r.e;
              return dd <= bd;
            }).length;
            actVals.push(Number(((aCnt / tot) * 100).toFixed(1)));
          } else {
            actVals.push(null);
          }
        });
        const legB = h('div', 'wr-leg');
        legB.innerHTML = '<span><i style="background:#64748b;border-top:2px dashed #64748b"></i>계획 누적 완료율 (%)</span>'
          + '<span><i style="background:#2e7d5b"></i>실적 누적 완료율 (%)</span>';
        const svgB = h('div', 'wr-svgbox');
        svgB.innerHTML = buildSvgLineChart({
          labels: buckets.map((bd) => (typeof iso === 'function' ? iso(bd).slice(5) : String(bd))),
          series: [
            { name: '계획 누적', color: '#64748b', dash: '6,4', width: 2, values: planVals },
            { name: '실적 누적', color: '#2e7d5b', width: 3, values: actVals },
          ],
          todayIdx,
        });
        secB.append(legB, svgB);
      }
    }
    wrap.append(secB);
  }

  /* ==================== Sub-tab 3: 주간 회의 안건 자동 정리 ==================== */
  function renderAgendaTab(wrap) {
    const box = h('section', 'dbox');
    const hd = h('div', 'dsec');
    hd.append(h('h3', '', '주간 회의 안건 자동 정리'), h('span', 'note', '주간보고 현안 · 현장 진도 편차 · 기한 초과 업무 · A급 오류 · 대기 협의를 자동 취합합니다'));
    const bGen = h('button', '', '최신 데이터 다시 취합'); bGen.type = 'button';
    const bAi = h('button', '', '✦ AI(Opus 5.6) 1페이지 회의록 정리'); bAi.type = 'button';
    const bCopy = h('button', 'primary', '회의 안건 복사'); bCopy.type = 'button';
    hd.append(h('span', 'grow'), bGen, bAi, bCopy);
    box.append(hd);

    const kpiRow = h('div', 'wr-agkpis');
    const ta = h('textarea', 'wr-ta wr-agta');
    ta.rows = 20;
    ta.setAttribute('aria-label', '주간 회의 안건');
    ta.value = WR.agendaText || '회의 안건을 취합하는 중입니다...';

    const drawCounts = () => {
      kpiRow.replaceChildren();
      const c = WR.agendaCounts;
      if (!c) return;
      [
        ['현장 공정 비교', `${c.siteGaps || 0}곳`],
        ['주간보고 현안', `${c.wrIssues || 0}건`],
        ['기한 초과 업무', `${c.overdue || 0}건`],
        ['미결 A급 오류', `${c.openAIssues || 0}건`],
        ['대기 협의 요청', `${c.waitRequests || 0}건`],
      ].forEach(([k, v]) => {
        const ch = h('span', 'wr-agchip');
        ch.append(h('span', 'note', k + ' '), h('b', 'mono', v));
        kpiRow.append(ch);
      });
    };

    const loadAgenda = async (useAi) => {
      bGen.disabled = true; bAi.disabled = true;
      ta.value = useAi ? 'Claude Opus 5.6이 핵심 의사결정 안건과 담당자별 액션아이템을 정리하는 중입니다...' : '최신 보드 · 주간보고 데이터를 집계하는 중입니다...';
      try {
        const r = await api('wr_meeting_agenda', { weekStart: WR.curWeek, useAi: !!useAi }, { flow: useAi ? 'AI 주간 회의 안건' : '주간 회의 안건' });
        WR.agendaText = r.text || '';
        WR.agendaCounts = r.counts || null;
        ta.value = WR.agendaText;
        drawCounts();
        notifyMsg(r.aiPolished ? `AI 회의 안건을 정리했습니다 (비용 $${r.aiCost || 0})` : '주간 회의 안건을 자동 취합했습니다.');
      } catch (e) {
        ta.value = '안건 생성 실패: ' + ((e && e.message) || '');
        notifyMsg(e.message || '안건 생성 실패', true);
      } finally {
        bGen.disabled = false; bAi.disabled = false;
      }
    };

    bGen.onclick = () => loadAgenda(false);
    bAi.onclick = () => loadAgenda(true);
    bCopy.onclick = () => {
      if (typeof copyText === 'function') copyText(ta.value, '주간 회의 안건을 복사했습니다.');
      else navigator.clipboard.writeText(ta.value);
    };

    drawCounts();
    box.append(kpiRow, ta);
    wrap.append(box);
    if (!WR.agendaText) loadAgenda(false);
  }

  /* ==================== 4. 설계도서 엑셀(.xlsx / .csv) 일괄 업로드 모달 ==================== */
  function openDesignExcelUpload(siteId, defaultKind) {
    if (!wrAllowed()) return;
    let dlg = document.getElementById('d-xls-dlg');
    if (dlg) dlg.remove();
    dlg = h('dialog', 'wr-xlsdlg');
    dlg.id = 'd-xls-dlg';
    dlg.setAttribute('aria-label', '설계도서 엑셀 일괄 업로드');

    const hd = h('div', 'mfield-hd');
    hd.append(h('b', '', `설계도서 엑셀 일괄 업로드 (${siteId})`), h('span', 'grow'));
    const xb = h('button', 'icon', '✕'); xb.type = 'button'; xb.onclick = () => dlg.close();
    hd.append(xb);

    const body = h('div', 'mfield-body');
    const bar = h('div', 'rowx'); bar.style.flexWrap = 'wrap'; bar.style.gap = '8px';
    const kSel = h('select');
    [['drawing', '도면목록 (drawing)'], ['issue', '오류대장 (issue)'], ['permit', '인허가 (permit)']].forEach(([v, l]) => {
      const o = h('option', '', l); o.value = v; kSel.append(o);
    });
    kSel.value = ['drawing', 'issue', 'permit'].includes(defaultKind) ? defaultKind : 'drawing';

    const bTpl = h('button', '', '표준 엑셀 양식 내려받기 (.xlsx)'); bTpl.type = 'button';
    bTpl.onclick = async () => {
      bTpl.disabled = true;
      try {
        const r = await api('d_excel_template', {}, { flow: '설계 양식 다운로드' });
        b64Download(r.dataB64, r.fileName, r.mime);
        notifyMsg('설계도서 표준 엑셀 양식을 내려받았습니다.');
      } catch (e) {
        notifyMsg(e.message || '양식 다운로드 실패', true);
      } finally { bTpl.disabled = false; }
    };

    const fIn = h('input'); fIn.type = 'file'; fIn.accept = '.xlsx,.csv';
    bar.append(h('span', 'note', '업로드 대상'), kSel, bTpl);

    const st = h('div', 'mfield-st', '1) 표준 양식을 내려받아 작성한 뒤 2) .xlsx 또는 .csv 파일을 선택하세요.');
    const tblBox = h('div', 'wr-xlsprev');
    body.append(bar, fIn, st, tblBox);

    const ft = h('div', 'mfield-ft');
    const cBtn = h('button', '', '닫기'); cBtn.type = 'button'; cBtn.onclick = () => dlg.close();
    const goBtn = h('button', 'primary', '선택 항목 일괄 등록'); goBtn.type = 'button'; goBtn.disabled = true;
    ft.append(cBtn, goBtn);

    dlg.append(hd, body, ft);
    document.body.append(dlg);
    dlg.showModal();
    dlg.addEventListener('click', (ev) => { if (ev.target === dlg) dlg.close(); });

    let parsedRows = [];
    const updateGo = () => {
      const n = parsedRows.filter((r) => r._chk).length;
      goBtn.disabled = n === 0;
      goBtn.textContent = n ? `선택 항목 일괄 등록 (${n}건)` : '선택 항목 일괄 등록';
    };

    fIn.onchange = async () => {
      const f = fIn.files && fIn.files[0];
      if (!f) return;
      st.textContent = '엑셀 파일을 분석 · 중복 검사하는 중...';
      st.className = 'mfield-st';
      tblBox.replaceChildren();
      parsedRows = [];
      updateGo();
      try {
        const b64 = await blobToB64(f);
        const r = await api('d_excel_parse', { project: siteId, kind: kSel.value, fileName: f.name, dataB64: b64 }, { flow: '설계 엑셀 분석' });
        parsedRows = (r.rows || []).map((row) => Object.assign({}, row, { _chk: row.state === 'ok' }));
        st.textContent = `총 ${r.total}행 분석 완료: 정상 ${r.validCount}건 · 중복 ${r.dupCount}건 · 오류 ${r.errorCount}건`;

        const t = h('table', 'dt');
        const tr0 = h('tr');
        ['', '행', '판정', '제목 / 항목', '세부 정보'].forEach((x) => tr0.append(h('th', '', x)));
        const thd = h('thead'); thd.append(tr0); t.append(thd);
        const tb = h('tbody');
        parsedRows.forEach((row) => {
          const tr = h('tr');
          const cb = h('input'); cb.type = 'checkbox'; cb.checked = row._chk; cb.disabled = row.state === 'error';
          cb.onchange = () => { row._chk = cb.checked; updateGo(); };
          const td0 = h('td'); td0.append(cb);
          const tagCls = row.state === 'ok' ? 'ok' : row.state === 'dup' ? 'chk' : 'warn';
          const tagLb = row.state === 'ok' ? '정상' : row.state === 'dup' ? '중복' : '오류';
          const d = row.data || {};
          const detail = row.errors && row.errors.length
            ? row.errors.join(', ')
            : [d.discipline, d.stage, d.number, d.revision, d.priority ? d.priority + '급' : '', d.category, d.status].filter(Boolean).join(' · ');
          const tdSt = h('td');
          tdSt.append(h('span', 'dtag ' + tagCls, tagLb));
          tr.append(td0, h('td', 'mono', String(row.rowNo)), tdSt, h('td', '', d.title || '(제목 없음)'), h('td', 'note', detail));
          tb.append(tr);
        });
        t.append(tb);
        const tw = h('div', 'dtwrap'); tw.append(t);
        tblBox.append(tw);
        updateGo();
      } catch (e) {
        st.textContent = (e && e.message) || '엑셀 분석에 실패했습니다.';
        st.className = 'mfield-st bad';
      }
    };

    goBtn.onclick = async () => {
      const pick = parsedRows.filter((r) => r._chk);
      if (!pick.length) return;
      goBtn.disabled = true;
      st.textContent = `${pick.length}건 일괄 등록 중...`;
      try {
        const records = pick.map((r) => ({ id: '', project: r.project, kind: r.kind, data: r.data }));
        const res = await api('d_save_many', { records }, { flow: '설계 엑셀 일괄 등록' });
        const added = (res && Array.isArray(res.items)) ? res.items : [];
        if (typeof DS !== 'undefined' && Array.isArray(DS.recs)) {
          added.forEach((rec) => DS.recs.push(rec));
          if (typeof dFinalReset === 'function') dFinalReset();
          if (typeof brdCacheSaveDs === 'function') brdCacheSaveDs();
          if (typeof renderDesign === 'function') renderDesign();
        }
        notifyMsg(`[엑셀 일괄 업로드] ${siteId}에 ${added.length}건을 등록했습니다.`);
        dlg.close();
      } catch (e) {
        st.textContent = '일괄 등록 실패: ' + ((e && e.message) || '');
        st.className = 'mfield-st bad';
        goBtn.disabled = false;
      }
    };
  }

  window.showWeekly = showWeekly;
  window.wrSyncTab = wrSyncTab;
  window.wrStartOpenPortal = wrStartOpenPortal;
  window.openDesignExcelUpload = openDesignExcelUpload;
})();
