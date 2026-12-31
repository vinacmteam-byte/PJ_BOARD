/* weekly.js : 오픈형 협업 주간업무보고(전주 이월 컬러링 · 공통 KPI · 사진 Ctrl+V · 원본 8시트 무손실 .xlsx) · 자동 임시 저장과 제출 · 취합 현황 (R11) · 공정 S-Curve · 회의 안건 · 설계 엑셀 일괄 업로드 (R09) */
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
    pastWeeks: [], // 지난 보고: [{ weekStart, weekEnd }] 가까운 것부터 4개까지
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
    draftMap: {}, // secKey -> snap { actualText, planText | blocks, prog, photos, kpi: 바꾼 칸만 }
    picks: {}, // secKey -> [하나만 남길 수 있는 값이 겹쳐 아직 고르지 않은 내 값 { kind: prog · photo · cap · kpi, k, label, mine }]
    kpiSeen: {}, // secKey -> { 숫자 칸: [고치기 전에 본 값, 내가 보낸 값들] }. 서버 값이 이 가운데 없으면 그사이 다른 분이 바꾼 것이다
    partUndo: {}, // secKey -> 이력에서 파트 하나를 되돌리기 전과 뒤의 글
    pickUndo: {}, // secKey -> [고르지 않은 쪽의 값]. [저장하기] 까지 되돌릴 수 있다
    weekMoved: false, // 이 화면을 열어 둔 사이 작성 주차가 바뀌었다
    mergeNote: {}, // secKey -> [합치면서 두 글을 모두 남긴 내 줄 { col, block, label, line, at, len }]
    typed: {}, // secKey -> [저장하기] 뒤에 고친 글이 있나
    saveErr: {}, // secKey -> { kind, msg, submit }
    submitting: {},
    undo: {}, // secKey -> 전주 계획 가져오기 전 내용
    noteDraft: {}, // 붙이지 않은 메모 글
    boardView: 'table', // 로그인 화면: 'table' 전체 현황 | 'edit' 작성 화면
    mobCol: 'actual',
    cmpOpen: false,
    kpiOpen: false,
    dueDate: '',
    zaloToday: null,
    loadFail: false,
    xlsBusy: false,
    aiResultBySec: {}, // secKey -> { model, summary, issues, costUsd, dismissed }
    aiCheckingKey: '',
    keepPrev: {}, // secKey -> 다음 저장에서 덮는 글을 서버 이력에 남긴다
  };

  // 메모 쓴 사람 이름은 이 창에서만 기억한다 (공용 PC 에 남지 않게). 예전에 기기에 남긴 이름은 지운다
  const AUTHOR_KEY = 'decv_wr_note_author';
  try { ['decv_wr_note_author', 'decv_wr_author'].forEach((k) => localStorage.removeItem(k)); } catch (_) {}
  try { WR.authorName = sessionStorage.getItem(AUTHOR_KEY) || ''; } catch (_) {}
  function rememberAuthor(v) {
    WR.authorName = String(v || '').trim();
    try { sessionStorage.setItem(AUTHOR_KEY, WR.authorName); } catch (_) {}
  }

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

  /* 따로 운영하는 법인: 전용 링크 (?wr=weekly&org=hungyen) 와 서브 관리자 계정. 무엇을 볼 수 있는지는 서버 (src/weekly_org.js) 가 정한다 */
  const ORGS = { hungyen: { name: '흥옌', secs: ['corp_tcc'] } };
  const ORG_SECS = new Set(Object.values(ORGS).flatMap((o) => o.secs));
  let urlOrg = '';
  const orgKey = () => (WR.openMode ? urlOrg : (typeof PERMS !== 'undefined' && PERMS && PERMS.weeklyOnly) || '');
  const isOrg = () => !!orgKey();
  const brand = () => { const k = orgKey(); return !k ? 'DECV' : (Object.hasOwn(ORGS, k) ? ORGS[k].name : ''); };
  const orgLink = (k) => `?wr=weekly&org=${encodeURIComponent(k)}`;
  const xlsWord = () => (isOrg() ? `${brand()} 시트만 정본 양식 그대로` : '정본 8시트 양식(.xlsx)으로');

  const canUndo = () => WR.isAdmin || (!WR.openMode && isOrg()); // 이력 복구: 관리자, 또는 자기 법인의 서브 관리자
  const hideWhy = (k) => (ORG_SECS.has(k) ? '전용 링크와 서브 관리자로 따로 운영하는 구역입니다. 집계와 알림에서 뺍니다.' : '작성 링크에 보이지 않고 집계에서도 뺀 구역입니다.');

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
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        WR.toastMsg = '';
        const e2 = document.getElementById('wr-open-toast');
        if (e2) e2.hidden = true;
      }, bad ? 15000 : 7000);
      return;
    }
    if (typeof setSave === 'function') setSave(msg, !!bad);
  }

  async function publicApi(action, payload) {
    const base = window.DECV_API || (typeof API !== 'undefined' && API) || (window.BOARD_CONFIG && (window.BOARD_CONFIG.API_URL || window.BOARD_CONFIG.URL)) || '';
    if (!base) throw new Error('API 주소 설정(config.js)이 없습니다.');
    const body = JSON.stringify(Object.assign({ action }, payload || {}, urlOrg ? { org: urlOrg } : null));
    const init = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body };
    // 창을 닫는 순간에 보낸 임시 저장이 끊기지 않게 한다 (브라우저 한도 64KB)
    if (document.visibilityState === 'hidden' && new Blob([body]).size < 60000) init.keepalive = true;
    const res = await fetch(base, init);
    const j = await res.json().catch(() => ({ ok: false, error: '서버 응답을 읽지 못했습니다.' }));
    if (!res.ok || !j.ok) {
      const e = new Error(j.error || `요청이 실패했습니다 (${res.status}).`);
      e.code = j.code || '';
      e.resp = j;
      e.status = res.status;
      throw e;
    }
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
    const only = isOrg() && wrAllowed();
    if (document.documentElement.classList.contains('only-weekly') !== only) {
      document.documentElement.classList.toggle('only-weekly', only);
      document.querySelectorAll('.h1go').forEach((e) => { if (only) { e.dataset.wrOld = e.textContent; e.textContent = `${brand()} 주간업무보고`; } else if (e.dataset.wrOld) e.textContent = e.dataset.wrOld; });
    }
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

  /* ==================== 임시 저장 · 제출 엔진 (R11) ====================
     - 고친 내용은 구역별 snap 으로 WR.draftMap 에 두고 0.5초 묶음으로 이 기기 (localStorage) 에도 적는다.
     - 10초 멈춤 · 구역 이동 · 화면 가림 · [저장하기] 때 서버에 '작성중' 으로 보낸다. 숫자표는 [저장하기] 때만 보낸다.
     - 저장이 구역 완료를 뜻하지 않는다. 파트 (□ 소제목 · 양식 칸) 마다 고쳤거나 [변동 없음] 을 눌렀는지로 완료를 센다 (R12).
     - 한 구역을 여러 명이 동시에 쓴다 (R11.1): 그사이 다른 분이 저장했으면 줄 단위로 자동으로 합친다. 같은 줄을 함께 고쳤으면 두 글을 모두 남기고 알린다.
       공정률이나 사진처럼 하나만 남길 수 있는 값이 겹칠 때만 고르게 한다. 고르기 전에도 글은 계속 저장한다 (R13).
     - 20초마다, 그리고 이 화면으로 돌아올 때 새 글이 있는지 묻고, 고치고 있지 않은 구역에만 넣는다 (R13).
     - 한 구역의 요청은 enqueue 로 한 번에 하나만 나간다. 자동 저장 뒤에는 화면을 다시 그리지 않고 상태 글자만 바꾼다.
     - 이 기기의 글은 서버에 저장되면 지우고, 저장되지 않은 글은 마지막 수정부터 3일 뒤 지운다 (D9 확정 2026-12-30).
       지금 이 창에서 쓰고 있는 글은 창이 열려 있는 동안 지우지 않는다. */
  const LOCAL_MS = 500;
  const AUTOSAVE_MS = 10000;
  const PULSE_MS = 20000;
  /** 이 주차부터는 예전 화면이 남긴 '완료' 를 모든 파트를 확인한 것으로 보지 않는다. 서버 src/weekly_parts.js 와 같아야 한다 */
  const PARTS_FROM = '2027-01-04';
  const COMPOSE_MAX_MS = 30000;
  const RECHECK_WEEK_MS = 10 * 60 * 1000;
  const DRAFT_KEEP_MS = 3 * 24 * 60 * 60 * 1000;
  const DRAFT_PREFIX = 'decv_wr_draft:';
  const TAB_ID = 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const memRecs = new Map(); // 이 창이 쓴 기록 (localStorage 를 못 쓸 때도 새로 고침 단추로는 잃지 않는다)
  let localFail = false;
  let EDT = null; // 지금 그려져 있는 작성 칸
  const queue = {};
  const queuedDraft = {};
  const localTimers = {};
  const saveTimers = {};
  const lastSent = {}; // 결과를 못 받은 전송 [{ s: snap, done: [저장하기] 였나 (숫자표 포함), at: 보낸 때 }]. 결과를 알면 지운다
  /** 결과를 모르는 내 전송 가운데 서버 글과 같은 것 */
  const findSent = (list, srv) => {
    const hit = (Array.isArray(list) ? list : []).filter((x) => x && sameBody(x.s, srv));
    return hit.find((x) => x.done) || hit[0] || null;
  };
  /** 결과를 모르는 전송에 든 숫자 칸: 서버 값을 모르므로 원래 값으로 되돌려도 고친 것으로 둔다 */
  const kpiUnsure = (p) => Object.keys(lastSent).some((k) => lastSent[k].some((x) => x.s.kpi && p in x.s.kpi));
  const lastInputAt = {};
  const retryCnt = {};
  let composing = false;
  let renderWaiting = false;
  let lastSyncAt = 0;
  const loadedAt = Date.now();
  let loadSeq = 0;
  let uploading = 0;

  const clone = (x) => JSON.parse(JSON.stringify(x));
  const reportWeek = () => (WR.report ? WR.report.weekStart : '');
  const liveSec = (key) => WR.sections.find((s) => s.key === key) || null;
  const isDoneSec = (s) => !!s && s.status === '완료' && !s.carriedOver;
  const isLocked = () => !!(WR.report && WR.report.isLocked);

  function getPath(obj, path) {
    return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
  }
  function setPath(obj, path, v) {
    const ks = path.split('.');
    let o = obj;
    for (let i = 0; i < ks.length - 1; i++) { if (!o[ks[i]] || typeof o[ks[i]] !== 'object') o[ks[i]] = {}; o = o[ks[i]]; }
    o[ks[ks.length - 1]] = v;
  }
  const kpiSame = (a, b) => (typeof a === 'number' || typeof b === 'number' ? Number(a || 0) === Number(b || 0) : String(a ?? '') === String(b ?? ''));
  function pruneKpi(patch) {
    const out = {};
    const base = (WR.report && WR.report.commonKpi) || {};
    Object.keys(patch || {}).forEach((p) => { if (kpiUnsure(p) || !kpiSame(patch[p], getPath(base, p))) out[p] = patch[p]; });
    return out;
  }
  const hasKpi = (snap) => !!(snap && snap.kpi && Object.keys(snap.kpi).length);

  const KPI_TEXT = { salesMonthLabel: '전월 이름', salesYearLabel: '누계 이름', headcountDateLabel: '인원 기준' };
  function kpiLabel(p) {
    const F = { mPlan: '전월 계획', mAct: '전월 실적', yPlan: '누계 계획', yAct: '누계 실적' };
    const [g, a, b] = p.split('.');
    const col = (WR.headcountCols || []).find((c) => c.key === b);
    return g === 'sales' ? `${a === 'contract' ? '도급사업' : '용역 및 기타사업'} ${F[b] || b}` : g === 'headcount' ? `${a === 'ko' ? '아국인' : a === 'vn' ? '현지인' : a} ${col ? col.label : b} 인원` : KPI_TEXT[p] || p;
  }
  /** 숫자 칸을 고치기 시작할 때 본 값을 적어 둔다. 저장할 때 서버가 이 값과 견주어 그사이 다른 분이 바꾼 칸은 덮지 않는다 */
  function seeKpi(key, p, v) { (WR.kpiSeen[key] = WR.kpiSeen[key] || {})[p] = [v ?? null]; }
  /** 이 기기 기록의 숫자 칸을 되살릴 때 그때 본 값도 되살린다 */
  function takeSeen(key, seen) { WR.kpiSeen[key] = Object.assign({}, clone(seen || {}), WR.kpiSeen[key]); }

  function photosOf(sec, src) {
    const slots = (schemaFor(sec.key) || {}).photoSlots || [];
    const base = Array.isArray(src) ? src : [];
    return slots.map((sd) => {
      const found = base.find((p) => Number(p.slot) === sd.slot) || base[sd.slot];
      return found
        ? Object.assign({}, found, { slot: sd.slot })
        : { id: `tpl_${sec.key}_${sd.slot}`, slot: sd.slot, driveFileId: '', templateDefault: true, caption: sd.label, fileName: '' };
    });
  }

  /* ---------- 무재해 현황 표 (K8CT1 · K2CT1). 서버 src/weekly_safety.js 와 같은 규칙이다 ---------- */
  const SAF_COLS = [['inj', '부상재해'], ['fat', '중대재해'], ['mh', 'Man Hours'], ['ltir', 'LTIR']];
  /** 저장된 표 -> { '줄.칸': 글자 }. 저장한 적이 없는 줄은 처음 값 */
  function safOf(t, src) {
    const o = {};
    t.rows.forEach((r) => { const v = (src && src[r.key]) || r.first; SAF_COLS.forEach(([k]) => { o[`${r.key}.${k}`] = v[k] == null ? '' : String(v[k]); }); });
    return o;
  }
  const safNum = (k, v) => { const t = String(v ?? '').replace(/[,\s]/g, ''); const n = Number(t); return t === '' || !(n >= 0) ? null : k === 'ltir' ? Math.round(n * 100) / 100 : Math.round(n); };
  /** 보낼 모양: { 줄: { 칸: 숫자 또는 null } } */
  function safOut(saf) {
    const o = {};
    Object.keys(saf || {}).forEach((p) => { const [r, k] = p.split('.'); (o[r] = o[r] || {})[k] = safNum(k, saf[p]); });
    return o;
  }
  /** "무재해 ... (12/31일 기준)" 줄의 날짜만 오늘 (베트남) 로 바꾼다. keys 를 주면 그 파트의 줄만. 다른 글은 건드리지 않는다 */
  function stampSafety(text, keys) {
    const L = String(text || '').split('\n');
    const [m, d] = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', month: 'numeric', day: 'numeric' }).format(new Date()).split('/');
    const parts = keys ? partsOf(text) : [];
    L.forEach((l, i) => {
      if (!l.includes('무재해')) return;
      const at = parts.filter((x) => x.at <= i).at(-1);
      if (keys && !(at && keys.includes(at.key))) return;
      L[i] = l.replace(/(\(\s*)\d{1,2}(\s*[/.]\s*)\d{1,2}(?=\s*일?\s*(?:기준|현재))/, (x, a, sep) => `${a}${m}${sep}${d}`);
    });
    return L.join('\n');
  }
  const safLabel = (key, p) => { const [r, k] = p.split('.'); const t = (schemaFor(key) || {}).safety || {}; return `무재해 현황 ${((t.rows || []).find((x) => x.key === r) || {}).name || r} ${(SAF_COLS.find((c) => c[0] === k) || [])[1] || k}`; };

  /** 서버 구역 -> 작성 칸과 같은 모양의 snap */
  function snapOf(sec) {
    const sc = schemaFor(sec.key) || {};
    const s = { kpi: {} };
    if (sc.blocks && sc.blocks.length) {
      const src = (sec.extra && sec.extra.blocks) || {};
      s.blocks = {};
      sc.blocks.forEach((b) => { const v = src[b.key] || {}; s.blocks[b.key] = { actual: v.actual || '', plan: v.plan || '' }; });
    } else {
      s.actualText = sec.actualText || '';
      s.planText = sec.planText || '';
    }
    if (sec.type === 'site') {
      const n = (v) => (v == null ? '' : String(v));
      s.prog = {
        elapsedDays: n(sec.elapsedDays), totalDays: n(sec.totalDays), elapsedPct: n(sec.elapsedPct),
        progressPct: n(sec.progressPct), planElapsedPct: n(sec.planElapsedPct), planProgressPct: n(sec.planProgressPct),
      };
    }
    if (sc.safety && sc.safety.rows) s.saf = safOf(sc.safety, sec.extra && sec.extra.safety);
    if ((sc.photoSlots || []).length) s.photos = photosOf(sec, sec.photos);
    s.same = {};
    const sm = sec.extra && sec.extra.same;
    if (sm && sm.week === reportWeek() && !sec.carriedOver) Object.keys(sm.parts || {}).forEach((k) => { s.same[k] = true; });
    if (isDoneSec(sec) && reportWeek() < PARTS_FROM) partStates(sec.key, s).forEach((x) => { s.same[x.key] = true; }); // 예전 화면에서 제출한 구역은 모두 확인한 것으로 본다
    return s;
  }

  // 서버가 저장하면서 바꾸는 것 (긴 줄표 -> '-', 소수 자리) 을 맞춰서 비교한다
  const normTxt = (t) => String(t || '').replace(/\r\n/g, '\n').replace(/[\u2014\u2013\u2212]/g, '-');
  function canon(snap) {
    const num = (v) => (v === '' || v == null ? null : Math.round(Number(v) * 10000) / 10000);
    const o = {};
    if (snap.blocks) o.b = Object.keys(snap.blocks).sort().map((k) => [k, normTxt(snap.blocks[k].actual), normTxt(snap.blocks[k].plan)]);
    else o.t = [normTxt(snap.actualText), normTxt(snap.planText)];
    if (snap.prog) {
      const p = snap.prog;
      const int = (v) => (num(v) == null ? null : Math.round(num(v)));
      o.p = [int(p.elapsedDays), int(p.totalDays), num(p.elapsedPct), num(p.progressPct), num(p.planElapsedPct), num(p.planProgressPct)];
    }
    if (snap.saf) o.a = safOut(snap.saf);
    if (snap.photos) o.f = snap.photos.map((p) => [Number(p.slot), p.driveFileId || '', normTxt(p.caption)]);
    o.s = Object.keys(snap.same || {}).filter((k) => snap.same[k]).map(normTxt).sort();
    return JSON.stringify(o);
  }
  /** 표가 생기기 전에 이 기기에 남은 글에는 표가 없다. 그때는 표를 빼고 견준다 */
  const noSaf = (x) => Object.assign({}, x, { saf: null });
  const sameBody = (a, b) => !!a && !!b && (a.saf && b.saf ? canon(a) === canon(b) : canon(noSaf(a)) === canon(noSaf(b)));
  const sameAll = (a, b) => sameBody(a, b) && JSON.stringify(a.kpi || {}) === JSON.stringify(b.kpi || {});

  /** 줄 수를 넘긴 칸 목록 */
  function overOf(key, snap) {
    const sc = schemaFor(key) || {};
    const out = [];
    const chk = (label, txt, max, col, block) => { const n = lineCount(txt); if (n > max) out.push({ label, n, max, col, block }); };
    if (sc.blocks && sc.blocks.length) {
      sc.blocks.forEach((b) => {
        const v = (snap.blocks && snap.blocks[b.key]) || {};
        chk(`${b.label} 금주 실적`, v.actual, b.maxLines, 'actual', b.key);
        chk(`${b.label} 차주 계획`, v.plan, b.maxLines, 'plan', b.key);
      });
    } else {
      chk('금주 실적', snap.actualText, sc.maxLines || 20, 'actual', '');
      chk('차주 계획', snap.planText, sc.maxLines || 20, 'plan', '');
    }
    return out;
  }
  /* ---------- 파트: 서버 src/weekly_parts.js 와 같은 규칙이다. 한쪽을 고치면 다른 쪽도 고친다 ---------- */
  const HEAD_RE = /^\s*[□■◇◆☐▣]\s*(\S.*)$/;
  /** 글을 □ 소제목 단위로 나눈다. 첫 소제목 앞의 글은 key '' */
  function partsOf(text) {
    const out = [];
    const seen = {};
    let cur = { key: '', lines: [], at: 0 };
    const put = () => { if (cur.key || cur.lines.some((x) => x.trim())) out.push(cur); };
    String(text || '').replace(/\r\n/g, '\n').split('\n').forEach((ln, i) => {
      const m = normTxt(ln).match(HEAD_RE);
      if (m) {
        put();
        const t = m[1].replace(/\s+/g, ' ').trim();
        seen['k' + t] = (seen['k' + t] || 0) + 1;
        cur = { key: seen['k' + t] > 1 ? `${t} (${seen['k' + t]})` : t, lines: [], at: i };
      }
      cur.lines.push(ln);
    });
    put();
    return out;
  }
  const flatTxt = (t) => normTxt(t).split('\n').map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
  /** 현장 사진도 파트처럼 확인한다. 새 사진이 한 장이라도 있으면 바꾼 것으로 보고, 설명만 고친 것은 아니다 (서버 weekly_parts.js 와 같다) */
  const PHOTO_PART = '@photo';
  function photoPart(snap, prev) {
    const ids = (l) => (Array.isArray(l) ? l : []).map((p) => p && p.driveFileId).filter(Boolean);
    const old = new Set(ids(prev && prev.photos));
    const changed = !!(prev && prev.photos) && ids(snap.photos).some((x) => !old.has(x));
    return { key: PHOTO_PART, label: '현장 사진', state: changed ? 'changed' : snap.same && snap.same[PHOTO_PART] ? 'same' : 'left' };
  }
  /** 파트별 상태: changed 이번 주에 고침 · same [변동 없음] 누름 · empty 빈 칸 · left 아직 */
  function partStates(key, snap) {
    const sc = schemaFor(key) || {};
    const list = textStates(key, snap);
    return sc.type === 'site' && (sc.photoSlots || []).length ? list.concat(photoPart(snap, WR.prevSections[key])) : list;
  }
  function textStates(key, snap) {
    const sc = schemaFor(key) || {};
    const prev = WR.prevSections[key] || null;
    const st = (k, label, a, p, pa, pp) => {
      const [fa, fp, fpa, fpp] = [a, p, pa, pp].map(flatTxt);
      // 전주 계획을 금주 실적으로 가져오기만 한 것은 아직 고친 것으로 보지 않는다
      const changed = prev ? fp !== fpp || (fa !== fpa && fa !== fpp) : false;
      return { key: k, label, state: changed ? 'changed' : snap.same && snap.same[k] ? 'same' : !fa && !fp ? 'empty' : 'left' };
    };
    if (sc.blocks && sc.blocks.length) {
      return sc.blocks.map((b) => {
        const v = (snap.blocks || {})[b.key] || {};
        const w = ((prev && prev.extra && prev.extra.blocks) || {})[b.key] || {};
        return st(b.key, b.label, v.actual, v.plan, w.actual, w.plan);
      });
    }
    const map = (t) => new Map(partsOf(t).map((x) => [x.key, x.lines.join('\n')]));
    const [a, p, pa, pp] = [snap.actualText, snap.planText, prev && prev.actualText, prev && prev.planText].map(map);
    const keys = [...new Set([...a.keys(), ...p.keys()])];
    if (!keys.length) keys.push('');
    return keys.map((k) => st(k, k || (keys.length > 1 ? '맨 앞 글' : sc.name || '전체'), a.get(k), p.get(k), pa.get(k), pp.get(k)));
  }
  const leftParts = (key, snap) => partStates(key, snap).filter((x) => x.state === 'left');

  /* ---------- 합치기: 다른 분이 먼저 저장한 글과 내 글 ---------- */
  const mLines = (t) => normTxt(t).split('\n');
  const eqLine = (a, b) => a.trimEnd() === b.trimEnd();
  /** b 를 x 로 바꾸는 편집 목록 [{ s, e, put }]: b 의 s~e 줄을 put 으로 바꾼다 (가장 긴 공통 줄 기준) */
  function lineEdits(b, x) {
    const L = Array.from({ length: b.length + 1 }, () => new Uint16Array(x.length + 1));
    for (let i = b.length - 1; i >= 0; i--) for (let j = x.length - 1; j >= 0; j--) L[i][j] = eqLine(b[i], x[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const out = [];
    let i = 0; let j = 0;
    while (i < b.length || j < x.length) {
      if (i < b.length && j < x.length && eqLine(b[i], x[j])) { i++; j++; continue; }
      const ed = { s: i, e: i, put: [] };
      while ((i < b.length || j < x.length) && !(i < b.length && j < x.length && eqLine(b[i], x[j]))) {
        if (j >= x.length || (i < b.length && L[i + 1][j] >= L[i][j + 1])) i++;
        else ed.put.push(x[j++]);
      }
      ed.e = i;
      out.push(ed);
    }
    return out;
  }
  /** 줄 단위 3방향 합치기. 겹친 자리는 먼저 저장된 줄 뒤에 내 줄을 함께 남기고 both 에 적는다. 어느 쪽 줄도 버리지 않는다 */
  function mergeText(base, mine, theirs, both) {
    const [b, m, t] = [base, mine, theirs].map(mLines);
    const A = lineEdits(b, t);
    const B = lineEdits(b, m);
    if (!B.length) return theirs;
    if (!A.length) return mine;
    const out = [];
    const isIns = (x) => x.s === x.e;
    const hit = (x, y) => (isIns(x) && isIns(y) ? x.s === y.s : x.s < y.e && y.s < x.e); // 맞닿기만 한 것은 겹친 것이 아니다
    let i = 0;
    while (A.length || B.length) {
      const x = A[0]; const y = B[0];
      if (x && y && hit(x, y)) {
        const as = [A.shift()]; const bs = [B.shift()];
        let lo = Math.min(x.s, y.s); let hi = Math.max(x.e, y.e);
        for (let more = true; more;) { // 이어서 겹치는 편집을 한 묶음으로 본다
          more = false;
          [[A, as], [B, bs]].forEach(([q, g]) => { while (q.length && q[0].s < hi) { const d = q.shift(); g.push(d); hi = Math.max(hi, d.e); more = true; } });
        }
        out.push(...b.slice(i, lo));
        const covers = (g, k) => g.some((d) => d.s <= k && k < d.e);
        const ta = []; // 먼저 저장된 글. 상대가 손대지 않은 줄이라도 내가 지우거나 바꾼 줄은 되살리지 않는다
        let k0 = lo;
        const keepTo = (to) => { for (; k0 < to; k0++) if (!covers(bs, k0)) ta.push(b[k0]); };
        as.forEach((d) => { keepTo(d.s); ta.push(...d.put); k0 = d.e; });
        keepTo(hi);
        /** g 쪽이 새로 쓴 줄이 있던 소제목. 상대가 그 소제목을 지웠을 때만 돌려준다 (글이 다른 파트로 넘어가지 않게 소제목도 남긴다) */
        const lostHead = (g, o) => {
          const d = g.find((x1) => x1.put.some((z) => z.trim()));
          if (!d) return null;
          for (let k = Math.min(d.s, hi - 1); k >= lo; k--) if (HEAD_RE.test(b[k])) return covers(o, k) && !covers(g, k) ? b[k] : null;
          return null;
        };
        // 내가 쓴 줄만 덧붙인다. 다른 분이 지우거나 고친 옛 줄은 되살리지 않는다
        let add = bs.flatMap((d) => d.put);
        const same = (p, q) => p.trim() === q.trim();
        if (ta.some((_, k) => k + add.length <= ta.length && add.every((z, n) => same(ta[k + n], z)))) add = []; // 똑같이 쓴 글
        const put = as.flatMap((d) => d.put);
        let cut = 0; // 앞머리 (같은 소제목 등) 만 겹치면 한 번만 둔다. 뒤쪽의 같은 줄은 서로 다른 파트의 글일 수 있어 남긴다
        while (cut < add.length && cut < put.length && same(add[cut], put[cut])) cut++;
        add = add.slice(cut).filter((z) => z.trim());
        const h1 = lostHead(as, bs); const h2 = add.length ? lostHead(bs, as) : null;
        if (h1 && !ta.some((z) => eqLine(z, h1))) ta.unshift(h1);
        if (h2 && !ta.some((z) => eqLine(z, h2))) add.unshift(h2);
        out.push(...ta, ...add);
        if (hi > lo) both.push(...add.filter((z) => !b.slice(lo, hi).some((o) => eqLine(o, z)))); // 같은 자리에 새 줄을 넣기만 한 것은 알릴 것이 없다
        i = hi;
      } else {
        // 앞선 편집부터. 같은 자리면 끼워 넣기가 먼저다
        const first = !y || (x && (x.s < y.s || (x.s === y.s && isIns(x)))) ? A.shift() : B.shift();
        out.push(...b.slice(i, first.s), ...first.put);
        i = first.e;
      }
    }
    return out.concat(b.slice(i)).join('\n');
  }
  const PROG_LB = { elapsedDays: '경과일', totalDays: '전체 공기', elapsedPct: '공기 경과율', progressPct: '실적 공정률', planElapsedPct: '차주 공기 경과율', planProgressPct: '차주 목표 공정률' };
  const textCols = (key) => {
    const sc = schemaFor(key) || {};
    if (!(sc.blocks && sc.blocks.length)) return [['actual', '금주 실적'], ['plan', '차주 계획']].map(([col, label]) => ({ col, block: '', label, get: (s) => (s && s[col + 'Text']) || '', set: (s, v) => { s[col + 'Text'] = v; } }));
    return sc.blocks.flatMap((bk) => [['actual', '금주 실적'], ['plan', '차주 계획']].map(([col, lb]) => ({
      col, block: bk.key, label: `${bk.label} ${lb}`, get: (s) => ((s && s.blocks && s.blocks[bk.key]) || {})[col] || '', set: (s, v) => { s.blocks[bk.key][col] = v; },
    })));
  };
  /**
   * olds: 내 글의 기준이 될 수 있는 글 (처음 읽은 글, 응답을 못 받은 내 저장). 서버 글과 가장 가까운 것을 기준으로 삼는다.
   * both: 두 글을 모두 남긴 줄. picks: 하나만 남길 수 있는 값이 겹친 곳의 내 값 (글에는 prefer 쪽을 남긴다)
   */
  function mergeSnap(key, olds, mine, theirs, prefer) {
    const cols = textCols(key);
    const far = (o) => cols.reduce((n, c) => n + lineEdits(mLines(c.get(o)), mLines(c.get(theirs))).reduce((a, d) => a + d.e - d.s + d.put.length, 0), 0)
      + ['prog', 'photos', 'same', 'saf'].reduce((n, k) => n + (JSON.stringify(o[k] || null) === JSON.stringify(theirs[k] || null) ? 0 : 1), 0);
    const base = olds.map((o) => [far(o), o]).reduce((a, x) => (x[0] < a[0] ? x : a))[1];
    const out = clone(theirs);
    const both = []; const picks = [];
    out.kpi = clone(mine.kpi || {});
    out.same = Object.assign({}, theirs.same); // [변동 없음]: 내가 누르거나 취소한 파트만 바꾼다
    const [bs, ms] = [base.same || {}, mine.same || {}];
    Object.keys(Object.assign({}, bs, ms)).forEach((k) => { if (!bs[k] !== !ms[k]) { if (ms[k]) out.same[k] = true; else delete out.same[k]; } });
    cols.forEach((c) => {
      const b = [];
      c.set(out, mergeText(c.get(base), c.get(mine), c.get(theirs), b));
      b.forEach((line) => both.push({ col: c.col, block: c.block, label: c.label, line }));
    });
    const one = (b, m, t, pick) => {
      if (String(m ?? '') === String(t ?? '') || String(m ?? '') === String(b ?? '')) return t;
      if (String(t ?? '') === String(b ?? '')) return m;
      if (pick) picks.push(pick);
      return prefer === 'mine' ? m : t;
    };
    if (theirs.prog && mine.prog) {
      Object.keys(theirs.prog).forEach((k) => { out.prog[k] = one(((base.prog) || {})[k], mine.prog[k], theirs.prog[k], k === 'elapsedPct' ? null : { kind: 'prog', k, label: PROG_LB[k], mine: mine.prog[k] }); });
      if (out.prog.elapsedDays !== theirs.prog.elapsedDays || out.prog.totalDays !== theirs.prog.totalDays) autoPct(out.prog);
    }
    if (theirs.saf && mine.saf) Object.keys(theirs.saf).forEach((k) => { out.saf[k] = one((base.saf || {})[k], mine.saf[k], theirs.saf[k], { kind: 'saf', k, label: safLabel(key, k), mine: mine.saf[k] }); });
    if (theirs.photos && mine.photos) {
      out.photos = theirs.photos.map((p, i) => {
        const at = (s) => ((s && s.photos) || [])[i] || {};
        const id = one(at(base).driveFileId || '', at(mine).driveFileId || '', p.driveFileId || '', { kind: 'photo', k: i, label: `사진 ${i + 1}`, mine: at(mine) });
        const o = Object.assign({}, id === (p.driveFileId || '') ? p : at(mine));
        o.caption = one(at(base).caption || '', at(mine).caption || '', p.caption || '', { kind: 'cap', k: i, label: `사진 ${i + 1} 설명`, mine: at(mine).caption || '' });
        return o;
      });
    }
    return { snap: out, both, picks };
  }
  /** 경과율은 경과일과 전체 공기에서 자동으로 나온다 */
  function autoPct(prog) {
    const d = Number(prog.elapsedDays); const t = Number(prog.totalDays);
    if (d > 0 && t > 0) prog.elapsedPct = ((d / t) * 100).toFixed(2);
  }

  /* ---------- 하나만 남길 수 있는 값이 겹쳤을 때: 먼저 저장된 값을 두고 글은 계속 저장한다. 내 값은 고를 때까지 따로 둔다 ---------- */
  const kpiNow = (p) => getPath((WR.report && WR.report.commonKpi) || {}, p);
  const pickVal = (snap, x) => {
    if (x.kind === 'kpi') { const k = (snap && snap.kpi) || {}; return String((x.k in k ? k[x.k] : kpiNow(x.k)) ?? ''); }
    if (x.kind === 'prog') return String(((snap && snap.prog) || {})[x.k] ?? '');
    if (x.kind === 'saf') return String(((snap && snap.saf) || {})[x.k] ?? '');
    const p = ((snap && snap.photos) || [])[x.k] || {};
    return x.kind === 'photo' ? p.driveFileId || '' : p.caption || '';
  };
  const pickMine = (x) => (x.kind === 'photo' ? (x.mine || {}).driveFileId || '' : String(x.mine ?? ''));
  const pickSame = (snap, x) => {
    const [a, b] = [pickVal(snap, x), pickMine(x)];
    return a === b || ((x.kind === 'prog' || x.kind === 'saf' || (x.kind === 'kpi' && !(x.k in KPI_TEXT))) && a !== '' && b !== '' && Number(a) === Number(b));
  };
  function addPicks(key, list) {
    if (!list.length) return;
    const old = (WR.picks[key] || []).filter((x) => !list.some((y) => y.kind === x.kind && y.k === x.k));
    WR.picks[key] = old.concat(list);
    delete WR.pickUndo[key];
    savePicks(key);
  }
  /** 이미 같아졌거나 작성자가 직접 고친 값은 묻지 않는다 */
  function dropPicks(key, gone) {
    const list = WR.picks[key];
    if (!list) return;
    const keep = list.filter((x) => !gone(x));
    if (keep.length === list.length) return;
    if (keep.length) WR.picks[key] = keep; else delete WR.picks[key];
    savePicks(key);
  }
  /** 고르지 않은 내 값도 이 기기에 적어 새로 고쳐도 남긴다 */
  function savePicks(key) {
    const week = reportWeek();
    recList(week, key).forEach((r) => { if (r.kind === 'pick') recDel(recKey(r)); });
    if (WR.picks[key]) recPut({ v: 1, id: 'pick-' + TAB_ID, kind: 'pick', week, sec: key, at: Date.now(), snap: {}, items: clone(WR.picks[key]) });
  }
  function setPickVal(snap, x) {
    if (x.kind === 'kpi') {
      const v = x.k in KPI_TEXT ? String(x.mine ?? '') : Number(x.mine || 0);
      snap.kpi = Object.assign({}, snap.kpi, { [x.k]: v });
      seeKpi(x.key, x.k, kpiNow(x.k)); // 저장된 값을 보고 골랐다
      return;
    }
    if (x.kind === 'prog') {
      if (!snap.prog) return;
      snap.prog[x.k] = x.mine;
      if (x.k === 'elapsedDays' || x.k === 'totalDays') autoPct(snap.prog);
      return;
    }
    if (x.kind === 'saf') { if (snap.saf) snap.saf[x.k] = x.mine; return; }
    const p = (snap.photos || [])[x.k];
    if (!p) return;
    if (x.kind === 'cap') p.caption = x.mine;
    else snap.photos[x.k] = Object.assign({}, x.mine, { slot: p.slot, caption: p.caption });
  }
  /** 고른 값을 작성 칸에 넣고 바로 저장한다. 반대쪽 값은 [저장하기] 까지 되돌릴 수 있게 둔다 */
  function applyPicks(key, list, mine) {
    captureCurrent();
    const snap = clone(currentSnap(key));
    const other = list.map((x) => Object.assign({}, x, mine ? { mine: x.kind === 'photo' ? clone(((snap.photos || [])[x.k]) || {}) : pickVal(snap, x) } : {}));
    if (mine) {
      list.forEach((x) => setPickVal(snap, Object.assign({ key }, x)));
      snap.kpi = pruneKpi(snap.kpi);
      WR.draftMap[key] = snap;
      WR.dirtyMap[key] = true;
      WR.keepPrev[key] = true;
      lastInputAt[key] = Date.now();
      if (EDT && EDT.key === key) EDT.apply(snap);
      writeLocal(key);
      pushDraft(key);
    }
    WR.pickUndo[key] = other;
    delete WR.picks[key];
    savePicks(key);
    refreshChrome();
  }
  const pickNames = (list) => nameList([...new Set(list.map((x) => x.label))], 4);
  /** 기준 글이 없는 예전 기록은 이월된 전주 글을 기준으로 본다 */
  const baseOf = (key, rec) => {
    const l = [rec.base].concat((rec.sent || []).map((x) => x.s)).filter(Boolean);
    if (!rec.base && WR.prevSections[key]) l.unshift(Object.assign(snapOf(Object.assign({}, WR.prevSections[key], { key })), { same: {} }));
    return l.length ? l : [snapOf(liveSec(key))];
  };
  /** 합친 글을 작성 칸과 이 기기 기록에 넣는다. 쓰던 칸의 커서는 같은 줄에 둔다 */
  function takeMerged(key, mg, srv) {
    if (WR.undo[key]) delete WR.undo[key]; // 가져오기 되돌리기는 다른 분의 글까지 되돌리므로 남기지 않는다
    if (mg.both.length) WR.mergeNote[key] = (WR.mergeNote[key] || []).concat(mg.both);
    addPicks(key, mg.picks || []);
    WR.keepPrev[key] = true;
    WR.draftMap[key] = mg.snap;
    WR.dirtyMap[key] = true;
    if (EDT && EDT.key === key) EDT.apply(mg.snap);
    if (sameBody(mg.snap, srv) && !hasKpi(mg.snap)) clearDraft(key);
    else writeLocal(key);
    refreshChrome();
  }
  /** 합치면서 두 글을 모두 남긴 줄. 그 줄을 이어서 고치면 따라가고, 줄을 지우면 알림에서 뺀다 */
  function openMergeNotes(key) {
    const list = WR.mergeNote[key];
    if (!list) return [];
    const snap = currentSnap(key);
    const cols = textCols(key);
    const out = list.filter((x) => {
      const c = cols.find((y) => y.col === x.col && y.block === x.block);
      if (!c) return false;
      const L = mLines(c.get(snap));
      const hits = L.map((l, i) => (eqLine(l, x.line) ? i : -1)).filter((i) => i >= 0);
      let n = hits.length ? hits.reduce((a, i) => (Math.abs(i - (x.at || 0)) < Math.abs(a - (x.at || 0)) ? i : a)) : -1;
      if (n < 0 && x.at != null && L.length >= x.len && (L[x.at] || '').trim()) n = x.at; // 같은 자리에서 글만 고쳤다
      if (n < 0) return false;
      Object.assign(x, { line: L[n], at: n, len: L.length, no: n + 1 });
      return true;
    });
    if (out.length) WR.mergeNote[key] = out; else delete WR.mergeNote[key];
    return out;
  }
  const currentSnap = (key) => WR.draftMap[key] || snapOf(liveSec(key));

  /** 이슈가 있을 때만 쓰는 공용 구역. 현황 숫자, 남은 파트, 알림 문구에 넣지 않는다 (서버 weekly_parts.js 의 ON_DEMAND 와 같다) */
  const ON_DEMAND = ['meetings', 'misc'];
  const isCounted = (s) => !ON_DEMAND.includes(s.key);
  /** 파트를 모두 확인했으면 done, 하나라도 시작했으면 wip, 아니면 none. 줄 수를 넘기면 over. 이슈가 있을 때만 쓰는 구역은 고친 것이 없으면 free, 있으면 done */
  function stateOf(s, snap) {
    if (overOf(s.key, snap).length) return 'over';
    const ps = partStates(s.key, snap);
    if (!ps.some((x) => x.state === 'left')) return 'done';
    if (!isCounted(s)) return ps.some((x) => x.state === 'changed') ? 'done' : 'free';
    return (s.status !== '미작성' && !s.carriedOver) || ps.some((x) => x.state === 'changed' || x.state === 'same') ? 'wip' : 'none';
  }
  /** 서버에 저장된 것만 본 3종: none 미작성 · wip 작성 중 (줄 수 초과 포함) · done 작성 완료 */
  function srvState(s) {
    const st = stateOf(s, snapOf(s));
    return st === 'over' ? 'wip' : st;
  }
  /** 이 화면의 수정까지 본 상태 */
  const viewState = (s) => stateOf(s, currentSnap(s.key));
  const STATE_LABEL = { none: '미작성', wip: '작성 중', done: '작성 완료', over: '줄 수 초과', locked: '마감됨', free: '이슈 있을 때' };
  const STATE_ICON = { none: 'none', wip: 'half', done: 'check', over: 'warn', locked: 'lock', free: 'none' };

  /* ---------- 이 기기 기록 ---------- */
  const recKey = (r) => `${DRAFT_PREFIX}${r.week}:${r.sec}:${r.id}`;
  function recPut(rec) {
    const k = recKey(rec);
    memRecs.set(k, rec);
    try { localStorage.setItem(k, JSON.stringify(rec)); localFail = false; } catch (_) { localFail = true; }
  }
  function recDel(k) {
    memRecs.delete(k);
    try { localStorage.removeItem(k); } catch (_) {}
  }
  function recList(week, sec) {
    const m = new Map();
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith(DRAFT_PREFIX)) continue;
        try { const r = JSON.parse(localStorage.getItem(k)); if (r && r.snap && r.week && r.sec) m.set(k, r); } catch (_) {}
      }
    } catch (_) {}
    memRecs.forEach((r, k) => m.set(k, r));
    return [...m.values()]
      .filter((r) => (!week || r.week === week) && (!sec || r.sec === sec))
      .sort((a, b) => b.at - a.at);
  }
  /** 서버에 저장되지 않은 글: 마지막 수정부터 3일이 지나면 지운다 (이 창에서 쓰거나 남긴 글은 창을 닫을 때까지 제외) */
  function purgeOld() {
    recList().forEach((r) => { if (!memRecs.has(recKey(r)) && !(Date.now() - Number(r.at) < DRAFT_KEEP_MS)) recDel(recKey(r)); });
  }
  /** 저장이 끝난 것과 같은 글은 이 기기에서 지운다. 저장되지 않은 다른 글은 3일까지 남긴다 */
  function purgeSaved(week, key, snap) {
    recList(week, key).forEach((x) => { if (x.id !== TAB_ID && x.kind !== 'pick' && sameBody(x.snap, snap) && !hasKpi(x.snap)) recDel(recKey(x)); });
  }
  /** [저장하기] 를 눌러 저장했으면 그 전에 고르지 않은 글은 지운다. 다른 창에서 쓰다 만 글은 남긴다 */
  function purgeAlt(week, key, before) {
    recList(week, key).forEach((x) => { if (x.kind === 'alt' && !(Number(x.ts || x.at) > before)) recDel(recKey(x)); });
  }
  const ownKey = (week, sec) => recKey({ week, sec, id: TAB_ID });
  /** 지금 쓰는 글 말고 이 기기에 남아 있는 글 */
  function leftovers(key) {
    const week = reportWeek();
    const sec = liveSec(key);
    return recList('', key).filter((r) => {
      if (r.kind === 'pick') return false;
      if (r.week === week && r.id === TAB_ID && WR.dirtyMap[key]) return false;
      if (r.week !== week || !sec) return true;
      return !(sameBody(r.snap, snapOf(sec)) && !Object.keys(pruneKpi(r.snap.kpi)).length);
    });
  }
  /** 다른 창이나 지난번에 쓰다 만 글 (되살리기 안내 대상) */
  function orphanDraft(key) {
    const week = reportWeek();
    const cur = WR.draftMap[key];
    return leftovers(key).find((r) => r.week === week && r.kind === 'draft' && !(cur && sameAll(r.snap, cur))) || null;
  }
  const altRec = (key) => recList(reportWeek(), key).filter((r) => r.kind === 'alt').sort((a, b) => (b.ts || b.at) - (a.ts || a.at))[0] || null;
  /** 고르지 않은 글을 따로 남긴다 */
  function stash(key, snap, note, at, base) {
    const sec = liveSec(key);
    recPut({ v: 1, id: 'alt-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), kind: 'alt', week: reportWeek(), sec: key, baseVersion: sec ? sec.version : 0, base: base || (sec ? snapOf(sec) : null), at: at || lastInputAt[key] || Date.now(), ts: Date.now(), note: note || '', snap: clone(snap), kpiSeen: clone(WR.kpiSeen[key] || {}) });
  }

  function writeLocal(key) {
    clearTimeout(localTimers[key]);
    delete localTimers[key];
    const sec = liveSec(key);
    const snap = WR.draftMap[key];
    if (!sec || !snap || !WR.dirtyMap[key]) return;
    // 원래대로 되돌려 놓았으면 수정이 없는 것으로 본다 (보내는 중이면 그대로 둔다)
    if (!queue[key] && !lastSent[key] && !hasKpi(snap) && sameBody(snap, snapOf(sec))) { clearDraft(key); return; }
    recPut({ v: 1, id: TAB_ID, kind: 'draft', week: reportWeek(), sec: key, baseVersion: sec.version, base: snapOf(sec), at: lastInputAt[key] || Date.now(), snap: clone(snap), kpiSeen: clone(WR.kpiSeen[key] || {}), sent: lastSent[key] || null });
  }
  function writeLocalAll() {
    captureCurrent();
    Object.keys(WR.dirtyMap).forEach(writeLocal);
  }
  function clearDraft(key) {
    clearTimeout(localTimers[key]); delete localTimers[key];
    clearTimeout(saveTimers[key]); delete saveTimers[key];
    delete WR.dirtyMap[key];
    delete WR.draftMap[key];
    delete WR.saveErr[key];
    delete lastSent[key];
    recDel(ownKey(reportWeek(), key));
  }
  function captureCurrent() {
    if (EDT && WR.dirtyMap[EDT.key]) WR.draftMap[EDT.key] = EDT.snap();
  }

  /** 고친 내용이 생겼을 때 한 곳에서 부른다 */
  function touch(key, snap, quiet) {
    if (isLocked()) return;
    if (!quiet) WR.typed[key] = true; // 저장한 뒤 맞춤법을 볼 글이 있다
    const was = currentSnap(key);
    dropPicks(key, (x) => pickVal(was, x) !== pickVal(snap, x)); // 겹친 값을 직접 고쳤으면 고른 것이다
    WR.draftMap[key] = snap;
    WR.dirtyMap[key] = true;
    lastInputAt[key] = Date.now();
    retryCnt[key] = 0;
    if (!localTimers[key]) localTimers[key] = setTimeout(() => { writeLocal(key); refreshChrome(); }, LOCAL_MS);
    armSave(key, AUTOSAVE_MS);
    refreshChrome();
  }
  function armSave(key, ms) {
    clearTimeout(saveTimers[key]);
    saveTimers[key] = setTimeout(() => {
      delete saveTimers[key];
      if (composing && Date.now() - (lastInputAt[key] || 0) < COMPOSE_MAX_MS) { armSave(key, 1000); return; }
      pushDraft(key);
    }, ms);
  }
  function canPush(key) {
    const sec = liveSec(key);
    return !!(sec && WR.dirtyMap[key] && WR.draftMap[key] && !isLocked()
      && !(WR.saveErr[key] && (WR.saveErr[key].kind === 'locked' || WR.saveErr[key].kind === 'week'))
      && (lastSent[key] || !sameBody(WR.draftMap[key], snapOf(sec)))); // 결과를 모르는 전송이 있으면 원래 글이라도 다시 보낸다
  }
  function enqueue(key, job) {
    const p = (queue[key] || Promise.resolve()).then(job).catch((e) => { console.error(e); return { ok: false }; });
    queue[key] = p;
    p.then(() => {
      if (queue[key] === p) delete queue[key];
      if (!EDT && !WR.openMode && !WR.loading && WR.sub === 'report' && WR.report) softRender(); // 취합 표가 열려 있으면 집계를 맞춘다
      else refreshChrome();
    });
    return p;
  }
  function pushDraft(key) {
    if (queuedDraft[key]) return queuedDraft[key];
    if (!canPush(key)) return Promise.resolve({ ok: false });
    clearTimeout(saveTimers[key]); delete saveTimers[key];
    queuedDraft[key] = enqueue(key, () => {
      delete queuedDraft[key];
      return canPush(key) ? pushOnce(key, false) : { ok: false };
    });
    refreshChrome();
    return queuedDraft[key];
  }

  function buildPayload(sec, snap, full) {
    const sc = schemaFor(sec.key) || {};
    const p = {
      weekStart: reportWeek(),
      sectionKey: sec.key,
      authorName: WR.openMode ? '' : (WR.authorName || ''),
      baseVersion: sec.version,
      status: '작성중', // 저장은 구역 완료를 뜻하지 않는다
      photos: snap.photos ? snap.photos : sec.photos,
    };
    if (full || WR.keepPrev[sec.key]) p.keepPrev = true; // [저장하기] 와 다른 분의 글과 합치는 저장은 바로 앞 내용을 서버 이력에 남긴다
    p.extra = { same: { week: reportWeek(), parts: Object.assign({}, snap.same) } };
    if (snap.saf) p.extra.safety = safOut(snap.saf);
    if (snap.blocks) p.extra.blocks = snap.blocks;
    else { p.actualText = snap.actualText; p.planText = snap.planText; }
    if (snap.prog) {
      const n = (v) => (v === '' || v == null ? null : Number(v));
      ['elapsedDays', 'totalDays', 'elapsedPct', 'progressPct'].forEach((k) => { p[k] = n(snap.prog[k]); });
      if (sc.hasPlanProgress) ['planElapsedPct', 'planProgressPct'].forEach((k) => { p[k] = n(snap.prog[k]); });
    }
    // 숫자표는 [저장하기] 를 누를 때만, 이 화면에서 바꾼 칸만 보낸다 (다른 구역이 고친 칸을 되돌리지 않게)
    if (full && hasKpi(snap)) {
      p.commonKpi = {};
      p.commonKpiSeen = {};
      const seen = WR.kpiSeen[sec.key] || {};
      Object.keys(snap.kpi).forEach((k) => {
        setPath(p.commonKpi, k, snap.kpi[k]);
        if (!seen[k]) seeKpi(sec.key, k, kpiNow(k));
        const l = WR.kpiSeen[sec.key][k];
        p.commonKpiSeen[k] = l.slice(-20);
        if (!l.includes(snap.kpi[k])) l.push(snap.kpi[k]); // 응답이 끊겨도 내가 보낸 값은 다른 분의 값으로 보지 않는다
      });
    }
    return p;
  }

  function errKind(e) {
    const code = (e && e.code) || '';
    if (code === 'STALE') return 'stale';
    if (code === 'WEEK_CHANGED') return 'week';
    if (code === 'BAD_INPUT') return 'bad';
    if (code === 'FORBIDDEN') return /마감/.test(e.message || '') ? 'locked' : 'server';
    if (/^AUTH/.test(code)) return 'auth';
    if (e && !e.resp && !e.status && !/읽지 못/.test(e.message || '')) return 'net';
    return 'server';
  }

  /** full: [저장하기] 를 눌렀다 (숫자표까지 보낸다). 아니면 자동 저장 */
  async function pushOnce(key, full, tries) {
    const n = (tries || 0) + 1; // 여러 명이 잇달아 저장하면 합치고 다시 보내기를 되풀이한다
    const week = reportWeek();
    const sec = liveSec(key);
    const sent = clone(currentSnap(key));
    const before = lastSent[key] || [];
    const setErr = (kind, msg) => {
      WR.saveErr[key] = { kind, msg: msg || '', submit: full };
      if (WR.dirtyMap[key]) writeLocal(key);
      if (kind === 'net' && !full && (retryCnt[key] = (retryCnt[key] || 0) + 1) <= 5) armSave(key, 30000);
      return { ok: false, kind, msg };
    };
    try {
      // 공개 저장은 서버가 "지금 열린 주차" 에 넣는다. 오래 열어 둔 화면이면 주차가 그대로인지 먼저 본다
      if (WR.openMode && Date.now() - lastSyncAt > RECHECK_WEEK_MS) {
        const g = await publicApi('wr_public_get', {});
        if (!g.report || g.report.weekStart !== week) return setErr('week');
        lastSyncAt = Date.now();
      }
      lastSent[key] = before.filter((x) => !sameAll(x.s, sent) || x.done !== full).slice(-19).concat({ s: sent, done: full, at: Date.now() });
      const body = buildPayload(sec, sent, full);
      if (WR.dirtyMap[key]) writeLocal(key);
      const r = await wrApi(WR.openMode ? 'wr_public_save' : 'wr_section_save', body, { flow: '주간보고 저장', bg: !full, noReauth: !full });
      lastSyncAt = Date.now();
      delete lastSent[key];
      if (reportWeek() !== week) { // 저장하는 동안 다른 주차로 옮겼다
        const own = memRecs.get(ownKey(week, key));
        if (own && sameBody(own.snap, sent) && (full || !hasKpi(own.snap))) recDel(ownKey(week, key));
        return { ok: true, moved: true };
      }
      if (r.commonKpi) learnKpi(r.commonKpi); // 숫자 기준을 먼저 바꿔야 그사이 되돌린 칸이 고친 것으로 남는다
      const clash = (full && Array.isArray(r.kpiConflicts) ? r.kpiConflicts : []).filter((x) => x && sent.kpi && x.path in sent.kpi);
      adopt(key, r.section, sent, full);
      if (full && WR.draftMap[key]) {
        WR.draftMap[key].kpi = pruneKpi(WR.draftMap[key].kpi);
        writeLocal(key);
      }
      // 그사이 다른 분이 바꾼 숫자 칸: 먼저 저장된 값을 두고 내 값은 고르게 한다. 저장하는 동안 다시 고친 칸은 다음 저장 때 견준다
      const kNow = (WR.draftMap[key] || {}).kpi || {};
      addPicks(key, clash.filter((x) => !(x.path in kNow)).map((x) => ({ kind: 'kpi', k: x.path, label: kpiLabel(x.path), mine: sent.kpi[x.path] })));
      return { ok: true, sent, clash: clash.length };
    } catch (e) {
      const kind = errKind(e);
      if (reportWeek() !== week) { delete lastSent[key]; return { ok: false, kind }; }
      // 끊김과 서버 오류는 저장됐는지 모른다. 거절이면 이번 것만 빼고, 앞서 보낸 것은 그대로 기억한다
      if (kind === 'stale') delete lastSent[key];
      else if (kind !== 'net' && kind !== 'server') { if (before.length) lastSent[key] = before; else delete lastSent[key]; }
      if (kind === 'stale') {
        const cur = e.resp && e.resp.current;
        if (!cur) return setErr('server');
        const curSnap = snapOf(cur);
        if (e.resp.commonKpi) learnKpi(e.resp.commonKpi); // 응답을 못 받은 숫자 저장이 들어갔는지 서버 값으로 안다
        if (n > 12) return setErr('server');
        // 응답만 못 받은 내 저장이거나 같은 글이면 그 판 위에서 이어 간다
        const mineSent = findSent(before, curSnap);
        if (sameBody(curSnap, sent) || mineSent) {
          replaceSec(key, cur);
          if ((!full || !hasKpi(sent)) && sameBody(curSnap, sent)) { adopt(key, cur, sent, full); return { ok: true, sent }; }
          return pushOnce(key, full, n);
        }
        // 다른 분이 먼저 저장했다: 한글 조합이 끝나기를 기다려 합친다
        for (let i = 0; composing && EDT && EDT.key === key && i < 300; i++) await new Promise((ok) => setTimeout(ok, 100));
        if (reportWeek() !== week) return { ok: false, kind: 'skip' };
        if (composing && EDT && EDT.key === key) { armSave(key, 3000); return { ok: false, kind: 'wait' }; }
        captureCurrent();
        const olds = [snapOf(sec)].concat(before.map((x) => x.s));
        const mg = mergeSnap(key, olds, WR.draftMap[key] || sent, curSnap, 'theirs');
        delete WR.saveErr[key];
        replaceSec(key, cur);
        takeMerged(key, mg, curSnap);
        if (!WR.dirtyMap[key]) return { ok: true, sent: curSnap };
        return pushOnce(key, full, n);
      }
      return setErr(kind, (e && e.message) || '');
    }
  }
  function learnKpi(k) {
    if (!WR.report) return;
    WR.report.commonKpi = Object.assign(WR.report.commonKpi || {}, k);
    if (EDT && EDT.kpiPrune) EDT.kpiPrune(); // 서버에 들어간 숫자를 고친 것으로 남겨 두면 나중에 다른 분의 숫자를 덮는다
  }
  function replaceSec(key, sec) {
    const i = WR.sections.findIndex((x) => x.key === key);
    if (i >= 0 && sec) WR.sections[i] = sec;
  }
  /** 저장이 끝난 숫자 칸을 고친 목록에서 뺀다. 서버가 반올림하거나 다듬어 값이 조금 달라도 끝난 것이다 */
  function dropSentKpi(patch, sentKpi) {
    Object.keys(sentKpi || {}).forEach((p) => { if (patch && p in patch && kpiSame(patch[p], sentKpi[p])) delete patch[p]; });
  }
  function adopt(key, sec, sent, full) {
    if (full && EDT && EDT.key === key && EDT.kpiSent) EDT.kpiSent(sent.kpi);
    captureCurrent();
    replaceSec(key, sec);
    delete WR.keepPrev[key];
    delete WR.saveErr[key];
    retryCnt[key] = 0;
    const cur = WR.draftMap[key];
    purgeSaved(reportWeek(), key, sent);
    if (!cur) return;
    if (full) dropSentKpi(cur.kpi, sent.kpi);
    cur.kpi = pruneKpi(cur.kpi); // 이미 서버에 있는 숫자는 고친 것이 아니다
    if (sameBody(cur, sent) && !hasKpi(cur)) clearDraft(key);
    else { recPut({ v: 1, id: TAB_ID, kind: 'draft', week: reportWeek(), sec: key, baseVersion: sec.version, base: snapOf(sec), at: lastInputAt[key] || Date.now(), snap: clone(cur), kpiSeen: clone(WR.kpiSeen[key] || {}), sent: null }); }
  }

  const localNote = () => (localFail ? '쓰던 글은 이 화면에만 있으니 창을 닫지 마세요.' : '쓰던 글은 이 기기에 남아 있습니다.');
  function errText(err) {
    const again = err.submit ? '[저장하기]를' : '[다시 저장]을';
    if (err.kind === 'net') return ['서버에 연결하지 못했습니다.', `${localNote()} ${err.submit ? '연결을 확인한 뒤 [저장하기]를 다시 눌러 주세요.' : '연결되면 자동으로 다시 저장합니다.'}`];
    if (err.kind === 'locked') return ['취합이 마감되어 저장하지 못했습니다.', `${localNote()} 꼭 넣어야 하면 취합자에게 마감 해제를 요청하고, 해제된 뒤 [다시 저장]을 눌러 주세요.`];
    if (err.kind === 'week') return ['작성 주차가 바뀌어 저장하지 않았습니다.', `${localNote()} 더보기의 [새로 고침]을 누르면 지금 주차가 열립니다.`];
    if (err.kind === 'auth') return ['로그인이 끝나 저장하지 못했습니다.', `${localNote()} 다시 로그인한 뒤 ${again} 눌러 주세요.`];
    if (err.kind === 'bad') return ['저장하지 못했습니다.', `${err.msg || '입력한 내용을 확인해 주세요.'} ${localNote()}`];
    return ['서버 문제로 저장하지 못했습니다.', `${localNote()} ${again} 누르시고, 계속 안 되면 취합자에게 알려 주세요.`];
  }
  const nameList = (arr, max) => (arr.length > max ? `${arr.slice(0, max).join(', ')} 외 ${arr.length - max}개` : arr.join(', '));

  async function saveSection(key, opts) {
    const o = opts || {};
    if (WR.submitting[key] || isLocked()) return;
    if (uploading) { notifyMsg('사진을 올리는 중입니다. 다 올라간 뒤 [저장하기]를 눌러 주세요.', true); return; }
    captureCurrent();
    const s0 = liveSec(key);
    const tell = () => {
      const lf = leftParts(key, currentSnap(key));
      const ov = overOf(key, currentSnap(key))[0];
      if (WR.picks[key]) return ` 다른 분과 겹친 값이 있습니다: ${pickNames(WR.picks[key])}. [비교하고 고르기]에서 골라 주세요.`;
      if (ov) return ` ${ov.label}이 ${ov.n - ov.max}줄 넘었으니 줄여 주세요.`;
      return lf.length && isCounted(s0) ? ` 아직 확인하지 않은 파트: ${nameList(lf.map((x) => x.label), 3)}` : isCounted(s0) ? ' 모든 파트를 확인했습니다.' : '';
    };
    if (!WR.dirtyMap[key] && !queue[key]) { notifyMsg(`[${s0.name}] ${s0.status === '미작성' || s0.carriedOver ? '고친 내용이 없습니다.' : '이미 저장되어 있습니다.'}${tell()}`); return; }
    const week = reportWeek();
    const pressedAt = Date.now();
    WR.submitting[key] = true;
    delete WR.saveErr[key];
    clearTimeout(saveTimers[key]); delete saveTimers[key];
    refreshChrome();
    const res = await enqueue(key, () => {
      if (reportWeek() !== week) return { ok: false, kind: 'skip' };
      captureCurrent();
      return WR.dirtyMap[key] ? pushOnce(key, true) : { ok: true, sent: clone(currentSnap(key)) }; // 앞선 자동 저장이 이미 보냈다
    });
    delete WR.submitting[key];
    if (reportWeek() !== week) { // 결과가 오기 전에 다른 주차로 옮겼다
      const at = `[${fmtMdRange(week, addDays(week, 4))} ${s0.name}]`;
      if (res.ok) notifyMsg(`${at} 저장했습니다.`);
      else notifyMsg(`${at} 저장하지 못했습니다. ${localNote()} 그 주차로 돌아가 다시 저장해 주세요.`, true);
      return;
    }
    if (!res.ok) {
      if (WR.saveErr[key]) notifyMsg(errText(WR.saveErr[key]).join(' '), true);
      refreshChrome();
      return;
    }
    purgeAlt(week, key, pressedAt);
    delete WR.pickUndo[key];
    delete WR.partUndo[key];
    delete WR.undo[key];
    delete WR.aiResultBySec[key];
    notifyMsg(`[${s0.name}] 저장했습니다.${tell()}`);
    if (!WR.openMode) {
      api('wr_list', {}, { flow: '주간보고 목록', bg: true }).then((lr) => {
        if (lr && Array.isArray(lr.weeks)) WR.weeks = lr.weeks;
        if (lr && Array.isArray(lr.scurve)) WR.scurve = lr.scurve;
      }).catch(() => {});
    }
    softRender();
    if (WR.typed[key] && !o.skipAutoProofread) autoProofread(key, res.sent, week);
    delete WR.typed[key];
  }
  /** 파트의 [변동 없음] 을 누르거나 취소한다. 바로 저장한다 */
  function markSame(key, partKeys, on) {
    if (isLocked() || !EDT || EDT.key !== key) return;
    partKeys.forEach((k) => { if (on) EDT.same[k] = true; else delete EDT.same[k]; });
    if (on && EDT.stampSafety) EDT.stampSafety(partKeys);
    touch(key, EDT.snap(), true);
    writeLocal(key);
    pushDraft(key);
  }

  /* ---------- 다시 읽기 전 저장 · 읽은 뒤 되살리기 ---------- */
  async function flushAll(ms) {
    writeLocalAll();
    const ps = Object.keys(WR.dirtyMap).filter(canPush).map(pushDraft).concat(Object.values(queue));
    if (ps.length) await Promise.race([Promise.all(ps), new Promise((r) => setTimeout(r, ms || 5000))]);
    writeLocalAll();
  }
  function resetDrafts() {
    [localTimers, saveTimers].forEach((t) => Object.keys(t).forEach((k) => { clearTimeout(t[k]); delete t[k]; }));
    WR.dirtyMap = {}; WR.draftMap = {}; WR.picks = {}; WR.pickUndo = {}; WR.weekMoved = false; WR.saveErr = {}; WR.keepPrev = {}; WR.kpiSeen = {}; WR.partUndo = {};
  }
  function hydrate() {
    lastSyncAt = Date.now();
    purgeOld();
    const week = reportWeek();
    if (!week || isLocked()) return;
    recList(week).filter((r) => r.kind === 'pick' && liveSec(r.sec) && !WR.picks[r.sec]).forEach((r) => {
      const left = (r.items || []).filter((x) => !pickSame(currentSnap(r.sec), x));
      if (left.length) WR.picks[r.sec] = left; else recDel(recKey(r));
    });
    // 응답만 끊긴 저장이 들어가 있으면 그 글을 지운다 (브라우저를 새로 고치면 앞 창의 기록으로 남아 있다)
    recList(week).forEach((r) => {
      const sec = r.sent && liveSec(r.sec);
      const lost = sec ? findSent(r.sent, snapOf(sec)) : null;
      if (lost && !(Number(r.at) > lost.at) && !Object.keys(pruneKpi(r.snap.kpi)).length) recDel(recKey(r));
    });
    [...memRecs.values()].filter((r) => r.week === week && r.id === TAB_ID && r.kind === 'draft').forEach((r) => {
      const sec = liveSec(r.sec);
      if (!sec) return;
      const srv = snapOf(sec);
      const lost = findSent(r.sent, srv);
      const snap = Object.assign({}, srv, clone(r.snap), { kpi: pruneKpi(r.snap.kpi) });
      if (sameBody(snap, srv) && !hasKpi(snap)) { recDel(recKey(r)); return; }
      lastInputAt[r.sec] = r.at;
      takeSeen(r.sec, r.kpiSeen);
      placeRec(r, sec, snap, srv, !!lost);
      if (WR.dirtyMap[r.sec]) armSave(r.sec, AUTOSAVE_MS);
    });
  }
  /** 이 기기 기록을 지금 서버 글 위에 올린다. 그사이 다른 분이 저장했으면 합친다 */
  function placeRec(rec, sec, snap, srv, known) {
    const key = rec.sec;
    WR.draftMap[key] = snap;
    WR.dirtyMap[key] = true;
    if (known || rec.baseVersion === sec.version || sameBody(snap, srv)) return;
    takeMerged(key, mergeSnap(key, baseOf(key, rec), snap, srv, 'theirs'), srv);
  }
  /** 이 기기에 남은 글을 작성 칸으로 가져온다. 방금 쓰던 글이 있으면 밀어내지 않고 합친다 */
  function resumeRec(rec) {
    const key = rec.sec;
    const sec = liveSec(key);
    if (!sec || isLocked()) return;
    captureCurrent();
    const srv = snapOf(sec);
    const now = WR.dirtyMap[key] ? clone(WR.draftMap[key]) : null;
    const snap = Object.assign({}, srv, clone(rec.snap), { kpi: pruneKpi(rec.snap.kpi) });
    takeSeen(key, rec.kpiSeen);
    EDT = null; // 작성 칸은 아래에서 새로 그린다
    placeRec(rec, sec, snap, srv, !!findSent(rec.sent, srv));
    if (now) {
      const mg = mergeSnap(key, [srv], currentSnap(key), now, 'theirs'); // 겹치는 값은 방금 쓴 것을 두고 고르게 한다
      mg.snap.kpi = Object.assign({}, mg.snap.kpi, now.kpi);
      takeMerged(key, mg, srv);
    }
    lastInputAt[key] = now ? Date.now() : rec.at || Date.now();
    writeLocal(key);
    if (!localFail) recDel(recKey(rec));
    if (WR.dirtyMap[key]) armSave(key, AUTOSAVE_MS);
    renderWeekly();
    if (WR.picks[key]) openCompareModal(key);
    else notifyMsg(now ? '이 기기에 있던 내용을 지금 쓰던 글과 합쳤습니다. 이어서 쓰세요.' : '이 기기에 있던 내용을 불러왔습니다. 이어서 쓰세요.');
  }
  function swapAlt(key) {
    const alt = altRec(key);
    if (!alt || isLocked()) return;
    captureCurrent();
    const now = currentSnap(key);
    const kpi = (WR.draftMap[key] && WR.draftMap[key].kpi) || {};
    stash(key, now, '바꾸기 전 내용');
    const srv = snapOf(liveSec(key));
    const old = Object.assign({}, srv, clone(alt.snap), { kpi: Object.assign({}, alt.snap.kpi, kpi) });
    takeSeen(key, alt.kpiSeen);
    EDT = null; // 작성 칸은 아래에서 새로 그린다
    takeMerged(key, alt.baseVersion === liveSec(key).version ? { snap: old, both: [] } : Object.assign(mergeSnap(key, baseOf(key, alt), old, srv, 'mine'), { picks: [] }), srv); // 그사이 다른 분이 쓴 글은 지킨다
    lastInputAt[key] = Date.now();
    writeLocal(key);
    if (!localFail) recDel(recKey(alt));
    armSave(key, AUTOSAVE_MS);
    renderWeekly();
    notifyMsg('고르지 않았던 내용으로 바꿨습니다.');
  }

  function wrHasUnsaved() {
    if (uploading || Object.keys(WR.dirtyMap).length || Object.keys(WR.submitting).length || Object.keys(WR.picks).length) return true;
    if (Object.values(WR.noteDraft).some((v) => String(v).trim())) return true; // 쓰다 만 메모
    return [...memRecs.values()].some((r) => r.kind === 'draft');
  }
  function onHide() {
    writeLocalAll();
    Object.keys(WR.dirtyMap).filter(canPush).forEach(pushDraft);
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') onHide(); else pulseSoon(); });
  window.addEventListener('focus', () => pulseSoon());
  window.addEventListener('pagehide', writeLocalAll);
  window.addEventListener('beforeunload', writeLocalAll);
  window.addEventListener('online', () => {
    Object.keys(WR.saveErr).forEach((k) => { if (WR.saveErr[k].kind === 'net') { retryCnt[k] = 0; pushDraft(k); } });
  });

  /* ---------- 새 글 읽기: 다른 분이 저장한 글, 메모, 마감을 이 화면에 넣는다 ---------- */
  let pulsing = false;
  let pulseOff = false; // 새 글 확인을 모르는 예전 서버
  let pulseAt = 0;
  let pulseSkip = 0;
  /** 이 화면에서 고치고 있는 구역은 건드리지 않는다. 저장할 때 합쳐진다 */
  const busySec = (key) => !!(WR.dirtyMap[key] || queue[key] || WR.submitting[key] || lastSent[key]);
  const notesSig = (list) => list.slice().sort((a, b) => Number(a.id) - Number(b.id)).map((n) => `${n.id}${n.resolved ? 'x' : ''}`).join(',');
  const canPulse = () => !pulsing && !pulseOff && !WR.loading && !!WR.report && document.visibilityState === 'visible' && !composing
    && (WR.openMode || (WR.sub === 'report' && document.body.classList.contains('weekly') && wrAllowed()));
  async function pulse() {
    if (!canPulse()) return;
    const week = reportWeek();
    const seq = loadSeq;
    const still = () => seq === loadSeq && reportWeek() === week && !WR.loading;
    pulsing = true;
    pulseAt = Date.now();
    try {
      const o = { flow: '주간보고 새 글 확인', bg: true, noReauth: true };
      const p = WR.openMode ? await publicApi('wr_public_pulse', {}) : await api('wr_pulse', { weekStart: week }, o);
      if (!still()) return;
      if (p.weekStart !== week) { if (!WR.weekMoved) { WR.weekMoved = true; refreshChrome(); } return; }
      lastSyncAt = Date.now();
      takeLock(!!p.isLocked);
      const isNew = (s) => !busySec(s.key) && Number((p.versions || {})[s.key]) > Number(s.version);
      if (!WR.sections.some(isNew) && notesSig(WR.notes) === p.notes) return;
      const d = WR.openMode ? await publicApi('wr_public_get', {}) : await api('wr_get', { weekStart: week }, o);
      if (!still() || composing || !d.report || d.report.weekStart !== week) return; // 다음 번에 다시 본다
      takeNews(d);
    } catch (e) {
      if (e && (e.code === 'UNKNOWN_ACTION' || (WR.openMode && /^AUTH/.test(e.code || '')))) pulseOff = true;
    } finally { pulsing = false; }
  }
  function pulseSoon() { if (Date.now() - pulseAt > 2000) pulse(); }
  setInterval(() => {
    // 10분 넘게 쓰지 않은 화면은 1분에 한 번만 묻는다
    const idle = Date.now() - Math.max(0, ...Object.values(lastInputAt), loadedAt) > 10 * 60 * 1000;
    if (idle && ++pulseSkip % 3) return;
    pulse();
  }, PULSE_MS);
  function takeLock(on) {
    const held = on ? [] : Object.keys(WR.saveErr).filter((k) => WR.saveErr[k].kind === 'locked'); // 마감 때문에 못 보낸 글은 해제되면 보낸다
    held.forEach((k) => { delete WR.saveErr[k]; if (canPush(k)) pushDraft(k); });
    if (held.length) refreshChrome();
    if (on === isLocked()) return;
    if (on && Object.keys(WR.dirtyMap).length) { Object.keys(WR.dirtyMap).filter(canPush).forEach(pushDraft); return; } // 쓰던 글은 두고, 저장이 거절된 까닭을 알린다
    WR.report.isLocked = on;
    softRender();
  }
  function takeNews(d) {
    let redraw = !EDT;
    const kpi = JSON.stringify(WR.report.commonKpi || {});
    (d.sections || []).forEach((n) => {
      const o = liveSec(n.key);
      if (!o || busySec(n.key) || !(Number(n.version) > Number(o.version))) return;
      captureCurrent();
      replaceSec(n.key, n);
      delete WR.undo[n.key];
      const snap = snapOf(n);
      dropPicks(n.key, (x) => pickSame(snap, x));
      if (EDT && EDT.key === n.key) EDT.apply(snap);
    });
    if (d.report.commonKpi) {
      learnKpi(d.report.commonKpi);
      if (EDT && (schemaFor(EDT.key) || {}).hasCommonKpi && JSON.stringify(WR.report.commonKpi) !== kpi) redraw = true;
    }
    const notes = Array.isArray(d.notes) ? d.notes : [];
    if (notesSig(notes) !== notesSig(WR.notes)) { WR.notes = notes; redraw = true; }
    if (redraw) softRender(); else refreshChrome();
  }
  document.addEventListener('compositionstart', () => { composing = true; });
  const endCompose = () => {
    composing = false;
    if (renderWaiting) { renderWaiting = false; setTimeout(() => renderWeekly(), 0); }
  };
  document.addEventListener('compositionend', endCompose);
  document.addEventListener('focusout', () => { if (composing) endCompose(); });
  /** 사용자가 누른 것이 아닌 다시 그리기: 한글 조합 중이면 끝난 뒤로 미룬다 */
  function softRender() {
    if (composing) { renderWaiting = true; return; }
    renderWeekly({ keepPop: true });
  }

  /* ==================== Standalone Open Portal Entry (?wr=weekly) ==================== */
  async function wrStartOpenPortal() {
    WR.openMode = true;
    WR.sub = 'report';
    const qs = new URLSearchParams(location.search);
    const rawScope = String(qs.get('scope') || '').trim().toLowerCase();
    urlOrg = String(qs.get('org') || '').trim().toLowerCase();
    WR.scope = !urlOrg && (rawScope === 'cm' || rawScope === 'all') ? rawScope : '';
    document.title = WR.scope === 'cm' ? 'DECV 주간업무보고 (CM · 현장)' : `${brand()} 주간업무보고 작성`;
    document.body.classList.remove('home', 'design', 'lessons', 'admin');
    document.body.classList.add('wr-open', 'weekly');
    const urlSec = qs.get('sec');
    if (urlSec) WR.selKey = urlSec;
    await loadOpenPortal();
  }

  async function loadOpenPortal() {
    const seq = ++loadSeq;
    await flushAll();
    if (seq !== loadSeq) return;
    WR.loading = true;
    renderWeekly();
    try {
      const d = await publicApi('wr_public_get', {});
      if (seq !== loadSeq) return;
      writeLocalAll();
      resetDrafts();
      WR.dueDate = d.dueDate || '';
      applyDetail(d);
      WR.curWeek = WR.report ? WR.report.weekStart : '';
      WR.loadFail = false;
      hydrate();
      const vis = getVisibleSectionKeySet();
      const firstVis = WR.sections.find((s) => vis.has(s.key));
      if (firstVis && !vis.has(WR.selKey)) WR.selKey = firstVis.key;
    } catch (e) {
      if (seq !== loadSeq) return;
      loadFailed(e);
    }
    WR.loading = false;
    renderWeekly();
  }
  /** 불러오기에 실패하면 화면에 있던 내용과 쓰던 글을 그대로 둔다 */
  function loadFailed(e) {
    WR.loadFail = true;
    notifyMsg(`주간업무보고를 불러오지 못했습니다. ${errKind(e) === 'net' ? '인터넷 연결을 확인한 뒤' : '잠시 뒤'} 다시 눌러 주세요.${WR.report ? ' 지금 화면은 앞서 불러온 내용입니다.' : ''}`, true);
  }
  function applyDetail(d) {
    const old = reportWeek();
    const vers = {};
    WR.sections.forEach((s) => { vers[s.key] = s.version; });
    WR.report = d.report || null;
    WR.prevReport = d.prevReport || null;
    WR.sections = Array.isArray(d.sections) ? d.sections : [];
    WR.prevSections = d.prevSections && typeof d.prevSections === 'object' ? d.prevSections : {};
    WR.pastWeeks = Array.isArray(d.pastWeeks) ? d.pastWeeks : [];
    WR.aiComplete = d.aiComplete === true;
    WR.notes = Array.isArray(d.notes) ? d.notes : [];
    if (Array.isArray(d.schema) && d.schema.length) WR.schema = d.schema;
    if (Array.isArray(d.headcountColumns) && d.headcountColumns.length) WR.headcountCols = d.headcountColumns;
    applyPortalConfig(d.portalConfig);
    if (reportWeek() !== old) { WR.aiResultBySec = {}; WR.undo = {}; }
    // 그사이 다른 사람이 저장한 구역에는 가져오기 되돌리기를 남기지 않는다
    WR.sections.forEach((s) => {
      const mine = reportWeek() === old ? findSent(lastSent[s.key], snapOf(s)) : null; // 응답만 끊긴 내 저장
      if (!mine && vers[s.key] !== s.version) delete WR.undo[s.key];
    });
    Object.keys(lastSent).forEach((k) => { if (!queue[k]) delete lastSent[k]; }); // 서버를 다시 읽었으니 결과를 안다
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
    if (WR.loading) return;
    if (!WR.weeks.length) await loadWeeklyList();
    else if (!WR.report && WR.curWeek) await loadWeeklyDetail(WR.curWeek);
  }

  async function loadWeeklyList(keepWeek) {
    const seq = ++loadSeq;
    await flushAll();
    if (seq !== loadSeq) return;
    WR.loading = true;
    renderWeekly();
    try {
      const r = await api('wr_list', {}, { flow: '주간보고 목록' });
      if (seq !== loadSeq) return;
      const weeks = Array.isArray(r.weeks) ? r.weeks : [];
      const keep = keepWeek && weeks.some((w) => w.weekStart === keepWeek);
      const openW = weeks.find((w) => w.openActive) || weeks[0];
      const week = keep ? keepWeek : (openW ? openW.weekStart : '');
      const d = week ? await api('wr_get', { weekStart: week }, { flow: '주간보고 조회' }) : null;
      if (seq !== loadSeq) return;
      writeLocalAll();
      resetDrafts();
      WR.weeks = weeks;
      WR.scurve = Array.isArray(r.scurve) ? r.scurve : [];
      WR.schema = Array.isArray(r.schema) ? r.schema : [];
      WR.headcountCols = Array.isArray(r.headcountColumns) ? r.headcountColumns : [];
      WR.dueDate = r.dueDate || '';
      WR.zaloToday = Array.isArray(r.zaloToday) && r.zaloToday.length ? r.zaloToday : null;
      setBoardDetail(d || {}, week);
      if (!d) { WR.isAdmin = !!r.isAdmin; applyPortalConfig(r.portalConfig); }
    } catch (e) {
      if (seq !== loadSeq) return;
      loadFailed(e);
    }
    WR.loading = false;
    renderWeekly();
  }
  function setBoardDetail(d, week) {
    applyDetail(d);
    if (WR.curWeek !== week) WR.agendaText = '';
    WR.curWeek = week;
    WR.isAdmin = !!d.isAdmin;
    WR.loadFail = false;
    hydrate();
    if (WR.sections.length && !WR.sections.some((s) => s.key === WR.selKey)) WR.selKey = WR.sections[0].key;
  }

  async function loadWeeklyDetail(weekStart) {
    const seq = ++loadSeq;
    await flushAll();
    if (seq !== loadSeq) return;
    WR.loading = true;
    renderWeekly();
    try {
      const d = await api('wr_get', { weekStart }, { flow: '주간보고 조회' });
      if (seq !== loadSeq) return;
      writeLocalAll();
      resetDrafts();
      setBoardDetail(d, weekStart);
    } catch (e) {
      if (seq !== loadSeq) return;
      loadFailed(e);
    }
    WR.loading = false;
    renderWeekly();
  }

  /* ==================== Photo Preview Loader ==================== */
  function loadSlotThumb(imgWrap, ph, secKey, slotIdx) {
    const cacheKey = ph && ph.driveFileId ? `drv:${ph.driveFileId}` : `tpl:${secKey}:${slotIdx}`;
    const showImg = (src) => {
      imgWrap.replaceChildren();
      const im = document.createElement('img');
      im.src = src;
      im.alt = (ph && ph.caption) || '현장 사진';
      const tag = h('span', 'wr-phtag' + (ph && ph.driveFileId ? ' new' : ''), ph && ph.driveFileId ? '이번 주 사진' : '전주 사진');
      imgWrap.append(im, tag);
    };
    if (WR.photoCache[cacheKey]) {
      showImg(WR.photoCache[cacheKey]);
      return;
    }
    imgWrap.textContent = '사진 불러오는 중';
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
        imgWrap.textContent = '사진 없음';
      }
    }).catch(() => {
      imgWrap.textContent = '사진 없음';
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
    const btn = h('button', 'wr-selbar-btn', '메모 붙이기');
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
      pop.setAttribute('aria-label', `${colLabel} ${lineNo}줄 메모`);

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
              const r = await wrApi(act, { weekStart: WR.curWeek, id: n.id, resolved: !n.resolved }, { flow: '메모 상태 변경' });
              if (r && r.note) {
                const idx = WR.notes.findIndex((x) => x.id === n.id);
                if (idx >= 0) WR.notes[idx] = r.note;
              }
              closeLinePopover();
              renderWeekly();
            } catch (e) {
              notifyMsg(noteErr(e), true);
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
              await wrApi(act, { weekStart: WR.curWeek, id: n.id }, { flow: '메모 삭제' });
              WR.notes = WR.notes.filter((x) => x.id !== n.id);
              notifyMsg('메모를 삭제했습니다.');
              closeLinePopover();
              renderWeekly();
            } catch (e) {
              notifyMsg(noteErr(e), true);
              bDel.disabled = false;
            }
          };
          ft.append(h('span', 'grow'), bTog);
          if (!WR.openMode) ft.append(bDel); // 작성 링크에서는 확인 완료만 한다 (삭제는 로그인 화면에서)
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
          rememberAuthor(nAuth.value);
        };
        const nTa = h('textarea', 'wr-note-ta');
        nTa.id = 'wr-lpop-ta';
        nTa.rows = 3;
        nTa.maxLength = 1000;
        nTa.placeholder = '이 문장에 대한 질문 · 수정요청 · 의견 (Ctrl+Enter 등록)';

        const dk = [reportWeek(), secKey, 'line'].join('|'); // 구역에 하나: 줄이 밀려도 어느 줄에서나 이어 쓴다
        nTa.value = WR.noteDraft[dk] || '';
        nTa.oninput = () => { WR.noteDraft[dk] = nTa.value; };

        const actRow = h('div', 'rowx');
        const bPost = h('button', 'primary', '메모 붙이기');
        bPost.type = 'button';
        const submit = async () => {
          const text = nTa.value.trim();
          if (!text) {
            notifyMsg('메모 내용을 입력해 주세요.', true);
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
            }, { flow: '줄 메모 추가' });
            if (r && r.note) WR.notes.unshift(r.note);
            delete WR.noteDraft[dk];
            notifyMsg(`${colLabel} ${lineNo}줄에 메모를 붙였습니다.`);
            closeLinePopover();
            renderWeekly();
          } catch (e) {
            notifyMsg(noteErr(e), true);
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

      pop.append(h('div', 'wr-lpop-foot', '메모는 화면 협업용이며 엑셀 결과물에는 포함되지 않습니다.'));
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

  /* ==================== 공통 그리기 도구 ==================== */
  const ICONS = {
    none: '<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="2.4 2.3"/>',
    half: '<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 2 A6 6 0 0 1 8 14 Z" fill="currentColor"/>',
    check: '<circle cx="8" cy="8" r="7" fill="currentColor"/><path class="wr-ico-in" d="M4.8 8.2 L7.1 10.5 L11.2 5.9" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    box: '<rect x="2" y="2" width="12" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/>',
    lock: '<rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor"/><path d="M5.2 7 V5 A2.8 2.8 0 0 1 10.8 5 V7" fill="none" stroke="currentColor" stroke-width="1.7"/>',
    warn: '<path d="M8 1.2 L15 14.2 L1 14.2 Z" fill="currentColor"/><path class="wr-ico-in" d="M8 5.8 L8 9.6 M8 11.6 L8 12" stroke-width="1.7" stroke-linecap="round"/>',
    cloud: '<path d="M4.6 12.5 H11.6 A2.7 2.7 0 0 0 11.8 7.1 A3.9 3.9 0 0 0 4.3 6.6 A3 3 0 0 0 4.6 12.5 Z" fill="none" stroke="currentColor" stroke-width="1.5"/>',
    cols: '<path d="M2.5 3 H7 V13 H2.5 Z M9 3 H13.5 V13 H9 Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
    spell: '<path d="M2 11 L5 3.5 L8 11 M3.1 8.6 H6.9 M8.5 11.2 L10.6 13.2 L14.4 7.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
    note: '<path d="M2.5 2.5 H13.5 V9.5 L9.5 13.5 H2.5 Z M9.5 13.5 V9.5 H13.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
    bring: '<path d="M2.5 8 H11 M8 4.5 L11.5 8 L8 11.5 M13.8 3 V13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
    down: '<path d="M4 6 L8 10 L12 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  };
  function ico(name) {
    const s = h('span', 'wr-ico wr-ico-' + name);
    s.setAttribute('aria-hidden', 'true');
    s.innerHTML = `<svg width="16" height="16" viewBox="0 0 16 16">${ICONS[name] || ''}</svg>`;
    return s;
  }
  function btn(cls, text, onclick, icon) {
    const b = h('button', cls);
    b.type = 'button';
    if (icon) b.append(ico(icon));
    b.append(h('span', '', text));
    if (onclick) b.onclick = onclick;
    return b;
  }
  function statePill(el, st) {
    el.className = 'wr-stpill s-' + st;
    el.replaceChildren(ico(STATE_ICON[st]), h('span', '', STATE_LABEL[st]));
    return el;
  }
  function openDialog(id, title, cls) {
    const old = document.getElementById(id);
    if (old) old.remove();
    const dlg = h('dialog', cls || 'wr-xlsdlg');
    dlg.id = id;
    dlg.setAttribute('aria-label', title);
    const hd = h('div', 'mfield-hd');
    const x = h('button', 'icon', '✕');
    x.type = 'button';
    x.setAttribute('aria-label', '닫기');
    x.onclick = () => dlg.close();
    hd.append(h('b', '', title), h('span', 'grow'), x);
    const body = h('div', 'mfield-body');
    const ft = h('div', 'mfield-ft');
    dlg.append(hd, body, ft);
    document.body.append(dlg);
    return { dlg, body, ft };
  }
  /** 줄 번호가 붙은 읽기 전용 글 */
  const numbered = (t) => {
    const d = h('div', 'wr-prevnum');
    const arr = normLines(t);
    while (arr.length && !arr[arr.length - 1].trim()) arr.pop();
    if (!arr.length) { d.append(h('span', 'wr-ovm', '(없음)')); return d; }
    arr.forEach((ln, i) => { const r = h('div', '', ln || ' '); r.dataset.no = String(i + 1); d.append(r); });
    return d;
  };

  /* ==================== 지난 보고 (읽기 전용, 최근 4개 주차) ==================== */
  function pastLabel(w) {
    const n = Math.round((new Date(`${reportWeek()}T00:00:00Z`) - new Date(`${w.weekStart}T00:00:00Z`)) / 604800000);
    return `${n}주 전`;
  }
  /** 작성 칸은 그대로 두고 위에 띄운다. 구역과 주차를 바꿔 볼 수 있다. */
  function openPast(weekStart, secKey) {
    const weeks = WR.pastWeeks;
    if (!weeks.length) return;
    const base = reportWeek();
    const got = {};
    let cur = weekStart;
    let sec = secKey;
    let seq = 0;
    const { dlg, body, ft } = openDialog('wr-pastdlg', '지난 보고 보기', 'wr-xlsdlg wr-cmpdlg wr-pastdlg');
    const tabs = h('div', 'wr-pasttabs');
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', '주차');
    const bs = weeks.map((w) => {
      const b = h('button', 'wr-pasttab');
      b.type = 'button';
      b.append(h('b', '', fmtMdRange(w.weekStart, w.weekEnd)), h('span', '', pastLabel(w)));
      b.onclick = () => { cur = w.weekStart; show(); };
      tabs.append(b);
      return [w.weekStart, b];
    });
    const sel = h('select', 'wr-wksel');
    sel.setAttribute('aria-label', '구역');
    sel.onchange = () => { sec = sel.value; draw(); };
    const top = h('div', 'wr-pasttop');
    top.append(tabs, sel);
    const out = h('div', 'wr-pastout');
    out.setAttribute('aria-live', 'polite');
    body.append(top, out);
    ft.append(h('span', 'wr-sub', '읽기 전용입니다. 글은 끌어서 복사할 수 있습니다.'), h('span', 'grow'), btn('wr-btn', '닫기', () => dlg.close()));
    const draw = () => {
      const r = got[cur];
      const vis = WR.openMode ? getVisibleSectionKeySet() : null;
      const list = r.sections.filter((s) => !vis || vis.has(s.key));
      const s = list.find((x) => x.key === sec) || list[0];
      sel.replaceChildren(...list.map((x) => { const o = h('option', '', x.name); o.value = x.key; return o; }));
      sel.hidden = !list.length;
      out.replaceChildren();
      body.scrollTop = 0;
      if (!s) { out.append(h('p', 'wr-sub', '이 주차에 볼 수 있는 구역이 없습니다.')); return; }
      sel.value = s.key;
      const rg = weekRanges(r.week);
      const info = [s.progressPct != null ? `공정률 ${s.progressPct}%` : '', s.written ? '' : '이 주차에는 작성하지 않아 그 전 주차의 내용이 남아 있습니다.'].filter(Boolean);
      if (info.length) out.append(h('p', 'wr-sub', info.join(' · ')));
      const add = (lb, a, p) => {
        const g = h('div', 'wr-cmpgrid');
        [[`금주 실적 ${rg.act}`, a], [`차주 계획 ${rg.plan}`, p]].forEach(([t, x]) => { const c = h('div'); c.append(h('b', '', lb + t), numbered(x)); g.append(c); });
        out.append(g);
      };
      const bl = ((schemaFor(s.key) || {}).blocks || []).filter(() => s.blocks);
      if (bl.length) bl.forEach((b) => add(`${b.label} · `, (s.blocks[b.key] || {}).actual, (s.blocks[b.key] || {}).plan));
      else add('', s.actualText, s.planText);
    };
    const show = async () => {
      const me = ++seq;
      const wk = cur;
      bs.forEach(([w, b]) => { b.classList.toggle('on', w === wk); b.setAttribute('aria-pressed', String(w === wk)); });
      if (got[wk]) { draw(); return; }
      sel.hidden = true;
      out.replaceChildren(h('p', 'wr-sub', '불러오는 중입니다.'));
      try {
        const r = WR.openMode ? await publicApi('wr_public_history', { weekStart: wk }) : await api('wr_history', { weekStart: wk, baseWeek: base }, { flow: '지난 보고 보기', bg: true });
        got[wk] = r;
        if (me === seq) draw();
      } catch (e) {
        if (me !== seq) return;
        const net = errKind(e) === 'net';
        out.replaceChildren(h('p', '', net || e.code !== 'NOT_FOUND' ? `지난 보고를 불러오지 못했습니다. ${net ? '인터넷 연결을 확인한 뒤' : '잠시 뒤'} 다시 눌러 주세요.` : '작성 주차가 바뀌어 이 주차는 볼 수 없습니다. 새로 고침해 주세요.'), btn('wr-btn', '다시 불러오기', show));
      }
    };
    dlg.addEventListener('click', (ev) => { if (ev.target === dlg) dlg.close(); });
    dlg.addEventListener('close', () => dlg.remove());
    dlg.showModal();
    show();
  }
  /** '2027-01-08 14:32' -> 1/8 14:32 (오늘이면 시각만) */
  function fmtStamp(ts, short) {
    const m = String(ts || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/);
    if (!m) return '';
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    if (short && `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` === `${m[1]}-${m[2]}-${m[3]}`) return m[4];
    return `${Number(m[2])}/${Number(m[3])} ${m[4]}`;
  }
  function fmtMs(ms) {
    const d = new Date(ms);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  function fmtDue(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return '';
    const [y, m, d] = iso.split('-').map(Number);
    return `${m}/${d} (${'일월화수목금토'[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}) 17:00`;
  }
  function weekRanges(rep) {
    const wEnd = rep.weekEnd || addDays(rep.weekStart, 4);
    return { act: fmtMdRange(rep.weekStart, wEnd), plan: fmtMdRange(addDays(rep.weekStart, 7), addDays(wEnd, 7)) };
  }
  /** 관리자가 켠 표시 구역 (링크의 scope 와 무관) */
  function configuredKeySet() {
    const all = WR.sections.map((s) => s.key);
    const v = ((WR.portalConfig && WR.portalConfig.visibleSections) || []).filter((k) => all.includes(k));
    return new Set(v.length ? v : all);
  }
  function countStates(secs) {
    const c = { none: 0, wip: 0, done: 0 };
    secs.filter(isCounted).forEach((s) => { c[srvState(s)]++; });
    return c;
  }
  const isPhone = () => window.innerWidth <= 900;

  /* ==================== 엑셀 받기 (받기 전 구역 상태 확인) ==================== */
  function xlsxInfo(secs) {
    const conf = configuredKeySet();
    const shown = secs.filter((s) => conf.has(s.key) && isCounted(s));
    const names = (arr) => arr.map((s) => s.name);
    return {
      none: names(shown.filter((s) => srvState(s) === 'none')),
      wip: shown.filter((s) => srvState(s) === 'wip' && leftParts(s.key, snapOf(s)).length).map((s) => `${s.name} (${leftParts(s.key, snapOf(s)).map((x) => x.label).join(', ')})`),
      over: secs.map((s) => ({ s, o: overOf(s.key, snapOf(s)) })).filter((x) => x.o.length)
        .map((x) => `${x.s.name} (${x.o.map((o) => `${o.label} ${o.n - o.max}줄`).join(', ')})`),
      hidden: names(secs.filter((s) => !conf.has(s.key) && srvState(s) !== 'done')),
      local: names(secs.filter((s) => WR.dirtyMap[s.key])),
      total: shown.length,
    };
  }
  /** convert: [변환하기]. 남은 파트가 없어도 한 번 보여 준다. 답: 받을까 */
  function confirmXlsx(info, rep, convert) {
    return new Promise((resolve) => {
      const { dlg, body, ft } = openDialog('wr-xlschk', `${convert ? '변환하기' : '엑셀 받기 전 확인'}${rep ? ` (${weekRanges(rep).act})` : ''}`);
      const rest = info.none.length || info.wip.length || info.over.length;
      if (convert) body.append(h('div', '', `${rest ? '아직 확인하지 않은 파트가 있습니다.' : '모든 파트를 확인했습니다.'} 지금까지 저장된 내용으로 정본 양식 엑셀을 받습니다. 받은 뒤에도 작성은 계속할 수 있고, 내용이 바뀌면 [변환하기]를 다시 눌러 새로 받으시면 됩니다.`));
      else body.append(h('div', '', '아직 확인이 끝나지 않은 내용이 엑셀에 들어갑니다.'));
      const row = (st, title, arr, note) => {
        if (!arr.length) return;
        const r = h('div', 'wr-xlsrow s-' + st);
        const t = h('div', 'wr-xlsrow-t');
        t.append(ico(STATE_ICON[st]), h('b', '', `${title} ${arr.length}곳`), h('span', '', note));
        r.append(t, h('div', 'wr-xlsrow-n', arr.join(', ')));
        body.append(r);
      };
      row('none', '미작성', info.none, '전주 내용이 그대로 들어가고 회색으로 표시됩니다.');
      row('wip', '파트가 남은 구역', info.wip, '남은 파트는 전주 내용이 들어가고 회색으로 표시됩니다.');
      row('over', '줄 수 초과', info.over, '넘친 줄이 마지막 칸에 합쳐집니다.');
      row('wip', '이 화면에서 고치는 중', info.local, '아직 저장되지 않은 수정은 빠질 수 있습니다.');
      row('none', '숨긴 구역', info.hidden, '작성 화면에 없는 구역이며 지금 서버 내용이 들어갑니다.');
      let ok = false;
      ft.append(btn('', '취소', () => dlg.close()), btn('primary', convert ? '엑셀 받기' : '그대로 받기', () => { ok = true; dlg.close(); }));
      dlg.addEventListener('close', () => { dlg.remove(); resolve(ok); });
      dlg.showModal();
    });
  }
  /** convert: [변환하기]. 남은 파트를 보여 주고 엑셀을 받는다. 주차를 마감하지 않으므로 그 뒤에도 고치고 다시 받을 수 있다 */
  async function requestXlsx(convert) {
    if (WR.xlsBusy || !WR.report) return;
    WR.xlsBusy = true;
    refreshXlsBtn();
    try {
      await flushAll(5000);
      // 화면을 연 뒤에 다른 구역이 저장했을 수 있어 지금 상태로 확인한다
      let secs = WR.sections;
      let rep = WR.report;
      try {
        const g = WR.openMode ? await publicApi('wr_public_get', {}) : await api('wr_get', { weekStart: WR.curWeek }, { flow: '엑셀 받기 전 확인', bg: true });
        if (g && g.report && Array.isArray(g.sections)) { secs = g.sections; rep = g.report; }
      } catch (_) { /* 이 화면의 상태로 확인한다 */ }
      const info = xlsxInfo(secs);
      const ask = convert || info.none.length || info.wip.length || info.over.length || info.local.length || info.hidden.length ? await confirmXlsx(info, rep, convert) : true;
      if (!ask) return;
      const r = WR.openMode ? await publicApi('wr_public_export_xlsx', {}) : await api('wr_export_xlsx', { weekStart: WR.curWeek }, { flow: '주간보고 엑셀 생성' });
      b64Download(r.dataB64, r.fileName, r.mime);
      const lost = Array.isArray(r.photoWarnings) ? r.photoWarnings : [];
      if (lost.length) {
        const names = [...new Set(lost.map((w) => `${w.sectionName || w.sectionKey} ${(Number(w.slot) || 0) + 1}번`))].join(', ');
        notifyMsg(`엑셀은 받았지만 사진 ${lost.length}장을 불러오지 못했습니다 (${names}). 전주 사진이나 빈칸으로 들어갔을 수 있으니 확인해 주세요.`, true);
      } else notifyMsg(`엑셀을 받았습니다: ${r.fileName}`);
    } catch (e) {
      notifyMsg(`엑셀을 만들지 못했습니다. ${errKind(e) === 'net' ? '인터넷 연결을 확인한 뒤 다시 눌러 주세요.' : '잠시 뒤 다시 눌러 주세요.'}`, true);
    } finally {
      WR.xlsBusy = false;
      refreshXlsBtn();
    }
  }
  function refreshXlsBtn() {
    document.querySelectorAll('.wr-xlsbtn').forEach((b) => {
      b.disabled = !!WR.xlsBusy || !WR.report;
      b.lastChild.textContent = WR.xlsBusy ? '엑셀 만드는 중' : b.dataset.label;
    });
  }
  function xlsBtn(cls, label, convert) {
    const b = btn(cls + ' wr-xlsbtn', label, () => requestXlsx(convert));
    b.dataset.label = label;
    b.title = convert ? '남은 파트를 확인한 뒤 정본 8시트 양식(.xlsx)으로 받습니다. 받은 뒤에도 작성은 계속할 수 있습니다.' : `${xlsWord()} 받습니다. 메모는 들어가지 않습니다.`;
    b.disabled = !!WR.xlsBusy || !WR.report;
    if (WR.xlsBusy) b.lastChild.textContent = '엑셀 만드는 중';
    return b;
  }

  /* ==================== 두 내용 비교하고 고르기 ==================== */
  /** 겹친 값 한쪽을 보여 준다. 사진은 그림으로 */
  function pickView(key, x, snap) {
    if (x.kind === 'photo') {
      const p = snap ? ((snap.photos || [])[x.k] || {}) : x.mine || {};
      const w = h('div', 'wr-pickph');
      if (p.driveFileId) loadSlotThumb(w, p, key, Number((((schemaFor(key) || {}).photoSlots || [])[x.k] || {}).slot ?? x.k));
      else w.textContent = '전주 사진';
      return w;
    }
    const v = snap ? pickVal(snap, x) : pickMine(x);
    if (x.kind === 'kpi') return h('div', 'wr-pickv', x.k in KPI_TEXT ? v || '(비어 있음)' : Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 2 }));
    if (x.kind === 'saf') return h('div', 'wr-pickv', v === '' ? '(없음)' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }));
    return h('div', 'wr-pickv', x.kind === 'cap' ? v || '(설명 없음)' : v === '' ? '(없음)' : `${Number(v)}${/Pct$/.test(x.k) ? '%' : '일'}`);
  }
  function openCompareModal(key) {
    const sec = liveSec(key);
    const list = WR.picks[key];
    if (!list || !sec) return;
    captureCurrent();
    const { dlg, body, ft } = openDialog('wr-cmpdlg', `비교하고 고르기 : ${sec.name}`, 'wr-xlsdlg wr-pickdlg');
    const snap = currentSnap(key);
    const hasNum = list.some((x) => x.kind === 'kpi');
    const grid = h('div', 'wr-pickgrid');
    grid.append(h('span'), h('b', '', '내가 쓴 값'), h('b', '', '먼저 저장된 값'));
    list.forEach((x) => grid.append(h('div', 'wr-pickl', x.label), pickView(key, x, null), pickView(key, x, snap)));
    body.append(grid, h('div', 'wr-sub', '하나만 남길 수 있는 값만 고릅니다. 글은 두 분 내용을 이미 합쳐 저장하고 있습니다. ' + (hasNum ? '숫자표는 내가 쓴 값을 고른 뒤 [저장하기]를 눌러야 바뀝니다.' : '고른 뒤에도 [저장하기]를 누르기 전에는 되돌릴 수 있습니다.')));
    const done = (mine) => {
      dlg.close();
      if (WR.picks[key] !== list) return; // 그사이 값이 같아졌거나 직접 고쳤다
      applyPicks(key, list, mine);
      notifyMsg(mine ? (hasNum ? '내가 쓴 값으로 바꿨습니다. 숫자표는 [저장하기]를 눌러야 저장됩니다.' : '내가 쓴 값으로 바꿔 저장합니다.') : '먼저 저장된 값을 그대로 둡니다.');
    };
    ft.append(btn('', '나중에', () => dlg.close()), btn('', '먼저 저장된 값 쓰기', () => done(false)), btn('primary', hasNum ? '내가 쓴 값 쓰기' : '내가 쓴 값으로 저장', () => done(true)));
    dlg.showModal();
  }

  /* ==================== 이 기기에 남은 글 ==================== */
  /** 숫자표 · 공정률 · 사진 설명 가운데 서버와 다른 값 (남은 글 창에서 보여 주고 복사한다) */
  function extraText(r) {
    const sec = r.week === reportWeek() ? liveSec(r.sec) : null;
    const srv = sec ? snapOf(sec) : null;
    const out = [];
    const kpi = sec ? pruneKpi(r.snap.kpi) : r.snap.kpi || {};
    Object.keys(kpi).forEach((p) => out.push(`${kpiLabel(p)}: ${kpi[p]}`));
    const P = { elapsedDays: '경과일', totalDays: '총 공사일', elapsedPct: '경과율', progressPct: '실적 공정률', planElapsedPct: '차주 경과율', planProgressPct: '차주 공정률' };
    Object.keys(r.snap.prog || {}).forEach((k) => { if (r.snap.prog[k] !== '' && (!srv || !srv.prog || srv.prog[k] !== r.snap.prog[k])) out.push(`${P[k] || k}: ${r.snap.prog[k]}`); });
    Object.keys(r.snap.saf || {}).forEach((k) => { if (r.snap.saf[k] !== '' && srv && srv.saf && srv.saf[k] !== r.snap.saf[k]) out.push(`${safLabel(r.sec, k)}: ${r.snap.saf[k]}`); });
    (r.snap.photos || []).forEach((p, i) => { const q = srv && srv.photos && srv.photos[i]; if (p.caption && (!q || q.caption !== p.caption)) out.push(`사진 ${i + 1} 설명: ${p.caption}`); });
    return out.length ? `\n\n[숫자 · 사진 설명]\n${out.join('\n')}` : '';
  }
  function openLeftoverModal(key) {
    const sec = liveSec(key);
    const { dlg, body, ft } = openDialog('wr-leftdlg', `이 기기에 남은 글 : ${sec ? sec.name : ''}`);
    const list = leftovers(key);
    body.append(h('div', '', list.length ? '서버에 저장되지 않았거나 고르지 않은 글입니다. 마지막 수정부터 3일이 지나면 이 기기에서 지워집니다.' : '남은 글이 없습니다.'));
    list.forEach((r) => {
      const card = h('div', 'wr-leftcard');
      const hd = h('div', 'wr-leftcard-h');
      const same = r.week === reportWeek();
      hd.append(h('b', '', `${fmtMs(r.at)}에 쓰던 글`), h('span', '', `${same ? '이번 보고' : `${fmtMdRange(r.week, addDays(r.week, 4))} 보고`}${r.note ? ` · ${r.note}` : ''}`), h('span', 'grow'));
      const text = (r.snap.blocks
        ? Object.keys(r.snap.blocks).map((k) => {
          const b = ((schemaFor(r.sec) || {}).blocks || []).find((x) => x.key === k);
          return `[${b ? b.label : k} 금주 실적]\n${r.snap.blocks[k].actual}\n[${b ? b.label : k} 차주 계획]\n${r.snap.blocks[k].plan}`;
        }).join('\n')
        : `[금주 실적]\n${r.snap.actualText}\n\n[차주 계획]\n${r.snap.planText}`) + extraText(r);
      const bCopy = btn('', '글 복사', () => { // 안내 말풍선은 대화상자 뒤에 가려지므로 단추 글자로 알린다
        const say = (m) => { bCopy.lastChild.textContent = m; };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => say('복사했습니다')).catch(() => say('복사 안 됨: 글을 직접 선택해 주세요'));
        else say('복사 안 됨: 글을 직접 선택해 주세요');
      });
      bCopy.setAttribute('aria-live', 'polite');
      hd.append(bCopy);
      if (same && !isLocked()) hd.append(btn('', '이어서 쓰기', () => { dlg.close(); resumeRec(r); }));
      hd.append(btn('danger', '지우기', () => {
        if (!confirm('이 글을 이 기기에서 지울까요? 되돌릴 수 없습니다.')) return;
        recDel(recKey(r));
        card.remove();
        refreshChrome();
      }));
      card.append(hd, h('div', 'wr-prevpre wr-cmppre', text));
      body.append(card);
    });
    ft.append(btn('', '닫기', () => dlg.close()));
    dlg.showModal();
  }

  /* ==================== 상태만 고쳐 그리기 (작성 칸은 건드리지 않는다) ==================== */
  function saveStatus(key) {
    const s = liveSec(key);
    if (!s || isLocked()) return null;
    if (WR.submitting[key]) return ['cloud', '저장 중', ''];
    if (WR.saveErr[key]) return ['warn', localFail ? '저장되지 않음' : '이 기기에만 저장됨', 'bad'];
    if (WR.dirtyMap[key]) {
      if (localTimers[key] || queue[key] || canPush(key)) return ['cloud', '저장 중', ''];
      return ['cloud', '이 기기에 저장됨', ''];
    }
    if (!s.carriedOver && s.status !== '미작성') { const t = fmtStamp(s.updatedAt, true); return ['cloud', `${t ? t + ' ' : ''}저장됨`, '']; }
    return null;
  }
  let chromeWait = false;
  function refreshChrome() {
    if (chromeWait) return;
    chromeWait = true;
    Promise.resolve().then(() => { chromeWait = false; paintChrome(); });
  }
  function paintChrome() {
    if (!EDT || !EDT.root.isConnected) return;
    const key = EDT.key;
    const sec = liveSec(key);
    if (!sec) return;
    const locked = isLocked();
    const over = overOf(key, currentSnap(key));
    const st = locked ? 'locked' : over.length ? 'over' : viewState(sec);
    const dirty = !!WR.dirtyMap[key];

    if (EDT.st !== st) { EDT.st = st; statePill(EDT.pill, st); if (EDT.mobPill) statePill(EDT.mobPill, st); EDT.root.dataset.st = st; }
    const sv = saveStatus(key);
    const svSig = sv ? sv.join('|') : '';
    if (EDT.svSig !== svSig) {
      EDT.svSig = svSig;
      EDT.save.className = 'wr-savest' + (sv && sv[2] ? ' ' + sv[2] : '');
      EDT.save.replaceChildren(...(sv ? [ico(sv[0]), h('span', '', sv[1])] : []));
    }
    // 저장 단추
    const busy = !!WR.submitting[key];
    EDT.bSave.hidden = locked;
    EDT.bSave.disabled = busy;
    EDT.bSave.lastChild.textContent = busy ? '저장 중' : '저장하기';
    if (over.length) EDT.bSave.setAttribute('aria-describedby', 'wr-over-msg'); else EDT.bSave.removeAttribute('aria-describedby');
    const ps = partStates(key, currentSnap(key));
    const left = ps.filter((x) => x.state === 'left');
    EDT.paintParts(ps, locked);
    const sub = locked || over.length ? '' : st === 'free' ? '이슈가 있을 때만 쓰는 구역입니다. 쓸 것이 없으면 그대로 두셔도 됩니다.' : left.length === ps.length ? '전주 내용을 그대로 가져왔습니다. 맡은 파트에서 바뀐 줄만 고치고, 바뀐 것이 없으면 [변동 없음]을 눌러 주세요.'
      : left.length ? '쓰는 동안 자동으로 저장되고, 여러 명이 함께 써도 글이 합쳐집니다.' : '모든 파트를 확인했습니다. 언제든지 다시 고치실 수 있습니다.';
    const subNew = EDT.sub.textContent !== sub || EDT.sub.hidden !== !sub;
    const back = subNew ? holdPlace() : null;
    if (subNew) { EDT.sub.textContent = sub; EDT.sub.hidden = !sub; }

    paintAlerts(key, sec, over, locked, back);
    if (back) back();
    EDT.syncTabs(over);

    // 구역 목록
    let done = 0;
    EDT.nav.forEach((it) => {
      const s = liveSec(it.key);
      if (!s) return;
      if (isCounted(s) && srvState(s) === 'done') done++;
      let v = viewState(s);
      let lb = { none: '미작성', wip: `${leftParts(s.key, currentSnap(s.key)).length}개 남음`, done: '완료', over: '줄 초과', free: '이슈 있을 때' }[v];
      if (locked && isCounted(s)) { v = srvState(s) === 'done' ? 'done' : 'none'; lb = v === 'done' ? '완료' : '미완료'; }
      const sig = v + lb;
      if (it.sig === sig) return;
      it.sig = sig;
      it.el.dataset.st = v;
      it.state.replaceChildren(h('span', 'wr-sst', lb), ico(STATE_ICON[v]));
    });
    EDT.navCnt.replaceChildren(h('b', '', String(done)), document.createTextNode(` / ${EDT.nav.filter(isCounted).length}`));
  }

  /** 위쪽 안내가 생기거나 없어져도 쓰고 있던 칸이 화면에서 움직이지 않게 한다. 돌려준 함수를 바꾼 뒤에 부른다 */
  function holdPlace() {
    const act = document.activeElement;
    if (!act || !EDT.root.contains(act) || EDT.alerts.contains(act)) return () => {};
    const y0 = act.getBoundingClientRect().top;
    return () => {
      const dy = act.getBoundingClientRect().top - y0;
      if (!dy) return;
      const r = document.getElementById('wr-root');
      const before = r.scrollTop;
      r.scrollTop += dy;
      if (r.scrollTop === before) window.scrollBy(0, dy);
    };
  }

  /** 줄 수를 넘긴 칸에서 전주보다 줄이 늘어난 파트. 많이 늘어난 것부터 */
  function grownParts(key, over) {
    const prev = WR.prevSections[key];
    if (!prev) return [];
    const snap = currentSnap(key);
    return over.flatMap((o) => {
      const cnt = (t) => normTxt(t).trimEnd().split('\n').length;
      if (o.block) {
        const was = ((((prev.extra || {}).blocks || {})[o.block]) || {})[o.col] || '';
        const n = o.n - (was.trim() ? cnt(was) : 0);
        return n > 0 ? [{ col: o.col, block: o.block, at: 0, n, label: o.label }] : [];
      }
      const was = new Map(partsOf(prev[o.col + 'Text']).map((x) => [x.key, cnt(x.lines.join('\n'))]));
      return partsOf(snap[o.col + 'Text']).map((x) => ({ col: o.col, block: '', at: x.at, n: cnt(x.lines.join('\n')) - (was.get(x.key) || 0), label: x.key || '맨 앞 글' })).filter((x) => x.n > 0);
    }).sort((a, b) => b.n - a.n);
  }
  function paintAlerts(key, sec, over, locked, held) {
    const box = EDT.alerts;
    const items = [];
    const add = (kind, icon, title, text, btns, id) => items.push({ kind, icon, title, text, btns: btns || [], id });
    const orphan = orphanDraft(key);
    if (locked) {
      add('info', 'check', '취합이 마감되어 읽기만 가능합니다.', WR.openMode ? '고칠 내용이 있으면 취합자에게 마감 해제를 요청해 주세요.' : '고치려면 관리자가 주차 관리의 [마감 해제]를 누른 뒤 고쳐 주세요.');
      if (orphan) add('warn', 'none', `${fmtMs(orphan.at)}에 쓰던 내용이 이 기기에 남아 있습니다.`, '마감 전에 서버에 저장되지 않은 글입니다. 필요하면 복사해 취합자에게 보내 주세요.', [['내용 보기', () => openLeftoverModal(key)]]);
    } else {
      const err = WR.saveErr[key];
      if (over.length) {
        const t = over.map((o) => `${o.label}이 ${o.n - o.max}줄 넘었습니다.`);
        const maxes = [...new Set(over.map((o) => o.max))];
        const grown = grownParts(key, over);
        const btns = [['넘친 줄로 이동', () => EDT.jumpOver(overOf(key, currentSnap(key))[0])]];
        if (grown.length) btns.unshift(['늘어난 파트로 이동', () => { const g = grownParts(key, overOf(key, currentSnap(key)))[0]; if (g) EDT.goTo(g.col, g.block, g.at); }]);
        add('bad', 'warn', t, `${maxes.length === 1 ? `엑셀 칸은 ${maxes[0]}줄입니다. ` : ''}${grown.length ? `전주보다 늘어난 파트: ${nameList(grown.map((g) => `${g.label} +${g.n}줄`), 4)}. ` : ''}맡은 파트의 글을 줄여 주세요. 맨 아래 빨간 줄은 다른 분이 쓴 글일 수 있습니다. 저장은 되지만 작성 완료로 세지 않습니다.`, btns, 'wr-over-msg');
      }
      const mn = openMergeNotes(key);
      if (mn.length) {
        const q = (t) => { const x = t.trim(); return x.length > 20 ? x.slice(0, 20) + '...' : x; };
        const cnt = [...new Set(mn.map((x) => `${x.label} ${x.no}번째 줄 "${q(x.line)}"`))];
        add('warn', 'warn', `같은 줄을 다른 분과 함께 고쳐 두 글을 모두 남겼습니다: ${nameList(cnt, 3)}`, '노란 줄이 내가 쓴 줄입니다. 가까이에 있는 다른 분의 줄과 견주어 필요 없는 쪽을 지워 주세요.', [['확인했습니다', () => { delete WR.mergeNote[key]; refreshChrome(); }]]);
      }
      const pk = WR.picks[key];
      if (pk) add('warn', 'warn', `다른 분과 같은 값을 함께 고쳤습니다: ${pickNames(pk)}`, `지금은 먼저 저장된 값이 들어 있습니다. 글은 모두 저장하고 있으니 값만 골라 주세요.${pk.every((x) => x.kind === 'prog') ? ` (${pk.map((x) => `${x.label} 내 값 ${Number(pickMine(x))}, 저장된 값 ${Number(pickVal(currentSnap(key), x))}`).join(' / ')})` : ''}`, [['비교하고 고르기', () => openCompareModal(key), 'wr-cmpbtn']]);
      const pu = WR.pickUndo[key];
      if (pu && !pk) add('info', 'none', `고르지 않은 값이 남아 있습니다: ${pickNames(pu)}`, '', [['되돌리기', () => { applyPicks(key, WR.pickUndo[key], true); notifyMsg('고르지 않았던 값으로 바꿨습니다.'); }]]);
      if (WR.weekMoved && !err) add('info', 'warn', '작성 주차가 바뀌었습니다.', '이 화면은 지난 주차입니다. 새로 고치면 지금 주차가 열립니다.', [['새로 고침', () => loadOpenPortal()]]);
      if (err) {
        const [t, d] = errText(err);
        const retry = err.kind === 'locked' ? [err.submit ? ['다시 저장', () => saveSection(key)] : ['다시 저장', () => { delete WR.saveErr[key]; pushDraft(key); refreshChrome(); }]] : !err.submit && canPush(key) ? [['다시 저장', () => { retryCnt[key] = 0; pushDraft(key); }]] : err.kind === 'week' ? [['새로 고침', () => loadOpenPortal()]] : [];
        add('bad', 'warn', t, d, retry);
      }
      if (orphan) add('warn', 'none', `${fmtMs(orphan.at)}에 쓰던 내용`, '지난번에 저장하지 못했거나 다른 창에서 쓰고 있는 내용이 이 기기에 있습니다.', [
        ['이어서 쓰기', () => resumeRec(orphan)],
        ['버리기', () => { if (confirm('이 기기에 남은 내용을 버릴까요? 되돌릴 수 없습니다.')) { recDel(recKey(orphan)); refreshChrome(); } }],
      ]);
      if (WR.undo[key]) add('info', 'bring', '금주 실적을 전주 계획으로 바꿨습니다.', '', [['되돌리기', () => EDT.undoBring()]]);
      if (WR.partUndo[key]) add('info', 'bring', `${WR.partUndo[key].label} 파트만 예전 내용으로 되돌렸습니다.`, '', [['되돌리기 취소', () => undoPart(key)]]);
      const alt = altRec(key);
      if (alt) add('info', 'none', `고르지 않은 내용이 이 기기에 있습니다${alt.note ? ` (${alt.note})` : ''}.`, '', [['되돌리기', () => swapAlt(key)], ['보기', () => openLeftoverModal(key)]]);
    }
    EDT.paintBoth(locked ? [] : WR.mergeNote[key] || []);
    const todo = items.filter((x) => x.kind === 'bad' || x.kind === 'warn').length;
    EDT.chip.dataset.n = String(todo);
    EDT.chip.lastChild.textContent = `확인할 것 ${todo}건`;
    const sig = JSON.stringify(items.map((x) => [x.kind, x.title, x.text, x.btns.map((b) => b[0])]));
    if (EDT.alSig === sig) return;
    EDT.alSig = sig;
    const back = held || holdPlace();
    box.replaceChildren(...items.map((x) => {
      const a = h('div', 'wr-alert k-' + x.kind);
      if (x.kind === 'bad') a.setAttribute('role', 'alert');
      const t = h('div', 'wr-alert-t');
      if (x.id) t.id = x.id;
      [].concat(x.title).forEach((s) => t.append(h('b', '', s)));
      if (x.text) t.append(h('span', '', x.text));
      a.append(ico(x.icon), t);
      x.btns.forEach(([lb, fn, id]) => { const b = btn('', lb, fn); if (id) b.id = id; a.append(b); });
      return a;
    }));
    if (!held) back();
  }

  /* ==================== 펼침 단추 (더보기 · 주차 관리) ==================== */
  function menuBtn(cls, label, itemsOf) {
    const box = h('div', 'wr-menu');
    const b = btn('wr-menu-b ' + cls, label, null);
    b.append(ico('down'));
    b.setAttribute('aria-haspopup', 'true');
    b.setAttribute('aria-expanded', 'false');
    let pop = null;
    const close = (focus) => {
      if (!pop) return;
      pop.remove(); pop = null;
      b.setAttribute('aria-expanded', 'false');
      document.removeEventListener('mousedown', onDown, true);
      if (focus) b.focus();
    };
    const onDown = (ev) => { if (!box.contains(ev.target)) close(); };
    b.onclick = () => {
      if (pop) { close(); return; }
      pop = h('div', 'wr-menu-pop');
      itemsOf().filter(Boolean).forEach(([lb, fn, o]) => {
        const it = btn('wr-menu-i' + (o && o.cls ? ' ' + o.cls : ''), lb, () => { close(); fn(); });
        if (o && o.disabled) it.disabled = true;
        if (o && o.title) it.title = o.title;
        pop.append(it);
      });
      box.append(pop);
      const left = pop.getBoundingClientRect().left; // 좁은 화면에서 왼쪽 밖으로 나가지 않게 민다
      if (left < 8) pop.style.transform = `translateX(${Math.ceil(8 - left)}px)`;
      b.setAttribute('aria-expanded', 'true');
      document.addEventListener('mousedown', onDown, true);
      const f = pop.querySelector('button:not(:disabled)');
      if (f) f.focus({ preventScroll: true });
    };
    box.addEventListener('focusout', (ev) => { if (pop && ev.relatedTarget && !box.contains(ev.relatedTarget)) close(); });
    box.addEventListener('keydown', (ev) => {
      if (!pop) return;
      if (ev.key === 'Escape') { ev.stopPropagation(); close(true); }
      else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        const l = [...pop.querySelectorAll('button:not(:disabled)')];
        const i = l.indexOf(document.activeElement);
        const n = l[(i + (ev.key === 'ArrowDown' ? 1 : l.length - 1) + l.length) % l.length];
        if (n) n.focus();
      }
    });
    box.append(b);
    return box;
  }

  /* ==================== Main Render ==================== */
  let toastTimer = null;
  function popHasText() {
    const ta = _lpopEl && _lpopEl.querySelector('#wr-lpop-ta');
    return !!(ta && ta.value.trim());
  }
  /** 전체 다시 그리기. 같은 구역이면 쓰던 자리 (칸 · 커서 · 스크롤) 를 되돌린다 */
  function renderWeekly(opts) {
    if (!(opts && opts.keepPop && popHasText())) closeLinePopover();
    hideSelPill();
    const root = document.getElementById('wr-root');
    if (!root) return;
    const viewId = () => (EDT ? 'edit:' + EDT.key + ':' + reportWeek() : '');
    const oldView = viewId();
    const act = document.activeElement;
    const fid = act && root.contains(act) && act.dataset ? act.dataset.fid : '';
    let sel = null;
    if (fid && act.tagName === 'TEXTAREA') sel = [act.selectionStart, act.selectionEnd];
    const top = root.scrollTop;
    const winY = window.scrollY;
    EDT = null;
    root.replaceChildren();

    if (WR.openMode) root.append(renderOpenBar());
    const wrap = h('div', 'wr-wrap');

    if (!WR.openMode) {
      const head = h('div', 'wr-head');
      head.append(h('h2', '', `${brand()} 주간업무보고 취합`));
      const subTabs = h('div', 'tabs wr-subtabs');
      [['report', '주간업무보고'], ['scurve', '공정 S-Curve'], ['agenda', '회의 안건']].forEach(([k, lb]) => {
        const b = h('button', '', lb);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(WR.sub === k));
        b.onclick = () => { leaveEditor(); WR.sub = k; renderWeekly(); };
        subTabs.append(b);
      });
      if (!isOrg()) head.append(subTabs);
      wrap.append(head);
    }

    if (WR.loading) wrap.append(h('div', 'dbox note', '주간업무보고를 불러오는 중입니다.'));
    else if (WR.openMode || WR.sub === 'report') renderReportTab(wrap);
    else if (WR.sub === 'scurve') renderScurveTab(wrap);
    else renderAgendaTab(wrap);
    root.append(wrap);

    if (EDT) {
      EDT.ready();
      paintAiCard();
      paintChrome();
    }
    if (oldView && viewId() === oldView) {
      const el = fid ? [...root.querySelectorAll('[data-fid]')].find((x) => x.dataset.fid === fid) : null;
      if (el && !el.disabled) {
        el.focus({ preventScroll: true });
        if (sel) { try { el.setSelectionRange(sel[0], sel[1]); } catch (_) {} }
      }
      root.scrollTop = top;
      if (window.scrollY !== winY) window.scrollTo(0, winY);
    }
  }

  function renderOpenBar() {
    const ob = h('header', 'wr-open-bar');
    ob.append(h('h1', '', `${brand()} 주간업무보고`));
    if (WR.report) {
      const rg = weekRanges(WR.report);
      const mk = (cls, lb, v) => { const s = h('span', cls, lb + ' '); s.append(h('b', '', v)); return s; };
      ob.append(mk('wr-rng', '금주 실적', rg.act), mk('wr-rng', '차주 계획', rg.plan));
      if (WR.scope === 'cm') ob.append(h('span', 'wr-scopetag', 'CM · 현장 전용'));
      else if (WR.scope === 'all') ob.append(h('span', 'wr-scopetag all', `전체 ${WR.sections.length}곳`));
      ob.append(h('span', 'grow'));
      if (isLocked()) ob.append(h('span', 'wr-lktag locked', '취합 마감 (읽기 전용)'));
      else if (fmtDue(WR.dueDate)) ob.append(mk('wr-due', '작성 마감', fmtDue(WR.dueDate)));
    }
    const toast = h('span', 'wr-toast' + (WR.toastBad ? ' bad' : ''), WR.toastMsg || '');
    toast.id = 'wr-open-toast';
    toast.setAttribute('role', 'status');
    toast.hidden = !WR.toastMsg;
    toast.title = '누르면 닫힙니다';
    toast.onmousedown = (ev) => { ev.preventDefault(); ev.stopPropagation(); }; // 쓰던 칸과 메모 말풍선은 그대로 둔다
    toast.onclick = () => { WR.toastMsg = ''; toast.hidden = true; };
    ob.append(toast);
    return ob;
  }

  /** 작성 칸을 떠날 때: 이 기기에 적고 서버에 임시 저장을 보낸다 */
  function leaveEditor() {
    captureCurrent();
    const key = EDT && EDT.key;
    if (key && WR.dirtyMap[key]) { writeLocal(key); pushDraft(key); }
  }
  function openSection(key) {
    leaveEditor();
    const changed = key !== WR.selKey;
    WR.selKey = key;
    WR.boardView = 'edit';
    if (changed) WR.noteComposerOpen = false;
    renderWeekly();
    const r = document.getElementById('wr-root');
    if (r) r.scrollTop = 0;
    window.scrollTo(0, 0);
  }

  function weekSelect() {
    const wSel = h('select', 'wr-wksel');
    wSel.setAttribute('aria-label', '보고 주차 선택');
    if (!WR.weeks.length) {
      const o = h('option', '', '등록된 주차 없음'); o.value = ''; wSel.append(o);
    }
    WR.weeks.forEach((w) => {
      const o = h('option', '', `${fmtMdRange(w.weekStart, w.weekEnd)}${w.openActive ? ' (작성 중인 주차)' : ''}${w.isLocked ? ' (마감)' : ''}`);
      o.value = w.weekStart;
      wSel.append(o);
    });
    wSel.value = WR.curWeek;
    wSel.onchange = () => { if (wSel.value) loadWeeklyDetail(wSel.value); };
    return wSel;
  }

  function portalLink(search) {
    const u = new URL(location.href);
    u.search = search || (isOrg() ? orgLink(orgKey()) : '?wr=weekly');
    u.hash = '';
    return u.toString();
  }
  function copyOut(text, okMsg) {
    if (typeof copyText === 'function') copyText(text, okMsg);
    else navigator.clipboard.writeText(text).then(() => notifyMsg(okMsg)).catch(() => notifyMsg('복사하지 못했습니다.', true));
  }
  /** 남은 구역 알림 문구: 미작성과 작성 중을 나누고, 분모는 표시 구역 수 */
  function nudgeText() {
    const conf = configuredKeySet();
    const shown = WR.sections.filter((s) => conf.has(s.key) && isCounted(s));
    const c = countStates(shown);
    const rg = weekRanges(WR.report);
    const list = (st) => shown.filter((s) => srvState(s) === st).map((s) => {
      const snap = snapOf(s);
      const ps = partStates(s.key, snap);
      const what = [ps.some((x) => x.state !== 'left') ? ps.filter((x) => x.state === 'left').map((x) => x.label).join(', ') : '', overOf(s.key, snap).length ? '줄 수 초과' : ''].filter(Boolean);
      return `- ${s.name}${st === 'wip' && what.length ? `: ${what.join(', ')}` : ''}`;
    });
    const out = [
      `[${brand()} 주간업무보고 작성 요청]`,
      `대상 주차: 실적 ${rg.act} / 계획 ${rg.plan}`,
    ];
    if (WR.report.openActive && fmtDue(WR.dueDate)) out.push(`작성 마감: ${fmtDue(WR.dueDate)}`);
    out.push(`진행 현황: ${c.done}/${shown.length} 완료 (작성 중 ${c.wip}곳, 미작성 ${c.none}곳)`);
    if (c.none) out.push('', '미작성 구역:', ...list('none'));
    if (c.wip) out.push('', '남은 파트:', ...list('wip'));
    out.push('', '작성 링크 (로그인 불필요):', portalLink(), '* 맡은 파트에서 바뀐 줄만 고치고 [저장하기]를 눌러 주세요. 바뀐 것이 없으면 그 파트의 [변동 없음]을 눌러 주세요. 질문과 의견은 메모로 남겨 주세요.');
    return out.join('\n');
  }
  async function setWeekFlags(flags, okMsg) {
    try {
      await flushAll();
      await api('wr_set_week_flags', Object.assign({ weekStart: WR.curWeek }, flags), { flow: '주차 설정' });
      notifyMsg(okMsg);
      await loadWeeklyList(WR.curWeek);
    } catch (e) { notifyMsg((e && e.message) || '바꾸지 못했습니다. 잠시 뒤 다시 눌러 주세요.', true); }
  }
  function weekMenuItems() {
    const conf = configuredKeySet();
    const left = WR.sections.filter((s) => conf.has(s.key) && isCounted(s) && srvState(s) !== 'done').length;
    const has = !!(WR.report && WR.sections.length);
    return [
      has && [left ? `알림 문구 복사 (남은 ${left}곳)` : '알림 문구 복사 (모두 작성함)', () => copyOut(nudgeText(), `남은 ${left}곳의 알림 문구를 복사했습니다. Zalo 방에 붙여 넣어 주세요.`), { disabled: !left || isLocked() }],
      WR.isAdmin && has && [`표시 구역 설정 (${conf.size}/${WR.sections.filter((s) => !ORG_SECS.has(s.key)).length})`, () => openPortalConfigModal(), { title: '작성 링크에 보일 부서와 현장을 켜고 끕니다.' }],
      WR.isAdmin && ['새 주차 만들기', () => openCreateWeekModal()],
      WR.isAdmin && has && !WR.report.openActive && ['작성 주차로 지정', () => setWeekFlags({ openActive: true, isLocked: false }, `${fmtMdRange(WR.curWeek, WR.report.weekEnd)} 을 작성 주차로 지정했습니다.`)],
      WR.isAdmin && has && isLocked() && ['마감 해제', () => setWeekFlags({ isLocked: false }, '마감을 해제했습니다.')], // 작성 중인 주차는 잠그지 않는다: 엑셀을 받은 뒤에도 고칠 수 있어야 한다
      ['새로 고침', () => loadWeeklyList(WR.curWeek)],
    ];
  }

  /* ==================== 주간업무보고 탭 ==================== */
  function renderReportTab(wrap) {
    const table = !WR.openMode && WR.boardView !== 'edit';
    if (!WR.openMode) {
      const bar = h('div', 'wr-bar');
      if (table) {
        const lb = h('label', 'wr-wklb');
        lb.append(h('span', '', '보고 주차'), weekSelect());
        bar.append(lb);
        if (lastSyncAt) bar.append(h('span', 'wr-sub', `${fmtMs(lastSyncAt)} 기준`));
        bar.append(
          h('span', 'grow'),
          btn('wr-btn', '작성 링크 복사', () => copyOut(portalLink(), '작성 링크를 복사했습니다. Zalo 방에 붙여 넣어 주세요.')),
          menuBtn('wr-btn plain', '주차 관리', weekMenuItems),
          WR.isAdmin && WR.report && WR.report.openActive && !isLocked() ? xlsBtn('primary wr-btn', '변환하기', true) : xlsBtn('primary wr-btn', '엑셀 받기')
        );
      } else {
        bar.append(btn('wr-btn', '전체 현황으로', () => { leaveEditor(); WR.boardView = 'table'; renderWeekly(); }), weekSelect());
      }
      wrap.append(bar);
    }
    if (!WR.report || !WR.sections.length) {
      const em = h('div', 'dbox wr-empty');
      if (WR.loadFail) em.append(h('b', '', '주간업무보고를 불러오지 못했습니다.'), h('div', '', '인터넷 연결을 확인한 뒤 다시 눌러 주세요.'), btn('wr-btn', '다시 불러오기', () => (WR.openMode ? loadOpenPortal() : loadWeeklyList(WR.curWeek))));
      else em.append(h('b', '', '지금 열려 있는 주간업무보고가 없습니다.'), h('div', '', WR.openMode || !WR.isAdmin ? '취합자가 새 주차를 만들면 바로 쓰실 수 있습니다.' : '주차 관리의 [새 주차 만들기]를 눌러 주세요.'));
      wrap.append(em);
      return;
    }
    if (table) renderOverview(wrap);
    else renderEditor(wrap);
  }

  /* ==================== 취합 화면: 전체 현황 표 ==================== */
  function renderOverview(wrap) {
    const conf = configuredKeySet();
    const shown = WR.sections.filter((s) => conf.has(s.key));
    const hidden = WR.sections.filter((s) => !conf.has(s.key));
    const c = countStates(shown);
    const locked = isLocked();
    const grid = h('div', 'wr-ov');
    const main = h('div', 'wr-ov-main');
    const side = h('div', 'wr-ov-side');

    const sum = h('div', 'dbox wr-ovsum');
    [['done', c.done], ['wip', c.wip], ['none', c.none]].forEach(([st, n]) => {
      const d = h('div', 'wr-ovn s-' + st);
      const t = h('div', 'wr-ovn-t'); t.append(ico(STATE_ICON[st]), h('span', '', STATE_LABEL[st]));
      const v = h('div', 'wr-ovn-v'); v.append(h('b', '', String(n)), document.createTextNode('곳'));
      d.append(t, v); sum.append(d);
    });
    const tx = h('div', 'wr-ovtx');
    const next = (WR.zaloToday || []).find((z) => z.state === 'scheduled');
    const left = c.none + c.wip;
    const hid = xlsxInfo(WR.sections).hidden.length;
    if (!left) tx.append(h('b', '', hid ? '표시한 구역은 모두 작성했습니다.' : '모든 구역을 작성했습니다.'), h('span', '', hid ? `숨긴 구역 ${hid}곳은 아직 남은 파트가 있습니다.` : locked ? '엑셀을 받으시면 됩니다.' : '[변환하기]를 누르시면 마감하고 엑셀을 받습니다.'));
    else {
      tx.append(h('b', '', c.none ? `아직 시작하지 않은 곳: ${shown.filter((s) => srvState(s) === 'none').map((s) => s.name).join(', ')}` : '모두 쓰기 시작했습니다.'));
      tx.append(h('span', '', locked ? '취합이 마감된 주차입니다.' : next && WR.report.openActive ? `작성 중인 곳까지 남은 ${left}곳은 ${next.time} 알림에 들어갈 예정입니다.` : '남은 구역에는 주차 관리의 [알림 문구 복사]로 알릴 수 있습니다.'));
    }
    sum.append(tx);
    main.append(sum);

    const tbl = h('table', 'wr-ovt');
    const thr = h('tr');
    ['구역', '상태', '남은 파트', '마지막 저장', '엑셀 줄 수', '메모', '보기'].forEach((t) => { const th = h('th', '', t); th.scope = 'col'; thr.append(th); });
    const thd = h('thead'); thd.append(thr);
    const tb = h('tbody');
    const order = { none: 0, wip: 1, done: 2, free: 3 };
    const sorted = shown.slice().sort((a, b) => order[srvState(a)] - order[srvState(b)]);
    sorted.concat(hidden).forEach((s) => {
      const st = srvState(s);
      const sc = schemaFor(s.key) || {};
      const tr = h('tr', conf.has(s.key) ? '' : 'hid');
      const td = (lb, ...els) => { const d = h('td'); d.dataset.lb = lb; d.append(...els); tr.append(d); return d; };
      const nm = td('구역', h('b', '', s.name), h('span', 'wr-ovg', sc.group || ''));
      if (!conf.has(s.key)) { const t = h('span', 'wr-hidtag', ORG_SECS.has(s.key) ? '따로 운영' : '숨김'); t.title = hideWhy(s.key); nm.append(t); }
      const stTd = td('상태', statePill(h('span'), st));
      if (WR.dirtyMap[s.key]) stTd.append(h('span', 'wr-ovg', '이 화면에서 고치는 중'));
      const ps = partStates(s.key, snapOf(s));
      const lf = ps.filter((x) => x.state === 'left');
      td('남은 파트', !isCounted(s) ? h('span', 'wr-ovm', '세지 않음') : !lf.length ? h('span', 'wr-ovm', '없음') : lf.length === ps.length ? h('span', 'wr-ovm', ps.length > 1 ? `전체 ${ps.length}개` : '전체') : h('span', 'wr-ovleft', lf.map((x) => x.label).join(', ')));
      td('마지막 저장', s.carriedOver || s.status === '미작성' ? h('span', 'wr-ovm', '없음') : document.createTextNode(fmtStamp(s.updatedAt) || '없음'));
      const over = overOf(s.key, snapOf(s));
      if (over.length) {
        const o = h('span', 'wr-ovbad');
        o.append(ico('warn'), h('span', '', over.map((x) => `${x.label} ${x.n - x.max}줄 초과`).join(', ')));
        td('엑셀 줄 수', o);
      } else td('엑셀 줄 수', st === 'none' || st === 'free' ? h('span', 'wr-ovm', '전주 내용') : document.createTextNode(sc.blocks && sc.blocks.length ? '이상 없음 (칸별 확인)' : `이상 없음 (최대 ${sc.maxLines || 20}줄)`));
      const n = WR.notes.filter((x) => x.sectionKey === s.key && !x.resolved).length;
      td('메모', n ? document.createTextNode(`${n}건`) : h('span', 'wr-ovm', '없음'));
      const go = btn('wr-link', '열기', () => openSection(s.key));
      go.setAttribute('aria-label', `${s.name} 열기`);
      td('보기', go);
      tb.append(tr);
    });
    tbl.append(thd, tb);
    const tw = h('div', 'dbox wr-ovtw'); tw.append(tbl);
    main.append(tw);

    if (WR.zaloToday && WR.zaloToday.length) {
      const z = h('section', 'dbox wr-zalo');
      z.append(h('h3', '', '오늘 Zalo 자동 알림'));
      const what = { '09:00': '작성 요청과 링크', '12:00': '작성 현황과 남은 파트', '15:00': '작성 현황과 남은 파트', '17:00': '마지막 남은 파트 안내' };
      const lb = { sent: '보냄', failed: '보내지 못함', scheduled: '예정', dry_run: '시험 모드 (보내지 않음)' };
      WR.zaloToday.forEach((x) => {
        const r = h('div', 'wr-zrow');
        const d = h('div');
        d.append(h('div', '', what[x.time] || '알림'), h('b', 'wr-z-' + (lb[x.state] ? x.state : 'unknown'), lb[x.state] || '확인하지 못함'));
        r.append(h('b', 'wr-ztime', x.time || ''), d);
        z.append(r);
      });
      side.append(z);
    }
    const info = xlsxInfo(WR.sections);
    const xb = h('section', 'dbox wr-xlsnow');
    xb.append(h('h3', '', '지금 엑셀을 받으면'));
    if (info.none.length || info.wip.length) xb.append(h('p', '', [info.none.length ? `미작성 ${info.none.length}곳은 전주 내용으로` : '', info.wip.length ? `파트가 남은 ${info.wip.length}곳은 저장된 내용과 전주 내용으로` : ''].filter(Boolean).join(', ') + ' 들어갑니다.'));
    if (info.over.length) xb.append(h('p', 'bad', `줄이 넘친 곳은 마지막 칸에 합쳐집니다: ${info.over.join(', ')}`));
    if (info.hidden.length) xb.append(h('p', '', `숨긴 구역 ${info.hidden.length}곳은 지금 서버에 있는 내용으로 들어갑니다.`));
    if (WR.sections.some((s) => !overOf(s.key, snapOf(s)).length && leftParts(s.key, snapOf(s)).some((x) => x.key !== PHOTO_PART))) xb.append(h('p', '', '지난주 그대로인 파트는 회색으로 표시됩니다. 고치거나 [변동 없음]을 누른 뒤 다시 받으면 원래 모양으로 나옵니다.'));
    xb.append(h('p', 'wr-ovm', info.none.length || info.wip.length || info.over.length || info.hidden.length ? '모두 작성하면 정본 양식 그대로 완성본을 받습니다.' : '모두 작성했습니다. 정본 양식 그대로 완성본을 받습니다.'));
    side.append(xb);
    grid.append(main, side);
    wrap.append(grid);
  }

  /* ==================== 맞춤법 검사 ==================== */
  function proofPayload(key, snap) {
    const out = { weekStart: reportWeek(), sectionKey: key };
    if (snap.blocks) out.blocks = clone(snap.blocks);
    else { out.actualText = snap.actualText; out.planText = snap.planText; }
    return out;
  }
  async function proofread(key, snap, bg) {
    const r = await wrApi(WR.openMode ? 'wr_public_proofread' : 'wr_proofread', proofPayload(key, snap), { flow: 'AI 맞춤법 검사', bg });
    return { model: r.model || '', summary: r.summary || '', issues: Array.isArray(r.issues) ? r.issues : [], costUsd: Number(r.costUsd || 0), dismissed: false };
  }
  /** 저장 뒤 자동 검사: 화면을 다시 그리지 않고 카드 자리만 채운다 */
  function autoProofread(key, snap, week) {
    proofread(key, snap, true).then((res) => {
      if (reportWeek() !== week || !res.issues.length) return;
      WR.aiResultBySec[key] = res;
      paintAiCard();
      const s = liveSec(key);
      notifyMsg(`[${s ? s.name : ''}] 저장했습니다. 맞춤법 제안이 ${res.issues.length}건 있습니다.`);
    }).catch(() => {});
  }
  async function runProofread(key) {
    if (WR.aiCheckingKey || isLocked()) return;
    captureCurrent();
    const week = reportWeek();
    WR.aiCheckingKey = key;
    refreshAiBtn();
    notifyMsg('AI 맞춤법 검사를 하고 있습니다.');
    try {
      const res = await proofread(key, clone(currentSnap(key)), false);
      if (reportWeek() !== week) return;
      notifyMsg(res.issues.length ? `맞춤법 제안이 ${res.issues.length}건 있습니다.` : '맞춤법 검사를 마쳤습니다. 고칠 곳이 없습니다.');
      openProofreadModal(liveSec(key), res, (picked, submit) => applyIssues(key, picked, submit));
    } catch (e) {
      notifyMsg(`맞춤법 검사를 하지 못했습니다. ${errKind(e) === 'net' ? '인터넷 연결을 확인해 주세요.' : '잠시 뒤 다시 눌러 주세요.'} 쓰던 글은 그대로 있습니다.`, true);
    } finally {
      WR.aiCheckingKey = '';
      refreshAiBtn();
    }
  }
  function refreshAiBtn() {
    document.querySelectorAll('.wr-aichk').forEach((b) => {
      b.disabled = isLocked() || !!WR.aiCheckingKey;
      b.lastChild.textContent = WR.aiCheckingKey ? '맞춤법 검사 중' : 'AI 맞춤법 검사';
    });
  }
  async function applyIssues(key, picked, submitNow) {
    if (!picked || !picked.length || isLocked()) return;
    captureCurrent();
    const snap = clone(currentSnap(key));
    let n = 0;
    picked.forEach((it) => {
      const col = it.col === 'plan' ? 'plan' : 'actual';
      const cell = snap.blocks ? snap.blocks[it.blockKey] : null;
      if (snap.blocks && !cell) return;
      const f = cell ? col : col + 'Text';
      const o = cell || snap;
      const arr = String(o[f] || '').replace(/\r\n/g, '\n').split('\n');
      const want = String(it.original || '').trim();
      let i = Number(it.lineNo) - 1;
      if (!(i >= 0 && i < arr.length && arr[i].trim() === want)) i = arr.findIndex((ln) => ln.trim() === want);
      if (i < 0) return;
      arr[i] = (arr[i].match(/^\s*/) || [''])[0] + String(it.suggested || '').trim();
      o[f] = arr.join('\n');
      n++;
    });
    delete WR.aiResultBySec[key];
    if (!n) { paintAiCard(); notifyMsg('제안한 줄이 이미 바뀌어 반영할 것이 없습니다.'); return; }
    touch(key, snap);
    renderWeekly();
    if (submitNow) await saveSection(key, { skipAutoProofread: true });
    else notifyMsg(`맞춤법 제안 ${n}건을 반영했습니다. 자동으로 저장됩니다.`);
  }
  function paintAiCard() {
    if (!EDT) return;
    const key = EDT.key;
    const box = EDT.aiBox;
    const res = WR.aiResultBySec[key];
    if (!res || res.dismissed || !res.issues.length || isLocked()) { box.replaceChildren(); return; }
    const card = h('div', 'wr-aicard');
    const hd = h('div', 'wr-aicard-h');
    hd.append(ico('spell'), h('b', '', `맞춤법 제안 ${res.issues.length}건`), h('span', '', 'AI가 저장한 내용을 확인했습니다. 반영하지 않으셔도 됩니다.'));
    card.append(hd);
    const picks = res.issues.map((it) => {
      const lb = h('label', 'wr-aicard-i');
      const cb = h('input'); cb.type = 'checkbox'; cb.checked = true;
      const { origFrag, suggFrag } = buildInlineDiffFrags(it.original, it.suggested);
      const o = h('span', 'wr-aio'); o.append(origFrag);
      const s = h('span', 'wr-ais'); s.append(suggFrag);
      const t = h('span', 'wr-aicard-t'); t.append(o, s);
      lb.append(cb, h('span', 'wr-ail', `${it.colLabel || (it.col === 'plan' ? '차주 계획' : '금주 실적')} ${it.lineNo}번째 줄`), t);
      card.append(lb);
      return { cb, it };
    });
    const ft = h('div', 'wr-aicard-f');
    ft.append(
      btn('wr-btn', '반영하고 저장', () => {
        const p = picks.filter((x) => x.cb.checked).map((x) => x.it);
        if (!p.length) { notifyMsg('반영할 항목을 골라 주세요.', true); return; }
        applyIssues(key, p, true);
      }),
      btn('wr-btn plain', '자세히 보기', () => openProofreadModal(liveSec(key), res, (picked, submit) => applyIssues(key, picked, submit))),
      btn('wr-btn plain', '닫기', () => { res.dismissed = true; paintAiCard(); })
    );
    card.append(ft);
    box.replaceChildren(card);
  }

  /* ==================== 작성 화면 ==================== */
  function renderEditor(wrap) {
    const visSet = getVisibleSectionKeySet();
    const confSet = configuredKeySet();
    const displaySections = WR.openMode ? WR.sections.filter((s) => visSet.has(s.key)) : WR.sections;
    const sec = displaySections.find((s) => s.key === WR.selKey) || displaySections[0] || WR.sections[0];
    WR.selKey = sec.key;
    const key = sec.key;
    const schema = schemaFor(key) || { key, name: sec.name, group: '', maxLines: 20, photoSlots: [] };
    const blocks = schema.blocks && schema.blocks.length ? schema.blocks : null;
    const prevSec = WR.prevSections[key] || null;
    const isReadOnly = isLocked();
    const init = clone(currentSnap(key));
    const range = weekRanges(WR.report);
    const secNotes = WR.notes.filter((n) => n.sectionKey === key);
    const openNotes = secNotes.filter((n) => !n.resolved);
    const doneNotes = secNotes.filter((n) => n.resolved);

    const grid = h('div', 'wr-grid wr-portal');
    const ed = h('section', 'dbox wr-ed');
    const me = { key, root: ed, nav: [], st: '', svSig: null, alSig: null };
    EDT = me;

    /* ---------- 구역 목록 ---------- */
    const groupsOf = () => {
      const by = new Map(displaySections.map((s) => [s.key, s]));
      const keys = WR.schema.length ? WR.schema.map((x) => x.key) : displaySections.map((x) => x.key);
      return ['본사', '법인', '현장', '공통'].map((g) => [g, keys.filter((k) => by.has(k) && ((schemaFor(k) || {}).group || '공통') === g).map((k) => by.get(k))]).filter((x) => x[1].length);
    };
    const nav = h('nav', 'wr-nav wr-navy');
    nav.setAttribute('aria-label', '구역 목록');
    const navH = h('div', 'wr-navh');
    me.navCnt = h('span', 'wr-navcnt');
    navH.append(h('span', '', '작성 현황'), me.navCnt);
    nav.append(navH);
    groupsOf().forEach(([g, list]) => {
      nav.append(h('div', 'wr-nav-grp', g));
      list.forEach((s) => {
        const it = h('button', 'wr-sitem' + (s.key === key ? ' on' : ''));
        it.type = 'button';
        if (s.key === key) it.setAttribute('aria-current', 'true');
        const top = h('span', 'wr-sitop');
        const nm = h('span', 'wr-sname', s.name);
        const right = h('span', 'wr-siicons');
        if (!WR.openMode && !confSet.has(s.key)) {
          const hb = h('span', 'wr-hidtag', ORG_SECS.has(s.key) ? '따로 운영' : '숨김');
          hb.title = hideWhy(s.key);
          right.append(hb);
        }
        const nCnt = WR.notes.filter((n) => n.sectionKey === s.key && !n.resolved).length;
        if (nCnt) { const nb = h('span', 'wr-nbadge', String(nCnt)); nb.title = `확인할 메모 ${nCnt}건`; right.append(nb); }
        const st = h('span', 'wr-sstw');
        right.append(st);
        top.append(nm, right);
        it.append(top);
        if (s.type === 'site' && s.progressPct != null) it.append(h('span', 'wr-smeta', `공정 ${s.progressPct}%`));
        it.onclick = () => { if (s.key !== key) openSection(s.key); };
        nav.append(it);
        me.nav.push({ key: s.key, el: it, state: st, sig: '' });
      });
    });
    const navWrap = h('div', 'wr-navwrap');
    const mob = h('button', 'wr-mobsw');
    mob.type = 'button';
    mob.setAttribute('aria-label', `${sec.name}, 구역 바꾸기`);
    me.mobPill = h('span');
    mob.append(h('b', '', sec.name), h('span', 'grow'), me.mobPill, ico('down'));
    mob.onclick = () => openSheet();
    navWrap.append(mob, nav);
    /* 지난 보고: 구역 목록과 따로 둔 긴 단추. 휴대폰은 [도구] 안에 있다 */
    if (WR.pastWeeks.length) {
      const g = h('section', 'wr-past');
      g.setAttribute('aria-label', '지난 보고');
      g.append(h('div', 'wr-past-h', '지난 보고'));
      WR.pastWeeks.forEach((w) => {
        const b = h('button', 'wr-pastb');
        b.type = 'button';
        b.append(h('b', '', pastLabel(w)), h('span', '', fmtMdRange(w.weekStart, w.weekEnd)));
        b.onclick = () => openPast(w.weekStart, key);
        g.append(b);
      });
      const box = h('div', 'wr-pastbox');
      box.append(g);
      navWrap.append(box);
    }
    /* 왼쪽은 안에서 스크롤하지 않는다. 창보다 길면 화면을 내릴 때 함께 올라가 끝까지 보인다 */
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => {
        if (!navWrap.isConnected) { ro.disconnect(); return; }
        const root = document.getElementById('wr-root');
        const view = Math.min(window.innerHeight, root && root.clientHeight ? root.clientHeight : window.innerHeight);
        if (navWrap.parentElement) navWrap.parentElement.style.setProperty('--wr-view', `${view}px`);
        const past = navWrap.querySelector('.wr-past');
        navWrap.classList.toggle('is-fit', Boolean(past) && nav.offsetHeight + past.offsetHeight + 14 + 24 <= view);
        navWrap.style.top = `${Math.min(12, view - navWrap.offsetHeight - 12)}px`;
      });
      requestAnimationFrame(() => { if (navWrap.isConnected) { ro.observe(navWrap); ro.observe(nav); ro.observe(document.documentElement); } });
    }

    /* ---------- 제목 · 상태 · 저장 ---------- */
    const edHead = h('div', 'wr-edh');
    const ttl = h('div', 'wr-edt');
    me.pill = h('span');
    ttl.append(h('h3', '', schema.fullName || sec.name), me.pill);
    const actBox = h('div', 'wr-edh-act');
    me.save = h('span', 'wr-savest');
    me.save.setAttribute('role', 'status');
    me.bSave = btn('primary wr-btn wr-submit', '저장하기', () => saveSection(key));
    const bTools = btn('wr-btn wr-toolbtn', '도구', () => openSheet(true));
    me.chip = btn('wr-alchip', '', () => me.alerts.scrollIntoView({ block: 'center' }), 'warn');
    me.chip.dataset.n = '0';
    actBox.append(me.chip, me.save, bTools, me.bSave);
    if (isReadOnly) actBox.classList.add('ro');
    me.sub = h('div', 'wr-edsub');
    edHead.append(ttl, me.sub, actBox);
    me.alerts = h('div', 'wr-alerts');
    me.aiBox = h('div', 'wr-aibox');
    // 안내가 화면 밖으로 나갔을 때만 제목 줄에 [확인할 것 N건] 을 보인다
    if (typeof IntersectionObserver !== 'undefined') new IntersectionObserver((es) => { me.chip.classList.toggle('on', !es[es.length - 1].isIntersecting); }).observe(me.alerts);

    /* ---------- 파트 확인: 파트마다 고침 · 변동 없음 · 남음 ---------- */
    me.same = init.same || (init.same = {});
    me.parts = h('details', 'wr-parts');
    me.parts.open = WR.partsOpen == null ? !isPhone() : WR.partsOpen; // 휴대폰에서는 접어 두어 작성 칸이 먼저 보이게 한다
    const partsH = h('summary', 'wr-parts-h');
    const partsN = h('span', 'wr-sub');
    partsH.append(h('b', '', '파트 확인'), partsN, h('span', 'grow'), ico('down'));
    partsH.onclick = () => { WR.partsOpen = !me.parts.open; };
    const partsL = h('ul', 'wr-parts-l');
    me.parts.append(partsH, partsL);
    let partSig = '';
    me.paintParts = (ps, locked) => {
      const sig = JSON.stringify([ps, locked]);
      if (sig === partSig) return;
      partSig = sig;
      const back = holdPlace();
      const act = me.parts.contains(document.activeElement) ? document.activeElement.dataset.part : null;
      const left = ps.filter((x) => x.state === 'left');
      partsN.textContent = left.length && ON_DEMAND.includes(key) ? '바뀐 것이 없다고 확인하면 엑셀에서 회색이 빠집니다.' : left.length ? `${ps.length}개 중 ${left.length}개 남음` : '모두 확인했습니다.';
      me.parts.classList.toggle('is-long', left.length > 0 && ON_DEMAND.includes(key)); // 안내 글이 길면 제목을 한 줄로 둔다
      const items = [];
      ps.forEach((x) => {
        const li = h('li', 'wr-part s-' + x.state);
        li.append(h('span', 'wr-part-n', x.label));
        if (x.state === 'changed') { const t = h('span', 'wr-part-t'); t.append(ico('check'), h('span', '', '고침')); li.append(t); } else if (x.state === 'empty') li.append(h('span', 'wr-part-t', '빈 칸'));
        else {
          const on = x.state === 'same';
          const b = btn('wr-part-b', '변동 없음', () => markSame(key, [x.key], !on), on ? 'check' : 'box');
          b.dataset.part = 'p:' + x.key;
          b.setAttribute('aria-pressed', String(on));
          b.setAttribute('aria-label', `${x.label} 변동 없음`);
          b.title = on ? '다시 누르면 취소합니다.' : '이번 주에 바뀐 것이 없으면 눌러 주세요.';
          b.disabled = locked;
          li.append(b);
        }
        items.push(li);
      });
      if (!locked && left.length > 1) {
        const all = btn('wr-link', '남은 파트 모두 변동 없음', () => {
          if (confirm(`남은 파트 ${left.length}개를 모두 [변동 없음]으로 표시할까요?\n${left.map((x) => `- ${x.label}`).join('\n')}\n다른 분이 맡은 파트가 있으면 [취소]를 눌러 주세요.`)) markSame(key, left.map((x) => x.key), true);
        });
        const li = h('li', 'wr-part-all'); li.append(all); items.push(li);
      }
      partsL.replaceChildren(...items);
      if (act) { const b = [...me.parts.querySelectorAll('[data-part]')].find((y) => y.dataset.part === act); if (b) b.focus({ preventScroll: true }); }
      back();
    };

    /* ---------- 작성 도구 ---------- */
    const canBring = !isReadOnly && !!prevSec;
    const toggleCmp = () => {
      WR.cmpOpen = !WR.cmpOpen;
      if (isPhone()) { drawCmp(); if (WR.cmpOpen) cmpBox.scrollIntoView({ block: 'nearest' }); return; }
      const back = holdPlace(); // 글 칸의 너비가 바뀌어도 보던 줄이 움직이지 않게 한다
      drawCmp();
      sizers.forEach((f) => f());
      back();
      // 페이지 전체가 스크롤되는 작은 창에서는 붙어 있지 않으므로 전처럼 데려간다
      if (WR.cmpOpen) { const r = cmpBox.getBoundingClientRect(); if (r.top > window.innerHeight - 40 || r.bottom < 80) cmpBox.scrollIntoView({ block: 'nearest' }); }
      // 창 아래에 붙은 칸이 글 칸을 다 가리면 글 칸이 위에 보이게 내린다
      if (WR.cmpOpen) {
        const root = document.getElementById('wr-root');
        const [b, c, e] = [cmpBox, cells, edHead].map((x) => x.getBoundingClientRect());
        if (root && b.top < c.bottom && b.left < c.right && b.top - Math.max(c.top, e.bottom) < 200) root.scrollTop += Math.max(0, c.top - e.height - root.getBoundingClientRect().top - 8);
      }
    };
    const toggleNotes = () => {
      WR.noteComposerOpen = !WR.noteComposerOpen;
      renderWeekly();
      const t = document.getElementById('wr-note-ta');
      if (WR.noteComposerOpen && t) { t.focus({ preventScroll: true }); t.scrollIntoView({ block: 'center' }); }
    };
    const leftN = leftovers(key).length;
    const moreItems = () => [
      WR.openMode && ['엑셀 다운로드 (.xlsx)', () => requestXlsx(), { disabled: !!WR.xlsBusy, title: `${xlsWord()} 받습니다. 메모는 들어가지 않습니다.` }],
      !WR.openMode && ['엑셀 받기 (.xlsx)', () => requestXlsx(), { disabled: !!WR.xlsBusy }],
      ['새로 고침', () => (WR.openMode ? loadOpenPortal() : loadWeeklyList(WR.curWeek))],
      !WR.openMode && ['이력 · 복구', () => openRevisionsModal(WR.curWeek, liveSec(key))],
      ['이 기기에 남은 글', () => openLeftoverModal(key)],
    ];
    const tools = h('div', 'wr-tools');
    const bCmp = btn('wr-tool', '전주와 비교', toggleCmp, 'cols');
    bCmp.disabled = !prevSec;
    const mkAi = (cls) => { const b = btn(cls + ' wr-aichk', WR.aiCheckingKey ? '맞춤법 검사 중' : 'AI 맞춤법 검사', () => runProofread(key), 'spell'); b.disabled = isReadOnly || !!WR.aiCheckingKey; b.title = '오타, 띄어쓰기, 날짜와 숫자 오류를 찾습니다.'; return b; };
    const noteLb = openNotes.length ? `메모 ${openNotes.length}건` : '메모';
    const bNote = btn('wr-tool' + (WR.noteComposerOpen ? ' on' : ''), noteLb, toggleNotes, 'note');
    bNote.setAttribute('aria-expanded', String(!!WR.noteComposerOpen));
    bNote.disabled = isReadOnly && !secNotes.length;
    tools.append(bCmp, mkAi('wr-tool'), bNote, h('span', 'grow'), menuBtn('wr-tool', leftN ? `더보기 (남은 글 ${leftN})` : '더보기', moreItems));

    /* ---------- 휴대폰: 구역 · 도구 화면 ---------- */
    function openSheet(toTools) {
      const { dlg, body, ft } = openDialog('wr-sheet', '구역 바꾸기', 'wr-xlsdlg wr-sheet');
      const leg = h('div', 'wr-sheet-leg');
      ['none', 'wip', 'done'].forEach((s) => { const x = h('span', 's-' + s); x.append(ico(STATE_ICON[s]), h('span', '', STATE_LABEL[s])); leg.append(x); });
      body.append(leg);
      groupsOf().forEach(([g, list]) => {
        body.append(h('div', 'wr-sheet-g', g));
        const gr = h('div', 'wr-sheet-grid');
        list.forEach((s) => {
          const v = viewState(s);
          const b = h('button', 'wr-sheet-s s-' + v + (s.key === key ? ' on' : ''));
          b.type = 'button';
          b.append(h('span', '', s.name), h('span', 'grow'), ico(STATE_ICON[v]));
          b.setAttribute('aria-label', `${s.name} ${STATE_LABEL[v]}`);
          b.onclick = () => { dlg.close(); if (s.key !== key) openSection(s.key); };
          gr.append(b);
        });
        body.append(gr);
      });
      const th = h('h4', '', '작성 도구');
      body.append(th);
      const tl = h('div', 'wr-sheet-tools');
      const add = (icon, lb, fn, o) => {
        const b = btn('wr-sheet-t' + (o && o.cls ? ' ' + o.cls : ''), lb, () => { dlg.close(); fn(); }, icon);
        if (o && o.note) b.append(h('span', 'wr-ovg', o.note));
        b.disabled = !!(o && o.disabled);
        tl.append(b);
      };
      add('bring', '전주 계획 가져오기', () => me.bringPlan(), { disabled: !canBring, note: '금주 실적으로' });
      add('cols', '전주와 비교', () => { if (!WR.cmpOpen) toggleCmp(); else cmpBox.scrollIntoView({ block: 'nearest' }); }, { disabled: !prevSec });
      if (WR.pastWeeks.length) add('cols', '지난 보고 보기', () => openPast(WR.pastWeeks[0].weekStart, key), { note: `최근 ${WR.pastWeeks.length}개 주차` });
      add('spell', 'AI 맞춤법 검사', () => runProofread(key), { disabled: isReadOnly || !!WR.aiCheckingKey });
      add('note', noteLb, toggleNotes, { disabled: isReadOnly && !secNotes.length });
      moreItems().filter(Boolean).forEach(([lb, fn, o]) => add('down', lb, fn, Object.assign({ cls: 'noico' }, o)));
      body.append(tl);
      ft.append(btn('wr-btn', '닫고 이어서 쓰기', () => dlg.close()));
      dlg.addEventListener('click', (ev) => { if (ev.target === dlg) dlg.close(); });
      dlg.showModal();
      if (toTools) body.scrollTop = th.offsetTop - body.offsetTop - 8;
    }

    /* ---------- 휴대폰: 금주 실적 / 차주 계획 탭 ---------- */
    const tabs = h('div', 'wr-coltabs');
    tabs.setAttribute('role', 'tablist');
    const tabBtns = {};
    [['actual', '금주 실적', range.act], ['plan', '차주 계획', range.plan]].forEach(([c, lb, rg]) => {
      const b = h('button', 'wr-coltab');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      const inf = h('span', 'wr-coltab-n');
      b.append(h('b', '', `${lb} ${rg}`), inf);
      b.onclick = () => setCol(c);
      tabBtns[c] = { b, inf };
      tabs.append(b);
    });
    function setCol(c) {
      WR.mobCol = c;
      ed.dataset.col = c;
      Object.keys(tabBtns).forEach((k) => tabBtns[k].b.setAttribute('aria-selected', String(k === c)));
      sizers.forEach((f) => f());
    }
    me.syncTabs = (over) => {
      ['actual', 'plan'].forEach((c) => {
        const list = editors.filter((e) => e.col === c);
        const mod = list.reduce((a, e) => a + e.stat.mod, 0);
        const ov = over.filter((o) => o.col === c);
        const parts = [];
        if (list.length === 1) parts.push(`${list[0].stat.n} / ${list[0].max}줄`);
        if (ov.length) parts.push(`${ov.reduce((a, o) => a + o.n - o.max, 0)}줄 초과`);
        else if (mod) parts.push(`수정 ${mod}줄`);
        else if (list.length > 1) parts.push('전주 내용');
        const t = tabBtns[c];
        t.b.classList.toggle('over', !!ov.length);
        t.inf.replaceChildren(...(ov.length ? [ico('warn')] : []), h('span', '', parts.join(' · ')));
      });
    };

    /* ---------- 고친 내용 모으기 ---------- */
    const editors = [];
    const sizers = [];
    const prog = {};
    const kpiPatch = init.kpi || {};
    const photos = init.photos || null;
    me.kpiPrune = () => { const keep = pruneKpi(kpiPatch); Object.keys(kpiPatch).forEach((p) => { if (!(p in keep)) delete kpiPatch[p]; }); };
    me.kpiSent = (sentKpi) => dropSentKpi(kpiPatch, sentKpi);
    me.snap = () => {
      const s = { kpi: pruneKpi(kpiPatch), same: Object.assign({}, me.same) };
      if (blocks) {
        s.blocks = {};
        blocks.forEach((b) => { s.blocks[b.key] = { actual: '', plan: '' }; });
        editors.forEach((e) => { s.blocks[e.block][e.col] = e.ta.value; });
      } else editors.forEach((e) => { s[e.col + 'Text'] = e.ta.value; });
      if (init.prog) {
        s.prog = Object.assign({}, init.prog);
        Object.keys(prog).forEach((k) => { s.prog[k] = prog[k].value; });
      }
      if (init.saf) s.saf = Object.assign({}, init.saf);
      if (photos) s.photos = photos.map((p) => Object.assign({}, p));
      return s;
    };
    const markEditing = () => { if (!isReadOnly && EDT === me) touch(key, me.snap()); };

    /* ---------- 작성 칸 (글자 층 + 투명 입력 층) ---------- */
    const aiOn = !!(window.WRAI && WR.aiComplete && !isReadOnly && key !== 'misc'); // 서버가 지원할 때만. 단추를 눌러야 보낸다
    const makeCell = (col, value, max, prevValue, block, blockLabel) => {
      const colLb = col === 'plan' ? '차주 계획' : '금주 실적';
      const fullLb = blockLabel ? `${blockLabel} · ${colLb}` : colLb;
      const box = h('div', 'wr-tafld c-' + col);
      const hd = h('div', 'wr-ta-head');
      const lb = h('span', 'wr-ta-lb', `${colLb} ${col === 'plan' ? range.plan : range.act}`);
      const tag = h('span', 'wr-modcnt');
      const cnt = h('span', 'wr-rowcnt');
      hd.append(lb, tag);
      if (col === 'actual' && !blocks && !isReadOnly) hd.append(bringBtn());
      hd.append(cnt);
      const prevSet = new Set(normTxt(prevValue).split('\n').map((x) => x.trim()).filter(Boolean));

      const stack = h('div', 'wr-ta-stack');
      const cover = h('div', 'wr-ta-cover'); cover.hidden = true;
      const bg = h('div', 'wr-ta-bg'); bg.setAttribute('aria-hidden', 'true');
      const gutter = h('div', 'wr-ta-gutter');
      const ta = h('textarea', 'wr-ta wr-ta-fg');
      ta.spellcheck = false;
      ta.rows = 4;
      ta.value = value || '';
      ta.disabled = isReadOnly;
      ta.dataset.fid = `${col}:${block}`;
      ta.setAttribute('aria-label', fullLb);
      const msg = h('div', 'wr-overmsg'); msg.hidden = true;
      const self = { col, block, max, ta, box, stat: { n: 0, mod: 0 }, pairSync: null, noteLabels: [] };

      let activeLine = -1;
      let lines = [];
      let bucket = new Map();
      const lineSpan = (i) => bg.querySelector(`span[data-ln="${i}"]`);

      const openForLine = (i, anchorEl, compose, text) => {
        openLinePopover({
          anchorEl: anchorEl || ta, secKey: key, targetCol: col, blockKey: block, lineNo: i + 1,
          anchorText: String(text || lines[i] || '').trim().slice(0, 120),
          colLabel: fullLb, lines, openCompose: compose, isReadOnly, captureBeforeMutate: captureCurrent,
        });
      };
      const pinBtn = (cls, i, top, title, open) => {
        const b = h('button', cls);
        b.type = 'button';
        b.dataset.ln = String(i);
        b.style.top = top + 'px';
        b.title = title;
        b.setAttribute('aria-label', title);
        b.onmousedown = (ev) => { ev.preventDefault(); ev.stopPropagation(); open(b); };
        b.onclick = (ev) => { if (ev.detail === 0) open(b); };
        return b;
      };
      const syncGutter = () => {
        const out = [];
        const spans = bg.querySelectorAll('span[data-ln]');
        bucket.forEach((arr, i) => {
          const sp = spans[i];
          if (!sp) return;
          const op = arr.filter((n) => !n.resolved);
          const n0 = op[0] || arr[0];
          const b = pinBtn(`wr-gpin c-${n0.color || 'yellow'}${op.length ? '' : ' done'}`, i, sp.offsetTop, `[${NOTE_COLOR_LABEL[n0.color] || '메모'} · ${n0.authorName || '익명'}] ${n0.body}`, (el) => openForLine(i, el, false, n0.anchorText));
          b.append(ico('note'));
          if (op.length > 1) b.append(h('span', '', String(op.length)));
          out.push(b);
        });
        if (!isReadOnly && activeLine >= 0 && spans[activeLine] && !bucket.has(activeLine)) {
          const b = pinBtn('wr-gadd', activeLine, spans[activeLine].offsetTop, `${activeLine + 1}줄에 메모 붙이기`, (el) => openForLine(activeLine, el, true, lines[activeLine]));
          b.append(h('span', '', '+'));
          out.push(b);
        }
        if (self.ai && activeLine >= 0 && spans[activeLine] && self.ai.can(activeLine)) {
          const b = pinBtn('wr-gadd wr-gai', activeLine, spans[activeLine].offsetTop, 'AI 제안받기 (참고용). 누르면 이 구역의 이번 주와 전주 글을 외부 AI 서비스로 보냅니다.', () => self.ai.open(activeLine));
          b.append(h('span', '', 'AI'));
          out.push(b);
        }
        gutter.replaceChildren(...out);
        const over = self.stat.n > max && spans[max];
        cover.hidden = !over;
        if (over) {
          const last = spans[self.stat.n - 1];
          cover.style.top = spans[max].offsetTop + 'px';
          cover.style.height = Math.max(20, last.offsetTop + last.offsetHeight - spans[max].offsetTop + 4) + 'px';
        }
      };
      const syncText = () => {
        lines = normLines(ta.value);
        const n = lineCount(ta.value);
        bucket = new Map();
        secNotes.filter((nt) => nt.targetCol === col && (nt.blockKey || '') === block).forEach((nt) => {
          const i = resolveNoteLineIdx(nt, lines);
          if (!bucket.has(i)) bucket.set(i, []);
          bucket.get(i).push(nt);
        });
        const frag = document.createDocumentFragment();
        let mod = 0;
        lines.forEach((ln, i) => {
          const t = normTxt(ln).trim();
          const isMod = !!t && !!prevSec && !prevSet.has(t);
          if (isMod) mod++;
          const sp = document.createElement('span');
          sp.dataset.ln = String(i);
          sp.dataset.no = i < n || i === 0 ? String(i + 1) : '';
          sp.className = n > max && i >= max && i < n ? 'wr-ln-over' : isMod ? 'wr-ln-mod' : 'wr-ln-same';
          const op = (bucket.get(i) || []).find((x) => !x.resolved);
          const phrase = op ? String(op.anchorText || '').trim() : '';
          const at = phrase ? ln.indexOf(phrase) : -1;
          if (op && at >= 0) {
            const mk = document.createElement('mark');
            mk.className = `wr-hl-note c-${op.color || 'yellow'}`;
            mk.textContent = phrase;
            sp.append(ln.slice(0, at), mk, ln.slice(at + phrase.length));
          } else {
            if (op) sp.classList.add('wr-ln-note', `c-${op.color || 'yellow'}`);
            sp.textContent = ln;
          }
          frag.append(sp, '\n');
        });
        bg.replaceChildren(frag);
        self.stat = { n, mod };

        const over = n - max;
        cnt.textContent = `${n} / ${max}줄${over > 0 ? ` · ${over}줄 초과` : ''}`;
        cnt.className = 'wr-rowcnt' + (over > 0 ? ' over' : '');
        stack.classList.toggle('is-over', over > 0);
        msg.hidden = over <= 0;
        if (over > 0) msg.textContent = `빨간 선 아래 ${over === 1 ? `${max + 1}번째 줄이` : `${max + 1}~${n}번째 줄이`} 넘쳤습니다. 빈 줄도 한 줄로 셉니다.`;
        const same = normTxt(ta.value).trimEnd() === normTxt(prevValue).trimEnd();
        tag.hidden = !prevSec || !(mod || n || !same);
        tag.className = 'wr-modcnt' + (same ? ' same' : '');
        tag.textContent = same ? '전주 내용' : mod ? `수정 ${mod}줄` : '줄 지움';
        self.noteLabels.forEach(([nt, el]) => { el.textContent = locOf(nt, self); });
        if (self.pairSync) self.pairSync(); else syncGutter();
        if (me.follow) me.follow();
        if (self.ai) self.ai.sync(); // 다른 분의 글이 들어오면 제안 자리도 다시 잡는다
      };
      self.syncText = syncText;
      self.syncGutter = syncGutter;

      const checkSel = (x, y) => {
        if (isReadOnly || ta.selectionEnd <= ta.selectionStart) { hideSelPill(); return; }
        const s = ta.selectionStart;
        const picked = normLines(ta.value.slice(s, ta.selectionEnd)).map((t) => t.trim());
        const text = (picked.find(Boolean) || '').replace(/\s+/g, ' ').slice(0, 120);
        if (!text) { hideSelPill(); return; }
        const i = lineIdxFromPos(ta.value, s) + picked.findIndex(Boolean); // 글이 있는 첫 줄
        activeLine = i;
        syncGutter();
        let cx = x; let cy = y;
        if (!cx || !cy) {
          const r = ta.getBoundingClientRect();
          const sp = lineSpan(i);
          cx = r.left + Math.min(220, r.width / 2);
          cy = r.top + (sp ? sp.offsetTop - ta.scrollTop : 20);
        }
        showSelPill(cx, cy, () => openForLine(i, gutter.querySelector(`[data-ln="${i}"]`) || ta, true, text));
      };
      const updActive = () => {
        const i = lineIdxFromPos(ta.value, ta.selectionStart);
        if (i !== activeLine) { activeLine = i; syncGutter(); }
        if (me.follow) { me.follow(self, i); keepDock(self, lineSpan(i)); }
      };
      ta.addEventListener('input', () => { activeLine = lineIdxFromPos(ta.value, ta.selectionStart); syncText(); markEditing(); if (me.follow) me.follow(self, activeLine); keepCaret(self, lineSpan(activeLine)); keepDock(self, lineSpan(activeLine)); });
      ta.addEventListener('scroll', () => { bg.scrollTop = ta.scrollTop; hideSelPill(); });
      ta.addEventListener('click', updActive);
      ta.addEventListener('focus', () => { updActive(); setTimeout(() => keepCaret(self, lineSpan(activeLine)), 350); });
      ta.addEventListener('mouseup', (ev) => { updActive(); setTimeout(() => checkSel(ev.clientX, ev.clientY), 0); });
      ta.addEventListener('keyup', (ev) => {
        updActive();
        if (ev.key === 'Escape') hideSelPill();
        else if (ev.shiftKey) checkSel(0, 0);
        else if (ta.selectionEnd === ta.selectionStart) hideSelPill();
      });
      ta.addEventListener('blur', () => { setTimeout(() => { if (document.activeElement === ta) return; activeLine = -1; syncGutter(); hideSelPill(); }, 160); });

      if (aiOn) {
        stack.classList.add('has-ai');
        try { self.ai = window.WRAI.attach(ta, {
          lineEl: lineSpan, bar: () => document.querySelector('.wr-edh-act'),
          scroll: (dy) => { const r = document.getElementById('wr-root'); const y = r.scrollTop; r.scrollTop += dy; if (r.scrollTop === y) window.scrollBy(0, dy); },
          ask: async ({ lineNo, now }) => {
            const pv = block ? prevBlk(block) : { actual: prevSec ? prevSec.actualText : '', plan: prevSec ? prevSec.planText : '' };
            const other = editors.find((e) => e.block === block && e.col !== col);
            const r = await wrApi(WR.openMode ? 'wr_public_complete' : 'wr_complete', { weekStart: reportWeek(), sectionKey: key, col, lineNo, now, other: other ? other.ta.value : '', prevActual: pv.actual || '', prevPlan: pv.plan || '' }, { flow: 'AI 제안받기', bg: true, noReauth: true });
            const items = Array.isArray(r.items) ? r.items.filter((x) => typeof x === 'string') : [];
            if (Array.isArray(r.why) && r.why.length === items.length) items.why = r.why.map((x) => (typeof x === 'string' ? x : '')); // 제안마다 어디서 나왔는지
            return items;
          },
        }); } catch (e) { self.ai = null; console.error('AI 제안 단추를 붙이지 못했습니다:', e); } // 작성은 그대로 된다
      }
      self.caretTop = () => { const sp = lineSpan(lineIdxFromPos(ta.value, ta.selectionStart)); return sp ? sp.getBoundingClientRect().top : null; };
      self.lineOf = (note) => resolveNoteLineIdx(note, lines);
      self.showNote = (note) => {
        if (isPhone()) setCol(col);
        const i = resolveNoteLineIdx(note, lines);
        const sp = lineSpan(i);
        (sp || stack).scrollIntoView({ block: 'center' });
        setTimeout(() => openForLine(i, gutter.querySelector(`[data-ln="${i}"]`) || stack, false, note.anchorText), 60);
      };
      self.goLine = (i) => {
        if (isPhone()) setCol(col);
        const pos = lines.slice(0, i).reduce((a, l) => a + l.length + 1, 0);
        ta.focus({ preventScroll: true });
        ta.setSelectionRange(pos, pos);
        updActive();
        const sp = lineSpan(i);
        (sp || stack).scrollIntoView({ block: 'center' });
      };
      stack.append(cover, bg, gutter, ta);
      box.append(hd, stack, msg);
      editors.push(self);
      syncText();
      return self;
    };
    /** 두 칸의 높이를 내용에 맞춘다 (넓은 화면은 나란한 두 칸을 같은 높이로) */
    const bindSize = (a, p, colsEl) => {
      const run = () => {
        const root = document.getElementById('wr-root');
        const top = root ? root.scrollTop : 0;
        const y = window.scrollY;
        const phone = isPhone();
        const lh = phone ? 28 : 24;
        const minH = Math.min(a.max, 6) * lh + 22;
        const need = [a, p].map((e) => { e.ta.style.flex = 'none'; e.ta.style.height = '0px'; return Math.max(minH, e.ta.scrollHeight + 2); });
        const both = Math.max(need[0], need[1]);
        [a, p].forEach((e, i) => { e.ta.style.height = (phone ? need[i] : both) + 'px'; e.ta.style.flex = ''; });
        if (root && root.scrollTop !== top) root.scrollTop = top;
        if (window.scrollY !== y) window.scrollTo(0, y);
        a.syncGutter(); p.syncGutter();
      };
      a.pairSync = run; p.pairSync = run;
      sizers.push(run);
      if (typeof ResizeObserver !== 'undefined') {
        let w = 0;
        new ResizeObserver(() => { const nw = colsEl.clientWidth; if (nw !== w) { w = nw; run(); } }).observe(colsEl);
      }
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (colsEl.isConnected) run(); });
    };

    function bringBtn() {
      const b = btn('wr-link wr-bring', '전주 계획 가져오기', () => me.bringPlan(), 'bring');
      b.disabled = !canBring;
      b.title = '금주 실적을 전주에 쓴 차주 계획으로 바꿉니다. 되돌릴 수 있습니다.';
      return b;
    }
    const prevBlk = (k) => ((prevSec && prevSec.extra && prevSec.extra.blocks) || {})[k] || { actual: '', plan: '' };
    const cells = h('div', 'wr-cells');
    const work = h('div', 'wr-work');
    const workL = h('div', 'wr-workl');
    if (blocks) {
      if (!isReadOnly) { const r = h('div', 'wr-blktop'); r.append(bringBtn()); cells.append(r); }
      blocks.forEach((b) => {
        const card = h('div', 'wr-blk');
        card.append(h('div', 'wr-blkh', b.label));
        const cols = h('div', 'wr-cols2');
        const v = init.blocks[b.key];
        const pv = prevBlk(b.key);
        const a = makeCell('actual', v.actual, b.maxLines, pv.actual, b.key, b.label);
        const p = makeCell('plan', v.plan, b.maxLines, pv.plan, b.key, b.label);
        cols.append(a.box, p.box);
        card.append(cols);
        cells.append(card);
        bindSize(a, p, cols);
      });
    } else {
      cells.classList.add('is-single'); // 넓은 화면에서 남는 높이를 작성 칸이 채운다
      const cols = h('div', 'wr-cols2');
      const max = schema.maxLines || 20;
      const a = makeCell('actual', init.actualText, max, prevSec ? prevSec.actualText : '', '', '');
      const p = makeCell('plan', init.planText, max, prevSec ? prevSec.planText : '', '', '');
      cols.append(a.box, p.box);
      cells.append(cols);
      bindSize(a, p, cols);
    }
    const legend = h('div', 'wr-legend');
    const lg = (cls, a, b) => { const s = h('span'); s.append(h('b', cls, a), document.createTextNode(' ' + b)); return s; };
    if (prevSec) legend.append(lg('', '회색', '전주 내용'), lg('mod', '파란색', '이번 주에 고친 줄'));

    /* ---------- 전주와 비교 ----------
       넓은 화면은 글 칸 오른쪽에 서고, 노트북은 창 아래에 낮게 붙는다. 커서가 있는 파트의 전주 글만 보여 준다.
       휴대폰은 글 칸 아래에 전체를 보여 준다. */
    const cmpBox = h('section', 'wr-cmpbox');
    cmpBox.setAttribute('aria-label', '전주와 비교');
    /** 전주 글을 파트(칸이 나뉜 구역은 칸)로 나눈 것 */
    const cmpUnits = () => {
      if (blocks) return blocks.map((b) => { const v = prevBlk(b.key); return { key: b.key, block: b.key, label: b.label, actual: normLines(v.actual), plan: normLines(v.plan) }; });
      const [a, p] = [prevSec.actualText, prevSec.planText].map((t) => new Map(partsOf(t).map((x) => [x.key, x.key ? x.lines.slice(1) : x.lines])));
      return [...new Set([...a.keys(), ...p.keys()])].map((k) => ({ key: k, block: '', label: k, actual: a.get(k) || [], plan: p.get(k) || [] }));
    };
    let cmpSig = '';
    function drawCmp() {
      const on = !!WR.cmpOpen && !!prevSec;
      const phone = isPhone();
      bCmp.classList.toggle('on', !!WR.cmpOpen);
      bCmp.setAttribute('aria-expanded', String(!!WR.cmpOpen));
      work.classList.toggle('is-cmp', on && !phone);
      if (!on) { cmpSig = ''; cmpBox.replaceChildren(); return; }
      const pr = WR.prevReport ? weekRanges(WR.prevReport) : { act: '', plan: '' };
      if (phone) {
        cmpSig = '';
        cmpBox.replaceChildren();
        const add = (lb, a, p) => {
          const g = h('div', 'wr-cmpgrid');
          const l = h('div'); l.append(h('b', '', `${lb}전주 실적 ${pr.act}`), numbered(a));
          const r = h('div'); r.append(h('b', '', `${lb}전주 계획 ${pr.plan}`), numbered(p));
          g.append(l, r);
          cmpBox.append(g);
        };
        if (blocks) blocks.forEach((b) => add(`${b.label} · `, prevBlk(b.key).actual, prevBlk(b.key).plan));
        else add('', prevSec.actualText, prevSec.planText);
        return;
      }
      const units = cmpUnits();
      const at = WR.cmpAt && WR.cmpAt.sec === key ? WR.cmpAt.key : units.length ? units[0].key : '';
      const all = !!WR.cmpAll && units.length > 1;
      const now = {};
      editors.forEach((e) => { now[`${e.col}:${e.block}`] = new Set(normLines(e.ta.value).map((x) => x.trim()).filter(Boolean)); });
      const show = (all ? units : units.filter((u) => u.key === at)).map((u) => ({ label: u.label, cols: ['actual', 'plan'].map((c) => {
        const l = u[c].slice();
        while (l.length && !l[l.length - 1].trim()) l.pop();
        const set = now[`${c}:${u.block}`] || new Set();
        return l.map((x) => [x, !!x.trim() && !set.has(normTxt(x).trim())]);
      }) }));
      const sig = JSON.stringify([all, at, pr, show]);
      if (sig === cmpSig) return;
      const same = cmpSig && JSON.stringify(JSON.parse(cmpSig).slice(0, 2)) === JSON.stringify([all, at]);
      cmpSig = sig;
      const old = cmpBox.querySelector('.wr-cmpb');
      const y = same && old ? old.scrollTop : 0; // 같은 파트를 쓰는 동안에는 보던 자리를 지킨다
      const act = cmpBox.contains(document.activeElement) ? document.activeElement.dataset.cmp : '';
      const hd = h('div', 'wr-cmph');
      const tt = h('div', 'wr-cmpt');
      tt.append(h('span', 'wr-sub', '전주 내용'), h('b', '', all ? '전체' : at && (blocks ? (units.find((u) => u.key === at) || {}).label : at) || ''));
      hd.append(tt, h('span', 'grow'));
      if (units.length > 1) {
        const b = btn('wr-link', all ? '이 파트만' : '전체 보기', () => { WR.cmpAll = !WR.cmpAll; drawCmp(); });
        b.dataset.cmp = 'all';
        hd.append(b);
      }
      const x = h('button', 'icon', '✕');
      x.type = 'button'; x.dataset.cmp = 'x'; x.title = '비교 닫기';
      x.setAttribute('aria-label', '비교 닫기');
      x.onclick = () => { toggleCmp(); bCmp.focus({ preventScroll: true }); };
      hd.append(x);
      const body = h('div', 'wr-cmpb');
      body.tabIndex = 0;
      body.setAttribute('aria-label', '전주 글');
      show.forEach((u) => {
        if (all && u.label) body.append(h('div', 'wr-cmpu', u.label));
        const g = h('div', 'wr-cmpgrid');
        u.cols.forEach((ls, i) => {
          const c = h('div');
          const lb = h('div', 'wr-cmpl');
          lb.append(h('b', '', i ? '전주 계획' : '전주 실적'), h('span', 'wr-sub', i ? pr.plan : pr.act));
          const n = ls.filter((l) => l[1]).length;
          if (n) { const t = h('span', 'wr-cmpn', `고치거나 지운 줄 ${n}`); lb.append(t); }
          const d = h('div', 'wr-prevnum');
          if (!ls.length) d.append(h('span', 'wr-ovm', '(없음)'));
          ls.forEach(([t, dif]) => { const ln = h('div'); ln.append(h('span', dif ? 'wr-cmpdif' : '', t || ' ')); d.append(ln); });
          c.append(lb, d);
          g.append(c);
        });
        body.append(g);
      });
      if (!show.length) body.append(h('p', 'wr-ovm', '전주에는 없던 파트입니다.'));
      cmpBox.replaceChildren(hd, body);
      body.scrollTop = y;
      if (act) { const f = cmpBox.querySelector(`[data-cmp="${act}"]`); if (f) f.focus({ preventScroll: true }); }
    }
    /** 커서가 옮겨 간 파트를 따라간다 */
    me.follow = (cell, line) => {
      if (cell) {
        let k = cell.block;
        if (!blocks) { const p = partsOf(cell.ta.value).filter((x) => x.at <= line).pop(); k = p ? p.key : ''; }
        const was = WR.cmpAt && WR.cmpAt.sec === key ? WR.cmpAt : {};
        WR.cmpAt = { sec: key, key: k, col: cell.col };
        if (!WR.cmpOpen || isPhone()) return;
        drawCmp();
        // 오른쪽 칸은 위아래로 놓이므로, 쓰는 쪽(실적 · 계획)의 전주 글이 보이게 올려 준다
        const b = cmpBox.querySelector('.wr-cmpb');
        const c = !WR.cmpAll && b && b.querySelectorAll('.wr-cmpgrid>div')[cell.col === 'plan' ? 1 : 0];
        if (c && (was.key !== k || was.col !== cell.col)) b.scrollTop += c.getBoundingClientRect().top - b.getBoundingClientRect().top;
      } else if (WR.cmpOpen && !isPhone()) drawCmp();
    };
    if (typeof ResizeObserver !== 'undefined') { // 창을 휴대폰 너비로 줄이거나 넓히면 모양을 바꾼다
      let was = isPhone();
      const ro = new ResizeObserver(() => { if (!ed.isConnected) { ro.disconnect(); return; } if (isPhone() !== was) { was = isPhone(); if (WR.cmpOpen) drawCmp(); } });
      requestAnimationFrame(() => { if (ed.isConnected) ro.observe(ed); });
    }

    me.bringPlan = () => {
      if (!canBring || EDT !== me) return;
      const pick = (e) => (blocks ? prevBlk(e.block).plan : prevSec.planText) || '';
      const was = (e) => (blocks ? prevBlk(e.block).actual : prevSec.actualText) || '';
      const all = editors.filter((e) => e.col === 'actual' && pick(e).trim());
      if (!all.length) { notifyMsg('전주에 쓴 차주 계획이 없어 가져올 내용이 없습니다.', true); return; }
      const kept = [];
      const next = new Map(all.map((e) => [e, bringText(e.ta.value, was(e), pick(e), (t) => kept.push(t || (blocks.find((b) => b.key === e.block) || {}).label))]));
      const list = all.filter((e) => next.get(e) !== e.ta.value);
      if (!list.length) { notifyMsg(kept.length ? '이미 고친 파트만 있어 가져올 것이 없습니다.' : '이미 전주 계획과 같습니다.'); return; }
      const u0 = WR.undo[key];
      // 이미 가져온 뒤 다시 누르면 맨 처음 글을 지키고, 그사이 고친 글은 따로 남긴다
      if (u0 && list.some((e, i) => e.ta.value !== u0.after[i])) stash(key, me.snap(), '다시 가져오기 전에 쓰던 글');
      const before = u0 ? u0.before : list.map((e) => [e.block, e.ta.value]);
      list.forEach((e) => { e.ta.value = next.get(e); e.syncText(); });
      WR.undo[key] = { before, after: list.map((e) => e.ta.value) };
      if (isPhone()) setCol('actual');
      markEditing();
      notifyMsg(`전주 계획을 금주 실적으로 가져왔습니다.${kept.length ? ` 이미 고친 파트는 그대로 두었습니다: ${kept.join(', ')}.` : ''} 끝난 일에 맞게 고쳐 주세요.`);
    };
    me.undoBring = () => {
      const u = WR.undo[key];
      if (!u || isReadOnly) return;
      const list = u.before.map(([b]) => editors.find((e) => e.col === 'actual' && e.block === b));
      if (list.some((e, i) => e.ta.value !== u.after[i])) stash(key, me.snap(), '되돌리기 전에 쓰던 글');
      list.forEach((e, i) => { e.ta.value = u.before[i][1]; e.syncText(); });
      delete WR.undo[key];
      markEditing();
      notifyMsg('가져오기 전 내용으로 되돌렸습니다.');
    };
    me.goTo = (col, block, line) => { const e = editors.find((x) => x.col === col && x.block === (block || '')); if (e) e.goLine(line); };
    /** 두 글을 모두 남긴 줄에 노란 표시를 한다 */
    me.paintBoth = (list) => editors.forEach((e) => {
      const at = new Set(list.filter((x) => x.col === e.col && x.block === e.block).map((x) => x.at));
      e.box.querySelectorAll('.wr-ta-bg span[data-ln]').forEach((sp, i) => sp.classList.toggle('wr-ln-both', at.has(i)));
    });
    me.jumpOver = (o) => {
      if (!o) return;
      const e = editors.find((x) => x.col === o.col && x.block === (o.block || ''));
      if (e) e.goLine(o.max);
    };

    /* ---------- 메모 ---------- */
    function locOf(n, cell) { // 줄을 더하거나 지워도 지금 위치로 보여 준다 (저장된 줄 번호는 그대로)
      if (!n.targetCol) return '구역 전체';
      const b = n.blockKey && blocks ? blocks.find((x) => x.key === n.blockKey) : null;
      return `${b ? b.label + ' ' : ''}${n.targetCol === 'plan' ? '차주 계획' : '금주 실적'} ${cell ? cell.lineOf(n) + 1 : n.lineNo || 1}번째 줄`;
    }
    const noteAct = async (b, fn) => {
      b.disabled = true;
      try { await fn(); softRender(); } catch (e) {
        notifyMsg(noteErr(e), true);
        b.disabled = false;
      }
    };
    const noteCard = (n) => {
      const card = h('article', `wr-postit c-${n.color || 'yellow'}${n.resolved ? ' done' : ''}`);
      const hd = h('div', 'wr-pi-hd');
      hd.append(h('b', '', NOTE_COLOR_LABEL[n.color] || '메모'), h('span', '', n.authorName || '익명'), h('span', 'wr-pi-time', fmtNoteTime(n.createdAt)));
      card.append(hd);
      const cell = n.targetCol && editors.find((e) => e.col === n.targetCol && e.block === (n.blockKey || ''));
      if (cell) { const j = btn('wr-pi-loc', locOf(n, cell), () => cell.showNote(n)); cell.noteLabels.push([n, j.lastChild]); j.title = '해당 줄 보기'; card.append(j); }
      else card.append(h('div', 'wr-pi-loc', locOf(n)));
      card.append(h('div', 'wr-pi-body', n.body));
      if (!isReadOnly) {
        const ft = h('div', 'wr-pi-ft');
        const bT = btn('wr-btn', n.resolved ? '다시 열기' : '확인 완료', () => noteAct(bT, async () => {
          const r = await wrApi(WR.openMode ? 'wr_public_note_toggle' : 'wr_note_toggle', { weekStart: WR.curWeek, id: n.id, resolved: !n.resolved }, { flow: '메모 상태 변경' });
          const i = WR.notes.findIndex((x) => x.id === n.id);
          if (r && r.note && i >= 0) WR.notes[i] = r.note;
        }));
        const bD = btn('wr-btn plain', '삭제', () => noteAct(bD, async () => {
          await wrApi(WR.openMode ? 'wr_public_note_delete' : 'wr_note_delete', { weekStart: WR.curWeek, id: n.id }, { flow: '메모 삭제' });
          WR.notes = WR.notes.filter((x) => x.id !== n.id);
          notifyMsg('메모를 삭제했습니다.');
        }));
        ft.append(bT);
        if (!WR.openMode) ft.append(bD); // 작성 링크에서는 확인 완료만 한다
        card.append(ft);
      }
      return card;
    };
    const noteBox = h('div', 'wr-notes');
    if (openNotes.length) { const g = h('div', 'wr-postits'); openNotes.forEach((n) => g.append(noteCard(n))); noteBox.append(g); }
    if (WR.noteComposerOpen) {
      if (!isReadOnly) {
        const form = h('div', 'wr-note-form');
        const topRow = h('div', 'wr-note-top');
        const sw = h('div', 'wr-colors');
        NOTE_COLORS.forEach(([ck, clb]) => {
          const b = h('button', `wr-csw c-${ck}${(WR.noteColor || 'yellow') === ck ? ' on' : ''}`, clb);
          b.type = 'button';
          b.setAttribute('aria-pressed', String((WR.noteColor || 'yellow') === ck));
          b.onclick = () => { WR.noteColor = ck; [...sw.children].forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); }); };
          sw.append(b);
        });
        const nA = h('input', 'wr-note-author');
        nA.type = 'text'; nA.placeholder = '이름 (비워도 됨)'; nA.maxLength = 40; nA.value = WR.authorName; nA.dataset.fid = 'note-author';
        nA.setAttribute('aria-label', '메모 쓴 사람');
        nA.oninput = () => rememberAuthor(nA.value);
        topRow.append(sw, h('span', 'grow'), nA);
        const nT = h('textarea', 'wr-note-ta');
        nT.id = 'wr-note-ta'; nT.dataset.fid = 'note-ta'; nT.rows = 2; nT.maxLength = 1000;
        nT.placeholder = '구역 전체에 남길 메모. 특정 줄은 본문을 드래그하거나 줄 오른쪽 [+]를 눌러 주세요.';
        nT.setAttribute('aria-label', '구역 메모');
        const dk = `${reportWeek()}|${key}`;
        nT.value = WR.noteDraft[dk] || '';
        nT.oninput = () => { WR.noteDraft[dk] = nT.value; };
        const post = btn('wr-btn', '메모 붙이기', () => {
          const text = nT.value.trim();
          if (!text) { notifyMsg('메모 내용을 입력해 주세요.', true); nT.focus(); return; }
          noteAct(post, async () => {
            const r = await wrApi(WR.openMode ? 'wr_public_note_add' : 'wr_note_add', { weekStart: WR.curWeek, sectionKey: key, authorName: nA.value.trim(), color: WR.noteColor || 'yellow', body: text }, { flow: '메모 추가' });
            if (r && r.note) WR.notes.unshift(r.note);
            delete WR.noteDraft[dk];
            WR.noteComposerOpen = false;
            notifyMsg('메모를 붙였습니다.');
          });
        });
        nT.addEventListener('keydown', (ev) => { if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') { ev.preventDefault(); if (!post.disabled) post.click(); } });
        const row = h('div', 'wr-note-act');
        row.append(h('span', 'wr-sub', 'Ctrl+Enter 로 바로 붙입니다. 메모는 엑셀에 들어가지 않습니다.'), h('span', 'grow'), btn('wr-btn plain', '닫기', toggleNotes), post);
        form.append(topRow, nT, row);
        noteBox.append(form);
      }
      if (doneNotes.length) {
        const d = h('details', 'wr-res-det');
        d.append(h('summary', '', `확인 완료한 메모 ${doneNotes.length}건`));
        const g = h('div', 'wr-postits');
        doneNotes.forEach((n) => g.append(noteCard(n)));
        d.append(g);
        noteBox.append(d);
      }
    }

    ed.append(edHead, me.alerts, me.parts, me.aiBox, tools, tabs, work, noteBox);
    workL.append(cells, legend);
    work.append(workL, cmpBox);

    /* ---------- 매출 · 인원 숫자표 (본사기획 · 본사재무) ---------- */
    if (schema.hasCommonKpi) { const kb = buildKpi(key, kpiPatch, isReadOnly, markEditing); me.kpiPaint = kb.paint; ed.append(kb); }

    /* ---------- 무재해 현황 표 ---------- */
    if (init.saf) me.stampSafety = (keys) => editors.forEach((e) => { const v = stampSafety(e.ta.value, keys); if (v !== e.ta.value) { e.ta.value = v; e.syncText(); } });
    if (init.saf) ed.append(buildSafety(schema.safety, init.saf, prevSec, me, isReadOnly, markEditing));
    else if (schema.safety && schema.safety.at && displaySections.some((s) => s.key === schema.safety.at)) {
      const to = (schemaFor(schema.safety.at) || {}).name || '';
      const row = h('div', 'wr-saf wr-saflink');
      row.append(h('span', '', `${schema.safety.title} 표는 ${to}과 함께 쓰는 표입니다.`), btn('wr-btn', `${to}에서 적기`, () => { WR.goSafety = true; openSection(schema.safety.at); }));
      ed.append(row);
    }

    /* ---------- 공정률 ---------- */
    if (init.prog) {
      const pb = h('div', 'wr-progsec');
      pb.append(h('h4', '', '공정률'));
      const g = h('div', 'wr-progbox');
      const F = [['elapsedDays', '경과일 (일)', '1'], ['totalDays', '전체 공기 (일)', '1'], ['elapsedPct', '공기 경과율 (%) 자동', '0.01'], ['progressPct', '실적 공정률 (%)', '0.01']];
      if (schema.hasPlanProgress) F.push(['planElapsedPct', '차주 공기 경과율 (%)', '0.01'], ['planProgressPct', '차주 목표 공정률 (%)', '0.01']);
      F.forEach(([k, lb, step]) => {
        const l = h('label', 'wr-pfld');
        const i = h('input');
        i.type = 'number'; i.step = step; i.inputMode = 'decimal'; i.value = init.prog[k]; i.disabled = isReadOnly; i.dataset.fid = 'prog:' + k;
        i.oninput = () => {
          if (k === 'elapsedDays' || k === 'totalDays') {
            const d = Number(prog.elapsedDays.value); const t = Number(prog.totalDays.value);
            if (d > 0 && t > 0) prog.elapsedPct.value = ((d / t) * 100).toFixed(2);
          }
          markEditing();
        };
        prog[k] = i;
        l.append(h('span', '', lb), i);
        g.append(l);
      });
      pb.append(g);
      ed.append(pb);
    }

    /* ---------- 사진 ---------- */
    me.setPhoto = null;
    if (photos && photos.length) {
      const ps = h('div', 'wr-phsec');
      const hd = h('div', 'wr-phhd');
      hd.append(h('h4', '', key === 'corp_tcc' ? `토지보상 현황 지도 ${photos.length}칸` : `현장 사진 ${photos.length}칸`));
      if (!isReadOnly) hd.append(h('span', 'wr-sub', '칸을 누르거나, 끌어다 놓거나, Ctrl+V로 붙여 넣으세요.'));
      const g = h('div', 'wr-phgrid' + (photos.length === 2 ? ' two' : ''));
      const slots = {};
      const swaps = {};
      photos.forEach((ph) => {
        const sd = (schema.photoSlots || []).find((x) => x.slot === ph.slot) || { slot: ph.slot, label: '사진' };
        const card = h('div', 'wr-phslot');
        const img = h('button', 'wr-phimg');
        img.type = 'button';
        img.disabled = isReadOnly;
        img.setAttribute('aria-label', `${sd.label} 사진 바꾸기`);
        const cap = h('input', 'wr-phcap');
        cap.type = 'text'; cap.value = ph.caption || ''; cap.placeholder = `${sd.label} 설명`; cap.disabled = isReadOnly; cap.dataset.fid = 'cap:' + ph.slot;
        cap.setAttribute('aria-label', `${sd.label} 설명`);
        cap.oninput = () => { ph.caption = cap.value; markEditing(); };
        const fi = h('input'); fi.type = 'file'; fi.accept = 'image/*'; fi.hidden = true;
        const draw = () => { card.classList.toggle('fresh', !!ph.driveFileId); loadSlotThumb(img, ph, key, sd.slot); };
        const up = (file) => { if (file && !isReadOnly) uploadPhoto(key, sd, file, () => cap.value, img, draw); };
        fi.onchange = () => { if (fi.files && fi.files[0]) up(fi.files[0]); fi.value = ''; };
        img.onclick = () => fi.click();
        card.addEventListener('dragover', (ev) => { ev.preventDefault(); if (!isReadOnly) card.classList.add('drag'); });
        card.addEventListener('dragleave', () => card.classList.remove('drag'));
        card.addEventListener('drop', (ev) => {
          ev.preventDefault();
          card.classList.remove('drag');
          const f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
          if (f && f.type.startsWith('image/')) up(f);
        });
        card.addEventListener('paste', (ev) => {
          const it = [...((ev.clipboardData && ev.clipboardData.items) || [])].find((x) => x.type && x.type.startsWith('image/'));
          if (it) { ev.preventDefault(); up(it.getAsFile()); }
        });
        slots[ph.slot] = (p) => {
          const c = cap.value;
          Object.assign(ph, p, { slot: ph.slot, caption: c || p.caption || '' });
          cap.value = ph.caption;
          draw();
        };
        swaps[ph.slot] = (p) => { Object.keys(ph).forEach((k) => { delete ph[k]; }); Object.assign(ph, p); if (cap.value !== (ph.caption || '')) cap.value = ph.caption || ''; draw(); };
        const bP = btn('wr-link', '사진 바꾸기', () => fi.click());
        bP.disabled = isReadOnly;
        card.append(img, cap, bP, fi);
        draw();
        g.append(card);
      });
      me.swapPhoto = (p) => swaps[p.slot](p);
      me.setPhoto = (slot, p) => { slots[slot](p); markEditing(); };
      ps.append(hd, g);
      ed.append(ps);
    }

    /** 합친 글을 다시 그리지 않고 칸에 넣는다. 커서는 쓰던 줄을 따라가고, 그 줄은 화면에서 움직이지 않는다 */
    me.apply = (snap) => {
      const root = document.getElementById('wr-root');
      const act = editors.find((e) => e.ta === document.activeElement);
      const seen = act ? act.caretTop() : null;
      editors.forEach((e) => {
        const v = blocks ? snap.blocks[e.block][e.col] : snap[e.col + 'Text'];
        if (normTxt(v) === normTxt(e.ta.value)) return;
        const [old, fresh] = [mLines(e.ta.value), mLines(v)];
        const eds = lineEdits(old, fresh);
        const move = (pos) => {
          const i = lineIdxFromPos(e.ta.value, pos);
          const c = pos - old.slice(0, i).reduce((a, l) => a + l.length + 1, 0);
          let to = i;
          for (const d of eds) { if (d.e <= i) to += d.put.length - (d.e - d.s); else if (d.s <= i) { to += Math.max(0, d.put.length - (d.e - d.s)); break; } else break; }
          to = Math.min(to, fresh.length - 1);
          return fresh.slice(0, to).reduce((a, l) => a + l.length + 1, 0) + Math.min(c, fresh[to].length);
        };
        const sel = e === act ? [move(e.ta.selectionStart), move(e.ta.selectionEnd)] : null;
        e.ta.value = v;
        if (sel) e.ta.setSelectionRange(sel[0], sel[1]);
        e.syncText();
      });
      if (snap.kpi && me.kpiPaint) {
        Object.keys(kpiPatch).forEach((p) => { if (!(p in snap.kpi)) delete kpiPatch[p]; });
        Object.assign(kpiPatch, snap.kpi);
        me.kpiPaint();
      }
      Object.keys(me.same).forEach((k) => { delete me.same[k]; });
      Object.assign(me.same, snap.same);
      if (init.prog && snap.prog) {
        Object.assign(init.prog, snap.prog);
        Object.keys(prog).forEach((k) => { if (prog[k].value !== snap.prog[k]) prog[k].value = snap.prog[k]; });
      }
      if (init.saf && snap.saf) { Object.assign(init.saf, snap.saf); if (me.safPaint) me.safPaint(); }
      if (photos && snap.photos) snap.photos.forEach((p, i) => { if (JSON.stringify(p) !== JSON.stringify(photos[i])) me.swapPhoto(p); });
      if (seen != null) {
        const dy = act.caretTop() - seen;
        const y0 = root.scrollTop;
        if (dy) { root.scrollTop += dy; if (root.scrollTop === y0) window.scrollBy(0, dy); }
      }
    };
    me.ready = () => {
      if (WR.cmpOpen) drawCmp();
      setCol(WR.mobCol === 'plan' ? 'plan' : 'actual');
      if (!isPhone()) sizers.forEach((f) => f());
    };
    grid.append(navWrap, ed);
    wrap.append(grid);
  }

  /** 글을 □ 소제목 단위로 나눈다. 첫 소제목 앞의 글은 이름이 '' */
  function headParts(text) {
    const out = [{ name: '', lines: [] }];
    normTxt(text).split('\n').forEach((ln) => {
      const m = ln.match(/^\s*[□■◇◆☐▣]\s*(\S.*)$/);
      if (m) out.push({ name: m[1].replace(/\s+/g, ' ').trim(), lines: [] });
      out[out.length - 1].lines.push(ln);
    });
    return out.filter((x) => x.name || x.lines.some((l) => l.trim()));
  }
  /** 전주 계획 가져오기: 이번 주에 이미 고친 파트는 여러 명이 쓰는 글이므로 그대로 두고, 전주 내용 그대로인 파트만 바꾼다 */
  function bringText(now, prevActual, prevPlan, onKeep) {
    const flat = (p) => (p ? p.lines.map((l) => l.trim()).filter(Boolean).join('\n') : '');
    const [N, A, P] = [now, prevActual, prevPlan].map(headParts);
    const find = (L, n) => L.find((x) => x.name === n);
    if (N.every((x) => [flat(find(A, x.name)), flat(find(P, x.name))].includes(flat(x)))) return prevPlan;
    const out = N.map((x) => {
      if (![flat(find(A, x.name)), flat(find(P, x.name))].includes(flat(x))) { onKeep(x.name); return x.lines; }
      const p = find(P, x.name);
      return p ? p.lines : x.lines;
    });
    return out.map((l) => l.join('\n')).join('\n');
  }
  const normLines = (t) => String(t || '').replace(/\r\n/g, '\n').split('\n');

  function noteErr(e) {
    return errKind(e) === 'net' ? '서버에 연결하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 눌러 주세요.' : ((e && e.message) || '메모를 바꾸지 못했습니다.');
  }
  /** 휴대폰: 키보드나 아래 고정 막대가 쓰는 줄을 가리면 그만큼 올린다 */
  /** 노트북: 창 아래에 붙은 비교 칸이 쓰는 줄을 가리지 않게 한다 */
  function keepDock(cell, sp) {
    if (isPhone() || !WR.cmpOpen || !sp || document.activeElement !== cell.ta) return;
    const box = document.querySelector('.is-cmp>.wr-cmpbox');
    const root = document.getElementById('wr-root');
    if (!box || !root) return;
    const [r, b] = [sp.getBoundingClientRect(), box.getBoundingClientRect()];
    if (r.left < b.right && r.right > b.left && r.bottom > b.top - 8 && r.top < b.bottom) root.scrollTop += r.bottom - b.top + 16;
  }
  function keepCaret(cell, sp) {
    if (!isPhone() || !sp || document.activeElement !== cell.ta) return;
    const vv = window.visualViewport;
    const root = document.getElementById('wr-root');
    const barEl = document.querySelector('.wr-edh-act');
    const viewBottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
    const barTop = barEl ? barEl.getBoundingClientRect().top : window.innerHeight;
    const limit = Math.min(viewBottom, barTop > 0 ? barTop : viewBottom) - 12;
    const last = sp.getClientRects();
    const r = last.length ? last[last.length - 1] : sp.getBoundingClientRect();
    const over = r.top + 28 - limit;
    if (over > 0) {
      const b = root.scrollTop;
      root.scrollTop += over;
      if (root.scrollTop === b) window.scrollBy(0, over);
    }
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      document.body.classList.toggle('wr-kb', isPhone() && window.innerHeight - window.visualViewport.height > 140);
      const a = document.activeElement;
      if (a && a.classList && a.classList.contains('wr-ta-fg')) a.dispatchEvent(new Event('focus'));
      else if (document.body.classList.contains('wr-kb') && a && a.tagName === 'INPUT' && a.closest('.wr-ed')) a.scrollIntoView({ block: 'nearest' });
    });
  }

  /** 사진 올리기: 올리는 동안 구역을 옮겨도 원래 구역에 들어간다 */
  async function uploadPhoto(key, sd, file, capOf, img, redraw) {
    const week = reportWeek();
    uploading++;
    img.textContent = '사진 올리는 중';
    try {
      const rs = await resizePhoto(file, 1280, 0.85);
      const b64 = await blobToB64(rs.blob);
      const r = await wrApi(WR.openMode ? 'wr_public_photo_upload' : 'wr_photo_upload', {
        weekStart: week, sectionKey: key, slot: sd.slot, authorName: WR.authorName || '작성자', name: rs.name, mime: 'image/jpeg',
        caption: capOf() || sd.label, width: rs.width, height: rs.height, data: b64,
      }, { flow: '주간보고 사진 업로드' });
      WR.photoCache[`drv:${r.photo.driveFileId}`] = `data:image/jpeg;base64,${b64}`;
      if (reportWeek() !== week || isLocked()) { notifyMsg('사진을 올리는 동안 보고 주차가 바뀌어 넣지 못했습니다. 다시 올려 주세요.', true); return; }
      if (EDT && EDT.key === key && EDT.setPhoto) EDT.setPhoto(sd.slot, r.photo);
      else {
        const snap = clone(currentSnap(key));
        const p = (snap.photos || []).find((x) => Number(x.slot) === sd.slot);
        if (p) Object.assign(p, r.photo, { slot: sd.slot, caption: p.caption || r.photo.caption });
        touch(key, snap);
      }
      notifyMsg(`[${sd.label}] 사진을 올렸습니다. 자동으로 저장됩니다.`);
    } catch (e) {
      redraw();
      notifyMsg(`사진을 올리지 못했습니다. ${errKind(e) === 'net' ? '인터넷 연결을 확인한 뒤 ' : ''}다시 올려 주세요.`, true);
    } finally { uploading--; }
  }

  /** 매출 · 인원 숫자표: 이 화면에서 바꾼 칸만 patch 에 담는다 */
  /** 무재해 현황 표: 숫자만 고친다. 계는 자동으로 더하고, 계의 LTIR 은 Man Hours 로 가중 평균한다. 엑셀의 같은 자리에 들어간다 */
  function buildSafety(t, saf, prevSec, me, isReadOnly, onEdit) {
    const box = h('div', 'wr-saf');
    const hd = h('div', 'wr-phhd');
    hd.append(h('h4', '', '무재해 현황 표'), h('span', 'wr-sub', '숫자를 고치면 기준일이 오늘로 바뀝니다.'));
    const wrapT = h('div', 'wr-safwrap');
    const tbl = h('table', 'wr-saftbl');
    const tr0 = h('tr');
    ['구분'].concat(SAF_COLS.map((c) => c[1])).forEach((x) => { const th = h('th', '', x); th.scope = 'col'; tr0.append(th); });
    const thead = h('thead'); thead.append(tr0);
    const tb = h('tbody');
    const inputs = {};
    const fmt = (k, v) => { const n = safNum(k, v); return n == null ? '' : k === 'ltir' ? n.toFixed(2) : n.toLocaleString('en-US'); };
    t.rows.forEach((r) => {
      const tr = h('tr');
      const th = h('th', '', r.name); th.scope = 'row';
      tr.append(th);
      SAF_COLS.forEach(([k, lb]) => {
        const p = `${r.key}.${k}`;
        const td = h('td');
        const i = h('input');
        i.type = 'text'; i.inputMode = k === 'ltir' ? 'decimal' : 'numeric'; i.maxLength = 14; i.disabled = isReadOnly; i.dataset.fid = 'saf:' + p;
        i.setAttribute('aria-label', `${r.name} ${lb}`);
        i.value = fmt(k, saf[p]);
        i.oninput = () => {
          const bad = i.value.trim() !== '' && safNum(k, i.value) == null;
          i.classList.toggle('bad', bad);
          i.setAttribute('aria-invalid', String(bad));
          if (bad) return; // 숫자가 아니면 앞의 값을 둔다
          const n = safNum(k, i.value);
          if (n === safNum(k, saf[p])) return;
          saf[p] = n == null ? '' : String(n);
          me.stampSafety();
          sum();
          onEdit();
        };
        i.onblur = () => { i.value = fmt(k, saf[p]); i.classList.remove('bad'); i.removeAttribute('aria-invalid'); };
        inputs[p] = [k, i];
        td.append(i);
        tr.append(td);
      });
      tb.append(tr);
    });
    const tot = {};
    if (t.sum) {
      const tr = h('tr', 'sum');
      const th = h('th', '', '계'); th.scope = 'row';
      tr.append(th);
      SAF_COLS.forEach(([k]) => { tot[k] = h('td', ''); tr.append(tot[k]); });
      tb.append(tr);
    }
    const note = h('p', 'wr-safnote');
    const prev = prevSec && prevSec.extra && prevSec.extra.safety ? safOut(safOf(t, prevSec.extra.safety)) : null;
    const sum = () => {
      const v = Object.values(safOut(saf));
      if (t.sum) {
        const add = (k) => (v.every((r) => r[k] == null) ? null : v.reduce((n, r) => n + (r[k] || 0), 0));
        const mh = add('mh');
        const known = v.every((r) => r.ltir != null && r.mh != null);
        const lt = !known ? null : v.every((r) => !r.ltir) ? 0 : mh ? v.reduce((n, r) => n + r.ltir * r.mh, 0) / mh : null;
        ['inj', 'fat', 'mh'].forEach((k) => { tot[k].textContent = fmt(k, add(k)); });
        tot.ltir.textContent = fmt('ltir', lt);
      }
      const old = !!prev && JSON.stringify(safOut(saf)) === JSON.stringify(prev);
      note.textContent = `${old ? '지난주 숫자 그대로입니다. 이번 숫자로 고쳐 주세요. ' : ''}* LTIR : Lost Time Incident Record`;
      note.classList.toggle('old', old);
    };
    me.safPaint = () => { Object.keys(inputs).forEach((p) => { const [k, i] = inputs[p]; if (i !== document.activeElement || safNum(k, i.value) !== safNum(k, saf[p])) i.value = fmt(k, saf[p]); }); sum(); };
    sum();
    tbl.append(thead, tb);
    wrapT.append(tbl);
    box.append(hd, wrapT, note);
    if (WR.goSafety) { WR.goSafety = false; setTimeout(() => { box.scrollIntoView({ block: 'center' }); const [, i] = Object.values(inputs)[2] || []; if (i) i.focus({ preventScroll: true }); }, 60); }
    return box;
  }
  function buildKpi(key, patch, isReadOnly, onEdit) {
    const base = WR.report.commonKpi = WR.report.commonKpi || {};
    const val = (p) => (p in patch ? patch[p] : getPath(base, p));
    const set = (p, v) => {
      if (!(p in patch)) seeKpi(key, p, getPath(base, p));
      if (!kpiUnsure(p) && kpiSame(v, getPath(base, p))) delete patch[p]; else patch[p] = v;
      onEdit();
    };
    const det = h('details', 'wr-kpi-det');
    det.open = !!WR.kpiOpen;
    det.ontoggle = () => { WR.kpiOpen = det.open; };
    const sm = h('summary');
    sm.append(h('b', '', '매출 · 인원 숫자표'), h('span', 'wr-sub', '본사기획 · 본사재무가 함께 씁니다. 합계와 달성률은 자동으로 계산됩니다.'), h('span', 'grow'), ico('down'));
    det.append(sm);
    const body = h('div', 'wr-kpi-body');
    body.append(h('div', 'wr-sub', '고친 숫자는 [저장하기]를 누를 때 저장됩니다.'));
    const all = [];
    const calcs = [];
    const inp = (p, type, step, ph, recalc) => {
      const i = h('input');
      all.push([p, i]);
      i.type = type; i.disabled = isReadOnly; i.dataset.fid = 'kpi:' + p;
      if (step) { i.step = step; i.inputMode = 'decimal'; }
      if (ph) i.placeholder = ph;
      const v = val(p);
      i.value = v ?? (p.startsWith('headcount.') ? 0 : '');
      i.oninput = () => {
        set(p, type === 'text' ? i.value : i.value === '' ? 0 : step === '1' ? Math.round(Number(i.value)) : Number(i.value));
        if (recalc) recalc();
      };
      return i;
    };
    const lab = h('div', 'wr-kpi-lab');
    [['salesMonthLabel', '전월 이름', '2026.11'], ['salesYearLabel', '누계 이름', "'26년 누계"], ['headcountDateLabel', '인원 기준', '11/30기준 (단위 : 명)']].forEach(([p, lb, ph]) => {
      const l = h('label'); l.append(h('span', '', lb), inp(p, 'text', '', ph)); lab.append(l);
    });
    body.append(lab);
    const table = (heads, cls) => {
      const t = h('table', 'wr-kpitbl' + (cls ? ' ' + cls : ''));
      const tr = h('tr'); heads.forEach((x) => tr.append(h('th', '', x)));
      const th = h('thead'); th.append(tr);
      const tb = h('tbody');
      t.append(th, tb);
      const w = h('div', 'wr-kpiw'); w.tabIndex = 0; w.setAttribute('role', 'region'); w.setAttribute('aria-label', heads[0] + ' 표'); w.append(t);
      body.append(w);
      return tb;
    };
    const num = (p) => Number(val(p)) || 0;
    const pct = (a, p) => (p > 0 ? ((a / p) * 100).toFixed(1) + '%' : '-');

    const st = table(['매출 구분 (천 USD)', '전월 계획', '전월 실적', '전월 달성률', '누계 계획', '누계 실적', '누계 달성률']);
    const out = {};
    const calcS = () => {
      const K = ['contract', 'service'];
      const sum = (f) => K.reduce((a, k) => a + num(`sales.${k}.${f}`), 0);
      K.forEach((k) => { out[k + 'm'].textContent = pct(num(`sales.${k}.mAct`), num(`sales.${k}.mPlan`)); out[k + 'y'].textContent = pct(num(`sales.${k}.yAct`), num(`sales.${k}.yPlan`)); });
      const [a, b, c, d] = ['mPlan', 'mAct', 'yPlan', 'yAct'].map(sum);
      out.sum.replaceChildren(h('td', '', '합계'), ...[a.toFixed(1), b.toFixed(1), pct(b, a), c.toFixed(1), d.toFixed(1), pct(d, c)].map((x) => h('td', 'mono', x)));
    };
    [['contract', '도급사업'], ['service', '용역 및 기타사업']].forEach(([k, lb]) => {
      const tr = h('tr');
      const c = (f) => { const td = h('td'); const i = inp(`sales.${k}.${f}`, 'number', '0.01', '', calcS); i.setAttribute('aria-label', `${lb} ${{ mPlan: '전월 계획', mAct: '전월 실적', yPlan: '누계 계획', yAct: '누계 실적' }[f]}`); td.append(i); return td; };
      out[k + 'm'] = h('td', 'mono'); out[k + 'y'] = h('td', 'mono');
      tr.append(h('td', '', lb), c('mPlan'), c('mAct'), out[k + 'm'], c('yPlan'), c('yAct'), out[k + 'y']);
      st.append(tr);
    });
    out.sum = h('tr'); st.append(out.sum);
    calcS();
    calcs.push(calcS);

    const cols = WR.headcountCols || [];
    if (cols.length) {
      const ht = table(['인원 (명)', ...cols.map((c) => c.label), '계'], 'hc');
      const cs = {}; const rs = { ko: h('td', 'mono'), vn: h('td', 'mono') }; const total = h('td', 'mono');
      const calcH = () => {
        const n = (r, c) => num(`headcount.${r}.${c.key}`);
        cols.forEach((c) => { cs[c.key].textContent = String(n('ko', c) + n('vn', c)); });
        const t = ['ko', 'vn'].map((r) => cols.reduce((a, c) => a + n(r, c), 0));
        rs.ko.textContent = String(t[0]); rs.vn.textContent = String(t[1]); total.textContent = String(t[0] + t[1]);
      };
      [['ko', '아국인'], ['vn', '현지인']].forEach(([r, lb]) => {
        const tr = h('tr'); tr.append(h('td', '', lb));
        cols.forEach((c) => { const td = h('td'); const i = inp(`headcount.${r}.${c.key}`, 'number', '1', '', calcH); i.min = '0'; i.setAttribute('aria-label', `${lb} ${c.label}`); td.append(i); tr.append(td); });
        tr.append(rs[r]);
        ht.append(tr);
      });
      const tr = h('tr'); tr.append(h('td', '', '합계'));
      cols.forEach((c) => { cs[c.key] = h('td', 'mono'); tr.append(cs[c.key]); });
      tr.append(total);
      ht.append(tr);
      calcH();
      calcs.push(calcH);
    }
    det.append(body);
    /** 고른 값이나 합친 값을 칸에 다시 적는다 */
    det.paint = () => {
      all.forEach(([p, i]) => { const v = String(val(p) ?? (p.startsWith('headcount.') ? 0 : '')); if (i.value !== v) i.value = v; });
      calcs.forEach((f) => f());
    };
    return det;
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
    hd.append(h('b', '', `AI 맞춤법 검사 : ${sec.name}`), h('span', 'grow'));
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
      const bSaveFix = h('button', 'primary', '선택 항목 반영하고 저장');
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

    const allKeys = WR.sections.map((s) => s.key).filter((k) => !ORG_SECS.has(k)); // 따로 운영하는 법인은 여기서 켜고 끄지 않는다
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
        .filter((x) => x.s && !ORG_SECS.has(x.s.key) && ((x.sc && x.sc.group) || '공통') === grp);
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
    lBox.append(h('b', '', '바로 쓰는 작성 주소'));
    [
      ['설정 연동 기본 링크', '?wr=weekly'],
      ['CM + 현장 전용 고정 링크', '?wr=weekly&scope=cm'],
      [`전체 ${allKeys.length}곳 고정 링크`, '?wr=weekly&scope=all'],
      ...Object.keys(ORGS).map((k) => [`${ORGS[k].name} 전용 링크`, orgLink(k)]),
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
  /** 글에서 파트 하나를 예전 줄로 바꾼다. 지금 글에 없으면 예전 글에서 앞에 있던 파트 뒤에 넣는다. 다른 파트의 줄은 그대로다 */
  function putPart(now, old, k) {
    const L = normTxt(now).split('\n');
    const ps = partsOf(normTxt(now));
    const os = partsOf(normTxt(old));
    const oi = os.findIndex((x) => x.key === k);
    const lines = oi < 0 ? [] : os[oi].lines.slice();
    const cur = ps.find((x) => x.key === k);
    if (cur) {
      if (lines.length) { // 파트 사이의 빈 줄은 지금 글의 것을 둔다
        const tail = (a) => { let n = 0; while (n < a.length && !a[a.length - 1 - n].trim()) n++; return n; };
        const keep = cur.lines.slice(cur.lines.length - tail(cur.lines));
        lines.splice(lines.length - tail(lines), Infinity, ...keep);
      }
      L.splice(cur.at, cur.lines.length, ...lines);
      return L.join('\n');
    }
    if (!lines.length) return now;
    if (!ps.length) return lines.join('\n');
    let at = 0;
    for (let i = oi - 1; i >= 0; i--) {
      const p = ps.find((x) => x.key === os[i].key);
      if (p) { at = p.at + p.lines.length; break; }
    }
    L.splice(at, 0, ...lines);
    return L.join('\n');
  }
  /** 예전 판과 지금 글을 파트별로 견준다. put: 그 파트만 예전 것으로 바꾼 snap 을 만든다. gone: 예전 판에는 없던 파트 */
  function partDiffs(key, old, now) {
    const out = [];
    const sc = schemaFor(key) || {};
    const twin = (a, b) => flatTxt(a) === flatTxt(b);
    const mark = (s, k) => { s.same = Object.assign({}, s.same); if (old.same && old.same[k]) s.same[k] = true; else delete s.same[k]; };
    if (now.blocks) {
      (sc.blocks || []).forEach((b) => {
        const [o, n] = [old, now].map((x) => (x.blocks || {})[b.key] || { actual: '', plan: '' });
        out.push({ label: b.label, diff: !twin(o.actual, n.actual) || !twin(o.plan, n.plan), old: [o.actual, o.plan], now: [n.actual, n.plan], put: (s) => { s.blocks[b.key] = clone(o); mark(s, b.key); } });
      });
    } else {
      const F = ['actualText', 'planText'];
      const has = (t, k) => partsOf(normTxt(t)).some((x) => x.key === k);
      const of = (t, k) => { const x = partsOf(normTxt(t)).find((y) => y.key === k); return x ? x.lines.join('\n').trimEnd() : ''; };
      const keys = [...new Set([old, now].flatMap((x) => F.flatMap((f) => partsOf(normTxt(x[f])).map((y) => y.key))))];
      keys.forEach((k) => {
        const [o, n] = [old, now].map((x) => F.map((f) => of(x[f], k)));
        out.push({
          label: k || (keys.length > 1 ? '맨 앞 글' : '전체'), diff: o.some((t, i) => !twin(t, n[i])), gone: !F.some((f) => has(old[f], k)), old: o, now: n,
          put: (s) => { F.forEach((f) => { s[f] = putPart(s[f], old[f], k); }); mark(s, k); },
        });
      });
    }
    if (now.prog && old.prog) {
      const show = (p) => Object.keys(PROG_LB).filter((k) => sc.hasPlanProgress || !/^plan/.test(k)).map((k) => `${PROG_LB[k]}: ${p[k] === '' ? '(없음)' : Number(p[k])}`).join('\n');
      const [o, n] = [show(old.prog), show(now.prog)];
      out.push({ label: '공정률', diff: o !== n, old: [o], now: [n], put: (s) => { s.prog = clone(old.prog); } });
    }
    if (now.saf && old.saf) {
      const show = (v) => Object.keys(v).map((k) => `${safLabel(key, k).replace('무재해 현황 ', '')}: ${v[k] === '' ? '(없음)' : v[k]}`).join('\n');
      out.push({ label: '무재해 현황 표', diff: JSON.stringify(safOut(old.saf)) !== JSON.stringify(safOut(now.saf)), old: [show(old.saf)], now: [show(now.saf)], put: (s) => { s.saf = clone(old.saf); } });
    }
    if (now.photos && old.photos) {
      const sig = (l) => JSON.stringify(l.map((p) => [p.driveFileId || '', normTxt(p.caption)]));
      out.push({ label: '현장 사진', diff: sig(old.photos) !== sig(now.photos), photos: [old.photos, now.photos], put: (s) => { s.photos = clone(old.photos); mark(s, PHOTO_PART); } });
    }
    return out;
  }
  /** 이력 한 판을 파트별로 보여 준다. 관리자는 파트 하나만 되돌릴 수 있다. 되돌린 글은 보통 저장과 같은 길로 저장하므로 다른 분이 쓰던 글과 합쳐진다 */
  function drawRevParts(box, sec, rv, old, canRestore, back) {
    const key = sec.key;
    captureCurrent();
    const list = partDiffs(key, old, currentSnap(key));
    const dif = list.filter((x) => x.diff);
    const eq = list.filter((x) => !x.diff);
    const top = h('div', 'wr-revtop');
    top.append(btn('', '이력 목록으로', back), h('b', '', `v${rv.version} · ${rv.createdAt || ''} · ${rv.savedBy || '-'}`));
    box.replaceChildren(top);
    if (!dif.length) box.append(h('div', 'dbox note', '지금 글과 같습니다. 되돌릴 파트가 없습니다.'));
    dif.forEach((x) => {
      const card = h('section', 'wr-revcard');
      const hd = h('div', 'wr-revcard-h');
      hd.append(h('b', '', x.label), h('span', 'grow'));
      if (x.gone) hd.append(h('span', 'wr-sub', '이때는 없던 파트입니다'));
      else if (canRestore) {
        const b = btn('', '이 파트만 되돌리기', () => {
          if (isLocked() || !liveSec(key)) return;
          captureCurrent();
          const was = clone(currentSnap(key));
          const s = clone(was);
          x.put(s);
          useSnap(key, s);
          WR.partUndo[key] = { label: x.label, was, now: clone(s) };
          refreshChrome();
          notifyMsg(`[${sec.name}] ${x.label} 파트만 v${rv.version} 내용으로 되돌렸습니다. 다른 파트는 그대로입니다.`);
          drawRevParts(box, sec, rv, old, canRestore, back);
        });
        b.setAttribute('aria-label', `${x.label} 파트만 되돌리기`);
        hd.append(b);
      }
      const g = h('div', 'wr-revgrid');
      const side = (title, i) => {
        const d = h('div');
        d.append(h('b', 'wr-sub', title));
        if (x.photos) {
          const w = h('div', 'wr-revph');
          x.photos[i].forEach((p, n) => {
            const f = h('figure');
            const t = h('div', 'wr-pickph');
            if (p.driveFileId) loadSlotThumb(t, p, key, Number(p.slot ?? n)); else t.textContent = '전주 사진';
            f.append(t, h('figcaption', '', p.caption || '(설명 없음)'));
            w.append(f);
          });
          d.append(w);
        } else {
          const v = i ? x.now : x.old;
          v.forEach((t, n) => {
            if (flatTxt(x.old[n]) === flatTxt(x.now[n])) return; // 같은 칸은 아래에 한 줄로 알린다
            if (v.length > 1) d.append(h('div', 'wr-revcol', n ? '차주 계획' : '금주 실적'));
            const pre = h('div', 'wr-revtxt');
            const other = new Set(normTxt((i ? x.old : x.now)[n]).split('\n').map((l) => l.trim()));
            if (!t.trim()) pre.append(h('span', 'wr-sub', '(비어 있음)'));
            else normTxt(t).split('\n').forEach((l) => pre.append(h('div', l.trim() && !other.has(l.trim()) ? 'wr-cmpdif' : '', l || ' ')));
            d.append(pre);
          });
        }
        return d;
      };
      g.append(side(`v${rv.version} 내용`, 0), side('지금 내용', 1));
      card.append(hd, g);
      const sameCol = x.photos || x.old.length < 2 ? [] : ['금주 실적', '차주 계획'].filter((_, n) => flatTxt(x.old[n]) === flatTxt(x.now[n]));
      if (sameCol.length) card.append(h('div', 'wr-sub wr-revsame', `${sameCol[0]}은 지금과 같습니다.`));
      box.append(card);
    });
    if (eq.length && dif.length) box.append(h('div', 'wr-sub', `지금과 같은 파트: ${eq.map((x) => x.label).join(', ')}`));
    box.scrollIntoView({ block: 'nearest' });
  }
  function revPrev(t) { const td = h('td', 'note'); td.append(h('div', 'wr-revprev', (t || '(비어 있음)').replace(/\n/g, ' '))); return td; }
  /** 만들어진 글을 작성 칸에 넣고 바로 저장한다 */
  function useSnap(key, snap) {
    WR.draftMap[key] = snap;
    WR.dirtyMap[key] = true;
    WR.keepPrev[key] = true; // 바꾸기 전 글을 서버 이력에 남긴다
    delete WR.undo[key];
    lastInputAt[key] = Date.now();
    if (EDT && EDT.key === key) EDT.apply(snap);
    writeLocal(key);
    pushDraft(key);
  }
  /** 파트 되돌리기를 취소한다. 그사이 쓴 글은 지키고 그 파트만 돌려놓는다 */
  function undoPart(key) {
    const u = WR.partUndo[key];
    if (!u || isLocked()) return;
    captureCurrent();
    const mg = mergeSnap(key, [u.now], u.was, currentSnap(key), 'mine');
    delete WR.partUndo[key];
    useSnap(key, Object.assign(mg.snap, { kpi: currentSnap(key).kpi || {} }));
    refreshChrome();
    notifyMsg(`${u.label} 파트를 되돌리기 전 글로 돌려놓았습니다.`);
  }
  async function openRevisionsModal(weekStart, sec) {
    const canRestore = canUndo() && !isLocked();
    let dlg = document.getElementById('wr-revdlg');
    if (dlg) dlg.remove();
    dlg = h('dialog', 'wr-xlsdlg wr-revdlg');
    dlg.id = 'wr-revdlg';

    const hd = h('div', 'mfield-hd');
    hd.append(h('b', '', `[${sec.name}] 수정 이력${canRestore ? ' · 복구' : ''} (${weekStart})`), h('span', 'grow'));
    const xb = h('button', 'icon', '✕'); xb.type = 'button'; xb.onclick = () => dlg.close();
    hd.append(xb);

    const body = h('div', 'mfield-body');
    body.append(h('div', 'note', canRestore ? '[파트 보기]에서 잘못 고친 파트 하나만 되돌릴 수 있습니다. [이 버전 복구]는 구역 전체를 바꿉니다. 바꾸기 전 글은 이력에 남습니다.' : isLocked() ? '마감된 주차라 보기만 됩니다. 복구하려면 관리자가 먼저 마감을 해제해 주세요.' : '보기만 됩니다. 이전 내용으로 되돌리려면 관리자에게 요청해 주세요.'));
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
        const tdAct = h('td', 'wr-revact');
        const bSee = h('button', 'icon', '파트 보기');
        bSee.type = 'button';
        bSee.onclick = async () => {
          bSee.disabled = true;
          try {
            const g = await api('wr_revision_get', { revisionId: rv.id }, { flow: '주간보고 이력' });
            if (!liveSec(sec.key) || reportWeek() !== weekStart) { dlg.close(); return; }
            drawRevParts(listBox, sec, rv, snapOf(Object.assign({}, g.section, { key: sec.key, type: sec.type })), canRestore, () => listBox.replaceChildren(tw));
          } catch (e) { notifyMsg(errKind(e) === 'net' ? '인터넷 연결을 확인한 뒤 다시 눌러 주세요.' : '이력을 불러오지 못했습니다. 잠시 뒤 다시 눌러 주세요.', true); }
          bSee.disabled = false;
        };
        tdAct.append(bSee);
        if (canUndo() && !isLocked()) {
          const bRest = h('button', 'icon', '이 버전 복구');
          bRest.type = 'button';
          bRest.onclick = async () => {
            bRest.disabled = true;
            try {
              captureCurrent();
              if (queue[sec.key]) await queue[sec.key];
              const rr = await api('wr_revision_restore', { revisionId: rv.id }, { flow: '주간보고 복구' });
              captureCurrent();
              if (WR.dirtyMap[sec.key]) { stash(sec.key, WR.draftMap[sec.key], '복구하기 전에 쓰던 글'); clearDraft(sec.key); }
              delete WR.picks[sec.key];
              delete WR.pickUndo[sec.key];
              savePicks(sec.key);
              delete WR.undo[sec.key];
              delete WR.partUndo[sec.key];
              if (rr.section) replaceSec(sec.key, rr.section);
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
          revPrev(rv.actualPreview),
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
    f3.append(cbCopy, document.createTextNode('전주 내용을 미작성 초안으로 자동 복사'));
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
  window.wrCanShow = wrAllowed;
  window.wrHasUnsaved = wrHasUnsaved; // index.html 의 닫기 전 경고가 부른다
})();
