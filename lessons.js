/* lessons.js : 레슨스런드 (Lessons Learned) 화면 (R03-LL, A 창 T014)
   - 상단 3번째 대분류 탭 [레슨스런드] (사내 3종만, 외부 열쇠는 숨김. 서버도 ll_* 를 막는다)
   - 화면 DOM 은 #ll-root 아래, 클래스는 ll- 접두사 (lessons.css 와 짝). 보드 쪽 이름과 겹치지 않게 전역은 ll 로 시작하는 함수 몇 개만 내놓는다
   - 서버 요청 : ll_sites · ll_list (전 현장 1회, since) · ll_get (사례 단건) · ll_media (사진 중계, w480 최대 12건 · w1600 1건) · ll_dl (8MB 조각 내려받기)
   - 그림 주소 : llSrc(drive_file_id, 'w480' | 'w1600'). mediaMode 'direct' 면 드라이브 썸네일 주소, 'proxy' (기본) 면 ll_media 로 받아 Blob 주소
   - 주소 : #lessons · #lessons/{site_id} · #lessons/{site_id}/case-{NN}. 옛 주소 #{site_id}-case-{NN} · #{site_id} 는 새 주소로 바꿔 연다
   계약 : work/t165/API_LESSONS.md, 명세 : work/ll_spec/LL_SPEC.md */
(function(){
'use strict';
const LL_DISC=[['ARCH','건축'],['STR','구조'],['CW','커튼월 · 외장'],['INT','인테리어 · 마감'],['MEP_M','기계'],['MEP_E','전기'],['MEP_P','위생 · 배수'],['FIRE','소방'],['LAND','조경'],['CIVIL','토목'],['TEMP','가설'],['MGMT','현장운영']];
const LL_PHASE=[['DESIGN','설계'],['PROC','구매 · 발주'],['CONST','시공'],['INSP','검측 · 시운전'],['HANDOVER','인계'],['OPER','운영 · 하자']];
const LL_SEV=[['S1','안전 · 구조'],['S2','재시공 · 공기 영향'],['S3','부분 보수'],['S4','경미']];
const LL_CAUSE=[['DWG','도면 오류 · 누락'],['REV','검토 누락'],['COORD','공종 간 협의 부족'],['SPEC','자재 · 사양 부적합'],['WORK','시공 불량'],['INSP','검측 미흡'],['LOCAL','현지 여건'],['CLIENT','발주처 · 운영사 요구']];
const LL_TYPES=[['실패사례','실패사례'],['우수사례','우수사례']];
const LL_KIND={BEFORE:'변경 전',AFTER:'변경 후',PHOTO:'현장 사진',DRAWING:'도면',DATA:'자료',TABLE:'표',DOC:'문서'};
const LL_NONE='__NONE__';
const LL_SITE_RX=/^[a-z0-9][a-z0-9_-]{1,39}$/;
const LL_W480_MAX=12,LL_MEDIA_PAR=3,LL_DL_PAR=4,LL_FAIL_TTL=30000;
const lab=(list,k)=>{const x=list.find(v=>v[0]===k);return x?x[1]:k};
const pad2=n=>String(n).padStart(2,'0');
const escA=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s==null?'':s).toLowerCase().replace(/\s+/g,'');
const q$=(sel,root)=>(root||document).querySelector(sel);
const mb=b=>(Number(b)/1048576).toFixed(1)+' MB';

const LL={
  feats:null,summary:null,          // boot 응답 (feats 없음 = 옛 서버 · data 폴백 : 사내면 탭을 보인다)
  sites:null,cases:null,since:'',mediaMode:'proxy',err:'',errCode:'',setupBusy:false,loadP:null,gen:0,
  route:null,                        // {s:site_id|null, no:번호|null}
  gq:(()=>{try{return sessionStorage.getItem('ll-gq')||''}catch(e){return ''}})(),f:{},   // 전체 검색어 (세션 복원), 현장별 필터 {q,type[],disc[],phase[]}
  from:'site',detailQ:'',            // 상세 진입 출처 ('site' | 'global' | 'xf'), 전 현장 검색 하이라이트용 임시 검색어
  detail:{},detailP:{},detailErr:{},detailFor:{}, // case_id -> 상세 (detailFor = 받을 때의 목록 판, T014 1바퀴 V1R1-01)
  scroll:{},                         // 경로 -> 스크롤 위치
  media:{},mediaWait:{},mediaFail:{},queue:{w480:[],w1600:[]},inflight:0,flushT:0,
  dlBusy:{},dlState:{},lb:null,wantScroll:null,initHash:(typeof location!=='undefined'?location.hash:''),initDone:false,io:null,qT:0,gT:0,
  // T015 · PA-03 : ed = 열린 사례 창, idxCases · idxSince = 역색인용 경량 목록(mode:'index') 및 캐시 판, arch = 관리자 보관 사례 보기,
  //   xf = 밖 → 사례 연결로 거른 목록 {k,v,label}, dmsg = 상세 위 알림 {id,text,kind,stale}, upSeq = 올리기 줄 번호
  ed:null,idxP:null,idxAt:0,idxFresh:false,idxTried:false,idxCases:null,idxSince:'',_ix:null,_ixOf:null,_ixSites:null,arch:false,xf:null,dmsg:null,upSeq:0,
};
window.LL_STATE=LL;   // 시험 · 진단용 (읽기만)

/* ---------- 권한 · 탭 ---------- */
function llAllowed(){
  if(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))return false;
  if(typeof EXTERNAL!=='undefined'&&EXTERNAL)return false;
  if(typeof PERMS==='undefined'||!PERMS||PERMS.external||!PERMS.name)return false;
  if(Array.isArray(LL.feats)&&LL.feats.indexOf('ll')<0)return !!(PERMS.all&&LL.summary&&LL.summary.setupRequired);   // 준비 전 : 관리자에게만 탭 (들어가면 준비 안내)
  return true;
}
function llSyncTab(){
  const t=document.getElementById('tabLL');if(!t)return;
  const ok=llAllowed();t.hidden=!ok;
  if(!ok){llXFill();if(typeof view!=='undefined'&&view==='lessons'){llLbClose();if(typeof showHome==='function')showHome()}return}   // T015 : 역색인 칩도 숨김
  if(!LL.initDone){LL.initDone=true;const r=llParse(LL.initHash);if(r)setTimeout(()=>{if(llAllowed()&&(typeof view==='undefined'||view!=='lessons'))llGoLegacy(r)},0)}
  if(!LL.cases&&!LL.idxCases&&!LL.idxP&&!LL.idxTried)setTimeout(llIdxLoad,0);   // PA-03 : 역색인용 경량 ll_list(mode:'index') + 캐시
  else llXFill();
}
function llSyncPerm(reRender){
  LL._ix=null;LL._ixOf=null;LL._ixSites=null;
  if(!llAllowed()){llXFill();if(typeof view!=='undefined'&&view==='lessons'){llLbClose();if(typeof showHome==='function')showHome()}return}
  llXFill();
  if(reRender&&typeof view!=='undefined'&&view==='lessons')llRender(true);
  if(LL.ed&&!LL.ed.closed&&LL.ed.c&&LL.ed.c.dlg&&LL.ed.c.dlg.open)llEdArea(LL.ed,'links');
}
/* T014 1바퀴 V1R1-04 : 옛 모양 주소 (#{site_id} · #{site_id}-case-NN) 는 등록된 현장일 때만 레슨스런드로 연다 (계약 6-2). 현장 목록이 아직 없으면 ll_sites 1회로 확인하고,
   등록 안 된 낱말 (#foo 등) 이면 지금 화면 (일정표 등) 을 그대로 둔다. 새 주소 (#lessons...) 는 바로 연다 */
function llSiteKnown(id){return !!(LL.sites&&LL.sites.some(s=>s.site_id===id))}
function llGoLegacy(r){
  if(!r.legacy)return llGo(r,{replace:true});
  if(LL.sites){if(llSiteKnown(r.s))llGo(r,{replace:true});return}
  // T014 2바퀴 V1R2-01 : 응답을 기다리는 동안 사용자가 다른 화면으로 옮겼으면 (화면 · 기록 수 · 기록 화면이 달라짐) 응답이 와도 끌고 가지 않는다.
  //   첫 열기에는 일정표가 이미 # 를 떼어 해시 비교만으로는 못 막으므로 지금 화면 상태를 같이 잡아 둔다
  const gen=LL.gen,h=location.hash,snap=()=>[typeof view==='undefined'?'':view,history.length,history.state&&history.state.v].join('|'),s0=snap();
  api('ll_sites',{},{flow:'Lessons Learned',bg:true}).then(rs=>{
    if(gen!==LL.gen||!llAllowed())return;
    if(!LL.sites){LL.sites=Array.isArray(rs&&rs.sites)?rs.sites:[];if(rs&&rs.mediaMode)LL.mediaMode=rs.mediaMode==='direct'?'direct':'proxy'}
    if(llSiteKnown(r.s)&&location.hash===h&&snap()===s0&&(typeof view==='undefined'||view!=='lessons'))llGo(r,{replace:true});
  }).catch(()=>{});
}
function llSetBoot(res){LL.feats=res&&Array.isArray(res.feats)?res.feats.slice():null;LL.summary=res&&res.llSummary&&typeof res.llSummary==='object'?res.llSummary:null}
function llReset(){
  LL.gen++;llLbClose();
  if(LL.ed&&LL.ed.c){const c=LL.ed.c;LL.ed.closed=true;LL.ed=null;try{c.close(true)}catch(e){}}   // T015 : 열쇠가 바뀌면 사례 창도 닫는다
  Object.keys(LL.dlState||{}).forEach(k=>{if(LL.dlState[k])LL.dlState[k].aborted=true});
  LL.idxP=null;LL.idxAt=0;LL.idxFresh=false;LL.idxTried=false;LL.idxCases=null;LL.idxSince='';LL._ix=null;LL._ixOf=null;LL._ixSites=null;LL.arch=false;LL.xf=null;LL.dmsg=null;LL.from='site';LL.detailQ='';
  Object.keys(LL.media).forEach(k=>{try{if(String(LL.media[k]).indexOf('blob:')===0)URL.revokeObjectURL(LL.media[k])}catch(e){}});
  LL.feats=null;LL.summary=null;LL.sites=null;LL.cases=null;LL.since='';LL.err='';LL.errCode='';LL.setupBusy=false;LL.loadP=null;LL.route=null;LL.gq='';LL.f={};
  LL.detail={};LL.detailP={};LL.detailErr={};LL.detailFor={};LL.scroll={};LL.media={};LL.mediaWait={};LL.mediaFail={};LL.queue={w480:[],w1600:[]};LL.inflight=0;LL.dlBusy={};LL.dlState={};
  try{sessionStorage.removeItem('ll-gq');Object.keys(sessionStorage).forEach(k=>{if(k.indexOf('ll-f-')===0)sessionStorage.removeItem(k)})}catch(e){}
  try{const ck=llIdxCacheKey();if(ck)localStorage.removeItem(ck)}catch(e){}
  const t=document.getElementById('tabLL');if(t)t.hidden=true;
  const r=document.getElementById('ll-root');if(r)r.replaceChildren();
  document.body.classList.remove('lessons');
  llXFill();   // T015 : 역색인 칩 숨김
}

/* ---------- 주소 ---------- */
function llParse(h){
  h=String(h||'');let m;
  if(/^#lessons\/?$/i.test(h))return {s:null,no:null};
  if((m=/^#lessons\/([a-z0-9][a-z0-9_-]{1,39})\/?$/i.exec(h))&&!/-case-/i.test(m[1]))return {s:m[1].toLowerCase(),no:null};
  if((m=/^#lessons\/([a-z0-9][a-z0-9_-]{1,39})\/case-(\d{1,6})$/i.exec(h))&&!/-case-/i.test(m[1])&&+m[2]>0)return {s:m[1].toLowerCase(),no:+m[2]};
  if((m=/^#([a-z0-9][a-z0-9_-]{1,39})-case-(\d{1,6})$/i.exec(h))&&!/-case-/i.test(m[1])&&+m[2]>0)return {s:m[1].toLowerCase(),no:+m[2],legacy:true};   // 옛 주소 (사례 먼저)
  if((m=/^#([a-z0-9][a-z0-9_-]{1,39})$/i.exec(h))&&!/-case-/i.test(m[1])&&m[1].toLowerCase()!=='lessons')return {s:m[1].toLowerCase(),no:null,legacy:true};   // 옛 주소 (현장)
  return null;
}
const llHash=r=>'#lessons'+(r&&r.s?'/'+r.s+(r.no?'/case-'+pad2(r.no):''):'');
function llRouteKey(){return LL.route?llHash(LL.route).slice(1):''}
function llNavUrl(st){
  let base='';try{base=location.pathname+location.search}catch(e){return undefined}
  return st&&st.v==='lessons'&&st.ll?base+'#'+st.ll:base;
}

/* ---------- 화면 들어가기 · 나가기 ---------- */
function llRoot(){return document.getElementById('ll-root')}
function llEnterView(){
  if(typeof view!=='undefined')view='lessons';
  if(typeof PREVIEW!=='undefined')PREVIEW=null;
  document.body.classList.remove('home','design','admin','weekly');document.body.classList.add('lessons');
  if(typeof setTabs==='function')setTabs();
}
/** 레슨스런드 경로로 간다. opt.replace = 기록을 새로 쌓지 않음, opt.nav = 뒤로 · 앞으로 가기에서 옴 (기록 손대지 않음) */
function llGo(r,opt){
  opt=opt||{};if(!llAllowed())return false;
  r=r||{s:null,no:null};
  const root=llRoot();
  if(LL.route&&typeof view!=='undefined'&&view==='lessons'&&root&&!root._llWait)LL.scroll[llRouteKey()]=root.scrollTop;   // 떠나는 화면 스크롤 기억 (T015 fix1 V1R1-08 : '불러오는 중' 짧은 화면이면 기억한 자리를 덮지 않음)
  llLbClose();
  if(r.legacy&&LL.sites&&!LL.sites.some(s=>s.site_id===r.s)){r={s:null,no:null};opt.replace=true}   // 등록 안 된 옛 주소는 첫 화면으로
  if(LL.dmsg&&!(r.s&&r.no&&LL.dmsg.id===r.s+'-case-'+pad2(r.no)))LL.dmsg=null;   // T015 : 상세 알림은 그 사례에서만
  LL.route={s:r.s||null,no:r.no||null,legacy:!!r.legacy};
  LL.wantScroll=(opt.nav||opt.restore)?(LL.scroll[llHash(LL.route).slice(1)]||0):0;   // T014 1바퀴 V1R1-06 : 뒤로 · 앞으로 (nav) 와 탭으로 돌아오기 (restore) 만 기억한 자리, 새로 연 화면은 맨 위
  llEnterView();
  if(!opt.nav){
    if(opt.replace||r.legacy){try{history.replaceState(typeof navState==='function'?navState():{v:'lessons',ll:llRouteKey()},'',llNavUrl({v:'lessons',ll:llRouteKey()}))}catch(e){}}
    else if(typeof navPush==='function')navPush();
  }
  LL.route.legacy=false;
  llRender();
  if(!LL.cases||!LL.sites||opt.revalidate)llLoad();   // 경로만 바꿀 때는 다시 받지 않는다. 탭으로 들어올 때만 since 로 확인
  return true;
}
function llFromNav(key){const r=llParse('#'+String(key||'lessons'));if(!llAllowed()){if(typeof showHome==='function')showHome();return}llGo(r||{s:null,no:null},{nav:true})}
function llShow(){   // 탭 누름 : 마지막에 보던 경로 (없으면 첫 화면). 이미 레슨스런드 안이면 첫 화면으로 (연결 거르기도 함께 해제)
  if(typeof view!=='undefined'&&view==='lessons'){
    if(LL.xf||(LL.route&&(LL.route.s||LL.route.no))){LL.xf=null;LL.from='site';llGo({s:null,no:null})}
    return}
  llGo(LL.route||{s:null,no:null},{revalidate:!!LL.cases,restore:true});   // T014 1바퀴 V1R1-06 : 마지막 경로로 돌아오기는 예전처럼 기억한 자리 (restore)
}
function llOnHash(){
  const r=llParse(location.hash);if(!r)return;
  if(!llAllowed())return;
  if(typeof view!=='undefined'&&view==='lessons'&&llRouteKey()===llHash(r).slice(1))return;
  llGoLegacy(r);   // T014 1바퀴 V1R1-04 : 등록 안 된 옛 모양 주소는 가로채지 않음
}

/* ---------- 자료 받기 ---------- */
async function llLoad(force){
  if(!llAllowed())return;
  if(LL.loadP&&!force)return LL.loadP;
  const gen=LL.gen;
  let hadCases=!!LL.cases;
  LL.loadP=(async()=>{
    try{
      const arch=!!(LL.arch&&llAdmin());   // T015 : 관리자 보관 사례 보기
      const pay={};if(LL.since&&LL.cases)pay.since=LL.since;if(force)pay.fresh=true;if(arch)pay.includeArchived=true;
      const sp=force?{fresh:true}:{};if(arch)sp.includeArchived=true;
      const skipList=!force&&!!LL.cases&&LL.idxFresh&&Date.now()-LL.idxAt<120000;LL.idxFresh=false;   // 옛 서버 폴백으로 전체 목록을 이미 받은 경우 2분 내 재사용
      const [rs,rl]=await Promise.all([
        api('ll_sites',sp,{flow:'Lessons Learned',bg:hadCases}),
        skipList?Promise.resolve({same:true,since:LL.since}):api('ll_list',pay,{flow:'Lessons Learned',bg:hadCases})]);
      if(gen!==LL.gen)return;
      LL.sites=Array.isArray(rs.sites)?rs.sites:[];
      if(rs.mediaMode)LL.mediaMode=rs.mediaMode==='direct'?'direct':'proxy';
      if(!rl.same){LL.cases=(Array.isArray(rl.cases)?rl.cases:[]).map(llPrep);LL.since=rl.since||'';llIdxSaveFromCases()}
      else if(rl.since)LL.since=rl.since;
      if(rl.mediaMode)LL.mediaMode=rl.mediaMode==='direct'?'direct':'proxy';
      LL.err='';LL.errCode='';llXFill();   // T015 : 목록이 바뀌면 역색인 칩 다시 셈
    }catch(e){
      if(gen!==LL.gen)return;
      LL.err=(e&&e.message)||'Lessons Learned 자료를 불러오지 못했습니다.';
      LL.errCode=(e&&e.code)||'';
      if(e&&e.code==='LL_FORBIDDEN'){LL.feats=[];llSyncTab()}
    }finally{if(gen===LL.gen){LL.loadP=null;if(typeof view!=='undefined'&&view==='lessons')llRender(true)}}
  })();
  return LL.loadP;
}
function llIsNotReadyErr(){return LL.errCode==='LL_NOT_READY'||String(LL.err||'').indexOf('준비되지 않았습니다')>=0}
function llErrBtns(){
  let h=' <button type="button" class="ll-btn" data-ll-act="retry"'+(LL.setupBusy?' disabled':'')+'>다시 시도</button>';
  if((llIsNotReadyErr()||LL.setupBusy)&&llAdmin()){
    h+=' <button type="button" class="ll-btn" data-ll-act="autosetup"'+(LL.setupBusy?' disabled':'')+'>'+(LL.setupBusy?'저장소 준비 중...':'저장소 자동 준비')+'</button>';
  }
  return h;
}
async function llRunAutoSetup(){
  if(!llAdmin()||LL.setupBusy)return;
  const gen=LL.gen;
  LL.setupBusy=true;
  LL.err='Lessons Learned 저장소와 기초 데이터를 자동으로 준비하는 중입니다...';
  llRender();
  try{
    const r1=await api('ll_auto_setup',{},{flow:'Lessons Learned 자동 준비'});
    if(gen!==LL.gen)return;
    if(Array.isArray(LL.feats)&&LL.feats.indexOf('ll')<0)LL.feats.push('ll');
    LL.summary={ready:true,sites:1,cases:(r1&&r1.cases_count)||71,published:(r1&&r1.cases_count)||71};
    LL.err='드라이브 슬라이드와 첨부 이미지를 매핑하는 중입니다...';
    llRender();
    let mapWarn='';
    try{
      let cursor='',tries=0;
      while(tries++<6){
        const pay=cursor?{site_id:'b3cc1',cursor:cursor}:{site_id:'b3cc1'};
        const mr=await api('ll_map_drive',pay,{flow:'Lessons Learned 드라이브 매핑'});
        if(gen!==LL.gen)return;
        if(mr&&mr.partial&&mr.nextCursor)cursor=mr.nextCursor;
        else break;
      }
    }catch(me){
      mapWarn=(me&&me.message)||'드라이브 파일 매핑을 건너뛰었습니다.';
    }
    if(gen!==LL.gen)return;
    LL.err='';LL.errCode='';LL.sites=null;LL.cases=null;LL.since='';LL.detail={};LL.detailFor={};LL.idxTried=false;
    LL.setupBusy=false;
    await llLoad(true);
    if(gen!==LL.gen)return;
    llSay(mapWarn?'저장소를 준비했습니다. ('+mapWarn+')':'Lessons Learned 저장소 준비와 드라이브 매핑을 마쳤습니다.');
    llRender(true);
  }catch(e){
    if(gen!==LL.gen)return;
    LL.setupBusy=false;
    LL.err=(e&&e.message)||'저장소 자동 준비에 실패했습니다.';
    LL.errCode=(e&&e.code)||'';
    llRender(true);
  }finally{
    if(gen===LL.gen&&LL.setupBusy){LL.setupBusy=false;if(typeof view!=='undefined'&&view==='lessons')llRender(true)}
  }
}
function llPrep(c){
  c=Object.assign({},c);
  c.slides=Array.isArray(c.slides)?c.slides:[];c.discipline=Array.isArray(c.discipline)?c.discipline:[];c.cause=Array.isArray(c.cause)?c.cause:[];
  c.case_no=Number(c.case_no)||0;
  const codes=c.discipline.map(k=>k+' '+lab(LL_DISC,k))
    .concat(c.phase?[c.phase+' '+lab(LL_PHASE,c.phase)]:[])
    .concat(c.severity?[c.severity+' '+lab(LL_SEV,c.severity)]:[])
    .concat(c.cause.map(k=>k+' '+lab(LL_CAUSE,k)));
  c._n=norm([c.title,c.loc,c.meta,c.type,c.search_text||c.snippet||''].concat(codes).join(' '));
  return c;
}
function llSite(id){return (LL.sites||[]).find(s=>s.site_id===id)||null}
function llCasesOf(id){return (LL.cases||[]).filter(c=>c.site_id===id).sort((a,b)=>a.case_no-b.case_no)}
/* T014 1바퀴 V1R1-01 : 상세는 "어느 목록 판을 보고 받았는지" (LL.detailFor) 로 맞춘다. ll_get 판이 목록 판과 달라도 (그 사이 다른 사람이 고침) 받은 상세를 쓰고, 목록 판이 바뀔 때만 한 번 다시 받는다 (무한 재요청 방지) */
function llDetailOk(c){const d=LL.detail[c.case_id];return !!d&&LL.detailFor[c.case_id]===Number(c.version)}
function llGetCase(c){
  const id=c.case_id,have=LL.detail[id];
  if(have&&llDetailOk(c))return Promise.resolve(have);
  if(LL.detailP[id])return LL.detailP[id];
  const gen=LL.gen,ver=Number(c.version);delete LL.detailErr[id];
  return LL.detailP[id]=api('ll_get',{case_id:id},{flow:'Lessons Learned 사례'}).then(r=>{
    if(gen!==LL.gen)return null;
    if(!r||!r.item||typeof r.item!=='object'){LL.detailErr[id]='사례를 불러오지 못했습니다.';return null}   // T014 1바퀴 V1R1-01 : 빈 응답도 끝나게 (다시 시도 버튼)
    LL.detail[id]=r.item;LL.detailFor[id]=ver;return r.item;
  }).catch(e=>{if(gen===LL.gen)LL.detailErr[id]=(e&&e.message)||'사례를 불러오지 못했습니다.';return null})
    .finally(()=>{if(gen===LL.gen)delete LL.detailP[id]});
}

/* ---------- 검색 · 필터 ---------- */
function llFilt(site){
  if(!LL.f[site]){let v=null;try{v=JSON.parse(sessionStorage.getItem('ll-f-'+site)||'null')}catch(e){}
    const arr=x=>Array.isArray(x)?x.filter(s=>typeof s==='string'):[];
    LL.f[site]={q:v&&typeof v.q==='string'?v.q:'',type:arr(v&&v.type),disc:arr(v&&v.disc),phase:arr(v&&v.phase)}}
  return LL.f[site];
}
function llFiltSave(site){try{sessionStorage.setItem('ll-f-'+site,JSON.stringify(LL.f[site]))}catch(e){}}
const llTerms=q=>String(q||'').trim().split(/\s+/).filter(Boolean);
function llRx(q){
  const t=llTerms(q);if(!t.length)return null;
  return new RegExp('('+t.map(w=>[...w.replace(/\s+/g,'')].map(ch=>ch.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('\\s*')).join('|')+')','gi');
}
function llHl(s,r){
  s=String(s==null?'':s);if(!r)return escA(s);
  let o='',i=0;r.lastIndex=0;
  for(const m of s.matchAll(r)){if(!m[0])continue;o+=escA(s.slice(i,m.index))+'<mark class="ll-mark">'+escA(m[0])+'</mark>';i=m.index+m[0].length}
  return o+escA(s.slice(i));
}
function llMatchQ(c,terms){return terms.every(w=>c._n.indexOf(w)>=0)}
function llApply(list,f,skip){
  const terms=llTerms(f.q).map(norm).filter(Boolean);
  return list.filter(c=>{
    if(!llMatchQ(c,terms))return false;
    if(skip!=='type'&&f.type.length&&f.type.indexOf(c.type)<0)return false;
    if(skip!=='disc'&&f.disc.length){
      const okNone=f.disc.indexOf(LL_NONE)>=0&&!c.discipline.length;
      if(!okNone&&!c.discipline.some(d=>f.disc.indexOf(d)>=0))return false;
    }
    if(skip!=='phase'&&f.phase.length){
      const okNone=f.phase.indexOf(LL_NONE)>=0&&!c.phase;
      if(!okNone&&f.phase.indexOf(c.phase)<0)return false;
    }
    return true;
  });
}
function llSnippet(c,r){
  const src=String(c.search_text||'');
  if(r&&src){r.lastIndex=0;const m=r.exec(src);r.lastIndex=0;
    if(m){const a=Math.max(0,m.index-50),b=Math.min(src.length,m.index+m[0].length+90);
      return (a>0?'… ':'')+llHl(src.slice(a,b),r)+(b<src.length?' …':'')}}
  return llHl(String(c.snippet||'').replace(/▸\s*/g,''),r);
}

/* ---------- 그림 (드라이브 파일 ID) ---------- */
/** drive_file_id 의 그림 주소. 이미 받은 것 · 'direct' 모드면 바로 주소, 아니면 '' (llHydrate 가 받아서 채운다) */
function llFailFresh(k){const t=LL.mediaFail[k];if(!t)return false;if(typeof t==='number'&&Date.now()-t>LL_FAIL_TTL){delete LL.mediaFail[k];return false}return true}
function llSrc(id,size){
  if(!id)return '';size=size==='w1600'?'w1600':'w480';
  const k=size+':'+id;if(LL.media[k])return LL.media[k];
  if(LL.mediaMode==='direct'&&!llFailFresh(k))return 'https://drive.google.com/thumbnail?id='+encodeURIComponent(id)+'&sz='+size;
  return '';
}
function llImg(id,size,alt,cls,extra){
  if(!id)return '<span class="ll-noimg '+(cls||'')+'" aria-hidden="true">그림 없음</span>';
  return '<img class="ll-img '+(cls||'')+'" data-ll-id="'+escA(id)+'" data-ll-sz="'+(size==='w1600'?'w1600':'w480')+'" alt="'+escA(alt||'')+'"'+(extra||'')+'>';
}
function llIo(){
  if(LL.io||typeof IntersectionObserver==='undefined')return LL.io;
  LL.io=new IntersectionObserver(es=>{es.forEach(e=>{if(e.isIntersecting){LL.io.unobserve(e.target);llWant(e.target)}})},{root:llRoot(),rootMargin:'600px 0px'});
  return LL.io;
}
function llHydrate(box){
  if(!box)return;const inRoot=!!(llRoot()&&llRoot().contains(box)),io=inRoot?llIo():null;
  box.querySelectorAll('img[data-ll-id]').forEach(im=>{
    if(im.dataset.llDone)return;
    const hi=im.dataset.llHi;
    if(hi&&LL.media['w1600:'+hi]){im.src=LL.media['w1600:'+hi];im.dataset.llDone='1';return}
    const k=im.dataset.llSz+':'+im.dataset.llId;
    if(LL.media[k]){im.src=LL.media[k];im.dataset.llDone='1';if(hi&&!llFailFresh('w1600:'+hi))llQueue(hi,'w1600');return}
    if(llFailFresh(k)&&LL.mediaMode!=='direct'){llImgFail(im);return}
    if(io)io.observe(im);else llWant(im);
  });
}
function llWant(im){
  const id=im.dataset.llId,sz=im.dataset.llSz,k=sz+':'+id,hi=im.dataset.llHi;
  if(hi&&LL.media['w1600:'+hi]){im.src=LL.media['w1600:'+hi];im.dataset.llDone='1';return}
  if(LL.media[k]){im.src=LL.media[k];im.dataset.llDone='1';if(hi&&!llFailFresh('w1600:'+hi))llQueue(hi,'w1600');return}
  const u=llSrc(id,sz);
  if(u){   // direct : 드라이브 주소를 먼저, 실패하면 ll_media 중계
    im.onerror=()=>{im.onerror=null;LL.mediaFail[k]=Date.now();delete im.dataset.llDone;llQueue(id,sz)};
    im.src=u;im.dataset.llDone='1';return}
  llQueue(id,sz);
}
function llQueue(id,sz){
  const k=sz+':'+id;if(LL.mediaWait[k])return;LL.mediaWait[k]=1;
  LL.queue[sz].push(id);
  if(!LL.flushT)LL.flushT=setTimeout(llFlush,30);
}
function llFlush(){
  LL.flushT=0;
  while(LL.inflight<LL_MEDIA_PAR&&(LL.queue.w480.length||LL.queue.w1600.length)){
    // LL-UX-04 : 크게 보기(LL.lb) 가 열려 있을 때만 w1600 최우선, 일반 상세/목록에서는 w480 묶음을 먼저 보내 상단 썸네일이 하단 슬라이드에 막히지 않게 한다
    const sz=LL.lb?(LL.queue.w1600.length?'w1600':'w480'):(LL.queue.w480.length?'w480':'w1600');
    const ids=LL.queue[sz].splice(0,sz==='w480'?LL_W480_MAX:1);
    llMediaReq(ids,sz);
  }
}
async function llMediaReq(ids,sz){
  const gen=LL.gen;LL.inflight++;
  try{
    const r=await api('ll_media',{ids:ids,size:sz},{flow:'Lessons Learned 그림',bg:true});
    if(gen!==LL.gen)return;
    const items=r.items||{};
    for(const id of ids){
      const it=items[id],k=sz+':'+id;
      if(it&&typeof it.data==='string'&&it.data){llPut(k,llB64Blob(it.data,it.mime||'image/jpeg'));continue}
      if(it&&it.deferred){delete LL.mediaWait[k];LL.queue[sz].push(id);LL.mediaWait[k]=1;continue}
      if(it&&(it.pending||it.tooLarge)&&it.fallback==='ll_dl'&&it.dl){
        llDlBlob(Object.assign({},it.dl),null).then(b=>{if(gen!==LL.gen)return;if(b)llPut(k,new Blob([b.data],{type:it.mime||b.mime||'image/jpeg'}));else llFailK(k)});continue}
      llFailK(k);
    }
  }catch(e){if(gen===LL.gen)ids.forEach(id=>llFailK(sz+':'+id))}
  finally{if(gen===LL.gen){LL.inflight--;llFlush()}}
}
function llB64Blob(b64,mime){const bin=atob(b64),a=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)a[i]=bin.charCodeAt(i);return new Blob([a],{type:mime})}
function llPut(k,blob){
  const u=URL.createObjectURL(blob);LL.media[k]=u;delete LL.mediaWait[k];delete LL.mediaFail[k];
  const [sz,id]=[k.slice(0,k.indexOf(':')),k.slice(k.indexOf(':')+1)];
  document.querySelectorAll('#ll-root img[data-ll-id], .ll-win img[data-ll-id]').forEach(im=>{
    if(im.dataset.llId===id&&im.dataset.llSz===sz){
      const hi=im.dataset.llHi;
      if(!(hi&&LL.media['w1600:'+hi])){im.src=u;im.dataset.llDone='1';im.classList.remove('ll-img-err')}
      const fig=im.closest('figure');if(fig){const rb=fig.querySelector('.ll-img-retry');if(rb)rb.remove()}
      if(sz==='w480'&&hi&&!LL.media['w1600:'+hi]&&!llFailFresh('w1600:'+hi))llQueue(hi,'w1600');
    }else if(sz==='w1600'&&im.dataset.llHi===id){
      im.src=u;im.dataset.llDone='1';im.classList.remove('ll-img-err');
      const fig=im.closest('figure');if(fig){const rb=fig.querySelector('.ll-img-retry');if(rb)rb.remove()}
    }
  });
  if(LL.lb&&LL.lb.cur&&LL.lb.cur.id===id&&sz==='w1600')llLbShow();
}
function llFailK(k){
  delete LL.mediaWait[k];LL.mediaFail[k]=Date.now();
  const sz=k.slice(0,k.indexOf(':')),id=k.slice(k.indexOf(':')+1);
  document.querySelectorAll('#ll-root img[data-ll-id], .ll-win img[data-ll-id]').forEach(im=>{if(im.dataset.llId===id&&im.dataset.llSz===sz)llImgFail(im)});
  if(LL.lb&&LL.lb.cur&&LL.lb.cur.id===id)llLbShow();
}
function llImgFail(im){
  im.dataset.llDone='1';im.classList.add('ll-img-err');im.alt='그림을 불러오지 못했습니다';im.removeAttribute('src');
  const fig=im.closest('figure');
  if(fig&&!fig.querySelector('.ll-img-retry')){
    const b=document.createElement('button');b.type='button';b.className='ll-btn ll-img-retry';
    b.dataset.llMretry=im.dataset.llSz+':'+im.dataset.llId;b.textContent='그림 다시 불러오기';
    fig.append(b);
  }
}
function llRetryMedia(sz,id){
  if(!id)return;
  const k=sz+':'+id;delete LL.mediaFail[k];delete LL.mediaWait[k];
  document.querySelectorAll('#ll-root img[data-ll-id], .ll-win img[data-ll-id]').forEach(im=>{
    if(im.dataset.llId===id&&im.dataset.llSz===sz){
      delete im.dataset.llDone;im.classList.remove('ll-img-err');
      const fig=im.closest('figure');if(fig){const rb=fig.querySelector('.ll-img-retry');if(rb)rb.remove()}
    }
  });
  llQueue(id,sz);
  if(LL.lb&&LL.lb.cur&&LL.lb.cur.id===id)llLbShow();
}

/* ---------- 내려받기 (ll_dl 8MB 조각, 화면 이동 중 상태 유지 · 취소) ---------- */
function llDlKey(req){return String(req.target||'')+':'+String(req.site_id||req.att_id||req.drive_file_id||'')}
function llSyncDlUi(){
  const root=llRoot();if(!root)return;
  const syncOne=(btn,key)=>{
    const st=LL.dlState[key];const p=btn.parentNode;if(!p)return;
    const msgEl=p.querySelector('.ll-dls');
    let cx=p.querySelector('.ll-dlx');
    if(st&&st.busy){
      btn.disabled=true;if(msgEl)msgEl.textContent=st.msg||'';
      if(!cx){cx=document.createElement('button');cx.type='button';cx.className='ll-btn ll-dlx';cx.dataset.llDlcancel=key;cx.textContent='취소';p.append(cx)}
    }else{
      btn.disabled=false;if(cx)cx.remove();
      if(st&&st.msg&&msgEl)msgEl.textContent=st.msg;
    }
  };
  root.querySelectorAll('[data-ll-dl]').forEach(b=>syncOne(b,'pptx:'+b.dataset.llDl));
  root.querySelectorAll('[data-ll-att]').forEach(b=>syncOne(b,'attachment:'+b.dataset.llAtt));
}
function llDlCancel(key){
  const st=LL.dlState[key];if(!st)return;
  st.aborted=true;st.busy=false;st.msg='내려받기를 취소했습니다.';
  delete LL.dlBusy[key];llSay('내려받기를 취소했습니다.');llSyncDlUi();
}
async function llDlBlob(req,onp,state){
  const gen=LL.gen;
  const dead=()=>gen!==LL.gen||!!(state&&state.aborted);
  if(dead())return null;
  const first=await api('ll_dl',Object.assign({},req,{start:0}),{flow:'Lessons Learned 내려받기',bg:true});
  if(dead())return null;
  const total=Number(first.total)||0,parts=[];
  const dec=s=>{const bin=atob(s||''),a=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)a[i]=bin.charCodeAt(i);return a};
  const p0=dec(first.data);parts.push([0,p0]);let got=p0.length;if(onp)onp(got,total);
  if(!first.done&&total>p0.length){
    const step=p0.length;if(!step)throw new Error('파일을 받지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
    const starts=[];for(let s=step;s<total;s+=step)starts.push(s);
    let i=0;
    const worker=async()=>{while(i<starts.length&&!dead()){const s=starts[i++];
      const r=await api('ll_dl',Object.assign({},req,{start:s}),{flow:'Lessons Learned 내려받기',bg:true});
      if(dead())return;const a=dec(r.data);if(Number(r.start)!==s)throw new Error('파일 조각 순서가 맞지 않습니다. 다시 시도해 주세요.');
      parts.push([s,a]);got+=a.length;if(onp)onp(got,total)}};
    await Promise.all(Array.from({length:Math.min(LL_DL_PAR,starts.length)},worker));
    if(dead())return null;
  }
  parts.sort((a,b)=>a[0]-b[0]);
  const size=parts.reduce((n,p)=>n+p[1].length,0);
  if(total&&size!==total)throw new Error('받은 파일 크기가 맞지 않습니다. 다시 시도해 주세요.');
  return {data:new Blob(parts.map(p=>p[1])),name:first.name||'',mime:first.mime||'application/octet-stream'};
}
async function llDownload(req,name,btn,msgEl){
  const key=llDlKey(req);if(LL.dlBusy[key])return;LL.dlBusy[key]=1;
  const st=LL.dlState[key]={key:key,busy:true,aborted:false,pct:0,msg:'파일 준비 중 0%'};
  const setMsg=t=>{st.msg=t;if(msgEl&&msgEl.isConnected)msgEl.textContent=t;llSyncDlUi()};
  llSyncDlUi();
  try{
    if(LL.mediaMode==='direct'&&req.fileId){   // direct : 드라이브 내려받기 주소
      const a=document.createElement('a');a.href='https://drive.google.com/uc?export=download&id='+encodeURIComponent(req.fileId);a.target='_blank';a.rel='noopener noreferrer';document.body.append(a);a.click();a.remove();
      st.busy=false;setMsg('새 창에서 내려받기를 시작했습니다.');llSay('새 창에서 내려받기를 시작했습니다.');return}
    const r=Object.assign({},req);delete r.fileId;
    setMsg('파일 준비 중 0%');
    const b=await llDlBlob(r,(g,t)=>{st.pct=t?Math.min(100,Math.round(g/t*100)):0;setMsg('파일 준비 중 '+st.pct+'%')},st);
    if(!b||st.aborted){st.busy=false;if(!st.aborted)setMsg('');return}
    const u=URL.createObjectURL(b.data),a=document.createElement('a');a.href=u;a.download=name||b.name||'download';document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(u),60000);
    st.busy=false;setMsg('내려받았습니다.');llSay((name||b.name||'파일')+' 내려받기를 마쳤습니다.');
  }catch(e){st.busy=false;if(!st.aborted){const m=(e&&e.message)||'파일을 받지 못했습니다. 잠시 뒤 다시 시도해 주세요.';setMsg(m);llSay(m,true)}}
  finally{delete LL.dlBusy[key];st.busy=false;llSyncDlUi()}
}

/* ---------- 그리기 ---------- */
/* T014 1바퀴 V1R1-02 : 다시 그리기 (늦은 ll_list 응답 등) 가 #ll-root 를 통째로 바꿔도 열린 크게 보기는 그대로 둔다 (요소를 다시 붙이고 초점도 되돌림).
   크게 보기가 열려 있는데 다시 그린 화면이 상세가 아니면 (보던 사례가 사라짐) 닫는다 */
function llRender(fromLoad){
  const root=llRoot();if(!root||typeof view==='undefined'||view!=='lessons')return;
  const lb=document.getElementById('ll-lb'),open=!!(LL.lb&&lb&&!lb.hidden);
  const fid=open&&lb.contains(document.activeElement)?document.activeElement.id:'';
  llRenderIn(fromLoad);
  if(lb&&!root.contains(lb))root.append(lb);
  if(open){
    if(!root._llDetail||!q$('.ll-detail .ll-zoom',root))llLbClose();
    else{const n=fid&&document.getElementById(fid);if(n&&document.activeElement!==n)n.focus()}
  }
}
function llRenderIn(fromLoad){
  const root=llRoot();if(!root)return;
  root._llDetail=null;   // T014 1바퀴 V1R1-02 : 상세를 그릴 때만 다시 채운다
  root._llWait=false;    // T014 2바퀴 V1R2-02 : 상세 본문 없이 '불러오는 중' 만 그렸으면 참 (그때는 기억한 스크롤을 쓰지 않고 본문이 그려질 때까지 둔다)
  const r=LL.route||{s:null,no:null};
  llCrumb();
  const key=llRouteKey();
  if(!LL.cases||!LL.sites){
    root.innerHTML='<div class="ll-wrap"><div class="ll-state'+(LL.err?' ll-err':'')+'" role="status">'+(LL.err?escA(LL.err)+llErrBtns():'Lessons Learned 자료를 불러오는 중입니다.')+'</div></div>';
    return}
  const site=r.s?llSite(r.s):null;
  if(r.s&&!site){root.innerHTML='<div class="ll-wrap"><div class="ll-state ll-err" role="status">현장을 찾을 수 없습니다. <button type="button" class="ll-btn" data-ll-act="home">현장 선택으로</button></div></div>';return}
  const keepFocus=document.activeElement&&root.contains(document.activeElement)&&document.activeElement.id;
  const caret=keepFocus&&document.activeElement.selectionStart;
  if(!site)llRenderPick(root);
  else if(r.no)llRenderDetail(root,site,r.no);
  else llRenderList(root,site);
  if(LL.err&&LL.cases){const band=document.createElement('div');band.className='ll-state ll-err ll-band';band.setAttribute('role','status');band.innerHTML=escA(LL.err)+llErrBtns();const w=q$('.ll-wrap',root);if(w)w.prepend(band)}
  if(keepFocus){const n=document.getElementById(keepFocus);if(n){n.focus();try{if(caret!=null)n.setSelectionRange(caret,caret)}catch(e){}}}
  llHydrate(root);
  llSyncDlUi();
  if(LL.wantScroll!=null&&!root._llWait){root.scrollTop=LL.wantScroll;LL.wantScroll=null}   // T014 2바퀴 V1R2-02 : 본문 없는 불러오는 중 화면은 건너뜀. 경로를 바꾼 뒤 첫 내용 그림에서 한 번만 (돌아온 목록은 기억한 자리, 새 화면은 맨 위)
}
function llCrumb(){
  const c=document.getElementById('llcrumb');if(!c)return;
  const r=LL.route||{};const s=r.s&&llSite(r.s);
  let h='';
  if(r.s){h+='<button type="button" class="clink" data-ll-crumb="home">현장 선택</button>';
    h+='<span class="csep">›</span>'+(r.no?'<button type="button" class="clink" data-ll-crumb="site">'+escA(s?s.name:r.s)+'</button><span class="csep">›</span><b>('+pad2(r.no)+')</b>':'<b>'+escA(s?s.name:r.s)+'</b>')}
  else h='<b>현장 선택 · 전체 검색</b>';
  c.innerHTML=h;
}
function llChips(group,list,sel,counts){
  return list.map(([k,t])=>{const on=sel.indexOf(k)>=0,n=counts[k]||0;
    return '<button type="button" class="ll-chip'+(n||on?'':' ll-zero')+'" data-ll-f="'+group+'" data-ll-v="'+escA(k)+'" aria-pressed="'+on+'">'+escA(t)+' <span class="ll-n">'+n+'</span></button>'}).join('');
}
function llCount(list,f,group,get){
  const o={};
  llApply(list,f,group).forEach(c=>{
    const vals=[].concat(get(c)).filter(Boolean);
    if(!vals.length&&(group==='disc'||group==='phase'))o[LL_NONE]=(o[LL_NONE]||0)+1;
    vals.forEach(k=>{o[k]=(o[k]||0)+1});
  });
  return o;
}
function llCard(c,site,r,tag){
  const pages=c.slides.length?'<span>p.'+c.slides.join(', ')+'</span>':'';
  const codes=c.discipline.map(d=>'<span class="ll-tag">'+escA(lab(LL_DISC,d))+'</span>').join('')+(c.phase?'<span class="ll-tag">'+escA(lab(LL_PHASE,c.phase))+'</span>':'');
  return '<button type="button" class="ll-card" data-ll-site="'+escA(c.site_id)+'" data-ll-no="'+c.case_no+'">'
    +llImg(c.thumb_file_id,'w480','','ll-thumb',' loading="lazy"')
    +'<div class="ll-cbody"><div class="ll-top">'+(tag?'<span class="ll-sitetag">'+escA((site&&site.country?site.country+' ':'')+(site?site.name:c.site_id))+'</span>':'')
    +'<span class="ll-no">('+pad2(c.case_no)+')</span><span class="ll-b '+(c.type==='실패사례'?'ll-bad':'ll-good')+'">'+escA(c.type)+'</span>'
    +(c.status==='draft'?'<span class="ll-b ll-draft">임시 저장</span>':'')+(c.status==='archived'?'<span class="ll-b ll-draft">보관됨</span>':'')+(c.has_table?'<span class="ll-tag">표</span>':'')
    +(c.loc?'<span>'+llHl(c.loc,r)+'</span>':'')+pages+codes+'</div>'
    +'<h3 class="ll-ct">'+llHl(c.title,r)+'</h3><p class="ll-snip">'+llSnippet(c,r)+'</p></div></button>';
}
function llRenderPick(root){
  const r=llRx(LL.gq),terms=llTerms(LL.gq).map(norm).filter(Boolean),on=terms.length>0,adm=llAdmin();   // T015 : adm = 관리자 단추
  const kws=[...new Set((LL.sites||[]).flatMap(s=>Array.isArray(s.kw)?s.kw:[]))];
  let body='';
  const xf=LL.xf;   // T015 : 일정표 · 설계도서 칩에서 온 연결 거르기
  if(xf){
    const res=llXCases(xf.k,xf.v).filter(c=>!on||llMatchQ(c,terms)).slice().sort((a,b)=>a.site_id<b.site_id?-1:a.site_id>b.site_id?1:a.case_no-b.case_no);
    body='<div class="ll-xfbar" role="status"><span>⇄ '+escA(xf.label)+' 에 연결된 사례 '+res.length+'건</span> <button type="button" class="ll-btn" data-ll-act="xfclr">거르기 풀기</button></div><div class="ll-list">'
      +(res.length?res.map(c=>llCard(c,llSite(c.site_id),r,true)).join(''):'<div class="ll-empty">연결된 사례가 없습니다.</div>')+'</div>';
  }else if(on){
    const res=(LL.cases||[]).filter(c=>llMatchQ(c,terms)).sort((a,b)=>a.site_id<b.site_id?-1:a.site_id>b.site_id?1:a.case_no-b.case_no);
    body='<p class="ll-count" role="status">전체 '+LL.sites.length+'개 현장에서 '+res.length+'건</p><div class="ll-list">'
      +(res.length?res.map(c=>llCard(c,llSite(c.site_id),r,true)).join(''):'<div class="ll-empty">\''+escA(LL.gq)+'\' 에 맞는 사례가 없습니다. 다른 낱말이나 짧은 낱말로 찾아 보세요.<div class="ll-empty-act"><button type="button" class="ll-btn" data-ll-act="gclr">검색어 지우기</button></div></div>')+'</div>';
  }else{
    body='<p class="ll-count" role="status">등록된 현장 '+LL.sites.length+'곳</p><div class="ll-sites">'+LL.sites.map(s=>{
      const st=s.stats||{},px=s.pptx||{};
      return '<div class="ll-site"><button type="button" class="ll-open" data-ll-site="'+escA(s.site_id)+'">'
        +llImg(s.cover_file_id||s.cover_slide_id,'w480','','ll-cover')
        +'<div class="ll-in"><div class="ll-ctx">'+escA([s.country,s.org,s.date].filter(Boolean).join(' · '))+'</div><h3>'+escA(s.name)+'</h3>'
        +'<div class="ll-nums"><span><b>'+(st.total||0)+'</b>건 사례</span><span><b>'+(st.bad||0)+'</b> 실패</span><span><b>'+(st.good||0)+'</b> 우수</span>'+(s.pages?'<span><b>'+s.pages+'</b>p 원본</span>':'')+(st.draft_count?'<span><b>'+st.draft_count+'</b> 임시</span>':'')+'</div></div></button>'
        +(px.file_id||adm?'<div class="ll-ft">'+(px.file_id?'<button type="button" class="ll-dlb" data-ll-dl="'+escA(s.site_id)+'">PPT 원본 내려받기'+(px.bytes?' · '+mb(px.bytes):'')+'</button><span class="ll-dls" role="status"></span>':'')
          +(adm?'<button type="button" class="ll-btn" data-ll-sedit="'+escA(s.site_id)+'">현장 고치기</button>'+(s.status==='archived'?'<span class="ll-b ll-draft">보관된 현장</span>':''):'')+'</div>':'')+'</div>'}).join('')   // T015 : 관리자만 현장 고치기
      +'<div class="ll-site ll-soon">다른 현장 자료가 들어오면<br>여기에 보입니다.</div></div>';
  }
  root.innerHTML='<div class="ll-wrap"><header class="ll-head"><h1>Lessons Learned</h1><p>전 현장 사례를 한 번에 찾거나, 현장을 골라 들어가세요.</p>'
    +(adm?'<div class="ll-bar"><button type="button" class="ll-btn" data-ll-act="siteadd">현장 추가</button></div>':'')   // T015 : 관리자 전용
    +'<form class="ll-sbox" role="search" data-ll-form="g"><input id="ll-gq" type="search" placeholder="전체 현장 검색 : 예) 방화 충전, 누수, 차음" autocomplete="off" aria-label="전체 현장 사례 검색" value="'+escA(LL.gq)+'"><button type="button" class="ll-clr" data-ll-act="gclr" aria-label="검색어 지우기">×</button></form>'
    +(kws.length?'<div class="ll-bar"><span class="ll-sug">자주 찾는 낱말</span>'+kws.map(k=>'<button type="button" class="ll-kw" data-ll-kw="g">'+escA(k)+'</button>').join('')+'</div>':'')
    +'</header><main class="ll-main" id="ll-gres">'+body+'</main></div>';
}
function llRenderList(root,site,onlyBody){
  const f=llFilt(site.site_id),all=llCasesOf(site.site_id),r=llRx(f.q);
  const res=llApply(all,f);
  const cT=llCount(all,f,'type',c=>c.type),cD=llCount(all,f,'disc',c=>c.discipline),cP=llCount(all,f,'phase',c=>c.phase);
  const uncD=all.filter(c=>!c.discipline.length).length,uncP=all.filter(c=>!c.phase).length;
  const active=f.q.trim()||f.type.length||f.disc.length||f.phase.length;
  const uncBits=[];
  if(f.disc.length&&f.disc.indexOf(LL_NONE)<0&&uncD)uncBits.push('공종 미분류 '+uncD+'건');
  if(f.phase.length&&f.phase.indexOf(LL_NONE)<0&&uncP)uncBits.push('단계 미분류 '+uncP+'건');
  const uncNote=uncBits.length?' <span class="ll-note">'+uncBits.join(' · ')+'은 해당 필터에서 빠집니다. <button type="button" class="ll-btn ll-emini" data-ll-act="incunc">미분류 포함</button></span>':'';
  const listHtml='<p class="ll-count" role="status">'+(active?'찾은 사례 '+res.length+'건 / 전체 '+all.length+'건':'전체 '+all.length+'건')+uncNote+'</p>'
    +'<div class="ll-list">'+(res.length?res.map(c=>llCard(c,site,r,false)).join(''):'<div class="ll-empty">'+(f.q.trim()?'\''+escA(f.q)+'\' 에 맞는 사례가 없습니다. 다른 낱말이나 짧은 낱말로 찾아 보세요.':'조건에 맞는 사례가 없습니다. 필터를 줄여 보세요.')+'<div class="ll-empty-act"><button type="button" class="ll-btn" data-ll-act="freset">조건 모두 지우기</button></div></div>')+'</div>';
  const discList=uncD||f.disc.indexOf(LL_NONE)>=0?LL_DISC.concat([[LL_NONE,'미분류']]):LL_DISC;
  const phaseList=uncP||f.phase.indexOf(LL_NONE)>=0?LL_PHASE.concat([[LL_NONE,'미분류']]):LL_PHASE;
  const splitChips=(list,sel,counts)=>{const pos=[],zero=[];list.forEach(it=>{const k=it[0];if((counts[k]||0)>0||sel.indexOf(k)>=0)pos.push(it);else zero.push(it)});return {pos:pos,zero:zero}};
  const dSp=splitChips(discList,f.disc,cD),pSp=splitChips(phaseList,f.phase,cP);
  const posCnt=dSp.pos.length+pSp.pos.length,zeroCnt=dSp.zero.length+pSp.zero.length;
  const kws=Array.isArray(site.kw)?site.kw:[];
  const prevFl=onlyBody?document.getElementById('ll-filters'):null;
  const wasFoldOpen=!!(prevFl&&prevFl.querySelector('.ll-fl-fold')&&prevFl.querySelector('.ll-fl-fold').open);
  const wasZeroOpen=!!(prevFl&&prevFl.querySelector('.ll-fl-zero')&&prevFl.querySelector('.ll-fl-zero').open);
  const foldOpen=wasFoldOpen||f.disc.length>0||f.phase.length>0;
  const allUnc=all.length>0&&uncD===all.length&&uncP===all.length&&!f.disc.length&&!f.phase.length;
  const posBars=(dSp.pos.length?'<div class="ll-bar" role="group" aria-label="공종"><span class="ll-fh">공종</span>'+llChips('disc',dSp.pos,f.disc,cD)+'</div>':'')
    +(pSp.pos.length?'<div class="ll-bar" role="group" aria-label="단계"><span class="ll-fh">단계</span>'+llChips('phase',pSp.pos,f.phase,cP)+'</div>':'');
  const zeroBars=zeroCnt?'<details class="ll-fl-zero"'+(wasZeroOpen?' open':'')+'><summary>0건 항목 보기 ('+zeroCnt+'개)</summary>'
    +(dSp.zero.length?'<div class="ll-bar" role="group" aria-label="공종 0건"><span class="ll-fh">공종</span>'+llChips('disc',dSp.zero,f.disc,cD)+'</div>':'')
    +(pSp.zero.length?'<div class="ll-bar" role="group" aria-label="단계 0건"><span class="ll-fh">단계</span>'+llChips('phase',pSp.zero,f.phase,cP)+'</div>':'')
    +'</details>':'';
  const kwBar=kws.length?'<div class="ll-bar"><span class="ll-sug">자주 찾는 낱말</span>'+kws.map(k=>'<button type="button" class="ll-kw" data-ll-kw="s">'+escA(k)+'</button>').join('')+'</div>':'';
  const selDP=f.disc.length+f.phase.length;
  const foldLabel=allUnc?'공종 · 단계 분류 입력 전 ('+all.length+'건) · 필터'+(kws.length?' · 키워드':'')+' 펼치기'
    :'공종 · 단계'+(kws.length?' · 키워드':'')+' 필터 ('+posCnt+'개'+(zeroCnt?' · 0건 '+zeroCnt+'개 숨김':'')+')'+(selDP?' : 선택 '+selDP:'');
  const filt='<div class="ll-fl" id="ll-filters">'
    +'<div class="ll-bar" role="group" aria-label="사례 구분"><span class="ll-fh">구분</span><button type="button" class="ll-chip" data-ll-f="type" data-ll-v="" aria-pressed="'+!f.type.length+'">전체</button>'+llChips('type',LL_TYPES,f.type,cT)
    +(active?'<button type="button" class="ll-btn" data-ll-act="freset">조건 지우기</button>':'')+'</div>'
    +'<details class="ll-fl-fold"'+(foldOpen?' open':'')+'><summary>'+escA(foldLabel)+'</summary>'+posBars+zeroBars+kwBar+'</details>'
    +'</div>';
  if(onlyBody){const b=document.getElementById('ll-lres'),fl=document.getElementById('ll-filters');if(b&&fl){fl.outerHTML=filt;b.innerHTML=listHtml;llHydrate(b);return}}
  const st=site.stats||{},px=site.pptx||{};
  const metaTxt=[site.country,site.date,site.org].filter(Boolean).join(' · ');
  root.innerHTML='<div class="ll-wrap"><header class="ll-head ll-head-site">'
    +'<div class="ll-head-top"><button type="button" class="ll-home" data-ll-act="home">← 현장 선택</button>'
    +'<h1>'+escA(site.name)+'</h1>'+(metaTxt?'<span class="ll-head-meta">'+escA(metaTxt)+'</span>':'')
    +'<span class="ll-stats-inline"><b>'+(st.total||0)+'</b>건 (실패 <b>'+(st.bad||0)+'</b> · 우수 <b>'+(st.good||0)+'</b>'+(site.pages?' · '+site.pages+'p':'')+')</span></div>'
    +'<div class="ll-bar ll-head-acts">'+(site.status!=='archived'?'<button type="button" class="ll-btn" data-ll-act="new">새 사례 등록</button>':'')
    +'<button type="button" class="ll-btn" data-ll-act="csv">목록 CSV</button>'
    +(px.file_id?'<button type="button" class="ll-dlb" data-ll-dl="'+escA(site.site_id)+'">PPT 원본 내려받기'+(px.bytes?' · '+mb(px.bytes):'')+'</button><span class="ll-dls" role="status"></span>':'')
    +(llAdmin()?'<button type="button" class="ll-btn" data-ll-act="archtoggle" aria-pressed="'+!!LL.arch+'">보관 사례 '+(LL.arch?'숨기기':'보기')+'</button>':'')+'</div>'
    +'<form class="ll-sbox" role="search" data-ll-form="s"><input id="ll-q" type="search" placeholder="낱말 검색 : 예) 커튼월 충전재, 차음, 수영장 배수" autocomplete="off" aria-label="사례 검색" value="'+escA(f.q)+'"><button type="button" class="ll-clr" data-ll-act="clr" aria-label="검색어 지우기">×</button></form>'
    +filt
    +'</header><main class="ll-main" id="ll-lres">'+listHtml+'</main></div>';
}
function llNavList(site){   // 이전 · 다음 : 지금 필터 결과 안에서 (사례가 결과에 없으면 현장 전체)
  const all=llCasesOf(site.site_id),res=llApply(all,llFilt(site.site_id));
  return res.some(c=>c.case_no===(LL.route&&LL.route.no))?res:all;
}
function llRenderDetail(root,site,no){
  const c=llCasesOf(site.site_id).find(x=>x.case_no===no);
  const backAct=LL.from==='global'||(LL.from==='xf'&&LL.xf)?'backfrom':'list';
  const backTxt=LL.from==='global'?'← 전체 검색 결과로':(LL.from==='xf'&&LL.xf?'← 연결 사례 목록으로':'← 목록으로');
  const head='<div class="ll-wrap ll-detail"><button type="button" class="ll-back" data-ll-act="'+backAct+'">'+backTxt+'</button>';
  if(!c){root.innerHTML=head+'<div class="ll-state ll-err" role="status">사례를 찾을 수 없습니다.</div></div>';return}
  const d=LL.detail[c.case_id];
  let dErr='';
  if(!llDetailOk(c)){   // T014 1바퀴 V1R1-01 : 판 비교는 llDetailOk (받은 상세의 판이 목록과 달라도 다시 받지 않음)
    const err=LL.detailErr[c.case_id];
    if(!err){const gen=LL.gen;llGetCase(c).then(()=>{if(gen===LL.gen&&view==='lessons'&&LL.route&&LL.route.s===site.site_id&&LL.route.no===no)llRender(true)})}
    // T014 2바퀴 V1R2-03 : 예전 판 상세가 있으면 (목록 판만 바뀜) 그 본문을 그대로 그리고 새 판은 뒤에서 받아 바꾼다 ('불러오는 중' 으로 지우지 않음 · 크게 보기 유지)
    if(!d){
      root.innerHTML=head+'<div class="ll-top ll-dtop"><span class="ll-no">('+pad2(c.case_no)+')</span><span class="ll-b '+(c.type==='실패사례'?'ll-bad':'ll-good')+'">'+escA(c.type)+'</span></div><h2 class="ll-dh">'+escA(c.title)+'</h2>'
        +'<div class="ll-state'+(err?' ll-err':'')+'" role="status">'+(err?escA(err)+' <button type="button" class="ll-btn" data-ll-act="dretry">다시 시도</button>':'사례를 불러오는 중입니다.')+'</div></div>';
      root._llWait=true;   // T014 2바퀴 V1R2-02 : 본문이 없는 짧은 화면에서는 기억한 스크롤을 쓰지 않는다
      return}
    dErr=err||'';
  }
  const r=llRx(LL.from==='global'||LL.from==='xf'?LL.detailQ:llFilt(site.site_id).q);
  const secs=(Array.isArray(d.sections)?d.sections:[]).map((s,k)=>{
    const tables=Array.isArray(s.tables)?s.tables:[],body=Array.isArray(s.body)?s.body:[];
    return '<section class="ll-sec'+(tables.length||k>=4?' ll-wide':'')+'">'+(s.h?'<h4><i>'+(k+1)+'</i>'+llHl(s.h,r)+'</h4>':'')+'<div class="ll-bd">'
      +body.map(b=>String(b).split('\n').map(l=>'<p>'+llHl(l,r)+'</p>').join('')).join('')
      +tables.map(t=>Array.isArray(t)&&t.length?'<div class="ll-tw"><table class="ll-table"><thead><tr>'+(t[0]||[]).map(h=>'<th>'+llHl(h,r)+'</th>').join('')+'</tr></thead><tbody>'
        +t.slice(1).map(row=>'<tr>'+(Array.isArray(row)?row:[]).map(x=>'<td>'+llHl(x,r)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'').join('')
      +'</div></section>'}).join('');
  const caps=Array.isArray(d.captions)?d.captions:[];
  const atts=(Array.isArray(d.attachments)?d.attachments:[]).filter(a=>a&&a.drive_file_id&&a.asset_type!=='table');
  const imgs=atts.filter(a=>!a.mime||String(a.mime).indexOf('image/')===0),docs=atts.filter(a=>a.mime&&String(a.mime).indexOf('image/')!==0);
  const slides=(Array.isArray(d.slide_images)&&d.slide_images.length?d.slide_images:(c.slides||[]).map(p=>({page:p})));
  const list=llNavList(site),i=list.findIndex(x=>x.case_no===no),prev=list[i-1],next=list[i+1];
  const codes=(d.discipline||[]).map(x=>'<span class="ll-tag">'+escA(lab(LL_DISC,x))+'</span>').join('')
    +(d.phase?'<span class="ll-tag">'+escA(lab(LL_PHASE,d.phase))+'</span>':'')
    +(d.severity?'<span class="ll-b ll-bad">심각도 · '+escA(lab(LL_SEV,d.severity))+'</span>':'')
    +(Array.isArray(d.cause)?d.cause:[]).map(x=>'<span class="ll-tag">원인 · '+escA(lab(LL_CAUSE,x))+'</span>').join('');
  let locHtml='';
  if(d.meta){
    if(d.loc&&String(d.meta).indexOf(String(d.loc))<0){
      locHtml='<span>'+(d.excel_no?'엑셀 No.'+escA(d.excel_no)+' | ':'')+'위치 : '+llHl(d.loc,r)+'</span>';
    }else locHtml='<span>'+llHl(d.meta,r)+'</span>';
  }else if(d.loc)locHtml='<span>'+llHl(d.loc,r)+'</span>';
  const dm=LL.dmsg&&LL.dmsg.id===c.case_id?LL.dmsg:null;   // T015 : 보관 · 복원 결과 · 거절 알림
  const rawLk=Array.isArray(d.links)?d.links:[];
  const lk=rawLk.filter(llLinkAllowed);   // T018 (2-A) : 열람자 현장 권한 밖 설계도서 연결 숨김
  const hidLk=Math.max(Number(d.hidden_links_count)||0,rawLk.length-lk.length);
  root.innerHTML=head
    +llDetailActs(d)   // T015 : [고치기] (item.can.edit) · 관리자 [보관] / [복원]
    +(dm?'<div class="ll-state ll-band'+(dm.kind==='bad'?' ll-err':'')+'" role="status">'+escA(dm.text)+(dm.stale?' <button type="button" class="ll-btn" data-ll-act="dfresh">새로 고침</button>':'')+'</div>':'')
    +(dErr?'<div class="ll-state ll-err ll-band" role="status">'+escA(dErr)+' <button type="button" class="ll-btn" data-ll-act="dretry">다시 시도</button></div>':'')   // T014 2바퀴 V1R2-03 : 새 판을 못 받았으면 예전 본문 위에 알림만
    +'<div class="ll-top ll-dtop"><span class="ll-no">('+pad2(d.case_no)+')</span><span class="ll-b '+(d.type==='실패사례'?'ll-bad':'ll-good')+'">'+escA(d.type)+'</span>'+(d.status==='draft'?'<span class="ll-b ll-draft">임시 저장</span>':'')+(d.status==='archived'?'<span class="ll-b ll-draft">보관됨</span>':'')
    +locHtml+((d.slides||[]).length?'<span>원본 p.'+d.slides.join(', ')+'</span>':'')+codes+'</div>'
    +'<h2 class="ll-dh">'+llHl(d.title,r)+'</h2>'
    +(lk.length||hidLk?'<div class="ll-links"><span class="ll-lh">연결</span>'+lk.map((l,k)=>'<button type="button" class="ll-xgo" data-ll-xi="'+k+'" title="눌러서 열기">'+escA(llLinkText(l))+'</button>').join('')+(hidLk?'<span class="ll-note ll-lk-hid">접근 권한 외 연결 '+hidLk+'건 숨김</span>':'')+'</div>':'')   // T015 · LL-UX-01
    +(secs?'<div class="ll-grid">'+secs+'</div>':'<p class="ll-note">본문 없이 사진 설명만 있는 사례입니다.</p>')
    +(caps.length?'<div class="ll-caps">'+caps.map(x=>Array.isArray(x)?'<span><b>'+escA(LL_KIND[x[0]]||x[0]||'')+'</b>'+llHl(x[1],r)+'</span>':'').join('')+'</div>':'')
    +(imgs.length?'<h3 class="ll-h3">사진 · 도면 '+imgs.length+'장</h3><div class="ll-atts">'+imgs.map((a,k)=>'<figure class="ll-att"><button type="button" class="ll-zoom" data-ll-lb="att" data-ll-i="'+k+'" aria-label="크게 보기 : '+escA(a.caption||'')+'">'
      +llImg(a.thumb_file_id||a.drive_file_id,'w480',a.caption||'',' ll-athumb',' loading="lazy"')+'</button><figcaption><b>'+escA(LL_KIND[a.kind]||a.kind||'')+'</b> '+llHl(a.caption||'',r)+'</figcaption></figure>').join('')+'</div>':'')
    +(docs.length?'<div class="ll-docs">'+docs.map(a=>{const isPdf=String(a.mime||'').indexOf('pdf')>=0||/\.pdf$/i.test(String(a.file||''));return '<span class="ll-doc"><button type="button" class="ll-btn" data-ll-att="'+escA(a.att_id)+'" data-ll-fid="'+escA(a.drive_file_id||'')+'" data-ll-fnm="'+escA(a.file||'')+'">'+escA(a.caption||a.file||'첨부')+(isPdf?' · PDF':'')+(a.bytes?' · '+mb(a.bytes):'')+' 내려받기</button><span class="ll-dls" role="status"></span></span>'}).join('')+'</div>':'')
    +(slides.length?'<h3 class="ll-h3">원본 슬라이드</h3><div class="ll-slides">'+slides.map((s,k)=>'<figure><button type="button" class="ll-zoom" data-ll-lb="slide" data-ll-i="'+k+'" aria-label="원본 슬라이드 '+escA(s.page)+'쪽 크게 보기">'
      +llImg(s.thumb_file_id||s.slide_file_id,s.thumb_file_id?'w480':'w1600','원본 슬라이드 '+s.page+'쪽','ll-slide',' loading="lazy"'+(s.thumb_file_id&&s.slide_file_id?' data-ll-hi="'+escA(s.slide_file_id)+'"':''))+'</button><figcaption>원본 슬라이드 '+escA(s.page)+(site.pages?' / '+site.pages:'')+'</figcaption></figure>').join('')+'</div>':'')
    +'<div class="ll-nav">'+(prev?'<button type="button" class="ll-back" data-ll-go="'+prev.case_no+'">← ('+pad2(prev.case_no)+') 이전 사례</button>':'<span></span>')+(next?'<button type="button" class="ll-back" data-ll-go="'+next.case_no+'">('+pad2(next.case_no)+') 다음 사례 →</button>':'')+'</div></div>';
  root._llDetail={imgs:imgs,slides:slides,site:site,d:d,c:c,links:lk};   // T015 · T018 : d · c · links(권한 필터 후) = [고치기] · 보관 · 연결 칩이 쓰는 상세
}

/* ---------- 크게 보기 (라이트박스) ---------- */
function llLbToggleZoom(ev,force){
  const lb=document.getElementById('ll-lb'),im=document.getElementById('ll-lbimg'),zb=document.getElementById('ll-lbz');
  if(!lb||!im||!im.getAttribute('src')||im.hidden)return;
  const cur=lb.classList.contains('ll-z'),next=force===undefined?!cur:!!force;
  if(next===cur)return;
  lb.classList.toggle('ll-z',next);
  if(zb){zb.setAttribute('aria-pressed',String(next));zb.textContent=next?'-':'+';zb.setAttribute('aria-label',next?'원래 크기':'확대')}
  const sc=document.getElementById('ll-lbsc');
  if(next&&sc){
    if(ev&&typeof ev.clientX==='number'){
      const rc=im.getBoundingClientRect(),fx=rc.width?(ev.clientX-rc.left)/rc.width:0.5,fy=rc.height?(ev.clientY-rc.top)/rc.height:0.5;
      sc.scrollLeft=fx*im.offsetWidth-sc.clientWidth/2+im.offsetLeft;
      sc.scrollTop=fy*im.offsetHeight-sc.clientHeight/2+im.offsetTop;
    }else{
      sc.scrollLeft=Math.max(0,(im.offsetWidth-sc.clientWidth)/2);
      sc.scrollTop=Math.max(0,(im.offsetHeight-sc.clientHeight)/2);
    }
  }else if(sc)sc.scrollTo(0,0);
}
function llLbEnsure(){
  let lb=document.getElementById('ll-lb');if(lb)return lb;
  lb=document.createElement('div');lb.id='ll-lb';lb.className='ll-lb';lb.hidden=true;lb.setAttribute('role','dialog');lb.setAttribute('aria-modal','true');lb.setAttribute('aria-label','크게 보기');
  lb.innerHTML='<div class="ll-lbsc" id="ll-lbsc"><img id="ll-lbimg" alt=""><div class="ll-lbwait" id="ll-lbwait" role="status"></div><button type="button" class="ll-btn ll-lbretry" id="ll-lbretry" hidden>그림 다시 불러오기</button></div>'
    +'<button type="button" class="ll-lbz" id="ll-lbz" aria-label="확대" aria-pressed="false" title="확대/축소 (+ / -)">+</button>'
    +'<button type="button" class="ll-lbx" id="ll-lbx" aria-label="닫기">×</button><button type="button" class="ll-lbp" id="ll-lbp" aria-label="이전">‹</button><button type="button" class="ll-lbn" id="ll-lbn" aria-label="다음">›</button><div class="ll-lbc" id="ll-lbc"></div>';
  llRoot().append(lb);
  let pd=null,sw=null;
  lb.addEventListener('pointerdown',e=>{pd={x:e.clientX,y:e.clientY}});
  lb.addEventListener('touchstart',e=>{if(e.touches&&e.touches.length===1&&!lb.classList.contains('ll-z'))sw={x:e.touches[0].clientX,y:e.touches[0].clientY};else sw=null},{passive:true});
  lb.addEventListener('touchend',e=>{
    if(!sw||!e.changedTouches||!e.changedTouches.length||lb.classList.contains('ll-z')){sw=null;return}
    const dx=e.changedTouches[0].clientX-sw.x,dy=e.changedTouches[0].clientY-sw.y;sw=null;
    if(Math.abs(dx)>=50&&Math.abs(dx)>Math.abs(dy)*1.5)llLbStep(dx<0?1:-1);
  },{passive:true});
  lb.addEventListener('click',e=>{const t=e.target;
    if(t.closest('#ll-lbx'))return llLbClose();
    if(t.closest('#ll-lbz'))return llLbToggleZoom(null);
    if(t.closest('#ll-lbp'))return llLbStep(-1);
    if(t.closest('#ll-lbn'))return llLbStep(1);
    if(t.closest('#ll-lbretry')){const cur=LL.lb&&LL.lb.cur;if(cur&&cur.id)llRetryMedia('w1600',cur.id);return}
    if(t.id==='ll-lbwait')return;
    if(pd&&Math.hypot(e.clientX-pd.x,e.clientY-pd.y)>8)return;   // 확대 드래그/스크롤 뒤 배경 클릭 오작동 방지
    if(t.id==='ll-lbimg'){llLbToggleZoom(e);return}
    if(t===lb||t.id==='ll-lbsc')llLbClose()});
  return lb;
}
function llLbOpen(kind,idx,from){
  const root=llRoot(),D=root&&root._llDetail;if(!D)return;
  const items=kind==='slide'?D.slides.map(s=>({id:s.slide_file_id||'',label:'원본 슬라이드 '+s.page+(D.site.pages?' / '+D.site.pages:'')}))
    :D.imgs.map(a=>({id:a.drive_file_id,label:(LL_KIND[a.kind]||a.kind||'')+' '+(a.caption||'')}));
  if(!items.length)return;
  LL.lb={items:items,i:Math.max(0,Math.min(items.length-1,idx)),from:from||null,cur:null,kind:kind,idx:idx};   // kind · idx : 다시 그려 from 이 바뀌어도 초점을 돌려줄 단추 (T014 1바퀴 V1R1-02)
  const lb=llLbEnsure();lb.hidden=false;llLbShow();
  const x=document.getElementById('ll-lbx');if(x)x.focus();
}
function llLbShow(){
  const L=LL.lb;if(!L)return;const it=L.items[L.i];L.cur=it;
  const lb=document.getElementById('ll-lb'),im=document.getElementById('ll-lbimg'),w=document.getElementById('ll-lbwait'),rb=document.getElementById('ll-lbretry'),zb=document.getElementById('ll-lbz');if(!lb)return;
  lb.classList.remove('ll-z');
  if(zb){zb.setAttribute('aria-pressed','false');zb.textContent='+';zb.setAttribute('aria-label','확대')}
  const k='w1600:'+it.id,u=it.id?(LL.media[k]||llSrc(it.id,'w1600')):'';
  im.onerror=null;
  let failed=false;
  if(u){
    if(!LL.media[k])im.onerror=()=>{   // T014 1바퀴 V1R1-05 : direct 드라이브 주소가 실패하면 ll_media (w1600) 로 폴백 (계약 2-4)
      im.onerror=null;LL.mediaFail[k]=Date.now();if(!LL.lb||LL.lb.cur!==it)return;
      im.removeAttribute('src');im.hidden=true;w.textContent='그림을 불러오는 중입니다.';if(rb)rb.hidden=true;llQueue(it.id,'w1600')};
    im.src=u;im.hidden=false;w.textContent=''}
  else{im.removeAttribute('src');im.hidden=true;
    failed=!it.id||(llFailFresh(k)&&!LL.mediaWait[k]);
    w.textContent=failed?'그림을 불러오지 못했습니다.':'그림을 불러오는 중입니다.';
    if(it.id&&!llFailFresh(k))llQueue(it.id,'w1600')}
  if(rb)rb.hidden=!(failed&&it.id);
  if(zb)zb.hidden=im.hidden;
  im.alt=it.label;
  document.getElementById('ll-lbc').textContent=it.label+(L.items.length>1?' · '+(L.i+1)+'/'+L.items.length:'')+(im.hidden?'':' · 그림을 누르거나 + 키로 확대');
  document.getElementById('ll-lbp').hidden=document.getElementById('ll-lbn').hidden=L.items.length<2;
  const sc=document.getElementById('ll-lbsc');if(sc)sc.scrollTo(0,0);
}
function llLbStep(d){const L=LL.lb;if(!L||L.items.length<2)return;L.i=(L.i+d+L.items.length)%L.items.length;llLbShow()}
function llLbClose(){
  const lb=document.getElementById('ll-lb');const L=LL.lb;LL.lb=null;
  if(!lb||lb.hidden)return;lb.hidden=true;
  if(L&&L.from&&document.contains(L.from))L.from.focus();
  else if(L&&L.kind){const b=q$('#ll-root [data-ll-lb="'+L.kind+'"][data-ll-i="'+(+L.idx||0)+'"]');if(b)b.focus()}   // T014 1바퀴 V1R1-02
}

/* ---------- T015 : 쓰기 (사례 등록 · 수정 창, 다중 첨부 올리기, 관리자 보관 · 복원 · 현장 추가 · 수정, ⇄ 연결 칩 · 역색인) ----------
   계약 : work/t165/API_LESSONS.md 4-3 · 4-6 · 4-7 · 4-8 · 5 · 6-1. 쓰기 요청 (ll_save · ll_upload · ll_up_start · ll_up_chunk · ll_archive · ll_site_save) 은 API_READ 밖 (자동 재시도 0).
   창 = 보드 공통 uiWin (기본 폭 1100px, 머리줄 [저장] [✕] 만, 아래 저장 줄 없음). 사례 상세 화면이 읽기 보기이고 [고치기] 로 이 창을 연다.
   STALE · REV_REQUIRED = 창 띠 (staleMsg) + [새로 고침] : 같은 판으로 다시 보내지 않고, 새 판을 받은 뒤 내가 고친 칸과 방금 올린 pending 첨부 (att_id) 를 다시 얹는다 */
const LL_SECK=[['PROBLEM','관련내용 및 문제점'],['ACTION','조치내용'],['RESULT','조치결과 및 진행상태'],['LESSON','시사점'],['SUMMARY','주요 내용'],['EXTRA','그 외 · 표 · 검토']];
const LL_AKIND=['BEFORE','AFTER','PHOTO','DRAWING','DATA','DOC'];   // 첨부 구분 6종 (TABLE 은 고를 수 없음, 서버 보호와 같음)
const LL_LKIND={project:'일정표',design:'설계도서',drawing:'도면',issue:'검토의견',case:'사례'};
const LL_EXT=['jpg','jpeg','png','webp','pdf'],LL_MIME={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',pdf:'application/pdf'};
const LL_SMALL=8388608,LL_MAXUP=50*1048576,LL_UP_PAR=3,LL_THUMB_MAX=120*1024;   // 8MB 이하 = ll_upload (3개 병렬), 8MB 초과 ~ 50MB = 이어올리기 (8MB 조각 순차)
const LL_RESERVED=['_lib','__proto__','constructor','prototype','lessons'];
const llJ=x=>JSON.stringify(x);
const llClone=x=>JSON.parse(JSON.stringify(x));
const llCleanTxt=s=>String(s==null?'':s).trim();   // T015 : 연결 이름 (설계도서 기록 제목) 의 금지 문자는 서버 정규화 (normalizedCount) 에 맡긴다 (화면 코드에는 이스케이프 표기도 두지 않는다, t003)

function llP(){return (typeof PERMS!=='undefined'&&PERMS)||{}}
function llAdmin(){return llAllowed()&&llP().all===true}
function llStaffP(){const p=llP();return p.all===true||p.role==='관리자'||p.role==='설계파트'}
function llActor(){const p=llP();return String(p.name||'')+(p.org&&p.org!=='사내'?' ('+p.org+')':'')}
/** [고치기] : 서버가 준 item.can.edit, 없으면 admin · staff 전체 + cm 본인 작성분 (K02) */
function llCanEdit(d){if(!d||!llAllowed()||d.status==='archived')return false;if(d.can&&typeof d.can.edit==='boolean')return d.can.edit;return llStaffP()||(!!d.created_by&&d.created_by===llActor())}
const LL_DESIGN_LK={design:1,drawing:1,issue:1};
function llPermSites(){const p=llP();if(Array.isArray(p.sites))return p.sites;if(typeof DS!=='undefined'&&DS&&DS.perm&&Array.isArray(DS.perm.sites))return DS.perm.sites;return null}
function llSiteOk(site){if(!llAllowed())return false;const s=String(site||'').trim();if(!s)return false;const sites=llPermSites();if(sites)return sites.indexOf('*')>=0||sites.indexOf(s)>=0;return llP().all===true}
function llLinkAllowed(l){if(!l||!l.kind)return false;if(!LL_DESIGN_LK[l.kind])return true;const p=l.kind==='design'?(l.project||l.ref):l.project;return llSiteOk(p)}
function llSay(t,bad){if(typeof setSave==='function')setSave(t,!!bad)}
function llIsStale(e){return typeof isStale==='function'?isStale(e):!!(e&&(e.code==='STALE'||e.code==='REV_REQUIRED'))}
function llStaleMsg(e){return typeof staleMsg==='function'?staleMsg(e):((e&&e.message)||'다른 사람이 먼저 고쳤습니다. 새로 고침 뒤 다시 저장해 주세요.')}
function llDetailActs(d){
  const b=['<button type="button" class="ll-btn" data-ll-act="copysum">공유용 요약 복사</button>'];
  if(llCanEdit(d))b.push('<button type="button" class="ll-btn" data-ll-act="edit">고치기</button>');
  if(llAdmin()){const can=d.can||{};
    const off=LL.archBusy&&LL.archBusy[d.case_id]?' disabled':'';   // T015 fix1 V1R1-06 : 보관 · 복원 요청 중에는 꺼 둔다
    if(d.status==='archived'){if(can.restore!==false)b.push('<button type="button" class="ll-btn" data-ll-act="restore"'+off+'>복원</button>')}
    else if(can.archive!==false)b.push('<button type="button" class="ll-btn" data-ll-act="archive"'+off+'>보관</button>')}
  return b.length?'<div class="ll-acts">'+b.join('')+'</div>':'';
}
function llCopyText(text,okMsg){
  const s=String(text||'');
  const fallback=()=>{
    try{
      const ta=document.createElement('textarea');ta.value=s;ta.setAttribute('readonly','');
      ta.style.position='fixed';ta.style.left='-9999px';document.body.appendChild(ta);
      ta.select();const ok=document.execCommand('copy');ta.remove();
      llSay(ok?(okMsg||'복사했습니다.'):'복사하지 못했습니다.',!ok);
    }catch(e){llSay('복사하지 못했습니다.',true)}
  };
  if(typeof navigator!=='undefined'&&navigator.clipboard&&typeof navigator.clipboard.writeText==='function'){
    navigator.clipboard.writeText(s).then(()=>llSay(okMsg||'복사했습니다.')).catch(fallback);
  }else fallback();
}
function llCopySummary(site,d){
  if(!d)return;
  const sName=(site&&site.name)||d.site_id||'';
  const lines=['['+(d.type||'사례')+'] '+sName+' ('+pad2(d.case_no)+') '+String(d.title||'').trim()];
  if(d.loc)lines.push('위치 : '+String(d.loc).trim());
  const meta=[];
  if(Array.isArray(d.discipline)&&d.discipline.length)meta.push('공종 '+d.discipline.map(x=>lab(LL_DISC,x)).join(', '));
  if(d.phase)meta.push('단계 '+lab(LL_PHASE,d.phase));
  if(d.severity)meta.push('심각도 '+lab(LL_SEV,d.severity));
  if(meta.length)lines.push('분류 : '+meta.join(' / '));
  const secs=Array.isArray(d.sections)?d.sections:[];
  const bodyLines=[];
  for(let i=0;i<secs.length&&bodyLines.length<3;i++){
    const b=Array.isArray(secs[i]&&secs[i].body)?secs[i].body:[];
    for(let j=0;j<b.length&&bodyLines.length<3;j++){const t=String(b[j]||'').replace(/\s+/g,' ').trim();if(t)bodyLines.push(t)}
  }
  if(bodyLines.length)lines.push('핵심 : '+bodyLines.join(' / ').slice(0,220));
  const hashPath='#lessons/'+(d.site_id||(site&&site.site_id)||'')+'/case-'+pad2(d.case_no);
  const cleanUrl=(typeof IS_JWT!=='undefined'&&IS_JWT&&typeof location!=='undefined'&&location.origin&&location.origin.indexOf('http')===0)?(location.origin+location.pathname+hashPath):'';
  lines.push(cleanUrl?'링크 : '+cleanUrl:'경로 : '+hashPath);
  llCopyText(lines.join('\n'),cleanUrl?'공유용 요약과 링크를 복사했습니다.':'공유용 요약을 복사했습니다 (개인 열쇠 제외).');
}
function llCsvCell(v){
  let s=String(v==null?'':v).replace(/\r?\n/g,' ').trim();
  if(/^[=+\-@\t\r]/.test(s))s="'"+s;
  return '"'+s.replace(/"/g,'""')+'"';
}
function llExportCsv(site){
  if(!site||!llAllowed())return;
  const res=llApply(llCasesOf(site.site_id),llFilt(site.site_id));
  if(!res.length){llSay('내보낼 사례가 없습니다.',true);return}
  const hdr=['현장','번호','구분','상태','제목','위치','공종','단계','심각도','원인','요약','경로'];
  const rows=[hdr.map(llCsvCell).join(',')];
  res.forEach(c=>{
    const st=c.status==='draft'?'임시 저장':(c.status==='archived'?'보관됨':'게시');
    rows.push([
      site.name||site.site_id,
      pad2(c.case_no),
      c.type||'',
      st,
      c.title||'',
      c.loc||'',
      (c.discipline||[]).map(x=>lab(LL_DISC,x)).join(', '),
      c.phase?lab(LL_PHASE,c.phase):'',
      c.severity?lab(LL_SEV,c.severity):'',
      (c.cause||[]).map(x=>lab(LL_CAUSE,x)).join(', '),
      String(c.snippet||'').replace(/▸\s*/g,''),
      '#lessons/'+c.site_id+'/case-'+pad2(c.case_no)
    ].map(llCsvCell).join(','));
  });
  const blob=new Blob(['\uFEFF'+rows.join('\r\n')],{type:'text/csv;charset=utf-8'});
  const now=new Date(),ymd=String(now.getFullYear())+pad2(now.getMonth()+1)+pad2(now.getDate());
  const fn='LL_'+String(site.site_id||'site').replace(/[^a-z0-9_-]/gi,'_')+'_'+ymd+'.csv';
  const a=document.createElement('a'),u=URL.createObjectURL(blob);
  a.href=u;a.download=fn;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(u),4000);
  llSay('사례 '+res.length+'건을 CSV로 내려받았습니다.');
}

/* ---------- 연결 칩 : 사례 → 밖 ---------- */
function llLinkText(l){
  const k=LL_LKIND[l.kind]||l.kind;let t=String(l.label||'');
  if(!t){if(l.kind==='case'){const c=(LL.cases||[]).find(x=>x.case_id===l.ref);t=c?'('+pad2(c.case_no)+') '+c.title:l.ref}else t=l.ref}
  return '⇄ '+k+' · '+t;
}
/** 연결 칩 누름 : project = 일정표 그 사업, design = 설계도서 그 현장, drawing · issue = 그 현장의 도면 · 검토의견 탭 + 그 기록 창, case = #lessons/{site}/case-NN */
function llLinkGo(l){
  if(!l)return false;
  if(!llLinkAllowed(l)){llSay('접근 권한이 없는 현장입니다.',true);return false}
  if(l.kind==='case'){const m=/^([a-z0-9][a-z0-9_-]{1,39})-case-(\d{1,6})$/i.exec(String(l.ref||''));if(!m){llSay('연결된 사례 주소가 맞지 않습니다.',true);return false}LL.xf=null;llGo({s:m[1].toLowerCase(),no:+m[2]});return true}
  if(l.kind==='project'){
    const ps=typeof PROJECTS!=='undefined'&&Array.isArray(PROJECTS)?PROJECTS:[];
    if(ps.indexOf(l.ref)<0||typeof openCard!=='function'){llSay('일정표에서 "'+l.ref+'" 사업을 찾을 수 없습니다.',true);return false}
    openCard(l.ref);return true}
  const p=l.kind==='design'?(l.project||l.ref):l.project;
  if(!p||typeof openSite!=='function'){llSay('설계도서 현장을 찾을 수 없습니다.',true);return false}
  if(typeof DREADY==='function'&&DREADY()&&!DS.recs.some(r=>r.id===p&&r.kind==='project')){llSay('설계도서에서 "'+p+'" 현장을 찾을 수 없습니다.',true);return false}
  if(l.kind!=='design'&&typeof DS!=='undefined')(DS.subOf=DS.subOf||{})[p]=l.kind==='drawing'?'drawing':'issue';
  const pr=openSite(p);
  if(l.kind!=='design')Promise.resolve(pr).then(()=>{const r=typeof dRec==='function'?dRec(l.ref):null;
    if(r&&typeof dForm==='function'&&typeof view!=='undefined'&&view==='design'&&DS.site===p)dForm(r.kind,r,p);
    else if(!r&&typeof view!=='undefined'&&view==='design'&&DS.site===p)llSay('연결된 '+(LL_LKIND[l.kind]||'설계도서')+' 기록을 찾을 수 없습니다 (삭제되었거나 권한이 없을 수 있습니다).',true)}).catch(()=>{});
  return true;
}

/* ---------- 연결 칩 : 밖 → 사례 (역색인 · PA-03 경량 mode:'index' + localStorage 캐시) ----------
   사내 세션에서 전 현장 ll_list(mode:'index') 의 links 를 메모리 맵으로 : p (일정표 사업 이름) · d (설계도서 현장 코드 : design + 그 현장 drawing · issue) · r (기록 ID). 보관 사례 제외 */
function llIdxCacheKey(){
  if(typeof brdCacheKey==='function')return brdCacheKey('llidx');
  if(typeof KEY==='undefined'||!KEY)return '';
  if(typeof brdKeyHash==='function')return 'decv_cache_llidx_'+brdKeyHash(KEY);
  return '';
}
function llSlimCase(c){
  return {site_id:c.site_id,case_id:c.case_id,case_no:Number(c.case_no)||0,type:c.type||'',title:c.title||'',
    loc:String(c.loc||''),discipline:Array.isArray(c.discipline)?c.discipline.slice():[],phase:String(c.phase||''),
    links:Array.isArray(c.links)?c.links:[],status:c.status||'published',version:Number(c.version)||1};
}
function llIdxCacheRead(){
  if(!llAllowed())return null;
  const k=llIdxCacheKey();if(!k)return null;
  try{
    const o=JSON.parse(localStorage.getItem(k)||'null');
    if(!o||o.v!==2||!Array.isArray(o.cases))return null;
    return o;
  }catch(e){return null}
}
function llIdxCacheWrite(cases,since){
  if(!llAllowed())return;
  const k=llIdxCacheKey();if(!k)return;
  try{
    const slim=(cases||[]).map(llSlimCase);
    localStorage.setItem(k,JSON.stringify({v:2,since:since||'',cases:slim,at:Date.now()}));
  }catch(e){}
}
function llIdxSaveFromCases(){
  if(!Array.isArray(LL.cases))return;
  LL.idxCases=LL.cases.map(llSlimCase);
  llIdxCacheWrite(LL.idxCases,LL.idxSince);
}
/* ---------- LL-USE-01 : 업무 · 도면 검토 중 자동 관련 사례 추천 (메모리 매칭 · 추가 요청 0) ---------- */
const LL_SUG_STOP=new Set(['검토','확인','작업','진행','완료','예정','수정','반영','관련','사항','요청','공유','자료','파일','문서','도면','기타','일반','전체','항목','내용','일정','보고','협의','회신','업무','the','and','for','with','rev','dwg','pdf']);
const LL_DISC_HINT=[
  ['ARCH',['건축','arch','architecture']],
  ['STR',['구조','str','structure','structural']],
  ['CW',['커튼월','외장','창호','cw','facade','curtain']],
  ['INT',['인테리어','마감','내장','int','interior','finish']],
  ['MEP_M',['기계','설비','공조','hvac','mech','mechanical','mep']],
  ['MEP_E',['전기','통신','조명','elec','electrical']],
  ['MEP_P',['위생','배수','배관','plumbing']],
  ['FIRE',['소방','방화','방재','fire']],
  ['LAND',['조경','land','landscape']],
  ['CIVIL',['토목','civil']],
  ['TEMP',['가설','temp']],
  ['MGMT',['운영','현장운영','현장관리','mgmt']]
];
function llSugTokens(str){
  const parts=String(str||'').split(/[\s,.;:/()[\]{}"'<>|·+~!?\\_-]+/);
  const out=[],seen=new Set();
  for(let i=0;i<parts.length&&out.length<20;i++){
    const w=parts[i].trim().toLowerCase();
    if(w.length<2||/^\d+$/.test(w)||LL_SUG_STOP.has(w)||seen.has(w))continue;
    seen.add(w);out.push(w);
  }
  return out;
}
function llSugDiscs(ctx){
  const set=new Set();
  const raw=[ctx.discipline,ctx.part].filter(Boolean).map(x=>String(x).trim().toLowerCase());
  raw.forEach(v=>{
    LL_DISC.forEach(([k,t])=>{if(v===k.toLowerCase()||v.indexOf(t.toLowerCase())>=0)set.add(k)});
    LL_DISC_HINT.forEach(([k,hs])=>{if(hs.some(h=>v.indexOf(h)>=0))set.add(k)});
  });
  return set;
}
function llRecommend(ctx){
  if(!llAllowed())return [];
  const src=LL.cases||LL.idxCases||[];
  if(!src.length||!ctx||typeof ctx!=='object')return [];
  const tokens=llSugTokens([ctx.text,ctx.part,ctx.discipline].filter(Boolean).join(' '));
  const discs=llSugDiscs(ctx);
  const proj=String(ctx.project||'').trim(),site=String(ctx.site||'').trim();
  if(!tokens.length&&!discs.size&&!proj&&!site)return [];
  const scored=[];
  for(let i=0;i<src.length;i++){
    const c=src[i];if(!c||c.status==='archived')continue;
    const tNorm=norm(c.title),lNorm=norm(c.loc||''),sNorm=norm(c.snippet||'');
    const cDisc=Array.isArray(c.discipline)?c.discipline:[];
    const cLinks=(Array.isArray(c.links)?c.links:[]).filter(llLinkAllowed);
    let score=0;
    if(proj&&cLinks.some(l=>l.kind==='project'&&l.ref===proj))score+=5;
    if(site&&cLinks.some(l=>(l.kind==='design'&&(l.project===site||l.ref===site))||((l.kind==='drawing'||l.kind==='issue')&&l.project===site)))score+=5;
    for(let j=0;j<tokens.length;j++){
      const nt=norm(tokens[j]);if(!nt)continue;
      if(tNorm.indexOf(nt)>=0)score+=3;
      else if(lNorm&&lNorm.indexOf(nt)>=0)score+=2;
      else if(sNorm&&sNorm.indexOf(nt)>=0)score+=1;
    }
    if(discs.size&&cDisc.some(d=>discs.has(d)))score+=2;
    if(score<3)continue;
    if(c.type==='실패사례')score+=0.5;
    scored.push({c:c,score:score});
  }
  scored.sort((a,b)=>b.score-a.score||(a.c.type==='실패사례'?-1:1)-(b.c.type==='실패사례'?-1:1)||a.c.case_no-b.c.case_no);
  return scored.slice(0,3).map(x=>x.c);
}
function llRefString(c){
  const sObj=llSite(c.site_id),sName=(sObj&&sObj.name)||c.site_id;
  return '['+(c.type||'사례')+'] '+sName+' ('+pad2(c.case_no)+') '+String(c.title||'').trim()+' (#lessons/'+c.site_id+'/case-'+pad2(c.case_no)+')';
}
function llSuggestBox(ctx){
  if(!llAllowed())return null;
  const hits=llRecommend(ctx);
  if(!hits.length)return null;
  const badN=hits.filter(c=>c.type==='실패사례').length;
  const box=document.createElement('details');
  box.className='ll-sugbox';
  box.innerHTML='<summary>관련 과거 사례 '+hits.length+'건'+(badN?' <span class="ll-sugcnt">(실패 '+badN+')</span>':'')+'</summary>'
    +'<ul class="ll-suglist">'+hits.map((c,i)=>{
      const sObj=llSite(c.site_id),sName=(sObj&&sObj.name)||c.site_id;
      const isBad=c.type==='실패사례';
      return '<li class="ll-sugitem"><span class="ll-sugb '+(isBad?'ll-sug-bad':'ll-sug-good')+'">'+(isBad?'실패':'우수')+'</span>'
        +'<span class="ll-sugt"><span class="ll-sugsite">'+escA(sName)+' ('+pad2(c.case_no)+')</span>'+escA(c.title)+'</span>'
        +'<span class="ll-sugacts"><button type="button" class="ll-sugbtn" data-ll-sug="open" data-i="'+i+'">열기</button>'
        +'<button type="button" class="ll-sugbtn" data-ll-sug="copy" data-i="'+i+'">참조 복사</button></span></li>';
    }).join('')+'</ul>';
  box.addEventListener('click',ev=>{
    const b=ev.target.closest('[data-ll-sug]');if(!b)return;
    ev.stopPropagation();
    const c=hits[+b.dataset.i];if(!c)return;
    if(b.dataset.llSug==='copy'){llCopyText(llRefString(c),'사례 참조를 복사했습니다.');return}
    if(b.dataset.llSug==='open'){
      if(typeof uiTop==='function'){const top=uiTop();if(top&&typeof top.close==='function'&&!top.close(false))return}
      LL.xf=null;LL.from='site';llGo({s:c.site_id,no:Number(c.case_no)});
    }
  });
  return box;
}
function llIdx(){
  const src=LL.cases||LL.idxCases||[];
  const sArr=llPermSites(),sk=sArr?sArr.join(','):(llP().all===true?'*':'');
  if(LL._ix&&LL._ixOf===src&&LL._ixSites===sk)return LL._ix;
  const ix={p:{},d:{},r:{}};
  const add=(k,v,c)=>{if(!v)return;const a=ix[k][v]=ix[k][v]||[];if(a.indexOf(c)<0)a.push(c)};
  src.forEach(c=>{if(c.status==='archived')return;(Array.isArray(c.links)?c.links:[]).forEach(l=>{if(!l||!llLinkAllowed(l))return;
    if(l.kind==='project')add('p',l.ref,c);
    else if(l.kind==='design')add('d',l.project||l.ref,c);
    else if(l.kind==='drawing'||l.kind==='issue'){add('d',l.project,c);add('r',l.ref,c)}})});
  LL._ix=ix;LL._ixOf=src;LL._ixSites=sk;return ix;
}
function llXCases(k,v){if(!llAllowed()||(!LL.cases&&!LL.idxCases)||!v)return [];if(k==='d'&&!llSiteOk(v))return [];return (llIdx()[k]||{})[v]||[]}
/** 칩 하나 맞추기 (k · v 를 주면 새로 매김). 0건 · 외부 · 자료 없음 = 숨김 (inline display, .xlink 의 display 규칙보다 우선) */
function llXSet(b,k,v){
  if(!b)return;
  if(k!==undefined){b.dataset.llxK=k;b.dataset.llxV=v||'';if(!b._llx){b._llx=true;b.addEventListener('click',ev=>{ev.stopPropagation();llXGo(b.dataset.llxK,b.dataset.llxV)})}}
  const n=llAllowed()?llXCases(b.dataset.llxK,b.dataset.llxV).length:0;
  b.hidden=!n;b.style.display=n?'':'none';
  b.textContent='⇄ Lessons Learned '+n+'건';b.title=n?'이 '+(b.dataset.llxK==='p'?'사업':'현장')+'에 연결된 Lessons Learned 사례 '+n+'건 보기':'';
}
function llXChip(k,v){if(!llAllowed()||!v)return null;const b=document.createElement('button');b.type='button';b.className='xlink';llXSet(b,k,v);return b}
function llXFill(){if(typeof document==='undefined')return;document.querySelectorAll('[data-llx-k]').forEach(b=>llXSet(b))}
function llXGo(k,v){
  const list=llXCases(k,v);if(!list.length)return;
  if(list.length===1){LL.xf=null;LL.from='site';llGo({s:list[0].site_id,no:list[0].case_no});return}
  LL.xf={k:k,v:v,label:(k==='p'?'일정표 ':k==='d'?'설계도서 ':'')+v};LL.from='xf';llGo({s:null,no:null});
}
/** 역색인용 경량 ll_list(mode:'index') + localStorage 버전 캐시 (PA-03). 부팅 뒤 1회, 화면 첫 표시를 막지 않음 (bg). */
function llIdxLoad(){
  if(!llAllowed()||LL.cases||LL.loadP||LL.idxP||LL.idxTried)return;
  const gen=LL.gen;LL.idxTried=true;
  const cached=llIdxCacheRead();
  if(cached){
    LL.idxCases=cached.cases;LL.idxSince=cached.since||'';llXFill();
  }
  const pay={mode:'index'};if(LL.idxSince)pay.since=LL.idxSince;
  LL.idxP=api('ll_list',pay,{flow:'Lessons Learned 연결',bg:true}).then(rl=>{
    if(gen!==LL.gen||!rl)return;
    if(rl.mediaMode)LL.mediaMode=rl.mediaMode==='direct'?'direct':'proxy';
    if(rl.same){if(rl.since)LL.idxSince=rl.since;return}
    if(rl.mode==='index'){
      LL.idxCases=Array.isArray(rl.cases)?rl.cases:[];LL.idxSince=rl.since||'';
      llIdxCacheWrite(LL.idxCases,LL.idxSince);llXFill();
    }else if(!LL.cases){
      // 옛 서버 폴백 : mode:'index' 미지원으로 전체 응답이 온 경우 그대로 활용
      LL.cases=(Array.isArray(rl.cases)?rl.cases:[]).map(llPrep);LL.since=rl.since||'';
      LL.idxAt=Date.now();LL.idxFresh=true;llIdxSaveFromCases();llXFill();
    }
  }).catch(e=>{if(gen===LL.gen&&e&&e.code==='LL_FORBIDDEN'){LL.feats=[];llSyncTab()}}).finally(()=>{if(gen===LL.gen)LL.idxP=null});
}

/* ---------- 목록 · 상세 캐시 맞추기 ---------- */
function llPatchCase(it){
  if(!it||!it.case_id)return;
  const row={};
  ['site_id','case_id','case_no','type','title','loc','excel_no','meta','slides','thumb_file_id','section_count','has_table','photo_count','discipline','phase','severity','cause','links','snippet','status','version','created_by','created_at','updated_by','updated_at'].forEach(k=>{if(it[k]!==undefined)row[k]=it[k]});
  const p=[it.title,it.loc,it.meta];
  (Array.isArray(it.sections)?it.sections:[]).forEach(s=>{if(!s)return;p.push(s.h);(Array.isArray(s.body)?s.body:[]).forEach(x=>p.push(x));
    (Array.isArray(s.tables)?s.tables:[]).forEach(t=>(Array.isArray(t)?t:[]).forEach(r=>(Array.isArray(r)?r:[]).forEach(x=>p.push(x))))});
  (Array.isArray(it.attachments)?it.attachments:[]).forEach(a=>{if(a&&a.asset_type!=='table')p.push(a.caption)});
  row.search_text=p.filter(x=>x!=null&&x!=='').map(String).join(' ');
  const n=llPrep(row);
  const list=(LL.cases||[]).slice(),i=list.findIndex(c=>c.case_id===it.case_id);
  if(i>=0)list[i]=Object.assign({},list[i],n);else list.push(n);
  LL.cases=list;   // 새 배열 : 역색인 (LL._ixOf) 도 다시 만든다
  llIdxSaveFromCases();
}
function llAfterSave(it,created,n){
  if(!it)return;
  LL.detail[it.case_id]=it;LL.detailFor[it.case_id]=Number(it.version);delete LL.detailErr[it.case_id];
  llPatchCase(it);llXFill();
  llSay((created?'사례를 등록했습니다':'사례를 저장했습니다')+(n?' (금지 문자 '+n+'곳을 바꿔 저장했습니다)':'')+'.');
  if(typeof view!=='undefined'&&view==='lessons'){
    if(created&&it.site_id&&it.case_no)llGo({s:it.site_id,no:Number(it.case_no)});
    else llRender(true)}
  llLoad();   // 현장 건수 · since 맞추기 (뒤에서)
}
function llDetailFresh(){
  const r=LL.route;if(!r||!r.s||!r.no)return;
  const c=llCasesOf(r.s).find(x=>x.case_no===r.no);LL.dmsg=null;
  if(c){delete LL.detail[c.case_id];delete LL.detailFor[c.case_id];delete LL.detailErr[c.case_id]}
  llRender();llLoad(true);
}

/* ---------- 관리자 : 보관 · 복원 (Q167 Q2 미결 : 지금 서버 계약은 복원 = 게시, 확인 문구에 알린다) ---------- */
async function llArchive(d,restore){
  if(!llAdmin()||!d)return;
  const msg=restore?'이 사례를 복원할까요? 복원하면 게시됩니다'+(d.status==='archived'?' (보관 전에 임시 저장이었어도 게시 상태가 됩니다)':'')+'.'
    :'이 사례를 보관할까요? 목록과 검색에서 빠지고 관리자만 볼 수 있습니다. 나중에 복원하면 게시됩니다'+(d.status==='draft'?' (지금은 임시 저장 상태입니다)':'')+'.';
  // T015 fix1 V1R1-06 : 사례별 요청 중 표시. 확인 창부터 응답까지 [보관] · [복원] 을 꺼서 같은 판 ll_archive 가 두 번 나가지 않게
  const id=d.case_id,busy=LL.archBusy=LL.archBusy||{};if(busy[id])return;
  const root=llRoot();
  const lock=on=>{if(on)busy[id]=true;else delete busy[id];if(root)root.querySelectorAll('[data-ll-act="archive"],[data-ll-act="restore"]').forEach(x=>{x.disabled=!!on})};
  lock(true);
  let ok=false;
  try{ok=await uiAsk(msg,{title:restore?'사례 복원':'사례 보관',ok:restore?'복원':'보관',danger:!restore})}finally{if(!ok||!llAdmin())lock(false)}
  if(!ok||!llAdmin())return;
  try{
    let r;
    try{r=await api('ll_archive',{case_id:id,baseVersion:Number(d.version),restore:!!restore},{flow:'Lessons Learned 보관'})}finally{lock(false)}
    const st=(r&&r.status)||(restore?'published':'archived'),ver=Number(r&&r.version)||Number(d.version)+1;
    delete LL.detail[id];delete LL.detailFor[id];delete LL.detailErr[id];
    if(LL.cases)LL.cases=LL.cases.map(x=>x.case_id===id?Object.assign({},x,{status:st,version:ver}):x);
    llXFill();
    if(!restore&&!LL.arch){LL.cases=(LL.cases||[]).filter(x=>x.case_id!==id);LL.dmsg=null;llSay('사례를 보관했습니다. 관리자 [보관 사례 보기] 에서 볼 수 있습니다.');llGo({s:d.site_id,no:null})}
    else{LL.dmsg={id:id,text:restore?'복원했습니다. 이 사례는 게시 상태입니다.':'보관했습니다. 관리자만 볼 수 있습니다.',kind:'ok'};llRender(true)}
    llLoad();
  }catch(e){
    LL.dmsg=llIsStale(e)?{id:id,text:llStaleMsg(e),kind:'bad',stale:true}:{id:id,text:(e&&e.message)||'처리하지 못했습니다.',kind:'bad'};
    llRender(true);
  }
}

/* ---------- 사례 등록 · 수정 창 ---------- */
function llOrd(list,arr){return list.map(x=>x[0]).filter(k=>arr.indexOf(k)>=0)}
function llModelOf(d){
  d=d||{};
  const secs=Array.isArray(d.sections)?d.sections:[];
  return {type:d.type==='우수사례'?'우수사례':'실패사례',title:String(d.title||''),loc:String(d.loc||''),
    disc:llOrd(LL_DISC,Array.isArray(d.discipline)?d.discipline:[]),phase:d.phase||'',sev:d.severity||'',cause:llOrd(LL_CAUSE,Array.isArray(d.cause)?d.cause:[]),
    status:d.status==='draft'?'draft':'published',
    secs:secs.map(s=>({h:String((s&&s.h)||''),k:(s&&s.section_kind)||'',body:(Array.isArray(s&&s.body)?s.body:[]).map(String).join('\n'),
      tables:(Array.isArray(s&&s.tables)?s.tables:[]).map(t=>(Array.isArray(t)?t:[]).map(r=>(Array.isArray(r)?r:[]).map(x=>String(x==null?'':x))))})),
    atts:(Array.isArray(d.attachments)?d.attachments:[]).filter(a=>a&&a.att_id).map(a=>({id:String(a.att_id),type:a.asset_type||'image',kind:a.kind||'',cap:String(a.caption||''),
      slide:Number(a.slide)||0,seq:Number(a.seq)||0,file:String(a.file||''),mime:a.mime||'',thumbId:String(a.thumb_file_id||a.drive_file_id||''),pend:false})),   // T015 fix1 V1R1-01 : slide (서버 정렬 첫 기준)
    links:(Array.isArray(d.links)?d.links:[]).filter(l=>l&&l.kind&&l.ref&&llLinkAllowed(l)).map(l=>({kind:l.kind,ref:String(l.ref),project:String(l.project||''),label:String(l.label||'')}))};
}
function llSecsOut(M){
  return M.secs.map(s=>{const lines=String(s.body||'').replace(/\r/g,'').split('\n');while(lines.length&&!lines[lines.length-1].trim())lines.pop();
    const o={h:s.h.trim(),body:lines,tables:s.tables.filter(t=>t.length&&t.some(r=>r.length))};if(s.k)o.section_kind=s.k;return o})
    .filter(s=>s.h||s.body.length||s.tables.length);
}
function llEdit(siteId,d){
  if(!llAllowed())return null;
  if(LL.ed&&LL.ed.c&&LL.ed.c.dlg.open&&!LL.ed.closed){llSay('이미 열린 사례 창이 있습니다.',true);return LL.ed}
  if(d&&!llCanEdit(d)){llSay('이 사례는 고칠 수 없습니다.',true);return null}
  const site=llSite(siteId);
  if(!d&&site&&site.status==='archived'){llSay('보관된 현장에는 사례를 등록할 수 없습니다.',true);return null}
  const M=llModelOf(d);
  if(!d)M.secs=[{h:'관련내용 및 문제점',k:'PROBLEM',body:'',tables:[]}];
  const rawLks=Array.isArray(d&&d.links)?d.links:[];
  const hidLk=Math.max(Number(d&&d.hidden_links_count)||0,rawLks.length-M.links.length);
  const ed={siteId:siteId,caseId:d?d.case_id:'',base:d?Number(d.version)||null:null,M:M,orig:llClone(M),raw:d&&Array.isArray(d.sections)?llClone(d.sections):[],
    hiddenLinksCount:hidLk,conflicts:[],showConf:false,skipFailOnce:false,localUrls:[],lkQ:'',lkLoading:false,lkLoadErr:'',moreOpen:!!d,
    stale:null,up:[],upAct:0,gen:LL.gen,closed:false,reord:false,lkKind:'project',lkItems:null,c:null};
  const title=d?'사례 고치기 · ('+pad2(d.case_no)+') '+d.title:'새 사례 등록 · '+(site?site.name:siteId);
  const c=uiWin({id:'llw-case',title:title,cls:'ll-win',status:d?'판 '+ed.base:'',onSave:()=>llEdSave(ed),isDirty:()=>!ed.closed&&llEdDirty(ed),
    dirtyMsg:()=>ed.M.atts.some(a=>a.pend)?'저장하지 않은 내용과 방금 올린 첨부가 있습니다. 버리고 닫으면 올린 첨부는 사례에 붙지 않습니다.':'저장하지 않은 내용이 있습니다.',
    onClose:()=>{ed.closed=true;(ed.localUrls||[]).forEach(u=>{try{URL.revokeObjectURL(u)}catch(e){}});ed.localUrls=[];if(LL.ed===ed)LL.ed=null}});
  ed.c=c;LL.ed=ed;
  c.body.classList.add('ll-ebody');
  llEdBind(c);llEdDraw(ed);
  return ed;
}
function llEdDirty(ed){return llJ(ed.M)!==llJ(ed.orig)||ed.up.some(u=>u.state==='wait'||u.state==='up')}
function llEdConfHtml(ed){
  if(!ed.showConf||!ed.conflicts||!ed.conflicts.length)return '';
  return '<div class="ll-confbox"><div class="ll-confhead"><span>상대방 변경 비교 ('+ed.conflicts.length+'개 항목)</span><button type="button" class="ll-btn ll-emini" data-ll-ed="confclose">비교 닫기</button></div>'
    +ed.conflicts.map((cf,i)=>'<div class="ll-confrow"><div class="ll-erow"><b>'+escA(cf.name)+'</b><button type="button" class="ll-btn ll-emini" data-ll-ed="confapply" data-i="'+i+'">상대방 값으로 적용</button></div>'
      +'<div class="ll-confgrid"><div class="ll-confcol"><b>내 입력 (현재 유지)</b><pre>'+escA(cf.mineText||'(비어 있음)')+'</pre></div>'
      +'<div class="ll-confcol"><b>상대방 저장 내용 (최신 판)</b><pre>'+escA(cf.theirText||'(비어 있음)')+'</pre></div></div></div>').join('')+'</div>';
}
function llEdDraw(ed){
  const b=ed.c.body,M=ed.M,top=b.scrollTop;
  if(!M.secs.length&&!ed.moreOpen)M.secs=[{h:'관련내용 및 문제점',k:'PROBLEM',body:'',tables:[]}];
  const opt=(list,v,empty)=>(empty!=null?'<option value="">'+escA(empty)+'</option>':'')+list.map(([k,t])=>'<option value="'+escA(k)+'"'+(k===v?' selected':'')+'>'+escA(t)+'</option>').join('');
  const chk=(name,list,sel)=>list.map(([k,t])=>'<label class="ll-ck"><input type="checkbox" data-ll-m="'+name+'" value="'+escA(k)+'"'+(sel.indexOf(k)>=0?' checked':'')+'> '+escA(t)+'</label>').join('');
  const bad=M.type==='실패사례';
  const typeRow='<div class="ll-erow" role="radiogroup" aria-label="사례 구분"><span class="ll-elab">구분</span>'+LL_TYPES.map(([k,t])=>'<label class="ll-ck"><input type="radio" name="llw-type" data-ll-m="type" value="'+escA(k)+'"'+(M.type===k?' checked':'')+'> '+escA(t)+'</label>').join('')+'</div>';
  const titleRow='<label class="ll-erow"><span class="ll-elab">제목</span><input type="text" class="ll-ewide" data-ll-m="title" maxlength="200" value="'+escA(M.title)+'" placeholder="1~200자" aria-required="true"></label>';
  const attsBlock='<h3 class="ll-eh">사진 · 도면 첨부</h3><div class="ll-eatts">'+llEdAttsHtml(ed)+'</div>';
  if(!ed.moreOpen){
    const s0=M.secs[0]||{body:''};
    const extraNote=M.secs.length>1?'<span class="ll-note">추가 섹션 '+(M.secs.length-1)+'개 및 세부 입력값은 그대로 유지됩니다.</span>':'';
    b.innerHTML='<div class="ll-ed">'
      +'<div class="ll-econf">'+llEdConfHtml(ed)+'</div>'
      +typeRow+titleRow
      +'<label class="ll-erow"><span class="ll-elab">핵심 내용</span><textarea class="ll-eqbody" data-ll-s="body" data-i="0" rows="4" placeholder="무엇이 문제였고 어떻게 조치했는지 핵심만 적어 주세요" aria-label="핵심 내용">'+escA(s0.body)+'</textarea></label>'
      +extraNote
      +attsBlock
      +'<details class="ll-ed-more"><summary>세부 분류 · 섹션 · 연결 더 입력하기 (상태 · 위치 · 공종 · 단계 · 심각도 · 원인 · 표 · 연결)</summary></details>'
      +'</div>';
  }else{
    const moreBody='<div class="ll-ed-more-body">'
      +'<label class="ll-erow"><span class="ll-elab">상태</span><select data-ll-m="status" aria-label="상태"><option value="published"'+(M.status==='published'?' selected':'')+'>게시</option><option value="draft"'+(M.status==='draft'?' selected':'')+'>임시 저장 (작성자 · 설계파트만 보임)</option></select></label>'
      +'<label class="ll-erow"><span class="ll-elab">위치</span><input type="text" class="ll-ewide" data-ll-m="loc" maxlength="200" value="'+escA(M.loc)+'" placeholder="예) 호텔 12층 외벽"></label>'
      +'<div class="ll-erow"><span class="ll-elab">공종</span><div class="ll-cks" role="group" aria-label="공종">'+chk('disc',LL_DISC,M.disc)+'</div></div>'
      +'<label class="ll-erow"><span class="ll-elab">단계</span><select data-ll-m="phase">'+opt(LL_PHASE,M.phase,'고르지 않음')+'</select></label>'
      +'<div class="ll-ebad"'+(bad?'':' hidden')+'><label class="ll-erow"><span class="ll-elab">심각도</span><select data-ll-m="sev">'+opt(LL_SEV,M.sev,'고르지 않음')+'</select></label>'
      +'<div class="ll-erow"><span class="ll-elab">원인</span><div class="ll-cks" role="group" aria-label="원인">'+chk('cause',LL_CAUSE,M.cause)+'</div></div></div>'
      +'<h3 class="ll-eh">본문 섹션</h3><div class="ll-esecs">'+llEdSecsHtml(ed)+'</div>'
      +'<h3 class="ll-eh">연결</h3><div class="ll-elinks">'+llEdLinksHtml(ed)+'</div>'
      +'</div>';
    b.innerHTML='<div class="ll-ed">'
      +'<div class="ll-econf">'+llEdConfHtml(ed)+'</div>'
      +typeRow+titleRow
      +'<details class="ll-ed-more" open><summary>세부 분류 · 섹션 · 연결'+(ed.caseId?'':' 접기')+'</summary>'+moreBody+'</details>'
      +attsBlock
      +'</div>';
  }
  llHydrate(b);
  b.scrollTop=top;
}
function llEdArea(ed,area,hint){
  const b=ed.c.body,box=b.querySelector(area==='secs'?'.ll-esecs':area==='atts'?'.ll-eatts':area==='conf'?'.ll-econf':'.ll-elinks');
  if(!box){llEdDraw(ed);return}
  // T015 fix2 V1R2-03 : 한글 조합 중인 칸이 이 구역에 있으면 조합이 끝난 뒤 다시 그린다 (조합 글자 보존)
  if(ed.comp&&box.contains(document.activeElement)){(ed.areaWait=ed.areaWait||{})[area]=1;return}
  const fk=llEdFocusKey(box);
  const top=b.scrollTop;
  box.innerHTML=area==='secs'?llEdSecsHtml(ed):area==='atts'?llEdAttsHtml(ed):area==='conf'?llEdConfHtml(ed):llEdLinksHtml(ed);
  if(area==='atts')llHydrate(box);
  if(fk)llEdFocusBack(box,fk,hint);
  b.scrollTop=top;
}
/** T015 fix2 V1R2-03 · 04 : 구역을 다시 그리기 전 초점 칸 (data-ll-* · data-i · 첨부 id) 과 커서를 기억해 두고, 다시 그린 뒤 같은 칸 (없거나 꺼졌으면 가까운 칸) 에 돌린다 */
function llEdFocusKey(box){
  const a=document.activeElement;if(!a||a===box||!box.contains(a))return null;
  const d=a.dataset||{},li=a.closest('li[data-id]');let ss=null,se=null;
  try{if(typeof a.selectionStart==='number'){ss=a.selectionStart;se=a.selectionEnd}}catch(x){}
  const k=d.llEd?['data-ll-ed',d.llEd]:d.llA?['data-ll-a',d.llA]:d.llS?['data-ll-s',d.llS]:d.llLk?['data-ll-lk',d.llLk]:d.llCell?['data-ll-cell',d.llCell]:null;
  return k?{k:k,i:d.i,t:d.t,r:d.r,c:d.c,up:d.up||'',id:li?li.dataset.id:'',ss:ss,se:se}:null;
}
function llEdFocusBack(box,fk,hint){
  const q=v=>'"'+(window.CSS&&CSS.escape?CSS.escape(String(v)):String(v).replace(/"/g,'\\"'))+'"';
  const sel=i=>{let s='['+fk.k[0]+'='+q(fk.k[1])+']';
    if(fk.id)return 'li[data-id='+q(fk.id)+'] '+s;
    if(fk.up)return s+'[data-up='+q(fk.up)+']';
    if(i!=null)s+='[data-i='+q(i)+']';['t','r','c'].forEach(x=>{if(fk[x]!=null)s+='[data-'+x+'='+q(fk[x])+']'});return s};
  const ok=n=>n&&!n.disabled&&!n.hidden;
  const i0=hint&&hint.i!=null?hint.i:fk.i;
  let n=box.querySelector(sel(i0));
  if(!n&&fk.t!=null){   // T015 fix3 V1R3-03 : 표 · 행 · 열 칸은 같은 섹션 안에서만 (앞 행 · 앞 열 · 앞 표, 없으면 그 섹션 [표 추가])
    const f0=fk,tr=(o)=>{fk=Object.assign({},f0,o);const m=box.querySelector(sel(i0));fk=f0;return m};
    if(fk.r!=null&&+fk.r>0)n=tr({r:String(+fk.r-1)});
    if(!n&&fk.c!=null&&+fk.c>0)n=tr({c:String(+fk.c-1)});
    if(!n&&+fk.t>0)n=tr({t:String(+fk.t-1),r:fk.r!=null?'0':null,c:fk.c!=null?'0':null});
    if(!n)n=box.querySelector('[data-ll-ed="tbladd"][data-i='+q(i0)+']');
  }
  if(fk.t!=null&&n&&!ok(n)){   // T015 fix4 V1R4-02 : 찾은 칸이 꺼져 있으면 (1열 남은 [열 빼기] 등) 같은 줄, 다음 같은 표의 켜진 칸. 없으면 그 섹션 [표 추가]
    const F='button,input,select,textarea',row=n.closest('tr,.ll-erow'),tb=n.closest('.ll-etbl');
    n=(row&&[...row.querySelectorAll(F)].find(ok))||(tb&&[...tb.querySelectorAll(F)].find(ok))||box.querySelector('[data-ll-ed="tbladd"][data-i='+q(i0)+']');
  }
  if(!n&&fk.id&&fk.i!=null){   // T015 fix4 V1R4-03 : 지운 첨부 줄 : 앞 줄 (없으면 다음 줄) 의 같은 단추, 없으면 그 줄 첫 켜진 칸
    const lis=[...box.querySelectorAll('.ll-ealist>li')],k=+i0,pick=li=>{const m=li.querySelector('['+fk.k[0]+'='+q(fk.k[1])+']');return ok(m)?m:[...li.querySelectorAll('button,input,select,textarea')].find(ok)||null};
    for(let j=Math.min(k,lis.length)-1;j>=0&&!n;j--)n=pick(lis[j]);
    for(let j=k;j<lis.length&&!n;j++)n=pick(lis[j]);
  }
  if(!n&&fk.t==null&&fk.i!=null&&+i0>0)n=box.querySelector(sel(+i0-1));   // 지운 줄 · 칩 : 앞 칸
  if(n&&!ok(n)){const row=n.closest('.ll-erow,li,tr');n=row?[...row.querySelectorAll('button,input,select,textarea')].find(ok):null}
  if(!ok(n))n=[...box.querySelectorAll('select,button,input:not([type=file]),textarea')].find(ok);
  if(!n)return;
  try{n.focus({preventScroll:true})}catch(x){n.focus()}
  if(fk.ss!=null&&n.setSelectionRange){try{n.setSelectionRange(fk.ss,fk.se)}catch(x){}}
}
function llEdSecsHtml(ed){
  const M=ed.M,n=M.secs.length;
  return M.secs.map((s,i)=>'<div class="ll-esec" data-i="'+i+'"><div class="ll-erow"><b class="ll-eno">'+(i+1)+'</b>'
    +'<input type="text" class="ll-ewide" data-ll-s="h" data-i="'+i+'" value="'+escA(s.h)+'" maxlength="200" placeholder="섹션 제목" aria-label="섹션 '+(i+1)+' 제목">'
    +'<select data-ll-s="k" data-i="'+i+'" aria-label="섹션 '+(i+1)+' 구분"><option value="">구분 없음</option>'+LL_SECK.map(([k,t])=>'<option value="'+k+'"'+(s.k===k?' selected':'')+'>'+escA(t)+'</option>').join('')+'</select>'
    +'<button type="button" class="ll-btn ll-emini" data-ll-ed="secup" data-i="'+i+'"'+(i?'':' disabled')+'>위로</button>'
    +'<button type="button" class="ll-btn ll-emini" data-ll-ed="secdn" data-i="'+i+'"'+(i<n-1?'':' disabled')+'>아래로</button>'
    +'<button type="button" class="ll-btn ll-emini" data-ll-ed="secdel" data-i="'+i+'">섹션 빼기</button></div>'
    +'<textarea data-ll-s="body" data-i="'+i+'" rows="'+Math.min(12,Math.max(3,String(s.body).split('\n').length+1))+'" aria-label="섹션 '+(i+1)+' 본문" placeholder="본문 (줄마다 한 항목)">'+escA(s.body)+'</textarea>'
    +s.tables.map((t,j)=>llEdTblHtml(i,j,t)).join('')
    +'<div class="ll-erow"><button type="button" class="ll-btn ll-emini" data-ll-ed="tbladd" data-i="'+i+'">표 추가</button></div></div>').join('')
    +'<div class="ll-erow"><button type="button" class="ll-btn" data-ll-ed="secadd">섹션 추가</button></div>';
}
function llEdTblHtml(i,j,t){
  const nc=Math.max(1,...t.map(r=>r.length)),at='data-i="'+i+'" data-t="'+j+'"';
  return '<div class="ll-etbl" '+at+'><div class="ll-erow"><b>표 '+(j+1)+'</b><span class="ll-note">첫 줄은 머리줄입니다.</span>'
    +'<button type="button" class="ll-btn ll-emini" data-ll-ed="rowadd" '+at+'>행 추가</button><button type="button" class="ll-btn ll-emini" data-ll-ed="coladd" '+at+'>열 추가</button>'
    +'<button type="button" class="ll-btn ll-emini" data-ll-ed="tbldel" '+at+'>표 빼기</button></div>'
    +'<div class="ll-etw"><table class="ll-etable"><tbody><tr>'
    +Array.from({length:nc},(_,c)=>'<td class="ll-ecol"><button type="button" class="ll-btn ll-emini" data-ll-ed="coldel" '+at+' data-c="'+c+'" aria-label="'+(c+1)+'열 빼기"'+(nc>1?'':' disabled')+'>열 빼기</button></td>').join('')+'<td></td></tr>'
    +t.map((r,ri)=>'<tr>'+Array.from({length:nc},(_,c)=>'<td><input type="text" data-ll-cell="1" '+at+' data-r="'+ri+'" data-c="'+c+'" value="'+escA(r[c]==null?'':r[c])+'" aria-label="표 '+(j+1)+' '+(ri+1)+'행 '+(c+1)+'열"></td>').join('')
      +'<td><button type="button" class="ll-btn ll-emini" data-ll-ed="rowdel" '+at+' data-r="'+ri+'" aria-label="'+(ri+1)+'행 빼기"'+(t.length>1?'':' disabled')+'>행 빼기</button></td></tr>').join('')
    +'</tbody></table></div></div>';
}
/** T015 fix1 V1R1-01 : 서버는 첨부를 (slide, seq) 오름차순으로 보여 준다 (Lessons.gs llAttSort_) 이고 attachment_updates 로 바꿀 수 있는 것은 seq 뿐.
    그래서 순서를 바꿀 수 있는 구간 = 같은 slide 안, 표 첨부 (seq 고정) 사이. 구간마다 {from, to (끝 다음), lo · hi (앞뒤 표 seq, 없으면 0 · 1000), room (lo 와 hi 사이에 다 들어감)} */
function llAttSegs(atts){
  const out=[];
  for(let i=0;i<atts.length;){
    const a=atts[i];if(a.type==='table'){out[i]=null;i++;continue}
    let j=i;while(j<atts.length&&atts[j].type!=='table'&&atts[j].slide===a.slide)j++;
    const lo=i>0&&atts[i-1].type==='table'&&atts[i-1].slide===a.slide?Number(atts[i-1].seq)||0:0;
    const hi=j<atts.length&&atts[j].type==='table'&&atts[j].slide===a.slide?Number(atts[j].seq)||0:1000;
    const s={from:i,to:j,lo:lo,hi:hi,room:hi-lo-1>=j-i};
    for(let x=i;x<j;x++)out[x]=s;
    i=j;
  }
  return out;
}
/** 새로 올린 첨부 (웹 업로드 = slide 0) 를 넣을 자리 : slide 0 묶음 끝 (slide 가 있는 첫 첨부 앞) */
function llAttPendAt(atts){const k=atts.findIndex(x=>x.slide>0);return k<0?atts.length:k}
function llEdAttsHtml(ed){
  const M=ed.M;
  const multiGrp=M.atts.length>1&&(new Set(M.atts.map(a=>a.slide||0)).size>1||M.atts.some(a=>a.type==='table'));
  return '<div class="ll-edrop" role="group" aria-label="첨부 올리기">파일을 여기에 끌어 놓거나 <button type="button" class="ll-btn ll-emini" data-ll-ed="pick">파일 고르기</button>'
    +'<input type="file" class="ll-efile" multiple accept=".jpg,.jpeg,.png,.webp,.pdf" hidden aria-label="올릴 파일">'
    +' <span class="ll-note">jpg · png · webp · pdf, 한 파일 50MB까지, 여러 개 가능</span></div>'
    +'<ul class="ll-eups">'+ed.up.filter(u=>u.state!=='done').map(llEdUpHtml).join('')+'</ul>'
    +(multiGrp?'<p class="ll-note">같은 출처(슬라이드) 안에서만 순서를 바꿀 수 있습니다.</p>':'')
    +(M.atts.length?(()=>{const sg=llAttSegs(M.atts);let prevSl=null;return '<ul class="ll-ealist">'+M.atts.map((a,i)=>{
      let hdr='';if(multiGrp&&(a.slide||0)!==prevSl){prevSl=a.slide||0;hdr='<li class="ll-eagrp" aria-hidden="true">'+(prevSl?'원본 슬라이드 p.'+prevSl:'웹 업로드')+'</li>'}
      return hdr+llEdAttHtml(ed,a,i,sg[i])}).join('')+'</ul>'})():'<p class="ll-note">첨부가 없습니다.</p>');
}
function llEdAttHtml(ed,a,i,sg){
  const up=!!(sg&&sg.room&&i>sg.from),dn=!!(sg&&sg.room&&i<sg.to-1);   // T015 fix1 V1R1-01 : 같은 slide · 표 사이 구간 안에서만 옮김 (저장 순서 = 보이는 순서)
  if(a.type==='table')return '<li class="ll-eatt ll-etab" data-id="'+escA(a.id)+'"><span class="ll-tag">표</span><span class="ll-ename">'+escA(a.cap||a.file||a.id)+'</span><span class="ll-note">본문 표에서 온 항목이라 빼거나 구분을 바꿀 수 없습니다.</span></li>';
  const kinds=a.kind&&LL_AKIND.indexOf(a.kind)<0?[a.kind].concat(LL_AKIND):LL_AKIND;
  const isPdf=a.type==='pdf'||String(a.mime||'').indexOf('pdf')>=0||/\.pdf$/i.test(String(a.file||''));
  const thumb=isPdf?'<span class="ll-ethumb ll-ethumb-doc" aria-hidden="true">PDF</span>'
    :(a.localUrl?'<img class="ll-ethumb" src="'+escA(a.localUrl)+'" alt="">'
    :(a.thumbId?'<img class="ll-ethumb" data-ll-id="'+escA(a.thumbId)+'" data-ll-sz="w480" alt="">':'<span class="ll-ethumb ll-ethumb-doc" aria-hidden="true">IMG</span>'));
  const disTip=' title="같은 출처(슬라이드) 안에서만 이동할 수 있습니다"';
  return '<li class="ll-eatt'+(a.pend?' ll-epend':'')+'" data-id="'+escA(a.id)+'">'+thumb+'<span class="ll-ename">'+(a.pend?'<b class="ll-b ll-good">새 파일</b> ':'')+escA(a.file||a.id)+'</span>'
    +'<select data-ll-a="kind" data-i="'+i+'" aria-label="첨부 구분">'+kinds.map(k=>'<option value="'+escA(k)+'"'+(a.kind===k?' selected':'')+(LL_AKIND.indexOf(k)<0?' disabled':'')+'>'+escA(LL_KIND[k]||k)+'</option>').join('')+'</select>'
    +'<input type="text" class="ll-ecap" data-ll-a="cap" data-i="'+i+'" maxlength="300" value="'+escA(a.cap)+'" placeholder="설명" aria-label="첨부 설명">'
    +'<button type="button" class="ll-btn ll-emini" data-ll-ed="attup" data-i="'+i+'"'+(up?'':' disabled'+disTip)+'>위로</button>'
    +'<button type="button" class="ll-btn ll-emini" data-ll-ed="attdn" data-i="'+i+'"'+(dn?'':' disabled'+disTip)+'>아래로</button>'
    +'<button type="button" class="ll-btn ll-emini" data-ll-ed="attdel" data-i="'+i+'">빼기</button></li>';
}
function llEdUpHtml(u){
  const t=u.state==='wait'?'기다리는 중':u.state==='up'?'올리는 중'+(u.pct?' '+u.pct+'%':''):(u.msg||'');
  const prog=u.state==='fail'?'':(u.state==='up'&&u.size<=LL_SMALL&&!u.pct?'<progress aria-label="'+escA(u.name)+' 올리기"></progress>':'<progress max="100" value="'+(u.pct||0)+'" aria-label="'+escA(u.name)+' 올리기"></progress>');
  return '<li class="ll-eup ll-eup-'+u.state+'" data-up="'+u.key+'"><span class="ll-ename">'+escA(u.name)+'</span><span class="ll-note">'+mb(u.size)+'</span>'
    +prog
    +'<span class="ll-eupmsg" role="status">'+escA(t)+'</span>'
    +(u.state==='fail'&&u.retry?'<button type="button" class="ll-btn ll-emini" data-ll-ed="upretry" data-up="'+u.key+'">다시</button>':'')
    +(u.state==='fail'?'<button type="button" class="ll-btn ll-emini" data-ll-ed="updel" data-up="'+u.key+'">지우기</button>':'')+'</li>';
}
function llEdUpRow(ed,u){
  if(ed.closed)return;
  const li=ed.c.body.querySelector('li.ll-eup[data-up="'+u.key+'"]');if(!li){llEdArea(ed,'atts');return}
  const had=li.contains(document.activeElement),k=had?(document.activeElement.dataset||{}).llEd:'';
  const t=document.createElement('ul');t.innerHTML=llEdUpHtml(u);const nl=t.firstChild;li.replaceWith(nl);
  if(had){   // T015 fix3 V1R3-04 : 초점이 있던 줄이면 같은 단추 → 줄의 다른 단추 → [파일 고르기] (창 밖으로 빠지지 않게)
    const n=nl.querySelector('[data-ll-ed="'+k+'"]')||nl.querySelector('button')||ed.c.body.querySelector('.ll-eatts [data-ll-ed="pick"]');
    if(n){try{n.focus({preventScroll:true})}catch(x){n.focus()}}
  }
}
function llEdLoadDesign(ed){
  if(ed.closed||ed.lkLoading||typeof loadDesign!=='function')return;
  ed.lkLoading=true;ed.lkLoadErr='';
  loadDesign({bg:true}).then(ok=>{
    ed.lkLoading=false;
    if(!ok)ed.lkLoadErr='설계도서 자료를 불러오지 못했습니다.';
    if(!ed.closed)llEdArea(ed,'links');
  }).catch(()=>{ed.lkLoading=false;ed.lkLoadErr='설계도서 자료를 불러오지 못했습니다.';if(!ed.closed)llEdArea(ed,'links')});
}
function llEdLinksHtml(ed){
  const M=ed.M,k=ed.lkKind||'project';
  const chips=M.links.map((l,i)=>'<span class="ll-xc"><button type="button" class="ll-xgo" data-ll-ed="lkgo" data-i="'+i+'" title="눌러서 열기">'+escA(llLinkText(l))+'</button>'
    +'<button type="button" class="ll-btn ll-emini" data-ll-ed="lkdel" data-i="'+i+'" aria-label="연결 빼기">×</button></span>').join('');
  const hidNote=ed.hiddenLinksCount>0?'<div class="ll-note ll-lk-hid">접근 권한 외 연결 '+ed.hiddenLinksCount+'건 숨김 (저장 시 유지)</div>':'';
  const cand=llLinkCands(k,ed);
  return '<div class="ll-erow ll-xcs">'+(chips||'<span class="ll-note">연결이 없습니다.</span>')+'</div>'+hidNote
    +'<div class="ll-erow"><select data-ll-lk="kind" aria-label="연결 종류">'+Object.keys(LL_LKIND).map(x=>'<option value="'+x+'"'+(x===k?' selected':'')+'>'+escA(LL_LKIND[x])+'</option>').join('')+'</select>'
    +(cand.needLoad?'<span class="ll-note ll-elkmsg" role="status">'+escA(cand.msg)+'</span>'+(cand.retryBtn?'<button type="button" class="ll-btn ll-emini" data-ll-ed="lkload">다시 불러오기</button>':'')
      :(cand.showSearch?'<input type="search" class="ll-lkq" data-ll-lk="q" value="'+escA(ed.lkQ||'')+'" placeholder="대상 이름 검색..." aria-label="연결 대상 검색">':'')
      +'<span class="ll-lkpick">'+(cand.msg?'<span class="ll-note ll-elkmsg" role="status">'+escA(cand.msg)+'</span>'
        :'<select data-ll-lk="ref" class="ll-ewide" aria-label="연결 대상">'+cand.html+'</select><button type="button" class="ll-btn ll-emini" data-ll-ed="lkadd">연결 추가</button>')+'</span>')+'</div>';
}
/** 연결 후보 : 현재 화면이 가진 자료 (일정표 사업 목록 PROJECTS, 설계도서 DS.recs, 레슨스런드 목록). 설계도서 자료가 아직 없으면 창 안에서 바로 불러온다 */
function llLinkCands(k,ed){
  const have=new Set(ed.M.links.filter(l=>l.kind===k).map(l=>l.ref));
  let items=[];
  if(k==='project'){const ps=typeof PROJECTS!=='undefined'&&Array.isArray(PROJECTS)?PROJECTS:[];if(!ps.length)return {msg:'일정표 사업 목록이 없습니다.'};items=ps.map(p=>({ref:p,project:'',label:p+' 일정표'}))}
  else if(k==='case'){items=(LL.cases||[]).filter(c=>c.status!=='archived'&&c.case_id!==ed.caseId).slice()
    .sort((a,b)=>a.site_id<b.site_id?-1:a.site_id>b.site_id?1:a.case_no-b.case_no).map(c=>({ref:c.case_id,project:'',label:'('+pad2(c.case_no)+') '+c.title,grp:(llSite(c.site_id)||{}).name||c.site_id}));
    if(!items.length)return {msg:'연결할 수 있는 사례가 없습니다.'}}
  else{
    if(typeof DREADY!=='function'||!DREADY()||typeof DS==='undefined'){
      if(typeof loadDesign==='function'){
        if(!ed.lkLoading&&!ed.lkLoadErr)setTimeout(()=>llEdLoadDesign(ed),0);
        return {needLoad:true,retryBtn:!!ed.lkLoadErr,msg:ed.lkLoadErr||'설계도서 자료를 불러오는 중입니다...'};
      }
      return {needLoad:true,msg:'설계도서 자료를 아직 받지 않아 고를 수 없습니다. 설계도서 탭을 한 번 연 뒤 다시 열어 주세요.'};
    }
    const recs=(DS.recs||[]).filter(r=>r&&r.project&&String(r.project).toUpperCase()!=='_LIB'&&llSiteOk(r.kind==='project'?r.id:r.project));
    if(k==='design')items=recs.filter(r=>r.kind==='project').map(r=>({ref:r.id,project:r.id,label:'설계도서 '+r.id}));
    else{const ks=k==='drawing'?['drawing']:['issue','comment'];
      items=recs.filter(r=>ks.indexOf(r.kind)>=0).slice().sort((a,b)=>a.project<b.project?-1:a.project>b.project?1:0)
        .map(r=>({ref:r.id,project:r.project,label:String((r.data&&(r.data.title||r.data.number))||r.id).slice(0,120),grp:r.project}))}
    if(!items.length)return {msg:'고를 수 있는 '+LL_LKIND[k]+' 기록이 없습니다.'};
  }
  items=items.filter(x=>!have.has(x.ref));
  const totalAvail=items.length;
  if(!totalAvail)return {msg:'더 연결할 '+LL_LKIND[k]+' 항목이 없습니다.'};
  const showSearch=totalAvail>6||!!String(ed.lkQ||'').trim();
  const q=norm(ed.lkQ||'');
  if(q)items=items.filter(x=>norm((x.grp||'')+' '+x.label+' '+x.ref).indexOf(q)>=0);
  if(!items.length)return {showSearch:showSearch,msg:'검색어에 맞는 '+LL_LKIND[k]+' 항목이 없습니다.'};
  ed.lkItems=items;
  let html='',g;
  items.forEach((x,i)=>{if(x.grp!==g){if(g!=null)html+='</optgroup>';if(x.grp!=null)html+='<optgroup label="'+escA(x.grp)+'">';g=x.grp}html+='<option value="'+i+'">'+escA(llCleanTxt(x.label))+'</option>'});
  if(g!=null)html+='</optgroup>';
  return {html:html,showSearch:showSearch};
}
/** 창 본문 이벤트 (같은 id 창을 다시 쓰므로 한 번만 붙이고 지금 열린 LL.ed 로 보낸다) */
function llEdBind(c){
  const b=c.body;if(b._llEdBound)return;b._llEdBound=true;
  const cur=()=>{const e=LL.ed;return e&&e.c===c&&!e.closed?e:null};
  b.addEventListener('input',ev=>{const e=cur();if(e)llEdInput(e,ev.target)});
  // T015 fix2 V1R2-03 : 한글 조합 중에는 구역 다시 그리기를 미루고, 조합이 끝나면 미룬 구역을 그린다 (llEdArea)
  b.addEventListener('compositionstart',()=>{const e=cur();if(e)e.comp=true});
  b.addEventListener('compositionend',()=>{const e=cur();if(!e)return;e.comp=false;setTimeout(()=>{if(e.closed||e.comp||!e.areaWait)return;const w=e.areaWait;e.areaWait=null;Object.keys(w).forEach(k=>llEdArea(e,k))},0)});
  b.addEventListener('change',ev=>{const e=cur();if(!e)return;const t=ev.target;
    if(t.classList.contains('ll-efile')){llEdFiles(e,[...(t.files||[])]);t.value='';return}
    if(t.dataset.llLk==='kind'){e.lkKind=t.value;e.lkQ='';llEdArea(e,'links');return}
    llEdInput(e,t)});
  b.addEventListener('click',ev=>{const e=cur();if(!e)return;const x=ev.target.closest('[data-ll-ed]');if(!x||x.disabled)return;llEdAct(e,x.dataset.llEd,x)});
  b.addEventListener('toggle',ev=>{const e=cur();if(!e)return;const det=ev.target;if(det&&det.classList&&det.classList.contains('ll-ed-more')&&det.open!==e.moreOpen){e.moreOpen=det.open;llEdDraw(e)}},true);
  b.addEventListener('dragover',ev=>{if(!cur())return;ev.preventDefault();const z=b.querySelector('.ll-edrop');if(z)z.classList.add('ll-eon')});   // 창 안 어디에 놓아도 올리기 (브라우저가 파일을 열어 버리지 않게)
  b.addEventListener('dragleave',ev=>{if(ev.target===b||ev.target.closest('.ll-edrop')){const z=b.querySelector('.ll-edrop');if(z)z.classList.remove('ll-eon')}});
  b.addEventListener('drop',ev=>{const e=cur();if(!e)return;ev.preventDefault();const z=b.querySelector('.ll-edrop');if(z)z.classList.remove('ll-eon');
    if(ev.dataTransfer&&ev.dataTransfer.files&&ev.dataTransfer.files.length)llEdFiles(e,[...ev.dataTransfer.files])});
}
function llEdInput(ed,t){
  const M=ed.M,i=+t.dataset.i;
  if(t.dataset.llM){const k=t.dataset.llM;
    if(k==='disc'||k==='cause'){const s=new Set(M[k]);if(t.checked)s.add(t.value);else s.delete(t.value);M[k]=llOrd(k==='disc'?LL_DISC:LL_CAUSE,[...s]);return}
    if(k==='type'){if(t.checked){M.type=t.value==='우수사례'?'우수사례':'실패사례';const w=ed.c.body.querySelector('.ll-ebad');if(w)w.hidden=M.type!=='실패사례'}return}
    if(k==='title'||k==='loc'||k==='phase'||k==='sev'||k==='status')M[k]=t.value;return}
  if(t.dataset.llLk==='q'){ed.lkQ=t.value;const pk=ed.c.body.querySelector('.ll-lkpick');if(pk){const cand=llLinkCands(ed.lkKind||'project',ed);pk.innerHTML=cand.msg?'<span class="ll-note ll-elkmsg" role="status">'+escA(cand.msg)+'</span>':'<select data-ll-lk="ref" class="ll-ewide" aria-label="연결 대상">'+cand.html+'</select><button type="button" class="ll-btn ll-emini" data-ll-ed="lkadd">연결 추가</button>'}return}
  if(t.dataset.llS){const s=M.secs[i];if(s&&(t.dataset.llS==='h'||t.dataset.llS==='k'||t.dataset.llS==='body')){s[t.dataset.llS]=t.value;if(t.dataset.llS==='k'&&t.value&&!s.h.trim()){s.h=lab(LL_SECK,t.value);const hi=ed.c.body.querySelector('[data-ll-s="h"][data-i="'+i+'"]');if(hi)hi.value=s.h}}return}
  if(t.dataset.llCell){const tb=M.secs[i]&&M.secs[i].tables[+t.dataset.t];const r=tb&&tb[+t.dataset.r];if(!r)return;const c=+t.dataset.c;while(r.length<=c)r.push('');r[c]=t.value;return}
  // T015 fix3 V1R3-01 : 첨부 칸은 data-i 대신 줄의 att id 로 찾는다 (조합 중 다시 그리기를 미룬 사이 번호가 밀려도 같은 첨부)
  if(t.dataset.llA){const a=llEdAttOf(ed,t,i);if(!a||a.type==='table')return;if(t.dataset.llA==='kind'){if(LL_AKIND.indexOf(t.value)>=0)a.kind=t.value}else if(t.dataset.llA==='cap')a.cap=t.value}
}
/** T015 fix3 V1R3-01 : 첨부 줄 (li[data-id]) 의 id 로 M.atts 에서 찾는다. id 가 없으면 data-i */
function llEdAttIdx(ed,x,i){const li=x&&x.closest&&x.closest('li[data-id]');if(!li)return i;const k=ed.M.atts.findIndex(a=>a.id===li.dataset.id);return k}
function llEdAttOf(ed,x,i){const k=llEdAttIdx(ed,x,i);return k>=0?ed.M.atts[k]:null}
function llEdAct(ed,a,x){
  const M=ed.M,i=a==='attup'||a==='attdn'||a==='attdel'?llEdAttIdx(ed,x,+x.dataset.i):+x.dataset.i,sec=M.secs[i],tb=sec&&x.dataset.t!=null?sec.tables[+x.dataset.t]:null;
  const ncol=t=>Math.max(1,...t.map(r=>r.length));
  switch(a){
    case 'secadd':M.secs.push({h:'',k:'',body:'',tables:[]});llEdArea(ed,'secs');{const f=ed.c.body.querySelector('[data-ll-s="h"][data-i="'+(M.secs.length-1)+'"]');if(f)f.focus()}return;
    case 'secdel':{
      if(!sec)return;
      const hasContent=!!(String(sec.h||'').trim()||String(sec.body||'').trim()||(Array.isArray(sec.tables)&&sec.tables.length));
      if(hasContent&&typeof uiAsk==='function'){
        uiAsk('섹션 "'+(sec.h||(i+1)+'번')+'"의 내용을 삭제할까요?',{title:'섹션 빼기',ok:'빼기',danger:true}).then(ok=>{if(ok&&!ed.closed&&M.secs[i]===sec){M.secs.splice(i,1);llEdArea(ed,'secs')}});
        return;
      }
      M.secs.splice(i,1);break}
    case 'secup':if(i>0){M.secs.splice(i-1,0,M.secs.splice(i,1)[0]);llEdArea(ed,'secs',{i:i-1});return}break;   // T015 fix2 V1R2-04 : 초점은 옮긴 섹션의 같은 단추로
    case 'secdn':if(i<M.secs.length-1){M.secs.splice(i+1,0,M.secs.splice(i,1)[0]);llEdArea(ed,'secs',{i:i+1});return}break;
    case 'tbladd':if(sec)sec.tables.push([['',''],['','']]);break;
    case 'tbldel':{
      if(!sec||!tb)return;
      const hasCell=tb.some(r=>Array.isArray(r)&&r.some(v=>String(v||'').trim()));
      if(hasCell&&typeof uiAsk==='function'){
        const ti=+x.dataset.t;
        uiAsk('작성된 표 '+(ti+1)+'을(를) 삭제할까요?',{title:'표 빼기',ok:'빼기',danger:true}).then(ok=>{if(ok&&!ed.closed&&sec.tables[ti]===tb){sec.tables.splice(ti,1);llEdArea(ed,'secs')}});
        return;
      }
      sec.tables.splice(+x.dataset.t,1);break}
    case 'rowadd':if(tb)tb.push(Array(ncol(tb)).fill(''));break;
    case 'rowdel':if(tb&&tb.length>1)tb.splice(+x.dataset.r,1);break;
    case 'coladd':if(tb){const n=ncol(tb);tb.forEach(r=>{while(r.length<n)r.push('');r.push('')})}break;
    case 'coldel':if(tb&&ncol(tb)>1){const c=+x.dataset.c;tb.forEach(r=>{if(r.length>c)r.splice(c,1)})}break;
    case 'pick':{const f=ed.c.body.querySelector('.ll-efile');if(f)f.click();return}
    case 'attup':case 'attdn':{const j=a==='attup'?i-1:i+1,sg=llAttSegs(M.atts)[i];if(!sg||!sg.room||j<sg.from||j>=sg.to)return;const t=M.atts[i];M.atts[i]=M.atts[j];M.atts[j]=t;ed.reord=true;llEdArea(ed,'atts');return}   // T015 fix1 V1R1-01 : 같은 slide · 표 사이 구간 밖으로는 안 옮김
    case 'attdel':{const t=M.atts[i];if(!t||t.type==='table')return;M.atts.splice(i,1);llEdArea(ed,'atts');return}   // 표 첨부는 빼기 없음 (서버 보호와 같음)
    case 'upretry':{const u=ed.up.find(v=>v.key===x.dataset.up);if(u&&u.state==='fail'&&u.retry){u.state='wait';u.msg='';u.pct=(u.sess&&u.size)?Math.min(99,Math.round(u.sess.next/u.size*100)):0;llEdUpRow(ed,u);llEdPump(ed)}return}
    case 'updel':{const k=ed.up.findIndex(v=>v.key===x.dataset.up);if(k>=0&&ed.up[k].state==='fail')ed.up.splice(k,1);llEdArea(ed,'atts');return}
    case 'lkdel':M.links.splice(i,1);llEdArea(ed,'links');return;
    case 'lkadd':{const s=ed.c.body.querySelector('[data-ll-lk="ref"]');const it=s&&ed.lkItems?ed.lkItems[+s.value]:null;if(!it)return;
      const nl={kind:ed.lkKind||'project',ref:it.ref,project:it.project||'',label:llCleanTxt(it.label).slice(0,200)};
      if(!llLinkAllowed(nl)){llSay('접근 권한이 없는 현장입니다.',true);return}
      M.links.push(nl);ed.lkQ='';llEdArea(ed,'links');return}
    case 'lkgo':{const l=M.links[i];if(l&&ed.c.close(false))llLinkGo(l);return}   // 고친 것이 있으면 uiWin 의 "저장하지 않은 내용" 띠
    case 'lkload':{ed.lkLoadErr='';llEdLoadDesign(ed);llEdArea(ed,'links');return}
    case 'confclose':{ed.showConf=false;llEdArea(ed,'conf');return}
    case 'confapply':{const cf=ed.conflicts&&ed.conflicts[i];if(!cf)return;M[cf.key]=llClone(cf.theirVal);ed.conflicts.splice(i,1);if(!ed.conflicts.length)ed.showConf=false;llEdDraw(ed);return}
    default:return;
  }
  llEdArea(ed,'secs');
}

/* ---------- 다중 첨부 올리기 ---------- */
function llEdFiles(ed,files){
  if(!files||!files.length||ed.closed)return;
  files.forEach(f=>{const nm=String(f.name||''),dot=nm.lastIndexOf('.'),ext=dot>0?nm.slice(dot+1).toLowerCase():'';
    const u={key:'u'+(++LL.upSeq),name:nm,size:Number(f.size)||0,file:f,ext:ext,state:'wait',pct:0,msg:'',retry:false,sess:null};
    if(LL_EXT.indexOf(ext)<0){u.state='fail';u.msg='jpg · jpeg · png · webp · pdf 파일만 올릴 수 있습니다.'}
    else if(u.size>LL_MAXUP){u.state='fail';u.msg='50MB가 넘는 파일은 올릴 수 없습니다.'}
    else if(!u.size){u.state='fail';u.msg='빈 파일은 올릴 수 없습니다.'}
    ed.up.push(u)});
  llEdArea(ed,'atts');llEdPump(ed);
}
function llEdPump(ed){
  if(ed.closed||ed.gen!==LL.gen)return;
  while(ed.upAct<LL_UP_PAR){
    const u=ed.up.find(v=>v.state==='wait');if(!u)break;
    ed.upAct++;u.state='up';u.pct=0;llEdUpRow(ed,u);
    (u.size>LL_SMALL?llUpBig(ed,u):llUpSmall(ed,u)).then(att=>{
      if(ed.closed||ed.gen!==LL.gen)return;
      if(!att||!att.att_id)throw new Error('올린 파일 정보를 받지 못했습니다. [다시] 를 눌러 주세요.');
      let localUrl='';
      if(u.ext!=='pdf'&&u.file){try{localUrl=URL.createObjectURL(u.file);ed.localUrls.push(localUrl)}catch(e){}}
      u.state='done';u.pct=100;u.file=null;u._thumb=null;
      ed.M.atts.splice(llAttPendAt(ed.M.atts),0,{id:String(att.att_id),type:att.asset_type||(u.ext==='pdf'?'pdf':'image'),kind:LL_AKIND.indexOf(att.kind)>=0?att.kind:(u.ext==='pdf'?'DOC':'PHOTO'),
        cap:String(att.caption||''),slide:0,seq:0,file:String(att.file||u.name),mime:att.mime||'',thumbId:String(att.thumb_file_id||att.drive_file_id||''),localUrl:localUrl,pend:true,pn:++LL.upSeq});   // pending : ll_save 의 attachment_ids 로 붙인다. T015 fix1 V1R1-01 : 서버가 놓을 자리 (slide 0 묶음 끝) 에 보인다
      llEdArea(ed,'atts');
    }).catch(e=>{if(ed.closed)return;const m=llUpErr(e);u.state='fail';u.msg=m.msg;u.retry=m.retry;ed.skipFailOnce=false;llEdUpRow(ed,u)})
      .finally(()=>{ed.upAct--;llEdPump(ed)});
  }
}
function llUpErr(e){
  const c=e&&e.code,r=(e&&e.resp)||{};
  if(c==='LL_LOCK')return {msg:'다른 사용자가 저장하는 중입니다. 잠시 뒤 [다시] 를 눌러 주세요.',retry:true};
  if(c==='LL_DRIVE')return r.retry===false?{msg:'드라이브에서 파일을 처리하지 못했습니다. 관리자에게 알려 주세요.',retry:false}:{msg:'드라이브에서 파일을 처리하지 못했습니다. 잠시 뒤 [다시] 를 눌러 주세요.',retry:true};
  if(c==='LL_TOO_BIG')return {msg:(e&&e.message)||'파일이 너무 큽니다.',retry:false};
  if(c==='LL_BAD_INPUT'&&e.restart)return {msg:'이어올리기가 끊겼습니다. 처음부터 다시 올려 주세요.',retry:true};
  if(c)return {msg:(e&&e.message)||'파일을 올리지 못했습니다.',retry:false};
  return {msg:((e&&e.message)||'파일을 올리지 못했습니다.')+' [다시] 를 눌러 주세요.',retry:true};   // 연결 끊김 등 : 자동 재시도 없이 [다시]
}
function llB64(blob){return new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>{const s=String(r.result||'');res(s.slice(s.indexOf(',')+1))};r.onerror=()=>rej(new Error('파일을 읽지 못했습니다.'));r.readAsDataURL(blob)})}
/** 이미지 축소본 (JPEG, 120KB 이하, 긴 변 480). 그림을 못 읽으면 null (thumb_data 는 선택) */
async function llThumb(f){
  try{
    if(typeof createImageBitmap!=='function')return null;
    const bm=await createImageBitmap(f),w=bm.width,h=bm.height,s=Math.min(1,480/Math.max(w,h,1));
    const cv=document.createElement('canvas');cv.width=Math.max(1,Math.round(w*s));cv.height=Math.max(1,Math.round(h*s));
    cv.getContext('2d').drawImage(bm,0,0,cv.width,cv.height);if(bm.close)bm.close();
    for(const q of [0.8,0.6,0.4]){const b=await new Promise(r=>cv.toBlob(r,'image/jpeg',q));if(b&&b.size<=LL_THUMB_MAX)return {data:await llB64(b),w:w,h:h}}
    return {data:'',w:w,h:h};
  }catch(e){return null}
}
async function llUpSmall(ed,u){
  const pay={site_id:ed.siteId,kind:u.ext==='pdf'?'DOC':'PHOTO',caption:'',name:u.name,mime:LL_MIME[u.ext]||'application/octet-stream'};
  if(ed.caseId)pay.case_id=ed.caseId;
  if(u.ext!=='pdf'){const t=await llThumb(u.file);if(t){pay.width=t.w;pay.height=t.h;if(t.data)pay.thumb_data=t.data}}
  pay.data=await llB64(u.file);
  const r=await api('ll_upload',pay,{flow:'Lessons Learned 첨부 올리기'});
  return r&&r.attachment;
}
/** 8MB 초과 : ll_up_start 뒤 8MB 조각 순차 (마지막 조각 외 정확히 chunk_size). 이미지 썸네일은 마지막 조각에 함께 전송해 카드 로딩 지연을 방지한다 */
async function llUpBig(ed,u){
  if(u.ext!=='pdf'&&!u._thumbDone){u._thumb=await llThumb(u.file);u._thumbDone=true}
  let s=u.sess;
  if(!s){
    const pay={site_id:ed.siteId,target:'attachment',kind:u.ext==='pdf'?'DOC':'PHOTO',caption:'',name:u.name,size:u.size};if(ed.caseId)pay.case_id=ed.caseId;
    if(u._thumb){pay.width=u._thumb.w;pay.height=u._thumb.h}
    const r=await api('ll_up_start',pay,{flow:'Lessons Learned 첨부 올리기'});
    if(!r||!r.upload_id)throw new Error('올리기를 시작하지 못했습니다.');
    s=u.sess={id:r.upload_id,cs:Number(r.chunk_size)||LL_SMALL,next:0}}
  while(s.next<u.size){
    if(ed.closed||ed.gen!==LL.gen)throw new Error('창을 닫아 올리기를 멈췄습니다.');
    const end=Math.min(u.size,s.next+s.cs),data=await llB64(u.file.slice(s.next,end));
    const cpay={upload_id:s.id,start:s.next,data:data};
    if(end>=u.size&&u._thumb&&u._thumb.data)cpay.thumb_data=u._thumb.data;
    let r;
    try{r=await api('ll_up_chunk',cpay,{flow:'Lessons Learned 첨부 올리기',bg:true})}
    catch(e){if(e&&e.code==='LL_BAD_INPUT'){u.sess=null;if(!(e.resp&&e.resp.field==='data'))e.restart=true}throw e}   // 세션 만료 · 순서 어긋남 = 처음부터. T015 fix2 V1R2-05 : field 'data' (내용 · 조각 크기) 는 다시 올려도 같은 실패라 서버 문구 그대로 · [다시] 없음
    if(r&&r.done){u.sess=null;return r.attachment}
    const nx=Number(r&&r.next);s.next=nx>s.next&&nx<=u.size?nx:end;
    u.pct=Math.min(99,Math.round(s.next/u.size*100));llEdUpRow(ed,u);
  }
  u.sess=null;throw new Error('올리기가 끝나지 않았습니다.');
}

/* ---------- 저장 ---------- */
function llEdPayload(ed){
  const M=ed.M,O=ed.orig,bad=M.type==='실패사례';
  const item={site_id:ed.siteId,type:M.type,title:M.title.trim(),loc:M.loc.trim(),discipline:llOrd(LL_DISC,M.disc),phase:M.phase||'',
    severity:bad?(M.sev||''):'',cause:bad?llOrd(LL_CAUSE,M.cause):[],status:M.status==='draft'?'draft':'published'};
  // 본문을 고치지 않았으면 받은 그대로 (줄 나눔 · 표 모양 보존)
  item.sections=ed.caseId&&llJ(M.secs)===llJ(O.secs)?ed.raw.filter(s=>s&&typeof s==='object').map(s=>{const o={h:String(s.h||''),body:Array.isArray(s.body)?s.body.map(String):[],tables:Array.isArray(s.tables)?s.tables:[]};if(s.section_kind)o.section_kind=s.section_kind;return o}):llSecsOut(M);
  if(ed.caseId)item.case_id=ed.caseId;
  // 연결 : 칩을 바꿨을 때만 보낸다 (Q167 Q1 미결 : 생략하면 서버가 기존 연결을 지킴, 남의 임시 저장 사례 연결처럼 화면에 숨은 연결이 지워지지 않게)
  if(llJ(M.links)!==llJ(O.links))item.links=M.links.map(l=>{const o={kind:l.kind,ref:l.ref,label:llCleanTxt(l.label).slice(0,200)};if(l.project)o.project=l.project;return o});
  // 첨부 : 뺀 것 · 새로 올린 것 (pending) 이 있을 때만 attachment_ids (표 첨부는 서버가 지킴), 구분 · 설명 · 순서 바뀐 것만 attachment_updates
  const oIds=O.atts.filter(a=>!a.pend).map(a=>a.id),cIds=M.atts.map(a=>a.id);
  if(oIds.some(id=>cIds.indexOf(id)<0)||M.atts.some(a=>a.pend))item.attachment_ids=cIds;
  // T015 fix1 V1R1-01 : 순서 = 서버 (slide, seq) 정렬에 맞춘 seq. 새 첨부가 있거나 순서를 바꾼 구간만 구간 안 순번 (앞 표 seq + 1 부터) 을 보낸다
  const sgs=llAttSegs(M.atts),oPos={},seqOf={};O.atts.forEach((a,i)=>{oPos[a.id]=i});
  sgs.forEach(s=>{if(!s||s.done)return;s.done=true;const part=M.atts.slice(s.from,s.to);
    const known=part.filter(a=>!a.pend&&oPos[a.id]!=null).map(a=>oPos[a.id]);
    const moved=part.some(a=>a.pend)||known.some((v,k)=>k&&v<known[k-1]);
    if(moved&&s.room)part.forEach((a,k)=>{seqOf[a.id]=Math.min(999,s.lo+1+k)})});
  const ups=[];
  M.atts.forEach(a=>{if(a.type==='table')return;const o=a.pend?null:O.atts.find(x=>x.id===a.id)||null,u={att_id:a.id};let ch=false;
    if(!o||o.kind!==a.kind){u.kind=LL_AKIND.indexOf(a.kind)>=0?a.kind:(a.type==='pdf'?'DOC':'PHOTO');ch=true}
    if(!o||o.cap!==a.cap){u.caption=a.cap.trim();ch=true}
    if(seqOf[a.id]!=null&&(!o||o.seq!==seqOf[a.id])){u.seq=seqOf[a.id];ch=true}
    if(ch)ups.push(u)});
  if(ups.length)item.attachment_updates=ups;
  const pay={item:item};if(ed.caseId&&ed.base)pay.baseVersion=ed.base;
  return pay;
}
function llEdFieldStr(k,v){
  if(k==='disc')return (v||[]).map(x=>lab(LL_DISC,x)).join(', ');
  if(k==='phase')return v?lab(LL_PHASE,v):'';
  if(k==='sev')return v?lab(LL_SEV,v):'';
  if(k==='cause')return (v||[]).map(x=>lab(LL_CAUSE,x)).join(', ');
  if(k==='status')return v==='draft'?'임시 저장':'게시';
  if(k==='secs')return (v||[]).map((s,i)=>'['+(i+1)+'] '+(s.h||'(제목 없음)')+'\n'+(s.body||'')+(s.tables&&s.tables.length?'\n(표 '+s.tables.length+'개)':'')).join('\n\n');
  if(k==='links')return (v||[]).map(llLinkText).join('\n');
  return String(v||'');
}
function llEdCopy(ed){
  const M=ed.M,lines=['제목 : '+M.title,'구분 : '+M.type,'상태 : '+(M.status==='draft'?'임시 저장':'게시')];
  if(M.loc)lines.push('위치 : '+M.loc);
  if(M.disc.length)lines.push('공종 : '+llEdFieldStr('disc',M.disc));
  if(M.phase)lines.push('단계 : '+llEdFieldStr('phase',M.phase));
  if(M.type==='실패사례'&&M.sev)lines.push('심각도 : '+llEdFieldStr('sev',M.sev));
  if(M.type==='실패사례'&&M.cause.length)lines.push('원인 : '+llEdFieldStr('cause',M.cause));
  if(M.secs.length)lines.push('\n[본문]\n'+llEdFieldStr('secs',M.secs));
  if(M.links.length)lines.push('\n[연결]\n'+llEdFieldStr('links',M.links));
  const txt=lines.join('\n');
  if(typeof copyText==='function')copyText(txt,'내 입력을 복사했습니다.');
  else if(navigator.clipboard)navigator.clipboard.writeText(txt).then(()=>llSay('내 입력을 복사했습니다.')).catch(()=>{});
}
async function llEdSave(ed){
  if(ed.closed)return false;
  if(ed.up.some(u=>u.state==='wait'||u.state==='up'))return {ok:false,error:'파일을 올리는 중입니다. 다 올라간 뒤 저장해 주세요.'};
  if(ed.stale){llEdStaleBand(ed);return false}   // 같은 판으로 다시 보내지 않는다 ([새로 고침] 먼저)
  const fails=ed.up.filter(u=>u.state==='fail');
  if(fails.length&&!ed.skipFailOnce){
    const btns=[];
    if(fails.some(u=>u.retry))btns.push({text:'실패 파일 다시 올리기',cls:'primary',onClick:()=>{ed.c.hideBand();fails.forEach(u=>{if(u.retry){u.state='wait';u.msg='';u.pct=(u.sess&&u.size)?Math.min(99,Math.round(u.sess.next/u.size*100)):0;llEdUpRow(ed,u)}});llEdPump(ed)}});
    btns.push({text:'실패 제외하고 저장',cls:btns.length?'':'primary',onClick:()=>{ed.skipFailOnce=true;ed.c.hideBand();ed.c.save()}});
    btns.push({text:'취소',onClick:()=>ed.c.hideBand()});
    ed.c.showBand('업로드에 실패한 파일 '+fails.length+'건이 있습니다. 실패 파일을 제외하고 저장할까요?','warn',btns);
    return false;
  }
  ed.skipFailOnce=false;
  const title=ed.M.title.trim();
  if(!title||title.length>200)return {ok:false,error:'제목을 1~200자로 써 주세요.',field:ed.c.body.querySelector('[data-ll-m="title"]')};
  const pay=llEdPayload(ed);
  let r;
  try{r=await api('ll_save',pay,{flow:'Lessons Learned 저장'})}
  catch(e){
    if(ed.closed)return false;
    if(llIsStale(e)){ed.stale={e:e};llEdStaleBand(ed);return false}
    return {ok:false,error:(e&&e.message)||'저장하지 못했습니다.'};
  }
  if(!r||!r.item)return {ok:false,error:'저장 응답을 읽지 못했습니다. 새로 고침 뒤 확인해 주세요.'};
  ed.closed=true;
  const created=!ed.caseId,n=Number(r.normalizedCount)||0;
  setTimeout(()=>{ed.c.close(true);llAfterSave(r.item,created,n)},0);
  return {ok:true};
}
function llEdStaleBand(ed){
  const e=ed.stale&&ed.stale.e;
  ed.c.showBand(llStaleMsg(e)+' [새로 고침] 을 누르면 새 판을 받고, 내가 고친 칸과 올린 첨부는 그대로 다시 얹습니다.','bad',
    [{text:'새로 고침',cls:'primary',onClick:async ev=>{const b=ev&&ev.currentTarget;if(b)b.disabled=true;try{await llEdRefresh(ed)}finally{if(b&&b.isConnected)b.disabled=false}}},
     {text:'내 입력 복사',onClick:()=>llEdCopy(ed)}]);
}
/** STALE 충돌 복원 : 서버 최신본을 받아, 내가 고친 칸만 다시 얹고 나머지는 새 값. 첨부 = 새 목록 - 내가 뺀 것 + 내 구분 · 설명 + 방금 올린 pending (att_id 재바인딩) */
async function llEdRefresh(ed){
  if(!ed.caseId||ed.closed)return;
  let r;
  try{r=await api('ll_get',{case_id:ed.caseId,fresh:true},{flow:'Lessons Learned 사례'})}
  catch(e){if(!ed.closed)ed.c.showBand(((e&&e.message)||'새 판을 받지 못했습니다.')+' 쓰던 내용은 그대로 있습니다.','bad',[{text:'새로 고침',cls:'primary',onClick:()=>llEdRefresh(ed)},{text:'내 입력 복사',onClick:()=>llEdCopy(ed)}]);return}
  if(ed.closed)return;
  const it=r&&r.item;
  if(!it||it.status==='archived'||!llCanEdit(it)){ed.c.showBand('이 사례는 보관되었거나 고칠 수 없게 되었습니다. 아래 버튼으로 쓰던 내용을 복사한 뒤 닫아 주세요.','bad',[{text:'내 입력 복사',cls:'primary',onClick:()=>llEdCopy(ed)}]);return}
  LL.detail[it.case_id]=it;LL.detailFor[it.case_id]=Number(it.version);llPatchCase(it);llXFill();
  const N=llModelOf(it),M=ed.M,O=ed.orig,theirs=[],conflicts=[];
  const rawLks=Array.isArray(it.links)?it.links:[];
  ed.hiddenLinksCount=Math.max(Number(it.hidden_links_count)||0,rawLks.length-N.links.length);
  const NAMES={type:'구분',title:'제목',loc:'위치',disc:'공종',phase:'단계',sev:'심각도',cause:'원인',status:'상태',secs:'본문 섹션',links:'연결'};
  Object.keys(NAMES).forEach(k=>{const mine=llJ(M[k])!==llJ(O[k]),their=llJ(N[k])!==llJ(O[k]);
    if(their){
      theirs.push(NAMES[k]+(mine?' (내 입력 유지)':''));
      if(mine&&llJ(M[k])!==llJ(N[k]))conflicts.push({key:k,name:NAMES[k],mineText:llEdFieldStr(k,M[k]),theirText:llEdFieldStr(k,N[k]),theirVal:llClone(N[k])});
    }
    if(!mine)M[k]=llClone(N[k])});
  const oBy={};O.atts.forEach(a=>{oBy[a.id]=a});
  const myDel=O.atts.filter(a=>!a.pend&&!M.atts.some(x=>x.id===a.id)).map(a=>a.id),myEd={};
  M.atts.forEach(a=>{const o=oBy[a.id];if(o&&!a.pend&&(o.kind!==a.kind||o.cap!==a.cap))myEd[a.id]=a});
  // T015 fix4 V1R4-01 : 내 pending 이 새 판에 이미 붙어 있으면 (응답만 끊긴 내 저장) 새 판 항목 한 줄로 두고 내 구분 · 설명을 얹는다 (같은 id 두 줄 금지)
  const myP={};M.atts.forEach(a=>{if(a.pend)myP[a.id]=a});
  if(llJ(N.atts.filter(a=>!myP[a.id]).map(a=>[a.id,a.kind,a.cap]))!==llJ(O.atts.filter(a=>!a.pend).map(a=>[a.id,a.kind,a.cap])))theirs.push('첨부');
  const L=N.atts.filter(a=>myDel.indexOf(a.id)<0).map(a=>myEd[a.id]?Object.assign({},a,{kind:myEd[a.id].kind,cap:myEd[a.id].cap}):myP[a.id]?Object.assign({},a,{kind:myP[a.id].kind,cap:myP[a.id].cap,localUrl:myP[a.id].localUrl||''}):a);
  // T015 fix1 V1R1-02 : 방금 올린 첨부는 slide 0 묶음 끝, 그 뒤 구간마다 내 순서를 다시 얹는다 (새 판에만 있는 것은 구간 끝)
  const mine=M.atts.map(a=>a.id),myIdx={},oIdx={};mine.forEach((id,k)=>{myIdx[id]=k});O.atts.forEach((a,k)=>{if(!a.pend)oIdx[a.id]=k});
  L.splice(llAttPendAt(L),0,...M.atts.filter(a=>a.pend&&!N.atts.some(x=>x.id===a.id)));
  llAttSegs(L).forEach(s=>{if(!s||s.done)return;s.done=true;
    const seg=L.slice(s.from,s.to);
    // T015 fix2 V1R2-01 : 내가 순서를 바꾼 구간만 내 순서를 얹는다. 안 바꾼 구간은 새 판 순서 그대로 (남이 바꾼 순서를 재저장으로 되돌리지 않게)
    const kn=seg.filter(a=>!a.pend&&myIdx[a.id]!=null&&oIdx[a.id]!=null).sort((x,y)=>myIdx[x.id]-myIdx[y.id]).map(a=>oIdx[a.id]);
    // T015 fix3 V1R3-02 : pending 은 내가 실제로 옮겼을 때만 (내 창에서 기존 첨부보다 앞에 있거나 올린 순서와 다름) "내가 바꾼 구간" 으로 본다
    const ms=seg.filter(a=>myIdx[a.id]!=null).sort((x,y)=>myIdx[x.id]-myIdx[y.id]);
    const pMoved=ms.some((a,k)=>k&&ms[k-1].pend&&(!a.pend||(a.pn||0)<(ms[k-1].pn||0)));
    const myMoved=kn.some((v,k)=>k&&v<kn[k-1])||pMoved;
    if(!myMoved)return;
    const part=seg.map((a,k)=>({a:a,k:myIdx[a.id]!=null?myIdx[a.id]:1e6+k}));part.sort((x,y)=>x.k-y.k);part.forEach((x,k)=>{L[s.from+k]=x.a})});
  const lostOrd=ed.reord&&llJ(mine.filter(id=>L.some(a=>a.id===id)))!==llJ(L.map(a=>a.id).filter(id=>myIdx[id]!=null));
  M.atts=L;
  ed.orig=N;ed.raw=llClone(Array.isArray(it.sections)?it.sections:[]);ed.base=Number(it.version)||ed.base;ed.stale=null;
  ed.conflicts=conflicts;ed.showConf=conflicts.length>0;
  ed.c.setStatus('판 '+ed.base);
  llEdDraw(ed);
  const bBtns=[];
  if(conflicts.length)bBtns.push({text:'상대방 변경 비교 ('+conflicts.length+')',cls:'primary',onClick:()=>{ed.showConf=!ed.showConf;llEdArea(ed,'conf')}});
  bBtns.push({text:'내 입력 복사',onClick:()=>llEdCopy(ed)});
  ed.c.showBand('새 판을 받았습니다. 내가 고친 칸과 올린 첨부는 그대로 두었습니다'+(theirs.length?' (다른 사람이 바꾼 곳 : '+theirs.join(', ')+')':'')+'.'+(lostOrd?' 첨부 순서는 새 판 순서로 바뀐 곳이 있습니다.':'')+' 확인 뒤 다시 저장해 주세요.','warn',bBtns);
  if(typeof view!=='undefined'&&view==='lessons')llRender(true);
}

/* ---------- 관리자 : 현장 추가 · 수정 (ll_site_save) ---------- */
function llSiteEdit(s){
  if(!llAdmin())return null;
  const isNew=!s;
  const toF=s=>({site_id:s?s.site_id:'',name:s?String(s.name||''):'',country:s?String(s.country||''):'',org:s?String(s.org||''):'',date:s?String(s.date||''):'',
    board_project:s?String(s.board_project||''):'',pages:s&&s.pages?String(s.pages):'',kw:s&&Array.isArray(s.kw)?s.kw.join(', '):'',status:s&&s.status==='archived'?'archived':'active'});
  const F=toF(s);
  const st={base:s?Number(s.version)||null:null,stale:null,closed:false};
  const c=uiWin({id:'llw-site',title:isNew?'현장 추가':'현장 고치기 · '+(s.name||s.site_id),cls:'uiw-narrow ll-win',onSave:()=>save(),isDirty:()=>!st.closed&&llJ(read())!==llJ(F),onClose:()=>{st.closed=true}});
  const pj=typeof PROJECTS!=='undefined'&&Array.isArray(PROJECTS)?PROJECTS:[];
  const row=(l,inp)=>'<label class="ll-erow"><span class="ll-elab">'+l+'</span>'+inp+'</label>';
  const txt=(k,ph,extra)=>'<input type="text" class="ll-ewide" data-ll-f2="'+k+'" value="'+escA(F[k])+'"'+(ph?' placeholder="'+escA(ph)+'"':'')+(extra||'')+'>';
  c.body.innerHTML='<div class="ll-ed">'
    +(isNew?row('현장 코드',txt('site_id','영문 소문자 · 숫자 · _ · - 2~40자 (예: k8ct1)',' maxlength="40" autocomplete="off" spellcheck="false"'))
      :'<div class="ll-erow"><span class="ll-elab">현장 코드</span><b>'+escA(F.site_id)+'</b><span class="ll-note">현장 코드는 바꿀 수 없습니다.</span></div>')
    +row('현장 이름',txt('name','예) K8CT1 복합개발 현장',' maxlength="200"'))
    +row('나라',txt('country','예) 베트남'))+row('조직',txt('org','예) DECV'))+row('작성 시기',txt('date','예) 2026. 12.'))
    +row('일정표 사업',txt('board_project','일정표 사업 이름 (고르거나 쓰기)',' list="llw-pj"')+'<datalist id="llw-pj">'+pj.map(p=>'<option value="'+escA(p)+'">').join('')+'</datalist>')
    +row('원본 쪽 수','<input type="number" min="0" step="1" data-ll-f2="pages" value="'+escA(F.pages)+'">')
    +row('자주 찾는 낱말',txt('kw','쉼표로 나눔 (예: 커튼월, 누수)'))
    +row('상태','<select data-ll-f2="status"><option value="active"'+(F.status==='active'?' selected':'')+'>사용</option><option value="archived"'+(F.status==='archived'?' selected':'')+'>보관 (관리자만 보임)</option></select>')
    +'</div>';
  function read(){const o=Object.assign({},F);c.body.querySelectorAll('[data-ll-f2]').forEach(n=>{o[n.dataset.llF2]=n.value});return o}
  const fld=k=>c.body.querySelector('[data-ll-f2="'+k+'"]');
  const FN={name:'현장 이름',country:'나라',org:'조직',date:'작성 시기',board_project:'일정표 사업',pages:'원본 쪽 수',kw:'자주 찾는 낱말',status:'상태'};
  function band(){if(!s){c.showBand('같은 코드의 현장이 이미 있습니다. 현장 코드를 바꿔 주세요.','bad');return}   // T015 fix2 V1R2-02 : 신규 창은 받을 새 판이 없다 ([새로 고침] 없음)
    c.showBand(llStaleMsg(st.stale)+' [새로 고침] 을 누르면 새 판을 받고, 내가 고친 칸은 그대로 다시 얹습니다.','bad',[{text:'새로 고침',cls:'primary',onClick:async ev=>{
    const b=ev&&ev.currentTarget;if(b)b.disabled=true;
    try{const r=await api('ll_sites',{fresh:true,includeArchived:true},{flow:'Lessons Learned'});if(st.closed)return;
      const ns=(Array.isArray(r&&r.sites)?r.sites:[]).find(x=>x.site_id===s.site_id);
      if(!ns){c.showBand('현장을 찾을 수 없습니다.','bad');return}
      // T015 fix1 V1R1-03 : 칸별로 맞춘다. 내가 안 고친 칸 = 새 판 값으로 갈아 끼움, 양쪽 다 고친 칸 = 내 값 유지 + 안내. 그 뒤 처음 값 = 새 판 (판 검사 우회로 남의 값을 덮지 않게)
      const N=toF(ns),cur=read(),theirs=[];
      Object.keys(FN).forEach(k=>{const mine=cur[k]!==F[k],their=N[k]!==F[k];if(their)theirs.push(FN[k]+(mine?' (내 입력 유지)':''));if(!mine){const f=fld(k);if(f)f.value=N[k]}});
      Object.assign(F,N);
      st.base=Number(ns.version)||st.base;st.stale=null;c.showBand('새 판을 받았습니다. 내가 고친 칸은 그대로 두었습니다'+(theirs.length?' (다른 사람이 바꾼 곳 : '+theirs.join(', ')+')':'')+'. 확인 뒤 다시 저장해 주세요.','warn')}
    catch(e){if(!st.closed)c.showBand((e&&e.message)||'새 판을 받지 못했습니다.','bad')}finally{if(b&&b.isConnected)b.disabled=false}}}])}
  async function save(){
    if(st.closed)return false;
    if(st.stale){band();return false}
    const v=read(),id=String(v.site_id||'').trim().toLowerCase();
    if(isNew){   // 서버와 같은 규칙으로 먼저 거른다 (계약 4-3 2항)
      if(!LL_SITE_RX.test(id))return {ok:false,error:'현장 코드는 영문 소문자 · 숫자로 시작하고, 영문 소문자 · 숫자 · _ · - 로 2~40자입니다.',field:fld('site_id')};
      if(/-case-/i.test(id))return {ok:false,error:'현장 코드에 "-case-" 는 쓸 수 없습니다.',field:fld('site_id')};
      if(LL_RESERVED.indexOf(id)>=0)return {ok:false,error:'"'+id+'" 는 쓸 수 없는 현장 코드입니다.',field:fld('site_id')};
      if(llSite(id))return {ok:false,error:'이미 있는 현장 코드입니다.',field:fld('site_id')};
    }
    const name=String(v.name||'').trim();if(!name)return {ok:false,error:'현장 이름을 써 주세요.',field:fld('name')};
    const pg=String(v.pages||'').trim();if(pg&&!/^\d{1,5}$/.test(pg))return {ok:false,error:'원본 쪽 수는 0 이상의 정수입니다.',field:fld('pages')};
    const site={site_id:isNew?id:s.site_id,name:name,country:String(v.country||'').trim(),org:String(v.org||'').trim(),date:String(v.date||'').trim(),board_project:String(v.board_project||'').trim(),
      pages:pg?Number(pg):0,kw:String(v.kw||'').split(',').map(x=>x.trim()).filter(Boolean),status:v.status==='archived'?'archived':'active'};
    const pay={site:site};if(!isNew&&st.base)pay.baseVersion=st.base;
    const dup={ok:false,error:'같은 코드의 현장이 이미 있습니다. 현장 코드를 바꿔 주세요.',field:fld('site_id')};
    if(isNew){   // T015 fix2 V1R2-02 : LL.sites 에는 보관 현장이 없을 수 있다. 서버는 같은 코드면 기존 현장을 고치므로 저장 직전에 보관 포함 목록으로 확인 (관리자 신규 저장 때만 +1 요청)
      let ex;
      try{ex=await api('ll_sites',{fresh:true,includeArchived:true},{flow:'Lessons Learned 현장'})}
      catch(e){if(st.closed)return false;return {ok:false,error:'현장 목록을 확인하지 못했습니다. 잠시 뒤 다시 저장해 주세요.'}}
      if(st.closed)return false;
      if((Array.isArray(ex&&ex.sites)?ex.sites:[]).some(x=>x&&x.site_id===id))return {ok:false,error:'이미 있는 현장 코드입니다. 보관된 현장일 수 있습니다.',field:fld('site_id')};
    }
    let r;
    try{r=await api('ll_site_save',pay,{flow:'Lessons Learned 현장'})}
    catch(e){if(st.closed)return false;if(llIsStale(e)){if(isNew)return dup;st.stale=e;band();return false}return {ok:false,error:(e&&e.message)||'저장하지 못했습니다.'}}   // T015 fix2 V1R2-02 : 신규 창은 [새로 고침] 대신 코드 바꾸기 안내
    const ns=r&&r.site;
    if(ns&&ns.site_id){const list=(LL.sites||[]).slice(),i=list.findIndex(x=>x.site_id===ns.site_id);
      const m=Object.assign({},i>=0?list[i]:{stats:{total:0,bad:0,good:0,draft_count:0}},ns);if(i>=0)list[i]=m;else list.push(m);LL.sites=list}
    st.closed=true;
    const msg=!isNew?'현장을 저장했습니다.':r&&r.created===false?'이미 있던 현장 ('+id+') 의 정보를 고쳤습니다. 현장 목록에서 확인해 주세요.':'현장을 추가했습니다.';   // T015 fix2 V1R2-02 : 응답 created 를 본다
    setTimeout(()=>{c.close(true);llSay(msg);if(typeof view!=='undefined'&&view==='lessons')llRender(true);llLoad()},0);
    return {ok:true};
  }
  return c;
}

/* ---------- 이벤트 ---------- */
function llBind(){
  const root=llRoot();if(!root||root._llBound)return;root._llBound=true;
  root.addEventListener('click',e=>{
    const t=e.target;if(t.closest('#ll-lb'))return;
    const act=t.closest('[data-ll-act]');
    if(act){const a=act.dataset.llAct;
      if(a==='retry'){LL.err='';LL.errCode='';llRender();llLoad(true);return}
      if(a==='autosetup'){llRunAutoSetup();return}
      if(a==='home'){LL.xf=null;LL.from='site';llGo({s:null,no:null});return}   // T015 : 현장 선택으로 가면 연결 거르기 풀기
      if(a==='backfrom'){llGo({s:null,no:null},{restore:true});return}   // LL-UX-02 : 전 현장 검색 / 연결 사례 목록으로 복귀
      if(a==='list'){LL.from='site';llGo({s:LL.route.s,no:null},{restore:true});return}
      if(a==='dretry'){const c=llCasesOf(LL.route.s).find(x=>x.case_no===LL.route.no);if(c){delete LL.detailErr[c.case_id];llRender()}return}
      if(a==='gclr'){LL.gq='';try{sessionStorage.setItem('ll-gq','')}catch(x){}llRender();const i=document.getElementById('ll-gq');if(i)i.focus();return}
      if(a==='clr'){const f=llFilt(LL.route.s);f.q='';llFiltSave(LL.route.s);const i=document.getElementById('ll-q');if(i)i.value='';llRenderList(root,llSite(LL.route.s),true);if(i)i.focus();return}
      if(a==='freset'){const s=LL.route.s;LL.f[s]={q:'',type:[],disc:[],phase:[]};llFiltSave(s);llRender();return}
      if(a==='incunc'){const s=LL.route.s,f=llFilt(s);if(f.disc.length&&f.disc.indexOf(LL_NONE)<0)f.disc.push(LL_NONE);if(f.phase.length&&f.phase.indexOf(LL_NONE)<0)f.phase.push(LL_NONE);llFiltSave(s);llRenderList(root,llSite(s),true);return}
      // T015 · LL-USE-02 : 쓰기 · 복사 · CSV 단추
      const D=root._llDetail;
      if(a==='copysum'){if(D&&D.d)llCopySummary(D.site,D.d);return}
      if(a==='csv'){const s=LL.route&&llSite(LL.route.s);if(s)llExportCsv(s);return}
      if(a==='edit'){if(D&&D.d)llEdit(D.d.site_id||LL.route.s,D.d);return}
      if(a==='new'){if(LL.route&&LL.route.s)llEdit(LL.route.s,null);return}
      if(a==='archive'||a==='restore'){if(D&&D.d)llArchive(D.d,a==='restore');return}
      if(a==='dfresh'){llDetailFresh();return}
      if(a==='archtoggle'){if(!llAdmin())return;LL.arch=!LL.arch;LL.since='';llRender();(LL.loadP||Promise.resolve()).then(()=>{LL.since='';llLoad()});return}
      if(a==='siteadd'){llSiteEdit(null);return}
      if(a==='xfclr'){LL.xf=null;llRender();return}
      return}
    const se=t.closest('[data-ll-sedit]');   // T015 : 관리자 현장 고치기
    if(se){const s=llSite(se.dataset.llSedit);if(s)llSiteEdit(s);return}
    const xg=t.closest('[data-ll-xi]');   // T015 : 상세의 연결 칩
    if(xg){const D=root._llDetail,l=D&&Array.isArray(D.links)?D.links[+xg.dataset.llXi]:null;if(l)llLinkGo(l);return}
    const ch=t.closest('[data-ll-f]');
    if(ch&&LL.route&&LL.route.s){const s=LL.route.s,f=llFilt(s),g=ch.dataset.llF,v=ch.dataset.llV;
      if(!v)f[g]=[];else{const i=f[g].indexOf(v);if(i>=0)f[g].splice(i,1);else f[g].push(v)}
      llFiltSave(s);llRenderList(root,llSite(s),true);return}
    const kw=t.closest('[data-ll-kw]');
    if(kw){const v=kw.textContent;
      if(kw.dataset.llKw==='g'){LL.gq=v;try{sessionStorage.setItem('ll-gq',v)}catch(x){}llRender()}
      else{const f=llFilt(LL.route.s);f.q=v;llFiltSave(LL.route.s);const i=document.getElementById('ll-q');if(i)i.value=v;llRenderList(root,llSite(LL.route.s),true)}
      return}
    const mr=t.closest('[data-ll-mretry]');
    if(mr){const v=String(mr.dataset.llMretry||''),p=v.indexOf(':');if(p>0)llRetryMedia(v.slice(0,p),v.slice(p+1));return}
    const dc=t.closest('[data-ll-dlcancel]');
    if(dc){llDlCancel(dc.dataset.llDlcancel);return}
    const dl=t.closest('[data-ll-dl]');
    if(dl){const s=llSite(dl.dataset.llDl);if(s&&s.pptx)llDownload({target:'pptx',site_id:s.site_id,fileId:s.pptx.file_id},s.pptx.name,dl,dl.parentNode.querySelector('.ll-dls'));return}
    const at=t.closest('[data-ll-att]');
    if(at){llDownload({target:'attachment',att_id:at.dataset.llAtt,fileId:at.dataset.llFid||''},at.dataset.llFnm||'',at,at.parentNode.querySelector('.ll-dls'));return}
    const z=t.closest('[data-ll-lb]');
    if(z){llLbOpen(z.dataset.llLb,+z.dataset.llI,z);return}
    const go=t.closest('[data-ll-go]');
    if(go){llGo({s:LL.route.s,no:+go.dataset.llGo});return}
    const card=t.closest('.ll-card');
    if(card){const s=card.dataset.llSite,no=+card.dataset.llNo;
      if(LL.route&&!LL.route.s){
        LL.from=LL.xf?'xf':(LL.gq.trim()?'global':'site');
        LL.detailQ=LL.gq.trim();   // LL-UX-02 : 현장 저장 필터를 덮어쓰지 않고 상세 하이라이트용 임시 검색어만 보관
      }else{LL.from='site';LL.detailQ=''}
      llGo({s:s,no:no});return}
    const op=t.closest('.ll-open');
    if(op){LL.from='site';LL.detailQ='';llGo({s:op.dataset.llSite,no:null});return}
  });
  root.addEventListener('input',e=>{
    const t=e.target;
    if(t.id==='ll-gq'){LL.gq=t.value;clearTimeout(LL.gT);LL.gT=setTimeout(()=>{try{sessionStorage.setItem('ll-gq',LL.gq)}catch(x){}
      const m=document.getElementById('ll-gres');if(!m)return;const keep=root.scrollTop;llRenderPickBody();root.scrollTop=keep},120)}
    else if(t.id==='ll-q'&&LL.route&&LL.route.s){const s=LL.route.s;llFilt(s).q=t.value;clearTimeout(LL.qT);LL.qT=setTimeout(()=>{llFiltSave(s);if(LL.route&&LL.route.s===s&&!LL.route.no)llRenderList(root,llSite(s),true)},120)}
  });
  // T014 1바퀴 V1R1-03 : 보는 동안 스크롤 자리를 경로별로 기억 (다른 대분류 탭으로 나가면 #ll-root 가 숨어 0 이 되므로, 브라우저 [뒤로] 로 돌아올 때 쓸 값을 미리 둔다)
  root.addEventListener('scroll',()=>{if(typeof view!=='undefined'&&view==='lessons'&&LL.route&&LL.wantScroll==null&&root.clientHeight>0&&!root._llWait)LL.scroll[llRouteKey()]=root.scrollTop},{passive:true});   // T015 (T014 V2 메모) : 저장 · 보관 뒤 상세 캐시를 지워 '불러오는 중' 짧은 화면이 되면 기억한 자리를 덮어쓰지 않는다
  root.addEventListener('submit',e=>{if(e.target.closest('[data-ll-form]'))e.preventDefault()});
  root.addEventListener('keydown',e=>{if(e.key==='Escape'&&(e.target.id==='ll-q'||e.target.id==='ll-gq')&&e.target.value){e.preventDefault();e.stopPropagation();const b=e.target.parentNode.querySelector('.ll-clr');if(b)b.click()}});
  const cr=document.getElementById('llcrumb');
  if(cr)cr.addEventListener('click',e=>{const b=e.target.closest('[data-ll-crumb]');if(!b)return;if(b.dataset.llCrumb==='home'){LL.xf=null;LL.from='site';llGo({s:null,no:null})}else if(LL.route){LL.from='site';llGo({s:LL.route.s,no:null})}});
  const tab=document.getElementById('tabLL');if(tab)tab.addEventListener('click',()=>llShow());
  window.addEventListener('hashchange',llOnHash);
  window.addEventListener('keydown',e=>{
    if(typeof view==='undefined'||view!=='lessons')return;
    if(LL.lb){const lbe=document.getElementById('ll-lb');if(!lbe||lbe.hidden||!document.contains(lbe)){LL.lb=null}}   // T014 1바퀴 V1R1-02 : 화면에 없는 크게 보기가 키를 붙잡지 않게
    if(LL.lb){
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();llLbClose()}
      else if(e.key==='ArrowLeft'){e.preventDefault();llLbStep(-1)}
      else if(e.key==='ArrowRight'){e.preventDefault();llLbStep(1)}
      else if(e.key==='+'||e.key==='='){e.preventDefault();llLbToggleZoom(null,true)}
      else if(e.key==='-'||e.key==='0'){e.preventDefault();llLbToggleZoom(null,false)}
      else if(e.key===' '&&!(document.activeElement&&document.activeElement.tagName==='BUTTON')){e.preventDefault();llLbToggleZoom(null)}
      else if(e.key==='Tab'){e.preventDefault();const bs=['ll-lbz','ll-lbx','ll-lbp','ll-lbn','ll-lbretry'].map(i=>document.getElementById(i)).filter(b=>b&&!b.hidden),k=bs.indexOf(document.activeElement);const n=bs[(k+(e.shiftKey?-1:1)+bs.length)%bs.length];if(n)n.focus()}
      return}
    if(e.key!=='/'||e.ctrlKey||e.metaKey||e.altKey||e.isComposing)return;
    if(document.querySelector('dialog[open]'))return;
    const a=document.activeElement||{};if(/^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName||'')||a.isContentEditable)return;
    const i=document.getElementById(LL.route&&LL.route.s&&!LL.route.no?'ll-q':'ll-gq');if(i){e.preventDefault();i.focus()}
  },true);
}
function llRenderPickBody(){   // 전체 검색 입력 중에는 머리 (검색 칸) 는 두고 결과만 다시 그린다
  const root=llRoot(),m=document.getElementById('ll-gres');if(!root||!m)return;
  const tmp=document.createElement('div');
  llRenderPick(tmp);const nm=tmp.querySelector('#ll-gres');if(nm){m.innerHTML=nm.innerHTML;llHydrate(m);llSyncDlUi()}
}

window.llSyncTab=llSyncTab;window.llSyncPerm=llSyncPerm;window.llSetBoot=llSetBoot;window.llReset=llReset;window.llNavUrl=llNavUrl;window.llRouteKey=llRouteKey;
window.llFromNav=llFromNav;window.llShow=llShow;window.llGo=llGo;window.llParse=llParse;window.llSrc=llSrc;window.llLbClose=llLbClose;
window.llXChip=llXChip;window.llXSet=llXSet;window.llXFill=llXFill;window.llXGo=llXGo;window.llEdit=llEdit;window.llLinkGo=llLinkGo;window.llSiteEdit=llSiteEdit;
window.llRecommend=llRecommend;window.llSuggestBox=llSuggestBox;   // LL-USE-01 : 일정표 · 설계도서 자동 관련 사례 추천
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',llBind);else llBind();
})();
