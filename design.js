/* DECV 프로젝트 관리 · 설계도서 관리 화면 (도면검토실 v2 이식, 2단계)
 * 현장 목록, 현장 종합현황, 인허가, 제출도서, 설계단계 Tracker, BD·TD·ED 출도 현황
 * index.html의 공용 함수(api, el, esc, $, setSave, iso, NOW, PERMS, view, setTabs, showHome)를 쓴다. */
const DS={recs:null,perm:null,err:'',page:'list',site:null,sub:'overview',track:'final',withRef:false,q:'',cat:'전체',ref:false,pq:'',pst:'전체',sq:'',sst:'전체',since:'',syncedAt:0,syncP:null,optSaving:Object.create(null),_srvLatest:Object.create(null),_srvDeleted:Object.create(null)};
let EXTERNAL=false;
const D_STAGE_LIST=[['MP','MP','Master plan'],['CONCEPT','CONCEPT','Concept design'],['EP_ER','EP / ER','EP / ER 세부 구분 확인'],['BD','BD','Basic design'],['TD','TD','Technical design'],['TDFF','TDFF','TDFF 도서 · 범위 확인'],['ED','ED','Execution design'],['INTERIOR','INTERIOR','Interior design'],['EXTERIOR','EXTERIOR','Exterior special design'],['LANDSCAPE','LANDSCAPE','Landscape design']];
const D_ORDER=['MP','CONCEPT','EP_ER','BD','TD','ED'];
const D_PERMIT_ST=['계획','준비 중','접수','보완 요청','재접수','승인','해당 없음','확인 필요'];
const D_SUB_ST=['제출 예정','작성 중','접수','검토 중','보완 요청','재제출','검토 완료','확인 필요'];
const D_PERMIT_CAT=['도시계획·MP','투자·사업권','토지·LURC','건축 BD','TD·건축허가','소방·PCCC','환경·인프라','준공·사용승인','기타'];
const D_SUB_STAGE=['MP','CD','BD','TD','ED','인허가 승인본','착공용','변경설계','준공'];
const D_SUB_DISC=['ARCH','STR','MEP','PCCC','LANDSCAPE','INTERIOR','OTHER'];
const D_DONE=['승인','해당 없음','검토 완료'];
/* T006 (요청서 v8 DM-01 · 03 · 04 · 05): 도서 구분 · 분야별 설계사 · DOC 검사 · 계약 연결 키. 새 칸은 모두 선택 입력, 비면 저장하지 않는다 (옛 기록 모양 그대로) */
const D_DOC_CLASS=['인허가 도서','특화도서','기타'],D_DC_NONE='구분 미지정',D_DC_SPECIAL='특화도서',D_DC_CHIPS=['전체','인허가 도서','특화도서',D_DC_NONE];
const D_SPECIAL_TYPE=['인테리어','외부환경(사인·색채·경관조명)','조경','기타'];
const D_NEW_KEYS=['docClass','specialType','contractRef','contractStage','budgetItem','vendor'];   // 제출도서 · 도면 새 칸 : 설계파트 (dStaff) 만 고르고, 외부 화면에는 두지 않는다
const D_DSG_FIELDS=['외부환경','인테리어','조경','건축','구조','MEP','기타'],D_DSG_SUGGEST={field:'외부환경',firm:'PAX',scope:'사인·색채·경관조명 컨셉'};   // DM-03 새 줄 기본 제안값 (고칠 수 있음, 기존 현장에 써 넣지 않음)
const D_DOC_INSP='DOC 검사',D_CAT_DONE='준공·사용승인';
const dDocClass=d=>D_DOC_CLASS.indexOf(d&&d.docClass)>=0?d.docClass:D_DC_NONE;   // 칸이 없거나 목록 밖 값 = 구분 미지정
const dDcText=d=>{const c=dDocClass(d);return c===D_DC_SPECIAL&&d.specialType?c+' · '+d.specialType:c};
const dNoContract=d=>!String((d&&d.contractRef)||'').trim();   // DM-05 "계약 연결 안 됨" = 계약 번호 · 이름 (contractRef) 이 빈 도서
const dIsDocInsp=r=>!!r&&r.kind==='permit'&&r.data.category===D_CAT_DONE&&/DOC\s*검사/i.test(String(r.data.title||''));
const dDocInsp=site=>dBy(site,'permit').filter(dIsDocInsp);
const dDesigners=d=>(Array.isArray(d&&d.designers)?d.designers:[]).filter(x=>x&&typeof x==='object'&&(String(x.firm||'').trim()||String(x.field||'').trim()));
const dDsgText=x=>(String(x.field||'').trim()||'분야 미기재')+' : '+(String(x.firm||'').trim()||'설계사 미기재')+(String(x.scope||'').trim()?' ('+String(x.scope).trim()+')':'');

/* ---------- 도우미 ---------- */
const dToday=()=>iso(NOW);
function dPeriodEnd(p){let m=/^(\d{4})-(\d{2})$/.exec(p||'');if(m){const mo=+m[2];return mo>=1&&mo<=12?new Date(Date.UTC(+m[1],mo,0)).toISOString().slice(0,10):''}
  m=/^(\d{4})-Q([1-4])$/.exec(p||'');return m?new Date(Date.UTC(+m[1],+m[2]*3,0)).toISOString().slice(0,10):''}
const dPeriodLabel=s=>s?s.replace('-Q','년 Q').replace(/^(\d{4})-(\d{2})$/,'$1.$2'):'일정 미설정';
const dLimit=d=>d.targetDate||dPeriodEnd(d.targetPeriod||'');
const dLate=d=>{const l=dLimit(d);return !!l&&l<dToday()&&D_DONE.indexOf(d.status)<0};
const dStageDiff=d=>!!d.issueTargetPeriod&&!!d.finalTargetDate&&d.issueTargetPeriod!==d.finalTargetDate.slice(0,7);
/** T006 S-01: 현재 단계. 최종 완료일 (finalCompletedDate) 이 있는 마지막 단계 → 없으면 출도 완료 (issueState '완료') 마지막 단계 "(출도 기준)" → 없으면 현장 기준 설계단계 (baselineStage) "(기준 단계)" → 미확인 */
function dCurInfo(rows,site){
  const fin=D_ORDER.filter(s=>rows.some(r=>r.data.stage===s&&r.data.finalCompletedDate)).pop();if(fin)return {stage:fin,src:'final',text:fin};
  const iss=D_ORDER.filter(s=>rows.some(r=>r.data.stage===s&&r.data.issueState==='완료')).pop();if(iss)return {stage:iss,src:'issue',text:iss+' (출도 기준)'};
  const pj=site?dRec(site):null,b=pj&&pj.kind==='project'?String(pj.data.baselineStage||'').trim():'';if(b&&b!=='미등록')return {stage:b,src:'base',text:b+' (기준 단계)'};
  return {stage:'',src:'',text:'미확인'}}
const D_CUR_NOTE={final:'완료일 기재 기준',issue:'완료일 없음 · 출도 완료 기준',base:'완료일 · 출도 완료 없음 · 현장 기준 설계단계','':'완료일 · 출도 완료 · 기준 단계 없음'};
const dCurStage=(rows,site)=>dCurInfo(rows,site||(rows[0]&&rows[0].project)).text;
const dStageName=id=>{const s=D_STAGE_LIST.find(x=>x[0]===id);return s?s[1]:id};
const dP=()=>DS.perm||PERMS||{};
/** ISO 시각 → 현지 'YYYY-MM-DD HH:mm' */
const dTime=iso=>{if(!iso)return '';const t=new Date(iso);if(isNaN(t))return String(iso).slice(0,16);const p=n=>String(n).padStart(2,'0');return t.getFullYear()+'-'+p(t.getMonth()+1)+'-'+p(t.getDate())+' '+p(t.getHours())+':'+p(t.getMinutes())};
const dStaff=()=>['관리자','설계파트'].indexOf(dP().role)>=0;
/** K02 · K04 : 서버 Design.gs dActor_(perm) 와 같은 작성자 표기 (외부 org 공백 · '사내' 는 '외부') */
function dActor(p){p=p||dP();const raw=String((p&&p.org)||'').trim();const o=p&&p.external&&(!raw||raw==='사내')?'외부':raw;return String((p&&p.name)||'')+(o&&o!=='사내'?' ('+o+')':'')}
/** K04 · K05 : 외부 화면 마스킹 · 사내 전용 4종 · 내부 칸 목록 (Design.gs 계약 일치, 이중 보호) */
const D_STAFF_KINDS=['rule','check','special','transmittal'];
const D_EXT_PERSON=['responseBy','assignee','verifiedBy','reviewer','owner','checkedBy'];
const D_EXT_INNER='사내';
const D_EXT_HIDE_KEYS=['reviewerNote','aiFollow','items','reviewSource','contractRef','contractStage','budgetItem','vendor','docClass','specialType','designers','createdBy','updatedBy','intakeBy','intakeAt','folderId','sourceDriveId'];
const dExtSelf=(p,v)=>!!p&&typeof v==='string'&&v!==''&&(v===p.name||v===dActor(p));
const dExtMaskName=v=>{if(!dP().external||v==null)return v;const s=String(v);if(!s.trim())return '';return dExtSelf(dP(),s)?s:D_EXT_INNER};
const dExtMaskActor=v=>{if(!dP().external||v==null)return v;const s=String(v);if(!s.trim())return '';return s===dActor(dP())?s:D_EXT_INNER};
/** K04 : AI 묶음 의견 본문 '담당자:' 줄은 외부 화면 표시 · 검색 · 내보내기에서 마스킹 (원본 데이터 유지) */
const dExtMaskKo=v=>{if(!dP().external||typeof v!=='string'||!v)return v;
  const one=s=>s.replace(/(^|\r?\n)([ \t]*담당자[ \t]*:[ \t]*)([^\r\n]*)/g,(m,br,pre,rest)=>br+pre+(rest.trim()?D_EXT_INNER:''));
  if(!/(^|\r?\n)\d+\. \[[ABC-]\] /.test(v))return one(v);
  const parts=v.split(/(\r?\n(?=\d+\. \[[ABC-]\] ))/);
  for(let pi=0;pi<parts.length;pi+=2){
    const blk=parts[pi];if(!/^\d+\. \[[ABC-]\] /.test(blk)){parts[pi]=one(blk);continue}
    const toks=blk.split(/(\r?\n)/),L=[];for(let i=0;i<toks.length;i+=2)L.push(toks[i]);
    let basisIdx=-1,noteIdx=-1;
    for(let i=1;i<L.length;i++)if(/^   근거[ \t]*:/.test(L[i])){basisIdx=i;break}
    for(let i=Math.max(1,basisIdx+1);i<L.length;i++)if(/^   담당자[ \t]*:/.test(L[i])){noteIdx=i;break}
    if(noteIdx<0){parts[pi]=one(blk);continue}
    let end=noteIdx;
    while(end+1<L.length&&/^   /.test(L[end+1]))end++;
    if(end===noteIdx&&pi+2<parts.length&&noteIdx+1<L.length&&L[noteIdx+1].trim()!=='')end=L.length-1;
    const out=[];
    for(let i=0;i<L.length;i++){
      if(i===noteIdx){out.push(L[i].replace(/^(   담당자[ \t]*:[ \t]*)(.*)$/,(m,pre,rest)=>pre+(rest.trim()||end>noteIdx?D_EXT_INNER:'')));i=end;if(2*i+1<toks.length)out.push(toks[2*i+1]);continue}
      out.push(one(L[i]));if(2*i+1<toks.length)out.push(toks[2*i+1]);
    }
    parts[pi]=out.join('');
  }
  return parts.join('')};
/** K04 : 기존 AI 설계개요 가져오기 notes 의 사내 이름('· <이름> 가져옴') 및 내부 의견('· 의견: ...') 외부 이중 마스킹 */
const dExtMaskOvrNote=v=>{if(!dP().external||typeof v!=='string'||!v)return v;
  if(!/AI 검토 [^\r\n]*가져옴/.test(v))return v;
  return v.replace(/(AI 검토 [^\r\n·]*·[ \t]*)([^\r\n·]*?)([ \t]*)(가져옴)/g,(m,a,nm,sp,g)=>a+(nm.trim()?D_EXT_INNER+(sp||' '):sp)+g)
    .replace(/[ \t]*·[ \t]*의견[ \t]*:[\s\S]*/,'')};
/** K03 : YYYY-MM-DD 달력 유효 날짜 검사 (서버 dDateOk_ 일치) */
const dDateOk=s=>{if(typeof s!=='string')return false;const v=s.trim();if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const m=v.split('-').map(Number);const t=new Date(Date.UTC(m[0],m[1]-1,m[2]));return t.getUTCFullYear()===m[0]&&t.getUTCMonth()+1===m[1]&&t.getUTCDate()===m[2]};
/** K02 : 검토의견 종결 증빙 5칸 · 비어 있지 않음 판정 · 사내 비설계파트 수정 거절 사유 (Design.gs:4042-4061 일치) */
const D_EVID_KEYS=['evidenceDrawing','verifiedRevision','evidence','verifiedBy','verifiedDate'];
const dHasEv=v=>{if(v===undefined||v===null||v===false)return false;if(typeof v==='string')return v.trim().length>0;if(Array.isArray(v))return v.length>0;if(typeof v==='object')return Object.keys(v).length>0;return true};
function dIssueDeny(rec){const P=dP();if(!rec||dStaff()||P.external)return '';
  const raw=rec.data&&rec.data.createdBy;
  if(!String(raw||'').trim())return '등록자가 없는 옛 검토의견은 관리자 · 설계파트만 고칠 수 있습니다.';
  if(raw!==dActor(P))return '다른 사람이 등록한 검토의견은 관리자 · 설계파트만 고칠 수 있습니다.';
  return ''}
/* ---------- T007 저장 거절 (판 검사) : 기존 기록 저장은 받은 updated 를 record.baseUpdated 로 보낸다 (API_CHANGES_R02 2절) ---------- */
/** 기존 기록 저장 본문. rec = 열 때 (고치기 전) 받은 기록. 새 기록이면 baseUpdated 없음 */
const dRecBody=(rec,id,project,kind,data)=>{const o={id:id,project:project,kind:kind,data:data};if(rec&&rec.updated)o.baseUpdated=rec.updated;return o};
/* T007 fix1 (V1R1-04): 거절된 (기록 ID · 받은 판 baseUpdated) 은 새로 고치기 (dReload) 전까지 다시 보내지 않는다 : 요청 0 + 같은 거절 안내 (창 저장의 stale 막음과 같은 규칙) */
let D_STALE={},D_NUM_PEND={};   // D_NUM_PEND : 번호 넣기 거절 뒤 다시 채울 내 입력 (기록 ID → 번호)
const dStaleKey=r=>r&&r.id&&r.baseUpdated?r.id+'|'+r.baseUpdated:'';
const dStaleErr=x=>{const e=new Error(x.message||'');e.code=x.code;e.resp=x.resp;return e};
async function dApiSave(action,payload,opt){
  if(action==='d_save'){const k=dStaleKey(payload.record);if(k&&D_STALE[k])throw dStaleErr(D_STALE[k]);
    try{return await api(action,payload,opt)}catch(e){if(k&&isStale(e))D_STALE[k]={message:e.message,code:e.code,resp:e.resp};throw e}}
  const R=payload.records||[],res=new Array(R.length),send=[];   // d_save_many : 막힌 건은 보내지 않고 건별 거절 결과로 돌려준다
  R.forEach((r,i)=>{const k=dStaleKey(r),x=k&&D_STALE[k];if(x)res[i]=Object.assign({},x.resp||{},{code:x.code,error:x.message});else send.push(i)});
  if(send.length){const j=await api(action,Object.assign({},payload,{records:send.map(i=>R[i])}),opt);
    send.forEach((i,n)=>{const x=(j.results||[])[n]||{},k=dStaleKey(R[i]);res[i]=x;if(k&&(x.code==='STALE'||x.code==='REV_REQUIRED'))D_STALE[k]={message:x.error,code:x.code,resp:x}})}
  return {ok:true,results:res}}
/** T010: 설계도서 먼저 보여 주기 + 0.8초 모으기 (d_save_many) 엔진 */
const D_SAVE_BATCH_MS=800,D_SAVE_MAX_WAIT_MS=1600;
let D_OPT_SEQ=0,D_SAVE_TIMER=null,D_SAVE_FIRST_AT=0,D_OPT_FLUSH_P=null;
const D_SAVE_Q=[],D_INFLIGHT_IDS=new Set(),D_OPT_PREV=Object.create(null),D_OPT_ID_MAP=Object.create(null);
const D_OPT_ROLL_SEQ=Object.create(null);   // T010 (V1R4B-03): 기록별 되돌림 횟수 (앞선 저장 배출 성공 여부 확인용)
const dClone=o=>o==null?o:JSON.parse(JSON.stringify(o));
const dIsOptSaving=id=>!!(id&&DS.optSaving&&DS.optSaving[id]);
const dSiteHasOptSaving=site=>!!(site&&DS.optSaving&&Object.keys(DS.optSaving).some(k=>DS.optSaving[k]&&DS.optSaving[k].site===site));
function dOptServerBase(id){
  const orig=D_OPT_PREV[id];
  if(!orig||orig.isNew)return null;
  return orig;
}
function dOptHasPending(){return D_SAVE_Q.length>0||D_INFLIGHT_IDS.size>0||Object.keys(DS.optSaving).length>0}
function dOptCancelAll(){
  if(D_SAVE_TIMER){clearTimeout(D_SAVE_TIMER);D_SAVE_TIMER=null}
  D_SAVE_FIRST_AT=0;D_SAVE_Q.length=0;D_INFLIGHT_IDS.clear();
  Object.keys(DS.optSaving).forEach(k=>{delete DS.optSaving[k]});
  Object.keys(D_OPT_PREV).forEach(k=>{delete D_OPT_PREV[k]});
  Object.keys(D_OPT_ID_MAP).forEach(k=>{delete D_OPT_ID_MAP[k]});
  DS._srvLatest=Object.create(null);DS._srvDeleted=Object.create(null);
}
function dOptEnqueue(item){
  const sk=dStaleKey(item.record);
  if(sk&&D_STALE[sk]){
    const err=dStaleErr(D_STALE[sk]);
    if(item.onStaleBlocked)item.onStaleBlocked(err);
    else if(item.onRollback)item.onRollback(err);
    return false;
  }
  if(!DS.recs)DS.recs=[];
  if(typeof CACHE_STATE!=='undefined'&&CACHE_STATE.dsStale)item.fromStaleCache=true;
  const id=item.id,nowIso=new Date().toISOString();
  if(!Object.prototype.hasOwnProperty.call(D_OPT_PREV,id)){
    if(item.isNew)D_OPT_PREV[id]={isNew:true};
    else{
      const cur=DS.recs.find(x=>x.id===id)||item.prevRec;
      D_OPT_PREV[id]=cur?dClone(cur):{isNew:true};
    }
  }
  if(item.isNew){
    const idx=DS.recs.findIndex(x=>x.id===id);
    const optRec={id:id,project:item.site,kind:item.kind,data:dClone(item.record.data),created:nowIso,updated:'',_optTemp:true};
    if(idx>=0)DS.recs[idx]=optRec;else DS.recs.push(optRec);
  }else{
    const idx=DS.recs.findIndex(x=>x.id===id);
    const baseRec=idx>=0?DS.recs[idx]:item.prevRec;
    const optRec=Object.assign({},baseRec||{id:id,project:item.site,kind:item.kind,created:nowIso,updated:''},{data:dClone(item.record.data)});
    if(idx>=0)DS.recs[idx]=optRec;else DS.recs.push(optRec);
  }
  DS.optSaving[id]={site:item.site,kind:item.kind,isNew:!!item.isNew,label:item.label||'저장 중',startedAt:performance.now()};
  dFinalReset();
  const qIdx=D_SAVE_Q.findIndex(q=>q.id===id);
  if(qIdx>=0){
    const prev=D_SAVE_Q[qIdx];
    prev.record=Object.assign({},prev.record,{data:dClone(item.record.data)});
    prev.copyText=item.copyText||prev.copyText;
    prev.onCommit=item.onCommit||prev.onCommit;
    if(item.onRollback){
      prev.onRollback=item.onRollback;
      prev.onBaseAdvance=item.onBaseAdvance||null;
      prev.modalRecId=item.modalRecId||'';
      prev.onModalBatchRollback=item.onModalBatchRollback||null;
    }else{
      if(item.onBaseAdvance)prev.onBaseAdvance=item.onBaseAdvance;
      if(item.modalRecId!==undefined)prev.modalRecId=item.modalRecId;
      if(item.onModalBatchRollback!==undefined)prev.onModalBatchRollback=item.onModalBatchRollback;
    }
    prev.uiMs=item.uiMs!=null?item.uiMs:prev.uiMs;
    if(item.fromStaleCache)prev.fromStaleCache=true;
    if(item.numberVal!==undefined)prev.numberVal=item.numberVal;
  }else{
    D_SAVE_Q.push(item);
  }
  if(!D_SAVE_FIRST_AT)D_SAVE_FIRST_AT=Date.now();
  if(D_SAVE_TIMER){clearTimeout(D_SAVE_TIMER);D_SAVE_TIMER=null}
  const waitMs=Math.min(D_SAVE_BATCH_MS,Math.max(0,D_SAVE_MAX_WAIT_MS-(Date.now()-D_SAVE_FIRST_AT)));
  D_SAVE_TIMER=setTimeout(()=>{D_SAVE_TIMER=null;dOptFlush()},waitMs);
  return true;
}
async function dOptFlushNow(){
  if(D_SAVE_TIMER){clearTimeout(D_SAVE_TIMER);D_SAVE_TIMER=null}
  D_SAVE_FIRST_AT=0;
  let guard=0;
  while((D_SAVE_Q.length||D_OPT_FLUSH_P)&&guard++<10){
    if(D_OPT_FLUSH_P){try{await D_OPT_FLUSH_P}catch(e){}}
    if(D_SAVE_Q.length)await dOptFlush();
  }
}
function dOptRestoreStateOne(it){
  const id=it.id,orig=D_OPT_PREV[id];
  D_OPT_ROLL_SEQ[id]=(D_OPT_ROLL_SEQ[id]||0)+1;
  if(!DS.recs)DS.recs=[];
  const idx=DS.recs.findIndex(x=>x.id===id);
  if(orig&&orig.isNew){if(idx>=0)DS.recs.splice(idx,1)}
  else if(DS._srvDeleted[id]){if(idx>=0)DS.recs.splice(idx,1)}
  else if(DS._srvLatest[id]){if(idx>=0)DS.recs[idx]=dClone(DS._srvLatest[id]);else DS.recs.push(dClone(DS._srvLatest[id]))}
  else if(orig){if(idx>=0)DS.recs[idx]=dClone(orig);else DS.recs.push(dClone(orig))}
  delete DS.optSaving[id];delete D_OPT_PREV[id];delete DS._srvLatest[id];delete DS._srvDeleted[id];
}
function dOptRollbackBatch(rolled){
  if(!rolled||!rolled.length)return;
  if(rolled.length===1){dOptRollbackOne(rolled[0].it,rolled[0].err);return}
  rolled.forEach(({it})=>{
    dOptRestoreStateOne(it);
    if(it.numberVal!==undefined)D_NUM_PEND[it.id]=it.numberVal;
  });
  dFinalReset();
  if(typeof brdCacheSaveDs==='function')brdCacheSaveDs();
  if(view==='design')renderDesign();else if(typeof updPmLink==='function'){updPmLink();if(view==='board')render()}
  if(typeof dWinRefresh==='function')dWinRefresh();
  const wOpen=typeof dWin==='function'?dWin():null;
  const openRecId=wOpen&&wOpen.dlg&&wOpen.dlg.open?wOpen.dlg._optRecId:'';
  const modalRolled=[],bgRolled=[];
  rolled.forEach(x=>{
    if(openRecId&&x.it.modalRecId&&x.it.modalRecId===openRecId&&typeof x.it.onModalBatchRollback==='function')modalRolled.push(x);
    else bgRolled.push(x);
  });
  if(modalRolled.length)modalRolled[0].it.onModalBatchRollback(modalRolled);
  if(!bgRolled.length)return;
  const hasStale=bgRolled.some(x=>isStale(x.err));
  const list=bgRolled.map(({it,err})=>{
    const who=it.copyText?String(it.copyText).split('\n')[0]:(D_KIND_NAME[it.kind]||it.kind)+' '+it.id;
    const why=isStale(err)?staleMsg(err):dErrMsg(err);
    return who+' : '+why;
  });
  const allCopy=bgRolled.map(({it,err})=>{
    const why=isStale(err)?staleMsg(err):dErrMsg(err);
    return (it.copyText||((D_KIND_NAME[it.kind]||it.kind)+' '+it.id))+'\n사유 : '+why;
  }).join('\n\n');
  const numItems=bgRolled.filter(x=>x.it.numberVal!==undefined);
  const headMsg=hasStale?'설계도서 '+bgRolled.length+'건 중 다른 사람이 먼저 고쳤거나 저장에 실패해 되돌렸습니다. 새로 고침 뒤 다시 저장해 주세요.':'설계도서 '+bgRolled.length+'건 저장에 실패해 되돌렸습니다.';
  const btns=[];
  if(hasStale){
    btns.push({text:'새로 고침',cls:'primary',onClick:async ev=>{
      const b=ev&&ev.currentTarget;if(b){if(b.disabled)return;b.disabled=true}
      try{
        numItems.forEach(({it})=>{D_NUM_PEND[it.id]=it.numberVal});
        if(await dReload()){topBandHide();setSave('새 내용을 불러왔습니다.');renderDesign()}
      }finally{if(b&&b.isConnected)b.disabled=false}
    }});
  }
  btns.push({text:'내 입력 전체 복사',onClick:()=>copyText(allCopy,'내 입력을 복사했습니다.')});
  topBand(headMsg,btns,list,'design');
  setSave(headMsg,true);
}
async function dOptCheckStaleCache(myGen){
  const needSrv=typeof CACHE_STATE!=='undefined'&&CACHE_STATE.dsStale;
  if(needSrv){
    setSave('최신 판을 확인하는 중');
    if(CACHE_STATE.bootPromise){try{await CACHE_STATE.bootPromise}catch(e){}}
    if(myGen!=null&&typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return false;
    if(CACHE_STATE.dsStale){
      try{
        const pay=(typeof SRV_T162!=='undefined'&&SRV_T162&&DS.since)?{since:DS.since}:{};
        const d=await api('d_data',pay,{flow:'보관본 판 확인'});
        if(myGen!=null&&typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return false;
        CACHE_STATE.dsStale=false;
        if(typeof setSyncInd==='function'&&!CACHE_STATE.pmStale)setSyncInd(false);
        dApplyDeltaOrFull(d,{fromCache:true,keepOpt:true});
      }catch(e){
        if(myGen!=null&&typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return false;
        // 확인 실패 시 dsStale 유지 및 미확인 저장 차단 (낡은 덮어쓰기 방지)
        const err=new Error('최신 판을 확인하지 못해 저장을 중단했습니다: '+dErrMsg(e));
        const aborted=[];
        for(let i=D_SAVE_Q.length-1;i>=0;i--){
          if(!D_INFLIGHT_IDS.has(D_SAVE_Q[i].id)){aborted.unshift({it:D_SAVE_Q[i],err:err});D_SAVE_Q.splice(i,1)}
        }
        if(aborted.length)dOptRollbackBatch(aborted);
        return false;
      }
    }
  }
  // 보관본 확인 결과(또는 0.8초 대기 중 boot 완료로 수신된 최신 판) 이미 서버에서 바뀐 기록은 보내기 전에 STALE 거절
  const staleRolled=[];
  for(let i=D_SAVE_Q.length-1;i>=0;i--){
    const it=D_SAVE_Q[i];
    if(it.isNew||!it.record)continue;
    const srvDel=!!DS._srvDeleted[it.id],srvRec=DS._srvLatest[it.id],preRec=D_OPT_PREV[it.id];
    const baseU=String(it.record.baseUpdated||'');
    const srvU=srvRec?String(srvRec.updated||''):'';
    const preU=preRec&&!preRec.isNew?String(preRec.updated||''):'';
    const srvChg=!!(srvRec&&(srvU!==baseU||(!baseU&&!srvU&&preRec&&!preRec.isNew&&JSON.stringify(srvRec.data)!==JSON.stringify(preRec.data))));
    const preStale=!!(preRec&&!preRec.isNew&&preU!==baseU&&(it.fromStaleCache||baseU));
    if(srvDel||srvChg||preStale){
      const latest=srvRec||(preStale?preRec:null);
      D_SAVE_Q.splice(i,1);
      const err=new Error('보관된 지난 화면이 낡았습니다. 다른 사람이 먼저 고쳤습니다. 새로 고침 뒤 다시 저장해 주세요.');
      err.code='STALE';err.resp={code:'STALE',by:(latest&&latest.data&&latest.data.updatedBy)||'',at:(latest&&latest.updated)||''};
      const sk=dStaleKey(it.record);if(sk)D_STALE[sk]={message:err.message,code:err.code,resp:err.resp};
      staleRolled.unshift({it,err});
    }
  }
  if(staleRolled.length)dOptRollbackBatch(staleRolled);
  return true;
}
function dOptRollbackOne(it,err){
  dOptRestoreStateOne(it);
  dFinalReset();
  if(typeof brdCacheSaveDs==='function')brdCacheSaveDs();
  if(view==='design')renderDesign();else if(typeof updPmLink==='function'){updPmLink();if(view==='board')render()}
  if(it.onRollback)it.onRollback(err);
  if(typeof dWinRefresh==='function')dWinRefresh();
}
async function dOptFlush(){
  if(D_SAVE_TIMER){clearTimeout(D_SAVE_TIMER);D_SAVE_TIMER=null}
  D_SAVE_FIRST_AT=0;
  if(!D_SAVE_Q.length)return;
  if(D_OPT_FLUSH_P){
    try{await D_OPT_FLUSH_P}catch(e){}
    if(D_SAVE_Q.length)return dOptFlush();
    return;
  }
  const myGen=typeof BRD_SESSION_GEN==='number'?BRD_SESSION_GEN:0;
  const run=(async()=>{
    const okPre=await dOptCheckStaleCache(myGen);
    if(!okPre||(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY)))))return;
    const ready=[];
    for(let i=0;i<D_SAVE_Q.length;i++){
      if(!D_INFLIGHT_IDS.has(D_SAVE_Q[i].id)){ready.push(D_SAVE_Q[i]);D_SAVE_Q.splice(i,1);i--}
    }
    if(!ready.length)return;
    ready.forEach(it=>{
      D_INFLIGHT_IDS.add(it.id);
      const sd=it.record&&it.record.data;
      if(sd&&typeof sd.supersedes==='string'&&sd.supersedes.indexOf('~opt_')===0){
        const mp=D_OPT_ID_MAP[sd.supersedes];
        if(mp&&dRec(mp))sd.supersedes=mp;else delete sd.supersedes;
      }
    });
    const tS=performance.now();
    let results=null;
    try{
      if(ready.length===1){
        try{
          const r=await dApiSave('d_save',{record:ready[0].record},{flow:'도서 저장',bg:true});
          results=[{record:r.record}];
        }catch(e){results=[{error:e.message,code:e.code,resp:e.resp,errObj:e}]}
      }else{
        results=[];
        for(let i=0;i<ready.length;i+=50){
          const part=ready.slice(i,i+50);
          try{
            const r=await dApiSave('d_save_many',{records:part.map(x=>x.record)},{flow:'도서 저장 (묶음)',bg:true});
            const arr=Array.isArray(r.results)?r.results:[];
            part.forEach((_,k)=>results.push(arr[k]||{error:'저장 결과를 받지 못했습니다.'}));
          }catch(e){part.forEach(()=>results.push({error:e.message,code:e.code,resp:e.resp,errObj:e}))}
        }
      }
    }finally{
      ready.forEach(it=>D_INFLIGHT_IDS.delete(it.id));
    }
    if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;
    if(!Array.isArray(DS.recs))return;
    const srvMs=Math.round(performance.now()-tS);
    let okCnt=0,failCnt=0,lastOkMsg='';
    const rolled=[];
    ready.forEach((it,k)=>{
      const res=(results&&results[k])||{error:'저장 결과를 받지 못했습니다.'};
      const qNextIdx=D_SAVE_Q.findIndex(q=>q.id===it.id);
      const qNext=qNextIdx>=0?D_SAVE_Q[qNextIdx]:null;
      if(res&&res.record&&!res.error&&!res.code){
        okCnt++;
        const oldId=it.id,newId=res.record.id;
        if(oldId!==newId)D_OPT_ID_MAP[oldId]=newId;
        const idx=DS.recs.findIndex(x=>x.id===oldId||x.id===newId);
        delete DS._srvLatest[oldId];delete DS._srvDeleted[oldId];
        if(qNext){
          // 전송 중 2차 편집이 쌓였으면 1차 응답으로 2차 화면을 덮어쓰지 않고, 실 ID · updated 만 갱신
          const keepOpt=Object.assign({},res.record,{data:dClone(qNext.record.data)});
          delete keepOpt._optTemp;
          if(idx>=0)DS.recs[idx]=keepOpt;else DS.recs.push(keepOpt);
          qNext.id=newId;qNext.isNew=false;qNext.record=Object.assign({},qNext.record,{id:newId,baseUpdated:res.record.updated||''});
          if(typeof qNext.onBaseAdvance==='function')qNext.onBaseAdvance(res.record.updated||'',qNext.record);
          delete D_OPT_PREV[oldId];D_OPT_PREV[newId]=dClone(res.record);
          if(oldId!==newId&&DS.optSaving[oldId]){DS.optSaving[newId]=DS.optSaving[oldId];delete DS.optSaving[oldId]}
          const wOwn=typeof dWin==='function'?dWin():null;
          if(wOwn&&typeof wOwn._onOwnOptCommit==='function')wOwn._onOwnOptCommit(keepOpt);
        }else{
          if(idx>=0)DS.recs[idx]=res.record;else DS.recs.push(res.record);
          delete DS.optSaving[oldId];delete D_OPT_PREV[oldId];
          const wOwn=typeof dWin==='function'?dWin():null;
          if(wOwn&&typeof wOwn._onOwnOptCommit==='function')wOwn._onOwnOptCommit(res.record);
        }
        if(it.onCommit){const m=it.onCommit(res.record);if(typeof m==='string'&&m)lastOkMsg=m}
      }else{
        failCnt++;
        const err=res.errObj||(()=>{const e=new Error(res.error||'저장하지 못했습니다.');if(res.code)e.code=res.code;e.resp=res.resp||res;return e})();
        if(qNext){
          D_SAVE_Q.splice(qNextIdx,1);
          // 1차 실패 시 전송 중 들어온 2차 최신 입력(qNext)을 무음 유실하지 않고 2차 기준으로 복구 · 롤백
          rolled.push({it:qNext,err:err});
        }else{
          rolled.push({it,err});
        }
      }
    });
    dFinalReset();
    if(rolled.length){
      dOptRollbackBatch(rolled);
    }else{
      if(typeof brdCacheSaveDs==='function')brdCacheSaveDs();
      if(view==='design')renderDesign();else if(typeof updPmLink==='function'){updPmLink();if(view==='board')render()}
      if(okCnt&&!dOptHasPending()&&lastOkMsg)setSave(lastOkMsg);
      else if(okCnt>1&&!dOptHasPending())setSave('설계도서 '+okCnt+'건을 저장했습니다.');
    }
    if(typeof dWinRefresh==='function')dWinRefresh();
    const maxUi=ready.reduce((a,x)=>Math.max(a,Number(x.uiMs)||0),0);
    if(typeof perfFlow==='function')perfFlow(ready.length>=2?'도서 저장 (0.8초 합침)':'도서 저장',Math.ceil(ready.length/50),0,maxUi,(ready.length>=2?'d_save_many '+ready.length+'건':'d_save 1건')+(failCnt?' (실패 '+failCnt+')':''),srvMs);
  })();
  D_OPT_FLUSH_P=run;
  try{await run}finally{if(D_OPT_FLUSH_P===run)D_OPT_FLUSH_P=null}
  if(D_SAVE_Q.length&&!D_SAVE_TIMER&&!(typeof BRD_SESSION_GEN==='number'&&myGen!==BRD_SESSION_GEN))dOptFlush();
}
function dHydrateCache(c){
  if(!c||!Array.isArray(c.records)||(c.perm&&c.perm.external))return false;
  DS.recs=c.records;DS.perm=c.perm||DS.perm;DS.ver=c.version||DS.ver;DS.since=c.since||'';DS.err='';dFinalReset();
  return true;
}
function dApplyDeltaOrFull(d,opt){
  opt=opt||{};
  if(!d)return false;
  if(d.error){if(!DS.recs)DS.err=d.error;return true}
  if(d.same===true){if(d.since)DS.since=d.since;if(d.perm)DS.perm=d.perm;else if(typeof PERMS!=='undefined'&&PERMS&&Array.isArray(PERMS.sites))DS.perm=PERMS;DS.syncedAt=Date.now();if(!opt.fromCache&&typeof llSyncPerm==='function')llSyncPerm(true);return false}
  if(d.delta===true){
    if(!Array.isArray(DS.recs))DS.recs=[];
    const delSet=new Set(d.deleted||[]),up=d.records||[];
    let chg=false;
    if(delSet.size){
      delSet.forEach(id=>{if(dIsOptSaving(id))DS._srvDeleted[id]=true});
      const before=DS.recs.length;
      DS.recs=DS.recs.filter(r=>!delSet.has(r.id)||dIsOptSaving(r.id));
      if(DS.recs.length!==before)chg=true;
    }
    up.forEach(r=>{
      if(!r||!r.id)return;
      if(dIsOptSaving(r.id)){DS._srvLatest[r.id]=r;return}
      const i=DS.recs.findIndex(x=>x.id===r.id);
      if(i>=0){if(JSON.stringify(DS.recs[i])!==JSON.stringify(r)){DS.recs[i]=r;chg=true}}
      else{DS.recs.push(r);chg=true}
    });
    if(d.since)DS.since=d.since;
    if(d.perm){DS.perm=d.perm;if(!opt.fromCache&&typeof llSyncPerm==='function')llSyncPerm(true)}
    if(d.version)DS.ver=d.version;
    DS.syncedAt=Date.now();
    if(chg)dFinalReset();
    if(typeof brdCacheSaveDs==='function')brdCacheSaveDs();
    return chg;
  }
  if(Array.isArray(d.records)){
    const hadOpt=Object.keys(DS.optSaving).length>0&&opt.keepOpt!==false;
    const canonMap=arr=>{const m=Object.create(null);(arr||[]).forEach(r=>{if(r&&r.id&&!r._optTemp)m[r.id]=r});return m};
    const curSrvMap=opt.fromCache&&Array.isArray(DS.recs)?(()=>{
      const m=Object.create(null);
      DS.recs.forEach(r=>{
        if(!r||!r.id||r._optTemp)return;
        if(dIsOptSaving(r.id)){
          if(DS._srvDeleted&&DS._srvDeleted[r.id])return;
          const b=(DS._srvLatest&&DS._srvLatest[r.id])||dOptServerBase(r.id);
          if(b)m[r.id]=b;
          return;
        }
        m[r.id]=r;
      });
      return m;
    })():null;
    const prevSig=opt.fromCache&&Array.isArray(DS.recs)?DS.recs.length+'|'+(DS.since||''):'';
    if(hadOpt){
      const newById=Object.create(null);d.records.forEach(r=>{if(r&&r.id)newById[r.id]=r});
      Object.keys(DS.optSaving).forEach(id=>{
        if(DS.optSaving[id].isNew)return;
        if(newById[id])DS._srvLatest[id]=newById[id];else DS._srvDeleted[id]=true;
      });
      const optRows=DS.recs.filter(r=>r&&dIsOptSaving(r.id));
      const merged=d.records.filter(r=>!dIsOptSaving(r.id)).concat(optRows);
      DS.recs=merged;if(d.perm){DS.perm=d.perm;if(!opt.fromCache&&typeof llSyncPerm==='function')llSyncPerm(true)}if(d.version)DS.ver=d.version;if(d.since)DS.since=d.since;DS.syncedAt=Date.now();dFinalReset();
    }else{
      dApplyRecs(d,!opt.fromCache);
      if(d.since)DS.since=d.since;
      DS.syncedAt=Date.now();
    }
    if(!opt.noCacheSave&&typeof brdCacheSaveDs==='function')brdCacheSaveDs();
    if(opt.forceDiff&&opt.fromCache&&curSrvMap){
      const nextMap=canonMap(d.records);
      const ks1=Object.keys(curSrvMap),ks2=Object.keys(nextMap);
      if(ks1.length!==ks2.length)return true;
      for(let i=0;i<ks2.length;i++){const k=ks2[i];if(!curSrvMap[k]||JSON.stringify(curSrvMap[k])!==JSON.stringify(nextMap[k]))return true}
      return false;
    }
    const nextSig=(DS.recs||[]).length+'|'+(DS.since||'');
    return !(opt.fromCache&&prevSig&&DS.since&&prevSig===nextSig);
  }
  return false;
}
function dApplyBoot(d,opt){
  if(!d)return false;
  if(d.error){if(!DS.recs)DS.err=d.error;return true}
  if(d.mode==='summary'){
    if(!DS.recs&&Array.isArray(d.sites)){DS.recs=d.sites;DS.ver=d.version||DS.ver;dFinalReset()}
    return true;
  }
  return dApplyDeltaOrFull(d,opt);
}
async function dSyncSince(reason,opt){
  opt=opt||{};
  if((typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))||typeof SRV_T162==='undefined'||!SRV_T162||!DS.since||DS.loading||DS.deleting)return false;
  if(!opt.force&&Date.now()-(DS.syncedAt||0)<2000)return false;
  if(DS.syncP)return DS.syncP;
  const tS=performance.now(),myGen=typeof BRD_SESSION_GEN==='number'?BRD_SESSION_GEN:0;
  DS.syncP=(async()=>{
    try{
      const d=await api('d_data',{since:DS.since},{flow:reason||'탭 이동',bg:true});
      if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return false;
      const srvMs=Math.round(performance.now()-tS);
      const chg=dApplyDeltaOrFull(d,{fromCache:true,keepOpt:true});
      if(chg){
        if(view==='design')renderDesign();
        else if(typeof updPmLink==='function'){updPmLink();if(view==='board')render()}
      }
      if(typeof perfFlow==='function')perfFlow(reason||'탭 이동 (since)',1,0,0,d.same?'변동 없음 (122B)':d.delta?'부분 갱신 ('+(d.records||[]).length+'건)':'전체',srvMs);
      return chg;
    }catch(e){return false}
    finally{DS.syncP=null}
  })();
  return DS.syncP;
}
function dOnCrossTabCache(c){
  if(!c||!Array.isArray(c.records)||(c.perm&&c.perm.external))return;
  if(!Array.isArray(DS.recs))return;
  // 서버 확정본 기준 ID별 대조(배열 순서·진행 중 낙관 편집과 무관) 및 localStorage 재기록 금지로 핑퐁 폭주 원천 차단
  const curMap=Object.create(null);
  DS.recs.forEach(r=>{
    if(!r||!r.id||r._optTemp)return;
    if(dIsOptSaving(r.id)){
      if(DS._srvDeleted&&DS._srvDeleted[r.id])return;
      const b=(DS._srvLatest&&DS._srvLatest[r.id])||dOptServerBase(r.id);
      if(b)curMap[r.id]=b;
      return;
    }
    curMap[r.id]=r;
  });
  const incMap=Object.create(null);
  c.records.forEach(r=>{if(r&&r.id&&!r._optTemp)incMap[r.id]=r});
  const ks1=Object.keys(curMap),ks2=Object.keys(incMap);
  let sameRecs=ks1.length===ks2.length;
  if(sameRecs){for(let i=0;i<ks2.length;i++){const k=ks2[i];if(!curMap[k]||JSON.stringify(curMap[k])!==JSON.stringify(incMap[k])){sameRecs=false;break}}}
  if(sameRecs&&(!c.since||c.since===DS.since))return;
  const chg=dApplyDeltaOrFull({records:c.records,perm:c.perm,version:c.version,since:c.since||DS.since||''},{fromCache:true,keepOpt:true,forceDiff:true,noCacheSave:true});
  if(chg){
    if(view==='design')renderDesign();
    else if(typeof updPmLink==='function'){updPmLink();if(view==='board')render()}
    setSave('다른 탭의 변경을 반영했습니다.');
  }
}
/** T007 fix4 (V1R4-05): d_data 새 기록 반영 공통 처리 (D_STALE 초기화 · D_NUM_PEND 선점·삭제 정리 · 필요 시 낡은 설계도서 띠 숨김) */
function dApplyRecs(d,clearBand){
  const prev={};Object.keys(D_NUM_PEND).forEach(id=>{const r=dRec(id);prev[id]=(r&&r.data&&r.data.title)||id});
  D_STALE={};DS.recs=d.records;DS.perm=d.perm;DS.ver=d.version||(clearBand?'이전 버전':DS.ver);dFinalReset();
  if(d.perm&&typeof llSyncPerm==='function')llSyncPerm(true);
  const notes=[];
  Object.keys(D_NUM_PEND).forEach(id=>{const v=D_NUM_PEND[id],nr=dRec(id),no=nr?dDrawNo(nr.data):'';
    if(!nr||no){delete D_NUM_PEND[id];const nm=(nr&&nr.data&&nr.data.title)||prev[id]||id;
      const cp='도면 '+nm+' ('+id+') 도면번호 : '+v;
      const m=!nr?'"'+nm+'" 은(는) 다른 사람이 지웠습니다. 내 입력 : '+v:no===v?'"'+nm+'" 에는 같은 도면번호 '+no+' 이(가) 이미 들어가 있습니다.':'"'+nm+'" 에는 다른 사람이 먼저 도면번호 '+no+' 을(를) 넣었습니다. 내 입력 : '+v+'. 다르면 담당자와 확인해 주세요.';
      notes.push({m:m,cp:cp,bad:no!==v})}});
  const sb=$('staleband');
  if(notes.length){const m=notes.map(x=>x.m).join(' '),cp=notes.map(x=>x.cp).join('\n');
    topBand(m,[{text:'내 입력 복사',onClick:()=>copyText(cp,'내 입력을 복사했습니다.')}],[],'design');
    setSave(m,notes.some(x=>x.bad));return}
  if(clearBand&&sb&&!sb.hidden&&sb.dataset.o==='design'&&!(sb.dataset.numpend&&D_NUM_PEND[sb.dataset.numpend])){topBandHide();setSave('새 내용을 불러왔습니다.')}
}
/** 화면 그림은 그대로 두고 기록만 다시 받는다 (창 · 가져오기 목록의 내 입력 유지) */
async function dReload(opt){
  opt=opt||{};
  const myGen=typeof BRD_SESSION_GEN==='number'?BRD_SESSION_GEN:0,tS=performance.now();
  try{
    if(opt.flush!==false&&dOptHasPending())await dOptFlushNow();
    if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return false;
    const pay=(typeof SRV_T162!=='undefined'&&SRV_T162)?{fresh:true,tok:true}:{};
    const d=await api('d_data',pay,{flow:'설계도서 새로 고침'});
    if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return false;
    dApplyRecs(d,false);if(d.since)DS.since=d.since;DS.syncedAt=Date.now();
    if(typeof CACHE_STATE!=='undefined'){CACHE_STATE.dsStale=false;if(typeof setSyncInd==='function'&&!CACHE_STATE.pmStale)setSyncInd(false)}
    if(typeof brdCacheSaveDs==='function')brdCacheSaveDs();
    const ms=Math.round(performance.now()-tS);
    if(typeof perfFlow==='function')perfFlow('설계도서 새로 고침',1,ms,ms,'전체 갱신',ms);
    return true;
  }catch(e){if(typeof BRD_SESSION_GEN==='number'&&myGen!==BRD_SESSION_GEN)return false;setSave('불러오지 못했습니다: '+e.message,true);return false}
}
/** 창 밖 동작의 거절 : 화면 위쪽 띠 "○○ 님이 hh:mm 에 먼저 고쳤습니다..." + [새로 고침] [내 입력 복사]. refresh 가 없으면 기록을 다시 받고 화면을 다시 그림 (T007 fix4 V1R4-07: 불러오기 성공 뒤에만 띠 숨김 + 중복 클릭 방지) */
function dStaleTop(e,copy,refresh){const m=staleMsg(e);
  const sb=topBand(m,[{text:'새로 고침',cls:'primary',onClick:async ev=>{const b=ev&&ev.currentTarget;if(b){if(b.disabled)return;b.disabled=true}
    try{const ok=refresh?await refresh():await dReload();if(ok!==false){const keep=!b||sb.contains(b);if(keep)topBandHide();if(!refresh){if(keep)setSave('새 내용을 불러왔습니다.');renderDesign()}}}
    finally{if(b&&b.isConnected)b.disabled=false}}},{text:'내 입력 복사',onClick:()=>copyText(copy||'','내 입력을 복사했습니다.')}],copy?String(copy).split('\n'):[],'design');
  setSave(m,true)}
/** 창 안 거절 : 창 띠에 같은 문구 + [새로 고침] [내 입력 복사] */
function dStaleWin(ctl,e,refresh,copy){const m=staleMsg(e);
  ctl.showBand(m+' [새로 고침] 을 누르면 새 내용을 불러와 내 입력을 다시 채웁니다.','bad',[{text:'새로 고침',cls:'primary',onClick:async ev=>{const b=ev&&ev.currentTarget;if(b)b.disabled=true;try{await refresh()}finally{if(b&&b.isConnected)b.disabled=false}}},{text:'내 입력 복사',onClick:()=>copyText(typeof copy==='function'?copy():copy||'','내 입력을 복사했습니다.')}]);
  setSave(m,true)}
function dCan(kind,rec){const P=dP();if(dStaff())return true;
  if(kind==='drawing'||kind==='submission')return P.role==='외부 설계사';
  if(kind==='issue'||kind==='comment')return P.external?!!rec:(!rec||!dIssueDeny(rec));
  return false}
/** T007 (Q2) · T013 (K07): 등록된 도면에서 설계파트 (관리자 · 설계파트) 가 [고치기] 로 고칠 수 있는 칸. 도면번호는 빈 값일 때만 (처음 한 번). 최종본 (finalOverride) · 접수 확인 (intake) 은 창의 단추 · 확인 칸으로 */
const D_NARROW=['docState','sheetState','siteIssued','docClass','specialType','contractRef','contractStage','budgetItem','vendor'];
const dNarrowOk=(rec,k)=>D_NARROW.indexOf(k)>=0||(k==='number'&&!dDrawNo(rec&&rec.data));
const D_NARROW_WHY='등록된 도면 : 파일 · Rev · 날짜는 새 Revision 으로 등록합니다. 상태 · 현장 배포 · 구분 · 계약 연결 · 빈 도면번호만 고칠 수 있습니다.';
/** T007: 등록 전 · 번호 넣기 전 중복 검사 = 서버 dDupDrawing_ 규칙 (현장 · 공종 · 도면번호 (앞뒤 공백 · 대소문자 무시) · Rev · 접수일 (없으면 date)). 번호 빈 값 · Rev '미확인' 은 보지 않는다 */
const D_DUP_MSG='같은 공종 · 도면번호 · Rev · 접수일로 이미 등록된 도면이 있습니다';
function dDupFind(site,d,selfId){const t=v=>v==null?'':String(v).trim(),rc=a=>t(a.receivedDate)||t(a.date);const no=t(d&&d.number).toLowerCase(),rv=t(d&&d.revision);
  if(!no||rv==='미확인')return null;
  return dBy(site,'drawing').find(r=>{const a=r.data||{};return r.id!==selfId&&t(a.number).toLowerCase()===no&&t(a.revision)===rv&&t(a.discipline)===t(d.discipline)&&rc(a)===rc(d)})||null}
/** 칸 단위 잠금: 등록된 도면은 덮어쓰지 않고 (T007 · K07: 설계파트의 좁은 수정 칸만 열림), 외부 사용자는 회신 (+ 비종결 외부 설계사 상태) 만, 사내 비설계파트는 종결 상태 · 기존 증빙 5칸 잠금 (K02) */
function dLocked(kind,rec,k){const P=dP();
  if(kind==='drawing'&&rec)return !(dStaff()&&dNarrowOk(rec,k));
  if((kind==='issue'||kind==='comment')&&P.external)return !(k==='response'||(k==='status'&&P.role==='외부 설계사'&&!(rec&&rec.data&&rec.data.status==='종결')));
  if((kind==='issue'||kind==='comment')&&rec&&!dStaff()&&!P.external){
    if(k==='status'&&rec.data&&rec.data.status==='종결')return true;
    if(D_EVID_KEYS.indexOf(k)>=0&&dHasEv(rec.data&&rec.data[k]))return true}
  return false}
const D_EXT=['pdf','dwg','dxf','zip','png','jpg','jpeg','xlsx','xls','csv','docx','pptx'],D_MAX=2*1024*1024*1024,D_DIRECT_CHUNK=32*1024*1024,D_VIEW_MAX=60*1024*1024;
const D_ISSUE_ST=['미조치','설계사 확인','수정 예정','부분반영','재검토','종결','재발'],D_DESIGNER_ST=['설계사 확인','수정 예정','부분반영'];
const D_CERT=['확인된 불일치','오류 의심','설계사 확인 필요'],D_PRI={A:'A · 중대 영향',B:'B · 설계 조정',C:'C · 치수·표기'};
const D_SCOPES=['기둥·전단벽','보·슬래브','계단·코어·승강기','주차장·램프','레벨·단차','개구부','평면·단면·입면'];
const D_DRAW_STAGE=['미등록','MP','CD','BD','TD','ED','인허가 승인본','착공용','변경설계','준공'];
const D_DISC=['ARCH','STR','MEP','PCCC','OTHER'];
const dVis=r=>!!r&&!(dP().external&&D_STAFF_KINDS.indexOf(r.kind)>=0);
const dBy=(site,kind)=>(DS.recs||[]).filter(r=>r.project===site&&r.kind===kind&&dVis(r));
const dRec=id=>(DS.recs||[]).find(r=>r.id===id&&dVis(r));
const dSites=()=>(DS.recs||[]).filter(r=>r.kind==='project').sort((a,b)=>(a.data.referenceOnly?1:0)-(b.data.referenceOnly?1:0)||(a.id<b.id?-1:1));
const dImg=src=>!src?'':String(src).replace(/^\//,'');
function dTag(text,cls){return el('span','dtag '+(cls||''),esc(text==null||text===''?'-':text))}   // T002-B206: 값이 없으면 '-'
function dStCls(s){return s==='승인'||s==='검토 완료'||s==='종결'?'ok':['보완 요청','재접수','재제출','재발','A'].indexOf(s)>=0?'warn':['확인 필요','진행 중','부분반영','설계사 확인','수정 예정'].indexOf(s)>=0?'chk':s==='해당 없음'||s==='자료 부족'?'na':''}
function dBtn(text,cls,fn,title){const b=el('button',cls||'',esc(text));b.type='button';if(title)b.title=title;b.onclick=fn;return b}
function dCsv(name,head,rows){
  const q=v=>{v=v==null?'':String(v);return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
  const txt='﻿'+[head].concat(rows).map(r=>r.map(q).join(',')).join('\r\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([txt],{type:'text/csv;charset=utf-8'}));a.download=name;document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);
}

/* ---------- 불러오기와 전환 ---------- */
function loadDesign(opt){
  opt=opt||{};
  if(DS.loading)return DS.loading;   // 같은 불러오기를 두 번 보내지 않는다
  DS.err='';if(!opt.bg&&!DS.recs)$('design').innerHTML='<div class="dbox">설계도서를 불러오는 중</div>';
  const tS=performance.now(),myGen=typeof BRD_SESSION_GEN==='number'?BRD_SESSION_GEN:0;
  return DS.loading=(async()=>{
    try{
      if(opt.fresh&&dOptHasPending())await dOptFlushNow();
      if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return false;
      const pay=(typeof SRV_T162!=='undefined'&&SRV_T162)?(opt.fresh?{fresh:true,tok:true}:{tok:true}):{};
      const d=await api('d_data',pay,{flow:opt.fresh?'새로 고침 (설계도서)':'설계도서 불러오기',bg:!!opt.bg});
      if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return false;
      dApplyRecs(d,!opt.bg);if(d.since)DS.since=d.since;DS.syncedAt=Date.now();
      if(typeof CACHE_STATE!=='undefined'){CACHE_STATE.dsStale=false;if(typeof setSyncInd==='function'&&!CACHE_STATE.pmStale)setSyncInd(false)}
      if(typeof brdCacheSaveDs==='function')brdCacheSaveDs();
      if(opt.fresh&&typeof perfFlow==='function'){const ms=Math.round(performance.now()-tS);perfFlow('새로 고침 (설계도서 fresh)',1,ms,ms,'전체 갱신',ms)}
      return true;
    }catch(e){if(!DS.recs)DS.recs=null;DS.err=e.message;return false}finally{DS.loading=null}
  })();
}
async function showDesign(){
  if(D_ADMIN[DS.page])DS.page=DS.back&&!D_ADMIN[DS.back.page]?DS.back.page:'list';document.body.classList.remove('admin');
  view='design';document.body.classList.remove('home','lessons','weekly');document.body.classList.add('design');if(typeof llLbClose==='function')llLbClose();setTabs();   // T014: 레슨스런드에서 오면 그 화면을 닫는다
  if(!DS.recs)await loadDesign();
  renderDesign();if(typeof navPush==='function')navPush();
  if(DS.recs&&typeof SRV_T162!=='undefined'&&SRV_T162&&DS.since&&!(typeof CACHE_STATE!=='undefined'&&CACHE_STATE.revalidating))dSyncSince('탭 이동');
}
/** 관리자 화면 (오른쪽 위 관리자 메뉴에서 연다) */
const D_ADMIN={keys:(typeof IS_JWT!=='undefined'&&IS_JWT?'계정 관리':'열쇠 관리'),access:'접속 기록',aiuse:'AI 사용량',notify:'알림 설정'};
function showAdmin(page){
  if(!dP().all)return;
  if(!D_ADMIN[DS.page]){DS.back={view:view,page:DS.page||'list'};DS.keysAt=0;DS.keysP=null}   // T001-V1-03 · T001-V1R3-02 (받는 중 요청도 버림): 바깥에서 새로 들어오면 열쇠 목록을 새로 받는다
  else if(page===DS.page){DS.keysAt=0;DS.keysP=null}   // T001-V1R2-03 · T001-V1R3-02: 보고 있는 메뉴를 다시 누르면 새로 받는다 (원본과 같음)
  DS.page=page;view='design';document.body.classList.remove('home','lessons','weekly');document.body.classList.add('design','admin');if(typeof llLbClose==='function')llLbClose();
  $('tabPM').setAttribute('aria-pressed','false');$('tabDS').setAttribute('aria-pressed','false');updHomeGo();renderDesign();$('design').scrollTop=0;   // T016: 관리자 화면에서도 [프로젝트] 탭 = 전체 현황 표시
}
function adminBack(){const b=DS.back||{view:'home',page:'list'};document.body.classList.remove('admin');DS.page=b.page;
  if(b.view==='design')showDesign();else if(b.view==='board'){document.body.classList.remove('design');showBoard()}else if(b.view==='lessons'&&typeof llShow==='function'){document.body.classList.remove('design');llShow()}else{document.body.classList.remove('design');showHome()}}   // T014: 레슨스런드에서 연 관리자 화면은 레슨스런드로 돌아간다
/** 설계도서 → 프로젝트 일정표로 갈 때, 돌아올 자리를 기억 */
function dToPM(s,p){const pg=DS.page,st=DS.site,sub=DS.sub,ik=DS.ik,top=$('design').scrollTop;
  (DS.subOf=DS.subOf||{})[st]=sub;DS.topOf=DS.topOf||{};DS.topOf[st]=top;
  openCard(p)}
/** 2단 위치 바: 설계도서 › 현장 목록 · 단계 Tracker › 현장 ▾  ⇄ 일정표 */
function projOfSite(id){return typeof EXTERNAL!=='undefined'&&EXTERNAL||typeof siteOf!=='function'?[]:(typeof PROJECTS!=='undefined'?PROJECTS:[]).filter(p=>siteOf(p)===id)}
function dCrumb(P){const c=$('dcrumb'),r=$('dcrumbR');if(!c)return;c.innerHTML='';r.innerHTML='';
  if(D_ADMIN[DS.page]){c.append(el('b','','관리자'),el('span','csep','›'),el('span','',esc(D_ADMIN[DS.page])));return}
  const lk=(t,pg)=>{const b=el('button','clink',esc(t));b.type='button';if(DS.page===pg)b.style.fontWeight='700';b.onclick=()=>dGo(pg,null);return b};
  c.append(lk('현장 목록','list'),el('span','csep','·'),lk('단계 Tracker','track'));
  if(DS.page==='site'&&DS.site){const sites=(DS.recs||[]).filter(r=>r.kind==='project').sort((a,b)=>a.id<b.id?-1:1);
    const sel=el('select','projsel');sel.setAttribute('aria-label','현장 선택');sites.forEach(r=>{const o=el('option');o.value=r.id;o.textContent=r.id;sel.append(o)});sel.value=DS.site;
    sel.onchange=()=>{(DS.subOf=DS.subOf||{})[DS.site]=DS.sub;dGo('site',sel.value,(DS.subOf[sel.value])||'overview')};
    c.append(el('span','csep','›'),sel);
    const s=dRec(DS.site),pj=typeof projOfSite==='function'?projOfSite(DS.site):[];
    if(s&&!P.external)pj.forEach(p=>{const b=el('button','xlink','⇄ 일정표 '+esc(p));b.type='button';b.title='프로젝트 관리에서 '+p+' 일정표 열기';b.onclick=()=>dToPM(s,p);c.append(b)})
    if(s&&!P.external&&typeof llXChip==='function'){const lx=llXChip('d',DS.site);if(lx)c.append(lx)}}   // T015: ⇄ 레슨스런드 n건 (이 현장 design · 도면 · 검토의견 연결, 사내만)
  r.append(el('span','note',esc((P.name||'')+(P.org&&P.org!=='사내'?' ('+P.org+')':'')+' · '+(P.role||''))));
  r.append(dBtn('새로 고침','',async()=>{await loadDesign({fresh:true});renderDesign()},'서버: '+(DS.ver||'')));
}
function dGo(page,site,sub){const prevSite=DS.site;DS.page=page;if(page!=='site'&&DS.drwAsOf&&DS.site&&!DS._asOfSite)DS._asOfSite=DS.site;if(site!==undefined&&site!==null){if((DS.site&&site!==DS.site)||(DS._asOfSite&&site!==DS._asOfSite)){DS.drwAsOf='';DS._asOfSite=''}if(prevSite&&site!==prevSite){DS.pq='';DS.pst='전체';DS.sq='';DS.sst='전체';DS.sdc='전체';DS.drwHist=false;['drw','issue','comment','chg','ovr','cov'].forEach(k=>{delete DS['f_'+k]})}DS.site=site}if(sub)DS.sub=sub;if(page==='site'&&DS.site)(DS.subOf=DS.subOf||{})[DS.site]=DS.sub;renderDesign();if(typeof navPush==='function')navPush();$('design').scrollTop=0}

/* ---------- 바깥 틀 ---------- */
function renderDesign(){
  const _sb=$('staleband'),_nf=_sb&&!_sb.hidden?_sb.dataset.numfilled:'';
  const _nfSync=()=>{if(_nf&&_sb&&!_sb.hidden&&_sb.dataset.numfilled===_nf){const bt=_sb.querySelector('.sbmsg b');
    if(bt)bt.textContent='화면이 다시 그려져 "'+(_sb.dataset.numnm||_nf)+'" 도면번호 입력 칸이 비워졌습니다. [내 입력 복사] 로 내 입력 '+(_sb.dataset.numval||'')+' 을(를) 붙여 넣어 주세요.';
    delete _sb.dataset.numfilled;delete _sb.dataset.numval;delete _sb.dataset.numnm}};
  try{
  const box=$('design');box.innerHTML='';
  const P=dP();
  if(D_ADMIN[DS.page]&&P.all){dCrumb(P);const nv=el('div','dnav dadmin');nv.append(dBtn('← 돌아가기','',()=>adminBack()),el('h2','','관리자 · '+D_ADMIN[DS.page]),el('span','grow'));
    const sw=el('div','tabs');Object.keys(D_ADMIN).forEach(k=>{const b=dBtn(D_ADMIN[k],'',()=>showAdmin(k));b.setAttribute('aria-pressed',String(DS.page===k));sw.append(b)});nv.append(sw);
    if(typeof showRevLog==='function')nv.append(dBtn('리비전 로그','',()=>showRevLog(),'차수별 배포 기록 · 화면/서버 버전 정합 · 운영 메모'));
    box.append(nv);
    return DS.page==='keys'?dKeysPage(box):DS.page==='access'?dAccessPage(box):DS.page==='notify'?dNotifyPage(box):dAiUsagePage(box)}
  if(P.external&&DS.page==='list'&&!DS._extAutoEntered&&(DS.recs||[]).length){const ss=dSites();if(ss.length===1){DS._extAutoEntered=true;DS.page='site';DS.site=ss[0].id;DS.sub=DS.sub||'overview'}}
  dCrumb(P);
  if(DS.err){const e=el('div','dbox');e.append(el('div','why',esc(DS.err)));
    if(/준비/.test(DS.err)&&P.all)e.append(el('div','note','서버 연결 상태를 확인한 뒤 새로 고침해 주세요.'));box.append(e);return}
  if(!(DS.recs||[]).length){box.append(dImportBox(true));return}
  if(DS.page==='track')dTrack(box);
  else if(DS.page==='site'&&dRec(DS.site))dSite(box);
  else{DS.page='list';dList(box)}
  }finally{_nfSync();if(typeof dUpdateQuickBadges==='function')dUpdateQuickBadges()}
}
function dImportBox(empty){
  const ib=el('div','dbox');
  if(!dP().all){ib.append(el('div','note','아직 데이터가 없습니다. 관리자가 데이터를 가져오면 보입니다.'));return ib}
  ib.append(el('b','',empty?'기존 도면검토실 데이터 가져오기':'데이터 추가 가져오기'));
  ib.append(el('div','note','인계 자료의 02_data/records_20261202.json 파일을 고르세요. 이미 있는 ID는 건너뛰고, 가져온 기록마다 이력이 남습니다.'));
  const fi=el('input');fi.type='file';fi.accept='.json,application/json';fi.setAttribute('aria-label','가져올 JSON 파일');
  const out=el('div','note');out.setAttribute('role','status');
  const go=dBtn('가져오기',empty?'primary':'',async()=>{const f=fi.files&&fi.files[0];if(!f){out.textContent='파일을 고르세요.';return}
    let list;try{const j=JSON.parse(await f.text());list=Array.isArray(j)?j:j.records}catch(e){out.textContent='JSON 파일을 읽지 못했습니다.';return}
    if(!Array.isArray(list)){out.textContent='records 목록이 없는 파일입니다.';return}
    go.disabled=true;out.textContent=list.length+'건을 보내는 중';
    const myGen=typeof BRD_SESSION_GEN==='number'?BRD_SESSION_GEN:0;
    try{const r=await api('d_import',{records:list});if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;await loadDesign();if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;renderDesign();setSave('가져오기: 새로 '+r.added+'건, 건너뜀 '+r.skipped+'건')}
    catch(e){if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;go.disabled=false;out.textContent='가져오지 못했습니다: '+e.message}});
  const row=el('div','rowx');row.append(fi,go);ib.append(row,out);return ib;
}

/* ---------- 현장 목록 ---------- */
function dSiteStats(site){
  const pm=dBy(site,'permit'),sb=dBy(site,'submission'),st=dBy(site,'stage'),iss=dBy(site,'issue').concat(dBy(site,'comment'));
  const t=dToday();const cand=[];
  pm.concat(sb).forEach(r=>{const l=dLimit(r.data);if(l&&l>=t&&D_DONE.indexOf(r.data.status)<0)cand.push({d:l,label:r.data.title,per:!r.data.targetDate&&r.data.targetPeriod})});
  st.forEach(r=>{if(!r.data.finalCompletedDate&&r.data.finalTargetDate&&r.data.finalTargetDate>=t)cand.push({d:r.data.finalTargetDate,label:dStageName(r.data.stage)+' 최종 목표'})});
  cand.sort((a,b)=>a.d<b.d?-1:1);
  const ci=dCurInfo(st,site),dst=D_STAGE_LIST.map(z=>st.find(r=>r.data.stage===z[0]&&dStageDiff(r.data))).filter(Boolean),fs=dFinalSet(site);   // T006 S-01 · S-03 · UX-03
  return {pm,sb,st,iss,draw:dBy(site,'drawing'),finDate:fs.lastDate,finCnt:fs.finals.length,waitCnt:fs.waitList.length,noNumCnt:fs.noNumberList.length,siteWarnCnt:fs.siteWarn.length,   // T005 · UX-03
    ok:pm.filter(r=>r.data.status==='승인').length,supp:pm.filter(r=>['보완 요청','재접수'].indexOf(r.data.status)>=0).length,
    late:pm.concat(sb).filter(r=>dLate(r.data)).length,open:iss.filter(r=>r.data.status!=='종결').length,
    wait:sb.filter(r=>['접수','검토 중','재제출'].indexOf(r.data.status)>=0).length,
    diff:st.filter(r=>dStageDiff(r.data)).length,diffSt:dst.map(r=>r.data.stage),cur:ci.text,curSrc:ci.src,next:cand[0]||null};
}
function dKpis(items){const g=el('div','dkpis');items.forEach(([k,v,sub,cls,fn])=>{const n=el(fn?'button':'div','kpi '+(cls||''));if(fn){n.type='button';n.onclick=fn}n.append(el('span','',esc(k)),el('b','c',esc(String(v))));if(sub)n.append(el('span','dsub',esc(sub)));g.append(n)});return g}
function dList(box){
  const sites=dSites(),ext=!!dP().external,stf=dStaff();
  const all=sites.map(s=>dSiteStats(s.id));
  const hero=el('div','dhero');hero.append(el('h2','','도서에서 승인까지, 현장별로 이어지는 하나의 기준'),el('div','note','설계단계 · 인허가 · 도면검토를 함께 추적합니다.'));box.append(hero);
  const kpiWrap=el('div');box.append(kpiWrap);
  const fb=el('div','dfilter');
  const q=el('input');q.type='search';q.placeholder='현장명, 위치, 검토 과제 검색';q.value=DS.q;q.setAttribute('aria-label','현장 검색');q.oninput=()=>{DS.q=q.value;draw()};
  const cs=el('select');cs.setAttribute('aria-label','현장 유형');['전체','복합개발','공동주택','신도시','인프라'].forEach(c=>{const o=el('option');o.value=c;o.textContent=c;cs.append(o)});cs.value=DS.cat;cs.onchange=()=>{DS.cat=cs.value;draw()};
  const rl=el('label','note');const rc=el('input');rc.type='checkbox';rc.checked=DS.ref;rc.onchange=()=>{DS.ref=rc.checked;draw()};rl.append(rc,document.createTextNode(' 참고 현장 포함'));
  if(!(ext&&sites.length<=1)){fb.append(q,cs,rl);box.append(fb)}
  const fbar=el('div','dfiltinfo');box.append(fbar);
  const g=el('div','dgrid');box.append(g);
  const resetF=()=>{DS.q='';DS.cat='전체';DS.kpiFilter='';q.value='';cs.value='전체';draw()};
  const toggleKpi=k=>{DS.kpiFilter=DS.kpiFilter===k?'':k;draw()};
  function draw(){
    const visIdx=[];sites.forEach((s,i)=>{if(!s.data.referenceOnly||DS.ref)visIdx.push(i)});
    const sum=k=>visIdx.reduce((a,i)=>a+all[i][k],0);
    const kf=DS.kpiFilter||'';
    const kpis=dKpis([
      ['인허가 보완 대기',sum('supp'),'보완 요청·재접수 (클릭 필터)',sum('supp')?'warn':'',()=>toggleKpi('supp')],
      ['목표 기한 경과',sum('late'),'월·분기 목표 말일 기준 (클릭 필터)',sum('late')?'bad':'',()=>toggleKpi('late')],
      ['미해결 검토의견',sum('open'),'실제 등록된 오류·의견 (클릭 필터)',sum('open')?'warn':'',()=>toggleKpi('open')],
      ['승인서 확인 완료',sum('ok'),'승인 증빙 확인 건수 (클릭 필터)','',()=>toggleKpi('ok')]
    ]);
    const kKeys=['supp','late','open','ok'];
    [...kpis.querySelectorAll('button.kpi')].forEach((b,idx)=>{b.setAttribute('aria-pressed',String(kf===kKeys[idx]))});
    kpiWrap.replaceChildren(kpis);
    g.innerHTML='';const qq=DS.q.trim().toLowerCase();let shown=0;
    visIdx.forEach(i=>{const s=sites[i],d=s.data,x=all[i];
      if(DS.cat!=='전체'&&d.category!==DS.cat)return;
      if(kf&&!(x[kf]>0))return;
      if(qq&&![s.id,d.name,d.subtitle,d.location,d.focus,d.description].join(' ').toLowerCase().includes(qq))return;
      shown++;
      const c=el('button','dcard dsite');c.type='button';c.onclick=()=>dGo('site',s.id,'overview');
      c.append(dImgBox(d,s.id,false));   // T006 S-04: 이미지가 없거나 못 받으면 머리글자 기본 그림
      const h3=el('h3');h3.append(document.createTextNode(d.name||s.id),el('span','mono',esc(s.id)));if(d.referenceOnly)h3.append(dTag('참고 현장','na'));if(dIsOptSaving(s.id)||dSiteHasOptSaving(s.id))h3.append(el('span','opt-saving','저장 중'));c.append(h3);
      c.append(el('div','note',esc([d.subtitle,d.location].filter(Boolean).join(' · '))));
      const ch=el('div','dchips');ch.append(dTag('인허가 '+x.pm.length),dTag('보완 '+x.supp,x.supp?'warn':''),dTag('최종도면 '+x.finCnt+(x.draw.length!==x.finCnt?' / 전체 '+x.draw.length:'')),dTag('최종도면 갱신 '+(x.finDate||'없음'),x.finDate?'':'na'),dTag('미해결 의견 '+x.open,x.open?'warn':''),dTag('현재 '+x.cur));
      if(x.waitCnt)ch.append(dTag('접수 대기 '+x.waitCnt,'warn'));
      if(x.siteWarnCnt)ch.append(dTag('배포 경고 '+x.siteWarnCnt,'warn'));
      if(stf&&x.noNumCnt)ch.append(dTag('번호 미입력 '+x.noNumCnt,'chk'));
      c.append(ch);
      c.append(el('div','dnext',esc(x.next?'다음 '+(x.next.per?dPeriodLabel(x.next.d.slice(0,7)):x.next.d)+' · '+x.next.label:'다음 목표 일정 설정 필요')));
      /* T006 S-02 · S-03: 카드 (button) 안에는 단추를 둘 수 없어 카드 바로 아래 같은 칸에 동작 줄. 출도 · 최종 목표 차이 = 단계 Tracker 그 칸으로, 다음 목표 없음 = 일정 입력 (설계파트) */
      const w=el('div','dcardw'),xa=el('div','dcardx');w.append(c);
      if(x.diff){const f=dBtn('출도 시점과 최종 목표가 다른 단계 '+x.diff+'건 · 확인 필요','dflag dflagbtn',()=>dGoStage(s.id,x.diffSt),'단계 Tracker 의 그 단계 칸으로 이동 ('+x.diffSt.map(dStageName).join(', ')+')');xa.append(f)}
      if(!x.next&&stf)xa.append(dBtn('다음 목표 일정 입력','icon',()=>dNextForm(s.id),'최종 완료 전 단계에 최종 목표일을 넣습니다'));
      if(xa.children.length)w.append(xa);
      g.append(w)});
    const hasF=!!(qq||DS.cat!=='전체'||kf);
    fbar.replaceChildren();
    if(hasF){
      const kLab={supp:'인허가 보완 대기',late:'목표 기한 경과',open:'미해결 검토의견',ok:'승인서 확인 완료'}[kf];
      fbar.append(el('span','note',esc('전체 '+visIdx.length+'개 현장 중 '+shown+'개 표시'+(kLab?' · 필터: '+kLab:''))),dBtn('필터 초기화','icon',resetF));
    }
    if(!g.children.length){
      const em=el('div','dbox note');em.append(document.createTextNode('조건에 맞는 현장이 없습니다. '));
      if(hasF)em.append(dBtn('필터 초기화','icon',resetF));
      g.append(em);
    }
  }
  draw();
  if(dP().all)box.append(dImportBox(false));
}
/** T006 S-04: 현장 그림. 이미지가 없거나 못 받으면 이름 머리글자 기본 그림 (CSS 만, 새 파일 없음) */
const dInitials=t=>[...String(t||'').replace(/[\s·.,()\-_/]/g,'')].slice(0,2).join('').toUpperCase()||'?';
function dImgBox(d,id,big){const im=el('div','dimg'+(big?' big':''));
  const none=()=>{im.classList.add('dnoimg');const n=el('span','dini');n.textContent=dInitials(d.name||id);n.setAttribute('aria-hidden','true');im.replaceChildren(n,el('small','note',big?'현장 이미지 등록 필요':'현장 이미지 등록 예정'))};
  if(d.image){const img=el('img');img.src=dImg(d.image);img.alt=(d.name||id)+' 조감도';if(!big)img.loading='lazy';img.onerror=()=>none();im.append(img)}else none();
  return im}
/** T006 S-03: 단계 Tracker (최종 완료 · 승인 보기) 의 그 현장 · 단계 칸으로 이동하고 칸을 표시 */
function dGoStage(site,stages){const s=dRec(site);if(s&&s.data.referenceOnly)DS.withRef=true;DS.track='final';dGo('track',null);
  const tds=[...document.querySelectorAll('#design td[data-site]')].filter(td=>td.dataset.site===site&&stages.indexOf(td.dataset.stage)>=0);
  tds.forEach(td=>td.classList.add('dhl'));const t=tds[0];
  if(t){if(!t.hasAttribute('tabindex'))t.tabIndex=-1;try{t.scrollIntoView({block:'center',inline:'center'})}catch(e){}t.focus({preventScroll:true})}}
/** T006 S-02: 현장 목록에서 바로 다음 목표 일정 입력. 최종 완료 전 단계 하나를 골라 최종 목표일 (finalTargetDate) 만 바꿔 저장 (기존 d_save, 단계 기록 = 설계파트만) */
function dNextForm(site,pre){   // T007: pre = 새로 고친 뒤 다시 채울 {id, stage, v}
  if(dWinBusy()||!dStaff())return;
  const gen=++D_WIN.gen,st=D_STAGE_LIST.map(z=>dBy(site,'stage').find(r=>r.data.stage===z[0])).filter(r=>r&&!r.data.finalCompletedDate);
  const ctl=uiWin({id:'dform',title:'다음 목표 일정 입력 · '+site,cls:'uiw-narrow',saveText:'저장',onSave:st.length?()=>save():null,onClose:dWinClosed});ctl._gen=gen;ctl._h.title='';
  const B=ctl.body,wrap=el('div','dfw dfedit');B.append(wrap);
  wrap.append(el('div','note','최종 완료 전인 단계에 최종 목표일을 넣습니다. 오늘 이후 날짜가 현장 목록의 "다음" 으로 보입니다.'));
  const showPreMiss=()=>{const nr=dRec(pre.id),sn=pre.stage||(nr?dStageName(nr.data.stage):pre.id),cp=site+' '+sn+' 최종 목표일 '+pre.v,doneAt=nr&&nr.data.finalCompletedDate;
    const m=doneAt?'새 내용을 불러왔습니다. '+sn+' 단계가 이미 완료 ('+doneAt+') 되어 내 입력 ('+pre.v+') 을 다시 채울 수 없습니다.':'새 내용을 불러왔습니다. '+sn+' 단계 기록을 찾을 수 없어 내 입력 ('+pre.v+') 을 다시 채울 수 없습니다.';
    ctl.showBand(m,'bad',[{text:'내 입력 복사',onClick:()=>copyText(cp,'내 입력을 복사했습니다.')}]);setSave(m,true)};
  if(!st.length){wrap.append(el('div','dbox note','최종 완료 전인 단계 기록이 없습니다. 단계 Tracker 에서 확인해 주세요.'));if(pre)showPreMiss();return}
  const cur=dCurInfo(dBy(site,'stage'),site),ci=D_ORDER.indexOf(cur.stage);
  const first=st.find(r=>D_ORDER.indexOf(r.data.stage)>ci)||st[0];
  const fm=el('div','dfm2');wrap.append(fm);
  const sel=el('select');sel.name='stage';st.forEach(r=>{const o=el('option');o.value=r.id;o.textContent=dStageName(r.data.stage)+(r.data.finalTargetDate?' · 지금 목표 '+r.data.finalTargetDate:' · 목표일 없음');sel.append(o)});sel.value=first.id;
  const dt=el('input');dt.type='date';dt.name='finalTargetDate';dt.min=dToday();
  const base=new Map(st.map(r=>[r.id,r])),stales=new Map();   // T007 fix4 (V1R4-06c): 단계별 거절 관리 (다른 정상 단계 저장 허용)
  // T010 (V1R4B-01): 창을 연 뒤 내 앞 저장이 확정되면 그 단계의 기준 판을 확정판으로 올린다 (다른 사람 변경은 그대로 STALE)
  ctl._onOwnOptCommit=saved=>{if(ctl._gen!==gen||!ctl.dlg.open||!saved||!base.has(saved.id))return;base.set(saved.id,saved)};
  let prevId=sel.value;
  const fill=()=>{const r=dRec(sel.value);dt.value=r&&r.data.finalTargetDate&&r.data.finalTargetDate>=dToday()?r.data.finalTargetDate:''};
  fill();
  sel.onchange=()=>{const pe=stales.get(prevId);if(pe)pe.v=dt.value;prevId=sel.value;const ce=stales.get(sel.value);
    if(ce){dt.value=ce.v;dStaleWin(ctl,ce.e,ce.refresh,ce.copy)}else{fill();ctl.hideBand()}};
  const lab=(t,n,req)=>{const w=el('label','dff');const s=el('span','dfl');s.textContent=t;if(req){const i=el('i');i.textContent=' *';s.append(i)}w.append(s,n);return w};
  fm.append(lab('단계',sel,1),lab('최종 목표일',dt,1));   // T007 fix4 (V1R4-06b): .dff 감싸기 뒤에 .drefill 부여
  if(pre){if(base.has(pre.id)){sel.value=pre.id;prevId=pre.id;dt.value=pre.v;const w=dt.closest('.dff');if(w)w.classList.add('drefill');
      const sn=pre.stage||dStageName(base.get(pre.id).data.stage),cp=site+' '+sn+' 최종 목표일 '+pre.v,m='새 내용을 불러와 내 입력 ('+pre.v+') 을 다시 채웠습니다. 확인 뒤 저장해 주세요.';
      ctl.showBand(m,'warn',[{text:'내 입력 복사',onClick:()=>copyText(cp,'내 입력을 복사했습니다.')}]);setSave(m)}
    else showPreMiss()}
  async function save(){const r=dRec(sel.value),v=dt.value,t0=performance.now();
    if(!r)return {ok:false,error:'단계를 고르세요.',field:sel};
    if(!v)return {ok:false,error:'최종 목표일: 필수 항목을 입력해야 합니다.',field:dt};
    if(v<dToday())return {ok:false,error:'다음 목표는 오늘 이후 날짜로 넣습니다.',field:dt};
    const stE=stales.get(r.id);if(stE){stE.v=v;dStaleWin(ctl,stE.e,stE.refresh,stE.copy);return {ok:false,error:''}}   // T007: 같은 판으로 다시 보내지 않는다
    const b0=base.get(r.id)||r,nd=Object.assign({},b0.data,{finalTargetDate:v}),sn=dStageName(r.data.stage);
    const cp=site+' '+sn+' 최종 목표일 '+v;
    const okQ=dOptEnqueue({
      id:r.id,isNew:false,site:site,kind:'stage',record:dRecBody(b0,r.id,site,'stage',nd),prevRec:b0,copyText:cp,
      onStaleBlocked:e=>{const curV=()=>sel.value===r.id&&dt.isConnected?dt.value:(stales.get(r.id)?stales.get(r.id).v:v);const entry={e:e,v:v,copy:()=>site+' '+sn+' 최종 목표일 '+curV(),refresh:async()=>{const cv=curV();entry.v=cv;if(!await dReload())return;renderDesign();if(ctl._gen!==gen||!ctl.dlg.open)return;dNextForm(site,{id:r.id,stage:sn,v:cv})}};stales.set(r.id,entry);dStaleWin(ctl,e,entry.refresh,entry.copy)},
      onCommit:()=>site+' '+sn+' 최종 목표일을 '+v+' 로 저장했습니다.',
      onRollback:e=>{
        const m=isStale(e)?staleMsg(e):'최종 목표일을 저장하지 못했습니다: '+dErrMsg(e);
        topBand(m,[
          {text:isStale(e)?'새로 고침 후 다시 열기':'내 입력 다시 열기',cls:'primary',onClick:async()=>{if(isStale(e)){if(!await dReload())return;renderDesign()}topBandHide();dNextForm(site,{id:r.id,stage:sn,v:v})}},
          {text:'내 입력 복사',onClick:()=>copyText(cp,'내 입력을 복사했습니다.')}
        ],[cp],'design');
        setSave(m,true);
      }
    });
    if(!okQ)return {ok:false,error:''};
    if(ctl._gen===gen&&ctl.dlg.open)ctl.close(true);
    setSave(site+' '+sn+' 최종 목표일 저장 중');renderDesign();
    const uiMs=Math.round(performance.now()-t0);const qi=D_SAVE_Q.find(q=>q.id===r.id);if(qi)qi.uiMs=uiMs;
    return true}
}

/* ---------- Phase 2 공용 메뉴 · 접이식 배너 · 1클릭 보고/RFI 출력 · 인라인 처리 ---------- */
let D_MENU_BOUND=false;
function dMenuCloseAll(except){
  document.querySelectorAll('.dmenu-pop:not([hidden])').forEach(p=>{
    if(except&&p===except)return;
    p.hidden=true;const b=p.previousElementSibling;if(b)b.setAttribute('aria-expanded','false');
  });
}
function dMenuBtn(label,items,opt){
  opt=opt||{};
  if(!D_MENU_BOUND){D_MENU_BOUND=true;
    document.addEventListener('click',e=>{if(!e.target.closest||!e.target.closest('.dmenu'))dMenuCloseAll()});
    document.addEventListener('keydown',e=>{if(e.key==='Escape')dMenuCloseAll()});
  }
  const w=el('div','dmenu');
  const btn=el('button',opt.cls||'',esc(label));btn.type='button';btn.setAttribute('aria-haspopup','menu');btn.setAttribute('aria-expanded','false');
  if(opt.title)btn.title=opt.title;
  const pop=el('div','dmenu-pop'+(opt.left?' left':''));pop.setAttribute('role','menu');pop.hidden=true;
  const build=()=>{
    pop.replaceChildren();
    const list=typeof items==='function'?items():items;
    (list||[]).forEach(it=>{
      if(it==='hr'){pop.append(el('hr'));return}
      const b=el('button','',esc(it.text));b.type='button';b.setAttribute('role','menuitem');
      if(it.title)b.title=it.title;
      if(it.disabled)b.disabled=true;
      if(it.active)b.setAttribute('aria-current','page');
      if(it.badge){const sp=el('span','dnewbadge');sp.textContent=it.badge;b.append(sp)}
      b.onclick=ev=>{ev.stopPropagation();dMenuCloseAll();it.fn&&it.fn(ev)};
      pop.append(b);
    });
  };
  btn.onclick=ev=>{ev.stopPropagation();const open=pop.hidden;dMenuCloseAll(open?pop:null);if(open)build();pop.hidden=!open;btn.setAttribute('aria-expanded',String(open));if(open){const f=pop.querySelector('button:not(:disabled)');if(f)f.focus()}};
  pop.addEventListener('keydown',e=>{
    const bs=[...pop.querySelectorAll('button:not(:disabled)')];if(!bs.length)return;
    const i=bs.indexOf(document.activeElement);
    if(e.key==='ArrowDown'){e.preventDefault();bs[(i+1)%bs.length].focus()}
    else if(e.key==='ArrowUp'){e.preventDefault();bs[(i-1+bs.length)%bs.length].focus()}
    else if(e.key==='Escape'){e.preventDefault();dMenuCloseAll();btn.focus()}
  });
  w.append(btn,pop);return w;
}
function dFoldBanner(head,detail){
  const b=el('div','dbox dban-fold');const top=el('div','dban-head');top.append(el('b','',esc(head)));
  if(detail){
    const det=el('div','dban-det',esc(detail));det.hidden=true;
    const q=dBtn('? 안내','icon dban-q',()=>{const on=det.hidden;det.hidden=!on;q.setAttribute('aria-expanded',String(on));q.textContent=on?'안내 접기':'? 안내'});
    q.setAttribute('aria-expanded','false');top.append(q);b.append(top,det);
  }else b.append(top);
  return b;
}
function dCopySiteBrief(s,x){
  const d=s.data,L=[];
  L.push('[DECV 설계·인허가 주간 브리핑] '+(d.name||s.id)+' ('+s.id+') / '+dToday());
  L.push('현재 단계 : '+x.cur+' | 지정 기준본 : '+(d.baselineStage&&d.baselineStage!=='미등록'?d.baselineStage+(d.baselineDate?' ('+d.baselineDate+')':''):'미설정'));
  L.push('최종도면 : '+x.finCnt+'장 (최근 갱신 '+(x.finDate||'없음')+(x.waitCnt?' · 접수 대기 '+x.waitCnt+'건':'')+(x.siteWarnCnt?' · 배포 경고 '+x.siteWarnCnt+'건':'')+')');
  const pLate=x.pm.filter(r=>dLate(r.data)),pSupp=x.pm.filter(r=>['보완 요청','재접수'].indexOf(r.data.status)>=0);
  L.push('인허가 : 총 '+x.pm.length+'건 (승인 '+x.ok+' · 보완 '+pSupp.length+' · 기한 경과 '+pLate.length+')');
  pSupp.concat(pLate.filter(r=>pSupp.indexOf(r)<0)).slice(0,4).forEach(r=>{const p=r.data;L.push('  - ['+p.status+'] '+p.title+(p.targetDate||p.targetPeriod?' (목표 '+(p.targetDate||dPeriodLabel(p.targetPeriod))+')':''))});
  const openIss=x.iss.filter(r=>r.data.status!=='종결').sort((a,b)=>((a.data.priority||'Z')<(b.data.priority||'Z')?-1:1));
  const pCnt={A:0,B:0,C:0};openIss.forEach(r=>{const p=r.data.priority;if(pCnt[p]!=null)pCnt[p]++});
  L.push('미해결 오류·검토의견 : '+openIss.length+'건 (A급 '+pCnt.A+' · B급 '+pCnt.B+' · C급 '+pCnt.C+')');
  openIss.slice(0,5).forEach(r=>{const p=r.data;const loc=[p.tower,p.floor,p.grid&&'Grid '+p.grid].filter(Boolean).join(' ');L.push('  - ['+(p.priority||'-')+'] '+p.title+(loc?' ('+loc+')':'')+' : '+p.status)});
  L.push('다음 목표 : '+(x.next?(x.next.per?dPeriodLabel(x.next.d.slice(0,7)):x.next.d)+' · '+x.next.label:'설정 필요'));
  dCopy(L.join('\n'),'주간 브리핑 요약문을 복사했습니다.');
}
function dCopyRfiText(s,list,kind,bilingual){
  const items=(list||[]).slice();
  if(!items.length){setSave('복사할 항목이 없습니다.',true);return}
  const title=kind==='issue'?'오류대장':'검토의견';
  const L=['[DECV 설계 '+title+' (RFI)] '+(s.data.name||s.id)+' ('+s.id+') / '+dToday()+' · 총 '+items.length+'건',''];
  items.forEach((r,i)=>{
    const d=r.data,loc=[d.tower,d.floor,d.grid&&'Grid '+d.grid].filter(Boolean).join(' ');
    L.push((i+1)+'. ['+(d.priority||'-')+'] '+(d.title||r.id)+' ('+r.id+')');
    L.push('   위치 : '+(loc||'미지정')+' | 상태 : '+(d.status||'-')+(d.certainty?' ('+d.certainty+')':''));
    const ko=dExtMaskKo(d.commentKo||'').trim();
    if(ko)L.push('   의견 : '+ko.replace(/\r?\n/g,'\n          '));
    if(bilingual&&String(d.commentEn||'').trim())L.push('   EN : '+String(d.commentEn).trim().replace(/\r?\n/g,'\n        '));
    if(String(d.impact||'').trim())L.push('   확인 요청 : '+String(d.impact).trim().replace(/\r?\n/g,'\n               '));
    if(String(d.response||'').trim()){const rb=dExtMaskName(d.responseBy);L.push('   회신 : '+String(d.response).trim().replace(/\r?\n/g,'\n          ')+(rb?' ('+rb+(d.responseDate?' '+d.responseDate:'')+')':''))}
  });
  dCopy(L.join('\n'),title+' 발송문 '+items.length+'건을 복사했습니다.');
}
function dCopyDrawingSummary(s,list,asOf,hist,infoFn){
  const items=(list||[]).slice();
  if(!items.length){setSave('복사할 도면이 없습니다.',true);return}
  const L=['[DECV '+(hist?'도면 이력':'최종도면')+' 목록] '+(s.data.name||s.id)+' ('+s.id+') / '+(asOf?asOf+' 기준':dToday())+' · 총 '+items.length+'건'];
  let cur=null;
  items.forEach(r=>{
    const d=r.data,i=infoFn(r)||{},dc=d.discipline||'-';
    if(dc!==cur){cur=dc;L.push('');L.push('['+dc+']')}
    L.push('- '+(dDrawNo(d)||'번호없음')+' | '+(d.title||r.id)+' | '+(i.seq?i.seq+'차 ':'')+'('+dRevText(d)+') | '+(dRecvDate(d)||'-')+' | '+(d.docState||'상태 미지정'));
  });
  dCopy(L.join('\n'),'도면 목록 요약 '+items.length+'건을 복사했습니다.');
}
function dInlineIntake(r0,site,dcSel,numIn,go,stEl){
  const say=(t,c)=>{if(stEl){stEl.textContent=t;stEl.className='note dnum-st'+(c?' '+c:'')}};
  if(!dcSel||!dcSel.value){say('도서 구분을 먼저 골라 주세요.','warn');if(dcSel)dcSel.focus();return}
  const cur=dRec(r0.id);if(!cur){say('기록을 찾을 수 없습니다. 새로 고친 뒤 다시 하세요.','warn');return}
  if(cur._optTemp){say('저장 완료 후 진행해 주세요.','warn');return}
  if(!dWaiting(cur.data)){say('이미 접수 확인된 도면입니다.','');renderDesign();return}
  const numVal=numIn?numIn.value.trim():'';
  if(numVal.length>200){say('도면번호는 200자까지 입력할 수 있습니다.','warn');if(numIn)numIn.focus();return}
  if(numVal){const dup=dDupFind(site,Object.assign({},cur.data,{number:numVal}),cur.id);if(dup){say(D_DUP_MSG+' ('+dup.id+').','warn');if(numIn)numIn.focus();return}}
  if(go&&go.disabled)return;
  const t0=performance.now(),ip0={dc:dcSel.value,sp:'',num:numVal};
  const nd=Object.assign({},cur.data,{intake:D_INTAKE_OK,docClass:ip0.dc});
  if(ip0.dc!==D_DC_SPECIAL)delete nd.specialType;
  if(ip0.num)nd.number=ip0.num;
  const hasNo=!!dDrawNo(nd);
  const ipTxt='접수 확인 : '+(cur.data.title||'')+' ('+cur.id+') · 도서 구분 '+ip0.dc+(ip0.num?' · 도면번호 '+ip0.num:'');
  const onFail=e=>{
    if(isStale(e)){dStaleTop(e,ipTxt,async()=>{if(!await dReload())return false;renderDesign();const nr=dRec(cur.id);if(nr)dForm('drawing',nr,site,null,{intakePre:ip0,focus:'intake'});return true});return}
    const em='접수 확인을 저장하지 못했습니다: '+dErrMsg(e);
    topBand(em,[{text:'내 입력 복사',onClick:()=>copyText(ipTxt,'내 입력을 복사했습니다.')}],[ipTxt],'design');
    setSave(em,true);
  };
  const okQ=dOptEnqueue({
    id:cur.id,isNew:false,site:site,kind:'drawing',record:dRecBody(cur,cur.id,site,'drawing',nd),prevRec:cur,copyText:ipTxt,
    onStaleBlocked:e=>{say(staleMsg(e),'warn');onFail(e)},
    onCommit:()=>'접수를 확인했습니다: '+(cur.data.title||cur.id)+(hasNo?' · 최종본 판정에 들어갑니다.':' · 도면번호가 비어 있어 "번호 입력 필요" 목록으로 이동합니다.'),
    onRollback:onFail
  });
  if(!okQ)return;
  renderDesign();
  const uiMs=Math.round(performance.now()-t0);const qi=D_SAVE_Q.find(q=>q.id===cur.id);if(qi)qi.uiMs=uiMs;
  setSave('접수 확인 저장 중: '+(cur.data.title||cur.id));
}
function dIssueInlineStatus(r,site){
  const d=r.data,P=dP();
  const can=dCan(r.kind,r)&&!dLocked(r.kind,r,'status')&&!r._optTemp;
  if(!can)return dTag(d.status,dStCls(d.status));
  let opts=D_ISSUE_ST;
  if(P.role==='외부 설계사')opts=d.status==='종결'?['종결']:[...new Set([d.status].concat(D_DESIGNER_ST))];
  else if(!dStaff()&&!P.external)opts=D_ISSUE_ST.filter(v=>v!=='종결');
  else if(dStaff()&&d.status==='종결')opts=['종결','재검토','재발'];
  const sel=el('select','dinline-st');sel.setAttribute('aria-label',(d.title||r.id)+' 조치 상태');
  opts.forEach(v=>{const o=el('option');o.value=v;o.textContent=v;sel.append(o)});
  sel.value=d.status;
  sel.onclick=e=>e.stopPropagation();
  sel.onkeydown=e=>e.stopPropagation();
  sel.onchange=e=>{
    e.stopPropagation();
    const nv=sel.value,cur=dRec(r.id);
    if(!cur||nv===cur.data.status)return;
    if(nv==='종결'){
      sel.value=cur.data.status;
      dForm(cur.kind,cur,site,null,{closeEdit:true,focus:'evidenceDrawing'});
      return;
    }
    const t0=performance.now(),nd=Object.assign({},cur.data,{status:nv});
    const cp=D_KIND_NAME[cur.kind]+' '+cur.id+' ('+(cur.data.title||'')+') 조치 상태 : '+cur.data.status+' -> '+nv;
    const okQ=dOptEnqueue({
      id:cur.id,isNew:false,site:site,kind:cur.kind,record:dRecBody(cur,cur.id,site,cur.kind,nd),prevRec:cur,copyText:cp,
      onStaleBlocked:err=>dStaleTop(err,cp),
      onCommit:()=>'"'+(cur.data.title||cur.id)+'" 상태를 "'+nv+'"(으)로 저장했습니다.',
      onRollback:err=>{if(isStale(err)){dStaleTop(err,cp);return}const em='상태를 저장하지 못했습니다: '+dErrMsg(err);topBand(em,[{text:'내 입력 복사',onClick:()=>copyText(cp,'내 입력을 복사했습니다.')}],[cp],'design');setSave(em,true)}
    });
    if(!okQ){sel.value=cur.data.status;return}
    renderDesign();
    const uiMs=Math.round(performance.now()-t0);const qi=D_SAVE_Q.find(q=>q.id===cur.id);if(qi)qi.uiMs=uiMs;
    setSave('"'+(cur.data.title||cur.id)+'" 상태 저장 중');
  };
  return sel;
}
function dBuildQuickReplyBox(r,site,onClose){
  const cur=dRec(r.id)||r,d=cur.data,P=dP();
  const box=el('div','dinline-reply');
  const ta=el('textarea');ta.rows=2;ta.placeholder='설계사 회신 내용을 입력하세요 (Ctrl+Enter 즉시 저장)';ta.value=d.response||'';ta.setAttribute('aria-label',(d.title||cur.id)+' 빠른 회신');
  const act=el('div','rowx');
  let stSel=null;
  if(P.role==='외부 설계사'&&d.status!=='종결'){
    stSel=el('select','dinline-st');stSel.setAttribute('aria-label','조치 상태');
    [...new Set([d.status].concat(D_DESIGNER_ST))].forEach(v=>{const o=el('option');o.value=v;o.textContent=v;stSel.append(o)});
    stSel.value=d.status;act.append(stSel);
  }
  const msg=el('small','note');
  const save=()=>{
    const liveRec=dRec(cur.id);if(!liveRec){msg.textContent='기록을 찾을 수 없습니다.';return}
    const resp=ta.value.trim(),newSt=stSel?stSel.value:liveRec.data.status;
    if(resp===(liveRec.data.response||'').trim()&&newSt===liveRec.data.status){msg.textContent='바뀐 내용이 없습니다.';return}
    const t0=performance.now(),nd=Object.assign({},liveRec.data,{response:resp,status:newSt});
    const cp=D_KIND_NAME[liveRec.kind]+' '+liveRec.id+' ('+(liveRec.data.title||'')+') 회신 : '+resp+(newSt!==liveRec.data.status?' / 상태 '+newSt:'');
    const okQ=dOptEnqueue({
      id:liveRec.id,isNew:false,site:site,kind:liveRec.kind,record:dRecBody(liveRec,liveRec.id,site,liveRec.kind,nd),prevRec:liveRec,copyText:cp,
      onStaleBlocked:err=>dStaleTop(err,cp),
      onCommit:()=>'"'+(liveRec.data.title||liveRec.id)+'" 회신을 저장했습니다.',
      onRollback:err=>{if(isStale(err)){dStaleTop(err,cp);return}const em='회신을 저장하지 못했습니다: '+dErrMsg(err);topBand(em,[{text:'내 입력 복사',onClick:()=>copyText(cp,'내 입력을 복사했습니다.')}],[cp],'design');setSave(em,true)}
    });
    if(!okQ)return;
    if(onClose)onClose();
    renderDesign();
    const uiMs=Math.round(performance.now()-t0);const qi=D_SAVE_Q.find(q=>q.id===liveRec.id);if(qi)qi.uiMs=uiMs;
    setSave('"'+(liveRec.data.title||liveRec.id)+'" 회신 저장 중');
  };
  ta.onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();e.stopPropagation();save()}else if(e.key==='Escape'){e.stopPropagation();onClose&&onClose()}else if(e.key==='Enter'){e.stopPropagation()}};
  act.append(dBtn('회신 저장','primary',ev=>{ev.stopPropagation();save()}),dBtn('상세 열기','icon',ev=>{ev.stopPropagation();dForm(cur.kind,dRec(cur.id)||cur,site)}),dBtn('닫기','icon',ev=>{ev.stopPropagation();onClose&&onClose()}),msg);
  box.onclick=e=>e.stopPropagation();
  box.append(ta,act);
  setTimeout(()=>{if(ta.isConnected)ta.focus()},0);
  return box;
}
function dIssueQuickReplyRow(btn,r,site){
  const tr=btn.closest('tr');if(!tr)return;
  const nx=tr.nextElementSibling;
  if(nx&&nx.classList.contains('dreplyrow')){nx.remove();btn.setAttribute('aria-expanded','false');return}
  const h=el('tr','dxrow dreplyrow'),td=el('td');td.colSpan=tr.children.length;
  td.append(dBuildQuickReplyBox(r,site,()=>{h.remove();btn.setAttribute('aria-expanded','false')}));
  h.append(td);tr.after(h);btn.setAttribute('aria-expanded','true');
}

/* ---------- 현장 ---------- */
function dSite(box){
  const s=dRec(DS.site),d=s.data,x=dSiteStats(s.id);
  const hd=el('div','dsitehead');
  const ht=el('div');ht.append(el('div','deyebrow','DESIGN COORDINATION / '+esc(s.id)),el('h2','',esc(d.name||s.id)),el('div','note',esc([d.subtitle,d.focus].filter(Boolean).join(' · '))));
  const bs=el('div','dbase');const bd=d.baselineDrawing&&dRec(d.baselineDrawing);
  bs.append(el('span','note','지정 기준본'),el('b','',esc(d.baselineStage&&d.baselineStage!=='미등록'?d.baselineStage+(d.baselineDate?' · '+d.baselineDate:''):'미설정')),el('span','note',esc(bd?bd.data.title:'기준본 도면 연결 필요')));
  if(dIsOptSaving(s.id))bs.append(el('span','opt-saving','저장 중'));
  hd.append(ht,el('span','grow'),bs);box.append(hd);
  if(dP().external&&DS.sub==='req')DS.sub='overview';
  if(DS.sub==='req'&&!dP().external&&dOnSiteReq(s.id))dQuickClearUnseen(s.id);
  const subWrap=el('div','dsubwrap');
  const tg=el('div','tabs dsub');
  const cnt=k=>dBy(s.id,k).length,ext=!!dP().external,drwAlert=dStaff()?(x.waitCnt+x.siteWarnCnt):0;
  const qUnseen=!ext&&dQuickGet(s.id)?(dQuickGet(s.id).unseen||0):0;
  // DS-ACT-01: 핵심 5탭 전면 노출 + 부가 탭은 [더보기 ▾] 수납 (활성 중이거나 AI 새 결과 있으면 전면 자동 승격)
  const mainTabs=[
    ['overview','종합현황'],
    ['drawing','도면·기준본 ('+x.finCnt+(x.draw.length!==x.finCnt?'/'+x.draw.length:'')+')'],
    ['issue','오류·검토의견 ('+x.open+')'],
    ['permit','인허가 ('+x.pm.length+')'],
    ['submission','제출도서 ('+x.sb.length+')']
  ];
  const moreAll=[
    ['compare','건축·구조 비교'],
    ['change','변경 이력 ('+cnt('change')+')'],
    ['ovw','설계개요 ('+cnt('overview')+')']
  ];
  if(!ext)moreAll.push(['req','AI 검토 요청']);
  const moreTabs=[];
  moreAll.forEach(item=>{
    if(item[0]===DS.sub||(item[0]==='req'&&qUnseen>0))mainTabs.push(item);
    else moreTabs.push(item);
  });
  mainTabs.forEach(([k,l])=>{const b=dBtn(l,'',()=>dGo('site',s.id,k));b.dataset.sub=k;b.dataset.site=s.id;b.setAttribute('aria-pressed',String(DS.sub===k));
    if(k==='drawing'&&drwAlert){const sp=el('span','dnewbadge');sp.textContent='확인 '+drwAlert;b.append(sp)}
    tg.append(b)});
  subWrap.append(tg);
  if(moreTabs.length){
    const moreBtn=dMenuBtn('더보기 ▾',moreTabs.map(([k,l])=>({text:l,active:DS.sub===k,fn:()=>dGo('site',s.id,k)})),{left:true,title:'비교 · 변경 이력 · 설계개요'+(ext?'':' · AI 검토')});
    if(!ext&&moreTabs.some(([k])=>k==='req')){const mb=moreBtn.querySelector('button');if(mb)mb.dataset.moreSite=s.id}
    subWrap.append(moreBtn);
  }
  if(!ext&&typeof openDesignExcelUpload==='function'){
    const xb=dBtn('엑셀 일괄 업로드','',()=>openDesignExcelUpload(s.id,DS.sub==='issue'?'issue':DS.sub==='permit'?'permit':'drawing'),'도면목록 · 오류대장 · 인허가를 표준 엑셀(.xlsx/.csv)로 일괄 등록');
    subWrap.append(el('span','grow'),xb);
  }
  box.append(subWrap);
  dUpdateQuickBadges();
  if(DS.sub==='permit')return dLedger(box,s,'permit');
  if(DS.sub==='submission')return dLedger(box,s,'submission');
  if(DS.sub==='drawing')return dDrawings(box,s);
  if(DS.sub==='compare')return dCompare(box,s);
  if(DS.sub==='issue')return dIssues(box,s);
  if(DS.sub==='change')return dChanges(box,s);
  if(DS.sub==='ovw')return dOverviewItems(box,s);
  if(DS.sub==='req'&&!ext)return dReview(box,s);
  dOverview(box,s,x);
}
function dOverview(box,s,x){
  const d=s.data,wrap=el('div','dov');
  // 왼쪽: 현장 개요
  const L=el('section','dbox dleft');
  const lh=el('div','dsec');lh.append(el('h3','','현장 개요'));if(dStaff())lh.append(dBtn('수정','icon',()=>dForm('project',s,s.id)));L.append(lh);
  const P=dP(),im=dImgBox(d,s.id,true);L.append(im);   // T006 S-04: 기본 그림
  if(!d.image&&dStaff()){const g=el('div','note dimgguide');g.append(document.createTextNode('현장 이미지 올리기 : 저장소 projects 폴더에 그림 파일을 올린 뒤 이미지 주소를 넣어 주세요. '),dBtn('이미지 주소 넣기','icon',()=>dForm('project',s,s.id,null,{focus:'image'})));L.append(g)}   // T006 fix1 (V1R1-06): 읽기 보기 먼저 (DECISIONS 26.12.07 07:55), [고치기] 를 누르면 이미지 칸
  if(d.imageCaption)L.append(el('div','note dcap',esc(d.imageCaption)));
  const tb=el('dl','dinfo');
  const ds=P.external?[]:dDesigners(d);   // T006 DM-03: 분야별 설계사 (내부 화면만, 없으면 줄 없음)
  [['사업내용',d.subtitle||d.description],['위치',d.location],['사업방식',d.method],['발주처',d.client],['사업규모',d.scale],['세대수',d.units],['대지면적',d.area],['연면적',d.gfa],['설계사',d.designer],['분야별 설계사',ds],['사업 일정',d.period]].forEach(([k,v])=>{
    if(k==='분야별 설계사'){if(v.length){const dd=el('dd','ddsglist');v.forEach(z=>dd.append(el('div','',esc(dDsgText(z)))));tb.append(el('dt','',esc(k)),dd)}return}
    if(!v&&['세대수','대지면적','연면적','설계사'].indexOf(k)>=0)return;tb.append(el('dt','',esc(k)),el('dd','',esc(v||'기본개요 추가 입력 필요')))});
  L.append(tb);
  if(d.source)L.append(el('div','note',esc('기본개요 출처: '+d.source+' · 사업계획 수치이며 승인도면 검증값과 별도 관리')));
  const cur=el('div','dcur');cur.append(el('span','note',x.curSrc==='final'||!x.curSrc?'자료상 최종 완료 단계':'자료상 현재 단계'),el('b','',esc(x.cur)),el('span','note',x.curSrc==='final'||!x.curSrc?'단계 Tracker의 완료일 기재 기준 · 관청 승인 확정과 구분':D_CUR_NOTE[x.curSrc]+' · 최종 완료일 입력 필요'));L.append(cur);   // T006 S-01
  if(d.notes)L.append(el('div','note',esc(d.notes)));
  // 오른쪽: DS-ACT-01 "지금 처리할 것" 액션 카드 + DS-ACT-03 [공유/보고 ▾]
  const R=el('div','dright');
  const fs=dFinalSet(s.id),stf=dStaff();
  const actSec=el('section','dbox dactq');
  const actHd=el('div','dsec');
  actHd.append(el('h3','','지금 처리할 것'),el('span','note',P.external?'미회신 검토의견 · 보완 요청 도서':'접수 대기 · 미해결 A급 의견 · 보완 인허가'),el('span','grow'));
  actHd.append(dMenuBtn('공유 / 보고 ▾',[
    {text:'주간 브리핑 복사',fn:()=>dCopySiteBrief(s,x),title:'카톡 · 슬랙 · 메일용 현장 요약 텍스트 복사'},
    {text:'현황 인쇄',fn:()=>window.print(),title:'현장 종합현황 인쇄'}
  ]));
  actSec.append(actHd);
  const actItems=[];
  if(stf){
    fs.waitList.slice(0,3).forEach(r=>actItems.push({type:'intake',r}));
    fs.siteWarn.slice(0,2).forEach(r=>actItems.push({type:'warn',r}));
    x.iss.filter(r=>r.data.status!=='종결'&&(r.data.priority==='A'||!String(r.data.response||'').trim())).sort((a,b)=>((a.data.priority||'Z')<(b.data.priority||'Z')?-1:1)).slice(0,3).forEach(r=>actItems.push({type:'issue',r}));
    x.pm.filter(r=>['보완 요청','재접수'].indexOf(r.data.status)>=0||dLate(r.data)).slice(0,2).forEach(r=>actItems.push({type:'permit',r}));
  }else if(P.external){
    x.iss.filter(r=>r.data.status!=='종결'&&!String(r.data.response||'').trim()).sort((a,b)=>((a.data.priority||'Z')<(b.data.priority||'Z')?-1:1)).slice(0,4).forEach(r=>actItems.push({type:'issue',r}));
    x.sb.filter(r=>r.data.status==='보완 요청'||dLate(r.data)).slice(0,2).forEach(r=>actItems.push({type:'sub',r}));
  }else{
    x.iss.filter(r=>r.data.status!=='종결').sort((a,b)=>((a.data.priority||'Z')<(b.data.priority||'Z')?-1:1)).slice(0,3).forEach(r=>actItems.push({type:'issue',r}));
    x.pm.filter(r=>['보완 요청','재접수'].indexOf(r.data.status)>=0||dLate(r.data)).slice(0,2).forEach(r=>actItems.push({type:'permit',r}));
  }
  const topActs=actItems.slice(0,5);
  if(!topActs.length){
    actSec.append(el('div','note','지금 바로 처리할 항목이 없습니다.'));
  }else{
    const listEl=el('div','dact-list');
    topActs.forEach(item=>{
      const r=item.r,rd=r.data,row=el('div','dact-item'),main=el('div','dact-main'),ctrl=el('div','dact-ctrl');
      if(item.type==='intake'){
        main.append(el('div','',dTag('접수 확인 대기','warn').outerHTML+' <b>'+esc(rd.title||r.id)+'</b>'),el('small','note',esc((rd.discipline||'-')+' · '+(rd.stage||'-')+' · '+dRevText(rd)+(dDrawNo(rd)?' · '+dDrawNo(rd):' · 번호 미입력'))));
        const dcSel=el('select');dcSel.setAttribute('aria-label','도서 구분');[['','구분 선택']].concat(D_DOC_CLASS.map(v=>[v,v])).forEach(([v,l])=>{const o=el('option');o.value=v;o.textContent=l;dcSel.append(o)});dcSel.value=rd.docClass||'';
        let numIn=null;if(!dDrawNo(rd)){numIn=el('input','dnum-in');numIn.type='text';numIn.maxLength=200;numIn.placeholder='도면번호 (선택)';numIn.setAttribute('aria-label','도면번호 (선택)')}
        const stEl=el('small','note dnum-st');
        const go=dBtn('접수 확인','primary',()=>dInlineIntake(r,s.id,dcSel,numIn,go,stEl));
        ctrl.append(dcSel);if(numIn)ctrl.append(numIn);ctrl.append(go,dBtn('열기','icon',()=>dForm('drawing',dRec(r.id)||r,s.id)),stEl);
      }else if(item.type==='warn'){
        main.append(el('div','',dTag('배포 경고','warn').outerHTML+' <b>'+esc(rd.title||r.id)+'</b>'),el('small','note',esc('시공용 아님 ('+(rd.docState||'상태 미지정')+') · 현장 배포됨')));
        ctrl.append(dBtn('도면 열기','danger',()=>dForm('drawing',dRec(r.id)||r,s.id)));
      }else if(item.type==='issue'){
        const loc=[rd.tower,rd.floor,rd.grid&&'Grid '+rd.grid].filter(Boolean).join(' ');
        main.append(el('div','',dTag(rd.priority?rd.priority+'급':'의견',rd.priority==='A'?'warn':'chk').outerHTML+' <b>'+esc(rd.title||r.id)+'</b>'),el('small','note',esc((loc?loc+' · ':'')+(rd.status||'-')+(rd.response?' · 회신 있음':' · 미회신'))));
        ctrl.append(dIssueInlineStatus(r,s.id));
        if(dCan(r.kind,r)&&!dLocked(r.kind,r,'response')&&!r._optTemp){
          ctrl.append(dBtn('빠른 회신','primary',()=>{
            const ex=row.querySelector('.dact-reply');if(ex){ex.remove();return}
            const rw=el('div','dact-reply');rw.append(dBuildQuickReplyBox(r,s.id,()=>rw.remove()));row.append(rw);
          }));
        }
        ctrl.append(dBtn('열기','icon',()=>dForm(r.kind,dRec(r.id)||r,s.id)));
      }else if(item.type==='permit'){
        main.append(el('div','',dTag(dLate(rd)?'기한 경과':rd.status,'warn').outerHTML+' <b>'+esc(rd.title||r.id)+'</b>'),el('small','note',esc((rd.category||'-')+' · 목표 '+(rd.targetDate||dPeriodLabel(rd.targetPeriod)))));
        ctrl.append(dBtn('열기','icon',()=>dForm('permit',dRec(r.id)||r,s.id)));
      }else if(item.type==='sub'){
        main.append(el('div','',dTag(dLate(rd)?'기한 경과':rd.status,'warn').outerHTML+' <b>'+esc(rd.title||r.id)+'</b>'),el('small','note',esc((rd.stage||'-')+' · '+(rd.discipline||'-')+' · 목표 '+(rd.targetDate||dPeriodLabel(rd.targetPeriod)))));
        ctrl.append(dBtn('열기','icon',()=>dForm('submission',dRec(r.id)||r,s.id)));
      }
      row.append(main,ctrl);listEl.append(row);
    });
    actSec.append(listEl);
  }
  if(stf&&x.noNumCnt){
    const nb=el('div','note');nb.style.marginTop='6px';
    nb.append(document.createTextNode('번호 입력 필요 도면 '+x.noNumCnt+'건 · '),dBtn('도면 탭에서 바로 넣기','icon',()=>{DS.drwHist=false;DS.drwAsOf='';dGo('site',s.id,'drawing')}));
    actSec.append(nb);
  }
  R.append(actSec);
  R.append(dKpis([['확인된 인허가 승인',x.ok+'건','승인서·승인번호 확인',''],['미해결 인허가 보완',x.supp+'건','접수·보완 회신 추적',x.supp?'warn':'',()=>dGo('site',s.id,'permit')],
    ['도서 검토 대기',x.wait+'건','등록된 제출 관리 단위','',()=>dGo('site',s.id,'submission')],['미해결 오류·의견',x.open+'건','수정도면 확인 후 종결',x.open?'warn':'',()=>dGo('site',s.id,'issue')]]));
  // 인허가 마일스톤
  const ms=el('section','dbox');const mh=el('div','dsec');mh.append(el('h3','','인허가 마일스톤'),el('span','note','계획과 실제 승인일 구분'),el('span','grow'),dBtn('전체 '+x.pm.length+'건','icon',()=>dGo('site',s.id,'permit')));ms.append(mh);
  const pl=x.pm.slice().sort((a,b)=>(dLimit(a.data)||'9')<(dLimit(b.data)||'9')?-1:1);
  if(!pl.length)ms.append(el('div','note','인허가 목표 일정 등록 필요'));
  else{const tl=el('ol','dtl');pl.slice(0,8).forEach(r=>{const p=r.data,li=el('li','dtli '+dStCls(p.status)),it=el('button');it.type='button';it.onclick=()=>dForm('permit',r,s.id);
    const when=p.approvedDate||p.targetDate||(p.targetPeriod?dPeriodLabel(p.targetPeriod):'');
    it.append(el('span','dtwhen'+(when?'':' none'),esc(when||'일정 미설정')),el('span','dttitle',esc(p.title)));
    const ft=el('span','dtfoot');ft.append(dTag(p.status,dStCls(p.status)),el('small','',esc(p.approvedDate?'승인 '+p.approvedDate:'승인일 미확인')));if(dIsOptSaving(r.id))ft.append(el('span','opt-saving','저장 중'));it.append(ft);
    li.append(el('i','dtdot'),it);tl.append(li)});ms.append(tl)}
  R.append(ms);
  // 인허가 현안
  const is=el('section','dbox');const ih=el('div','dsec');ih.append(el('h3','','인허가 현안 및 조치사항'),el('span','grow'));if(dCan('permit'))ih.append(dBtn('항목 추가','icon',()=>dForm('permit',null,s.id)));is.append(ih);
  const open=pl.filter(r=>D_DONE.indexOf(r.data.status)<0);
  if(!open.length)is.append(el('div','note','미해결 인허가 항목이 없습니다.'));
  else is.append(dTable(['관리 항목','확인·보완 내용','목표 / 담당','상태'],open.slice(0,6).map(r=>{const p=r.data;return {rec:r,cells:[
    [p.title,p.category],[p.supplement||p.preconditions||p.notes||'선행조건·보완 내용 입력 필요'],[p.targetDate||dPeriodLabel(p.targetPeriod),dExtMaskName(p.owner)||'담당 미지정'],[dTag(p.status,dStCls(p.status)),dLate(p)?el('small','late','기한 경과'):'']]}}),r=>dForm('permit',r,s.id)));
  if(open.length>6)is.append(dBtn('나머지 '+(open.length-6)+'건 보기','icon',()=>dGo('site',s.id,'permit')));
  R.append(is);
  // 제출도서 (UX-07: 미완료 우선 6건 + 전체 보기)
  const sb=el('section','dbox');const sh=el('div','dsec');sh.append(el('h3','','설계도서 제출·검토 계획'),el('span','grow'));if(x.sb.length)sh.append(dBtn('전체 '+x.sb.length+'건','icon',()=>dGo('site',s.id,'submission')));if(dCan('submission'))sh.append(dBtn('도서 계획 추가','icon',()=>dForm('submission',null,s.id)));sb.append(sh);
  if(!x.sb.length)sb.append(el('div','note','제출도서 계획을 등록합니다.'));
  else{
    const sbSorted=x.sb.slice().sort((a,b)=>((D_DONE.indexOf(a.data.status)>=0?1:0)-(D_DONE.indexOf(b.data.status)>=0?1:0))||((dLimit(a.data)||'9')<(dLimit(b.data)||'9')?-1:1));
    sb.append(dTable(['제출·검토 도서','단계 / Revision','목표','상태'],sbSorted.slice(0,6).map(r=>{const p=r.data;return {rec:r,cells:[[p.title,p.discipline],[(p.stage||'-')+' · '+(p.revision||'-')],[p.targetDate||dPeriodLabel(p.targetPeriod)],[dTag(p.status,dStCls(p.status)),dLate(p)?el('small','late','기한 경과'):'']]}}),r=>dForm('submission',r,s.id)));
    if(sbSorted.length>6)sb.append(dBtn('나머지 '+(sbSorted.length-6)+'건 보기','icon',()=>dGo('site',s.id,'submission')));
  }
  R.append(sb);
  if(!P.external){
    const fc=el('details','dfold-sec');if(DS.ovUnl&&DS.ovUnl[s.id])fc.open=true;
    const fcs=el('summary');fcs.append(el('span','','도서 구분 · 계약 연결'),el('span','note','제출도서 전체 · 도면 최종본 기준'));
    fc.append(fcs,dClassBox(s));R.append(fc);
  }
  // 단계별 일정 대조 (접이식)
  const fsg=el('details','dfold-sec');const fsgs=el('summary');fsgs.append(el('span','','단계별 일정 대조'),el('span','note','출도 완료와 최종 완료·승인 대조'),el('span','grow'));
  const sg=el('section','dbox');const gh=el('div','dsec');gh.append(el('span','note','출도 완료와 최종 완료·승인은 서로 다른 기록'),el('span','grow'),dBtn('단계 Tracker','icon',()=>dGo('track',null)));sg.append(gh);
  const st=D_STAGE_LIST.map(z=>x.st.find(r=>r.data.stage===z[0])).filter(Boolean);
  sg.append(dTable(['단계','출도','최종 목표','최종 완료·승인','증빙'],st.map(r=>{const p=r.data;return {rec:r,cells:[
    [dStageName(p.stage),p.scope||''],[p.issueState==='완료'?'출도 완료 '+(p.issuedPeriod?dPeriodLabel(p.issuedPeriod):'(날짜 미기재)'):p.issueState==='예정'?'출도 예정 '+dPeriodLabel(p.issueTargetPeriod):p.issueState],
    [p.finalTargetDate||'-',dStageDiff(p)?el('small','warn','범위 확인 필요'):''],[p.finalCompletedDate||'-',p.completionType&&p.finalCompletedDate?p.completionType:''],[dTag(p.verification,p.verification==='증빙 미확인'?'chk':'ok')]]}}),r=>dForm('stage',r,s.id)));
  fsg.append(fsgs,sg);R.append(fsg);
  wrap.append(L,R);box.append(wrap);
}
/** T006 DM-01 · DM-05: 현장 종합현황 "도서 구분 · 계약 연결". 제출도서 = 전체, 도면 = 최종본 (도면·기준본 첫 화면과 같은 기준).
 *  칸을 누르면 그 탭 · 그 구분 칩으로. "계약 연결 안 된 도서 n건" (contractRef 빈 것) 을 누르면 아래에 그 목록 */
function dClassBox(s){
  const sb=dBy(s.id,'submission'),dr=dFinalSet(s.id).finals,all=sb.concat(dr),cols=D_DOC_CLASS.concat([D_DC_NONE]);
  const box=el('section','dbox ddcbox');const hd=el('div','dsec');hd.append(el('h3','','도서 구분 · 계약 연결'),el('span','note','제출도서 전체 · 도면 최종본 기준'),el('span','grow'));box.append(hd);
  const t=el('table','dt ddctab');const th=el('tr');['',...cols,'합계'].forEach(h=>th.append(el('th','',esc(h))));const thd=el('thead');thd.append(th);t.append(thd);const tb=el('tbody');
  [['submission','제출도서',sb],['drawing','도면 (최종본)',dr]].forEach(([k,lab,L])=>{const tr=el('tr');tr.append(el('th','',esc(lab)));
    cols.concat(['전체']).forEach(c=>{const n=c==='전체'?L.length:L.filter(r=>dDocClass(r.data)===c).length;const td=el('td');
      const chip=c==='기타'?'전체':c;   // 칩은 전체 · 인허가 도서 · 특화도서 · 구분 미지정 (기타는 전체에서 봄)
      const b=dBtn(String(n),'dlink2',()=>{   // T006 fix1 (V1R1-02): 건수와 목록이 맞게 그 탭의 검색어 · 상태 필터 (도면은 이력 보기 · 기준일도) 를 풀고 감
        if(k==='submission'){DS.sdc=chip;DS.sq='';DS.sst='전체'}
        else{const f=DS.f_drw=DS.f_drw||{q:'',f:'전체'};f.dc=chip;f.q='';f.f='전체';DS.drwHist=false;DS.drwAsOf=''}
        dGo('site',s.id,k)},lab+' · '+(c==='전체'?'전체':c)+' '+n+'건 보기');b.dataset.dc=c;b.dataset.kind=k;td.append(b);tr.append(td)});
    tb.append(tr)});
  t.append(tb);const tw=el('div','dtwrap');tw.append(t);box.append(tw);
  const sp=all.filter(r=>dDocClass(r.data)===D_DC_SPECIAL);
  if(sp.length)box.append(el('div','note',esc('특화도서 분야 : '+D_SPECIAL_TYPE.concat(['분야 미지정']).map(z=>[z,sp.filter(r=>(r.data.specialType||'분야 미지정')===z).length]).filter(z=>z[1]).map(z=>z[0]+' '+z[1]).join(' · '))));
  const un=all.filter(r=>dNoContract(r.data)),open=!!(DS.ovUnl&&DS.ovUnl[s.id]);
  const kp=dKpis([['계약 연결 안 된 도서',un.length+'건','계약 번호 · 이름 (contractRef) 이 빈 제출도서 · 최종 도면',un.length?'warn':'',()=>{(DS.ovUnl=DS.ovUnl||{})[s.id]=!open;renderDesign()}]]);
  const kb=kp.querySelector('button');if(kb){kb.setAttribute('aria-expanded',String(open));kb.classList.add('dunlbtn')}box.append(kp);
  if(open){const lw=el('div','dunl');
    if(!un.length)lw.append(el('div','note','계약 연결 안 된 도서가 없습니다.'));
    else lw.append(dTable(['종류','도서명','구분','단계 / 공종','업체'],un.map(r=>{const p=r.data;return {rec:r,cells:[[r.kind==='submission'?'제출도서':'도면'],[p.title||r.id,r.kind==='drawing'?dDrawNo(p)||'번호 없음':(p.transmittal||'')],[dDcText(p)],[(p.stage||'-')+' · '+(p.discipline||'-')],[p.vendor||'-']]}}),r=>dForm(r.kind,r,s.id)));
    box.append(lw)}
  return box;
}
/** T006 DM-01: 구분 칩 (전체 / 인허가 도서 / 특화도서 / 구분 미지정). recs = 칩을 빼고 거른 목록 (건수용), cur = 고른 칩 */
function dChips(bar,recs,cur,pick){bar.replaceChildren();const n={};recs.forEach(r=>{const k=dDocClass(r.data);n[k]=(n[k]||0)+1});
  D_DC_CHIPS.forEach(k=>{const b=dBtn(k+' '+(k==='전체'?recs.length:(n[k]||0)),'',()=>pick(k));b.dataset.dc=k;b.setAttribute('aria-pressed',String((cur||'전체')===k));bar.append(b)})}
const dChipOk=(r,cur)=>!cur||cur==='전체'||dDocClass(r.data)===cur;
/** 표: cells의 각 칸은 [첫 줄, 둘째 줄] (문자열 또는 요소) */
function dTable(head,rows,onOpen){
  const w=el('div','dtwrap');const t=el('table','dt');const th=el('thead');const tr=el('tr');head.forEach(h=>tr.append(el('th','',esc(h))));th.append(tr);t.append(th);
  const tb=el('tbody');rows.forEach(r=>{const row=el('tr');const rid=r.rec&&r.rec.id;if(rid)row.dataset.id=rid;const sav=dIsOptSaving(rid);if(sav)row.classList.add('drow-saving');
    if(onOpen){row.tabIndex=0;row.onclick=e=>onOpen(r.rec,e);row.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();onOpen(r.rec,e)}}}
    let badgePlaced=false;
    r.cells.forEach((c,ci)=>{const td=el('td');const arr=Array.isArray(c)?c:[c];
      arr.forEach((v,i)=>{if(v==null||v==='')return;if(typeof v==='string'||typeof v==='number')td.append(el(i?'small':'div','',esc(String(v))));else td.append(v)});
      if(sav&&!badgePlaced&&!(ci===0&&head[0]==='')){badgePlaced=true;td.append(el('span','opt-saving','저장 중'))}
      row.append(td)});tb.append(row)});
  t.append(tb);w.append(t);return w;
}

/* ---------- 인허가 · 제출도서 대장 ---------- */
function dLedger(box,s,kind){
  const isP=kind==='permit',all=dBy(s.id,kind);
  box.append(dFoldBanner(isP?'접수·보완·재접수·승인과 선행조건을 하나의 이력으로 관리':'단계별 제출도서와 실제 등록 파일을 연결',
    isP?'자료의 완료 표기는 "확인 필요"로 등록했습니다. 승인일·번호·기관·증빙 확인 후 승인 처리합니다.':'출도·접수·검토 완료를 구분합니다. 검토 완료에는 연결 파일과 검토 근거가 필요합니다.'));
  const fb=el('div','dfilter');
  const q=el('input');q.type='search';q.placeholder='제목·기관·담당자·보완사항 검색';q.setAttribute('aria-label','관리 항목 검색');q.value=isP?DS.pq:DS.sq;
  const sel=el('select');sel.setAttribute('aria-label','조치 상태 필터');['전체','미완료','기한 경과'].concat(isP?D_PERMIT_ST:D_SUB_ST).forEach(v=>{const o=el('option');o.value=v;o.textContent=v;sel.append(o)});sel.value=isP?DS.pst:DS.sst;
  fb.append(q,sel,el('span','grow'));
  const dc=!isP&&!dP().external;   // T006 DM-01 · DM-05: 구분 칩 · 구분 칸 · CSV 새 열은 내부 화면의 제출도서만
  const NEWH=['도서 구분','특화 구분','계약 번호·이름','계약 단계','예산 항목','업체'],newV=p=>[dDocClass(p),dDocClass(p)===D_DC_SPECIAL?p.specialType||'':'',p.contractRef,p.contractStage,p.budgetItem,p.vendor];
  fb.append(dMenuBtn('내보내기 / 복사 ▾',[
    {text:'현황 요약 텍스트 복사',fn:()=>{const L=filt();if(!L.length){setSave('복사할 항목이 없습니다.',true);return}
      const lines=['[DECV '+(isP?'인허가':'제출도서')+' 현황] '+(s.data.name||s.id)+' ('+s.id+') / '+dToday()+' · 총 '+L.length+'건'];
      L.forEach((r,i)=>{const p=r.data;lines.push((i+1)+'. ['+p.status+'] '+p.title+(isP?' ('+(p.category||'-')+')':' ('+(p.stage||'-')+' · '+(p.discipline||'-')+' · '+(p.revision||'-')+')')+' | 목표 '+(p.targetDate||dPeriodLabel(p.targetPeriod))+(dLate(p)?' [기한 경과]':''))});
      dCopy(lines.join('\n'),(isP?'인허가':'제출도서')+' 현황 '+L.length+'건을 복사했습니다.')}},
    {text:'엑셀(CSV) 내려받기',fn:()=>dCsv(s.id+'_'+(isP?'인허가':'제출도서')+'_'+dToday()+'.csv',
      isP?['ID','항목','분야','상태','목표','목표일','기관','담당','접수일','승인일','승인번호','보완 요청','선행조건','회신','메모']:['ID','도서명','단계','공종','Revision','상태','목표','목표일','검토자','접수일','관련 인허가','검토 범위','메모'].concat(dc?NEWH:[]),
      filt().map(r=>{const p=r.data;return isP?[r.id,p.title,p.category,p.status,p.targetPeriod,p.targetDate,p.authority,dExtMaskName(p.owner),p.submittedDate,p.approvedDate,p.approvalNumber,p.supplement,p.preconditions,p.response,p.notes]
        :[r.id,p.title,p.stage,p.discipline,p.revision,p.status,p.targetPeriod,p.targetDate,dExtMaskName(p.reviewer),p.submittedDate,(dRec(p.permitId)||{data:{}}).data.title||'',p.scope,p.notes].concat(dc?newV(p):[])}))}
  ]));
  // T006 DM-04: 준공·사용승인 표준 항목 "DOC 검사" 는 자동으로 만들지 않고 단추로 넣는다 (이미 있으면 단추 없음). 새 인허가 창에 이름 · 분야를 채워 연다 (선행 항목 · 목표는 창에서)
  if(isP&&dCan('permit')&&!dDocInsp(s.id).length)fb.append(dBtn('DOC 검사 넣기','',()=>dForm('permit',null,s.id,{title:D_DOC_INSP,category:D_CAT_DONE}),'준공·사용승인 표준 항목을 넣습니다. 선행 항목 (소방검사 등) 은 창에서 고릅니다'));
  if(dCan(kind))fb.append(dBtn(isP?'+ 인허가 등록':'+ 제출도서 등록','primary',()=>dForm(kind,null,s.id)));
  box.append(fb);
  let chipBar=null;if(dc){chipBar=el('div','chips dchipbar');chipBar.setAttribute('role','group');chipBar.setAttribute('aria-label','도서 구분');box.append(chipBar)}
  const fbar=el('div','dfiltinfo');box.append(fbar);
  const tw=el('div');box.append(tw);
  const resetF=()=>{if(isP){DS.pq='';DS.pst='전체'}else{DS.sq='';DS.sst='전체';DS.sdc='전체'}q.value='';sel.value='전체';draw()};
  function filt(noChip){const qq=(isP?DS.pq:DS.sq).trim().toLowerCase(),st=isP?DS.pst:DS.sst;
    return all.filter(r=>{const p=r.data;
      if(st==='미완료'&&D_DONE.indexOf(p.status)>=0)return false;if(st==='기한 경과'&&!dLate(p))return false;
      if(st!=='전체'&&st!=='미완료'&&st!=='기한 경과'&&p.status!==st)return false;
      if(dc&&!noChip&&!dChipOk(r,DS.sdc))return false;
      return !qq||[r.id,p.title,p.category,p.authority,dExtMaskName(p.owner),dExtMaskName(p.reviewer),p.supplement,p.preconditions,p.notes,p.scope].concat(dc?[p.contractRef,p.vendor]:[]).join(' ').toLowerCase().includes(qq)})
      .sort((a,b)=>(dLimit(a.data)||'9')<(dLimit(b.data)||'9')?-1:1)}
  function draw(){tw.innerHTML='';const list=filt();
    if(chipBar)dChips(chipBar,filt(true),DS.sdc,k=>{DS.sdc=k;draw()});
    const hasF=!!((isP?DS.pq:DS.sq).trim()||(isP?DS.pst:DS.sst)!=='전체'||(dc&&DS.sdc&&DS.sdc!=='전체'));
    fbar.replaceChildren();
    if(hasF)fbar.append(el('span','note',esc('전체 '+all.length+'건 중 '+list.length+'건 표시')),dBtn('필터 초기화','icon',resetF));
    if(!list.length){
      const em=el('div','dbox note');em.append(document.createTextNode(all.length?'검색 조건에 맞는 항목이 없습니다. ':(isP?'등록된 인허가 항목이 없습니다.':'제출도서 계획을 등록합니다.')));
      if(all.length&&hasF)em.append(dBtn('필터 초기화','icon',resetF));
      tw.append(em);return;
    }
    tw.append(dTable(isP?['인허가 / 관리 항목','기관 / 담당','계획 / 목표','접수 / 승인','보완 / 선행조건','상태 / 근거']:['도서명 / 관리번호','단계 / 공종 / Rev','계획 / 목표','접수 / 검토','검토 범위','상태 / 근거'],
      list.map(r=>{const p=r.data,late=dLate(p),n=(p.drawingIds||[]).length;
        const tgt=[p.targetDate||dPeriodLabel(p.targetPeriod),late?el('small','late','기한 경과 · 실적 확인'):(p.targetDate?'지정일 기준':'월·분기 계획 기준')];
        const stc=[dTag(p.status,dStCls(p.status)),n+'개 도서 연결',p.reportedState||(p.checkedDate?'확인 '+p.checkedDate:'증빙 확인 전')];
        return {rec:r,cells:isP?[[el('small','mono',esc(r.id)),p.title,p.category],[p.authority||'기관 확인 필요',dExtMaskName(p.owner)||'담당 미지정'],tgt,
          [p.submittedDate?'접수 '+p.submittedDate:'접수일 미입력',p.approvedDate?'승인 '+p.approvedDate+(p.approvalNumber?' · '+p.approvalNumber:''):'승인일 미확인'],[p.supplement||p.preconditions||'-',p.replyDue?'회신기한 '+p.replyDue:''],stc]
          :[[el('small','mono',esc(r.id)),p.title,p.transmittal||'제출번호 미기재'],[(p.stage||'-')+' · '+(p.discipline||'-')+' · '+(p.revision||'-'),dc?dTag(dDcText(p),dDocClass(p)===D_DC_NONE?'na ddc':'ddc'):''],tgt,[p.submittedDate?'접수 '+p.submittedDate:'접수일 미입력',dExtMaskName(p.reviewer)||''],[p.scope||'-'],stc]}}),
      r=>dForm(kind,r,s.id)));
    tw.append(el('div','note dfoot','월 단위 목표는 해당 월 말일, 분기 목표는 분기 말일에 기한을 비교합니다. 정확한 목표일을 입력하면 지정일을 우선합니다.'));
  }
  q.oninput=()=>{if(isP)DS.pq=q.value;else DS.sq=q.value;draw()};sel.onchange=()=>{if(isP)DS.pst=sel.value;else DS.sst=sel.value;draw()};
  draw();
}

/* ---------- 단계 Tracker ---------- */
/** T006 DM-04: 준공 (DOC 검사 포함) 판정. list = DOC 검사 인허가 항목, done = 항목이 있고 모두 '승인', date = 가장 늦은 승인일, target = 가장 늦은 목표 */
const D_DOC_ROW='준공 (DOC 검사 포함)';
function dDocDone(site){const L=dDocInsp(site),done=L.length>0&&L.every(r=>r.data.status==='승인');
  const mx=a=>a.filter(Boolean).sort().pop()||'';
  /* T006 fix (V1R2-05): 가장 늦은 목표가 월·분기뿐이면 말일 대신 기간 글 (인허가 대장과 같은 dPeriodLabel). 비교는 그대로 말일, 같은 날이면 지정일 우선 */
  const tr=L.filter(r=>dLimit(r.data)).sort((a,b)=>{const x=dLimit(a.data),y=dLimit(b.data);return x!==y?(x<y?-1:1):(a.data.targetDate?1:0)-(b.data.targetDate?1:0)}).pop();
  return {list:L,done:done,date:mx(L.map(r=>r.data.approvedDate)),target:tr?(tr.data.targetDate||dPeriodLabel(tr.data.targetPeriod)):'',
    targetRaw:tr?(tr.data.targetDate||tr.data.targetPeriod):'',   // T006 fix (V1R3-01): CSV 용 원값 (2027-10 · 2027-Q4, 인허가 대장 CSV 와 같은 값). 화면 칸은 target 글
    text:!L.length?'DOC 검사 항목 없음':L.map(r=>'DOC 검사 '+(r.data.status||'-')).join(' / ')}}
function dTrack(box){
  const tg=el('div','dfilter');
  const m=el('div','tabs');[['final','단계별 최종 완료·승인'],['issue','BD·TD·ED 출도 현황']].forEach(([k,l])=>{const b=dBtn(l,'',()=>{DS.track=k;renderDesign()});b.setAttribute('aria-pressed',String(DS.track===k));m.append(b)});
  const rl=el('label','note');const rc=el('input');rc.type='checkbox';rc.checked=DS.withRef;rc.onchange=()=>{DS.withRef=rc.checked;renderDesign()};rl.append(rc,document.createTextNode(' B1CC4 등 참고 현장 포함'));
  const wl=el('label','note');const wc=el('input');wc.type='checkbox';wc.checked=!!DS.trackWarnOnly;wc.onchange=()=>{DS.trackWarnOnly=wc.checked;renderDesign()};wl.append(wc,document.createTextNode(' 확인 필요만'));
  tg.append(m,rl,wl,el('span','grow'));
  const sites=dSites().filter(s=>DS.withRef||!s.data.referenceOnly);
  const cell=(site,stage)=>dBy(site,'stage').find(r=>r.data.stage===stage);
  tg.append(dBtn('CSV','',()=>{
    if(DS.track==='final')dCsv('단계별_최종완료승인_'+dToday()+'.csv',['현장','단계','최종 목표일','최종 완료·승인일','완료·승인 유형','증빙','범위 확인'],
      sites.flatMap(s=>D_STAGE_LIST.map(z=>{const r=cell(s.id,z[0]);const p=r?r.data:{};return [s.id,z[1],p.finalTargetDate,p.finalCompletedDate,p.completionType,p.verification,dStageDiff(p)?'확인 필요':'']})
        .concat([(()=>{const v=dDocDone(s.id);return [s.id,D_DOC_ROW,v.targetRaw,v.done?v.date:'',v.done?'DOC 검사 승인':'',v.text,'']})()])));   // T006 DM-04: 마지막 줄
    else dCsv('BD_TD_ED_출도현황_'+dToday()+'.csv',['현장','BD 상태','BD 시점','TD 상태','TD 시점','ED 상태','ED 시점'],
      sites.map(s=>[s.id].concat(...['BD','TD','ED'].map(z=>{const r=cell(s.id,z);const p=r?r.data:{};return [p.issueState,p.issueState==='완료'?p.issuedPeriod:p.issueTargetPeriod]}))));
  }));
  box.append(tg);
  box.append(el('div','note dfoot','출도 완료와 최종 완료·승인은 서로 다른 기록입니다. 두 값이 다르면 대상 Revision·공구를 확인하고, 어느 한 값을 임의로 최종값으로 채택하지 않습니다.'+(dStaff()?' 칸을 누르면 수정할 수 있습니다.':'')));
  const w=el('div','dtwrap dtrack-wrap');const t=el('table','dt dtrack');box.append(w);w.append(t);
  const head=el('tr');
  if(DS.track==='final'){
    head.append(el('th','','STAGE / 단계'));sites.forEach(s=>{const th=el('th');const a=dBtn(s.id,'dlink',()=>dGo('site',s.id,'overview'));th.append(a);head.append(th)});
    const th=el('thead');th.append(head);t.append(th);const tb=el('tbody');t.append(tb);
    const r1=el('tr');r1.append(el('th','',esc('현재 단계')));sites.forEach(s=>{const td=el('td');const ci=dCurInfo(dBy(s.id,'stage'),s.id);td.append(el('b','',esc(ci.text)),el('small','',D_CUR_NOTE[ci.src]));r1.append(td)});tb.append(r1);   // T006 S-01
    const r2=el('tr');r2.append(el('th','',esc('다음 목표')));sites.forEach(s=>{const td=el('td');const nx=dBy(s.id,'stage').filter(r=>!r.data.finalCompletedDate&&r.data.finalTargetDate).sort((a,b)=>a.data.finalTargetDate<b.data.finalTargetDate?-1:1)[0];
      if(nx)td.append(el('b','',esc(dStageName(nx.data.stage))),el('small','',esc(nx.data.finalTargetDate)));else td.append(el('small','','목표일 미등록'));r2.append(td)});tb.append(r2);
    const stageList=DS.trackWarnOnly?D_STAGE_LIST.filter(z=>sites.some(s=>{const r=cell(s.id,z[0]);return r&&dStageDiff(r.data)})):D_STAGE_LIST;
    stageList.forEach(z=>{const tr=el('tr');const h=el('th');h.append(el('b','',esc(z[1])),el('small','',esc(z[2])));tr.append(h);
      sites.forEach(s=>{const r=cell(s.id,z[0]);const td=el('td','dcell');td.dataset.site=s.id;td.dataset.stage=z[0];   // T006 S-03: 현장 목록 카드에서 이 칸으로 이동
        if(!r){td.append(el('small','','-'));tr.append(td);return}
        const p=r.data;const g=el('div','dkv2');g.append(el('span','','목표'),el('b','',esc(p.finalTargetDate||'-')),el('span','','완료'),el('b','',esc(p.finalCompletedDate||'-')));td.append(g);
        if(p.finalCompletedDate||p.verification!=='증빙 미확인')td.append(el('small',p.verification==='증빙 미확인'?'chk':'ok',esc(p.verification)));
        if(dStageDiff(p))td.append(el('small','warn','범위 확인 필요'));
        if(dIsOptSaving(r.id)){td.classList.add('drow-saving');td.append(el('span','opt-saving','저장 중'))}
        if(dStaff()){td.tabIndex=0;td.classList.add('dclick');td.onclick=()=>dForm('stage',r,s.id);td.onkeydown=e=>{if(e.key==='Enter')dForm('stage',r,s.id)}}
        tr.append(td)});tb.append(tr)});
    /* T006 DM-04: 마지막 줄 "준공 (DOC 검사 포함)". 그 현장의 DOC 검사 인허가 항목 (준공·사용승인) 이 모두 "승인" 이어야 준공 완료. 선행 = 기존 predecessorId */
    const tr=el('tr','ddocrow');const h=el('th');h.append(el('b','',esc(D_DOC_ROW)),el('small','','DOC 검사 인허가 승인 기준'));tr.append(h);
    sites.forEach(s=>{const v=dDocDone(s.id),td=el('td','dcell');td.dataset.site=s.id;td.dataset.stage='DOC';
      if(!v.list.length)td.append(el('small','','DOC 검사 항목 없음'));
      else{td.append(el('b',v.done?'ok':'',v.done?'준공 완료':'준공 미완료'));
        const g=el('div','dkv2');g.append(el('span','','목표'),el('b','',esc(v.target||'-')),el('span','','승인'),el('b','',esc(v.done?v.date||'-':'-')));td.append(g);
        v.list.forEach(r=>{const p=r.data;td.append(el('small',dStCls(p.status)==='ok'?'ok':'chk',esc((v.list.length>1?p.title+' · ':'')+'DOC 검사 '+(p.status||'상태 없음'))));
          const pr=p.predecessorId&&dRec(p.predecessorId);if(p.predecessorId)td.append(el('small','',esc('선행 : '+(pr?(pr.data.title||pr.id)+' · '+(pr.data.status||'-'):p.predecessorId+' (확인 필요)'))))})}
      if(dStaff()){const go=()=>v.list.length===1?dForm('permit',v.list[0],s.id):dGo('site',s.id,'permit');td.tabIndex=0;td.classList.add('dclick');td.onclick=go;td.onkeydown=e=>{if(e.key==='Enter')go()}}
      tr.append(td)});tb.append(tr);
  }else{
    ['Project','BD 도면 출도(예정)','TD 도면 출도(예정)','ED 도면 출도(예정)'].forEach(h=>head.append(el('th','',esc(h))));
    const th=el('thead');th.append(head);t.append(th);const tb=el('tbody');t.append(tb);
    const issSites=DS.trackWarnOnly?sites.filter(s=>['BD','TD','ED'].some(z=>{const r=cell(s.id,z);const p=r?r.data:{};return (p.issueState==='예정'&&p.issueTargetPeriod&&dPeriodEnd(p.issueTargetPeriod)<dToday())||dStageDiff(p)})):sites;
    issSites.forEach(s=>{const tr=el('tr');const h=el('th');h.append(dBtn(s.id,'dlink',()=>dGo('site',s.id,'overview')),el('small','',esc(s.data.subtitle||'')));tr.append(h);
      ['BD','TD','ED'].forEach(z=>{const r=cell(s.id,z);const td=el('td','dcell');const p=r?r.data:{issueState:'미등록'};
        td.append(el('b','',esc(p.issueState==='완료'?'출도 완료':p.issueState==='예정'?'출도 예정':p.issueState)));
        td.append(el('small','',esc(p.issueState==='완료'?(p.issuedPeriod?dPeriodLabel(p.issuedPeriod):'날짜 미기재'):p.issueState==='예정'?dPeriodLabel(p.issueTargetPeriod):'')));
        if(p.issueState==='예정'&&p.issueTargetPeriod&&dPeriodEnd(p.issueTargetPeriod)<dToday())td.append(el('small','late','출도 목표 경과 · 실적 확인'));
        if(dStageDiff(p))td.append(el('small','warn','최종 목표와 월 차이'));
        if(r&&dIsOptSaving(r.id)){td.classList.add('drow-saving');td.append(el('span','opt-saving','저장 중'))}
        if(r&&dStaff()){td.tabIndex=0;td.classList.add('dclick');td.onclick=()=>dForm('stage',r,s.id);td.onkeydown=e=>{if(e.key==='Enter')dForm('stage',r,s.id)}}
        tr.append(td)});tb.append(tr)});
  }
}

/* ---------- 파일 올리기 · 받기 ---------- */
const DFILES={};
const dHasFile=r=>String(r.data.fileKey||'').indexOf('drive:')===0;
const dLegacy=r=>!!r.data.fileKey&&!dHasFile(r);
const dViewable=r=>/pdf|image/.test(r.data.fileType||'')||/\.(pdf|png|jpe?g)$/i.test(r.data.fileName||'');
const dSize=n=>!n?'':n>=1048576?(n/1048576).toFixed(1)+'MB':Math.max(1,Math.round(n/1024))+'KB';
function dB64(blob){return new Promise((ok,no)=>{const fr=new FileReader();fr.onload=()=>ok(String(fr.result).split(',')[1]||'');fr.onerror=()=>no(new Error('파일을 읽지 못했습니다.'));fr.readAsDataURL(blob)})}
function dCheckFile(file){
  const ext=(file.name.split('.').pop()||'').toLowerCase();
  if(D_EXT.indexOf(ext)<0)throw new Error('PDF, CAD(DWG·DXF), ZIP, 이미지, Excel·Word·PowerPoint, CSV 파일을 올릴 수 있습니다.');
  if(!file.size)throw new Error('빈 파일은 올릴 수 없습니다.');
  if(file.size>D_MAX)throw new Error('파일당 2GB까지 올릴 수 있습니다. 더 큰 도서는 "드라이브에서 가져오기"나 원본 링크로 등록합니다.');
}
/** 드라이브에 직접 한 조각 보내기 (XHR: 진행률 표시) */
function dPut(url,blob,start,total,type,onp){return new Promise((ok,no)=>{
  const x=new XMLHttpRequest();x.open('PUT',url);x.setRequestHeader('Content-Range','bytes '+start+'-'+(start+blob.size-1)+'/'+total);
  x.upload.onprogress=e=>{if(onp)onp((start+e.loaded)/total)};
  x.onload=()=>ok(x);x.onerror=()=>{const e=new Error('드라이브 직접 연결이 막혔습니다.');e.net=true;no(e)};x.send(blob)})}
/** 1순위: 브라우저 → 드라이브 직접 (32MB 조각, 중계 없음). 막히면 2순위: Apps Script 중계 (8MB 조각, 300MB까지) */
async function dUpload(site,file,onp,folder){
  dCheckFile(file);
  const myGen=typeof BRD_SESSION_GEN==='number'?BRD_SESSION_GEN:0;
  const chkSess=()=>{if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY)))){const e=new Error('로그아웃되어 업로드를 중단했습니다.');e._aborted=true;throw e}};
  const st=await api('d_up_start',{project:site,name:file.name,size:file.size,origin:location.origin,folder:folder||''});
  chkSess();
  let pos=0,direct=!!st.url&&location.protocol==='https:';onp&&onp(0,direct?'직접':'중계');
  while(direct&&pos<file.size){
    chkSess();
    const end=Math.min(file.size,pos+D_DIRECT_CHUNK);let x;
    for(let t=0;;t++){chkSess();try{x=await dPut(st.url,file.slice(pos,end),pos,file.size,file.type,p=>onp&&onp(p,'직접'));break}
      catch(e){if(e&&e._aborted)throw e;if(pos===0&&t===0){direct=false;break}if(t>=2)throw new Error('올리는 중 연결이 끊겼습니다. 다시 시도하세요.');await new Promise(z=>setTimeout(z,2000*(t+1)))}}
    chkSess();
    if(!direct)break;
    if(x.status===200||x.status===201){const f=JSON.parse(x.responseText||'{}');onp&&onp(1,'직접');
      return {done:true,fileKey:'drive:'+f.id,fileName:f.name||file.name,size:Number(f.size||file.size),fileType:f.mimeType||file.type}}
    if(x.status!==308)throw new Error('드라이브가 거절했습니다 ('+x.status+').');
    const m=/bytes=0-(\d+)/.exec(x.getResponseHeader('Range')||'');pos=m?Number(m[1])+1:end;
  }
  if(file.size>(st.relayMax||300*1048576))throw new Error('이 브라우저에서는 드라이브 직접 올리기가 막혀 300MB까지만 올릴 수 있습니다. 큰 파일은 "드라이브에서 가져오기"로 등록하세요.');
  pos=0;
  for(;;){
    chkSess();
    const end=Math.min(file.size,pos+st.chunk),b64=await dB64(file.slice(pos,end));let r;
    for(let t=0;;t++){chkSess();try{r=await api('d_up_chunk',{upload:st.upload,start:pos,data:b64});break}
      catch(e){if(e&&e._aborted)throw e;if(t>=2||/세션|권한|위치|조각|300MB/.test(e.message))throw e;await new Promise(z=>setTimeout(z,1500*(t+1)))}}
    chkSess();
    if(r.done){onp&&onp(1,'중계');return r}
    pos=typeof r.next==='number'&&r.next>0?r.next:end;onp&&onp(pos/file.size,'중계');
  }
}
const dDriveView=r=>dHasFile(r)?'https://drive.google.com/file/d/'+r.data.fileKey.slice(6)+'/view':'';
const dIsBundle=r=>!!r&&Array.isArray(r.data.files)&&r.data.files.length>0;
/** 묶음 안 파일 하나를 도면처럼 다루기 (K31: 원래 기록 kind 보존) */
function dFileRec(rec,i){const f=rec.data.files[i];return {id:rec.id+'#'+i,_rid:rec.id,_i:i,_origKind:rec.kind||'',project:rec.project,kind:rec.kind||'drawing',
  data:{title:rec.data.title+' › '+f.name.replace(/\.[^.]+$/,''),fileKey:'drive:'+f.id,fileName:f.name,size:f.size,fileType:f.type,discipline:rec.data.discipline,stage:rec.data.stage,revision:rec.data.revision,floor:rec.data.floor,tower:rec.data.tower}}}
function dOrigKind(rec){if(!rec)return '';if(rec._rid){const o=(DS.recs||[]).find(x=>x.id===rec._rid);return o?o.kind:(rec._origKind||rec.kind||'')}return rec.kind||''}
function dAnyRec(id){if(!id)return null;const k=String(id).split('#');const r=dRec(k[0]);if(!r)return null;return k.length>1&&dIsBundle(r)&&r.data.files[+k[1]]?dFileRec(r,+k[1]):r}
/* T001-U16: 같은 파일을 받는 중에 또 부르면 새로 받지 않고 진행 중인 것을 함께 기다린다 (실패하면 지워서 다시 받을 수 있게)
   T001-V1-04: 함께 기다리는 쪽도 진행 알림을 받는다 (알림 목록, 붙을 때 마지막 진행값을 바로 한 번) */
function dFetchFile(rec,onp){
  if(dP().external&&dOrigKind(rec)!=='drawing')return Promise.reject(new Error('외부 사용자는 도면 파일만 내려받을 수 있습니다.'));
  const c=DFILES[rec.id];
  if(c&&c.onps){if(onp){c.onps.push(onp);if(c.last)onp.apply(null,c.last)}return c}
  if(c)return Promise.resolve(c);
  const onps=onp?[onp]:[];let p;
  p=dFetchFile0(rec,function(){p.last=arguments;onps.forEach(f=>f.apply(null,p.last))});p.onps=onps;
  DFILES[rec.id]=p;p.catch(()=>{if(DFILES[rec.id]===p)delete DFILES[rec.id]});return p;
}
async function dFetchFile0(rec,onp){
  const ask=st=>api('d_dl',{record:rec._rid||rec.id,file:rec._i,start:st});
  const dec=d=>{const bin=atob(d),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return u};
  const first=await ask(0);const total=first.total||1;const parts=[];let got=0;
  if(first.data){parts[0]=dec(first.data);got=parts[0].length}
  onp&&onp(Math.min(1,got/total));
  if(!first.done&&first.data){const size=parts[0].length,starts=[];for(let p=size;p<total;p+=size)starts.push(p);
    let next=0;const work=async()=>{while(next<starts.length){const i=next++;let r;
      for(let t=0;;t++){try{r=await ask(starts[i]);break}catch(e){if(t>=2)throw e;await new Promise(z=>setTimeout(z,1500))}}
      parts[i+1]=dec(r.data||'');got+=parts[i+1].length;onp&&onp(Math.min(1,got/total))}};
    await Promise.all([work(),work(),work(),work()])}   // 4개씩 동시에 받는다
  const blob=new Blob(parts,{type:rec.data.fileType||'application/octet-stream'});
  return DFILES[rec.id]={url:URL.createObjectURL(blob),name:rec.data.fileName||rec.id,blob:blob};
}
/** 화면 아래 진행 표시 */
function dProg(t){let b=document.getElementById('dprog');if(!b){b=el('div','dprog');b.id='dprog';b.setAttribute('role','status');document.body.append(b)}
  if(t==null){b.remove();return}b.textContent=t}
/** 원본 열기(PDF·이미지는 새 탭) 또는 내려받기 */
async function dOpen(rec,save){
  if(dP().external&&dOrigKind(rec)!=='drawing'){setSave('외부 사용자는 도면 파일만 내려받을 수 있습니다.',true);return}   // T013(K31): 외부 내려받기는 도면만 (d_dl 호출 없음)
  if(!dHasFile(rec)){if(rec.data.sourceUrl){const pm=dPastMsg(rec);   // T005 fix1 (V1R1-08): 원본 링크만 있는 지난 도면도 열기 전에 창 안 경고 (최종본 안내)
      if(pm&&!await uiAsk(pm+'\n시공에 쓰지 마세요. 그래도 원본 링크를 열까요?',{title:'지난 도면',ok:'열기'}))return;
      window.open(rec.data.sourceUrl,'_blank','noopener');return}
    throw new Error(dLegacy(rec)?'이전 앱의 원본 파일이 아직 이관되지 않았습니다. 설계파트가 파일을 연결해야 합니다.':'연결된 원본 파일이 없습니다.')}
  // T005 DM-00: 지난 도면 PDF 는 첫 장에 "지난 도면 : 시공 사용 금지" 를 찍어 열고 받는다. PDF 가 아닌 지난 도면은 받기 전에 경고 (확인 창)
  const past=dPastMsg(rec),pdf=dIsPdf(rec);
  if(past&&!pdf&&(save||!dViewable(rec))&&!await uiAsk(past+'\n시공에 쓰지 마세요. 그래도 내려받을까요?',{title:'지난 도면',ok:'내려받기'}))return;
  const w=!save&&dViewable(rec)?window.open('','_blank'):null;
  if(w)w.document.write('<p style="font:16px sans-serif;padding:24px">원본을 불러오는 중입니다.</p>');
  const nm=rec.data.fileName||rec.data.title||'';dProg(nm+' 받는 중 0%'+(rec.data.size?' · '+dSize(rec.data.size):''));
  try{const f=await dFetchFile(rec,p=>{const t=nm+' 받는 중 '+Math.round(p*100)+'%'+(rec.data.size?' · '+dSize(rec.data.size):'');dProg(t);setSave(t)});dProg(null);
    let url=f.url,name=f.name;
    if(past&&pdf){dProg('지난 도면 표시를 찍는 중');
      try{const b=await dStampPast(f.blob);url=URL.createObjectURL(b);name='지난도면_'+f.name;setTimeout(()=>URL.revokeObjectURL(url),60000);dProg(null)}
      catch(e){dProg(null);if(!await uiAsk('지난 도면 표시를 찍지 못했습니다 ('+e.message+').\n'+past+'\n표시 없이 원본을 열거나 받을까요? 시공에 쓰지 마세요.',{title:'지난 도면',ok:'표시 없이 받기'})){if(w)w.close();setSave('받기를 취소했습니다.');return}}}
    setSave(past?'지난 도면입니다. 시공에 쓰지 마세요.':'원본을 불러왔습니다.',!!past);
    if(w)w.location.href=url;else{const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove()}}
  catch(e){dProg(null);if(w)w.close();setSave(e.message,true);throw e}
}
function dFileCell(r){
  if(dIsBundle(r))return el('small','',esc('도서 묶음 · 파일 '+r.data.files.length+'개 · '+dSize(r.data.files.reduce((a,f)=>a+(f.size||0),0))));
  if(dHasFile(r))return el('small','',esc((r.data.fileName||'원본 파일')+' · '+dSize(r.data.size)));
  if(dLegacy(r))return el('small','warn','원본 파일 이관 필요');
  if(r.data.sourceUrl)return el('small','','외부 원본 링크');
  return el('small','warn','파일 미연결');
}
const dDrawLabel=id=>{const r=dRec(id);return r?dDrawOpt(r):''};   // T005: 도면 이름 · 표시 조각 글 (번호 · 차수 (Rev) · 최종 여부 · 상태)
/** T005 fix4 (V1R4-02): 목록 칸의 도면 = 공통 조각 (dDrawTag). 기록을 못 찾으면 none (지금 글), 도면이 아닌 기록이면 dDrawOpt 글 그대로. CSV · 검색 글은 dDrawLabel 그대로 */
const dDrawCell=(id,none)=>{const r=id?dRec(id):null;if(!r)return none;if(r.kind!=='drawing')return dDrawOpt(r)||none;const w=el('div');w.append(dDrawTag(r,{title:true}));return w};

/* ---------- T005 DM-00 · DM-07-A·B : 최종도면 (저장하지 않고 화면에서 계산) ----------
 * 묶는 열쇠 = 현장 + 공종 + 도면번호 (앞뒤 공백 제거, 대소문자 무시, 단계 무시. T007 : DECISIONS 26.12.07 07:55 Q1). 도면번호가 빈 기록은 최종 판정 밖 "번호 입력 필요" 목록 (noNumberList).
 * T007 (Q3): 접수 확인 대기 (intake '확인 대기') 도면도 최종 판정 밖 (waitList). 칸 없는 옛 기록 = '확인'.
 * 순서 = 접수일 (receivedDate, 없으면 date), 같으면 등록 시각 (created). 차수 (revSeq) 는 이 순서로 보여 주기만 한다.
 * 최종본 = asOf 이전 접수분 중 가장 늦은 차수. 묶음 안에 finalOverride 가 있으면 at 이 가장 늦은 것. 최종본의 sheetState 가 '삭제됨' 이면 묶음은 최종 세트에서 빠진다.
 * dFinalCalc 는 기록 배열만 보는 순수 계산 (node 단위 시험이 그대로 부름), dFinalSet 은 현장 도면을 넣는 얇은 겉 함수 (같은 기록이면 다시 계산하지 않음). */
const D_DOC_ST=['검토용','승인본','시공용','준공도'],D_SITE_OK=['시공용','준공도'];
const D_PAST_STAMP='지난 도면 : 시공 사용 금지';
const dRecvDate=d=>{const r=String((d&&d.receivedDate)||'').trim();return (r||String((d&&d.date)||'').trim()).slice(0,10)};
const dDrawNo=d=>String((d&&d.number)||'').trim();
const D_INTAKE_WAIT='확인 대기',D_INTAKE_OK='확인';
/** T007 (Q3): 접수 확인 상태. 칸 없는 옛 기록 · 모르는 값 = '확인' (서버 dIntake_ 와 같음) */
const dWaiting=d=>!!d&&d.intake===D_INTAKE_WAIT;
/** T007 (Q1): 묶는 열쇠 = 현장 + 공종 + 도면번호 (앞뒤 공백 제거 · 대소문자 무시, 단계 무시). 번호가 비면 '' (번호 입력 필요) */
const dDrawKey=(project,d)=>{const no=dDrawNo(d);return no?String(project)+'|'+String((d&&d.discipline)||'').trim()+'|'+no.toLowerCase():''};
/** T007: 최종 판정 밖 표시 글 (번호 입력 필요 · 접수 확인 대기). 판정 안이면 '' */
const dOutText=d=>dWaiting(d)?'접수 확인 대기':!dDrawNo(d)?'번호 입력 필요':'';
const dSiteIssued=d=>!!d&&(d.siteIssued===true||['예','Y','y','true','배포'].indexOf(String(d.siteIssued==null?'':d.siteIssued).trim())>=0);
const dIsoDayOk=s=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const m=s.split('-').map(Number),t=new Date(Date.UTC(m[0],m[1]-1,m[2]));return t.getUTCFullYear()===m[0]&&t.getUTCMonth()+1===m[1]&&t.getUTCDate()===m[2]};
/** T013(K01 나): ISO 시각 오프셋(+07:00/Z) 안전 비교 (오프셋 없는 ISO 는 앱 기준 UTC+7 고정, 동일 epoch -> 0) */
const dIsoMs=s=>{const v=String(s||'').trim();if(!v||!dIsoDayOk(v.slice(0,10)))return NaN;
  if(/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(v))return Date.parse(v.replace(' ','T')+'+07:00');
  if(/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(?:[Zz]|[+-]\d{2}:?\d{2})$/.test(v))return Date.parse(v.replace(' ','T').replace(/([+-]\d{2})(\d{2})$/,'$1:$2'));
  return NaN};
const dFoOk=d=>{if(!d||!d.finalOverride||typeof d.finalOverride!=='object'||Array.isArray(d.finalOverride))return false;const at=String(d.finalOverride.at||'').trim();return !!at&&(!isNaN(dIsoMs(at))||dIsoDayOk(at))};
const dFoAt=r=>String(r.data.finalOverride.at||'');
const dTimeCmp=(a,b)=>{const sa=String(a||'').trim(),sb=String(b||'').trim();const ma=dIsoMs(sa),mb=dIsoMs(sb);if(!isNaN(ma)&&!isNaN(mb))return ma<mb?-1:ma>mb?1:0;return sa<sb?-1:sa>sb?1:0};
/** T005 fix1 (V1R1-10): 시각 (ISO, UTC) → 현지 날짜 'YYYY-MM-DD'. 날짜만 있는 값 · 못 읽는 값은 앞 10자 그대로
 * fix2 (V1R2-04): 브라우저 시간대가 아니라 앱 "오늘" (index.html NOW · dToday) 과 같은 UTC+7 고정으로 자른다 (한국 · 베트남 브라우저 결과 같음) */
const dLocalDay=iso=>{const s=String(iso||'').trim();if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;const ms=dIsoMs(s);if(!isNaN(ms))return new Date(ms+7*36e5).toISOString().slice(0,10);const t=new Date(s);if(!s||isNaN(t))return s.slice(0,10);
  return new Date(t.getTime()+7*36e5).toISOString().slice(0,10)};
/** T013(K01 나 · R1 V1R1A-01): r 이 직접 지정 f 이후 새로 접수된 차수인가 (created > fa && rd >= fd, 옛 차수 뒤늦은 등록 유지 · 지정 전 기존 미래 rd 보존) */
const dFoAfter=(r,f)=>{const fa=dFoAt(f),fd=dLocalDay(fa),rd=dRecvDate(r.data),cr=String(r.created||'').trim();
  if(!fa)return false;
  if(cr){if(dTimeCmp(cr,fa)<=0)return false;return rd&&fd?rd>=fd:true}
  return !!(rd&&fd&&rd>fd)};
function dFinalCalc(recs,asOf){
  asOf=String(asOf||'').trim().slice(0,10);
  const G=new Map(),out={asOf:asOf,groups:[],finals:[],info:{},noNumber:0,noNumberList:[],waitList:[],outside:{},deleted:0,past:0,later:0,byState:{},siteWarn:[],lastDate:'',lastFinals:[]};
  (recs||[]).forEach(r=>{if(!r||r.kind!=='drawing'||!r.data)return;
    const rd=dRecvDate(r.data);
    if(asOf&&(!rd||rd>asOf)){out.later++;return}   // 이 날짜 뒤 (또는 접수일 없음) 접수분은 이 날짜 기준 세트에 없다
    if(dWaiting(r.data)){out.waitList.push(r);out.outside[r.id]='wait';return}   // T007 (Q3): 접수 확인 전에는 최종 판정에 넣지 않는다
    const no=dDrawNo(r.data),key=dDrawKey(r.project,r.data);
    if(!key){out.noNumberList.push(r);out.outside[r.id]='nonum';out.noNumber++;return}   // T007 (Q1): 번호 없는 도면은 묶지 않고 "번호 입력 필요" 목록 (최종 요약 숫자 밖)
    let g=G.get(key);if(!g){g={key:key,number:no,noNumber:false,list:[]};G.set(key,g)}g.list.push(r)});
  const cmp=(a,b)=>{const x=dRecvDate(a.data),y=dRecvDate(b.data);if(x!==y)return x<y?-1:1;const c=dTimeCmp(a.created,b.created);if(c)return c;return a.id<b.id?-1:a.id>b.id?1:0};
  G.forEach(g=>{g.list.sort(cmp);const n=g.list.length;g.last=g.list[n-1];
    const lastDel=String(g.last.data.sheetState||'').trim()==='삭제됨';
    const fo=g.list.filter(r=>dFoOk(r.data)&&(!asOf||dLocalDay(dFoAt(r))<=asOf));   // 지정 시각은 현지 날짜(UTC+7)로 asOf 와 비교
    const bestFo=fo.length?fo.reduce((a,b)=>dTimeCmp(dFoAt(b),dFoAt(a))>=0?b:a):null;
    const foExpired=!!bestFo&&g.list.some(r=>r!==bestFo&&dFoAfter(r,bestFo));   // T013(K01 나): 지정 뒤 접수된 차수가 있으면 만료 -> 자동 판정 복귀
    if(lastDel){
      g.override=null;g.expiredOverride=bestFo;g.stale=foExpired;g.final=g.last;g.deleted=true;   // T013(K01 나): 가장 늦은 차수가 '삭제됨'이면 지정과 무관하게 최종 세트 제외
    }else if(bestFo&&!foExpired){
      g.override=bestFo;g.expiredOverride=null;g.stale=false;g.final=bestFo;
      g.deleted=String(bestFo.data.sheetState||'').trim()==='삭제됨';
    }else{
      g.override=null;g.expiredOverride=bestFo;g.stale=foExpired;g.final=g.last;g.deleted=false;
    }
    g.lastDeleted=lastDel;
    const fi=g.list.indexOf(g.final);g.prev=fi>0?g.list[fi-1]:null;g.seq=fi+1;
    g.date=dRecvDate(g.final.data);
    g.list.forEach((r,i)=>{const st=r===g.final?(g.deleted?'deleted':'final'):'past';out.info[r.id]={seq:i+1,total:n,st:st,isFinal:st==='final',g:g};if(st==='past')out.past++});
    if(g.deleted){out.deleted++;return}
    out.finals.push(g.final);
    const ds=String(g.final.data.docState||'').trim()||'상태 미지정';out.byState[ds]=(out.byState[ds]||0)+1;
    if(dSiteIssued(g.final.data)&&D_SITE_OK.indexOf(String(g.final.data.docState||'').trim())<0)out.siteWarn.push(g.final);
    if(g.date>out.lastDate)out.lastDate=g.date});
  out.groups=[...G.values()];
  out.lastFinals=out.lastDate?out.finals.filter(r=>dRecvDate(r.data)===out.lastDate):[];
  return out;
}
const D_FS={};
/* T005 fix1 (V1R1-05): 한 번 그리는 동안 (같은 동기 실행) 은 서명 (O(n)) 을 다시 만들지 않는다. 기록 배열 · 길이가 같을 때만 쓰고, 다음 작업 (microtask) 에서 비운다.
   기록을 고친 곳 (저장 · 직접 바꾸기) 은 dFinalReset() 으로 바로 비운다 */
let D_FS_T=null;
const dFinalReset=()=>{D_FS_T=null;Object.keys(D_FS).forEach(k=>{delete D_FS[k]})};
function dFinalSet(site,asOf){
  const recs=DS.recs,n=(recs||[]).length,k0=site+'|'+(asOf||'');
  if(D_FS_T&&D_FS_T.recs===recs&&D_FS_T.n===n&&D_FS_T.m.has(k0))return D_FS_T.m.get(k0);
  if(!D_FS_T||D_FS_T.recs!==recs||D_FS_T.n!==n){const t=D_FS_T={recs:recs,n:n,m:new Map()};Promise.resolve().then(()=>{if(D_FS_T===t)D_FS_T=null})}
  const v=dFinalSet0(site,asOf);D_FS_T.m.set(k0,v);return v;
}
function dFinalSet0(site,asOf){
  const L=dBy(site,'drawing'),sig=L.length+'|'+L.map(r=>{const d=r.data||{};return r.id+'@'+(r.updated||'')+'@'+(r.created||'')+'@'+(d.discipline||'')+'@'+(d.number||'')+'@'+(d.intake||'')+'@'+dRecvDate(d)+'@'+(d.docState||'')+'@'+(d.sheetState||'')+'@'+(d.siteIssued||'')+'@'+(d.finalOverride?JSON.stringify(d.finalOverride):'')}).join(','),k=site+'|'+(asOf||'');
  const c=D_FS[k];if(c&&c.sig===sig&&c.recs===DS.recs)return c.v;
  const v=dFinalCalc(L,asOf);D_FS[k]={sig:sig,recs:DS.recs,v:v};return v;
}
/** 도면 (또는 묶음 안 파일) 의 최종 여부 : {seq, total, st: final · past · deleted, g (묶음)} */
function dDrawInfo(rec,asOf){if(!rec)return null;const id=rec._rid||String(rec.id||'').split('#')[0];const r=dRec(id)||rec;if(r.kind!=='drawing')return null;
  const i=dFinalSet(r.project,asOf).info[r.id];return i?Object.assign({rec:r},i):null}
const dRevText=d=>{const v=String((d&&d.revision)||'').trim()||'-';return /^rev/i.test(v)?v:'Rev.'+v};
const D_ST_KO={final:'최종',past:'지난 도면',deleted:'삭제됨'};
/** 표시 글 (고르기 상자 · CSV · 이름) : "A201 · 3차 (Rev.B) · 최종 · 검토용" */
function dDrawText(rec,info){const d=rec.data||{};const i=info||dDrawInfo(rec);
  return [dDrawNo(d)||'번호 없음',(i?i.seq+'차 ':'')+'('+dRevText(d)+')',i?D_ST_KO[i.st]:dOutText(d),String(d.docState||'').trim()||'상태 미지정'].filter(Boolean).join(' · ')}
const dDrawOpt=(rec,info)=>(rec.data.title||rec.id)+' · '+dDrawText(rec,info);
/** 표시 조각 (목록 · 비교 · 창): 초록 '최종' / 회색 '지난 도면' + 흐린 글씨, 상태는 옆에 따로 */
function dDrawTag(rec,opt){opt=opt||{};const d=rec.data||{};const i=opt.info||dDrawInfo(rec,opt.asOf);
  const w=el('span','ddraw'+(i&&i.st!=='final'?' dpast':''));
  if(opt.title)w.append(el('span','ddt',esc(d.title||rec.id)),document.createTextNode(' · '));
  w.append(el('b','',esc(dDrawNo(d)||'번호 없음')),document.createTextNode(' · '+(i?i.seq+'차 ':'')+'('+dRevText(d)+') · '));
  dDrawBadges(rec,i).forEach(n=>w.append(n));
  return w}
/** 배지 묶음 (dDrawTag 와 도면 목록이 같이 씀) : [최종 · 지난 도면 · 삭제됨] [상태] [현장 배포] */
function dDrawBadges(rec,i){const d=rec.data||{},out=[];if(i)out.push(dTag(D_ST_KO[i.st],i.st==='final'?'ok dfin':'dpastb'));
  else if(dOutText(d))out.push(dTag(dOutText(d),'warn '+(dWaiting(d)?'dwait':'dnonum')));   // T007: 최종 판정 밖 (접수 확인 대기 · 번호 입력 필요)
  const ds=String(d.docState||'').trim(),ok=D_SITE_OK.indexOf(ds)>=0;out.push(dTag(ds||'상태 미지정',ds?(ok?'chk':''):'na'));
  if(dSiteIssued(d))out.push(dTag(ok?'현장 배포':'시공용 아님 · 현장 배포됨',ok?'':'warn'));
  return out}
/** 최종본 요약 글 : "3차 (Rev.B, 2026-05-01)" */
const dFinalBrief=r=>{const i=dDrawInfo(r);return (i?i.seq+'차 ':'')+'('+dRevText(r.data)+', '+(dRecvDate(r.data)||'날짜 없음')+')'};
/** 지난 도면 · 삭제된 도면이면 빨간 띠 (최종본 [열기]). 최종본이면 null */
function dPastBand(rec,open){const i=dDrawInfo(rec);if(!i||i.st==='final')return null;const g=i.g;
  const b=el('div','dpastban');b.setAttribute('role','alert');
  if(g.deleted){b.append(el('b','',esc(i.st==='deleted'?'최종도면이 아닙니다. 이 시트는 삭제됨으로 등록되어 최종 세트에서 빠졌습니다.':'최종도면이 아닙니다. 이 도면번호는 '+g.seq+'차에서 삭제됨으로 등록되어 최종 세트에서 빠졌습니다.')));
    if(i.st!=='deleted'&&open)b.append(dBtn('삭제 차수 열기','',()=>open(g.final)));return b}
  b.append(el('b','',esc('최종도면이 아닙니다. 최종본 : '+dFinalBrief(g.final))));if(open)b.append(dBtn('열기','',()=>open(g.final),'최종본 열기'));return b}
const dPastMsg=rec=>{const i=dDrawInfo(rec);if(!i||i.st==='final')return '';return i.g.deleted?'최종도면이 아닙니다. 이 도면번호는 삭제됨입니다.':'최종도면이 아닙니다. 최종본 : '+dFinalBrief(i.g.final)};
const dFoText=fo=>{const ext=!!dP().external;return '직접 바꿈 : '+[!ext&&fo.reason?'사유 '+fo.reason:'',!ext&&fo.by||'',fo.at?dTime(fo.at):''].filter(Boolean).join(' · ')};
/** 도면 고르기 순서 : 최종본 → 지난 도면 → 삭제됨, 같으면 공종 · 번호 · 최근 접수 */
function dPickRank(r){const i=dDrawInfo(r);return !i?(dOutText(r.data)?3:1):i.st==='final'?0:i.st==='past'?1:2}
const D_PICK_GRP=['최종본','지난 도면','삭제됨','번호 입력 필요 · 접수 확인 대기'];   // T007: 고르기 상자 묶음 (넷째 = 최종 판정 밖)
/** T005 fix1 (V1R1-05): 고르기 상자 · 비교 탭 · 체크 목록 정렬. dFinalSet 을 한 번 부르고 기록별 순위 · 접수일 · 표시 글을 Map 으로 미리 만든 뒤 정렬 (비교 함수 안에서 계산하지 않음).
 * 돌려주는 것 : {list (최종본 → 지난 도면 → 삭제됨, 같으면 최근 접수 먼저), rank(r), text(r) (= dDrawOpt)} */
function dPickSort(L,site){const fs=dFinalSet(site),K=new Map();
  L.forEach(r=>{const i=fs.info[r.id];K.set(r,{k:!i?(fs.outside[r.id]?3:1):i.st==='final'?0:i.st==='past'?1:2,d:dRecvDate(r.data),t:dDrawOpt(r,i?Object.assign({rec:r},i):null)})});
  const list=L.slice().sort((a,b)=>{const x=K.get(a),y=K.get(b);return x.k-y.k||(y.d<x.d?-1:y.d>x.d?1:0)});
  return {list:list,rank:r=>(K.get(r)||{k:1}).k,past:r=>{const k=(K.get(r)||{k:1}).k;return k===1||k===2},text:r=>(K.get(r)||{t:dDrawOpt(r)}).t}}   // T007: past = 지난 도면 · 삭제됨 (흐린 글씨). 번호 입력 필요 · 접수 확인 대기 (k 3) 는 지난 도면이 아님
/** 지난 도면을 골랐을 때 창 안 띠로 확인 (confirm 쓰지 않음). keep() = 그대로, use(final) = 최종본으로, undo() = 고르기 전으로 */
function dPastAsk(ctl,rec,act,pre){const i=dDrawInfo(rec);if(!ctl||!i||i.st==='final')return false;
  const f=i.g.deleted?null:i.g.final,list=[{text:'그대로 쓰기',onClick:()=>{ctl.hideBand();act.keep&&act.keep()}}];
  const fu=dPastCanUse(rec,act);   // T005 fix2 (V1R2-02): 최종본이 이 칸에서 고를 수 없으면 [최종본으로 바꾸기] 를 보이지 않는다
  if(fu)list.push({text:'최종본으로 바꾸기',cls:'primary',onClick:()=>{ctl.hideBand();act.use(f)}});
  list.push({text:'선택 취소',onClick:()=>{ctl.hideBand();act.undo&&act.undo()}});
  const pm=dPastMsg(rec);   // T005 fix3 (V1R3-02): 앞 문장이 '.' 으로 끝나면 (삭제됨 분기) 마침표를 다시 붙이지 않는다
  ctl.showBand((pre||'')+'지난 도면입니다 ('+dDrawOpt(rec)+'). '+pm+(/\.$/.test(pm)?' ':'. ')+(f&&act.use&&!fu?'최종본은 이 칸에서 고를 수 없습니다. ':'')+'그대로 쓸까요?','warn',list);return true}
/** T005 fix2 (V1R2-02): 띠에 [최종본으로 바꾸기] 를 보일 수 있나 (최종본이 있고, 칸이 그 최종본을 고를 수 있음) */
function dPastCanUse(rec,act){const i=dDrawInfo(rec);const f=i&&!i.g.deleted?i.g.final:null;return !!(f&&act&&act.use&&(!act.canUse||act.canUse(f)))}
/** 지난 도면 PDF 첫 장 위쪽에 "지난 도면 : 시공 사용 금지" 를 찍는다. pdf-lib 기본 글꼴은 한글이 안 되어 canvas 로 그린 PNG 를 넣는다 (기존 pdf-lib 그대로) */
async function dStampPast(blob){
  const L=await dPdfLib();const doc=await L.PDFDocument.load(await blob.arrayBuffer(),{ignoreEncryption:true,updateMetadata:false});
  if(!doc.getPageCount())throw new Error('쪽이 없는 PDF입니다.');
  // T005 fix1 (V1R1-12): 보이는 영역 = CropBox (없으면 MediaBox), 첫 장 회전 (/Rotate) 을 반영해 화면에서 보이는 위쪽에 찍는다
  const pg=doc.getPage(0),mb=pg.getCropBox?pg.getCropBox():pg.getMediaBox?pg.getMediaBox():Object.assign({x:0,y:0},pg.getSize());
  const rot=((Math.round(((pg.getRotation&&pg.getRotation().angle)||0)/90)*90)%360+360)%360,side=rot===90||rot===270;
  const cv=document.createElement('canvas'),fs=64,x=cv.getContext('2d');x.font='bold '+fs+'px sans-serif';
  cv.width=Math.ceil(x.measureText(D_PAST_STAMP).width)+fs;cv.height=Math.round(fs*1.7);
  x.fillStyle='rgba(255,255,255,0.88)';x.fillRect(0,0,cv.width,cv.height);x.strokeStyle='#b3261e';x.lineWidth=6;x.strokeRect(3,3,cv.width-6,cv.height-6);
  x.fillStyle='#b3261e';x.font='bold '+fs+'px sans-serif';x.textBaseline='middle';x.fillText(D_PAST_STAMP,fs/2,cv.height/2);
  const png=await doc.embedPng(cv.toDataURL('image/png'));
  const vw=side?mb.height:mb.width,vh=side?mb.width:mb.height;   // 보이는 쪽의 가로 · 세로
  const w=Math.min(vw*0.6,png.width),h=w*png.height/png.width,m=Math.min(24,vh*0.03);
  // 그림의 왼쪽 아래 기준점과 회전 (pdf-lib 은 반시계). 회전 r 로 보이는 위쪽 = 0: y 큰 쪽 · 90: x 작은 쪽 · 180: y 작은 쪽 · 270: x 큰 쪽
  const at=rot===90?{x:mb.x+m+h,y:mb.y+(mb.height-w)/2}:rot===180?{x:mb.x+(mb.width+w)/2,y:mb.y+m+h}:rot===270?{x:mb.x+mb.width-m-h,y:mb.y+(mb.height+w)/2}:{x:mb.x+(mb.width-w)/2,y:mb.y+mb.height-h-m};
  pg.drawImage(png,Object.assign(at,{width:w,height:h},rot&&L.degrees?{rotate:L.degrees(rot)}:{}));
  return new Blob([await doc.save()],{type:'application/pdf'});
}
const dIsPdf=r=>/pdf/.test(r.data.fileType||'')||/\.pdf$/i.test(r.data.fileName||'');
/** 설계파트 (관리자 · 설계파트 = dStaff) 만 : 이 차수를 최종본으로 직접 바꾸기. 사유 필수(최대 500자), 누가 · 언제 · 왜는 finalOverride 에 (서버가 by · at 을 다시 찍음) */
async function dFinalOverride(rec,site,onStale,onErr){
  if(!dStaff()||!rec||DS.overriding||DS.deleting)return false;
  if(rec._optTemp){setSave('방금 추가한 도면을 저장 중입니다. 완료된 뒤 진행해 주세요.');return false}
  const i=dDrawInfo(rec);if(!i)return false;
  if(i.g&&i.g.lastDeleted){setSave('가장 늦은 차수가 삭제됨이어서 최종본으로 직접 바꿀 수 없습니다.',true);return false}
  let msg='이 차수를 최종본으로 직접 지정합니다.\n'+dDrawOpt(rec)+'\n지금 최종본 : '+(i.g.deleted?'없음 (삭제됨)':dDrawOpt(i.g.final))+'\n\n철회 · 잘못 접수일 때만 씁니다. 새 차수가 접수되면 자동 판정으로 돌아갑니다. 누가 · 언제 · 왜가 이력에 남습니다.',reason='';
  for(;;){const v=await uiAsk(msg,{title:'최종본 직접 지정',ok:'지정',input:{label:'사유 (필수)',placeholder:'예: 3차는 설계사가 철회함',value:reason}});
    if(v==null||v===false)return false;reason=String(v).trim();
    if(!reason){if(msg.indexOf('사유를 적어야')<0)msg='사유를 적어야 바꿀 수 있습니다.\n\n'+msg;continue}
    if(reason.length>500){if(msg.indexOf('500자까지')<0)msg='최종본 지정 사유는 500자까지 입력할 수 있습니다.\n\n'+msg;continue}
    break}
  if(DS.overriding||DS.deleting)return false;const cur=dRec(rec.id);if(!cur)return false;
  const t0=performance.now(),P=dP(),nd=Object.assign({},cur.data,{finalOverride:{reason:reason,by:P.name||'',at:new Date().toISOString()}});
  const cp='최종본 직접 바꾸기 : '+dDrawOpt(cur)+'\n사유 : '+reason;
  const okQ=dOptEnqueue({
    id:cur.id,isNew:false,site:site,kind:'drawing',record:dRecBody(cur,cur.id,site,'drawing',nd),prevRec:cur,copyText:cp,
    modalRecId:typeof onErr==='function'?rec.id:'',
    onModalBatchRollback:typeof onErr==='function'?items=>{
      const hasSt=items.some(x=>isStale(x.err));
      const allCp=items.map(x=>x.it.copyText||'').filter(Boolean).join('\n\n')||cp;
      if(hasSt&&typeof onStale==='function'){onStale(items.find(x=>isStale(x.err)).err,allCp);return}
      const em='최종본을 바꾸지 못했습니다 ('+items.length+'건): '+dErrMsg(items[0].err);setSave(em,true);onErr(em,allCp);
    }:null,
    onStaleBlocked:e=>{if(typeof onStale==='function')onStale(e,cp);else dStaleTop(e,cp)},
    onCommit:saved=>{const ni=dDrawInfo(saved);
      if(ni&&ni.g&&ni.g.override&&ni.g.override.id===saved.id)return ni.st==='final'?'최종본을 바꿨습니다: '+dDrawOpt(saved):'직접 지정을 저장했습니다 (삭제됨 시트여서 최종 세트에서 빠집니다): '+dDrawOpt(saved);
      return '직접 지정을 저장했으나 현재 최종본으로 적용되지 않았습니다: '+dDrawOpt(saved)},
    onRollback:e=>{if(isStale(e)){if(typeof onStale==='function')onStale(e,cp);else dStaleTop(e,cp);return}
      const em='최종본을 바꾸지 못했습니다: '+dErrMsg(e);setSave(em,true);
      if(typeof onErr==='function')onErr(em,cp);
      else topBand(em,[{text:'사유 복사',onClick:()=>copyText(cp,'사유를 복사했습니다.')}],[cp],'design')}
  });
  if(!okQ)return false;
  const uiMs=Math.round(performance.now()-t0);const qi=D_SAVE_Q.find(q=>q.id===cur.id);if(qi)qi.uiMs=uiMs;
  setSave('최종본 직접 바꾸기 저장 중');
  return true;
}
/** T013(K01 나 · K08) : 최종본 직접 지정 풀기 (관리자 · 설계파트만, 사유 필수 · 최대 500자).
 *  서버 Design.gs D_DRW_EDIT (12칸) 계약상 delete nd.finalOverride 로 해제한다 (해제 사유 별도 칸 미전송).
 *  이미 만료된 과거 이력 지정은 보존(asOf 정합)하고, 현재 미만료(부활 가능한) 중첩 지정만 오래된 순으로 해제한다. */
async function dFinalUnoverride(rec,site,onStale,onErr){
  if(!dStaff()||!rec||DS.overriding||DS.deleting)return false;
  if(rec._optTemp){setSave('방금 추가한 도면을 저장 중입니다. 완료된 뒤 진행해 주세요.');return false}
  const i=dDrawInfo(rec);if(!i||!i.g||!i.g.override)return false;
  const active=i.g.override,targets=i.g.list.filter(r=>dFoOk(r.data)&&!i.g.list.some(o=>o!==r&&dFoAfter(o,r))).sort((a,b)=>dTimeCmp(dFoAt(a),dFoAt(b)));
  if(!targets.length)return false;
  const autoFin=i.g.last,autoDel=String(autoFin.data.sheetState||'').trim()==='삭제됨';
  let msg='최종본 직접 지정을 풀고 자동 판정으로 돌아갑니다.\n현재 직접 지정 : '+dDrawOpt(active)+'\n해제 뒤 최종본 : '+(autoDel?'없음 (삭제됨)':dDrawOpt(autoFin))
    +(targets.length>1?'\n\n같은 도면번호의 이전 직접 지정 '+(targets.length-1)+'건도 함께 해제해 자동 판정으로 돌아갑니다.':'')
    +'\n\n해제 사유를 입력해 주세요 (필수, 최대 500자 · 변경 이력에 기록됩니다).',reason='';
  for(;;){const v=await uiAsk(msg,{title:'직접 지정 풀기',ok:'지정 풀기',input:{label:'해제 사유 (필수)',placeholder:'예: 최신 차수 확인 완료',value:reason}});
    if(v==null||v===false)return false;reason=String(v).trim();
    if(!reason){if(msg.indexOf('해제 사유를 적어야')<0)msg='해제 사유를 적어야 풀 수 있습니다.\n\n'+msg;continue}
    if(reason.length>500){if(msg.indexOf('500자까지')<0)msg='해제 사유는 500자까지 입력할 수 있습니다.\n\n'+msg;continue}
    break}
  if(DS.overriding||DS.deleting)return false;
  const t0=performance.now(),batchSt={ok:0};let queued=0;
  // T010 V1R1-17: 다건 중 하나라도 이미 D_STALE 거절 상태면 1건도 넣지 않고 즉시 차단 (부분 해제로 과거 지정 부활 방지)
  for(let t=0;t<targets.length;t++){
    const cur=dRec(targets[t].id);if(!cur||!dFoOk(cur.data))continue;
    const nd0=Object.assign({},cur.data);delete nd0.finalOverride;
    const sk0=dStaleKey(dRecBody(cur,cur.id,site,'drawing',nd0));
    if(sk0&&D_STALE[sk0]){
      const err0=dStaleErr(D_STALE[sk0]);
      const cp0='직접 바꾸기 풀기 : '+dDrawOpt(cur)+'\n해제 사유 : '+reason;
      if(typeof onStale==='function')onStale(err0,cp0);else dStaleTop(err0,cp0);
      return false;
    }
  }
  let staleHit=false;
  for(let t=0;t<targets.length;t++){
    const cur=dRec(targets[t].id);if(!cur||!dFoOk(cur.data))continue;
    const nd=Object.assign({},cur.data);delete nd.finalOverride;
    const cp='직접 지정 풀기 : '+dDrawOpt(cur)+'\n해제 사유 : '+reason;
    const recPay=Object.assign(dRecBody(cur,cur.id,site,'drawing',nd),{unoverrideReason:reason});
    const okQ=dOptEnqueue({
      id:cur.id,isNew:false,site:site,kind:'drawing',record:recPay,prevRec:cur,copyText:cp,
      modalRecId:typeof onErr==='function'?rec.id:'',
      onModalBatchRollback:typeof onErr==='function'?items=>{
        const hasSt=items.some(x=>isStale(x.err));
        const allCp=items.map(x=>x.it.copyText||'').filter(Boolean).join('\n\n')||cp;
        if(hasSt&&typeof onStale==='function'){onStale(items.find(x=>isStale(x.err)).err,allCp);return}
        const em='직접 바꾸기를 풀지 못했습니다 ('+items.length+'건): '+dErrMsg(items[0].err)+(batchSt.ok?' ('+batchSt.ok+'건은 이미 해제됨)':'');setSave(em,true);onErr(em,allCp);
      }:null,
      onStaleBlocked:e=>{staleHit=true;if(typeof onStale==='function')onStale(e,cp);else dStaleTop(e,cp)},
      onCommit:()=>{batchSt.ok++;return '직접 지정을 풀고 자동 판정으로 돌아갔습니다 ('+batchSt.ok+'건 해제 · 사유 확인됨).'},
      onRollback:e=>{if(isStale(e)){if(typeof onStale==='function')onStale(e,cp);else dStaleTop(e,cp);return}
        const em='직접 바꾸기를 풀지 못했습니다: '+dErrMsg(e)+(batchSt.ok?' ('+batchSt.ok+'건은 이미 해제됨)':'');setSave(em,true);
        if(typeof onErr==='function')onErr(em,cp);
        else topBand(em,[{text:'사유 복사',onClick:()=>copyText(cp,'해제 사유를 복사했습니다.')}],[cp],'design')}
    });
    if(okQ)queued++;
  }
  if(!queued){if(staleHit)return false;setSave('직접 지정이 이미 해제되어 있습니다.');return true}
  const uiMs=Math.round(performance.now()-t0);
  targets.forEach(tg=>{const qi=D_SAVE_Q.find(q=>q.id===tg.id);if(qi)qi.uiMs=uiMs});
  setSave('직접 바꾸기 풀기 저장 중 ('+queued+'건)');
  return true;
}
/** 최종본만 차례로 내려받기 (PDF 만, 묶음은 안의 PDF). 한 권으로 합치기는 DM-08-3 */
async function dFinalDownloadAll(fs){
  if(DS.dlAll)return;const items=[];let legacy=0;
  fs.finals.forEach(r=>{if(dIsBundle(r))r.data.files.forEach((f,k)=>{const fr=dFileRec(r,k);if(dIsPdf(fr))items.push(fr)});else if(dHasFile(r)&&dIsPdf(r))items.push(r);else if(dLegacy(r))legacy++});
  if(!items.length){await uiNote('내려받을 최종본 PDF가 없습니다.'+(legacy?'\n원본 파일 이관이 필요한 최종본 '+legacy+'건':''),{title:'최종본 내려받기'});return}
  if(!await uiAsk('최종본 PDF '+items.length+'개를 차례로 내려받습니다.'+(fs.asOf?'\n'+fs.asOf+' 기준 목록입니다. 지금 지난 도면인 것은 표시를 찍어 받습니다.':''),{title:'최종본 내려받기',ok:'내려받기'}))return;
  DS.dlAll=true;
  try{for(let k=0;k<items.length;k++){setSave('최종본 '+(k+1)+' / '+items.length+' 받는 중');try{await dOpen(items[k],true)}catch(e){setSave('최종본 받기를 멈췄습니다: '+e.message,true);return}await new Promise(z=>setTimeout(z,400))}
    setSave('최종본 '+items.length+'개를 받았습니다.')}
  finally{DS.dlAll=false}
}

/* ---------- 삭제 (설계파트, T013 K10: base 판 검사 · STALE/REV_REQUIRED 안내 · 중복 재삭제 차단) ---------- */
async function dDeleteMany(ids,done){
  if(!ids.length||DS.deleting||DS.overriding)return;   // T002-B203: 삭제 요청 중에 또 누르면 같은 삭제를 다시 보내지 않는다
  const names=ids.slice(0,5).map(id=>{const r=dRec(id);return '· '+(r?dRecName(r.kind,r.data)||id:id)}).join('\n');
  // T004: confirm 대신 창 (uiAsk). 답을 기다리는 동안 다른 삭제가 시작됐거나 기록이 이미 지워졌으면 그만큼 빼고 진행
  if(!await uiAsk(ids.length+'건을 삭제합니다.\n'+names+(ids.length>5?'\n외 '+(ids.length-5)+'건':'')+'\n\n삭제 이력은 남고, 앱이 올리거나 복사한 파일은 드라이브 휴지통으로 이동합니다(30일 안 복구 가능).\n다른 기록이 연결한 도면은 삭제되지 않습니다.',{ok:'삭제',danger:true}))return;
  if(DS.deleting||DS.overriding)return;
  if(ids.some(id=>dIsOptSaving(id)))await dOptFlushNow();
  ids=[...new Set(ids.map(id=>D_OPT_ID_MAP[id]||id))].filter(id=>{const r=dRec(id);return r&&!r._optTemp});
  if(!ids.length){setSave('삭제할 기록이 이미 취소되거나 사라졌습니다.');return}
  const delKey=id=>{const r=dRec(id);const u=r&&typeof r.updated==='string'&&r.updated?r.updated:'~norev';return id+'|'+u};
  const all={deleted:[],blocked:[],trashed:0},send=[];
  ids.forEach(id=>{const k=delKey(id),x=D_STALE[k];if(x)all.blocked.push(Object.assign({id:id,reason:x.message,code:x.code},x.resp||{}));else send.push(id)});
  // 15건씩 나눠 보내고 진행을 보여 준다
  let batchErr='',leftN=0;
  const tDel=performance.now(),myGen=typeof BRD_SESSION_GEN==='number'?BRD_SESSION_GEN:0;let delReqs=0;
  if(send.length){DS.deleting=true;dWinRefresh();
    let sentN=0;
    try{for(let i=0;i<send.length;i+=15){setSave('삭제 중 '+Math.min(send.length,i+15)+' / '+send.length);
        const chunk=send.slice(i,i+15),base={};
        chunk.forEach(id=>{const r=dRec(id);if(r&&typeof r.updated==='string'&&r.updated)base[id]=r.updated});
        delReqs++;
        const r=await api('d_delete',{ids:chunk,base:base},{flow:'응답 대기 작업 (도서 삭제)'});
        if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))||!Array.isArray(DS.recs)))return;
        sentN+=chunk.length;
        all.deleted.push(...(r.deleted||[]));
        (r.blocked||[]).forEach(b=>{all.blocked.push(b);if(b&&(b.code==='STALE'||b.code==='REV_REQUIRED')){const k=b.id+'|'+(base[b.id]||'~norev');D_STALE[k]={message:b.reason||'',code:b.code,resp:b}}});
        all.trashed+=(r.trashed||0)}}
    catch(e){if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;batchErr=dErrMsg(e);leftN=send.length-sentN;setSave(batchErr+(leftN?' (미처리 '+leftN+'건)':''),true)}
    finally{DS.deleting=false;dWinRefresh()}}
  if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))||!Array.isArray(DS.recs)))return;
  if(delReqs&&typeof perfFlow==='function'){const ms=Math.round(performance.now()-tDel);perfFlow('응답 대기 작업 (도서 삭제)',delReqs,ms,ms,'삭제 '+all.deleted.length+'건',ms)}
  const gone=new Set(all.deleted);DS.recs=DS.recs.filter(x=>!gone.has(x.id));if(all.deleted.length){dFinalReset();if(typeof brdCacheSaveDs==='function')brdCacheSaveDs()}
  gone.forEach(id=>{delete D_NUM_PEND[id]});const _dsb=$('staleband');if(_dsb&&!_dsb.hidden&&(gone.has(_dsb.dataset.numpend)||gone.has(_dsb.dataset.numfilled)))topBandHide();
  const staleBlk=all.blocked.filter(b=>b&&(b.code==='STALE'||b.code==='REV_REQUIRED'));
  const otherBlk=all.blocked.filter(b=>!(b&&(b.code==='STALE'||b.code==='REV_REQUIRED')));
  const fmtBlk=b=>{const x=dRec(b.id),nm=x?(dRecName(x.kind,x.data)||b.id)+' ('+b.id+')':b.id;
    const rs=(b.code==='STALE'||b.code==='REV_REQUIRED')?staleMsg({code:b.code,message:b.reason,resp:b},b):b.reason;return nm+': '+rs};
  const errPart=batchErr?' · 요청 오류로 미처리 '+leftN+'건 ('+batchErr+')':'';
  if(staleBlk.length){
    const staleOnly=staleBlk.filter(b=>b.code==='STALE');
    const revOnly=staleBlk.filter(b=>b.code==='REV_REQUIRED');
    let sm;
    if(staleOnly.length&&!revOnly.length){
      const bySet=new Set(staleOnly.map(b=>String(b.by||'').trim()));
      const atSet=new Set(staleOnly.map(b=>staleAt(b.at)));
      const b0=staleOnly[0],nm=[...bySet];
      const byVal=bySet.size===1?nm[0]:(nm.indexOf('')<0?nm.join(' · '):'');
      const atVal=atSet.size===1?b0.at:'';
      sm=staleMsg({code:'STALE',message:b0.reason,resp:{by:byVal,at:atVal}});
    }else if(revOnly.length&&!staleOnly.length){
      sm=staleMsg({code:'REV_REQUIRED',message:revOnly[0].reason,resp:revOnly[0]});
    }else{
      sm='판 불일치('+staleOnly.length+'건) 및 오래된 판('+revOnly.length+'건) 으로 삭제하지 못했습니다. 새로 고침 뒤 다시 확인해 주세요.';
    }
    const blkParts=[];
    if(staleOnly.length)blkParts.push('판 불일치로 삭제 안 됨 '+staleOnly.length+'건');
    if(revOnly.length)blkParts.push('오래된 판으로 삭제 안 됨 '+revOnly.length+'건');
    if(otherBlk.length)blkParts.push('기타 삭제 안 됨 '+otherBlk.length+'건');
    const sumPart=(all.deleted.length?'삭제 '+all.deleted.length+'건'+(all.trashed?' · 파일 '+all.trashed+'개 휴지통':'')+' · ':'')+blkParts.join(' · ')+errPart;
    const cpLines=['삭제하지 못한 항목 ('+sumPart+')'].concat(staleBlk.map(b=>'· ['+(b.code==='REV_REQUIRED'?'오래된 판':'판 불일치')+'] '+fmtBlk(b)),otherBlk.map(b=>'· [기타] '+fmtBlk(b)),batchErr?['· [요청 오류] 미처리 '+leftN+'건 : '+batchErr]:[]);
    const cp=cpLines.join('\n');
    let sb=null,sbMark=null;
    const doRef=async ev=>{const b=ev&&ev.currentTarget;if(b){if(b.disabled)return;b.disabled=true}
      try{if(await dReload()){const keep=!!(sb&&sbMark&&sb.contains(sbMark));if(keep){topBandHide();setSave('새 내용을 불러왔습니다.')}renderDesign();return true}return false}
      finally{if(b&&b.isConnected)b.disabled=false}};
    const listItems=all.blocked.map(b=>'· '+fmtBlk(b)).concat(batchErr?['· [요청 오류] 미처리 '+leftN+'건 : '+batchErr]:[]);
    sb=topBand(sm+' ('+sumPart+')',[{text:'새로 고침',cls:'primary',onClick:doRef},{text:'목록 복사',onClick:()=>copyText(cp,'삭제 거절 목록을 복사했습니다.')}],listItems,'design');
    sbMark=sb.firstChild;
    const w=dWin();
    if(w&&w.dlg.open&&!w.opt.ask){
      w.showBand(sm+' ('+sumPart+')','bad',[{text:'새로 고침',cls:'primary',onClick:async ev=>{if(await doRef(ev)&&w.dlg.open)w.close(true)}},{text:'목록 복사',onClick:()=>copyText(cp,'삭제 거절 목록을 복사했습니다.')}])}
    setSave(sumPart+' · '+sm,true);
    const noteList=otherBlk.concat(staleBlk);
    if(otherBlk.length)await uiNote('삭제하지 못한 항목\n\n'+noteList.slice(0,15).map(b=>'· '+fmtBlk(b)).join('\n')+(noteList.length>15?'\n외 '+(noteList.length-15)+'건':''));
    if(all.deleted.length)done&&done();
    return;
  }
  if(all.deleted.length||all.blocked.length)setSave('삭제 '+all.deleted.length+'건'+(all.trashed?' · 파일 '+all.trashed+'개 휴지통':'')+(all.blocked.length?' · 삭제 안 됨 '+all.blocked.length+'건':'')+errPart,!!all.blocked.length||!!batchErr);
  if(all.blocked.length)await uiNote('삭제하지 못한 항목\n\n'+all.blocked.slice(0,15).map(b=>{const x=dRec(b.id);return '· '+(x?dRecName(x.kind,x.data):b.id)+': '+b.reason}).join('\n')+(all.blocked.length>15?'\n외 '+(all.blocked.length-15)+'건':''));
  if(all.deleted.length)done&&done();
}
const dErrMsg=e=>/알 수 없는 설계도서 요청/.test(e.message)&&!/서버 버전/.test(e.message)?'서버가 이 기능이 없는 이전 버전입니다. 잠시 뒤 새로 고침하거나 관리자에게 문의하세요.':e.message;

/* ---------- 공용 목록 화면 ---------- */
function dListTab(box,s,c){
  if(c.banner)box.append(dFoldBanner(c.banner[0],c.banner[1]));
  const fb=el('div','dfilter');const st=DS['f_'+c.key]||(DS['f_'+c.key]={q:'',f:'전체'});
  const q=el('input');q.type='search';q.placeholder=c.ph;q.value=st.q;q.setAttribute('aria-label',c.ph);fb.append(q);
  let sel=null;if(c.filters){sel=el('select');sel.setAttribute('aria-label','필터');c.filters.forEach(v=>{const o=el('option');o.value=v;o.textContent=v;sel.append(o)});sel.value=st.f;fb.append(sel)}
  if(c.sorts){if(st.s==null)st.s=0;const so=el('select');so.setAttribute('aria-label','정렬');c.sorts.forEach(([l],i)=>{const o=el('option');o.value=i;o.textContent='정렬: '+l;so.append(o)});so.value=st.s;so.onchange=()=>{st.s=+so.value;draw()};fb.append(so)}
  fb.append(el('span','grow'));
  if(c.extra)c.extra.forEach(b=>fb.append(b));
  const canDel=dStaff()&&c.kind!=='project',picked=new Set();
  let selMode=false,selToggle=null,selBar=null,selAll=null,delBtn=null,anchor=-1,clr=null;
  if(canDel){
    selToggle=dBtn('선택 삭제','',()=>{selMode=!selMode;if(!selMode)picked.clear();selToggle.setAttribute('aria-pressed',String(selMode));selBar.hidden=!selMode;draw()},'여러 항목을 골라 삭제합니다');
    selToggle.setAttribute('aria-pressed','false');
    fb.append(selToggle);
  }
  if(c.menu)fb.append(c.menu(()=>list(),()=>picked.size?list().filter(r=>picked.has(r.id)):list()));
  else if(c.csv)fb.append(dBtn(c.csv[3]||'CSV','',()=>dCsv(s.id+'_'+c.csv[0]+'_'+dToday()+'.csv',c.csv[1],list().map(c.csv[2]))));   // T005: 단추 글 (선택)
  if(c.add&&dCan(c.kind))fb.append(dBtn(c.add,'primary',()=>dForm(c.kind,null,s.id)));
  box.append(fb);
  let chipBar=null;if(c.chips){chipBar=el('div','chips dchipbar');chipBar.setAttribute('role','group');chipBar.setAttribute('aria-label','도서 구분');box.append(chipBar)}   // T006 DM-01: 목록 위 구분 칩 (st.dc)
  if(canDel){selBar=el('div','dselbar');selBar.hidden=true;const l=el('label','note');selAll=el('input');selAll.type='checkbox';l.append(selAll,document.createTextNode(' 보이는 항목 전체 선택'));
    delBtn=dBtn('선택 삭제','danger',()=>dDeleteMany([...picked],()=>{picked.clear();selMode=false;renderDesign()}));delBtn.disabled=true;
    clr=dBtn('선택 해제','',()=>{picked.clear();draw()});clr.hidden=true;
    const endSel=dBtn('닫기','icon',()=>{selMode=false;picked.clear();selToggle.setAttribute('aria-pressed','false');selBar.hidden=true;draw()});
    selBar.append(l,delBtn,clr,endSel,el('small','note dselhint','체크 칸 드래그 · Shift+클릭 범위 선택'));box.append(selBar);
    selAll.onchange=()=>{list().forEach(r=>selAll.checked?picked.add(r.id):picked.delete(r.id));draw()}}
  const upd=()=>{if(!canDel||!selMode)return;delBtn.disabled=!picked.size;delBtn.textContent=picked.size?'선택 삭제 ('+picked.size+')':'선택 삭제';clr.hidden=!picked.size;tw.classList.toggle('dpicking',picked.size>0);
    const L=list();selAll.checked=L.length>0&&L.every(r=>picked.has(r.id))};
  const fbar=el('div','dfiltinfo');box.append(fbar);
  const tw=el('div');box.append(tw);
  const resetF=()=>{st.q='';st.f='전체';if(c.chips)st.dc='전체';q.value='';if(sel)sel.value='전체';draw()};
  function list(noChip){const qq=st.q.trim().toLowerCase();
    return (c.base?c.base():dBy(s.id,c.kind)).filter(r=>(!c.match||c.match(r,st.f))&&(noChip||!c.chips||dChipOk(r,st.dc))&&(!qq||[r.id].concat(c.text(r)).join(' ').toLowerCase().includes(qq))).sort(c.sorts?c.sorts[st.s||0][1]:c.sort||((a,b)=>a.created<b.created?1:-1))}
  function draw(){tw.innerHTML='';const baseAll=c.base?c.base():dBy(s.id,c.kind),L=list();
    if(chipBar)dChips(chipBar,list(true),st.dc,k=>{st.dc=k;draw()});
    const hasF=!!(st.q.trim()||(c.filters&&st.f!=='전체')||(c.chips&&st.dc&&st.dc!=='전체'));
    fbar.replaceChildren();
    if(hasF)fbar.append(el('span','note',esc('전체 '+baseAll.length+'건 중 '+L.length+'건 표시')),dBtn('필터 초기화','icon',resetF));
    if(!L.length){const e=el('div','dbox');if(dBy(s.id,c.kind).length){const n=el('div','note','검색 조건에 맞는 항목이 없습니다. ');if(hasF)n.append(dBtn('필터 초기화','icon',resetF));e.append(n)}else{e.append(el('b','',esc(c.empty[0])),el('div','note',esc(c.empty[1])))}tw.append(e);return}
    const boxes={},trs={},showCk=canDel&&selMode;
    const setPick=(id,on)=>{on?picked.add(id):picked.delete(id);if(boxes[id])boxes[id].checked=on;if(trs[id])trs[id].classList.toggle('dpk',on)};
    const range=(a,b,on)=>{for(let i=Math.min(a,b);i<=Math.max(a,b);i++)setPick(L[i].id,on)};
    const ck=(r,i)=>{const lb=el('label','dck');const x=el('input');x.type='checkbox';x.checked=picked.has(r.id);x.setAttribute('aria-label',r.id+' 선택');boxes[r.id]=x;lb.append(x);
      x.onkeydown=e=>e.stopPropagation();x.onchange=()=>{setPick(r.id,x.checked);anchor=i;upd()};
      lb.onclick=e=>{e.stopPropagation();if(e.detail)e.preventDefault()};   // 마우스는 아래 pointerdown이 처리, 키보드(Space)는 그대로
      lb.onpointerdown=e=>{if(e.button)return;e.preventDefault();
        if(e.shiftKey&&anchor>=0){range(anchor,i,picked.has(L[anchor].id));upd();return}
        const on=!picked.has(r.id);setPick(r.id,on);anchor=i;upd();let last=i;document.body.classList.add('ddrag');
        const mv=ev=>{const n=document.elementFromPoint(ev.clientX,ev.clientY);const tr=n&&n.closest('tr[data-i]');if(!tr||!tw.contains(tr))return;const k=+tr.dataset.i;if(k===last)return;range(i,k,on);last=k;upd()};
        const up=()=>{document.removeEventListener('pointermove',mv);document.removeEventListener('pointerup',up);document.body.classList.remove('ddrag')};
        document.addEventListener('pointermove',mv);document.addEventListener('pointerup',up)};
      return lb};
    const open=(rec,e)=>{if(showCk){const i=L.indexOf(rec);if(e&&e.shiftKey&&anchor>=0)range(anchor,i,true);else{setPick(rec.id,!picked.has(rec.id));anchor=i}upd();return}dForm(c.kind,rec,s.id)};
    tw.append(dTable((showCk?['']:[]).concat(c.cols),L.map((r,i)=>({rec:r,cells:(showCk?[[ck(r,i)]]:[]).concat(c.row(r))})),open));
    if(showCk){[...tw.querySelectorAll('tbody tr')].forEach((tr,i)=>{tr.dataset.i=i;trs[L[i].id]=tr;tr.classList.toggle('dpk',picked.has(L[i].id));const td=tr.firstChild;if(td)td.classList.add('dckc')});upd()}
    if(c.after)c.after(tw,L);   // T005: 표를 그린 뒤 (선택 줄 번호를 매긴 뒤) 묶음 머리 줄 · 펼친 이력 줄 (.dxrow) 을 넣는다
    if(c.foot)tw.append(el('div','note dfoot',esc(c.foot)))}
  q.oninput=()=>{st.q=q.value;draw()};if(sel)sel.onchange=()=>{st.f=sel.value;draw()};draw();
}

/* ---------- 도면 · 기준본 ---------- */
function dDrawings(box,s){
  /* T005 DM-00 · DM-07-A: 첫 화면 = 최종도면 목록 (공종별 묶음). [이력 보기] 를 켜야 지난 도면 · 삭제됨이 나오고, 줄을 펼치면 차수 이력.
     "이 날짜 기준" = dFinalSet(현장, 날짜). 선택 삭제 · 검색 · 공종 필터 · CSV · 등록 · 드라이브 가져오기는 그대로 (dListTab) */
  const all=dBy(s.id,'drawing'),legacy=all.filter(dLegacy).length,asOf=DS.drwAsOf||'',hist=!!DS.drwHist;
  if(asOf&&!DS._asOfSite)DS._asOfSite=s.id;else if(!asOf)DS._asOfSite='';
  const fs=dFinalSet(s.id,asOf),info=r=>fs.info[r.id];
  const nState=D_DOC_ST.concat(['상태 미지정']).filter(k=>fs.byState[k]).map(k=>k+' '+fs.byState[k]);
  const last=fs.lastFinals[0],lastTxt=last?' · 마지막 갱신 '+fs.lastDate+' ('+[...new Set(fs.lastFinals.map(r=>r.data.stage||'단계 미확인'))].join(', ')+' '+fs.lastFinals.length+'장)':'';
  const sum=(asOf?asOf+' 기준 ':'')+'최종도면 '+fs.finals.length+'장'+(nState.length?' · '+nState.join(' · '):'')+lastTxt+(fs.deleted?' · 삭제됨 '+fs.deleted:'');   // T007 (Q1): 번호 입력 필요 · 접수 확인 대기는 최종 요약 숫자에 넣지 않고 아래 목록으로 따로
  if(fs.siteWarn.length){const w=el('div','dbox why dsitewarn');w.setAttribute('role','alert');
    w.append(el('b','',esc('시공용이 아닌 도면이 현장 배포됨 '+fs.siteWarn.length+'건')),document.createTextNode(' '),dBtn('보기','',()=>{(DS.f_drw=DS.f_drw||{q:'',f:'전체'}).f='현장 배포 경고';renderDesign()}));box.append(w)}
  // 위쪽 동작 : 이력 보기 · 이 날짜 기준 · 최종본만 차례로 내려받기
  const hl=el('label','note dhistsw');const hc=el('input');hc.type='checkbox';hc.checked=hist;hc.onchange=()=>{DS.drwHist=hc.checked;renderDesign()};hl.append(hc,document.createTextNode(' 이력 보기'));
  const al=el('label','note dasof');const ad=el('input');ad.type='date';ad.value=asOf;ad.setAttribute('aria-label','이 날짜 기준 최종본');ad.onchange=()=>{DS.drwAsOf=ad.value;DS._asOfSite=ad.value?s.id:'';renderDesign()};al.append(document.createTextNode('기준일 '),ad);
  const ex=[hl,al];if(asOf)ex.push(dBtn('오늘 기준','',()=>{DS.drwAsOf='';DS._asOfSite='';renderDesign()}));
  if(dStaff())ex.push(dBtn('드라이브 가져오기','',()=>dDriveImport(s.id)));
  dOutBox(box,s,fs);   // T007: 최종 판정 밖 목록 (번호 입력 필요 · 접수 확인 대기)
  const dOrd=r=>{const k=D_DISC.indexOf(r.data.discipline);return k<0?D_DISC.length:k};
  const cmp=(a,b)=>{const x=info(a)||{},y=info(b)||{};
    return dOrd(a)-dOrd(b)||(x.g&&y.g&&x.g===y.g?(x.st==='final'?-1:y.st==='final'?1:y.seq-x.seq):0)
      ||(!dDrawNo(a.data))-(!dDrawNo(b.data))||dDrawNo(a.data).localeCompare(dDrawNo(b.data),'ko',{numeric:true})||String(a.data.title||'').localeCompare(String(b.data.title||''),'ko')||(a.id<b.id?-1:1)};
  const stName=r=>{const i=info(r);return i?D_ST_KO[i.st]:dOutText(r.data)||'접수 전'};
  const dc=!dP().external;   // T006 DM-01 · DM-05: 구분 칩 · 구분 표시 · CSV 새 열은 내부 화면만
  const NEWH=['도서 구분','특화 구분','계약 번호·이름','계약 단계','예산 항목','업체'];
  const csvHead=['공종','도면번호','도면명','차수','전체 차수','설계사 Rev','최종 여부','상태','시트 상태','현장 배포','접수일','날짜 구분','수발신 번호','단계','동','층','파일','원본 링크','직전 차수 ID','직접 바꿈','ID'].concat(dc?NEWH:[]);
  const csvRow=r=>{const d=r.data,i=info(r)||{};return [d.discipline,dDrawNo(d),d.title,i.seq?i.seq+'차':'',i.total||'',d.revision,stName(r),d.docState||'상태 미지정',d.sheetState||'',dSiteIssued(d)?'배포':'',dRecvDate(d),String(d.receivedDate||'').trim()?'접수일':d.dateNote,d.transmittal,d.stage,d.tower,d.floor,d.fileName,d.sourceUrl,d.supersedes,(dFoOk(d)&&!(asOf&&dLocalDay(dFoAt(r))>asOf))?(i.g&&i.g.override===r?dFoText(d.finalOverride):'만료됨 · '+dFoText(d.finalOverride)):'',r.id].concat(dc?[dDocClass(d),dDocClass(d)===D_DC_SPECIAL?d.specialType||'':'',d.contractRef,d.contractStage,d.budgetItem,d.vendor]:[])};
  dListTab(box,s,{key:'drw',kind:'drawing',add:'+ 도면 등록',ph:'도면명·번호·공종·층 검색',extra:ex,chips:dc,
    menu:getList=>dMenuBtn('내보내기 / 도구 ▾',[
      {text:'최종도면 목록 요약 복사',fn:()=>dCopyDrawingSummary(s,getList(),asOf,hist,info),title:'공종별 도면번호 · Rev · 접수일 요약 텍스트 복사'},
      {text:hist?'이력 CSV 내려받기':'최종도면 CSV 내려받기',fn:()=>dCsv(s.id+'_'+(hist?'도면이력목록':'최종도면목록'+(asOf?'_'+asOf+'기준':''))+'_'+dToday()+'.csv',csvHead,getList().map(csvRow))},
      'hr',
      {text:'최종본만 차례로 내려받기',fn:()=>dFinalDownloadAll(fs),title:'최종본 PDF 를 하나씩 내려받습니다'}
    ]),
    base:()=>(hist?all.filter(r=>info(r)||fs.outside[r.id]):fs.finals.slice().concat((DS.f_drw||{}).f==='도면번호 없음'?fs.noNumberList:[])),   // T007 fix1 (V1R1-05): 첫 화면에서 '도면번호 없음' 을 고르면 번호 입력 필요 목록과 같은 도면   // T007: 이력 보기에는 최종 판정 밖 도면도 (배지로 표시)
    banner:[sum,(hist?'이력 보기 : 지난 도면 · 삭제됨도 보입니다 (흐린 글씨). ':'최종본만 보입니다. 지난 도면은 "이력 보기"를 켜거나 줄의 [이력] 을 펼칩니다. ')+
      '새 Revision은 별도로 등록합니다. 이전 도면은 덮어쓰지 않습니다. 파일당 2GB · PDF·이미지는 바로 열람, CAD·ZIP은 보관 및 내려받기'+(legacy?' · 이전 앱에서 옮긴 도면 '+legacy+'건은 원본 파일 이관 필요':'')+(asOf&&fs.later?' · 이 날짜 뒤에 접수된 도면 '+fs.later+'건은 빠짐':'')],
    filters:['전체'].concat(D_DISC,['파일 이관 필요','현장 배포 경고','도면번호 없음']),
    match:(r,f)=>f==='전체'||(f==='파일 이관 필요'?dLegacy(r):f==='현장 배포 경고'?fs.siteWarn.indexOf(r)>=0:f==='도면번호 없음'?!dDrawNo(r.data):r.data.discipline===f),
    text:r=>[r.data.title,r.data.number,r.data.discipline,r.data.stage,r.data.floor,r.data.tower,r.data.fileName,r.data.docState,r.data.transmittal].concat(dc?[r.data.contractRef,r.data.vendor]:[]),
    sort:cmp,
    cols:['도면번호 / 공종','도면명 / 파일','차수 / 설계사 Rev','최종 · 상태','접수일','수발신 번호 / 동·층'],
    row:r=>{const d=r.data,i=info(r)||{},base=s.data.baselineDrawing===r.id;const t=el('div','',esc(d.title));if(base)t.append(document.createTextNode(' '),dTag('기준본','chk'));if(dc)t.append(document.createTextNode(' '),dTag(dDcText(d),dDocClass(d)===D_DC_NONE?'na ddc':'ddc'));
      const sq=el('div','',esc((i.seq?i.seq+'차':'-')+(i.total>1?' / 전체 '+i.total+'차':'')));
      if(i.g&&(i.total>1||i.g.override||i.g.expiredOverride)){const xb=dBtn('이력 '+i.total+'건','icon dxbtn',ev=>{ev.stopPropagation();dDrawHist(ev.currentTarget,i.g,s,fs)});xb.setAttribute('aria-expanded','false');xb.onkeydown=e=>e.stopPropagation();sq.append(document.createTextNode(' '),xb)}
      const tg=el('div','ddraw'+(i.st&&i.st!=='final'?' dpast':''));dDrawBadges(r,i.st?i:null).forEach(n=>tg.append(n));
      if(i.g&&i.g.override===r)tg.append(el('small','',esc(dFoText(d.finalOverride))));
      const rd=String(d.receivedDate||'').trim(),dd=String(d.date||'').trim();
      return [[dDrawNo(d)||'번호 없음',d.discipline||'-'],[t,dFileCell(r)],[sq,dRevText(d)],[tg],[dRecvDate(d)||'-',rd?(dd&&dd!==rd?'발행 '+dd:''):(d.dateNote==='도면 발행일'?'발행일 (접수일 대용)':d.dateNote)],[d.transmittal||'-',[d.tower,d.floor].filter(Boolean).join(' ')]]},
    after:(tw,L)=>{const rows=[...tw.querySelectorAll('tbody tr:not(.dxrow)')];let cur=null;
      rows.forEach((tr,k)=>{const r=L[k];if(!r)return;const i=info(r);if(i&&i.st!=='final')tr.classList.add('dpast');
        const dc=r.data.discipline||'-';if(dc!==cur){cur=dc;const n=L.filter(x=>(x.data.discipline||'-')===dc).length;const h=el('tr','dxrow dgrprow');const td=el('td');td.colSpan=tr.children.length;
          td.append(el('b','',esc(dc)),document.createTextNode(' '+n+(hist?'건':'장')));h.append(td);tr.before(h)}})},
    empty:['첫 도면을 등록합니다','건축도면과 구조도면을 공종·단계·Revision별로 구분합니다.']});
}
/** T007 (Q1 · Q3): 도면 탭의 최종 판정 밖 목록. "번호 입력 필요 n건" (번호 없는 도면, 설계파트는 줄에서 바로 번호 넣기 : 빈 값에서 처음 한 번) · "접수 확인 대기 n건" (외부 설계사 등록, 설계파트 [접수 확인]).
 * 최종 요약 숫자 (최종도면 n장) 에는 넣지 않는다. 외부 화면은 상태만 (단추 없음) */
function dOutBox(box,s,fs){
  const stf=dStaff(),ord=(a,b)=>String(a.data.discipline||'').localeCompare(String(b.data.discipline||''))||String(a.data.title||'').localeCompare(String(b.data.title||''),'ko',{numeric:true})||(a.id<b.id?-1:1);
  const mk=(cls,head,note,L,extra)=>{if(!L.length)return;const b=el('section','dbox doutbox '+cls);b.setAttribute('aria-label',head);
    const h=el('div','dsec');h.append(el('b','dout-h',esc(head)));b.append(h);if(note)b.append(el('div','note',esc(note)));
    const t=el('table','dt doutt'),th=el('thead'),hr=el('tr');['공종','도면명','단계 · Rev','접수일',''].forEach(x=>hr.append(el('th','',x)));th.append(hr);t.append(th);const tb=el('tbody');
    L.slice().sort(ord).forEach(r=>{const d=r.data,tr=el('tr');tr.dataset.id=r.id;if(dIsOptSaving(r.id))tr.classList.add('drow-saving');const td=el('td','dout-act');td.append(dBtn('열기','icon',()=>dForm('drawing',dRec(r.id)||r,s.id)));if(extra)extra(r,td);
      const tCell=el('td','',esc(d.title||r.id));if(dIsOptSaving(r.id))tCell.append(el('span','opt-saving','저장 중'));
      tr.append(el('td','',esc(d.discipline||'-')),tCell,el('td','',esc((d.stage||'-')+' · '+dRevText(d))),el('td','',esc(dRecvDate(d)||'-')),td);tb.append(tr)});
    t.append(tb);const w=el('div','dtwrap');w.append(t);b.append(w);box.append(b)};
  mk('dnonum','번호 입력 필요 '+fs.noNumberList.length+'건',(fs.asOf?fs.asOf+' 기준 · ':'')+'도면번호가 없어 최종도면 판정에 넣지 않은 도면입니다 (최종도면 숫자에 들어가지 않음).'+(stf?' 줄에서 도면번호를 넣으면 같은 공종 · 번호의 차수로 묶입니다 (처음 한 번).':''),fs.noNumberList,stf&&!fs.asOf?(r,td)=>{
    const inp=el('input');inp.type='text';inp.placeholder='도면번호';inp.maxLength=200;inp.setAttribute('aria-label',(r.data.title||r.id)+' 도면번호');inp.className='dnum-in';
    if(D_NUM_PEND[r.id]){const pv=D_NUM_PEND[r.id],nm=r.data.title||r.id;inp.value=pv;inp.classList.add('drefill');delete D_NUM_PEND[r.id];
      const sb=$('staleband');if(sb&&!sb.hidden&&sb.dataset.numpend===r.id){delete sb.dataset.numpend;sb.dataset.numfilled=r.id;sb.dataset.numval=pv;sb.dataset.numnm=nm;
        const bt=sb.querySelector('.sbmsg b');if(bt)bt.textContent='"'+nm+'" 줄에 내 입력 '+pv+' 을(를) 다시 채웠습니다. 확인 뒤 [번호 넣기] 를 눌러 주세요.'}}   // T007 fix3 (V1R3-01) · fix4 (V1R4-11): 1회 채움 후 띠 문구 일치
    const st=el('small','note dnum-st');const go=dBtn('번호 넣기','primary',()=>dSetNumber(r,inp,go,st,s.id));
    if(r._optTemp){inp.disabled=true;go.disabled=true;st.textContent='저장 완료 후 입력'}
    inp.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();go.click()}};td.prepend(inp,go);td.append(st)}:null);
  mk('dwaitbox','접수 확인 대기 '+fs.waitList.length+'건',stf?'외부 설계사가 등록한 도면입니다. 줄에서 구분을 고르고 바로 접수 확인하거나 [열기] 로 도면을 먼저 볼 수 있습니다.':'설계파트가 접수를 확인하면 최종본 판정에 들어갑니다.',fs.waitList,(r,td)=>{
    if(!stf){td.prepend(dTag('접수 확인 대기','warn dwait'));return}
    const dcSel=el('select');dcSel.setAttribute('aria-label',(r.data.title||r.id)+' 도서 구분');[['','구분 선택']].concat(D_DOC_CLASS.map(v=>[v,v])).forEach(([v,l])=>{const o=el('option');o.value=v;o.textContent=l;dcSel.append(o)});dcSel.value=r.data.docClass||'';
    let numIn=null;
    if(!dDrawNo(r.data)){numIn=el('input','dnum-in');numIn.type='text';numIn.maxLength=200;numIn.placeholder='도면번호 (선택)';numIn.setAttribute('aria-label',(r.data.title||r.id)+' 도면번호 (선택)')}
    const stEl=el('small','note dnum-st');
    const go=dBtn('접수 확인','primary',()=>dInlineIntake(r,s.id,dcSel,numIn,go,stEl));
    if(r._optTemp){dcSel.disabled=true;if(numIn)numIn.disabled=true;go.disabled=true;stEl.textContent='저장 완료 후 확인'}
    if(numIn)numIn.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();go.click()}};
    td.prepend(dcSel);if(numIn)dcSel.after(numIn);(numIn||dcSel).after(go);td.append(stEl);
  });
}
/** T007 (Q1): 번호 없는 도면에 도면번호를 처음 넣는다 (서버 좁은 수정 칸 number). 화면에서 길이 · 중복 (서버 규칙) 을 먼저 본다 */
function dSetNumber(r0,inp,go,st,site){
  const t0=performance.now(),v=inp.value.trim(),say=(t,c)=>{st.textContent=t;st.className='note dnum-st'+(c?' '+c:'')};
  if(!v){say('도면번호를 입력해 주세요.','warn');inp.focus();return}
  if(v.length>200){say('도면번호는 200자까지 입력할 수 있습니다.','warn');inp.focus();return}
  const cur=dRec(r0.id);if(!cur){say('기록을 찾을 수 없습니다. 새로 고친 뒤 다시 하세요.','warn');return}
  if(cur._optTemp){say('방금 등록한 도면을 저장 중입니다. 완료된 뒤 도면번호를 넣어 주세요.','warn');return}
  if(dDrawNo(cur.data)){say('도면번호는 처음 넣을 때만 입력할 수 있습니다.','warn');return}
  const nd=Object.assign({},cur.data,{number:v}),dup=dDupFind(site,nd,cur.id);
  if(dup){say(D_DUP_MSG+' ('+dup.id+').','warn');inp.focus();return}
  if(go.disabled)return;
  const cp='도면 '+(cur.data.title||'')+' ('+cur.id+') 도면번호 : '+v;
  const onFail=e=>{
    if(isStale(e)){
      D_NUM_PEND[cur.id]=v;
      const elIn=document.querySelector('.dnonum tr[data-id="'+CSS.escape(cur.id)+'"] .dnum-in');if(elIn)elIn.value=v;
      dStaleTop(e,cp,async()=>{if(!await dReload())return false;renderDesign();const n=document.querySelector('.dnonum tr[data-id="'+CSS.escape(cur.id)+'"] .dnum-in');if(n){delete D_NUM_PEND[cur.id];n.value=v;n.classList.add('drefill');n.focus();setSave('새 내용을 불러왔습니다. 도면번호를 확인하고 다시 넣어 주세요.');return true}
        const nr=dRec(cur.id),no=nr?dDrawNo(nr.data):'';
        if(nr&&!no){D_NUM_PEND[cur.id]=v;const m='새 내용을 불러왔습니다. "'+(cur.data.title||cur.id)+'" 도면번호는 아직 비어 있습니다. 내 입력 '+v+' 은(는) 도면 탭 줄에 다시 채워 둡니다.';
          const sb=topBand(m,[{text:'내 입력 복사',onClick:()=>copyText(cp,'내 입력을 복사했습니다.')}],[],'design');sb.dataset.numpend=cur.id;setSave(m);return true}
        delete D_NUM_PEND[cur.id];
        const m=!nr?'"'+(cur.data.title||cur.id)+'" 은(는) 다른 사람이 지웠습니다. 내 입력 : '+v:no===v?'"'+(cur.data.title||cur.id)+'" 에는 같은 도면번호 '+no+' 이(가) 이미 들어가 있습니다.':'"'+(cur.data.title||cur.id)+'" 에는 다른 사람이 먼저 도면번호 '+no+' 을(를) 넣었습니다. 내 입력 : '+v+'. 다르면 담당자와 확인해 주세요.';
        topBand(m,[{text:'내 입력 복사',onClick:()=>copyText(cp,'내 입력을 복사했습니다.')}],[],'design');setSave(m,no!==v);return true});
      return;
    }
    D_NUM_PEND[cur.id]=v;renderDesign();
    const em='도면번호를 저장하지 못했습니다: '+dErrMsg(e);
    topBand(em,[{text:'내 입력 복사',onClick:()=>copyText(cp,'내 입력을 복사했습니다.')}],[cp],'design');
    setSave(em,true);
  };
  const okQ=dOptEnqueue({
    id:cur.id,isNew:false,site:site,kind:'drawing',record:dRecBody(cur,cur.id,site,'drawing',nd),prevRec:cur,copyText:cp,numberVal:v,
    onStaleBlocked:e=>{say(staleMsg(e),'warn');onFail(e)},
    onCommit:()=>{delete D_NUM_PEND[cur.id];const sb=$('staleband');if(sb&&!sb.hidden&&(sb.dataset.numpend===cur.id||sb.dataset.numfilled===cur.id))topBandHide();return '"'+(cur.data.title||cur.id)+'" 에 도면번호 '+v+' 을(를) 넣었습니다.'},
    onRollback:onFail
  });
  if(!okQ)return;
  delete D_NUM_PEND[cur.id];
  const sb=$('staleband');if(sb&&!sb.hidden&&(sb.dataset.numpend===cur.id||sb.dataset.numfilled===cur.id))topBandHide();
  renderDesign();
  const uiMs=Math.round(performance.now()-t0);const qi=D_SAVE_Q.find(q=>q.id===cur.id);if(qi)qi.uiMs=uiMs;
  setSave('"'+(cur.data.title||cur.id)+'" 도면번호 저장 중');
}
/** 줄 펼치기 : 같은 도면번호의 차수 이력 (최근 차수가 위, 표시는 목록과 같은 날짜 기준). 설계파트는 지금 최종본이 아닌 차수를 [최종본으로 지정] (사유 필수). T005 fix1 (V1R1-09): "이 날짜 기준" 보기에서는 [최종본으로 지정] 을 두지 않는다 (표시 기준이 섞이지 않게) */
function dDrawHist(btn,g,s,fs){
  const tr=btn.closest('tr');if(!tr)return;const nx=tr.nextElementSibling;
  if(nx&&nx.classList.contains('dhistrow')){nx.remove();btn.setAttribute('aria-expanded','false');return}
  const ext=!!dP().external,allowAct=dStaff()&&!(fs&&fs.asOf);
  const h=el('tr','dxrow dhistrow');const td=el('td');td.colSpan=tr.children.length;h.append(td);
  const gNote=g.lastDeleted?' · 가장 늦은 차수가 삭제됨으로 등록되어 최종 세트에서 빠졌습니다.':(!g.override&&g.expiredOverride?' · 이전 직접 지정 뒤 새 차수가 접수되어 자동 판정으로 돌아갔습니다.':'');
  td.append(el('div','note',esc('차수 이력 : '+(g.number||'도면번호 없음')+' · 접수일 순서 (같으면 등록 시각)'+(fs&&fs.asOf?' · '+fs.asOf+' 기준':'')+gNote)));
  g.list.slice().reverse().forEach(r=>{const ln=el('div','dhistl');ln.append(dDrawTag(r,{title:true,info:fs&&fs.info[r.id]}),el('small','note',esc('접수 '+(dRecvDate(r.data)||'-')+' · 등록 '+dTime(r.created)+(!ext&&r.data.createdBy?' · '+r.data.createdBy:''))));
    if(dFoOk(r.data)&&!(fs&&fs.asOf&&dLocalDay(dFoAt(r))>fs.asOf))ln.append(el('small',g.override===r?'warn':'note',esc((g.override===r?'':'만료됨 · ')+dFoText(r.data.finalOverride))));
    ln.append(dBtn('열기','icon',()=>dForm('drawing',r,s.id)));
    const i=dDrawInfo(r);
    if(allowAct&&!r._optTemp&&i&&i.g&&i.g.override===r)ln.append(dBtn('직접 지정 풀기','icon',async()=>{if(await dFinalUnoverride(r,s.id))renderDesign()},'설계파트만 · 사유 필수'));
    if(allowAct&&!r._optTemp&&i&&i.st!=='final'&&!(i.g&&i.g.override&&i.g.override.id===r.id)&&!(i.g&&i.g.lastDeleted))ln.append(dBtn('최종본 직접 지정','icon',async()=>{if(await dFinalOverride(r,s.id))renderDesign()},'설계파트만 · 사유 필수'));
    td.append(ln)});
  tr.after(h);btn.setAttribute('aria-expanded','true');
}

/** 드라이브에서 가져오기: 올리지 않고 드라이브 안에서 복사·등록. T004: 공통 창 틀, [선택한 파일 등록] = 머리줄 저장 자리 (Ctrl+S · Ctrl+Enter 도 같음). T013(K03 · C-16): 접수일(receivedDate) + 파일 체크/이름/접수일 dirty 추적 */
function dDriveImport(site){
  if(dWinBusy())return;
  const gen=++D_WIN.gen;let files=[],M='bundle',m0='',f0=[];
  const ctl=uiWin({id:'dform',title:'드라이브에서 가져오기',saveText:'선택한 파일 등록',onSave:()=>doImport(),isDirty:()=>snapMeta()!==m0||filesDirty(),onClose:dWinClosed});ctl._gen=gen;ctl._h.title='';
  const dlg=ctl.body;
  dlg.append(el('div','dbox note','파일을 다시 올리지 않습니다. 드라이브 안에서 현장 폴더로 복사한 뒤 도면으로 등록하므로 수백 MB도 몇 초면 끝납니다. '+
    '다른 계정의 폴더는 먼저 vinacmteam@gmail.com에 "뷰어"로 공유하세요. 링크를 비우면 이 현장 폴더에 직접 넣어 둔 파일 중 미등록 파일을 보여 줍니다.'));
  const row=el('div','dfilter');const li=el('input');li.type='url';li.placeholder='드라이브 폴더 또는 파일 링크 (비우면 현장 폴더)';li.setAttribute('aria-label','드라이브 링크');li.style.flex='1 1 420px';
  const go=dBtn('목록 불러오기','',async()=>{if(go.disabled||ctl._saving)return;
    if(filesDirty()&&!await uiAsk('파일 선택 · 이름 · 접수일 입력이 있습니다. 버리고 목록을 다시 불러올까요?',{title:'목록 다시 불러오기',ok:'버리고 불러오기',danger:true}))return;
    if(!live()||go.disabled||ctl._saving)return;load()});row.append(li,go);dlg.append(row);
  const mode=el('div','dmode');
  [['bundle','도서 묶음 1건으로 등록 (추천)','폴더를 도서 1권처럼 등록하고, 안의 파일은 기록 안에서 목록으로 보고 받습니다.'],['each','파일마다 도면 1건씩 등록','도면 한 장씩 Revision을 따로 관리할 때만 씁니다.']].forEach(([v,l,d])=>{
    const w=el('label','dmodeopt');const r=el('input');r.type='radio';r.name='dimpmode';r.value=v;r.checked=v===M;r.onchange=()=>{if(ctl._saving){mode.querySelectorAll('input[name="dimpmode"]').forEach(x=>{x.checked=x.value===M});return}M=v;bt.disabled=M!=='bundle';bw.style.display=M==='bundle'?'':'none';files.forEach(f=>{const dis=M==='bundle'||!!f.done;if(f.nm)f.nm.disabled=dis;if(f.rd)f.rd.disabled=dis})};
    w.append(r,el('span','',' <b>'+esc(l)+'</b><br><small class="note">'+esc(d)+'</small>'));mode.append(w)});
  const setBusyUi=on=>{go.disabled=on;li.disabled=on;mode.querySelectorAll('input[name="dimpmode"]').forEach(x=>{x.disabled=on})};
  const bw=el('label','dff wide');const bt=el('input');bt.setAttribute('aria-label','묶음 이름');bw.append(el('span','dfl','묶음 이름 (도서명) <i>*</i>'),bt);
  dlg.append(mode);
  const com=el('div','dfm');com.append(bw);const C={};
  const fld=(k,l,node)=>{const w=el('label','dff');w.append(el('span','dfl',esc(l)),node);com.append(w);C[k]=node};
  const sel=(a,v)=>{const se=el('select');a.forEach(x=>{const o=el('option');o.value=x;o.textContent=x;se.append(o)});se.value=v;return se};
  const pj=dRec(site);
  fld('discipline','공종 (공통)',sel(D_DISC,'ARCH'));fld('stage','설계단계 (공통)',sel(D_DRAW_STAGE,pj&&D_DRAW_STAGE.indexOf(pj.data.baselineStage)>=0?pj.data.baselineStage:'TD'));
  const rv=el('input');rv.name='revision';rv.value='미확인';fld('revision','Revision (공통)',rv);
  const rdt=el('input');rdt.type='date';rdt.name='receivedDate';rdt.value=dToday();rdt.setAttribute('aria-label','접수일 (공통)');fld('receivedDate','접수일 (공통)',rdt);
  const dt=el('input');dt.type='date';dt.name='date';dt.setAttribute('aria-label','도면 발행일 (공통)');fld('date','도면 발행일 (공통)',dt);
  fld('dateNote','날짜 구분',sel(['도면 발행일','접수일 (발행일 미확인)'],'접수일 (발행일 미확인)'));
  const tw=el('div');const msg=el('div','why');msg.setAttribute('role','status');
  dlg.append(tw,com,msg);
  /* 고친 것 = 메타(링크 · 묶음 이름 · 공통 칸 · 등록 방식) 또는 파일 선택 체크 · 파일별 이름 · 항목 접수일 (T013 C-16). 목록을 새로 부르면 파일 기준(f0)만 갱신 */
  const snapMeta=()=>JSON.stringify([li.value.trim(),bt.dataset.auto?'':bt.value,M].concat(Object.keys(C).map(k=>C[k].validity&&C[k].validity.badInput?'!BAD':C[k].value)));
  const rowSnap=f=>f.done?'D':((f.chk&&f.chk.checked?'1':'0')+':'+(f.nm?f.nm.value:'')+':'+(f.rd&&f.rd.validity&&f.rd.validity.badInput?'!BAD':(f.rd?f.rd.value:'')));
  const filesDirty=()=>files.length!==f0.length||files.some((f,i)=>rowSnap(f)!==f0[i]);
  m0=snapMeta();f0=files.map(rowSnap);
  const live=()=>ctl._gen===gen&&ctl.dlg.open;
  async function load(){msg.textContent='목록을 불러오는 중';tw.innerHTML='';files=[];f0=[];go.disabled=true;
    try{const r=await api('d_drive_list',{project:site,link:li.value.trim()});if(!live())return;files=r.files||[];msg.textContent='';if(!bt.value||bt.dataset.auto){bt.value=r.folderName||'';bt.dataset.auto='1'}
      const hd=el('div','note');hd.append(document.createTextNode(r.source+' · 미등록 파일 '+files.length+'개'+(r.limited?' (최대 300개까지 표시)':'')+' · '));
      const a=el('a','','현장 폴더 열기');a.href=r.siteUrl;a.target='_blank';a.rel='noopener';hd.append(a);tw.append(hd);
      if(!files.length){f0=[];tw.append(el('div','dbox note','가져올 파일이 없습니다. 이미 등록된 파일은 목록에서 빠집니다.'));return}
      const t=el('table','dt');const th=el('tr');['','파일','크기 / 수정일','등록 이름 · 접수일 (파일마다 등록할 때)'].forEach(x=>th.append(el('th','',esc(x))));const thd=el('thead');thd.append(th);t.append(thd);
      const tb=el('tbody');files.forEach((f,i)=>{const tr=el('tr');const c=el('input');c.type='checkbox';c.checked=true;c.setAttribute('aria-label',f.name);f.chk=c;
        const nm=el('input','dimpname');nm.value=f.name.replace(/\.[^.]+$/,'');nm.setAttribute('aria-label','등록 이름 (파일마다 등록할 때)');nm.style.width='100%';nm.disabled=M==='bundle';f.nm=nm;
        const frd=el('input','dimprd');frd.type='date';frd.name='itemReceivedDate';frd.setAttribute('aria-label',f.name+' 접수일 (비우면 공통)');frd.title='비우면 공통 접수일 사용';frd.disabled=M==='bundle';f.rd=frd;
        const td0=el('td');td0.append(c);const td1=el('td');td1.append(el('div','',esc(f.name)),el('small','',esc(f.path||'')));const td2=el('td');td2.append(el('div','',esc(dSize(f.size))),el('small','',esc(f.modified)));
        const td3=el('td');td3.append(nm,frd);f.st=el('small');td3.append(f.st);tr.append(td0,td1,td2,td3);tb.append(tr)});
      t.append(tb);const w=el('div','dtwrap dimplist');w.append(t);tw.append(w);f0=files.map(rowSnap)}
    catch(e){files=[];f0=[];if(live())msg.textContent=e.message}finally{go.disabled=!!ctl._saving}}
  async function doImport(){
    if(!files.length)return {ok:false,error:'먼저 "목록 불러오기"로 등록할 파일을 불러오세요.',field:go};
    const comRd=C.receivedDate.value.trim();
    if((C.receivedDate.validity&&C.receivedDate.validity.badInput)||(comRd&&!dDateOk(comRd)))return {ok:false,error:'접수일은 YYYY-MM-DD 로 입력합니다.',field:C.receivedDate};
    if(!C.date.value)return {ok:false,error:'도면 발행일을 입력하세요.',field:C.date};
    const pick=files.filter(f=>f.chk.checked&&!f.done);if(!pick.length)return {ok:false,error:'등록할 파일을 고르세요.'};
    if(M==='bundle')return doBundle(pick,comRd);
    for(let i=0;i<pick.length;i++){const frEl=pick[i].rd,frv=(frEl&&frEl.value.trim())||'';if((frEl&&frEl.validity&&frEl.validity.badInput)||(frv&&!dDateOk(frv)))return {ok:false,error:'접수일은 YYYY-MM-DD 로 입력합니다.',field:frEl}}
    let ok=0,bad=0;const why=[],tImp=performance.now(),myGen=typeof BRD_SESSION_GEN==='number'?BRD_SESSION_GEN:0;
    setBusyUi(true);
    try{
      for(let i=0;i<pick.length;i++){
        if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))||!Array.isArray(DS.recs)))return false;
        const f=pick[i];msg.textContent=(i+1)+' / '+pick.length+' 등록 중: '+f.name;f.st.textContent='등록 중';f.st.className='';
        const item={id:f.id,title:f.nm.value.trim(),discipline:C.discipline.value,stage:C.stage.value,revision:C.revision.value.trim(),date:C.date.value,dateNote:C.dateNote.value};
        const rdv=(f.rd&&f.rd.value.trim())||comRd;if(rdv)item.receivedDate=rdv;
        try{const r=await api('d_drive_import',{project:site,item:item},{flow:'응답 대기 작업 (드라이브 가져오기)'});
          if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))||!Array.isArray(DS.recs)))return false;
          DS.recs.push(r.record);f.done=true;f.chk.disabled=true;if(f.nm)f.nm.disabled=true;if(f.rd)f.rd.disabled=true;f.st.textContent='등록됨 '+r.record.id;f.st.className='ok';ok++}
        catch(e){if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return false;f.st.textContent=e.message;f.st.className='warn';bad++;if(why.indexOf(e.message)<0)why.push(e.message)}}
      if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return false;
      if(typeof perfFlow==='function'){const ms=Math.round(performance.now()-tImp);perfFlow('응답 대기 작업 (드라이브 가져오기)',pick.length,ms,ms,'등록 '+ok+'건',ms)}
      /* T004 fix2 (V1R2-05): 실패가 있으면 띠에 실패 수와 이유. 전부 실패 = 실패로 돌려줌 (창 그대로, 성공 문구 없음). 일부 실패 = 성공 · 실패 건수 함께 */
      const whyT=why.slice(0,3).join(' / ')+(why.length>3?' 외 '+(why.length-3)+'가지':'');
      if(!ok){msg.textContent='등록 0건, 실패 '+bad+'건 (줄 아래 사유 확인).';setSave('드라이브 도면 등록 실패 '+bad+'건',true);
        return {ok:false,error:'등록하지 못했습니다. 실패 '+bad+'건: '+whyT}}
      msg.textContent='등록 '+ok+'건'+(bad?', 실패 '+bad+'건 (줄 아래 사유 확인)':'')+'. 닫으면 도면 목록에 반영됩니다.';
      dFinalReset();if(typeof brdCacheSaveDs==='function')brdCacheSaveDs();DS.formRender=true;m0=snapMeta();if(!bad)f0=files.map(rowSnap);else files.forEach((f,i)=>{if(f.done)f0[i]='D';else if(f.chk&&f0[i]&&f0[i]!=='D')f0[i]=(f.chk.checked?'1':'0')+f0[i].slice(1)});
      if(bad){setSave('드라이브에서 도면 '+ok+'건을 등록했습니다. 실패 '+bad+'건',true);ctl.setStatus('일부 실패','bad');ctl.showBand('등록 '+ok+'건, 실패 '+bad+'건: '+whyT,'bad')}
      else setSave('드라이브에서 도면 '+ok+'건을 등록했습니다.');
      return true}
    finally{setBusyUi(false)}}
  bt.oninput=()=>{delete bt.dataset.auto};
  /** 묶음: 폴더 만들기 → 파일마다 드라이브 안에서 복사 → 기록 1건 저장 */
  async function doBundle(pick,comRd){
    const title=bt.value.trim();if(!title)return {ok:false,error:'묶음 이름을 입력하세요.',field:bt};
    const got=[];let folderId='',bad=0;const myGen=typeof BRD_SESSION_GEN==='number'?BRD_SESSION_GEN:0;
    setBusyUi(true);
    try{
      for(let i=0;i<pick.length;i++){
        if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))||!Array.isArray(DS.recs)))return false;
        const f=pick[i];msg.textContent='드라이브 안에서 복사 '+(i+1)+' / '+pick.length+': '+f.name;f.st.textContent='복사 중';f.st.className='';
        try{if(f.inSite){got.push({id:f.id,name:f.name,size:f.size,type:f.type,path:f.path||''});f.st.textContent='현장 폴더 파일 그대로 사용'}
          else{if(!folderId){const b=await api('d_bundle_folder',{project:site,title:title});if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return false;folderId=b.folderId}
            const r=await api('d_bundle_copy',{project:site,folderId:folderId,id:f.id,path:f.path||''});if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return false;got.push(r.file);f.st.textContent='복사됨'}
          f.st.className='ok'}
        catch(e){if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return false;f.st.textContent=e.message;f.st.className='warn';bad++}}
      if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))||!Array.isArray(DS.recs)))return false;
      if(!got.length)throw new Error('복사된 파일이 없어 등록하지 않았습니다.');
      msg.textContent='묶음 기록 저장 중';
      const data={title:title,discipline:C.discipline.value,stage:C.stage.value,revision:C.revision.value.trim(),date:C.date.value,dateNote:C.dateNote.value,files:got,notes:'드라이브에서 가져옴 · 파일 '+got.length+'개'+(bad?' (실패 '+bad+'개 제외)':'')};
      if(comRd)data.receivedDate=comRd;
      if(folderId)data.folderId=folderId;
      const r=await api('d_save',{record:{id:'',project:site,kind:'drawing',data:data}},{flow:'응답 대기 작업 (드라이브 묶음)'});
      if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))||!Array.isArray(DS.recs)))return false;
      DS.recs.push(r.record);dFinalReset();if(typeof brdCacheSaveDs==='function')brdCacheSaveDs();
      pick.forEach(f=>{if(f.st.className==='ok'){f.done=true;f.chk.disabled=true;if(f.nm)f.nm.disabled=true;if(f.rd)f.rd.disabled=true}});
      msg.textContent='도서 묶음 1건 등록 (파일 '+got.length+'개'+(bad?', 실패 '+bad+'개':'')+'). 닫으면 도면 목록에 반영됩니다.';
      setSave('도서 묶음 "'+title+'"을(를) 등록했습니다.');DS.formRender=true;m0=snapMeta();f0=files.map(rowSnap);return true}
    catch(e){if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return false;msg.textContent=e.message;return {ok:false,error:e.message}}
    finally{setBusyUi(false)}}
  load();
}

/* ---------- 건축 · 구조 비교 + 층별 검토표 ---------- */
function dCompare(box,s){
  // T005 DM-00 (4): 고르기 목록은 최종본이 맨 위 (같은 순위는 최근 접수 먼저). 기본값 = 오른쪽 최종본, 왼쪽 직전 차수 (없으면 현장 기준본, 그것도 없으면 예전처럼 건축)
  const PS=dPickSort(dBy(s.id,'drawing').filter(r=>!r._optTemp&&r.data.discipline!=='OTHER'),s.id),draws=PS.list;   // T005 fix1 (V1R1-05): 순위 · 표시 글을 미리 계산 · T010 V1R3-01: _optTemp 제외
  const pick=dsc=>(draws.find(r=>r.data.discipline===dsc&&dHasFile(r))||draws.find(r=>r.data.discipline===dsc)||{}).id||'';
  const defaults=()=>{const fin=draws.filter(r=>PS.rank(r)===0),R=fin.find(dHasFile)||fin[0];if(!R)return {L:pick('ARCH'),R:pick('STR')};
    const i=dDrawInfo(R),prev=i&&i.g.prev,bl=s.data.baselineDrawing&&dRec(s.data.baselineDrawing)?s.data.baselineDrawing:'';
    const v=id=>{const r=dRec(id);return r&&dIsBundle(r)?id+'#0':id||''};   // 묶음은 첫 파일
    let L=prev?prev.id:bl&&bl!==R.id?bl:pick('ARCH');if(L===R.id)L='';return {L:v(L),R:v(R.id)}};
  const C=DS.cmp&&DS.cmp.site===s.id?DS.cmp:(DS.cmp=Object.assign({site:s.id},defaults()));
  const ban=el('div','dbox dban');ban.append(el('b','','같은 층과 Grid를 기준으로 건축과 구조를 대조합니다.'),
    el('div','note','동일 층·Grid·축척·기준레벨을 먼저 확인합니다. 두 화면을 각각 이동·확대하며 대조합니다. 자동 CAD 중첩·치수 추출·AI 오류 검출은 하지 않습니다.'));box.append(ban);
  const fb=el('div','dfilter');
  const note=el('div','dcmpnote');
  const staleNote=el('div','dcmp-stale');staleNote.hidden=true;staleNote.textContent='도면 선택이 바뀌었습니다 : [나란히 열기] 를 눌러 화면을 갱신하세요.';
  let openedPair=null;
  const syncStale=()=>{staleNote.hidden=!openedPair||(openedPair.L===C.L&&openedPair.R===C.R)};
  const sayPast=()=>{note.replaceChildren();[['L','왼쪽'],['R','오른쪽']].forEach(([k,l])=>{const r=dAnyRec(C[k]);const m=r&&dPastMsg(r);if(!m)return;
    const ln=el('div','dpastban');ln.append(el('b','',esc(l+' : '+m)));const i=dDrawInfo(r);
    if(k==='R'&&i&&!i.g.deleted&&draws.indexOf(i.g.final)>=0&&!dIsBundle(i.g.final))ln.append(dBtn('최종본으로 바꾸기','',()=>{C.R=i.g.final.id;const se=fb.querySelector('select[data-side="R"]');if(se)se.value=C.R;sayPast();syncStale()}));note.append(ln)})};
  const mk=(side,label)=>{const w=el('label','dpick');w.append(el('span','dfl',esc(label)));const se=el('select');se.dataset.side=side;const o0=el('option');o0.value='';o0.textContent='비교할 도면을 선택합니다';se.append(o0);
    draws.forEach(r=>{const past=PS.past(r);if(dIsBundle(r)){const g=el('optgroup');g.label=(r.data.discipline||'-')+' · '+PS.text(r)+' (묶음)';r.data.files.forEach((f,i)=>{const o=el('option');o.value=r.id+'#'+i;o.textContent=f.name;if(past)o.className='dpast';g.append(o)});se.append(g);return}
      const o=el('option');o.value=r.id;o.textContent=(r.data.discipline||'-')+' · '+PS.text(r)+(dHasFile(r)?'':' (파일 없음)');if(past)o.className='dpast';se.append(o)});se.value=C[side];se.onchange=()=>{C[side]=se.value;sayPast();syncStale()};w.append(se);return w};
  const applyPair=(lId,rId)=>{C.L=lId;C.R=rId;const sl=fb.querySelector('select[data-side="L"]'),sr=fb.querySelector('select[data-side="R"]');if(sl)sl.value=C.L;if(sr)sr.value=C.R;sayPast();syncStale()};
  const asVal=id=>{const r=dRec(id);return r&&dIsBundle(r)?id+'#0':id||''};
  fb.append(mk('L','왼쪽 (직전 차수 · 기준본 · 건축)'),mk('R','오른쪽 (최종본 · 구조)'));
  fb.append(dBtn('건축 vs 구조','icon',()=>applyPair(asVal(pick('ARCH')),asVal(pick('STR'))),'건축 최종본과 구조 최종본 선택'));
  fb.append(dBtn('직전 차수 vs 최종본','icon',()=>{const df=defaults();applyPair(df.L,df.R)},'직전 차수와 최종본 선택'));
  const view=el('div','dcmp');
  if(!dP().external){const ml=el('label','note');const mc=el('input');mc.type='checkbox';mc.checked=DS.cmpDrive!==false;mc.onchange=()=>{DS.cmpDrive=mc.checked};ml.append(mc,document.createTextNode(' 드라이브 미리보기로 열기 (큰 파일 빠름)'));fb.append(ml)}
  fb.append(dBtn('나란히 열기','primary',()=>show()));
  // T005 fix2 (V1R2-01): 공종마다 최종본을 먼저 고른다 (양쪽이 같은 공종이면 최종본 쪽). 그래도 지난 도면이면 dForm 이 열 때 띠로 확인
  const preset=()=>{const a=dRec(String(C.L).split('#')[0]),b=dRec(String(C.R).split('#')[0]);const P={},ab=[a,b].filter(Boolean),fin=r=>{const i=dDrawInfo(r);return !!i&&i.st==='final'};
    [['ARCH','archId'],['STR','strId']].forEach(([d,k])=>{const c=ab.filter(r=>r.data.discipline===d);const r=c.find(fin)||c[0];if(r)P[k]=r.id});
    P.floor=(a&&a.data.floor)||(b&&b.data.floor)||'';P.tower=(a&&a.data.tower)||(b&&b.data.tower)||'';return P};
  if(dStaff())fb.append(dBtn('이 비교를 검토표에 기록','',()=>dForm('coverage',null,s.id,preset())));
  if(dCan('issue'))fb.append(dBtn('불일치 기록','',()=>dForm('issue',null,s.id,preset())));
  box.append(fb,staleNote,note,view);sayPast();
  async function pane(id){const p=el('div','dpane');const r=dAnyRec(id);
    if(!r){p.append(el('div','dempty','비교할 도면을 선택합니다.'));return p}
    const h=el('div','dpanehead');h.append(el('b','',esc(r.data.title)),dDrawTag(r),el('span','note',esc((r.data.discipline||'-')+' · '+(r.data.stage||'-')+' · '+(r.data.floor||'층 미지정'))),el('span','grow'),dBtn('원본 열기','icon',()=>dOpen(r).catch(()=>{})));p.append(h);
    const pb=dPastBand(r,f=>dForm('drawing',f,s.id));if(pb)p.append(pb);
    const body=el('div','dempty');p.append(body);
    if(!dHasFile(r)){body.textContent=r.data.sourceUrl?'외부 링크는 원본 열기로 검토합니다.':dLegacy(r)?'원본 파일 이관 필요':'연결된 파일이 없습니다.';return p}
    if(!dViewable(r)){body.textContent='CAD·ZIP 등은 화면에서 볼 수 없습니다. 원본 열기로 내려받아 확인합니다.';return p}
    if(!dP().external&&DS.cmpDrive!==false){const fr=el('iframe','dframe');fr.src='https://drive.google.com/file/d/'+r.data.fileKey.slice(6)+'/preview';fr.title=r.data.title;fr.allow='autoplay';body.replaceWith(fr);return p}
    if((r.data.size||0)>D_VIEW_MAX){body.textContent='';body.append(el('div','',esc('파일이 '+dSize(r.data.size)+'라 앱으로 받는 데 시간이 걸립니다.')),dBtn('그래도 불러오기','',async()=>{const q=el('div','dempty');p.replaceChild(q,body);await load(q)}));return p}
    await load(body);return p;
    async function load(body){
    body.textContent='원본을 불러오는 중';
    try{const f=await dFetchFile(r,x=>{body.textContent='원본을 불러오는 중 '+Math.round(x*100)+'%'});
      const fr=el(/pdf/.test(r.data.fileType||'')||/\.pdf$/i.test(r.data.fileName||'')?'iframe':'img','dframe');fr.src=f.url;fr.title=r.data.title;if(fr.tagName==='IMG')fr.alt=r.data.title;body.replaceWith(fr)}
    catch(e){body.textContent=e.message}}}
  async function show(){openedPair={L:C.L,R:C.R};syncStale();view.innerHTML='';const a=el('div','dpane'),b=el('div','dpane');view.append(a,b);a.replaceWith(await pane(C.L));view.children[1].replaceWith(await pane(C.R))}
  view.append(el('div','note dfoot','두 도면을 고른 뒤 "나란히 열기"를 누릅니다. 두 파일을 선택한 사실만으로 검토 완료 처리하지 않습니다.'));
  // 층별 검토표
  const cov=dBy(s.id,'coverage'),done=cov.filter(r=>r.data.status==='검토 완료').length;
  const hd=el('div','dsec dsecgap');hd.append(el('h3','','층별 검토표'),el('span','note',esc('완료 '+done+' / 등록 '+cov.length+' · 전체 대상 등록 전 전체 검토율로 간주하지 않습니다.')));box.append(hd);
  dListTab(box,s,{key:'cov',kind:'coverage',add:'+ 검토단위 등록',ph:'동·층·검토 범위 검색',filters:['전체','미검토','진행 중','검토 완료','자료 부족'],
    match:(r,f)=>f==='전체'||r.data.status===f,text:r=>[r.data.tower,r.data.floor,r.data.scope,r.data.evidence,dExtMaskName(r.data.reviewer)],
    sort:(a,b)=>((a.data.tower||'')+(a.data.floor||''))<((b.data.tower||'')+(b.data.floor||''))?-1:1,
    cols:['동·층 / 검토 범위','건축도면','구조도면','상태','근거 / 확인자'],
    row:r=>{const d=r.data;return [[[d.tower,d.floor].filter(Boolean).join(' '),d.scope],[dDrawCell(d.archId,'미연결')],[dDrawCell(d.strId,'미연결')],[dTag(d.status,dStCls(d.status))],[d.evidence||'미검증',[dExtMaskName(d.reviewer),d.reviewedDate].filter(Boolean).join(' · ')]]},
    empty:['전체 검토 범위부터 등록합니다','층별·부재별 검토단위를 만들고 대응 건축·구조 도면을 연결합니다. 검토 근거가 있는 항목만 완료로 표시합니다.']});
}

/* ---------- 오류 · 검토의견 ---------- */
function dGoIssues(s,k){DS.ik=k;dGo('site',s.id,'issue')}
function dIssues(box,s){
  const k=DS.ik||'issue';
  const tw0=el('div','dikwrap'),tg=el('div','tabs');tw0.append(tg);[['issue','오류대장'],['comment','검토의견']].forEach(([v,l])=>{const n=dBy(s.id,v).length;const b=dBtn(l+' ('+n+')','',()=>{DS.ik=v;renderDesign()});b.setAttribute('aria-pressed',String(k===v));tg.append(b)});box.append(tw0);
  const ext=dP().external;
  const csvHead=['ID','제목','동','층','Grid','중요도','확인 상태','조치 상태','건축도면','구조도면','건축 내용','구조 내용','검토의견(한)','검토의견(영)','영향·확인 요청','설계사 회신','회신자','회신일','수정 확인 도면','확인 Revision','검증 근거','확인자','확인일','등록 일시'].concat(ext?['최종 수정']:['등록자','최종 수정','수정자']);
  const csvRow=r=>{const d=r.data;return [r.id,d.title,d.tower,d.floor,d.grid,d.priority,d.certainty,d.status,dDrawLabel(d.archId),dDrawLabel(d.strId),d.archValue,d.strValue,dExtMaskKo(d.commentKo),d.commentEn,d.impact,d.response,dExtMaskName(d.responseBy),d.responseDate,dDrawLabel(d.evidenceDrawing),d.verifiedRevision,d.evidence,dExtMaskName(d.verifiedBy),d.verifiedDate,dTime(r.created)].concat(ext?[dTime(r.updated)]:[d.createdBy||'',dTime(r.updated),d.updatedBy||''])};
  dListTab(box,s,{key:k,kind:k,add:k==='issue'?'+ 오류 등록':'+ 의견 등록',ph:'동, 층, Grid, 검토의견 검색',
    banner:['종결에는 수정도면, 확인 Revision, 반영 근거, 확인자와 확인일이 모두 필요합니다. 재발한 항목은 같은 ID로 이어갑니다.',
      ext?'외부 사용자는 줄의 [빠른 회신] 또는 상세 창에서 회신'+(dP().role==='외부 설계사'?'과 조치 상태(설계사 확인 · 수정 예정 · 부분반영)':'')+'을 작성할 수 있습니다.':'목록에서 비종결 상태 변경과 [빠른 회신] 이 가능합니다. 종결은 수정도면 확인 증빙 5칸을 채워 처리합니다.'],
    filters:['전체','미해결'].concat(D_ISSUE_ST,['A급','B급','C급']),
    match:(r,f)=>f==='전체'||(f==='미해결'?r.data.status!=='종결':/급$/.test(f)?r.data.priority===f[0]:r.data.status===f),
    text:r=>{const d=r.data;return [d.title,d.tower,d.floor,d.grid,dExtMaskKo(d.commentKo),d.commentEn,d.response,d.archValue,d.strValue]},
    sorts:[['중요도순',(a,b)=>((a.data.status==='종결')-(b.data.status==='종결'))||((a.data.priority||'Z')<(b.data.priority||'Z')?-1:(a.data.priority||'Z')>(b.data.priority||'Z')?1:0)||(a.id<b.id?-1:1)],
      ['최근 등록순',(a,b)=>a.created<b.created?1:a.created>b.created?-1:0],['오래된 등록순',(a,b)=>a.created<b.created?-1:a.created>b.created?1:0],['최근 수정순',(a,b)=>a.updated<b.updated?1:a.updated>b.updated?-1:0]],
    menu:(getList,getPicked)=>dMenuBtn('내보내기 / 복사 ▾',[
      {text:'설계사 RFI 발송문 복사 (한글)',fn:()=>dCopyRfiText(s,getPicked(),k,false),title:'현재 목록(선택 시 선택 항목)을 한글 RFI 텍스트로 복사'},
      {text:'설계사 RFI 발송문 복사 (한영)',fn:()=>dCopyRfiText(s,getPicked(),k,true),title:'현재 목록(선택 시 선택 항목)을 한영 RFI 텍스트로 복사'},
      'hr',
      {text:'엑셀(CSV) 내려받기',fn:()=>dCsv(s.id+'_'+(k==='issue'?'오류대장':'검토의견')+'_'+dToday()+'.csv',csvHead,getList().map(csvRow))}
    ]),
    cols:['ID / 제목','위치','중요도 · 확인 상태','조치 상태','관련 도면','회신','등록'],
    row:r=>{const d=r.data,rb=dExtMaskName(d.responseBy);
      const repNodes=[d.response?(d.response.length>60?d.response.slice(0,60)+'…':d.response):'미회신'];
      if(rb)repNodes.push(rb+(d.responseDate?' · '+d.responseDate:''));
      if(dCan(k,r)&&!dLocked(k,r,'response')&&!r._optTemp){
        const qb=dBtn('빠른 회신','icon',ev=>{ev.stopPropagation();dIssueQuickReplyRow(ev.currentTarget,r,s.id)});
        qb.setAttribute('aria-expanded','false');qb.onkeydown=e=>e.stopPropagation();
        repNodes.push(qb);
      }
      return [[el('small','mono',esc(r.id)),d.title],[[d.tower,d.floor].filter(Boolean).join(' ')||'위치 미지정',d.grid?'Grid '+d.grid:''],[dTag(D_PRI[d.priority]||d.priority||'-',d.priority==='A'?'warn':''),d.certainty],
      [dIssueInlineStatus(r,s.id),d.verifiedRevision?'확인 '+d.verifiedRevision:''],[d.archId?dDrawCell(d.archId,''):'ARCH 미연결',d.strId?dDrawCell(d.strId,''):'STR 미연결'],
      repNodes,
      [dTime(r.created)||'-',[ext?'':d.createdBy,r.updated&&r.updated!==r.created?'수정 '+dTime(r.updated).slice(5):''].filter(Boolean).join(' · ')]]},
    empty:[k==='issue'?'아직 등록된 오류가 없습니다':'아직 등록된 검토의견이 없습니다','실제 도면에서 확인한 사항을 등록합니다. 등록 0건은 오류 없음이나 검토 완료를 의미하지 않습니다.']});
}

/* ---------- 변경 이력 · 설계개요 ---------- */
function dChanges(box,s){
  dListTab(box,s,{key:'chg',kind:'change',add:'+ 변경 등록',ph:'변경 항목·값·위치 검색',
    banner:['이전 값과 변경 값, 그리고 영향을 받는 도면을 기록합니다.','MP → BD → TD → 인허가 승인본 → 착공용 → 변경설계. 근거 도면과 영향 범위를 함께 남깁니다.'],
    text:r=>{const d=r.data;return [d.title,d.before,d.after,d.tower,d.floor,d.fromRevision,d.toRevision,d.evidence,d.impact]},
    csv:['변경이력',['ID','변경 항목','이전 값','변경 값','이전 Revision','변경 Revision','동','층·Grid','근거','영향'],r=>{const d=r.data;return [r.id,d.title,d.before,d.after,d.fromRevision,d.toRevision,d.tower,d.floor,d.evidence,d.impact]}],
    cols:['항목 / 위치','이전 값','변경 값','비교 Revision','근거 / 영향'],
    row:r=>{const d=r.data;return [[d.title,[d.tower,d.floor].filter(Boolean).join(' ')],[d.before],[el('b','',esc(d.after||''))],[(d.fromRevision||'')+' → '+(d.toRevision||'')],[d.evidence,d.impact]]},
    empty:['변경사항을 누적 기록합니다','이전 값과 변경 값, 근거 도면과 영향 범위를 함께 남깁니다.']});
}
function dOverviewItems(box,s){
  const ext=!!dP().external;
  const ovNote=d=>ext?dExtMaskOvrNote(d.notes):[d.notes,d.reviewSource,d.reviewerNote?'의견: '+d.reviewerNote:''].filter(Boolean).join(' · ');
  dListTab(box,s,{key:'ovr',kind:'overview',add:'+ 개요 항목 등록',ph:'항목·값·근거 검색',
    banner:['도면에서 확인한 수치만 등록합니다.','권장 항목: 대지면적 · GFA · 동별 면적 · 층수 · 세대수·타입별 세대수 · 주차(차량/EV/오토바이/자전거) · 층고 · 천장고 · 슬래브 두께'],
    text:r=>{const d=r.data;return [d.metric,d.value,d.unit,d.tower,d.floor,d.source,d.revision,ovNote(d)]},
    sort:(a,b)=>(a.data.metric||'')<(b.data.metric||'')?-1:1,
    csv:['설계개요',['ID','항목','값','단위','동','층·타입','근거','Revision','메모'],r=>{const d=r.data;return [r.id,d.metric,d.value,d.unit,d.tower,d.floor,d.source,d.revision,ovNote(d)]}],
    cols:['항목','도면 확인 값','동 · 층 / 타입','근거','Revision'],
    row:r=>{const d=r.data;return [[d.metric],[el('b','mono',esc((d.value||'')+(d.unit?' '+d.unit:'')))],[[d.tower,d.floor].filter(Boolean).join(' ')||'-'],[d.source,ovNote(d)],[d.revision||'-']]},
    empty:['설계개요를 도면 근거와 함께 정리합니다','현재 최종도면에서 확인한 값과 출처를 등록합니다. 참고 수치는 자동 입력하지 않습니다.']});
}

/* ---------- AI 검토 요청서 + 결과 가져오기 ---------- */
/* ---------- AI 검토 메뉴: 종류마다 목적·읽는 순서·판단 기준·출력이 다르다 ----------
   근거 (2026-12-03 확인): 건설법 135/2025/QH15 (2026-07-01 시행), 시행령 217/2026/NĐ-CP,
   소방법 55/2024/QH15 + 시행령 105/2025/NĐ-CP, QCVN 04:2021 (개정 01:2026은 2026-12-15 시행),
   QCVN 06:2022 + 개정 1:2023, QCVN 13:2018 (일부는 QCVN 07-11:2025로 대체) */
const D_STAGE_AI={
  'MP':'배치·규모 검토 단계: 상세 누락은 지적하지 말고 규모·지표·배치만 본다.',
  'CONCEPT':'계획 단계: 상세 누락은 지적하지 말고 규모·지표·배치·동선만 본다.',
  'BD':'기본설계(TKCS 수준): 주요 치수·구조 시스템·피난 계획·지표가 맞는지 본다. 상세·마감 누락은 C로만 적는다.',
  'TD':'기술설계(TKKT 수준): 도면 간 정합, 구조 부재 크기, 설비 경로, 피난·방화 상세까지 본다.',
  'ED':'실시설계(TKBVTC 수준): 시공·물량 산출이 가능한 수준인지 본다. 상세·일람표·사양 누락은 정식 지적 대상이다.'};
const D_RV=[
 {k:'permit',t:'인허가 지표 정합성',d:'승인된 지표·도서와 지금 도면이 맞는지',need:'개요표·면적표, 배치도, 기준층·지하층 평면, 단면, 승인 도서 사본',out:['issue','overview'],
  role:'인허가 담당',why:'2026-07-01부터 사업 승인 뒤 설계는 국가기관 심사 대신 발주처가 자체 심사하고 나중에 사후 점검을 받는다. 승인된 지표·도서에서 벗어난 설계를 먼저 걸러 사업 조정이나 허가 조정 리스크를 막는 것이 목적이다.',
  steps:['개요표·면적표에서 지표 값을 모두 뽑는다 (도면번호·쪽 기록).','[승인 기준값]이 있으면 항목마다 나란히 놓고 차이를 계산한다. 없으면 도면 안의 표끼리, 표와 평면끼리 비교한다.','배치도에서 건축선·이격거리·출입구·소방차 진입로 표기를 확인한다.','단면에서 건물 높이와 층수, 지하층 수를 확인한다.'],
  check:['대지면적, 건축면적, 건폐율(mật độ xây dựng), 용적률(hệ số sử dụng đất), 연면적(지상·지하 구분)','층수(지상·지하), 건물 높이, 기준층 층고','세대수·타입별 세대수, 상업·공용 면적, 계획 인구','주차대수(자동차·오토바이·EV)와 주차 면적','기능 배치 변경(용도 추가·삭제), 지하층 수 변경'],
  ref:['단위세대 사용면적 25㎡ 이상 (QCVN 04:2021 2.2.4)','주차 면적: 4세대당 25㎡ 이상이면서 세대 사용면적 100㎡당 20㎡ 이상, 세대당 오토바이·자전거 6㎡ 이상 (QCVN 04:2021)','건물 높이는 계획 지반고 기준, 옥상 안테나·피뢰침·태양광 등은 제외 (QCVN 04:2021 1.4.10)'],
  rule:'규모·지표·용도·층수·높이 차이는 permitImpact를 "인허가 조정 검토 필요"로 적어라. 승인 값이 없으면 "기준값 없음"이라고 쓰고 도면 안의 불일치만 지적하라.'},
 {k:'pair',t:'건축·구조 정합성',d:'같은 층의 건축과 구조가 맞는지',need:'같은 동·층의 건축 평면과 구조 평면, 기둥·보 일람표, 단면',out:['issue'],
  role:'건축·구조 협업 검토자',why:'시공 단계의 재작업과 설계변경 비용은 건축·구조 불일치에서 가장 많이 생긴다. 도면 글자·기호·표처럼 AI가 정확히 읽는 정보로 불일치를 잡는다.',
  steps:['각 도면의 Grid 이름과 Grid 간 치수 문자열을 표로 뽑는다.','구조 평면의 부재 기호(C1, W2, B3 등)를 뽑고 일람표의 크기와 맞춘다.','건축 평면의 벽·코어·샤프트 위치를 Grid 기준으로 적고 구조 평면과 비교한다.','레벨 표기(FFL·SSL·단차)를 층별로 표로 만들어 비교한다.'],
  check:['Grid 이름·간격이 두 도면에서 같은지','기둥·전단벽 위치와 일람표 크기','보 춤이 천장고·문·창 높이와 간섭하는지 (보 하부 레벨이 적혀 있는 곳만)','슬래브 단차·레벨 표기 (욕실·발코니·기계실)','계단·코어·승강기 샤프트 크기와 위치','설비 샤프트·슬래브 개구부가 구조 평면에 있는지','지하 램프 위치와 구조 슬래브 경사 표기'],
  ref:[],
  rule:'축척으로 길이를 재서 판단하지 마라. 도면에 적힌 치수·레벨·기호로만 비교하라. 마감선과 구조체선 차이는 오류로 단정하지 마라. 구조 안전성 판단은 구조설계자 확인 사항이다. 구조 부재 위치·크기 변경이 필요해 보이면 permitImpact에 "설계 조정"을 적어라.'},
 {k:'quality',t:'도서 기본 품질',d:'목록·번호·Revision·참조·도장',need:'도면 목록(Index)과 그 도면 세트 전체',out:['issue'],
  role:'도서 관리 담당',why:'제출·심사·승인 도서는 목록, 표제란, 승인 도장이 서로 맞아야 효력이 생긴다. 번호·Revision 혼선은 잘못된 도면으로 시공·견적하는 사고로 이어진다.',
  steps:['도면 목록을 표로 옮긴다 (번호, 제목, Revision, 날짜).','각 쪽의 표제란을 읽어 같은 표를 만든다.','두 표를 맞춰 누락·중복·불일치를 찾는다.','상세 참조 기호를 모아 가리키는 도면·상세 번호가 세트 안에 있는지 확인한다.'],
  check:['목록 대비 누락·중복 도면','표제란 도면번호·Revision·발행일과 목록의 일치','상세 참조 기호가 가리키는 도면·상세가 있는지','도면 안 치수 합계·소계 불일치','범례·약어 누락, 한·영·베트남어 제목 불일치','심사·승인 도서라면 쪽마다 심사(thẩm định)·승인 도장과 서명이 있는지, 도장 날짜가 맞는지'],
  ref:[],rule:'도장 유무는 도면에 보이는 것만 적고, 법적 효력 판단은 하지 마라.'},
 {k:'change',t:'Revision 변경 추적',d:'이전 판과 새 판의 차이, 인허가·공사비 영향',need:'같은 도면의 이전 Revision과 새 Revision (같은 범위)',out:['change'],
  role:'변경계약·설계변경 담당',why:'변경 내용을 빠짐없이 기록해야 변경계약과 공사비 정산의 근거가 된다. 일부 변경은 사업 조정이나 허가 조정 대상이 될 수 있다.',
  steps:['두 판의 도면 목록과 Revision 표를 먼저 비교해 바뀐 쪽을 찾는다.','클라우드·Revision 표기가 있는 곳을 모두 기록한다.','표기가 없는 쪽도 표제란, 치수, 실명, 일람표 숫자를 비교해 숨은 변경을 찾는다.','변경마다 영향 범주를 하나 고른다.'],
  check:['평면 배치·실 구성·용도 변경','면적·치수·레벨·층고 변경','구조 부재(기둥·벽·보·슬래브) 변경','외장·마감·사양 변경','세대 타입·세대수 변경','피난 계단·방화구획·소방 설비 변경','클라우드·Revision 표에 없는 숨은 변경'],
  ref:[],
  rule:'impact는 "인허가: …, 공사비: 증가/감소/불확실, 공기: …" 형식으로 써라. 규모·용도·층수·높이·주요 구조·피난 방식이 바뀌면 인허가에 "조정 검토 필요"를 적어라. 이전 판이 없으면 변경 추적을 하지 말고 그 사실만 요약에 적어라.'},
 {k:'follow',t:'기존 의견 반영 확인',d:'미해결 의견이 수정됐는지',need:'설계사가 보낸 최신 수정 도면',out:['followup'],
  role:'검토의견 종결 담당',why:'설계사 회신만 믿고 종결하면 같은 오류가 다음 단계로 넘어간다. 도면에서 실제 반영 여부를 확인한다.',
  steps:['아래 미해결 항목의 위치(동·층·Grid)를 먼저 찾아간다.','해당 위치의 값을 읽어 의견 내용과 비교한다.','반영됐더라도 주변에 새로 생긴 문제가 있는지 본다.'],
  check:['항목마다 반영 / 부분반영 / 미반영 / 재발 / 확인 불가 판정','판정 근거(도면번호·Revision·원본 파일·쪽·위치)'],
  ref:[],rule:'기존 ID를 그대로 써라. 첨부에 해당 위치가 없으면 "확인 불가"로 적어라. 종결 판단은 사람이 한다.'},
 {k:'cost',t:'견적 착수 전 도서 완성도',d:'물량·단가를 못 뽑는 곳, 견적 질의',need:'마감표, 창호표, 상세도, 평면, 사양서',out:['comment'],
  role:'적산·견적 담당',why:'견적은 도서 수준만큼 정확하다. 물량을 못 뽑거나 사양이 열려 있는 곳을 미리 질의해 두면 입찰 후 추가 요구와 변경 분쟁이 줄어든다.',
  steps:['공종별로(골조, 조적·미장, 방수, 마감, 창호·커튼월, 금속, 설비, 전기, 조경) 물량 산출에 필요한 도면이 있는지 표로 만든다.','마감표의 실명과 평면 실명을 맞춘다.','창호표 기호·수량과 평면 기호 개수를 맞춘다.','사양이 열린 항목을 찾는다.'],
  check:['마감표 실별 마감과 평면 실명 일치','"동등 이상(tương đương)", 브랜드만 지정, 두께·등급·규격 누락','창호표 수량·규격과 평면 개수 불일치','상세가 없어 물량 산출이 안 되는 부위 (방수 범위, 외장 하지, 단열)','도면 간 사양 충돌 (평면 지시와 사양서)','공급 범위 불명확 (발주처 지급, 별도 공사, 임차인 공사)'],
  ref:[],rule:'각 항목을 설계사에게 보낼 견적 질의(RFI) 문장으로 써라. impact에 공사비 영향(증가·감소·불확실)과 영향 공종을 적어라.'},
 {k:'mep',t:'MEP·천장고·주차장',d:'보·덕트와 천장고, 램프·주차 치수',need:'건축 평면·단면, 설비·전기 평면, 구조 보 배치, 지하 주차 평면',out:['issue'],
  role:'MEP 조정 검토자',why:'천장고 부족과 주차장 유효높이 부족은 준공 직전에 드러나 큰 재시공이 된다. 표기된 레벨로 미리 계산한다.',
  steps:['단면·천장 평면에서 층고, 보 하부 레벨, 천장 레벨을 뽑는다.','설비 평면에서 덕트·배관 크기와 높이 표기를 뽑는다.','층고 - 보 춤 - 설비 - 천장 마감으로 남는 높이를 계산한다 (적힌 값만 사용).','지하층의 램프 경사·폭, 주차 칸 크기, 램프·통로 유효높이 표기를 뽑는다.'],
  check:['보 하부 + 덕트·배관 + 천장 마감으로 계획 천장고가 확보되는지','설비 샤프트 크기·위치의 층간 연속성','스프링클러·소방 배관과 천장 배치','전기실·기계실·PS·EPS 공간','주차장 유효높이, 램프 경사, 주차 칸 크기','EV 충전 구역 위치와 구획'],
  ref:['주차 칸 최소 5.0m × 2.3m, 장애인용 폭 3.5m (QCVN 13:2018)','램프 횡경사 6% 이하, 보행자 겸용 램프는 보도 폭 0.8m 이상 (QCVN 13:2018)','EV 주차·충전 구역 규정 신설: QCVN 04:2021 개정 01:2026, 2026-12-15 시행. 충전 구역 사이 2m 이상 또는 높이 2m 이상 불연 벽'],
  rule:'계산에 쓴 값의 출처를 모두 적어라. 값이 하나라도 없으면 계산하지 말고 "설계사 확인 필요"로 적어라.'},
 {k:'pccc',t:'소방·피난 사전 점검',d:'소방 심사에서 자주 걸리는 항목',need:'기준층·지하층·옥상 평면, 피난 계단 상세, 배치도(소방차 진입), 소방 설비 계통도',out:['comment'],
  role:'소방(PCCC) 인허가 준비 담당',why:'소방 심사 대상 건물은 설계 검증과 소방 심사를 받아야 하고, 피난·방화 방식이 바뀌면 다시 심사받아야 한다. 심사 전에 자주 지적되는 항목을 미리 걸러 보완 요청 횟수를 줄인다.',
  steps:['건물 소방 높이(소방차 도로 면에서 최상층 창 하단까지)와 층수, 용도를 먼저 정리한다.','층마다 피난 계단 수·종류·위치와 계단까지의 경로를 확인한다.','방화구획 경계와 방화문·방화셔터 표기를 확인한다.','배치도에서 소방차 도로·작업 공간과 진입 개구부를 확인한다.','지하층 피난·배연과 주차장 구획을 확인한다.'],
  check:['층별 피난 계단 수와 서로 떨어진 배치, 계단 폭과 문 방향','피난 계단 형식(N1·N2·N3 등) 표기와 가압·배연 설비 표기','방화구획 면적 표기, 방화문·방화셔터 등급 표기','소방차 도로·작업 공간, 소방관 진입 개구부','소방용 승강기, 지하층 별도 피난 계단','스프링클러·옥내소화전·화재감지·배연 계통 표기 누락','EV 주차·충전 구역의 방화 구획'],
  ref:['적용 기준 판(QCVN 06)은 처음 의견·심사를 받은 판을 따르는 것이 원칙이다. 어느 판 기준인지 도면에서 확인되면 적어라.','소방 높이 정의: 소방차 접근 도로 최저면에서 최상층 외벽 창 하단까지 (QCVN 04:2021)'],
  rule:'QCVN 06 조항 번호와 수치를 단정하지 마라. 기준 위반이 의심되면 "QCVN 06 관련 조항 확인 필요"로 적고, 도면에서 읽은 사실만 쓴다. 피난·방화 방식 변경이 보이면 permitImpact를 "소방 재심사 검토 필요"로 적어라.'},
 {k:'overview',t:'설계개요 추출',d:'개요표 값을 관리대장으로 옮기기',need:'개요표·면적표, 단위세대 면적표',out:['overview'],
  role:'자료 정리 담당',why:'판단 없이 도면의 개요 수치를 그대로 옮겨 단계별 비교의 기준값을 만든다. 가장 빠르고 저렴한 검토다.',
  steps:['개요표·면적표를 찾아 항목을 그대로 옮긴다.','같은 항목이 여러 곳에 있으면 모두 적고 값이 다르면 요약에 적는다.'],
  check:['대지·건축면적, 연면적(지상·지하), 건폐율, 용적률','동별 층수·높이','세대수·타입별 세대수·전용면적','주차대수(차량·오토바이·EV)'],
  ref:[],rule:'판단하지 말고 옮기기만 하라. 값이 다르면 둘 다 overview로 적고 source에 위치를 구분해 적어라.'}
];
const D_PI='"permitImpact":"없음|설계 조정|인허가 조정 검토 필요|소방 재심사 검토 필요|확인 필요"';
const D_OUT_FMT={
 issue:'{"kind":"issue","title":"","priority":"A|B|C","certainty":"확인된 불일치|오류 의심|설계사 확인 필요","tower":"","floor":"","grid":"","archRef":"도면번호·Rev·원본 파일·쪽","strRef":"비교 도면번호·Rev·원본 파일·쪽 또는 기준값 출처","archValue":"읽은 값","strValue":"비교 값","basis":"판단 근거(기준·규정 또는 도면 간 비교)",'+D_PI+',"commentKo":"","commentEn":"","impact":""}',
 comment:'{"kind":"comment","title":"","priority":"A|B|C","certainty":"오류 의심|설계사 확인 필요","tower":"","floor":"","grid":"","archRef":"근거 도면·쪽","basis":"",'+D_PI+',"commentKo":"","commentEn":"","impact":""}',
 overview:'{"kind":"overview","metric":"항목명","value":"","unit":"","tower":"","floor":"층 또는 타입","source":"도면번호·원본 파일·쪽·위치","revision":""}',
 change:'{"kind":"change","title":"변경 항목","before":"","after":"","fromRevision":"","toRevision":"","tower":"","floor":"","evidence":"도면번호·원본 파일·쪽·위치",'+D_PI+',"impact":"인허가: … / 공사비: 증가|감소|불확실 / 공기: …"}',
 followup:'{"kind":"followup","id":"기존 ID","result":"반영|부분반영|미반영|재발|확인 불가","revision":"확인한 Revision","evidence":"도면번호·원본 파일·쪽·위치"}'};
function dReqText(s,opt){
  const d=s.data,bd=d.baselineDrawing&&dRec(d.baselineDrawing),sel=D_RV.filter(r=>opt.types.indexOf(r.k)>=0);
  if(!sel.length)return '';
  // T005 fix1 (V1R1-03): 도면 목록 = dFinalSet 최종본만 (지난 도면 · 삭제됨 빼고), 최근 접수 먼저, 줄 글은 표시 조각 글 (dDrawOpt = 도면명 · dDrawText)
  const fsr=dFinalSet(s.id),draws=fsr.finals.filter(r=>r.data.discipline!=='OTHER').sort((a,b)=>{const x=dRecvDate(a.data),y=dRecvDate(b.data);return x<y?1:x>y?-1:0});
  const open=dBy(s.id,'issue').concat(dBy(s.id,'comment')).filter(r=>r.data.status!=='종결').sort((a,b)=>(a.data.priority||'Z')<(b.data.priority||'Z')?-1:a.id<b.id?-1:1);
  const outs=[...new Set(sel.flatMap(r=>r.out))],L=[],stg=opt.stage||d.baselineStage||'';
  L.push('너는 DECV(대우건설 베트남법인) CM팀의 설계도서 검토자다. 이번 검토에서 맡은 역할: '+sel.map(r=>r.role).filter((x,i,a)=>a.indexOf(x)===i).join(', ')+'. 베트남 공동주택·복합개발 현장 실무 기준으로, 첨부한 도면만 근거로 검토한다.');
  L.push('');L.push('[현장]');
  L.push('- '+s.id+(d.name&&d.name!==s.id?' '+d.name:'')+(d.subtitle?' ('+d.subtitle+')':''));
  L.push('- 검토 단계: '+(stg||'미지정')+(D_STAGE_AI[stg]?' · '+D_STAGE_AI[stg]:''));
  L.push('- 지정 기준본: '+(d.baselineStage||'미설정')+(d.baselineDate?' '+d.baselineDate:'')+(bd?' · '+bd.data.title+' '+bd.data.revision:''));
  if(opt.scope)L.push('- 검토 범위: '+opt.scope+' (이 범위 밖은 보지 마라)');
  if(opt.attach&&opt.attach.length){L.push('');L.push('[첨부 파일]');opt.attach.forEach(x=>L.push('- '+x));
    L.push('근거를 적을 때는 첨부 파일의 쪽이 아니라 위에 적힌 원본 파일명과 원본 쪽 번호로 적어라.')}
  if(opt.basis){L.push('');L.push('[승인 기준값] 사용자가 입력한 승인 도서·허가 값이다. 도면 값과 다르면 이 값을 기준으로 판단하라.');opt.basis.split('\n').map(x=>x.trim()).filter(Boolean).forEach(x=>L.push('- '+x))}
  sel.forEach((r,i)=>{L.push('');L.push('━━ 검토 '+(i+1)+'. '+r.t+' ━━');
    L.push('[목적] '+r.why);
    L.push('[읽는 순서]');r.steps.forEach((x,j)=>L.push('  '+(j+1)+') '+x));
    L.push('[점검 항목]');r.check.forEach(x=>L.push('  - '+x));
    if(r.ref.length){L.push('[참고 기준] 아래 값은 2026-12 기준으로 확인한 것이다. 적용 판이 다를 수 있으니 근거로 쓸 때 출처를 함께 적어라.');r.ref.forEach(x=>L.push('  - '+x))}
    L.push('[판단 규칙] '+r.rule)});
  if(opt.focus){L.push('');L.push('[중점 요청] '+opt.focus)}
  L.push('');L.push('[공통 원칙]');
  L.push('- 먼저 첨부 전체를 훑어 쪽별로 도면번호·제목·Revision을 확인하라. 읽지 못한 쪽, 해상도 때문에 판독이 어려운 곳은 요약에 밝혀라.');
  L.push('- 도면번호, 수치, Grid, 위치를 지어내지 마라. 모든 항목에 근거(도면번호·Revision·원본 파일·쪽·위치)를 달아라.');
  L.push('- 확인 상태: 확인된 불일치(두 근거의 값이 명확히 다름) / 오류 의심 / 설계사 확인 필요.');
  L.push('- 중요도: A(안전·인허가·공기에 중대 영향), B(공간·간섭·공사비 영향), C(치수·표기).');
  L.push('- 대표층만 보고 전체를 확인했다고 하지 마라. 같은 문제가 여러 층에 반복되면 한 항목으로 묶고 해당 층을 모두 적어라.');
  L.push('- 항목은 중요도 순으로 최대 40개. 사소한 표기 오류는 묶어서 적어라.');
  if(sel.some(r=>r.k==='follow')){L.push('');L.push('[미해결 의견 '+open.length+'건'+(open.length>80?', 중요도 순 80건':'')+']');
    open.slice(0,80).forEach(r=>{const x=r.data;L.push('- '+r.id+' ['+(x.priority||'-')+'] '+x.title+' · '+x.status+([x.tower,x.floor,x.grid].filter(Boolean).length?' · '+[x.tower,x.floor,x.grid&&'Grid '+x.grid].filter(Boolean).join(' '):''))})}
  else if(open.length&&outs.some(k=>k==='issue'||k==='comment')){L.push('');L.push('[이미 등록된 의견 '+open.length+'건, 같은 내용은 다시 적지 마라]');open.slice(0,40).forEach(r=>L.push('- '+r.id+' '+r.data.title))}
  if(draws.length){L.push('');L.push('[최종도면 '+draws.length+'건'+(draws.length>40?', 최근 접수 40건':'')+', 지난 도면 제외]');
    draws.slice(0,40).forEach(r=>{const x=r.data;L.push('- '+[x.discipline||'-',x.stage||'-'].join(' · ')+' · '+dDrawOpt(r,fsr.info[r.id]))})}
  L.push('');L.push('[출력 형식]');
  L.push('1) 검토 요약 (한국어): 실제 검토한 도면·층 / 검토하지 못한 범위와 이유 / 핵심 발견 3개 / 인허가·소방에 영향이 있는 항목 수.');
  L.push('2) 결과 항목을 아래 형식의 JSON 배열 하나로, ```json 코드 블록 하나에 담아라. 해당 없는 필드는 빈 문자열로 둔다.');
  outs.forEach(k=>L.push('   '+D_OUT_FMT[k]));
  L.push(opt.lang==='ko-en'?'3) commentEn에는 설계사에게 그대로 보낼 수 있는 영어 문장을 반드시 적어라.':'3) commentEn은 비워 둬도 된다.');
  L.push('찾은 것이 없으면 빈 배열 []을 내고, 요약에 그 이유를 적어라.');
  return L.join('\n');
}
/** AI 답변에서 JSON 배열을 찾아 등록할 형식으로 바꾼다 (issue·comment·overview·change·followup) */
function dParseAi(text){
  const m=/```(?:json)?\s*([\s\S]*?)```/i.exec(text);let raw=m?m[1]:text;
  const a=raw.indexOf('['),b=raw.lastIndexOf(']');if(a<0||b<a)throw new Error('JSON 배열을 찾지 못했습니다. AI 답변의 ```json 블록 전체를 붙여 넣으세요.');
  let arr;try{arr=JSON.parse(raw.slice(a,b+1))}catch(e){throw new Error('JSON 형식이 깨져 있습니다: '+e.message)}
  if(!Array.isArray(arr))throw new Error('배열 형식이 아닙니다.');
  const S=x=>typeof x==='string'?x.trim():x==null?'':String(x);
  return arr.filter(o=>o&&typeof o==='object').slice(0,200).map(o=>{const k=S(o.kind);
    if(k==='overview')return S(o.metric)&&S(o.value)?{kind:'overview',title:S(o.metric)+' = '+S(o.value)+(S(o.unit)?' '+S(o.unit):''),metric:S(o.metric),value:S(o.value),unit:S(o.unit),tower:S(o.tower),floor:S(o.floor),source:S(o.source)||'AI 검토',revision:S(o.revision),desc:S(o.source)}:null;
    if(k==='change')return S(o.title)?{kind:'change',title:S(o.title),before:S(o.before)||'-',after:S(o.after)||'-',fromRevision:S(o.fromRevision)||'미확인',toRevision:S(o.toRevision)||'미확인',tower:S(o.tower),floor:S(o.floor),evidence:S(o.evidence)||'AI 검토',pi:S(o.permitImpact),impact:[S(o.permitImpact)&&S(o.permitImpact)!=='없음'?'['+S(o.permitImpact)+']':'',S(o.impact)].filter(Boolean).join(' '),desc:S(o.before)+' → '+S(o.after)}:null;
    if(k==='followup'){const id=S(o.id);return id?{kind:'followup',id:id,title:id+' · '+S(o.result),result:S(o.result),revision:S(o.revision),evidence:S(o.evidence),desc:S(o.evidence)}:null}
    if(!S(o.title))return null;
    return {kind:k==='comment'?'comment':'issue',title:S(o.title).slice(0,200),priority:['A','B','C'].indexOf(S(o.priority).toUpperCase().charAt(0))>=0?S(o.priority).toUpperCase().charAt(0):'B',
      certainty:D_CERT.indexOf(S(o.certainty))>=0?S(o.certainty):'오류 의심',tower:S(o.tower),floor:S(o.floor),grid:S(o.grid),
      archValue:(S(o.archRef)?'['+S(o.archRef)+'] ':'')+S(o.archValue),strValue:(S(o.strRef)?'['+S(o.strRef)+'] ':'')+S(o.strValue),
      commentKo:S(o.commentKo)+(S(o.basis)?'\n근거: '+S(o.basis):''),commentEn:S(o.commentEn),pi:S(o.permitImpact),impact:[S(o.permitImpact)&&S(o.permitImpact)!=='없음'?'['+S(o.permitImpact)+']':'',S(o.impact)].filter(Boolean).join(' '),desc:S(o.commentKo)}}).filter(Boolean);
}
const D_KIND_KO={issue:'오류',comment:'검토의견',overview:'설계개요',change:'변경 이력',followup:'반영 확인'};
/** 여러 오류·의견을 1건으로 묶는다: 각 항목은 번호를 매겨 본문에 넣고, 원래 항목은 data.items에 보존 */
function dAiBundle(G,kind,title,bulk,who){
  const pri=G.map(x=>x.priority||'C').sort()[0],certs=G.map(x=>x.certainty);
  const cert=certs.every(c=>c==='확인된 불일치')?'확인된 불일치':certs.indexOf('오류 의심')>=0||certs.indexOf('확인된 불일치')>=0?'오류 의심':'설계사 확인 필요';
  const uniq=a=>[...new Set(a.filter(Boolean))].join(', ').slice(0,80);
  const loc=x=>[x.tower,x.floor,x.grid&&'Grid '+x.grid].filter(Boolean).join(' ');
  const ko=G.map((x,i)=>(i+1)+'. ['+(x.priority||'-')+'] '+x.title+(loc(x)?' ('+loc(x)+')':'')+(x.commentKo?'\n   '+x.commentKo.replace(/\r\n?|\n/g,'\n   '):'')+(x.note&&x.note!==bulk?'\n   담당자: '+String(x.note).replace(/\r\n?|\n/g,'\n    '):'')).join('\n');
  const en=G.filter(x=>x.commentEn).length?G.map((x,i)=>(i+1)+'. '+(x.commentEn||x.title)).join('\n'):'';
  const vals=(f)=>G.map((x,i)=>x[f]?(i+1)+'. '+x[f]:'').filter(Boolean).join('\n');
  return {kind:kind,title:(title||'AI 검토 묶음')+' ('+G.length+'건)',priority:pri,certainty:cert,tower:uniq(G.map(x=>x.tower)),floor:uniq(G.map(x=>x.floor)),grid:'',
    archValue:vals('archValue'),strValue:vals('strValue'),commentKo:ko,commentEn:en,impact:[...new Set(G.map(x=>x.impact).filter(Boolean))].join('\n'),
    note:bulk||'항목별 담당자 의견은 본문 참조',who:who,edited:G.some(x=>x.edited),
    items:G.map(x=>({title:x.title,priority:x.priority,certainty:x.certainty,tower:x.tower,floor:x.floor,grid:x.grid,commentKo:x.commentKo,commentEn:x.commentEn,impact:x.impact,archValue:x.archValue,strValue:x.strValue,note:x.note||''}))};
}
/** 가져온 항목을 저장할 기록으로 만든다 (여러 건을 한 번에 보냄) */
function dAiRecord(s,it,P){
  const src='AI 검토 '+dToday()+' · '+(P.name||'')+' 가져옴 · 사람 확인 전';
  if(it.kind==='followup'){const r0=dRec(it.id);if(!r0||r0.project!==s.id)throw new Error('이 현장에 없는 ID입니다');
    const line=dToday()+' AI 확인: '+it.result+(it.revision?' ('+it.revision+')':'')+(it.evidence?' · '+it.evidence:'');
    const nd=Object.assign({},r0.data,{aiFollow:(r0.data.aiFollow?r0.data.aiFollow+'\n':'')+line});
    return {record:dRecBody(r0,r0.id,s.id,r0.kind,nd),old:r0,ok:r0.id+'에 기록',line:line}}   // T007: baseUpdated (열 때의 updated), line = 같은 기록 합치기용
  let data;
  if(it.kind==='overview')data={metric:it.metric,value:it.value,unit:it.unit,tower:it.tower,floor:it.floor,source:it.source,revision:it.revision,notes:'',reviewerNote:it.note||'',reviewSource:src+(it.edited?' · 담당자 수정':'')};
  else if(it.kind==='change')data={title:it.title,before:it.before,after:it.after,fromRevision:it.fromRevision,toRevision:it.toRevision,tower:it.tower,floor:it.floor,evidence:it.evidence,impact:it.impact,reviewerNote:it.note||'',reviewSource:src+(it.edited?' · 담당자 수정':'')};
  else data={title:it.title,priority:it.priority,certainty:it.certainty,tower:it.tower,floor:it.floor,grid:it.grid,archValue:it.archValue,strValue:it.strValue,
    commentKo:it.commentKo,commentEn:it.commentEn,impact:it.impact,reviewerNote:it.note||'',status:'미조치',assignee:it.who||'',reviewSource:src+(it.items?' · '+it.items.length+'개 항목 묶음':'')+(it.edited?' · 담당자 수정':'')};
  if(it.items)data.items=it.items;
  return {record:{id:'',project:s.id,kind:it.kind,data:data}};
}
function dReview(box,s){
  const P=dP();
  const opt=DS.reqOpt&&DS.reqOpt.site===s.id?DS.reqOpt:(DS.reqOpt={site:s.id,types:[],scope:'',focus:'',lang:'ko',edited:false,attach:[]});
  if(!P.external&&dOnSiteReq(s.id)){dQuickClearUnseen(s.id);dUpdateQuickBadges()}
  const g=el('div','drv2'),L=el('div','drvcol'),R=el('div','drvcol');g.append(L,R);box.append(g);
  // ① 검토 종류 (왼쪽)
  const sec=el('section','dbox');const hd=el('div','dsec');hd.append(el('h3','','① 무엇을 검수할까요?'),el('span','note','한 번에 1~2개가 정확합니다'));sec.append(hd);
  const grid=el('div','drvgrid');
  D_RV.forEach(r=>{const w=el('label','drvopt');w.title='필요 도면: '+r.need;const c=el('input');c.type='checkbox';c.checked=opt.types.indexOf(r.k)>=0;
    c.onchange=()=>{opt.types=c.checked?opt.types.concat(r.k):opt.types.filter(x=>x!==r.k);w.classList.toggle('on',c.checked);upd()};w.classList.toggle('on',c.checked);
    w.append(c,el('span','','<b>'+esc(r.t)+'</b><small class="note">'+esc(r.d)+'</small>'));grid.append(w)});
  sec.append(grid);
  const ob=el('div','drvopts');
  const sc=el('input');sc.placeholder='대상 범위 (예: B동 3~5층)';sc.value=opt.scope;sc.setAttribute('aria-label','대상 범위');sc.oninput=()=>{opt.scope=sc.value.trim();upd()};
  const fc=el('input');fc.placeholder='중점 요청 (예: 램프 유효높이)';fc.value=opt.focus;fc.setAttribute('aria-label','중점 요청');fc.oninput=()=>{opt.focus=fc.value.trim();upd()};
  const lg=el('select');lg.setAttribute('aria-label','결과 언어');[['ko','결과: 한국어'],['ko-en','결과: 한국어 + 영어']].forEach(([v,l])=>{const o=el('option');o.value=v;o.textContent=l;lg.append(o)});lg.value=opt.lang;lg.onchange=()=>{opt.lang=lg.value;upd()};
  const sg=el('select');sg.setAttribute('aria-label','검토 단계');[['','검토 단계: 기준본 따름'],['MP','MP · 배치'],['CONCEPT','계획'],['BD','BD · 기본설계'],['TD','TD · 기술설계'],['ED','ED · 실시설계']].forEach(([v,l])=>{const o=el('option');o.value=v;o.textContent=l;sg.append(o)});sg.value=opt.stage||'';sg.onchange=()=>{opt.stage=sg.value;upd()};
  ob.append(sc,fc,lg,sg);sec.append(ob);
  const bk='decv_basis_'+s.id;if(opt.basis==null){try{opt.basis=localStorage.getItem(bk)||''}catch(e){opt.basis=''}}
  const bw=el('details','drvbasis');bw.open=!!opt.basis;const bsm=el('summary','','승인 기준값 입력 (선택) · 인허가 지표 정합성에 꼭 필요');
  const bt=el('textarea');bt.rows=4;bt.setAttribute('aria-label','승인 기준값');bt.value=opt.basis;
  bt.placeholder='승인 도서·허가의 값을 한 줄에 하나씩\n예) 1/500 승인: 대지 12,450㎡ / 건폐율 38% / 용적률 9.2 / 지상 35층·지하 3층\n예) 세대수 820 (A 420, B 400) / 주차 자동차 610대, 오토바이 1,640대';
  bt.oninput=()=>{opt.basis=bt.value.trim();try{localStorage.setItem(bk,bt.value)}catch(e){}upd()};
  bw.append(bsm,bt);sec.append(bw);L.append(sec);
  dPdfCut(L,s,opt,()=>upd());
  // 요청서 (오른쪽, 평소 접힘)
  const rq=el('section','dbox');const rh=el('div','dsec');const rinfo=el('span','note');
  const ta=el('textarea','dreq');ta.rows=18;ta.setAttribute('aria-label','검토 요청서');ta.hidden=true;ta.oninput=()=>{opt.edited=true;opt.text=ta.value;rs.hidden=false;info();if(DS.needUpd)DS.needUpd()};
  if(opt.edited&&opt.text!=null)ta.value=opt.text;   // T001-U15 · T008 R2(V1R2-06): 다른 탭에 다녀와도 직접 고친 요청서(빈 문자열 포함)를 유지
  const tg=dBtn('보기 · 고치기','icon',()=>{ta.hidden=!ta.hidden;tg.textContent=ta.hidden?'보기 · 고치기':'접기'});
  const rs=dBtn('자동 작성으로','icon',()=>{opt.edited=false;opt.text='';rs.hidden=true;upd()},'직접 고친 내용을 버리고 다시 만듭니다');rs.hidden=!opt.edited;
  const cp=dBtn('복사','icon',()=>dCopy(ta.value,'검토 요청서를 복사했습니다.'),'채팅으로 검토할 때 PDF와 함께 붙여 넣습니다');
  const js=dBtn('관리대장 JSON','icon',()=>{const recs=(DS.recs||[]).filter(r=>r.project===s.id&&dVis(r)).map(r=>{let d=r.data;if(dP().external){if(!d||typeof d!=='object'||Array.isArray(d))d={};else{d=Object.assign({},d);D_EXT_HIDE_KEYS.forEach(k=>{delete d[k]});D_EXT_PERSON.forEach(k=>{if(k in d)d[k]=dExtMaskName(d[k])});if('commentKo' in d)d.commentKo=dExtMaskKo(d.commentKo);if(r.kind==='overview'&&'notes' in d)d.notes=dExtMaskOvrNote(d.notes);if(Array.isArray(d.files))d.files=d.files.filter(f=>f&&typeof f==='object'&&!Array.isArray(f)).map(f=>{const o={};['id','name','size','type','path'].forEach(k=>{if(k in f)o[k]=f[k]});return o});if('finalOverride' in d){if(dFoOk(d))d.finalOverride={at:d.finalOverride.at};else delete d.finalOverride}}}return {id:r.id,kind:r.kind,data:d}});   // T002-V1D-02 · T013(K04 · K05): 외부 내려받기에서 내부 칸 · 사내 이름 · 사내 전용 4종 제외
      const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({site:s.id,exported:dToday(),records:recs},null,1)],{type:'application/json'}));a.download=s.id+'_관리대장_'+dToday()+'.json';document.body.append(a);a.click();a.remove()},'채팅 검토 때 함께 올리면 기존 ID를 정확히 참고합니다');
  rh.append(el('h3','','요청서'),rinfo,el('span','grow'),rs,tg,cp,js);rq.append(rh,ta);R.append(rq);
  function info(){const n=ta.value?ta.value.split('\n').length:0;rinfo.textContent=opt.types.length?(opt.edited?'직접 고침 · ':'자동 작성 · ')+n+'줄 · '+D_RV.filter(r=>opt.types.indexOf(r.k)>=0).map(r=>r.t).join(', '):'검토 종류를 고르면 자동으로 만들어집니다';
    [tg,cp].forEach(b=>b.disabled=!opt.types.length);if(!opt.types.length){ta.hidden=true;tg.textContent='보기 · 고치기'}}
  // 직접 고쳤으면 [첨부 파일]만 바꾼다
  function upd(){
    if(!ta.isConnected||DS.reqOpt!==opt)return;
    const auto=dReqText(s,opt);
    if(!opt.edited){ta.value=auto;info();if(DS.needUpd)DS.needUpd();return}
    if(!ta.value.trim()){opt.text=ta.value;info();if(DS.needUpd)DS.needUpd();return}
    ta.value=dMergeAttach(ta.value,auto);
    opt.text=ta.value;info();if(DS.needUpd)DS.needUpd()}
  DS._reqUpd={site:s.id,fn:upd};
  upd();
  let qbox=null;
  if(!P.external){
    qbox=el('section','dbox dqbox');qbox.hidden=true;R.append(qbox);
  }
  // ③ 결과 (오른쪽: 즉시 진행 바로 아래에 두어 부분 결과를 스크롤 없이 바로 확인, UX-02)
  const im=el('section','dbox');const ih=el('div','dsec');ih.append(el('h3','','③ 검토 결과'),el('span','note','골라서 등록 · "사람 확인 전" 상태로 들어갑니다'));im.append(ih);R.append(im);
  if(!P.external)dAiJobsBox(R,s);
  if(P.external){DS._quickView=null;DS.aiFill=null;im.append(el('div','note','외부 사용자는 검토 결과를 등록할 수 없습니다. 결과는 설계파트에 전달해 주세요.'));return}
  const sum=el('div','drvsum');sum.hidden=true;
  const msg=el('div','why');msg.setAttribute('role','status');
  const cntMsg=el('div','drvcnt','자동 검토가 끝나면 여기에 요약과 등록할 항목이 나옵니다.');
  const saveMsg=el('div','drvsave');saveMsg.hidden=true;
  msg.append(cntMsg,saveMsg);
  const clearSaveMsg=()=>{saveMsg.replaceChildren();saveMsg.hidden=true};
  function renderSave(rs,saveEl,svOpt){
    const target=saveEl||saveMsg;
    if(!target)return;
    target.replaceChildren();
    const sv=svOpt!==undefined?svOpt:(rs&&rs.saveState);
    if(!sv||(!sv.text&&!sv.warn&&!(sv.go&&sv.go.length))){target.hidden=true;return}
    if(sv.text)target.append(document.createTextNode(sv.text));
    if(sv.go&&sv.go.length){
      const go=el('div','rowx');
      sv.go.forEach(([k,l])=>go.append(dBtn(l,'',()=>dGoIssues(s,k))));
      target.append(go);
    }
    if(sv.warn)target.append(el('div','warn',esc(sv.warn)));
    target.hidden=false;
  }
  function applyRsSave(rs,sv){
    if(rs)rs.saveState=sv||null;
    if(im.isConnected&&pv.resState===rs){renderSave(rs,saveMsg,sv||null);return}
    const v=DS._quickView;
    if(rs&&v&&v.site===s.id&&v.im&&v.im.isConnected&&v.syncSave)v.syncSave(rs);
  }
  const pv=el('div');const run=dBtn('선택한 항목 등록','primary',()=>doImp());run.hidden=true;
  const raw=el('details','drvraw');const rsm=el('summary','','채팅 답변 붙여 넣기 · 원문 보기');
  const pa=el('textarea','dreq');pa.rows=8;pa.placeholder='Claude 대화창에서 받은 답변 전체를 붙여 넣고 "내용 확인"을 누르세요.';pa.setAttribute('aria-label','AI 검토 결과');
  raw.append(rsm,pa,dBtn('내용 확인','',()=>check()));
  im.append(sum,msg,pv,run,raw);
  let timDet=null;
  if(P.all){
    timDet=el('details','dtiming');
    const q0=dQuickGet(s.id);timDet.open=!!(q0&&q0.timingOpen);
    timDet.addEventListener('toggle',()=>{const qq=dQuickEnsure(s.id);qq.timingOpen=timDet.open});
    im.append(timDet);
  }
  const PRI=Object.keys(D_PRI);
  function syncAllChk(){
    if(!pv.ac)return;
    const pend=(pv.items||[]).filter(x=>!x.done);
    pv.ac.checked=pend.length>0&&pend.every(x=>x.checked!==false);
  }
  function syncCountMsg(){
    const L=pv.items||[];
    const rs=pv.resState;
    const q=dQuickGet(s.id);
    if(!L.length){
      if(q&&q.res&&q.res.summaries.length){cntMsg.textContent='등록할 항목이 없습니다. 위 요약만 확인하세요.'}
      else if(dSiteQuickAnyPending(s.id)){cntMsg.textContent='조각이 끝나는 순서대로 여기에 결과가 바로 쌓입니다.'}
      else{cntMsg.textContent='자동 검토가 끝나면 여기에 요약과 등록할 항목이 나옵니다.'}
      run.hidden=true;return;
    }
    const pend=L.filter(x=>!x.done);
    const doneN=L.length-pend.length;
    const selN=pend.filter(x=>x.chk&&x.chk.isConnected?x.chk.checked:x.checked!==false).length;
    const active=!!(q&&rs===q.res&&dSiteQuickAnyPending(s.id));
    if(!pend.length){
      cntMsg.textContent='전체 '+L.length+'건 등록 완료'+(active?' (나머지 조각 분석 중)':'')+'.';
    }else{
      const cnt={};pend.forEach(x=>{cnt[x.kind]=(cnt[x.kind]||0)+1});
      const kindTxt=Object.keys(cnt).map(k=>D_KIND_KO[k]+' '+cnt[k]+'건').join(' · ');
      cntMsg.textContent=selN+'건 선택 / 미등록 '+pend.length+'건 ('+kindTxt+')'+(doneN?' · 등록 완료 '+doneN+'건':'')+(active?' (나머지 조각 분석 중)':'')+'. 보낼 곳을 고르고, 틀린 항목은 체크를 빼세요. 오류·검토의견은 담당자 의견이 있어야 등록됩니다.';
    }
    run.hidden=false;run.disabled=!!(rs&&rs.saving)||selN===0;
  }
  function ensureTable(resState){
    if(pv.tbody&&pv.tbody.isConnected&&pv.resState===resState)return pv.tbody;
    pv.innerHTML='';
    const top=el('div','drvbulk');
    const who=el('input');who.placeholder='담당자';who.value=resState.who!=null?resState.who:(P.name||'');resState.who=who.value;who.setAttribute('aria-label','담당자');who.oninput=()=>{resState.who=who.value};
    const bulk=el('input');bulk.placeholder='일괄 담당자 의견 (항목별 의견이 없을 때 적용). 예) 도면 확인함, 설계사 회신 요청';bulk.value=resState.bulk||'';bulk.setAttribute('aria-label','일괄 담당자 의견');bulk.oninput=()=>{resState.bulk=bulk.value};
    const all=el('label','note');const ac=el('input');ac.type='checkbox';ac.checked=true;
    ac.onchange=()=>{const L=pv.items||[];L.forEach(it=>{if(!it.done){it.checked=ac.checked;if(it.chk)it.chk.checked=ac.checked;if(it.tr)it.tr.classList.toggle('drvoff',!ac.checked)}});syncCountMsg()};
    all.append(ac,' 전체 선택');
    const mode=el('select');mode.setAttribute('aria-label','등록 방식');[['each','등록 방식: 항목마다 따로'],['bundle','등록 방식: 보낼 곳별로 1건으로 묶기']].forEach(([v,l])=>{const o=el('option');o.value=v;o.textContent=l;mode.append(o)});
    mode.value=resState.mode||'each';
    const defTitle='AI 검토 '+dToday()+' · '+(D_RV.filter(r=>(opt.types||[]).indexOf(r.k)>=0).map(r=>r.t).join(', ')||'검토 결과');
    const btitle=el('input');btitle.setAttribute('aria-label','묶음 제목');btitle.value=resState.btitle!=null?resState.btitle:defTitle;resState.btitle=btitle.value;btitle.oninput=()=>{resState.btitle=btitle.value};
    const mhint=el('small','note','');
    const mupd=()=>{resState.mode=mode.value;btitle.hidden=mode.value!=='bundle';mhint.textContent=mode.value==='bundle'?'오류는 오류대장 1건, 검토의견은 검토의견 1건으로 묶고, 각 항목은 그 안에 번호를 매겨 넣습니다. 변경 이력·설계개요는 따로 등록됩니다.':'항목마다 따로 관리하고 종결합니다 (설계사 회신과 종결을 항목별로 할 때).'};
    mode.onchange=mupd;mupd();
    top.append(all,who,bulk);const top2=el('div','drvbulk2');top2.append(mode,btitle,mhint);pv.append(top,top2);
    const tb=el('table','dt');const th=el('tr');['','보낼 곳','내용 · 담당자 의견','중요도','위치'].forEach(x=>th.append(el('th','',x)));const thd=el('thead');thd.append(th);tb.append(thd);const bd=el('tbody');
    tb.append(bd);const w=el('div','dtwrap dimplist');w.append(tb);pv.append(w);
    pv.items=resState.items;pv.who=who;pv.bulk=bulk;pv.mode=mode;pv.btitle=btitle;pv.tbody=bd;pv.ac=ac;pv.resState=resState;
    renderSave(resState,saveMsg);
    return bd;
  }
  function appendRow(bd,it){
    if(it.checked===undefined)it.checked=true;
    if(it.note===undefined)it.note='';
    const tr=el('tr');if(it.sliceKey)tr.dataset.slice=it.sliceId||'';
    tr.classList.toggle('drvoff',!it.checked);it.tr=tr;
    const c=el('input');c.type='checkbox';c.checked=!!it.checked;c.disabled=!!it.done;c.setAttribute('aria-label',it.title);it.chk=c;
    c.onchange=()=>{it.checked=c.checked;tr.classList.toggle('drvoff',!c.checked);syncAllChk();syncCountMsg()};
    it.st=el('small',it.doneCls||'',esc(it.doneMsg||''));
    const td0=el('td');td0.append(c);
    const td1=el('td');
    if(it.kind==='issue'||it.kind==='comment'){const sel=el('select','drvdest');sel.setAttribute('aria-label','보낼 곳');[['issue','오류대장'],['comment','검토의견']].forEach(([v,l])=>{const o=el('option');o.value=v;o.textContent=l;sel.append(o)});sel.value=it.kind;sel.onchange=()=>{it.kind=sel.value;syncCountMsg()};td1.append(sel)}
    else td1.append(el('span','',esc(D_KIND_KO[it.kind])));
    const td2=el('td');const ttl=el('div');
    const ds=el('small','note',esc((it.commentKo||it.desc||'').slice(0,160)));
    const nt=el('div','drvnote');
    td2.append(ttl,ds);if(it.pi&&it.pi!=='없음')td2.append(el('br'),el('span','drvpi',esc(it.pi)));
    const td3=el('td');const td4=el('td');
    const ed=el('tr','drvedit');ed.hidden=!it.edOpen;const etd=el('td');etd.colSpan=5;ed.append(etd);
    const refresh=()=>{
      ttl.innerHTML=(it.sliceLabel?'<span class="drvtag drvslicetag">'+esc(it.sliceLabel)+'</span>':'')+'<b>'+esc(it.title)+'</b>'+(it.edited?' <span class="drvtag">수정함</span>':'');
      ds.textContent=(it.commentKo||it.desc||'').slice(0,160);
      td3.innerHTML=it.priority?esc(D_PRI[it.priority]||it.priority)+'<br><small>'+esc(it.certainty)+'</small>':esc(it.result||'');
      td4.textContent=[it.tower,it.floor,it.grid&&'Grid '+it.grid].filter(Boolean).join(' ')||'-';
      nt.hidden=!it.note;nt.textContent=it.note?'담당자 의견: '+it.note:'';
    };
    refresh();
    it.refreshRow=refresh;
    const isIC=it.kind==='issue'||it.kind==='comment';
    const fl=[['title','제목',0]];
    if(isIC)fl.push(['priority','중요도','pri'],['certainty','확인 상태','cert'],['tower','동'],['floor','층'],['grid','Grid / 위치'],['commentKo','검토의견 (한국어)',1],['commentEn','검토의견 (English)',1],['impact','영향 / 설계사 확인 요청',1]);
    else if(it.kind==='change')fl.push(['before','변경 전',1],['after','변경 후',1],['impact','영향',1]);
    else if(it.kind==='overview')fl.push(['value','값'],['unit','단위'],['source','출처']);
    const gf=el('div','drvform');
    fl.forEach(([k,l,tp])=>{const w=el('label','');w.append(el('span','note',esc(l)));let f;
      if(tp==='pri'){f=el('select');PRI.forEach(x=>{const o=el('option');o.value=x;o.textContent=D_PRI[x];f.append(o)})}
      else if(tp==='cert'){f=el('select');D_CERT.forEach(x=>{const o=el('option');o.value=x;o.textContent=x;f.append(o)})}
      else if(tp===1){f=el('textarea');f.rows=2;w.className='wide'}else f=el('input');
      if(k==='title')w.className='wide';
      f.value=it[k]||'';f.oninput=f.onchange=()=>{it[k]=f.value;it.edited=true;refresh()};w.append(f);gf.append(w)});
    if(it.kind!=='followup'){const w=el('label','wide');w.append(el('span','note','담당자 의견'+(isIC?' (오류·검토의견은 필수: 맞는 지적인지, 설계사에게 무엇을 요청할지)':'')));
      const f=el('textarea');f.rows=2;f.setAttribute('aria-label','담당자 의견');f.value=it.note||'';f.oninput=()=>{it.note=f.value.trim();refresh()};w.append(f);gf.append(w);it.noteEl=f}
    const eb=dBtn(it.edOpen?'접기':'고치기 · 의견','icon',()=>{it.edOpen=ed.hidden;ed.hidden=!it.edOpen;eb.textContent=ed.hidden?'고치기 · 의견':'접기';if(!ed.hidden&&it.noteEl)it.noteEl.focus()});
    etd.append(gf,dBtn('닫기','icon',()=>{it.edOpen=false;ed.hidden=true;eb.textContent='고치기 · 의견'}));
    td2.append(nt,el('div','rowx drvrowact'));td2.lastChild.append(eb,it.st);
    tr.append(td0,td1,td2,td3,td4);bd.append(tr,ed);
  }
  function renderSummaries(list){
    if(!list||!list.length){sum.textContent='';sum.hidden=true;return}
    sum.textContent=list.map(x=>(x.label?'['+x.label+']\n':'')+x.text).join('\n\n');
    sum.hidden=false;
  }
  function renderRaw(parts){
    if(document.activeElement===pa)return;
    if(!parts||!parts.length)return;
    pa.value=parts.map(x=>(x.label?'=== '+x.label+' ===\n':'')+x.text).join('\n\n');
  }
  function renderFullRes(resState){
    pv.innerHTML='';pv.tbody=null;pv.items=[];pv.ac=null;pv.resState=resState||null;pv.manualMsg=false;run.hidden=true;clearSaveMsg();
    if(!resState){renderSummaries([]);syncCountMsg();return}
    renderSummaries(resState.summaries);
    renderRaw(resState.rawParts);
    if(resState.items.length){
      const bd=ensureTable(resState);
      resState.items.forEach(it=>appendRow(bd,it));
      syncAllChk();
    }else{
      renderSave(resState,saveMsg);
    }
    syncCountMsg();
  }
  const viewRef={
    site:s.id,im:im,qbox:qbox,timDet:timDet,
    reset:()=>{const q=dQuickGet(s.id);if(document.activeElement!==pa)pa.value='';renderFullRes(q?q.res:null)},
    append:(resState,newItems)=>{
      pv.manualMsg=false;
      renderSummaries(resState.summaries);
      renderRaw(resState.rawParts);
      const switched=pv.resState!==resState;
      if(switched||!pv.tbody||!pv.tbody.isConnected){
        if(resState.items.length){
          const bd=ensureTable(resState);
          resState.items.forEach(it=>appendRow(bd,it));
          syncAllChk();
        }else{
          pv.innerHTML='';pv.tbody=null;pv.items=[];pv.ac=null;pv.resState=resState;
          if(switched)renderSave(resState,saveMsg);
        }
      }else if(newItems&&newItems.length){
        pv.items=resState.items;
        newItems.forEach(it=>appendRow(pv.tbody,it));
        syncAllChk();
      }
      syncCountMsg();
    },
    drawBox:()=>{dQuickRenderBox(s.id,qbox);if(timDet)dAiTimingFill(s.id,timDet);const qq=dQuickGet(s.id);if((qq&&pv.resState===qq.res)||(!pv.resState&&!pv.manualMsg))syncCountMsg()},
    hasUndone:()=>!!(pv.isConnected&&pv.resState&&Array.isArray(pv.resState.items)&&pv.resState.items.some(it=>!it.done)),
    syncSave:targetRs=>{if(pv.isConnected&&pv.resState===targetRs)renderSave(targetRs,saveMsg)},
    sync:targetRs=>{const qq=dQuickGet(s.id);if(qq&&pv.resState===qq.res&&(!targetRs||targetRs===qq.res)){syncAllChk();syncCountMsg();renderSave(qq.res,saveMsg)}}
  };
  DS._quickView=viewRef;
  // 기존 DS.quick 상태 즉시 복원
  const qCur=dQuickGet(s.id);
  if(qCur){
    dQuickRenderBox(s.id,qbox);
    if(qCur.res&&(qCur.res.items.length||qCur.res.summaries.length||qCur.res.rawParts.length||qCur.slices.length||qCur.cutting))renderFullRes(qCur.res);
  }
  if(timDet)dAiTimingFill(s.id,timDet);
  // 새로 고침 뒤 메모리에 없고 localStorage 에 저장된 review 가 있을 때만 d_ai_slices 이어 보기 · 탭 복귀 시 이어 보기 진행 중 조각 폴링 재개
  if(!qCur||(!qCur.review&&!qCur.resumed)){
    if(dOnSiteReq(s.id))dQuickAutoResume(s.id,qbox);
  }else if(qCur.review&&dOnSiteReq(s.id)&&dSiteQuickResumeActive(s.id)){
    const waitMs=qCur.pollDelayMs||5000;
    const elapsed=Date.now()-(qCur.lastSliceFetchAt||0);
    if(elapsed>=waitMs)dQuickFetchSlices(s.id,qCur.review,qbox,false);
    else dQuickSchedulePoll(s.id,qCur.review,qbox,Math.max(200,waitMs-elapsed));
  }

  DS.aiFill=(t,site)=>{if((site&&site!==s.id)||!dOnSiteReq(s.id)||!im.isConnected||!pv.isConnected)return false;pa.value=t;raw.open=false;check();im.scrollIntoView({behavior:'smooth',block:'start'});return true};
  function check(){cntMsg.textContent='';clearSaveMsg();pv.innerHTML='';pv.tbody=null;pv.items=[];pv.ac=null;pv.resState=null;pv.manualMsg=false;run.hidden=true;sum.hidden=true;
    const t=pa.value||'';const cut=t.search(/```/);const sm=(cut>=0?t.slice(0,cut):'').trim();
    if(sm){sum.textContent=sm;sum.hidden=false}
    let L;try{L=dParseAi(t)}catch(e){pv.manualMsg=true;cntMsg.textContent=e.message;return}
    if(!L.length){pv.manualMsg=true;cntMsg.textContent='등록할 항목이 없습니다. 위 요약만 확인하세요.';return}
    L.forEach(it=>{it.checked=true;it.note='';it.edited=false;it.done=false;it.doneMsg='';it.doneCls='';it.edOpen=false});
    const mRes={source:'manual',summaries:sm?[{key:'manual',label:'',text:sm}]:[],items:L,rawParts:[{key:'manual',label:'',text:t}],
      who:null,bulk:'',mode:'each',btitle:null,saving:false,saveState:null,addedKeys:new Set()};
    const bd=ensureTable(mRes);
    L.forEach(it=>appendRow(bd,it));
    syncAllChk();syncCountMsg()}
  async function doImp(){
    const rs=pv.resState;
    const isLive=()=>im.isConnected&&pv.resState===rs;
    if(rs&&rs.saving)return;
    if(rs&&pv.items!==rs.items)pv.items=rs.items;
    const L=(pv.items||[]).filter(it=>it.chk&&it.chk.isConnected&&it.chk.checked&&!it.done);
    if(!L.length){applyRsSave(rs,{text:'등록할 항목을 고르세요.'});return}
    const bulk=pv.bulk.value.trim(),who=pv.who.value.trim(),modeVal=pv.mode.value,btitleVal=pv.btitle.value.trim();
    const miss=L.filter(it=>(it.kind==='issue'||it.kind==='comment')&&!it.note&&!bulk);
    if(miss.length){miss.forEach(it=>{it.doneMsg='담당자 의견 필요';it.doneCls='warn';if(it.st){it.st.textContent='담당자 의견 필요';it.st.className='warn'}});
      applyRsSave(rs,{text:'담당자 의견이 없는 항목이 '+miss.length+'건 있습니다. 항목별로 적거나 위 "일괄 담당자 의견"을 채우세요.'});
      const f=miss[0];if(f.tr&&f.tr.nextSibling&&f.tr.nextSibling.hidden)f.tr.querySelector('.drvrowact button').click();if(f.tr)f.tr.scrollIntoView({behavior:'smooth',block:'center'});return}
    if(rs)rs.saving=true;
    run.disabled=true;applyRsSave(rs,null);
    let finished=false;
    const myGen=typeof BRD_SESSION_GEN==='number'?BRD_SESSION_GEN:0;
    try{
      /* T010 (V1R4B-03): 반영 확인 대상 기록이 먼저 보여 주기 저장 중이면 먼저 배출하고 확정판에 이어 붙인다. 배출이 실패하면 등록하지 않는다 */
      {const optIds=[...new Set(L.filter(it=>it.kind==='followup'&&dIsOptSaving(it.id)).map(it=>it.id))];
        if(optIds.length){const roll0=optIds.map(id=>D_OPT_ROLL_SEQ[id]||0);
          applyRsSave(rs,{text:'앞선 수정 저장 완료 대기 중'});
          await dOptFlushNow();
          if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))||!Array.isArray(DS.recs)))return;
          const failIds=optIds.filter((id,k)=>dIsOptSaving(id)||(D_OPT_ROLL_SEQ[id]||0)!==roll0[k]||!dRec(id));
          if(failIds.length){const fm='앞선 수정 저장이 완료되지 않아 등록하지 않았습니다. 확인 뒤 다시 등록해 주세요.';
            L.filter(it=>it.kind==='followup'&&failIds.indexOf(it.id)>=0).forEach(m=>{m.doneMsg=fm;m.doneCls='warn';if(m.st){m.st.textContent=fm;m.st.className='warn'}});
            applyRsSave(rs,{text:fm});finished=true;setSave(fm,true);return}}}
      let ok=0,bad=0;const cnt={};
      L.forEach(it=>{it.note=it.note||bulk;it.who=who});
      let units=L.map(it=>({it:it,members:[it]}));
      if(modeVal==='bundle'){units=[];const grp={issue:[],comment:[]};
        L.forEach(it=>{if(grp[it.kind])grp[it.kind].push(it);else units.push({it:it,members:[it]})});
        const both=grp.issue.length&&grp.comment.length;
        Object.keys(grp).forEach(k=>{const G=grp[k];if(!G.length)return;if(G.length===1){units.push({it:G[0],members:G});return}
          units.push({it:dAiBundle(G,k,(btitleVal||(both?'AI 검토 묶음':''))+(both?(k==='issue'?' · 오류':' · 검토의견'):''),bulk,who),members:G})})}
      const jobs=[];units.forEach(u=>{try{jobs.push({it:u.it,members:u.members,r:dAiRecord(s,u.it,P)})}catch(e){u.members.forEach(m=>{m.doneMsg=e.message;m.doneCls='warn';if(m.st){m.st.textContent=e.message;m.st.className='warn'}});bad++}});
      /* T007: 한 묶음 안 같은 기록 (AI 후속 확인 여러 줄) 은 한 건으로 합쳐 보낸다 (API_CHANGES_R02 2절 : 따로 보내면 둘째 건이 STALE) */
      {const byId=new Map();for(let k=0;k<jobs.length;k++){const j=jobs[k],id=j.r.old&&j.r.record.id;if(!id)continue;const f=byId.get(id);
        if(!f){byId.set(id,j);continue}
        f.r.record.data.aiFollow+='\n'+j.r.line;f.members=f.members.concat(j.members);f.extra=(f.extra||0)+1;jobs.splice(k,1);k--}}
      let staleN=0,staleTxt=[],staleE=null;const staleBy=new Set();
      for(let i=0;i<jobs.length;i+=50){const part=jobs.slice(i,i+50);applyRsSave(rs,{text:(i+part.length)+' / '+jobs.length+' 등록 중 (한 번에 보냄)'});
        let res;try{res=(await dApiSave('d_save_many',{records:part.map(j=>j.r.record)})).results}catch(e){if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;part.forEach(j=>{j.members.forEach(m=>{m.doneMsg=e.message;m.doneCls='warn';if(m.st){m.st.textContent=e.message;m.st.className='warn'}});bad++});continue}
        if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))||!Array.isArray(DS.recs)))return;
        part.forEach((j,k)=>{const x=res[k]||{},it=j.it;
          if(x.code==='STALE'||x.code==='REV_REQUIRED'){const e={code:x.code,message:x.error,resp:x};staleE=staleE||e;staleBy.add(String(x.by||'').trim());   // T007: 건별 거절. 이 항목은 등록되지 않음 (체크 그대로, 새로 고친 뒤 다시 등록)
            const sm=staleMsg(e,x);j.members.forEach(m=>{m.doneMsg=sm;m.doneCls='warn';if(m.st){m.st.textContent=sm;m.st.className='warn'}});staleN+=j.members.length;staleTxt=staleTxt.concat(j.members.map(m=>(m.id||j.r.record.id)+' : '+(m.result||m.title||'')+(m.revision?' ('+m.revision+')':'')+(m.evidence?' · '+m.evidence:'')));bad++;return}
          if(x.error){j.members.forEach(m=>{m.doneMsg=x.error;m.doneCls='warn';if(m.st){m.st.textContent=x.error;m.st.className='warn'}});bad++;return}
          if(j.r.old){const oi=DS.recs.indexOf(j.r.old);if(oi>=0)DS.recs[oi]=x.record;else DS.recs.push(x.record)}else DS.recs.push(x.record);
          j.members.forEach(m=>{const dm=j.r.ok||(j.members.length>1?'묶음 '+x.record.id+'에 포함':'등록됨 '+x.record.id);m.done=true;m.doneMsg=dm;m.doneCls='ok';if(m.st){m.st.textContent=dm;m.st.className='ok'}if(m.chk)m.chk.disabled=true});
          ok++;cnt[it.kind]=(cnt[it.kind]||0)+1})}
      if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))||!Array.isArray(DS.recs)))return;
      if(ok){dFinalReset();if(typeof brdCacheSaveDs==='function')brdCacheSaveDs()}
      const kindPart=ok?' ('+Object.keys(cnt).map(k=>(k==='issue'?'오류대장':D_KIND_KO[k])+' '+cnt[k]).join(', ')+')':'';
      const sumTxt='등록 '+ok+'건'+(modeVal==='bundle'?' (묶음 포함)':'')+kindPart+(bad?', 실패 '+bad+'건':'')+'.';
      const goKinds=ok?[['issue','오류대장 보기'],['comment','검토의견 보기']].filter(([k])=>cnt[k]):[];
      const staleWarn=staleN?'다른 사람이 먼저 고친 기록 '+staleN+'건은 등록하지 않았습니다. [새로 고침] 뒤 [등록] 을 다시 누르면 새 내용에 이어 붙입니다.':'';
      applyRsSave(rs,{text:sumTxt,go:goKinds,warn:staleWarn});
      finished=true;
      setSave('AI 검토 결과 '+ok+'건을 등록했습니다.');
      if(staleN){
        if(staleBy.size>1&&staleE.code==='STALE'){const nm=[...staleBy];staleE={code:'STALE',message:staleE.message,resp:{by:nm.indexOf('')<0?nm.join(' · '):''}}}   // T007 fix2 (V1R2-09): 먼저 고친 사람이 여럿이면 첫 사람 이름 하나로 묶지 않는다
        dStaleTop(staleE,'AI 검토 결과 중 등록하지 못한 '+staleN+'건\n'+staleTxt.join('\n'),async()=>{if(!await dReload())return false;setSave('새 내용을 불러왔습니다. 가져온 목록은 그대로이니 [등록] 을 다시 누르세요.');return true})}
    }finally{
      if(rs)rs.saving=false;
      if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;
      if(!finished)applyRsSave(rs,null);
      if(isLive()){syncAllChk();syncCountMsg()}
      else if(DS._quickView&&DS._quickView.site===s.id&&DS._quickView.im&&DS._quickView.im.isConnected&&DS._quickView.sync)DS._quickView.sync(rs);
    }}
}

/* ---------- 검토용 PDF 만들기: 필요한 쪽만 100쪽 이하로 잘라 AI에 첨부 ----------
 * 채팅 첨부 PDF는 100쪽 이하일 때만 그림까지 분석되므로 쪽을 골라 나눈다. 브라우저 안에서만 처리. */
let D_PDFLIB=null;
function dPdfLib(){
  if(window.PDFLib)return Promise.resolve(window.PDFLib);if(D_PDFLIB)return D_PDFLIB;
  const urls=['https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js','https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js'];
  D_PDFLIB=new Promise((ok,no)=>{let i=0;const next=()=>{if(i>=urls.length){D_PDFLIB=null;no(new Error('PDF 도구를 불러오지 못했습니다. 인터넷 연결을 확인하세요.'));return}
    const sc=document.createElement('script');sc.src=urls[i++];sc.onload=()=>window.PDFLib?ok(window.PDFLib):next();sc.onerror=()=>{sc.remove();next()};document.head.append(sc)};next()});
  return D_PDFLIB;
}
/** "1-12, 40~55, 60" → [1..12, 40..55, 60] (입력 순서 유지, 중복 제거) */
function dRange(txt,max){const out=[],bad=[];
  String(txt||'').replace(/전체/g,'1-'+max).split(/[,\s]+/).filter(Boolean).forEach(t=>{const m=/^(\d+)(?:[-~](\d+))?$/.exec(t);if(!m){bad.push(t);return}
    let a=+m[1],b=m[2]?+m[2]:a;if(a>b){const z=a;a=b;b=z}if(a<1||b>max){bad.push(t);return}for(let i=a;i<=b;i++)out.push(i)});
  return {pages:[...new Set(out)],bad:bad}}
function dRangeText(arr){const r=[];let a=null,b=null;arr.forEach(n=>{if(a===null){a=b=n}else if(n===b+1)b=n;else{r.push(a===b?a:a+'-'+b);a=b=n}});if(a!==null)r.push(a===b?a:a+'-'+b);return r.join(', ')}
/** 고른 쪽들을 maxPages 단위로 묶어 PDF 만들기 (브라우저 안) → [{name,blob,size,count,segs,map}] */
async function dBuildOuts(files,maxPages,base,onMsg){
  const L=await dPdfLib(),outs=[];let cur=null;
  const flush=async()=>{if(!cur)return;onMsg&&onMsg('파일 '+(outs.length+1)+' 저장 중');const blob=new Blob([await cur.doc.save({useObjectStreams:true})],{type:'application/pdf'});
    outs.push({blob:blob,size:blob.size,count:cur.count,segs:cur.segs});cur=null};
  for(const f of files){onMsg&&onMsg(f.name+' 여는 중 ('+dSize(f.size)+')');
    const src=await L.PDFDocument.load(await f.file.arrayBuffer(),{ignoreEncryption:true,updateMetadata:false});let rest=f.pages.slice();
    while(rest.length){if(!cur)cur={doc:await L.PDFDocument.create(),count:0,segs:[]};
      const take=rest.splice(0,maxPages-cur.count);onMsg&&onMsg(f.name+'에서 '+take.length+'쪽 옮기는 중');
      (await cur.doc.copyPages(src,take.map(n=>n-1))).forEach(x=>cur.doc.addPage(x));
      cur.segs.push({name:f.name,src:take,from:cur.count+1,to:cur.count+take.length});cur.count+=take.length;if(cur.count>=maxPages)await flush()}}
  await flush();
  return outs.map((o,i)=>Object.assign(o,{name:base+(outs.length>1?'_'+(i+1)+'of'+outs.length:'')+'.pdf',map:dSegMap(o.segs)}));
}
/* ---------- AI 즉시 검토 상수 · 요청서 분리 · 스트리밍 자르기 · 동시 실행 (T008 · T160 · T018 Opus 단일/$300) ---------- */
const D_AI_MODEL='claude-opus-5-6',D_AI_LIMIT_DEF=300;
const D_AI_PRICE={'claude-opus-5-6':[5,25],'claude-opus-5-5':[4,20]};
function dAiModelLabel(m,short){
  const s=String(m||'').trim();
  if(!s)return 'Opus';
  if(/opus/i.test(s)){if(short)return 'Opus';const v=s.replace(/^claude-opus-?/i,'').replace(/-/g,'.');return v?'Opus '+v:'Opus'}
  if(/sonnet/i.test(s)){if(short)return 'Sonnet';const v=s.replace(/^claude-sonnet-?/i,'').replace(/-/g,'.');return v?'Sonnet '+v:'Sonnet'}
  return s;
}
const D_AI_KIND_OUT={overview:8000,quality:12000,follow:12000,pair:16000,change:16000,cost:16000,mep:16000,permit:20000,pccc:20000};
const D_AI_KIND_DEF=20000;
const D_AI_Q_PAGES=30,D_AI_Q_BYTES=20*1048576,D_AI_Q_INLINE=8*1048576,D_AI_Q_B64=Math.ceil(8*1048576/3)*4+4,D_AI_Q_PROMPT=60000,D_AI_Q_CONC=4,D_AI_Q_MAX_RETRY=3;
const D_AI_RETRY_DEF={AI_BUSY:15,AI_LOCK:10,AI_SHEET:10,AI_RATE:20,AI_OVERLOAD:30,AI_TIMEOUT:10,AI_BAD_RESP:10,AI_DRIVE:10};
const D_AI_REV_RE=/^[A-Za-z0-9_.-]{1,64}$/,D_AI_SLICE_RE=/^[A-Za-z0-9_-]{1,16}$/;
const D_ATTACH_RE=/\n*\[첨부 파일\][\s\S]*?원본 쪽 번호로 적어라\.\n*/g;
const dSafeNum=v=>{if(v==null||v===''||typeof v==='boolean')return null;const n=Number(v);return Number.isFinite(n)?n:null};
const dSafeMs=v=>{const n=dSafeNum(v);return n!=null?Math.round(n):null};
let D_Q_TIMER=null;

function dAiKindOut(types){
  const ks=(types||[]).filter(k=>D_AI_KIND_OUT[k]);
  return ks.length?Math.max(...ks.map(k=>D_AI_KIND_OUT[k])):D_AI_KIND_DEF;
}
function dAiEstLine(n,model,speed,types,promptLen,bad){
  if(!n)return 'PDF를 먼저 고르세요';
  if(model==='chat')return n+'쪽'+(bad?' · 잘못된 쪽 범위':'');
  const p=D_AI_PRICE[model]||D_AI_PRICE[D_AI_MODEL];
  const outTok=dAiKindOut(types);
  const pLen=Math.max(0,Number(promptLen)||0);
  let txt='';
  if(speed==='batch'){
    const cost=((n*4500+20000)*p[0]+outTok*p[1])/1e6*0.5;
    txt=n+'쪽 · 예상 약 10~60분 (최대 24시간) · 예상 최대 약 $'+cost.toFixed(2)+' (배치 50% 할인)';
  }else{
    const k=Math.max(1,Math.ceil(n/D_AI_Q_PAGES));
    const waves=Math.ceil(k/D_AI_Q_CONC);
    const estT=waves===1?'약 30~90초':'약 '+waves+'~'+(waves*2)+'분';
    const cost=((n*4500+k*(20000+pLen))*p[0]+k*outTok*p[1])/1e6;
    txt=n+'쪽 (조각 '+k+'개) · 예상 '+estT+' · 예상 최대 약 $'+cost.toFixed(2)+' (즉시 정가)';
  }
  if(n>600)txt+=' · 자동 검토는 한 번에 600쪽까지';
  if(bad)txt+=' · 잘못된 쪽 범위';
  return txt;
}
function dSegsSlice(segs,a,b){
  const r=[];let k=1;
  (segs||[]).forEach(g=>{const x=Math.max(a,g.from),y=Math.min(b,g.to);if(x>y)return;
    r.push({name:g.name,src:g.src.slice(x-g.from,y-g.from+1),from:k,to:k+y-x});k+=y-x+1});
  return r;
}
/** 30쪽·20MB 이하 조각을 하나 만들 때마다 즉시 onSlice(piece)를 부르고 setTimeout(0)으로 양보해 앞 조각부터 바로 전송·분석 */
async function dCutSlicesStream(files,maxPages,maxBytes,base,onSlice,onMsg,shouldStop){
  const stop=()=>!!(shouldStop&&shouldStop());
  const L=await dPdfLib(),tick=()=>new Promise(z=>setTimeout(z,0));
  if(stop())return 0;
  let seq=0,cur=null;
  const emit=piece=>{if(stop())return;seq++;piece.seq=seq;if(!piece.name)piece.name=base+'_p'+seq+'.pdf';piece.map=dSegMap(piece.segs||[]);if(onSlice)onSlice(piece)};
  const splitDoc=async(srcDoc,a,b,origSegs,overheadMs)=>{
    if(stop())return;
    onMsg&&onMsg('크기 초과 조각 '+a+'~'+b+'쪽 나누는 중');
    const st0=performance.now();
    const sub=await L.PDFDocument.create();
    const idxs=Array.from({length:b-a+1},(_,i)=>a-1+i);
    (await sub.copyPages(srcDoc,idxs)).forEach(p=>sub.addPage(p));
    if(stop())return;
    const bytes=await sub.save({useObjectStreams:true});
    if(stop())return;
    const blob=new Blob([bytes],{type:'application/pdf'});
    const subSegs=dSegsSlice(origSegs,a,b);
    const stepMs=performance.now()-st0+(overheadMs||0);
    if(blob.size<=maxBytes){emit({blob:blob,size:blob.size,count:b-a+1,segs:subSegs,cutMs:Math.round(stepMs)});await tick();return}
    if(a===b){
      const fn=subSegs[0]?subSegs[0].name+' '+dRangeText(subSegs[0].src)+'쪽':(a+'쪽');
      emit({blob:null,size:blob.size,count:1,segs:subSegs,cutMs:Math.round(stepMs),err:fn+' 한 장이 '+Math.round(maxBytes/1048576)+'MB를 넘어 보낼 수 없습니다 ('+dSize(blob.size)+').'});
      await tick();return;
    }
    const m=Math.floor((a+b)/2);
    await splitDoc(srcDoc,a,m,origSegs,stepMs);
    if(stop())return;
    await splitDoc(srcDoc,m+1,b,origSegs,0);
  };
  const flush=async()=>{
    if(!cur||stop())return;
    const c=cur;cur=null;
    onMsg&&onMsg('조각 '+(seq+1)+' 저장 중 ('+c.count+'쪽)');
    const bytes=await c.doc.save({useObjectStreams:true});
    if(stop())return;
    const blob=new Blob([bytes],{type:'application/pdf'});
    if(blob.size<=maxBytes){emit({blob:blob,size:blob.size,count:c.count,segs:c.segs,cutMs:Math.round(performance.now()-c.t0)});await tick();return}
    if(c.count<=1){
      const fn=c.segs[0]?c.segs[0].name+' '+dRangeText(c.segs[0].src)+'쪽':'1쪽';
      emit({blob:null,size:blob.size,count:c.count,segs:c.segs,cutMs:Math.round(performance.now()-c.t0),err:fn+' 한 장이 '+Math.round(maxBytes/1048576)+'MB를 넘어 보낼 수 없습니다 ('+dSize(blob.size)+').'});
      await tick();return;
    }
    const srcDoc=await L.PDFDocument.load(bytes,{ignoreEncryption:true,updateMetadata:false});
    if(stop())return;
    const preMs=performance.now()-c.t0;
    const m=Math.floor(c.count/2);
    await splitDoc(srcDoc,1,m,c.segs,preMs);
    if(stop())return;
    await splitDoc(srcDoc,m+1,c.count,c.segs,0);
  };
  for(const f of files){
    if(stop())break;
    onMsg&&onMsg(f.name+' 여는 중 ('+dSize(f.size)+')');
    const src=await L.PDFDocument.load(await f.file.arrayBuffer(),{ignoreEncryption:true,updateMetadata:false});
    if(stop())break;
    let rest=f.pages.slice();
    while(rest.length){
      if(stop())break;
      if(!cur)cur={doc:await L.PDFDocument.create(),count:0,segs:[],t0:performance.now()};
      const take=rest.splice(0,maxPages-cur.count);
      onMsg&&onMsg(f.name+'에서 '+take.length+'쪽 자르는 중');
      (await cur.doc.copyPages(src,take.map(n=>n-1))).forEach(x=>cur.doc.addPage(x));
      if(stop())break;
      cur.segs.push({name:f.name,src:take,from:cur.count+1,to:cur.count+take.length});
      cur.count+=take.length;
      if(cur.count>=maxPages)await flush();
    }
  }
  if(!stop())await flush();
  return seq;
}
/** 실패(split:true) 또는 잘림(truncated) 조각을 반으로 나눠 새 조각 목록으로 만든다 */
async function dSplitBlobHalf(blob,count,segs,nameBase,maxBytes){
  if(!blob)throw new Error('원본 조각 파일이 없습니다.');
  if(!(count>1))throw new Error('1쪽짜리 조각은 더 나눌 수 없습니다.');
  const lim=maxBytes||D_AI_Q_BYTES;
  const L=await dPdfLib(),src=await L.PDFDocument.load(await blob.arrayBuffer(),{ignoreEncryption:true,updateMetadata:false});
  const out=[];
  const make=async(a,b,tag)=>{
    const t0=performance.now(),d=await L.PDFDocument.create();
    (await d.copyPages(src,Array.from({length:b-a+1},(_,i)=>a-1+i))).forEach(p=>d.addPage(p));
    const b2=new Blob([await d.save({useObjectStreams:true})],{type:'application/pdf'});
    const sg=dSegsSlice(segs,a,b),cm=Math.round(performance.now()-t0);
    if(b2.size>lim){
      if(a===b){out.push({blob:null,size:b2.size,count:1,segs:sg,name:nameBase+'_'+tag+'.pdf',map:dSegMap(sg),cutMs:cm,err:'1쪽이 '+Math.round(lim/1048576)+'MB를 넘습니다 ('+dSize(b2.size)+').'});return}
      const m=Math.floor((a+b)/2);await make(a,m,tag+'a');await make(m+1,b,tag+'b');return;
    }
    out.push({blob:b2,size:b2.size,count:b-a+1,segs:sg,name:nameBase+'_'+tag+'.pdf',map:dSegMap(sg),cutMs:cm});
  };
  const m=Math.floor(count/2);
  await make(1,m,'a');await make(m+1,count,'b');
  return out;
}
// T001-U14 · T008 R4(V1R4-03/04): 직접 고친 요청서에 [첨부 파일] 블록만 반영 (자동 작성과 같은 자리, 없으면 끝)
function dMergeAttach(txt,auto){
  const re=/\[첨부 파일\][\s\S]*?원본 쪽 번호로 적어라\./,blk=auto.match(re);
  if(!blk)return txt;
  if(re.test(txt))return txt.replace(re,blk[0]);
  const at=/\n\n(?=\[승인 기준값\]|━━ 검토 )/;
  return at.test(txt)?txt.replace(at,'\n\n'+blk[0]+'\n\n'):txt.replace(/\s*$/,'')+'\n\n'+blk[0];
}
function dBuildFixed(s,opt,taVal){
  if(opt.edited){
    return String(taVal||'').replace(D_ATTACH_RE,m=>m.indexOf('\n\n')===0&&/\n\n$/.test(m)?'\n\n':'\n').trim();
  }
  return dReqText(s,Object.assign({},opt,{attach:[]})).trim();
}
function dSlicePrompt(piece){
  if(!piece||(!piece.name&&!piece.map))return '위 도면을 검토하라.';
  const line=(piece.name||'조각')+' ('+(piece.count||1)+'쪽)'+(piece.map?': '+piece.map:'');
  const txt='[첨부 파일]\n- '+line+'\n근거를 적을 때는 첨부 파일의 쪽이 아니라 위에 적힌 원본 파일명과 원본 쪽 번호로 적어라.';
  return txt.trim()||'위 도면을 검토하라.';
}
function dMakeReviewId(site){
  const clean=String(site||'SITE').replace(/[^A-Za-z0-9_.-]/g,'').slice(0,20)||'SITE';
  const dt=new Date(),p=n=>String(n).padStart(2,'0');
  const ts=dt.getFullYear()+p(dt.getMonth()+1)+p(dt.getDate())+'_'+p(dt.getHours())+p(dt.getMinutes())+p(dt.getSeconds());
  const rnd=Math.random().toString(36).slice(2,6).padEnd(4,'0');
  return (clean+'_'+ts+'_'+rnd).slice(0,64);
}
function dNextSliceId(q,parentId){
  if(!q.usedSlices)q.usedSlices=new Set();
  if(parentId){
    const alpha='abcdefghijklmnopqrstuvwxyz';
    for(let i=0;i<alpha.length;i++){
      const c=String(parentId)+alpha[i];
      if(D_AI_SLICE_RE.test(c)&&!q.usedSlices.has(c)){q.usedSlices.add(c);return c}
    }
  }
  for(;;){
    q.sliceSeq=(q.sliceSeq||0)+1;
    const c=(parentId?'s':'')+String(q.sliceSeq);
    if(D_AI_SLICE_RE.test(c)&&!q.usedSlices.has(c)){q.usedSlices.add(c);return c}
  }
}
const dQuickLsKey=site=>'brd.aiQuick.'+site;
function dQuickSaveKey(site,rev){if(!site||!D_AI_REV_RE.test(rev||''))return;try{localStorage.setItem(dQuickLsKey(site),rev)}catch(e){}}
function dQuickLoadKey(site){try{const v=localStorage.getItem(dQuickLsKey(site))||'';return D_AI_REV_RE.test(v)?v:''}catch(e){return ''}}
function dQuickEmptyRes(){
  return {source:'',summaries:[],items:[],rawParts:[],who:null,bulk:'',mode:'each',btitle:null,saving:false,saveState:null,addedKeys:new Set()};
}
function dQuickGet(site){return DS.quick&&DS.quick[site]||null}
function dQuickEnsure(site){
  DS.quick=DS.quick||{};
  if(!DS.quick[site])DS.quick[site]={site:site,review:'',model:D_AI_MODEL,kinds:[],fixed:'',conc:D_AI_Q_CONC,
    cutting:false,splittingCount:0,cutMsg:'',stopped:'',stopShort:'',startedAt:null,firstDoneAt:null,finishedAt:null,spent:null,limit:null,costSum:0,
    usedSlices:new Set(),sliceSeq:0,slices:[],unseen:0,res:dQuickEmptyRes(),batchTimings:[],timingOpen:false,resumed:false,lastSliceFetchAt:0,pollDelayMs:5000,trackMsg:false,notice:'',fetchNotice:''};
  return DS.quick[site];
}
function dQuickStopTimers(q){
  if(!q)return;
  (q.slices||[]).forEach(sl=>{if(sl.retryTimer){clearTimeout(sl.retryTimer);sl.retryTimer=null}});
  if(DS._resumeTimers&&DS._resumeTimers[q.site]){clearTimeout(DS._resumeTimers[q.site]);delete DS._resumeTimers[q.site]}
}
function dQuickStartState(site,meta){
  DS.quick=DS.quick||{};
  const prev=DS.quick[site];
  const bt=prev&&Array.isArray(prev.batchTimings)?prev.batchTimings:[];
  const to=prev?!!prev.timingOpen:false;
  dQuickStopTimers(prev);
  DS._sliceFetchSeq=DS._sliceFetchSeq||{};
  DS._sliceFetchSeq[site]=(DS._sliceFetchSeq[site]||0)+1;
  const q={site:site,review:meta.review,model:(meta&&meta.model&&/opus/i.test(meta.model))?meta.model:D_AI_MODEL,kinds:(meta.kinds||[]).slice(),fixed:meta.fixed||'',conc:D_AI_Q_CONC,
    cutting:true,splittingCount:0,cutMsg:'PDF 준비 중',stopped:'',stopShort:'',startedAt:Date.now(),firstDoneAt:null,finishedAt:null,
    spent:prev?prev.spent:null,limit:prev?prev.limit:null,costSum:0,
    usedSlices:new Set(),sliceSeq:0,slices:[],unseen:0,res:dQuickEmptyRes(),
    batchTimings:bt,timingOpen:to,resumed:true,lastSliceFetchAt:0,pollDelayMs:5000,trackMsg:true,notice:'',fetchNotice:''};
  DS.quick[site]=q;
  return q;
}
function dSiteQuickActive(site){
  const q=dQuickGet(site);if(!q)return false;
  if(q.cutting||(q.splittingCount||0)>0)return true;
  return (q.slices||[]).some(sl=>!sl.fromResume&&(sl.status==='cut'||sl.status==='wait'||sl.status==='up'||sl.status==='ai'||sl.status==='retry'));
}
function dSiteQuickResumeActive(site){
  const q=dQuickGet(site);if(!q)return false;
  return (q.slices||[]).some(sl=>sl.fromResume&&(sl.status==='up'||sl.status==='ai'));
}
function dSiteQuickAnyPending(site){return dSiteQuickActive(site)||dSiteQuickResumeActive(site)}
function dSiteQuickHoldBatchAuto(site){
  if(DS._resuming&&DS._resuming[site])return true;
  if(dSiteQuickAnyPending(site))return true;
  const q=dQuickGet(site);
  return !!(q&&q.res&&Array.isArray(q.res.items)&&q.res.items.some(it=>!it.done));
}
/** dUpload 오류 분류 (Design.gs dCanUpload_/dUpStart_/dUpChunk_ · design.js dCheckFile/dPut 기준) : 'stop' | 'slice_perm' | 'retry' */
function dClassifyUploadErr(e,em){
  const m=String(em||'');
  const hm=/드라이브(?: 올리기를 시작하지 못했습니다|에 올리지 못했습니다|가 거절했습니다)\s*\((\d+)\)/.exec(m);
  if(hm){
    const sc=Number(hm[1]);
    if(sc===401||sc===403)return 'stop';
    if(sc===400||sc===413||sc===415||sc===422)return 'slice_perm';
    return 'retry';
  }
  if(/세션.*(만료|찾을 수 없|없습니다)|만료됐습니다|올리는 위치를 확인|조각 크기를 확인|처음부터 다시 올리세요/.test(m))return 'retry';
  if(/빈 파일|파일당 2GB|300MB|크기.*초과|용량.*초과|PDF.*아닙|PDF 아님|PDF만|확장자|파일\s*형식|지원하지 않는 형식|파일을 올릴 수 있습니다/.test(m))return 'slice_perm';
  if(/권한|접근.{0,4}거부|설계파트|사내 사용자만|현장을 먼저 등록|사용자만 이어 올릴|사용자.{0,4}불일치|사용이 중지된 열쇠|접근 기간이 끝난 열쇠|저장소가 아직 준비되지|알 수 없는 .*요청|시트를 열 수 없습니다|탭이 없습니다|forbidden|unauthorized/i.test(m))return 'stop';
  return 'retry';
}
/** 어느 현장이든 즉시 AI 검토가 자르기/대기/올리기/분석/재시도 대기 중인지 (index.html beforeunload 용) */
function dAiQuickActive(){return Object.keys(DS.quick||{}).some(dSiteQuickActive)}
function dOnSiteReq(site){return typeof view!=='undefined'&&view==='design'&&!D_ADMIN[DS.page]&&DS.page==='site'&&DS.site===site&&DS.sub==='req'}
function dQuickClearUnseen(site){const q=dQuickGet(site);if(q&&q.unseen)q.unseen=0}
function dQuickUnseenTotal(){return Object.keys(DS.quick||{}).reduce((a,k)=>a+((DS.quick[k]&&DS.quick[k].unseen)||0),0)}
function dUpdateQuickBadges(){
  const ext=!!dP().external;
  const setB=(btn,n)=>{if(!btn)return;let sp=btn.querySelector('.dnewbadge');
    if(ext||!n){if(sp)sp.remove();return}
    if(!sp){sp=el('span','dnewbadge');btn.append(sp)}
    sp.textContent='새 결과 '+n};
  setB($('tabDS'),dQuickUnseenTotal());
  document.querySelectorAll('#design .dsub button[data-sub="req"]').forEach(b=>{
    const q=dQuickGet(b.dataset.site);setB(b,q?q.unseen||0:0);
  });
  document.querySelectorAll('#design .dsubwrap button[data-more-site]').forEach(b=>{
    const q=dQuickGet(b.dataset.moreSite);setB(b,q?q.unseen||0:0);
  });
}
const dQuickExpired=sl=>!!sl&&sl.status==='done'&&sl.result!=='empty'&&sl.result!=='refusal'&&sl.text==null;
function dQuickStatusText(sl){
  if(sl.status==='wait')return '대기';
  if(sl.status==='cut')return '자르는 중';
  if(sl.status==='up')return '올리는 중'+(sl.upPct?' '+sl.upPct+'%':'');
  if(sl.status==='ai')return sl.fromResume?'분석 중':'분석 중 '+Math.max(0,Math.floor((Date.now()-(sl.aiAt||Date.now()))/1000))+'초';
  if(sl.status==='retry')return '재시도 대기 '+Math.max(0,Math.ceil(((sl.retryAt||Date.now())-Date.now())/1000))+'초';
  if(sl.status==='done')return dQuickExpired(sl)?'만료':sl.result==='truncated'?'끝 (잘림)':sl.result==='empty'?'끝 (빈 결과)':sl.result==='refusal'?'끝 (거절)':'끝';
  if(sl.status==='stop')return '중단';
  return '실패';
}
function dQuickTagCls(sl){
  if(sl.status==='done')return dQuickExpired(sl)||sl.result==='truncated'||sl.result==='refusal'?'warn':'ok';
  if(sl.status==='fail'||sl.status==='stop')return 'warn';
  if(sl.status==='up'||sl.status==='ai'||sl.status==='retry'||sl.status==='cut')return 'chk';
  return '';
}
function dQuickTickDom(){
  const v=DS._quickView;if(!v||!v.qbox||!v.qbox.isConnected)return;
  const q=dQuickGet(v.site);if(!q)return;
  q.slices.forEach(sl=>{
    if(sl.status!=='ai'&&sl.status!=='retry'&&sl.status!=='up')return;
    const sp=v.qbox.querySelector('.dqrow[data-sid="'+CSS.escape(sl.id)+'"] .dqst');
    if(sp)sp.textContent=dQuickStatusText(sl);
  });
}
function dQuickEnsureTimer(){
  if(D_Q_TIMER)return;
  D_Q_TIMER=setInterval(()=>{
    const need=Object.keys(DS.quick||{}).some(k=>(DS.quick[k].slices||[]).some(sl=>!sl.fromResume&&(sl.status==='ai'||sl.status==='retry')));
    if(!need){clearInterval(D_Q_TIMER);D_Q_TIMER=null;return}
    dQuickTickDom();
  },1000);
}
function dQuickMaybeStopTimer(){
  const need=Object.keys(DS.quick||{}).some(k=>(DS.quick[k].slices||[]).some(sl=>!sl.fromResume&&(sl.status==='ai'||sl.status==='retry')));
  if(!need&&D_Q_TIMER){clearInterval(D_Q_TIMER);D_Q_TIMER=null}
}
function dQuickStatusMsg(q){
  if(!q)return '';
  const nt=[q.notice,q.fetchNotice].filter(Boolean).join(' · ');
  if(q.cutting)return q.cutMsg||'PDF 자르는 중';
  if(q.stopped)return q.stopped;
  if(dSiteQuickActive(q.site)){
    return '조각 '+q.slices.length+'개를 순서대로 보내고 있습니다. 앱 안의 다른 화면으로 떠나도 검토가 이어지며, 끝나는 대로 ③ 검토 결과에 추가됩니다.';
  }
  if(q.slices.length){
    const doneN=q.slices.filter(x=>x.status==='done').length;
    const failN=q.slices.filter(x=>x.status==='fail'||x.status==='stop').length;
    const pendN=q.slices.filter(x=>x.fromResume&&(x.status==='up'||x.status==='ai')).length;
    const base=pendN?'조각 '+doneN+' / '+q.slices.length+' 완료 · 서버에서 '+pendN+'개 진행 중입니다.'
      :failN?'즉시 검토가 끝났습니다 ('+doneN+' / '+q.slices.length+' 완료 · 실패·중단 '+failN+'개). 오른쪽 진행 줄을 확인하세요.'
      :'즉시 검토 완료 ('+doneN+' / '+q.slices.length+'개 끝). 오른쪽 ③ 검토 결과에서 항목을 골라 등록하세요.';
    return nt?base+' · '+nt:base;
  }
  return nt;
}
function dQuickRefreshView(site){
  const q=dQuickGet(site);
  const v=DS._quickView;
  if(v&&v.site===site&&v.im&&v.im.isConnected)v.drawBox();
  if(q&&q.trackMsg&&DS._quickMsg&&DS._quickMsg.site===site&&DS._quickMsg.el&&DS._quickMsg.el.isConnected){
    DS._quickMsg.el.textContent=dQuickStatusMsg(q);
  }
  if(q&&q.spent!=null&&DS._aiJobsInfo&&DS._aiJobsInfo.site===site&&DS._aiJobsInfo.el&&DS._aiJobsInfo.el.isConnected){
    DS._aiJobsInfo.el.textContent='이번 달 사용 약 $'+q.spent+' / 한도 $'+(q.limit!=null?q.limit:D_AI_LIMIT_DEF);
  }
  if(DS.needUpd&&dOnSiteReq(site))DS.needUpd();
}
function dQuickMergeSlice(q,sl){
  const sKey=sl.key||(q.review+':'+sl.id);
  if(sl.addedToTable||q.res.addedKeys.has(sKey))return false;
  const pt0=performance.now();
  q.res.source='quick';
  const sLabel='조각 '+sl.id+(sl.pages?' ('+sl.pages+'쪽)':'');
  let newItems=[];
  if(sl.result==='empty'){
    q.res.summaries=q.res.summaries.filter(x=>!(x.key===sKey&&x.expired));
    sl.addedToTable=true;q.res.addedKeys.add(sKey);
    q.res.summaries.push({key:sKey,label:sLabel,text:sl.reason||'빈 결과입니다 (지적 항목 없음).'});
  }else if(sl.result==='refusal'){
    q.res.summaries=q.res.summaries.filter(x=>!(x.key===sKey&&x.expired));
    sl.addedToTable=true;q.res.addedKeys.add(sKey);
    q.res.summaries.push({key:sKey,label:sLabel,text:'AI 거절: '+(sl.reason||'응답이 거절되었습니다.')});
  }else{
    const t=sl.text;
    if(t==null){
      if(q.res.summaries.some(x=>x.key===sKey&&x.expired))return false;
      q.res.summaries.push({key:sKey,label:sLabel,expired:true,text:'결과 원문이 보관 기간 만료로 비어 있습니다 (다시 요청하면 새로 청구됩니다).'});
      const v=DS._quickView;
      if(v&&v.site===q.site&&v.im&&v.im.isConnected)v.append(q.res,[]);
      return false;
    }
    q.res.summaries=q.res.summaries.filter(x=>!(x.key===sKey&&x.expired));
    sl.addedToTable=true;q.res.addedKeys.add(sKey);
    if(!String(t).trim()){
      q.res.summaries.push({key:sKey,label:sLabel,text:sl.reason||'응답이 비어 있습니다.'});
    }else{
      q.res.rawParts.push({key:sKey,label:sLabel,text:t});
      const cut=t.search(/```/);
      const sm=(cut>=0?t.slice(0,cut):(sl.result==='truncated'?t.slice(0,500):'')).trim();
      const head=sl.result==='truncated'?'[일부 잘림'+(sl.reason?' : '+sl.reason:'')+'] ':'';
      if(sm||head)q.res.summaries.push({key:sKey,label:sLabel,text:head+sm});
      try{
        const parsed=dParseAi(t);
        parsed.forEach(it=>{
          it.checked=true;it.note='';it.who='';it.edited=false;it.done=false;it.doneMsg='';it.doneCls='';it.edOpen=false;
          it.sliceId=sl.id;it.sliceKey=sKey;it.sliceLabel='조각 '+sl.id;
        });
        q.res.items.push(...parsed);
        newItems=parsed;
      }catch(pe){
        sl.parseErr=sl.result==='truncated'?'출력이 한도에 걸려 JSON이 잘렸습니다. 아래 "원문 보기"를 확인하거나 [더 잘게 다시] 를 눌러 주세요.':'결과 JSON을 읽지 못했습니다: '+pe.message+' (아래 "원문 보기" 확인)';
        q.res.summaries.push({key:sKey,label:sLabel,text:sl.parseErr});
      }
    }
  }
  const v=DS._quickView;
  if(v&&v.site===q.site&&v.im&&v.im.isConnected)v.append(q.res,newItems);
  sl.ms.parse=Math.round(performance.now()-pt0);
  return true;
}
function dQuickRenderBox(site,sec){
  if(!sec)return;
  const q=dQuickGet(site);
  if(!q||(!q.cutting&&!q.slices.length&&!q.notice&&!q.fetchNotice)){sec.hidden=true;sec.replaceChildren();return}
  sec.hidden=false;sec.replaceChildren();
  const doneN=q.slices.filter(x=>x.status==='done').length;
  const failN=q.slices.filter(x=>x.status==='fail'||x.status==='stop').length;
  const active=dSiteQuickActive(site);
  const hd=el('div','dsec');
  hd.append(el('h3','','즉시 AI 검토 진행'));
  const metaTxt=(q.slices.length?doneN+' / '+q.slices.length+' 끝'+(failN?' · 실패·중단 '+failN:'')+(q.cutting?' · 자르는 중':''):(q.cutting?'자르는 중':(q.stopped||q.notice?'실패':'대기')))
    +(q.costSum?' · 누적 $'+q.costSum.toFixed(4):'')
    +(q.spent!=null?' · 이번 달 $'+q.spent+' / $'+(q.limit!=null?q.limit:D_AI_LIMIT_DEF):'')
    +(q.conc<D_AI_Q_CONC?' · 동시 '+q.conc+'로 축소':'');
  hd.append(el('span','note',esc(metaTxt)),el('span','grow'));
  const failRetry=q.slices.filter(x=>x.status==='fail'&&!x.split&&x.retryable&&(x.blob||x.driveId));
  const hasQueued=!q.stopped&&(q.cutting||q.slices.some(x=>!x.fromResume&&(x.status==='wait'||x.status==='retry')));
  if(hasQueued){
    hd.append(dBtn('남은 대기 중단','danger',async()=>{
      if(!await uiAsk('아직 보내지 않은 대기 · 재시도 조각을 중단합니다.\n이미 서버로 전송 중인 조각은 유지되며, 완료된 결과는 ③ 검토 결과에 그대로 남습니다. 계속할까요?',{title:'남은 대기 중단',ok:'중단',danger:true}))return;
      if(DS.quick[site]!==q||q.stopped)return;
      q.stopped='사용자가 남은 대기 조각을 중단했습니다 (전송 중 조각 완료분은 반영됩니다).';
      q.stopShort='사용자 중단';
      dQuickPump(q);
      setSave('남은 대기 조각을 중단했습니다.');
    }));
  }
  if(!q.stopped&&failRetry.length){
    hd.append(dBtn('실패 조각 모두 다시 ('+failRetry.length+')','icon',()=>{
      failRetry.forEach(sl=>{sl.retries=0;sl.lockBackoff=0;sl.reason='';sl.code='';sl.fromResume=false;sl.status='wait'});
      q.finishedAt=null;
      dQuickPump(q);
      setSave('실패 조각 '+failRetry.length+'개를 다시 요청합니다.');
    }));
  }
  if(q.review){
    hd.append(dBtn('상태 새로 고침','icon',()=>dQuickFetchSlices(site,q.review,sec,true)));
  }
  sec.append(hd);
  if(active){
    sec.append(el('div','note dqnote','앱 안의 다른 탭·현장·일정표로 이동해도 검토가 이어지며, 돌아오면 끝난 결과가 바로 보입니다. 브라우저 탭을 닫거나 새로 고침하면 진행 중인 조각이 끊깁니다.'));
  }
  if(q.cutting&&q.cutMsg)sec.append(el('div','note dqnote',esc('자르는 중 : '+q.cutMsg)));
  if(q.stopped){const st=el('div','why');st.setAttribute('role','alert');st.textContent=q.stopped;sec.append(st)}
  else if(q.notice){const nt=el('div','why');nt.setAttribute('role','status');nt.textContent=q.notice;sec.append(nt)}
  if(q.fetchNotice){const fn=el('div','why dqfetcherr');fn.setAttribute('role','status');fn.textContent=q.fetchNotice;sec.append(fn)}
  const list=el('div','dqlist');
  q.slices.forEach(sl=>{
    const row=el('div','dqrow'+(sl.status==='fail'||sl.status==='stop'?' bad':''));row.dataset.sid=sl.id;
    const nm=el('span','dqname',esc('조각 '+sl.id+' · '+(sl.pages||'?')+'쪽'+(sl.size?' ('+dSize(sl.size)+')':'')));
    if(sl.name||sl.map)nm.title=[sl.name,sl.map].filter(Boolean).join('\n');
    const st=el('span','dtag dqst '+dQuickTagCls(sl),esc(dQuickStatusText(sl)));
    const infoParts=[];
    if(sl.status==='done'){
      if(sl.sec!=null)infoParts.push(sl.sec+'초');
      if(sl.cost>0)infoParts.push('$'+sl.cost.toFixed(4)+(sl.reused?' (재사용 · 미합산)':''));
      else if(sl.reused)infoParts.push('재사용');
      if(dQuickExpired(sl))infoParts.push(sl.superseded||q.stopped?'원문 만료':(sl.blob||sl.driveId?'원문 만료 (다시 요청 시 새로 청구)':'원문 만료 · PDF 다시 선택 필요'));
      if(sl.reason)infoParts.push(sl.reason);
      if(sl.parseErr)infoParts.push(sl.parseErr);
    }else if(sl.status==='retry'){
      infoParts.push('자동 재시도 '+sl.retries+'/'+D_AI_Q_MAX_RETRY+(sl.code?' ('+sl.code+')':'')+(sl.reason?' : '+sl.reason:''));
    }else if(sl.reason){
      infoParts.push((sl.code?'['+sl.code+'] ':'')+sl.reason);
    }
    const why=el('span','dqwhy',esc(infoParts.join(' · ')));
    const act=el('span','dqact');
    if(sl.status==='retry'&&!q.stopped){
      act.append(dBtn('지금 다시','icon',()=>{if(sl.retryTimer){clearTimeout(sl.retryTimer);sl.retryTimer=null}sl.status='wait';dQuickPump(q)}));
    }
    const recovHint=(sl.map||sl.name)?'대상: '+(sl.map||sl.name)+' (②에서 해당 쪽만 다시 선택해 신청하세요)':'②에서 해당 PDF 쪽을 다시 선택해 신청하세요';
    if(sl.status==='fail'&&!sl.split&&sl.retryable&&!q.stopped){
      if(sl.blob||sl.driveId){
        act.append(dBtn('다시','icon',()=>{sl.retries=0;sl.lockBackoff=0;sl.reason='';sl.code='';sl.fromResume=false;sl.status='wait';q.finishedAt=null;dQuickPump(q)}));
      }else{
        act.append(el('small','note',esc('PDF 다시 선택 필요 · '+recovHint)));
      }
    }
    if(dQuickExpired(sl)&&!sl.superseded&&(sl.blob||sl.driveId)&&!q.stopped){
      act.append(dBtn('다시','icon',async()=>{
        if(sl._retryingAsk||!dQuickExpired(sl)||DS.quick[site]!==q||q.stopped)return;
        sl._retryingAsk=true;
        let ok=false;
        try{
          ok=await uiAsk('원문이 만료된 조각입니다. 다시 요청하면 Claude API 비용이 새로 청구됩니다. 계속할까요?',{ok:'다시 요청'});
        }finally{sl._retryingAsk=false}
        if(!ok||DS.quick[site]!==q||q.stopped||!dQuickExpired(sl)||sl.superseded)return;
        const sKey=sl.key||(q.review+':'+sl.id);
        if(q.res&&q.res.addedKeys)q.res.addedKeys.delete(sKey);
        const baseAtt=sl.srvAttempt!=null?sl.srvAttempt:(dSafeMs(sl.attempt)||0);
        if(sl.costAdded&&!(sl.billedAttempt>0)&&baseAtt>0)sl.billedAttempt=baseAtt;
        sl.reclaimAttempt=baseAtt;sl.reclaiming=true;
        sl.reused=false;sl.cost=0;sl.sec=null;sl.text=null;sl.result='';sl.reason='';sl.code='';sl.parseErr='';
        sl.addedToTable=false;sl.expiredNoted=false;sl.fromResume=false;sl.retries=0;sl.lockBackoff=0;sl.retryable=false;sl.split=false;
        sl.status='wait';q.finishedAt=null;
        dQuickPump(q);
      }));
    }
    if(!dQuickExpired(sl)&&((sl.status==='fail'&&sl.split)||(sl.status==='done'&&sl.result==='truncated'))&&!sl.superseded&&!q.stopped){
      if(sl.blob&&sl.pages>1){
        act.append(dBtn('더 잘게 다시','icon',()=>{dQuickSplitSlice(q,sl)}));
      }else if(sl.blob&&sl.pages<=1){
        act.append(el('small','note','1쪽이라 분할 불가'));
      }else{
        act.append(el('small','note',esc('PDF 다시 선택 필요 · '+recovHint)));
      }
    }
    row.append(nm,st,why);if(act.children.length)row.append(act);
    list.append(row);
  });
  sec.append(list);
}
function dAiTimingFill(site,det){
  if(!det||!dP().all)return;
  const q=dQuickGet(site);
  det.replaceChildren();
  const fmTxt=v=>{const n=dSafeMs(v);return n!=null?n+'ms':'-'};
  const fm=v=>esc(fmTxt(v));
  const totalMs=q&&q.startedAt?dSafeMs((q.finishedAt||Date.now())-q.startedAt):null;
  const firstMs=q&&q.startedAt&&q.firstDoneAt?dSafeMs(q.firstDoneAt-q.startedAt):null;
  const hasSlices=!!(q&&q.slices.length);
  const hasBatch=!!(q&&q.batchTimings&&q.batchTimings.length);
  const totTxt=fmTxt(totalMs);
  const fstTxt=fmTxt(firstMs);
  det.append(el('summary','',esc(hasSlices?'걸린 시간 (총 '+totTxt+(firstMs!=null?' · 첫 결과 '+fstTxt:'')+' · 조각 '+q.slices.length+'개)':hasBatch?'걸린 시간 (배치 '+q.batchTimings.length+'건)':'걸린 시간')));
  const pSum0=typeof perfSummaryText==='function'?perfSummaryText():'';
  if(!hasSlices&&!hasBatch){
    det.append(el('div','note','아직 AI 호출 기록이 없습니다.'));
    if(pSum0){
      det.append(el('div','note dflowsum',esc(pSum0)));
      det.append(dBtn('복사','icon',()=>dCopy((typeof perfCopyLines==='function'?perfCopyLines():[pSum0]).join('\n'),'걸린 시간을 복사했습니다.')));
    }
    return;
  }
  const lines=[];
  if(hasSlices){
    const costSumN=dSafeNum(q.costSum)||0;
    const sumLine='총 '+totTxt+' · 첫 결과 '+fstTxt+' · 동시 '+(dSafeMs(q.conc)||0)+' · 합계 비용 $'+costSumN.toFixed(4);
    det.append(el('div','note',esc(sumLine)));
    lines.push('[AI 즉시 검토 걸린 시간] '+site+' '+q.review+' | '+sumLine);
    const tw=el('div','dtwrap'),tb=el('table','dtimtab'),th=el('thead'),hr=el('tr');
    ['조각','쪽','상태','자르기','클라 올리기','서버 올리기','서버 AI','왕복','파싱/그리기','비용'].forEach((h,i)=>hr.append(el('th',i>=1&&i!==2?'num':'',esc(h))));
    th.append(hr);tb.append(th);const bd=el('tbody');
    q.slices.forEach(sl=>{
      const m=sl.ms||{};
      const pgN=dSafeMs(sl.pages);
      const costN=dSafeNum(sl.cost)||0;
      const costTxt=costN?'$'+costN.toFixed(4)+(sl.reused?'*':''):'-';
      const tr=el('tr');
      tr.append(
        el('td','',esc(sl.id)),
        el('td','num',esc(pgN?String(pgN):'-')),
        el('td','',esc(dQuickStatusText(sl))),
        el('td','num',fm(m.cut)),
        el('td','num',fm(m.cliUp)),
        el('td','num',fm(m.srvUp)),
        el('td','num',fm(m.srvAi)),
        el('td','num',fm(m.rtt)),
        el('td','num',fm(m.parse)),
        el('td','num',esc(costTxt))
      );
      bd.append(tr);
      lines.push(['조각='+sl.id,'쪽='+(pgN||0),'상태='+sl.status+(sl.result?'/'+sl.result:''),'자르기='+fmTxt(m.cut),'클라올리기='+fmTxt(m.cliUp),'서버올리기='+fmTxt(m.srvUp),'서버AI='+fmTxt(m.srvAi),'왕복='+fmTxt(m.rtt),'파싱='+fmTxt(m.parse),'비용='+(costN?'$'+costN.toFixed(4)+(sl.reused?'(재사용)':''):'-')].join(' | '));
    });
    tb.append(bd);tw.append(tb);det.append(tw);
  }
  if(hasBatch){
    det.append(el('div','note','배치 신청 기록'));
    const tw=el('div','dtwrap'),tb=el('table','dtimtab'),th=el('thead'),hr=el('tr');
    ['시각','쪽/파일','자르기','나누기','올리기','신청','총'].forEach((h,i)=>hr.append(el('th',i>=2?'num':'',esc(h))));
    th.append(hr);tb.append(th);const bd=el('tbody');
    q.batchTimings.forEach(b=>{
      const tr=el('tr');
      tr.append(el('td','',esc(b.at)),el('td','',esc((dSafeMs(b.pages)||0)+'쪽/'+(dSafeMs(b.parts)||0)+'개')),el('td','num',fm(b.cutMs)),el('td','num',fm(b.splitMs)),el('td','num',fm(b.upMs)),el('td','num',fm(b.submitMs)),el('td','num',fm(b.totalMs)));
      bd.append(tr);
      lines.push('[배치] '+b.at+' | '+(dSafeMs(b.pages)||0)+'쪽/'+(dSafeMs(b.parts)||0)+'개 | 자르기='+fmTxt(b.cutMs)+' | 나누기='+fmTxt(b.splitMs)+' | 올리기='+fmTxt(b.upMs)+' | 신청='+fmTxt(b.submitMs)+' | 총='+fmTxt(b.totalMs));
    });
    tb.append(bd);tw.append(tb);det.append(tw);
  }
  const pSum=typeof perfSummaryText==='function'?perfSummaryText():'';
  if(pSum){det.append(el('div','note dflowsum',esc(pSum)));if(typeof perfCopyLines==='function')lines.push(...perfCopyLines())}
  det.append(dBtn('복사','icon',()=>dCopy(lines.join('\n'),'걸린 시간을 복사했습니다.')));
}
function dQuickUncheckSuperseded(q,sl){
  if(!q||!q.res||!Array.isArray(q.res.items)||!sl)return;
  const sKey=sl.key||(q.review+':'+sl.id);
  let chg=false;
  q.res.items.forEach(it=>{
    if(it.sliceKey!==sKey)return;
    if(!it.superseded){
      it.superseded=true;
      if(it.sliceLabel&&it.sliceLabel.indexOf('(재분할됨)')<0)it.sliceLabel+=' (재분할됨)';
      if(it.refreshRow)it.refreshRow();
      chg=true;
    }
    if(!it.done&&it.checked!==false){
      it.checked=false;
      if(it.chk)it.chk.checked=false;
      if(it.tr)it.tr.classList.add('drvoff');
      chg=true;
    }
  });
  if(chg){
    const v=DS._quickView;
    if(v&&v.site===q.site&&v.im&&v.im.isConnected&&v.sync)v.sync();
  }
}
async function dQuickSplitSlice(q,sl){
  if(!q||DS.quick[q.site]!==q||!sl||!sl.blob||!(sl.pages>1)||sl.superseded||q.stopped)return;
  sl.superseded=true;
  q.splittingCount=(q.splittingCount||0)+1;
  const origReason=sl.reason;
  sl.reason=(origReason?origReason+' · ':'')+'더 잘게 나누는 중';
  dQuickRefreshView(q.site);
  try{
    const pieces=await dSplitBlobHalf(sl.blob,sl.pages,sl.segs,String(sl.name||'slice').replace(/\.pdf$/i,''),D_AI_Q_BYTES);
    if(DS.quick[q.site]!==q)return;
    if(q.stopped){sl.superseded=false;sl.reason=origReason;return}
    const idx=q.slices.indexOf(sl);
    const news=pieces.map(p=>{
      const sid=dNextSliceId(q,sl.id);
      return {id:sid,key:q.review+':'+sid,name:p.name,pages:p.count,size:p.size,map:p.map,segs:p.segs,blob:p.blob,driveId:'',
        prompt:dSlicePrompt(p),status:p.err?'fail':'wait',result:'',reason:p.err||'',code:p.err?'AI_TOO_BIG':'',
        split:false,retryable:false,attempt:0,srvAttempt:null,retries:0,lockBackoff:0,retryAt:0,retryTimer:null,
        aiAt:0,upPct:0,cost:0,reused:false,costAdded:false,billedAttempt:0,reclaiming:false,reclaimAttempt:0,sec:null,
        ms:{cut:p.cutMs||0,cliUp:0,srvUp:null,srvAi:null,rtt:null,parse:0},
        text:null,addedToTable:false,parseErr:'',superseded:false,fromResume:false};
    });
    sl.reason=(origReason?origReason+' · ':'')+news.map(x=>'조각 '+x.id).join(', ')+'로 재분할됨';
    if(idx>=0)q.slices.splice(idx+1,0,...news);else q.slices.push(...news);
    dQuickUncheckSuperseded(q,sl);
    q.finishedAt=null;
    dQuickPump(q);
  }catch(e){
    if(DS.quick[q.site]!==q)return;
    sl.superseded=false;
    sl.reason=(origReason?origReason+' · ':'')+'분할 실패: '+e.message;
  }finally{
    q.splittingCount=Math.max(0,(q.splittingCount||1)-1);
    if(DS.quick[q.site]===q){
      if(!dSiteQuickAnyPending(q.site)&&q.startedAt&&!q.finishedAt&&q.slices.length)q.finishedAt=Date.now();
      dQuickRefreshView(q.site);
    }
  }
}
function dQuickPump(q){
  if(!q||DS.quick[q.site]!==q)return;
  if(q.stopped){
    q.slices.forEach(sl=>{
      if(sl.status==='wait'||sl.status==='retry'){
        if(sl.retryTimer){clearTimeout(sl.retryTimer);sl.retryTimer=null}
        sl.status='stop';if(!sl.reason)sl.reason=q.stopShort||'중단됨';
      }
    });
    if(!q.finishedAt&&!dSiteQuickAnyPending(q.site))q.finishedAt=Date.now();
    dQuickRefreshView(q.site);dQuickMaybeStopTimer();return;
  }
  let active=q.slices.filter(sl=>!sl.fromResume&&(sl.status==='up'||sl.status==='ai')).length;
  while(active<q.conc){
    const next=q.slices.find(sl=>sl.status==='wait');
    if(!next)break;
    next.status=(next.driveId||(next.blob&&next.blob.size<=D_AI_Q_INLINE))?'ai':'up';
    next.aiAt=next.status==='ai'?Date.now():0;
    next.upPct=0;
    active++;
    dQuickRunSlice(q,next);
  }
  if(!dSiteQuickAnyPending(q.site)&&q.startedAt&&!q.finishedAt&&q.slices.length)q.finishedAt=Date.now();
  dQuickRefreshView(q.site);
  dQuickMaybeStopTimer();
}
async function dQuickRunSlice(q,sl){
  let apiT0=0;
  try{
    if(q.fixed.length>D_AI_Q_PROMPT||sl.prompt.length>D_AI_Q_PROMPT){
      sl.status='fail';sl.code='AI_TOO_BIG';sl.split=false;sl.retryable=false;
      sl.reason='요청서가 60,000자를 넘습니다. 요청서를 줄여 주세요.';return;
    }
    if((q.fixed+sl.prompt).trim().length<50){
      sl.status='fail';sl.code='AI_BAD';sl.split=false;sl.retryable=false;
      sl.reason='검토 요청서가 비어 있거나 너무 짧습니다 (50자 이상).';return;
    }
    if(!D_AI_REV_RE.test(q.review)||!D_AI_SLICE_RE.test(sl.id)){
      sl.status='fail';sl.code='AI_BAD';sl.split=false;sl.retryable=false;
      sl.reason='조각 열쇠 형식이 올바르지 않습니다.';return;
    }
    sl.attempt=(sl.attempt||0)+1;
    let fileObj=null;
    if(sl.driveId){
      fileObj={id:sl.driveId,name:sl.name,pages:sl.pages,map:sl.map||''};
    }else{
      if(!sl.blob){sl.status='fail';sl.retryable=false;sl.reason='원본 조각 파일이 없습니다.';return}
      if(sl.blob.size>D_AI_Q_BYTES){
        sl.status='fail';sl.code='AI_TOO_BIG';sl.split=true;sl.retryable=false;
        sl.reason='조각 크기가 20MB를 넘습니다 ('+dSize(sl.blob.size)+'). 더 잘게 나눠 보내세요.';return;
      }
      if(sl.blob.size<=D_AI_Q_INLINE){
        const b64=await dB64(sl.blob);
        if(DS.quick[q.site]!==q)return;
        if(b64.length<=D_AI_Q_B64)fileObj={data:b64,name:sl.name,pages:sl.pages,map:sl.map||''};
      }
      if(!fileObj){
        if(DS.quick[q.site]!==q)return;
        if(q.stopped){sl.status='stop';sl.reason=q.stopShort||'중단됨';return}
        sl.status='up';sl.upPct=0;dQuickRefreshView(q.site);
        const u0=performance.now();
        let up;
        try{
          up=await dUpload(q.site,new File([sl.blob],sl.name,{type:'application/pdf'}),p=>{if(DS.quick[q.site]!==q)return;sl.upPct=Math.round(p*100);dQuickTickDom()},'AI');
        }catch(ue){
          const err=ue&&typeof ue==='object'?ue:new Error(String(ue||'파일 올리기 실패'));
          err._upErr=true;throw err;
        }
        if(DS.quick[q.site]!==q)return;
        sl.ms.cliUp=Math.round(performance.now()-u0);
        if(!up||!up.fileKey||String(up.fileKey).indexOf('drive:')!==0){const err=new Error('드라이브 파일 번호를 받지 못했습니다.');err._upErr=true;throw err}
        sl.driveId=up.fileKey.slice(6);
        fileObj={id:sl.driveId,name:sl.name,pages:sl.pages,map:sl.map||''};
      }
    }
    if(DS.quick[q.site]!==q)return;
    if(q.stopped){sl.status='stop';sl.reason=q.stopShort||'중단됨';return}
    sl.status='ai';sl.aiAt=Date.now();
    dQuickSaveKey(q.site,q.review);
    dQuickEnsureTimer();dQuickRefreshView(q.site);
    apiT0=performance.now();
    const r=await api('d_ai_quick',{project:q.site,review:q.review,slice:sl.id,file:fileObj,fixed:q.fixed,prompt:sl.prompt,kinds:q.kinds.slice(),model:q.model},{flow:'AI 즉시 검토'});
    sl.ms.rtt=Math.round(performance.now()-apiT0);
    if(DS.quick[q.site]!==q)return;
    if(typeof perfFlow==='function'&&(typeof hasAuth==='function'?hasAuth():(typeof KEY!=='undefined'&&!!KEY)))perfFlow('AI 즉시 검토',1,sl.ms.rtt,sl.ms.rtt,sl.id,sl.ms.rtt);
    const sr=(r&&r.slice)||{};
    const rSp=dSafeNum(r&&r.spent),rLm=dSafeNum(r&&r.limit);
    if(rSp!=null)q.spent=rSp;
    if(rLm!=null)q.limit=rLm;
    sl.status='done';
    sl.key=sr.key||(q.review+':'+sl.id);
    sl.result=sr.result||'ok';
    sl.reason=sr.reason||'';
    sl.code='';
    sl.lockBackoff=0;
    sl.split=sl.result==='truncated';
    sl.retryable=false;
    const srSec=dSafeNum(sr.sec);
    sl.sec=srSec!=null?srSec:Math.round(sl.ms.rtt/100)/10;
    const wasReclaiming=!!sl.reclaiming;
    sl.reclaiming=false;sl.reclaimAttempt=0;
    const srAtt=dSafeMs(sr.attempt);
    const curAttempt=srAtt!=null&&srAtt>0?srAtt:0;
    if(curAttempt>0){sl.srvAttempt=curAttempt;sl.attempt=curAttempt}
    else if(sl.srvAttempt==null)sl.srvAttempt=0;
    sl.reused=!!sr.reused;
    sl.cost=dSafeNum(sr.cost)||0;
    if(!sl.reused&&sl.cost>0&&(!sl.costAdded||curAttempt>(sl.billedAttempt||0)||wasReclaiming)){
      q.costSum=Math.round((q.costSum+sl.cost)*100000)/100000;
      sl.costAdded=true;
      sl.billedAttempt=Math.max(sl.billedAttempt||0,curAttempt);
    }
    if(sr.ms){
      const su=dSafeMs(sr.ms.up),sa=dSafeMs(sr.ms.ai);
      if(su!=null)sl.ms.srvUp=su;
      if(sa!=null)sl.ms.srvAi=sa;
    }
    sl.text=sr.text===undefined?'':sr.text;
    if(!q.firstDoneAt&&q.startedAt)q.firstDoneAt=Date.now();
    const added=dQuickMergeSlice(q,sl);
    if(added&&!dOnSiteReq(q.site)){q.unseen=(q.unseen||0)+1;dUpdateQuickBadges()}
  }catch(e){
    if(apiT0)sl.ms.rtt=Math.round(performance.now()-apiT0);
    if(DS.quick[q.site]!==q)return;
    const j=(e&&e.resp)||{};
    const jSp=dSafeNum(j.spent),jLm=dSafeNum(j.limit);
    if(jSp!=null)q.spent=jSp;
    if(jLm!=null)q.limit=jLm;
    const code=(e&&e.code)||j.code||'';
    const em=dErrMsg(e)||j.error||'요청이 실패했습니다.';
    sl.code=code;sl.reason=em;sl.split=!!j.split;
    if(code==='AI_LIMIT'||code==='AI_KEY'){
      sl.status='fail';sl.retryable=false;
      q.stopShort=code==='AI_LIMIT'?'월 한도 초과로 중단':'API 열쇠 오류로 중단';
      q.stopped=code==='AI_LIMIT'?'이번 달 AI 한도를 넘어 남은 대기 조각을 중단했습니다: '+em:'Claude API 열쇠 오류로 남은 대기 조각을 중단했습니다 (관리자 확인 필요): '+em;
    }else if(sl.split){
      sl.status='fail';sl.retryable=false;
    }else if(j.retry===true){
      if(code==='AI_RATE'&&q.conc>2)q.conc=2;
      let waitSec;
      if(code==='AI_LOCK'){
        const base=Number(j.retryAfter)>0?Number(j.retryAfter):10;
        sl.lockBackoff=sl.lockBackoff?Math.min(60,sl.lockBackoff*2):base;
        waitSec=sl.lockBackoff;
      }else{
        waitSec=Math.max(0.2,Number(j.retryAfter)>0?Number(j.retryAfter):(D_AI_RETRY_DEF[code]||10));
      }
      if((sl.retries||0)<D_AI_Q_MAX_RETRY){
        sl.retries=(sl.retries||0)+1;
        sl.status='retry';sl.retryable=true;sl.retryAt=Date.now()+Math.round(waitSec*1000);
        clearTimeout(sl.retryTimer);
        sl.retryTimer=setTimeout(()=>{
          sl.retryTimer=null;
          if(DS.quick[q.site]!==q||sl.status!=='retry'||q.stopped)return;
          sl.status='wait';dQuickPump(q);
        },Math.round(waitSec*1000));
        dQuickEnsureTimer();
      }else{
        sl.status='fail';sl.retryable=true;
      }
    }else if(e&&e._upErr){
      sl.status='fail';
      const uk=dClassifyUploadErr(e,em);
      sl.retryable=uk==='retry';
      if(uk==='stop'){
        q.stopShort='오류로 중단';
        q.stopped='요청을 계속할 수 없어 남은 대기 조각을 중단했습니다: '+em;
      }
    }else{
      sl.status='fail';
      const hasResp=!!(e&&e.resp);
      sl.retryable=!hasResp;
      if(hasResp&&!code){
        q.stopShort='오류로 중단';
        q.stopped='요청을 계속할 수 없어 남은 대기 조각을 중단했습니다: '+em;
      }
    }
  }finally{
    if(DS.quick[q.site]===q)dQuickPump(q);
  }
}
function dQuickSchedulePoll(site,review,boxSec,delayMs){
  DS._resumeTimers=DS._resumeTimers||{};
  clearTimeout(DS._resumeTimers[site]);
  delete DS._resumeTimers[site];
  if(!boxSec||!boxSec.isConnected||!dOnSiteReq(site))return;
  DS._resumeTimers[site]=setTimeout(()=>{
    delete DS._resumeTimers[site];
    if((typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY)))return;
    const qNow=dQuickGet(site);
    if(!boxSec.isConnected||!dOnSiteReq(site))return;
    if(qNow&&qNow.review&&qNow.review!==review)return;
    dQuickFetchSlices(site,review,boxSec,false);
  },delayMs==null?5000:delayMs);
}
function dQuickAutoResume(site,boxSec){
  if(dP().external||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY)))return;
  const saved=dQuickLoadKey(site);
  if(!saved)return;
  DS._resuming=DS._resuming||{};
  if(DS._resuming[site])return;
  DS._resuming[site]=true;
  const myGen=typeof BRD_SESSION_GEN==='number'?BRD_SESSION_GEN:0;
  dQuickFetchSlices(site,saved,boxSec,false).finally(()=>{
    delete DS._resuming[site];
    if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;
    if(DS._batchAutoRetry&&DS._batchAutoRetry[site]){
      const fn=DS._batchAutoRetry[site];
      delete DS._batchAutoRetry[site];
      fn();
    }
  });
}
async function dQuickFetchSlices(site,review,boxSec,manual){
  if(dP().external||!review||!D_AI_REV_RE.test(review)||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY)))return;
  const myGen=typeof BRD_SESSION_GEN==='number'?BRD_SESSION_GEN:0;
  DS._sliceFetchSeq=DS._sliceFetchSeq||{};
  const seq=(DS._sliceFetchSeq[site]||0)+1;
  DS._sliceFetchSeq[site]=seq;
  const getLiveBox=()=>boxSec&&boxSec.isConnected?boxSec:(DS._quickView&&DS._quickView.site===site&&DS._quickView.qbox&&DS._quickView.qbox.isConnected?DS._quickView.qbox:null);
  {const qPre=dQuickGet(site);if(qPre&&(!qPre.review||qPre.review===review))qPre.lastSliceFetchAt=Date.now()}
  let r;
  try{r=await api('d_ai_slices',{project:site,review:review})}
  catch(e){
    if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;
    if(seq!==DS._sliceFetchSeq[site])return;
    const q=dQuickGet(site);
    if(q&&(!q.review||q.review===review)){
      const em=dErrMsg(e);
      const pending=dSiteQuickResumeActive(site);
      const liveBox=getLiveBox();
      q.lastSliceFetchAt=Date.now();
      if(pending){
        const nextMs=Math.min(30000,(q.pollDelayMs||5000)*2);
        q.pollDelayMs=nextMs;
        if(liveBox&&dOnSiteReq(site)){
          q.fetchNotice=(manual?'조각 상태를 불러오지 못했습니다: ':'조각 상태 조회에 일시 오류가 발생했습니다: ')+em+' ('+Math.round(nextMs/1000)+'초 후 다시 확인합니다)';
          dQuickSchedulePoll(site,review,liveBox,nextMs);
        }else{
          if(DS._resumeTimers&&DS._resumeTimers[site]){clearTimeout(DS._resumeTimers[site]);delete DS._resumeTimers[site]}
          if(manual)q.fetchNotice='조각 상태를 불러오지 못했습니다: '+em;
        }
        dQuickRefreshView(site);
      }else if(manual){
        q.fetchNotice='조각 상태를 불러오지 못했습니다: '+em;
        dQuickRefreshView(site);
      }
    }
    return;
  }
  if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;
  if(seq!==DS._sliceFetchSeq[site])return;
  if(!r||!Array.isArray(r.slices)){
    const qx=dQuickGet(site);
    if(qx&&(!qx.review||qx.review===review)&&dSiteQuickResumeActive(site)){
      const lb=getLiveBox();if(lb&&dOnSiteReq(site))dQuickSchedulePoll(site,review,lb,qx.pollDelayMs||5000);
    }
    return;
  }
  const q=dQuickEnsure(site);
  if(q.review&&q.review!==review)return;
  q.review=review;q.resumed=true;q.lastSliceFetchAt=Date.now();q.fetchNotice='';q.pollDelayMs=5000;
  const rSp=dSafeNum(r.spent),rLm=dSafeNum(r.limit);
  if(rSp!=null)q.spent=rSp;
  if(rLm!=null)q.limit=rLm;
  if(r.conc>0&&q.conc>r.conc)q.conc=r.conc;
  const stMap={uploading:'up',analyzing:'ai',done:'done',failed:'fail'};
  let anyPending=false;
  r.slices.forEach(sr=>{
    const sid=String(sr.slice||'').trim();if(!sid)return;
    q.usedSlices.add(sid);
    let sl=q.slices.find(x=>x.id===sid);
    const mapped=stMap[sr.status]||'wait';
    const srAtt=dSafeMs(sr.attempt);
    const curSrAtt=srAtt!=null&&srAtt>0?srAtt:0;
    if(sl&&sl.reclaiming){
      if(curSrAtt>(sl.reclaimAttempt||0)){
        if(sl.status!=='up'&&sl.status!=='ai'&&(mapped==='done'||mapped==='up'||mapped==='ai')){sl.reclaiming=false;sl.reclaimAttempt=0}
      }else{
        return;
      }
    }
    const applyServer=()=>{
      sl.status=mapped;
      sl.result=sr.result||(mapped==='done'?sl.result:'');
      if(!sl.superseded||!sl.reason)sl.reason=sr.reason||'';
      sl.code=sr.code||'';
      sl.split=!!sr.split||sl.result==='truncated';
      sl.retryable=mapped==='fail'&&!sl.split&&!!D_AI_RETRY_DEF[sl.code];
      if(curSrAtt>0){if(curSrAtt>(sl.srvAttempt||0))sl.reused=false;sl.srvAttempt=curSrAtt;sl.attempt=curSrAtt}
      else if(sl.srvAttempt==null)sl.srvAttempt=0;
      const sc=dSafeNum(sr.sec);if(sc!=null)sl.sec=sc;
      const cs=dSafeNum(sr.cost);if(cs!=null)sl.cost=cs;
      if(sr.map&&!sl.map)sl.map=String(sr.map);
      if(sr.text!==undefined&&!(sl.text!=null&&sr.text==null))sl.text=sr.text;
    };
    if(!sl){
      sl={id:sid,key:sr.key||(review+':'+sid),name:sr.file||('조각 '+sid),pages:dSafeMs(sr.pages)||0,size:0,map:sr.map||'',segs:[],
        blob:null,driveId:'',prompt:'',status:mapped,result:sr.result||'',reason:sr.reason||'',code:sr.code||'',
        split:!!sr.split||sr.result==='truncated',retryable:mapped==='fail'&&!sr.split&&!!D_AI_RETRY_DEF[sr.code],
        attempt:curSrAtt||1,srvAttempt:curSrAtt,retries:0,lockBackoff:0,retryAt:0,retryTimer:null,
        aiAt:0,upPct:0,cost:dSafeNum(sr.cost)||0,reused:false,costAdded:false,billedAttempt:0,reclaiming:false,reclaimAttempt:0,sec:dSafeNum(sr.sec),
        ms:{cut:null,cliUp:null,srvUp:null,srvAi:null,rtt:null,parse:null},
        text:sr.text===undefined?null:sr.text,addedToTable:false,parseErr:'',superseded:false,fromResume:true};
      q.slices.push(sl);
    }else if(sl.fromResume){
      if(!sl.superseded||mapped==='done')applyServer();
    }else if(sl.status==='retry'||sl.status==='wait'){
      if(mapped==='done'){
        if(sl.retryTimer){clearTimeout(sl.retryTimer);sl.retryTimer=null}
        sl.retryAt=0;applyServer();
      }else if(mapped==='up'||mapped==='ai'){
        if(sl.retryTimer){clearTimeout(sl.retryTimer);sl.retryTimer=null}
        sl.retryAt=0;sl.fromResume=true;applyServer();
      }
    }else if(sl.status==='stop'){
      if(mapped==='done'){
        if(sl.retryTimer){clearTimeout(sl.retryTimer);sl.retryTimer=null}
        sl.retryAt=0;applyServer();
      }
    }else if(sl.status==='done'){
      if(sl.text==null&&sr.text!=null){
        sl.text=sr.text;
        if(sr.result)sl.result=sr.result;
        if(sr.reason!=null&&(!sl.superseded||!sl.reason))sl.reason=sr.reason||'';
        if(curSrAtt>0){if(curSrAtt>(sl.srvAttempt||0))sl.reused=false;sl.srvAttempt=curSrAtt;sl.attempt=curSrAtt}
        const cs=dSafeNum(sr.cost);if(cs!=null)sl.cost=cs;
      }
    }else if(sl.status!=='up'&&sl.status!=='ai'){
      if(!sl.superseded){
        if(mapped==='up'||mapped==='ai')sl.fromResume=true;
        applyServer();
      }
    }
    if(sl.status==='done'){
      const billAtt=sl.srvAttempt!=null?sl.srvAttempt:0;
      if(!sl.reused&&sl.cost>0&&(!sl.costAdded||billAtt>(sl.billedAttempt||0))){
        q.costSum=Math.round((q.costSum+sl.cost)*100000)/100000;
        sl.costAdded=true;
        sl.billedAttempt=Math.max(sl.billedAttempt||0,billAtt);
      }
      if(!q.firstDoneAt&&q.startedAt)q.firstDoneAt=Date.now();
      const added=dQuickMergeSlice(q,sl);
      if(added&&!dOnSiteReq(site)){q.unseen=(q.unseen||0)+1;dUpdateQuickBadges()}
    }else if(sl.fromResume&&(sl.status==='up'||sl.status==='ai')){
      anyPending=true;
    }
  });
  if(anyPending&&q.startedAt)q.finishedAt=null;
  else if(!anyPending&&q.slices.length&&!dSiteQuickAnyPending(site)&&q.startedAt&&!q.finishedAt)q.finishedAt=Date.now();
  dQuickMaybeStopTimer();
  dQuickRefreshView(site);
  const liveBox=getLiveBox();
  if(anyPending&&liveBox&&dOnSiteReq(site)){
    dQuickSchedulePoll(site,review,liveBox,5000);
  }else if(DS._resumeTimers&&DS._resumeTimers[site]){
    clearTimeout(DS._resumeTimers[site]);delete DS._resumeTimers[site];
  }
}

/* AI 검토 요청: 파일 고르기 → 버튼 한 번 (자르기·나누기·올리기·보내기·결과 불러오기 자동) */
function dPdfCut(box,s,opt,updReq){
  const st=DS.pdf&&DS.pdf.site===s.id?DS.pdf:(DS.pdf={site:s.id,files:[],outs:[],speed:'quick'});
  if(!st.speed)st.speed='quick';
  const staff=dStaff();
  const sec=el('section','dbox dai');const hd=el('div','dsec');hd.append(el('h3','','② 도면 PDF 고르고 신청'),el('span','note','PDF 고르기 → 방식 고르기 → 신청. 필요한 쪽만 보내려면 쪽 범위를 고치세요.'));sec.append(hd);
  const need=el('div','drvhint');sec.append(need);
  const fi=el('input');fi.type='file';fi.accept='.pdf,application/pdf';fi.multiple=true;fi.setAttribute('aria-label','검토할 PDF 고르기');
  const top=el('div','dfilter');top.append(fi,el('small','note','G: 드라이브 동기화 폴더의 원본을 바로 고르면 됩니다. 파일은 이 브라우저에서 자른 뒤 회사 드라이브를 거쳐 Claude로만 갑니다.'));sec.append(top);
  const tw=el('div');sec.append(tw);
  // 방식 고르기 (T018: Opus 단일 고정 + 채팅용 PDF 받기)
  const MODES=(staff?[[D_AI_MODEL,'자동 검토 · Opus','Opus 단일 적용 · 결과가 오른쪽에 자동으로 채워짐']]:[])
    .concat([['chat','채팅용 PDF 받기','100쪽 이하로 잘라 내려받고, Claude 대화창에 직접 첨부']]);
  if(!MODES.some(m=>m[0]===st.model))st.model=MODES[0][0];
  const mb=el('div','dmode');const md={get value(){return st.model}};
  MODES.forEach(([v,l,d])=>{const w=el('label','dmodeopt');const r=el('input');r.type='radio';r.name='daimode';r.value=v;r.checked=st.model===v;r.onchange=()=>{st.model=v;tally()};
    w.append(r,el('span','',' <b>'+esc(l)+'</b><br><small class="note">'+esc(d)+'</small>'));mb.append(w)});
  sec.append(mb);
  // 속도/비용 방식 고르기 (자동 검토 전용, chat 선택 시 숨김)
  let sb=null;
  if(staff){
    sb=el('div','dmode daispeed');sb.setAttribute('role','radiogroup');sb.setAttribute('aria-label','검토 방식');
    [['quick','빠르게 (기본)','즉시 정가 · 조각이 끝나는 대로 바로 표시'],
     ['batch','천천히 · 싸게 (배치)','50% 할인 · 끝난 뒤 한꺼번에 표시']].forEach(([v,l,d])=>{
      const w=el('label','dmodeopt');const r=el('input');r.type='radio';r.name='daispeed';r.value=v;r.checked=st.speed===v;
      r.onchange=()=>{st.speed=v;tally()};
      w.append(r,el('span','',' <b>'+esc(l)+'</b><br><small class="note">'+esc(d)+'</small>'));sb.append(w);
    });
    sec.append(sb);
  }
  const ctl=el('div','dfilter dairow');const sum=el('span','note daisum');
  const go=dBtn('신청','primary dbig',()=>st.model==='chat'?buildChat():(st.speed==='batch'?runAiBatch():runAiQuick()));const chat=go;
  ctl.append(go,sum);sec.append(ctl);
  const msg=el('div','why');msg.setAttribute('role','status');sec.append(msg);
  DS._quickMsg={site:s.id,el:msg};
  {const q0=dQuickGet(s.id);if(q0&&q0.trackMsg)msg.textContent=dQuickStatusMsg(q0)}
  const setOwnMsg=t=>{const q0=dQuickGet(s.id);if(q0)q0.trackMsg=false;msg.textContent=t};
  let batchBusy=false;
  const outBox=el('div');sec.append(outBox);box.append(sec);
  md.onchange=()=>{st.model=md.value;tally()};
  DS.needUpd=()=>tally();
  fi.onchange=async()=>{const list=[...(fi.files||[])];fi.value='';if(!list.length)return;
    let L;try{setOwnMsg('PDF 도구를 불러오는 중');L=await dPdfLib()}catch(e){setOwnMsg(e.message);return}
    for(const f of list){if(st.files.some(x=>x.name===f.name&&x.size===f.size))continue;
      const it={file:f,name:f.name,size:f.size,count:0,range:'',err:''};st.files.push(it);draw();
      setOwnMsg(f.name+' 읽는 중 ('+dSize(f.size)+')'+(f.size>300*1048576?' · 큰 파일이라 시간이 걸립니다':''));
      try{const doc=await L.PDFDocument.load(await f.arrayBuffer(),{ignoreEncryption:true,updateMetadata:false});it.count=doc.getPageCount();it.range='1-'+it.count}
      catch(e){it.err='읽을 수 없는 PDF입니다 ('+e.message.slice(0,60)+')'}
      draw()}
    setOwnMsg('준비됐습니다. 방식을 고르고 "신청"을 누르세요.')};
  function picked(){return st.files.filter(f=>f.count&&f.pages&&f.pages.length)}
  function tally(){let n=0,bad=0;st.files.forEach(f=>{if(!f.count)return;const r=dRange(f.range,f.count);f.pages=r.pages;f.bad=r.bad;n+=r.pages.length;bad+=r.bad.length});
    const m=md.value;
    if(sb)sb.hidden=m==='chat';
    const taEl=document.querySelector('textarea[aria-label="검토 요청서"]');
    const pLen=taEl?(taEl.value||'').length:0;
    sum.textContent=dAiEstLine(n,m,st.speed,opt.types,pLen,bad);
    const ty=D_RV.filter(r=>opt.types.indexOf(r.k)>=0);
    need.innerHTML=ty.length?'<b>준비할 도면</b><br>'+ty.map(r=>'· '+esc(r.t)+': '+esc(r.need)).join('<br>'):'<span class="warn">먼저 ①에서 검토 종류를 고르세요.</span>';
    if(!ty.length)sum.textContent='검토 종류를 먼저 고르세요';
    const qBusy=m!=='chat'&&st.speed!=='batch'&&dSiteQuickActive(s.id);
    go.disabled=batchBusy||!ty.length||!n||!!bad||(n>600&&m!=='chat')||qBusy;
    st.files.forEach(f=>{if(f.cnt)f.cnt.textContent=f.count?(f.pages||[]).length+'쪽'+(f.bad&&f.bad.length?' · 확인: '+f.bad.join(' '):''):''})}
  function draw(){tw.innerHTML='';if(!st.files.length){tally();return}
    const t=el('table','dt');const th=el('tr');['파일','크기','쪽 범위 (기본: 전체)','보낼 쪽',''].forEach(x=>th.append(el('th','',x)));const thd=el('thead');thd.append(th);t.append(thd);const tb=el('tbody');
    st.files.forEach((f,i)=>{const tr=el('tr');const rg=el('input','drange');rg.value=f.range;rg.placeholder=f.count?'예: 1-12, 40-55':'';rg.disabled=!f.count;rg.setAttribute('aria-label',f.name+' 쪽 범위');
      rg.oninput=()=>{f.range=rg.value;tally()};f.cnt=el('small');
      const td3=el('td');td3.append(rg);const td4=el('td');td4.append(f.cnt);const td5=el('td');td5.append(dBtn('빼기','icon',()=>{st.files.splice(i,1);draw()}));
      tr.append(el('td','',esc(f.name)+(f.err?'<br><small class="warn">'+esc(f.err)+'</small>':'')),el('td','',esc(dSize(f.size))+(f.count?'<br><small>'+f.count+'쪽</small>':f.err?'':'<br><small>읽는 중</small>')),td3,td4,td5);tb.append(tr)});
    t.append(tb);const w=el('div','dtwrap');w.append(t);tw.append(w);tally()}
  const base=()=>s.id+'_검토용_'+dToday();
  const syncReq=()=>{if(DS.reqOpt!==opt)return;const u=DS._reqUpd;if(u&&u.site===s.id&&u.fn)u.fn();else if(updReq)updReq()};
  async function buildChat(){tally();const sel=picked();if(!sel.length)return;batchBusy=true;chat.disabled=go.disabled=true;outBox.innerHTML='';
    try{st.outs.forEach(o=>o.url&&URL.revokeObjectURL(o.url));st.outs=await dBuildOuts(sel,100,base(),m=>{setOwnMsg(m)});st.outs.forEach(o=>{o.url=URL.createObjectURL(o.blob)});
      const attach=st.outs.map(o=>o.name+' ('+o.count+'쪽): '+o.map);
      if(DS.reqOpt===opt){opt.attach=attach;if(dOnSiteReq(s.id))syncReq()}
      const b=el('div','dbox dkeyout');b.append(el('b','','채팅용 파일 '+st.outs.length+'개 (100쪽 이하) · 요청서의 [첨부 파일]에 쪽 대응표를 넣었습니다'));
      st.outs.forEach(o=>{const r=el('div','rowx');const a=el('a','',esc(o.name));a.href=o.url;a.download=o.name;r.append(a,el('small','note',o.count+'쪽 · '+dSize(o.size)+' · '+esc(o.map)));b.append(r)});
      b.append(dBtn('모두 받기','primary',async()=>{for(const o of st.outs){const a=document.createElement('a');a.href=o.url;a.download=o.name;document.body.append(a);a.click();a.remove();await new Promise(z=>setTimeout(z,400))}}));
      b.append(el('small','note','받은 파일을 요청서(위 "요청서 복사")와 함께 Claude 대화창에 올리세요.'));outBox.append(b);setOwnMsg('완료.')}
    catch(e){setOwnMsg('만들지 못했습니다: '+e.message)}finally{batchBusy=false;tally()}}
  async function runAiQuick(){tally();const sel=picked();if(!sel.length)return;
    const mName=dAiModelLabel(md.value,true);
    if(!await uiAsk('AI 자동 검토를 신청합니다 ('+mName+' · 빠르게/즉시).\n'+sum.textContent+'\n신청 뒤 앱 안의 다른 탭·현장·일정표로 이동해도 검토가 이어집니다. 다만 브라우저 탭을 닫거나 새로 고침하면 진행 중인 조각이 끊깁니다.\n보낸 뒤에는 화면에서 취소할 수 없습니다. 계속할까요?',{ok:'신청'}))return;
    if(!go.isConnected||go.disabled)return;
    const taVal=(document.querySelector('textarea[aria-label="검토 요청서"]')||{}).value||'';
    const fixed=dBuildFixed(s,opt,taVal);
    if(fixed.length>D_AI_Q_PROMPT){setOwnMsg('고정 요청서가 60,000자를 넘습니다 ('+fixed.length+'자). 요청서를 줄여 주세요.');return}
    if(fixed.trim().length<20&&(fixed+'위 도면을 검토하라.').trim().length<50){setOwnMsg('검토 요청서가 너무 짧습니다 (50자 이상 필요).');return}
    go.disabled=true;outBox.innerHTML='';
    const review=dMakeReviewId(s.id);
    const q=dQuickStartState(s.id,{review:review,model:md.value,kinds:opt.types.slice(),fixed:fixed});
    if(DS._quickView&&DS._quickView.site===s.id&&DS._quickView.im&&DS._quickView.im.isConnected)DS._quickView.reset();
    dUpdateQuickBadges();
    const say=t=>{if(DS.quick[s.id]!==q)return;q.cutMsg=t;dQuickRefreshView(s.id)};
    dQuickRefreshView(s.id);
    try{
      const cutCount=await dCutSlicesStream(sel,D_AI_Q_PAGES,D_AI_Q_BYTES,base(),piece=>{
        if(DS.quick[s.id]!==q)return;
        const sid=dNextSliceId(q);
        const prompt=dSlicePrompt(piece);
        let status='wait',reason='',code='',retryable=false;
        if(piece.err){status='fail';reason=piece.err;code='AI_TOO_BIG'}
        else if(prompt.length>D_AI_Q_PROMPT){status='fail';reason='조각 요청서가 60,000자를 넘습니다.';code='AI_TOO_BIG'}
        else if((q.fixed+prompt).trim().length<50){status='fail';reason='검토 요청서가 50자 미만입니다.';code='AI_BAD'}
        else if(q.stopped){status='stop';reason=q.stopShort||'중단됨'}
        const sl={id:sid,key:q.review+':'+sid,name:piece.name,pages:piece.count,size:piece.size,map:piece.map,segs:piece.segs,
          blob:piece.blob,driveId:'',prompt:prompt,status:status,result:'',reason:reason,code:code,
          split:false,retryable:retryable,attempt:0,srvAttempt:null,retries:0,lockBackoff:0,retryAt:0,retryTimer:null,
          aiAt:0,upPct:0,cost:0,reused:false,costAdded:false,billedAttempt:0,reclaiming:false,reclaimAttempt:0,sec:null,
          ms:{cut:piece.cutMs||0,cliUp:0,srvUp:null,srvAi:null,rtt:null,parse:0},
          text:null,addedToTable:false,parseErr:'',superseded:false,fromResume:false};
        q.slices.push(sl);
        dQuickPump(q);
      },say,()=>!!q.stopped||DS.quick[s.id]!==q);
      q.cutting=false;q.cutMsg='';
      if(DS.quick[s.id]!==q)return;
      if(!cutCount&&!q.stopped){q.notice='보낼 PDF 조각이 없습니다.';q.finishedAt=Date.now()}
      else if(cutCount){
        const attach=q.slices.map(o=>o.name+' ('+o.pages+'쪽)'+(o.map?': '+o.map:''));
        if(DS.reqOpt===opt){opt.attach=attach;if(dOnSiteReq(s.id))syncReq()}
        if(!q.stopped)setSave('즉시 AI 검토를 시작했습니다 (조각 '+cutCount+'개).');
      }
      if(!dSiteQuickAnyPending(s.id)&&!q.finishedAt)q.finishedAt=Date.now();
      dQuickRefreshView(s.id);
    }catch(e){
      q.cutting=false;q.cutMsg='';
      if(DS.quick[s.id]!==q)return;
      const em=dErrMsg(e);
      if(!q.slices.length)q.review='';
      q.notice='보내지 못했습니다: '+em;
      if(!dSiteQuickAnyPending(s.id)&&!q.finishedAt)q.finishedAt=Date.now();
      dQuickRefreshView(s.id);
    }finally{if(go.isConnected){go.textContent='신청';tally()}}
  }
  async function runAiBatch(){tally();const sel=picked();if(!sel.length)return;
    // T008 R4(V1R4-04): 확인 시점 입력(현장·모델·검토종류·요청서·쪽범위)을 동기 스냅샷해 자르기·업로드 중 이탈·전환·단가 변경 혼입 차단
    const snapModel=md.value,snapKinds=opt.types.slice(),snapEdited=!!opt.edited,snapSite=s.id;
    const snapTa=(document.querySelector('textarea[aria-label="검토 요청서"]')||{}).value||'';
    const snapOpt=Object.assign({},opt,{types:snapKinds,attach:(opt.attach||[]).slice()});
    const snapSel=sel.map(f=>({file:f.file,name:f.name,size:f.size,count:f.count,pages:(f.pages||[]).slice()}));
    // T001-U10: 비용이 드는 신청이라 보내기 전에 쪽수·예상 비용을 한 번 확인. T004: uiAsk, 답한 뒤 단추 상태를 다시 확인
    if(!await uiAsk('AI 자동 검토를 신청합니다 ('+dAiModelLabel(snapModel,true)+' · 천천히/배치).\n'+sum.textContent+'\n보낸 뒤에는 화면에서 취소할 수 없습니다. 계속할까요?',{ok:'신청'}))return;
    if(!go.isConnected||go.disabled||!dOnSiteReq(snapSite))return;
    batchBusy=true;go.disabled=chat.disabled=true;outBox.innerHTML='';
    const say=t=>{setOwnMsg(t);go.textContent=t.length>28?t.slice(0,28)+'…':t};
    const bt0=performance.now();
    try{
      const c0=performance.now();
      let outs=await dBuildOuts(snapSel,600,base(),say),parts=[];
      const cutMs=Math.round(performance.now()-c0);
      const s0=performance.now();
      for(const o of outs)parts=parts.concat(await dSplitOut(o,say));
      const splitMs=Math.round(performance.now()-s0);
      if(parts.length>20)throw new Error('나눈 조각이 '+parts.length+'개라 너무 많습니다 (최대 20개). 쪽 범위를 줄이세요.');
      const attach=parts.map(o=>o.name+' ('+o.count+'쪽): '+o.map);
      if(DS.reqOpt===opt){opt.attach=attach;if(dOnSiteReq(snapSite))syncReq()}
      const snapAuto=dReqText(s,Object.assign({},snapOpt,{attach:attach}));
      const prompt=snapEdited?(snapTa.trim()?dMergeAttach(snapTa,snapAuto):snapTa):snapAuto;
      if(prompt.trim().length<50)throw new Error('검토 요청서가 너무 짧습니다 (50자 이상 필요).');
      const u0=performance.now(),files=[];
      for(let i=0;i<parts.length;i++){const o=parts[i];
        const up=await dUpload(snapSite,new File([o.blob],o.name,{type:'application/pdf'}),p=>say('올리는 중 '+(i+1)+'/'+parts.length+' · '+Math.round(p*100)+'%'),'AI');
        files.push({id:up.fileKey.slice(6),name:o.name,pages:o.count})}
      const upMs=Math.round(performance.now()-u0);
      say('Claude에 보내는 중');
      const m0=performance.now();
      await api('d_ai_submit',{project:snapSite,files:files,model:snapModel,prompt:prompt,kinds:snapKinds},{flow:'AI 배치 신청'});
      const submitMs=Math.round(performance.now()-m0);
      if(typeof perfFlow==='function')perfFlow('AI 배치 신청',1,submitMs,submitMs,files.length+'개 파일',submitMs);
      const totalPages=parts.reduce((a,o)=>a+o.count,0);
      const q=dQuickEnsure(snapSite);
      q.trackMsg=false;
      q.batchTimings.push({at:new Date().toTimeString().slice(0,8),pages:totalPages,parts:parts.length,cutMs:cutMs,splitMs:splitMs,upMs:upMs,submitMs:submitMs,totalMs:Math.round(performance.now()-bt0)});
      dQuickRefreshView(snapSite);
      setOwnMsg('보냈습니다. 결과가 나오면 오른쪽 "③ 검토 결과"에 자동으로 채워집니다. 이 화면을 떠나도 되고, 돌아오면 이어서 받습니다.');
      setSave('AI 검토를 보냈습니다 ('+totalPages+'쪽, 파일 '+parts.length+'개).');
      if(DS.aiReload&&dOnSiteReq(snapSite))DS.aiReload()}
    catch(e){const em='보내지 못했습니다: '+dErrMsg(e);setOwnMsg(em);if(!go.isConnected)setSave(em,true)}
    finally{batchBusy=false;if(go.isConnected){go.textContent='신청';tally()}}}
  draw();
}

/* ---------- AI 검토 실행: 잘라 낸 PDF를 현장 폴더(AI검토)에 올리고 서버가 Claude API 배치로 보냄 ---------- */
const D_AI_PART=40*1048576;   // 서버가 Claude로 한 번에 넘길 수 있는 크기(약 50MB)보다 작게
const dSegMap=segs=>segs.map(g=>g.from+'~'+g.to+'쪽 = '+g.name+' 원본 '+dRangeText(g.src)+'쪽').join(' / ');
/** 40MB 넘는 파일은 쪽을 반씩 나눠 40MB 이하 조각으로 (원본 쪽 대응 유지) */
async function dSplitOut(o,onMsg){
  if(o.size<=D_AI_PART)return [o];
  const L=await dPdfLib(),src=await L.PDFDocument.load(await o.blob.arrayBuffer(),{ignoreEncryption:true,updateMetadata:false}),out=[];
  const segsOf=(a,b)=>{const r=[];let k=1;(o.segs||[]).forEach(g=>{const x=Math.max(a,g.from),y=Math.min(b,g.to);if(x>y)return;r.push({name:g.name,src:g.src.slice(x-g.from,y-g.from+1),from:k,to:k+y-x});k+=y-x+1});return r};
  const make=async(a,b)=>{onMsg&&onMsg(o.name+' '+a+'~'+b+'쪽 나누는 중');const d=await L.PDFDocument.create();(await d.copyPages(src,Array.from({length:b-a+1},(_,i)=>a-1+i))).forEach(p=>d.addPage(p));
    const blob=new Blob([await d.save({useObjectStreams:true})],{type:'application/pdf'});
    if(blob.size>D_AI_PART){if(a===b)throw new Error(o.name+'의 '+a+'쪽 한 장이 40MB를 넘어 보낼 수 없습니다. 그 쪽을 빼고 다시 만드세요.');const m=Math.floor((a+b)/2);await make(a,m);await make(m+1,b);return}
    out.push({blob:blob,size:blob.size,count:b-a+1,segs:segsOf(a,b)})};
  await make(1,o.count);
  return out.map((x,i)=>Object.assign(x,{name:o.name.replace(/\.pdf$/i,'')+'-'+String.fromCharCode(97+i)+'.pdf',map:dSegMap(x.segs)}));
}
function dAiJobsBox(box,s){
  const sec=el('section','dbox');const hd=el('div','dsec');hd.append(el('h3','','AI 검토 작업'));const info=el('span','note');hd.append(info,el('span','grow'));
  DS._aiJobsInfo={site:s.id,el:info};
  const rf=dBtn('상태 새로 고침','icon',()=>load());hd.append(rf);sec.append(hd);const tw=el('div');sec.append(tw);box.append(sec);
  let timer=null,autoTimer=null,autoJid='';DS.aiReload=()=>load();DS.aiDone=DS.aiDone||{};
  const inFlight=new Set();
  const findBtn=jid=>tw.querySelector('button[data-jid="'+CSS.escape(String(jid||''))+'"]');
  const hasViewUndone=()=>{const v=DS._quickView;return !!(v&&v.site===s.id&&v.hasUndone&&v.hasUndone())};
  const holdAuto=()=>dSiteQuickHoldBatchAuto(s.id)||hasViewUndone()||inFlight.size>0||autoTimer!==null;
  let busyLoad=false,again=false,againSkip=false;
  const scheduleAuto=fresh=>{
    const fkey=fresh?String(fresh.id||''):'';
    if(!fresh||DS.aiDone[fresh.id]||inFlight.has(fkey)||!sec.isConnected||!dOnSiteReq(s.id))return;
    if(holdAuto()){
      if(DS._resuming&&DS._resuming[s.id]){
        DS._batchAutoRetry=DS._batchAutoRetry||{};
        DS._batchAutoRetry[s.id]=()=>{scheduleAuto(fresh)};
      }
      return;
    }
    DS.aiDone[fresh.id]=1;
    autoJid=fkey;
    autoTimer=setTimeout(()=>{
      autoTimer=null;autoJid='';
      if(!sec.isConnected||!dOnSiteReq(s.id)){if(!inFlight.has(fkey))delete DS.aiDone[fresh.id];return}
      if(inFlight.has(fkey))return;
      if(holdAuto()){
        delete DS.aiDone[fresh.id];
        if(DS._resuming&&DS._resuming[s.id]){
          DS._batchAutoRetry=DS._batchAutoRetry||{};
          DS._batchAutoRetry[s.id]=()=>{scheduleAuto(fresh)};
        }
        return;
      }
      // T008 R4(V1R4-01): data-jid 정확 일치 버튼만 자동 클릭 (구형 폴백 셀렉터 제거)
      const b=findBtn(fresh.id);
      if(b&&!b.disabled){b.dataset.auto='1';b.click()}
      else if(!inFlight.has(fkey))delete DS.aiDone[fresh.id];
    },300);
  };
  async function load(skipAuto){if(!document.body.contains(sec))return;if(busyLoad){again=true;if(!skipAuto)againSkip=false;return}busyLoad=true;again=false;againSkip=true;   // T001-U04: 이미 바뀐 화면의 타이머는 요청하지 않고, 받는 중에 또 부르면 끝난 뒤 한 번만 더
    try{const r=await api('d_ai_jobs',{project:s.id});
      if(!sec.isConnected||!dOnSiteReq(s.id))return;
      const fresh=r.jobs.find(j=>j.status==='ended'&&!j.costed&&!DS.aiDone[j.id]&&!inFlight.has(String(j.id||'')));   // 막 끝난 검토는 자동으로 결과 채우기 (즉시 검토 진행·미등록 결과 보유·비행 중 보류)
      info.textContent=r.ready?'이번 달 사용 약 $'+r.spent+' / 한도 $'+(r.limit!=null?r.limit:D_AI_LIMIT_DEF):'Claude API 열쇠가 아직 등록되지 않았습니다 (관리자 설정 필요)';draw(r.jobs);
      if(!skipAuto){
        if(fresh)scheduleAuto(fresh);
        else if(DS._batchAutoRetry)delete DS._batchAutoRetry[s.id];
      }
      clearTimeout(timer);if(r.jobs.some(j=>j.status==='in_progress'||j.status==='canceling')&&document.body.contains(sec))timer=setTimeout(load,10000)}
    catch(e){if(sec.isConnected)info.textContent=e.message}finally{busyLoad=false;if(again){const sk=againSkip;againSkip=false;load(sk)}}}
  function draw(jobs){tw.innerHTML='';if(!jobs.length){tw.append(el('div','note','아직 보낸 검토가 없습니다. 왼쪽에서 PDF를 고르고 "신청"을 누르세요.'));return}
    const st={in_progress:'검토 중',canceling:'취소 중',ended:'완료',failed:'실패',empty:'답변 없음 · 다시 신청'};
    tw.append(dTable(['보낸 시각','파일','상태','비용',''],jobs.map(j=>{const act=el('div','rowx');
      if(j.status==='ended'){const jkey=String(j.id||'');const jb=dBtn('결과 불러오기','primary',async e=>{e.stopPropagation();const b=e.currentTarget,isAuto=b.dataset.auto==='1';delete b.dataset.auto;
        if(inFlight.has(jkey))return;
        const clearedAuto=!isAuto&&autoTimer!==null&&autoJid===jkey;
        if(clearedAuto){clearTimeout(autoTimer);autoTimer=null;autoJid=''}
        const autoOwned=isAuto||clearedAuto;
        if(!isAuto&&DS._batchAutoRetry)delete DS._batchAutoRetry[s.id];
        inFlight.add(jkey);
        const resetBtn=()=>{const cb=findBtn(j.id);[b,cb].forEach(x=>{if(x){x.disabled=false;x.textContent='결과 불러오기'}})};
        b.disabled=true;b.textContent='불러오는 중';
        try{const r=await api('d_ai_result',{id:j.id});
          if(!sec.isConnected||!dOnSiteReq(s.id)){if(autoOwned)delete DS.aiDone[j.id];resetBtn();return}
          if(r.status!=='ended'){if(autoOwned)delete DS.aiDone[j.id];setSave('아직 검토 중입니다.');resetBtn();return}
          if(isAuto&&(dSiteQuickHoldBatchAuto(s.id)||hasViewUndone())){delete DS.aiDone[j.id];resetBtn();if(DS._resuming&&DS._resuming[s.id]){DS._batchAutoRetry=DS._batchAutoRetry||{};DS._batchAutoRetry[s.id]=()=>{scheduleAuto(j)}}return}
          if(!String(r.text||'').trim()){DS.aiDone[j.id]=1;inFlight.delete(jkey);resetBtn();setSave(r.stop==='max_tokens'?'AI가 생각하다 출력 한도에 걸려 답변이 비었습니다. 한도를 늘렸으니 같은 PDF로 다시 신청해 주세요.':'답변이 비어 있습니다 ('+r.stop+'). 다시 신청해 주세요.',true);load(true);return}
          if(DS.aiFill&&DS.aiFill(r.text,s.id)===false){if(autoOwned)delete DS.aiDone[j.id];resetBtn();return}
          DS.aiDone[j.id]=1;inFlight.delete(jkey);resetBtn();
          setSave('AI 검토 결과를 불러왔습니다'+(r.cost!=null?' · 비용 약 $'+r.cost:'')+(r.stop==='max_tokens'?' · 답변이 길어 끝이 잘렸을 수 있습니다':''));load(true)}
        catch(x){if(autoOwned)delete DS.aiDone[j.id];if(!sec.isConnected||!dOnSiteReq(s.id))return;setSave(x.message,true);resetBtn()}
        finally{inFlight.delete(jkey)}});jb.dataset.jid=jkey;if(inFlight.has(jkey)){jb.disabled=true;jb.textContent='불러오는 중'}act.append(jb)}
      const fl=el('span','',j.files.length+'개 · '+(j.pages||'?')+'쪽');fl.title=j.files.join('\n');
      return {rec:j,cells:[[new Date(j.at).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}),j.by],[fl,dAiModelLabel(j.model)],[dTag(st[j.status]||j.status,j.status==='ended'?'ok':j.status==='failed'||j.status==='empty'?'warn':'chk'),j.err||''],[j.cost!=null?'$'+j.cost:'예상 최대 $'+j.est],[act]]}})))}
  load();
}

/* ---------- 관리자: 접속 기록 ---------- */
/* T001-U03: 열쇠 관리 ↔ 접속 기록은 같은 d_keys 를 쓴다. 관리자 화면 안에서 두 탭을 오갈 때만 (1분 안) 받은 것을 쓴다 (같은 메뉴 다시 누름은 새로 받음, T001-V1R2-03).
   T001-V1-03: 관리자 화면에 다른 화면에서 새로 들어오면 (showAdmin) 항상 새로 받고, 열쇠 저장·교체는 성공·실패 모두 버린다 */
/* T001-V1R3-02: 받는 중인 d_keys 는 DS.keysP 에 두고 탭 전환 때 함께 쓴다. 캐시를 비우는 곳에서 DS.keysP 도 버리면, 늦게 온 옛 응답은 캐시를 채우지 않는다 (캐시는 dKeysGet 만 채운다. dKeysPage 는 다시 쓰지 않는다, T001-V1R4-01). 실패하면 지워서 다음에 다시 받는다 */
function dKeysGet(){if(DS.keys&&Date.now()-(DS.keysAt||0)<60000)return Promise.resolve(DS.keys);
  if(DS.keysP)return DS.keysP;   // T001-V1R3-02
  const myGen=typeof BRD_SESSION_GEN==='number'?BRD_SESSION_GEN:0;
  const p=api('d_keys').then(K=>{if(DS.keysP===p&&!(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||!(typeof hasAuth==='function'?hasAuth():KEY)))){DS.keys=K;DS.keysAt=Date.now();DS.keysP=null}return K},
    e=>{if(DS.keysP===p)DS.keysP=null;throw e});   // T001-V1R3-02
  DS.keysP=p;return p}
async function dAccessPage(box){
  const wrap=el('div');wrap.textContent='불러오는 중';box.append(wrap);
  let K;try{K=await dKeysGet()}catch(e){wrap.textContent=e.message;return}
  wrap.innerHTML='';const today=K.today||dToday(),dd=(a,b)=>Math.round((new Date(a)-new Date(b))/864e5);
  const ks=K.keys.slice().sort((a,b)=>(b.last||b.lastSeen||'')<(a.last||a.lastSeen||'')?-1:(b.last||b.lastSeen||'')>(a.last||a.lastSeen||'')?1:0);
  const ext=k=>D_ROLES_EX.indexOf(k.role)>=0;
  const accMode=(typeof IS_JWT!=='undefined'&&IS_JWT)||!!(K.keys&&K.keys.length&&K.keys[0].uid&&!K.keys[0].key);
  const state=k=>k.status==='중지'?['중지','warn']:k.locked?['로그인 잠금','warn']:k.expiry&&k.expiry<today?['만료','warn']:accMode&&k.migrated===false?['미전환','chk']:k.expiry&&dd(k.expiry,today)<=30?['만료 '+dd(k.expiry,today)+'일 전','chk']:!(k.last||k.lastSeen)?['접속 없음','chk']:['사용 중','ok'];
  const lastOf=k=>String(k.last||k.lastSeen||'').slice(0,16).replace('T',' ');
  const matchF=(k,f)=>f==='all'||(f==='n30'?!!(lastOf(k)&&dd(today,lastOf(k).slice(0,10))<=30):f==='soon'?!!(k.status!=='중지'&&k.expiry&&k.expiry>=today&&dd(k.expiry,today)<=30):f==='never'?!!(!lastOf(k)&&k.status!=='중지'):f==='dead'?!!(k.status==='중지'||k.locked||(k.expiry&&k.expiry<today)):true);
  const n30=ks.filter(k=>matchF(k,'n30')).length,soon=ks.filter(k=>matchF(k,'soon')).length,never=ks.filter(k=>matchF(k,'never')).length,dead=ks.filter(k=>matchF(k,'dead')).length;
  const st=DS.af||(DS.af={q:'',f:'all'});
  const kpiWrap=el('div');wrap.append(kpiWrap);
  const fb=el('div','dfilter');
  const qi=el('input');qi.type='search';qi.placeholder=accMode?'이름·아이디·소속·현장 검색':'이름·소속·현장 검색';qi.value=st.q;qi.setAttribute('aria-label','접속 기록 검색');
  fb.append(qi,el('span','grow'));wrap.append(fb);
  wrap.append(el('div','note','최근 접속은 한 시간에 한 번만 기록됩니다. 줄을 누르면 해당 '+(accMode?'계정':'열쇠')+' 설정 창이 바로 열립니다.'));
  const tw=el('div');wrap.append(tw);
  const draw=()=>{
    const kpis=dKpis([
      [accMode?'전체 계정':'전체 열쇠',ks.length,'', '', ()=>{st.f='all';draw()}],
      ['30일 안 접속',n30,'클릭 필터','',()=>{st.f=st.f==='n30'?'all':'n30';draw()}],
      ['만료 30일 이내',soon,'클릭 필터',soon?'warn':'',()=>{st.f=st.f==='soon'?'all':'soon';draw()}],
      ['한 번도 안 씀',never,'클릭 필터','',()=>{st.f=st.f==='never'?'all':'never';draw()}],
      ['중지·만료',dead,'클릭 필터',dead?'warn':'',()=>{st.f=st.f==='dead'?'all':'dead';draw()}]
    ]);
    const kKeys=['all','n30','soon','never','dead'];
    [...kpis.querySelectorAll('button.kpi')].forEach((b,idx)=>{b.setAttribute('aria-pressed',String(st.f===kKeys[idx]))});
    kpiWrap.replaceChildren(kpis);
    tw.innerHTML='';const qq=st.q.trim().toLowerCase();
    const L=ks.filter(k=>matchF(k,st.f)&&(!qq||[k.name,k.loginId,k.org,Array.isArray(k.sites)?k.sites.join(','):k.sites,k.role].join(' ').toLowerCase().includes(qq)));
    if(!L.length){const em=el('div','dbox note','조건에 맞는 '+(accMode?'계정':'열쇠')+'이 없습니다. ');if(st.q||st.f!=='all')em.append(dBtn('필터 초기화','icon',()=>{st.q='';st.f='all';qi.value='';draw()}));tw.append(em);return}
    tw.append(dTable(['이름','역할 · 소속','현장','최근 접속','만료일','상태'],L.map(k=>{const st0=state(k);
      const lStr=lastOf(k),ago=lStr?dd(today,lStr.slice(0,10)):null;
      const agoTxt=ago==null?'':ago<=0?'오늘':ago+'일 전';
      const subId=k.loginId||(k.key?k.key.slice(0,4)+'…':'미전환');
      const sitesTxt=Array.isArray(k.sites)?k.sites.join(', '):String(k.sites||'');
      return {rec:k,cells:[[k.name,subId],[k.role,k.org||(ext(k)?'외부':'사내')],[sitesTxt==='*'||k.role==='관리자'?'전체':sitesTxt||'-'],[lStr||'기록 없음',agoTxt],[k.expiry||'없음'],[dTag(st0[0],st0[1])]]}}),k=>dKeyForm(k,ext(k))));
  };
  qi.oninput=()=>{st.q=qi.value;draw()};draw();
}
/* ---------- 관리자: AI 사용량 (UX-01: detail:true + d_ai_unhold 예약 풀기) ---------- */
const D_AI_ST_KO={in_progress:'검토 중',canceling:'취소 중',ended:'완료',failed:'실패',empty:'답변 없음',uploading:'올리는 중',analyzing:'분석 중'};
async function dAiUsagePage(box){
  const wrap=el('div');wrap.textContent='불러오는 중';box.append(wrap);
  let U,H=null;
  try{
    const [uRes,hRes]=await Promise.all([api('d_ai_usage',{detail:true}),api('d_ai_unhold',{ids:[]}).catch(()=>null)]);
    U=uRes;H=hRes;
  }catch(e){wrap.textContent=e.message;return}
  wrap.innerHTML='';const m=x=>x.slice(0,4)+'.'+x.slice(4);
  const lim=U.limit!=null?U.limit:D_AI_LIMIT_DEF;
  const spent=Number(U.spent)||0;
  const pendAmt=H&&H.pending!=null?Number(H.pending)||0:0;
  const heldAmt=H&&H.held!=null?Number(H.held)||0:0;
  const resAmt=Math.round((pendAmt+heldAmt)*100)/100;
  const totAmt=Math.round((spent+resAmt)*100)/100;
  const pctSpent=lim?Math.round(spent/lim*100):0;
  const pctRes=lim?Math.round(resAmt/lim*100):0;
  const pctTot=lim?Math.round(totAmt/lim*100):0;
  const kp=dKpis([
    ['이번 달 사용','$'+spent,'정산 완료 비용',''],
    ['진행 · 미수거 예약','$'+resAmt,H?'배치 $'+pendAmt+' · 즉시 $'+heldAmt:'예약 정보 미지원',resAmt>0?'warn':''],
    ['월 한도','$'+lim,'사용+예약 $'+totAmt,''],
    ['사용+예약률',pctTot+'%','실사용 '+pctSpent+'% + 예약 '+pctRes+'%',pctTot>=80?'bad':pctTot>=60?'warn':''],
    ['누적 검토',U.log.length+'건',U.jobRows!=null?'AI 작업 탭 '+U.jobRows+'줄':'',''],
    ['API 열쇠',U.ready?'등록됨':'없음','',U.ready?'':'bad']
  ]);
  wrap.append(kp);
  const bar=el('div','dusebar');
  const f1=el('i');f1.style.width=Math.min(100,pctSpent)+'%';if(pctTot>=80)f1.className='hi';bar.append(f1);
  if(pctRes>0){const f2=el('i','res');f2.style.width=Math.min(Math.max(0,100-Math.min(100,pctSpent)),pctRes)+'%';f2.title='진행 · 미수거 예약 $'+resAmt;bar.append(f2)}
  wrap.append(bar,
    el('div','note','한도를 넘으면 새 신청이 막힙니다 (이번 달 사용액 + 배치 미수거 예약 + 즉시 진행 예약 합산 기준). 월 기본 한도는 $'+D_AI_LIMIT_DEF+'이며, 서버 환경변수 CLAUDE_MONTHLY_LIMIT_USD에서 바꿉니다. AI 모델은 Opus 단일 기준 (배치는 50% 할인, 즉시 검토는 정가) 추정치입니다.'));
  // 현재 한도 예약 목록 및 [예약 풀기] (K21 · UX-01)
  const sec=(t,c,sub)=>{const b=el('section','dbox');const hd=el('div','dsec');hd.append(el('h3','',t));if(sub)hd.append(el('span','note',esc(sub)));b.append(hd,c);return b};
  if(H&&Array.isArray(H.holds)&&H.holds.length){
    wrap.append(sec('현재 한도 예약 ('+H.holds.length+'건)',dTable(['방식','보낸 시각','현장','상태','예상(USD)',''],H.holds.map(h=>{
      const act=el('div','rowx');
      if(h.mode==='배치'){
        const ub=dBtn('예약 풀기','danger',async e=>{
          e.stopPropagation();
          if(!await uiAsk('배치 작업('+h.id+')의 한도 예약($'+h.est+')을 풉니다.\nClaude 배치를 취소하지는 않으며, 이번 달 한도 예약에서만 제외하고 실패 상태로 표시합니다. 계속할까요?',{title:'AI 예약 풀기',ok:'예약 풀기',danger:true}))return;
          ub.disabled=true;ub.textContent='푸는 중';
          try{
            const r=await api('d_ai_unhold',{ids:[h.id]});
            const x=(r.results&&r.results[0])||{};
            if(x.ok===false)throw new Error(x.error||'예약을 풀지 못했습니다.');
            setSave('배치 예약을 풀었습니다 (이번 달 한도 해제 $'+(r.released||0)+').');
            renderDesign();
          }catch(err){setSave(err.message,true);ub.disabled=false;ub.textContent='예약 풀기'}
        });
        act.append(ub);
      }else{
        act.append(el('small','note','7분 후 자동 정리'));
      }
      return {cells:[[h.mode],[String(h.at||'').replace('T',' ').slice(0,16)],[h.site||'-'],[dTag(D_AI_ST_KO[h.status]||h.status||'진행 중','chk')],['$'+h.est],[act]]};
    })),'미수거 배치 예약을 풀면 이번 달 한도에서 즉시 제외됩니다 (즉시 조각은 7분 뒤 자동 정리)'));
  }
  const g=el('div','drv2');const L=el('div','drvcol'),R=el('div','drvcol');g.append(L,R);wrap.append(g);
  const mk=Object.keys(U.months).sort().reverse();
  L.append(sec('월별',mk.length?dTable(['월','비용'],mk.map(k=>({cells:[[m(k)],[U.months[k]==null?'확인 불가':'$'+U.months[k]]]}))):el('div','note','기록 없음')));
  const bySite={};U.log.forEach(x=>{const o=bySite[x.site]=bySite[x.site]||{n:0,p:0,c:0};o.n++;o.p+=x.pages;o.c+=x.cost});
  const sk=Object.keys(bySite).sort((a,b)=>bySite[b].c-bySite[a].c);
  R.append(sec('현장별 (누적)',sk.length?dTable(['현장','검토','쪽수','비용'],sk.map(k=>({cells:[[k],[bySite[k].n+'건'],[bySite[k].p+'쪽'],['$'+Math.round(bySite[k].c*100)/100]]}))):el('div','note','기록 없음')));
  wrap.append(sec('검토 기록 (최근 100건)',U.log.length?dTable(['날짜','현장','요청자','방식','모델','쪽수','걸린 시간','토큰 (입력 / 출력)','비용'],U.log.slice(0,100).map(x=>({cells:[[x.at],[x.site],[x.by],[x.mode||'-'],[dAiModelLabel(x.model,true)],[x.pages+'쪽'],[x.sec!=null?x.sec+'초':'-'],[x.inTok.toLocaleString()+' / '+x.outTok.toLocaleString()],['$'+x.cost]]}))):el('div','note','아직 기록이 없습니다. 이번 배포 뒤 끝난 검토부터 기록됩니다.')));
  const pend=U.jobs.filter(j=>j.status!=='ended');
  if(pend.length)wrap.append(sec('최근 미완료 · 실패 배치 작업',dTable(['보낸 시각','현장','요청자','상태','예상 최대'],pend.map(j=>({cells:[[String(j.at).replace('T',' ').slice(0,16)],[j.site],[j.by],[dTag(D_AI_ST_KO[j.status]||j.status,j.status==='failed'||j.status==='empty'?'warn':'chk'),j.err||''],['$'+j.est]]})))));
}

/* ---------- 관리자: 실무 푸시 알림 설정 (Zalo OA/ZNS 사전 준비 · 원클릭 복사 · 발송 로그) ---------- */
const D_NOTIFY_CH={zalo_oa:'Zalo OA 1:1',zalo_group:'Zalo 그룹',zalo_zns:'Zalo ZNS',webhook:'Webhook'};
const D_NOTIFY_ST={sent:['발송됨','ok'],dry_run:['시뮬레이션','chk'],failed:['실패','warn']};
async function dNotifyPage(box){
  const wrap=el('div');wrap.textContent='알림 설정과 최근 발송 기록을 불러오는 중';box.append(wrap);
  let S,prevDaily=null;
  try{
    [S,prevDaily]=await Promise.all([
      api('notify_status',{}),
      api('notify_preview_daily',{kind:'daily'}).catch(()=>null)
    ]);
  }catch(e){wrap.textContent=e.message;return}
  wrap.innerHTML='';
  const C=S.config||{enabled:true,dryRun:true,zaloMode:'oa_cs',zaloGroupId:'',webhookUrl:'',events:{}};
  const us=S.userStats||{total:0,with_zalo:0,with_phone:0};
  const env=S.envStatus||{};
  const logs=Array.isArray(S.logs)?S.logs:[];
  const labels=S.eventLabels||{};

  const sec=(t,bodyNodes,sub,rightBtns)=>{
    const b=el('section','dbox');
    const hd=el('div','dsec');
    hd.append(el('h3','',t));
    if(sub)hd.append(el('span','note',esc(sub)));
    if(rightBtns&&rightBtns.length){hd.append(el('span','grow'));rightBtns.forEach(bt=>hd.append(bt))}
    b.append(hd);
    [].concat(bodyNodes||[]).forEach(n=>{if(n)b.append(n)});
    return b;
  };

  // 1) 상단 KPI 요약
  wrap.append(dKpis([
    ['Zalo API 상태',S.zaloReady?'연동됨':'사전 준비',S.zaloReady?(S.tokenUpdatedAt?'토큰 갱신 '+S.tokenUpdatedAt:'실발송 가능'):'API 구매 후 키만 입력',S.zaloReady?'ok':'warn'],
    ['발송 모드',C.dryRun?'시뮬레이션':'실발송',C.dryRun?'발송 대신 기록만 저장':(D_NOTIFY_CH[C.zaloMode==='zns'?'zalo_zns':C.zaloMode==='oa_group'?'zalo_group':'zalo_oa']||'Zalo'),C.dryRun?'':'ok'],
    ['Zalo 수신 계정',us.with_zalo+' / '+us.total+'명','전화번호 '+us.with_phone+'명 (계정 관리에서 입력)',''],
    ['최근 알림 기록',logs.length+'건',S.webhookReady?'Webhook 보조 연결됨':'Webhook 미연결','']
  ]));

  // 2) 지금 바로 쓰는 Zalo 원클릭 요약 복사 박스
  const copyTa=el('textarea');
  copyTa.rows=7;copyTa.style.width='100%';copyTa.style.fontFamily='var(--font-mono)';copyTa.style.fontSize='12.5px';copyTa.style.padding='10px';copyTa.style.border='1px solid var(--rule)';copyTa.style.borderRadius='6px';
  copyTa.setAttribute('aria-label','Zalo 복사 문구');
  copyTa.value=(prevDaily&&prevDaily.text)||'불러오는 중...';
  const copyMsg=el('div','note','Zalo API 구매 전에도 아래 문구를 복사해 CM팀 Zalo 단체방에 바로 붙여 넣을 수 있습니다.');
  const loadPrev=async(kind,btn)=>{
    if(btn)btn.disabled=true;
    copyTa.value='최신 현황을 집계하는 중...';
    try{
      const r=await api('notify_preview_daily',{kind});
      copyTa.value=r.text||'';
      setSave(kind==='weekly'?'주간 사업 현황 Zalo 문구를 불러왔습니다.':'오늘 기한 초과 · 마감 임박 Zalo 문구를 불러왔습니다.');
    }catch(e){copyTa.value='불러오기 실패: '+e.message;setSave(e.message,true)}
    finally{if(btn)btn.disabled=false}
  };
  const bDaily=dBtn('오늘 마감 · 지연 요약','',()=>loadPrev('daily',bDaily));
  const bWeekly=dBtn('주간 사업 현황','',()=>loadPrev('weekly',bWeekly));
  const bCopy=dBtn('Zalo 문구 복사','primary',()=>dCopy(copyTa.value,'Zalo 알림 문구를 복사했습니다. 단체방에 바로 붙여 넣으세요.'));
  wrap.append(sec('지금 바로 쓰는 Zalo 공지 문구',[copyMsg,copyTa],'매일 08:30(VN) 자동 집계되는 문구와 동일',[bDaily,bWeekly,bCopy]));

  // 3) 설정 폼 (좌) + Zalo API 개통 체크리스트 (우)
  const g=el('div','drv2');const L=el('div','drvcol'),R=el('div','drvcol');g.append(L,R);wrap.append(g);

  const frm=el('div','dfm');
  const fld=(label,node,help,wide)=>{
    const w=el('label','dff'+(wide?' wide':''));
    w.append(el('span','dfl',label),node);
    if(help){const h=el('small','note');h.textContent=help;w.append(h)}
    frm.append(w);return w;
  };
  const chkRow=(text,checked,help)=>{
    const w=el('div','dff wide');
    const lb=el('label');lb.style.display='inline-flex';lb.style.alignItems='center';lb.style.gap='8px';lb.style.fontWeight='600';lb.style.cursor='pointer';
    const cb=el('input');cb.type='checkbox';cb.checked=!!checked;cb.style.width='auto';cb.style.flex='0 0 auto';cb.style.margin='0';
    lb.append(cb,document.createTextNode(text));
    w.append(lb);
    if(help){const h=el('small','note');h.textContent=help;w.append(h)}
    frm.append(w);return cb;
  };

  const cbEn=chkRow('전체 실무 알림 활성화',C.enabled,'끄면 모든 자동 발송과 기록이 중단됩니다.');
  const cbDry=chkRow('시뮬레이션 모드 (Zalo API 개통 전 권장)',C.dryRun,'켜 두면 실제 Zalo로 보내지 않고, 발송될 문구와 대상만 아래 기록표에 남깁니다.');
  const selMode=el('select');
  [['oa_cs','Zalo OA 1:1 메시지 (팔로워 User ID)'],['oa_group','Zalo OA 그룹방 메시지 (GMF)'],['zns','Zalo ZNS 알림톡 (전화번호 템플릿)']].forEach(([v,l])=>{
    const o=el('option');o.value=v;o.textContent=l;selMode.append(o);
  });
  selMode.value=C.zaloMode||'oa_cs';
  fld('Zalo 발송 방식',selMode,'Zalo OA 개통 후 사용할 전송 채널입니다.');

  const inGrp=el('input');inGrp.value=C.zaloGroupId||'';inGrp.placeholder='OA 그룹방 사용 시 group_id 입력';
  fld('Zalo 그룹 ID (선택)',inGrp,'발송 방식이 "Zalo OA 그룹방"일 때 필수입니다.');

  const inWh=el('input');inWh.type='url';inWh.value=C.webhookUrl||'';inWh.placeholder='https://hooks.slack.com/... (선택 사항)';
  fld('보조 Webhook 주소 (선택)',inWh,'Slack · Teams · Google Chat 웹훅을 넣으면 실발송 모드에서 함께 전송됩니다.',true);

  const evBox=el('div','dchk');evBox.style.display='grid';evBox.style.gridTemplateColumns='repeat(auto-fill,minmax(240px,1fr))';evBox.style.gap='6px 12px';
  const evOrder=['req_created','req_answered','ext_submitted','daily_overdue','weekly_digest','ai_batch_done'];
  const evChks={};
  evOrder.forEach(k=>{
    const lb=el('label');lb.style.display='inline-flex';lb.style.alignItems='center';lb.style.gap='6px';lb.style.cursor='pointer';
    const c=el('input');c.type='checkbox';c.checked=C.events[k]!==false;c.style.width='auto';c.style.flex='0 0 auto';c.style.margin='0';
    evChks[k]=c;
    lb.append(c,document.createTextNode(labels[k]||k));
    evBox.append(lb);
  });
  const evWrap=el('div','dff wide');evWrap.append(el('span','dfl','알림을 보낼 실무 이벤트 (6종)'),evBox);frm.append(evWrap);

  const actRow=el('div','rowx');actRow.style.marginTop='10px';
  const bSave=dBtn('알림 설정 저장','primary',async()=>{
    bSave.disabled=true;
    try{
      const events={};evOrder.forEach(k=>{events[k]=!!evChks[k].checked});
      await api('notify_save',{
        enabled:cbEn.checked,
        dryRun:cbDry.checked,
        zaloMode:selMode.value,
        zaloGroupId:inGrp.value.trim(),
        webhookUrl:inWh.value.trim(),
        events
      });
      setSave('알림 설정을 저장했습니다.');
      renderDesign();
    }catch(e){setSave(e.message,true);bSave.disabled=false}
  });
  const bTest=dBtn('테스트 알림 실행','',async()=>{
    bTest.disabled=true;
    try{
      const r=await api('notify_test',{});
      const st0=(r.results&&r.results[0]&&r.results[0].status)||'dry_run';
      setSave(st0==='sent'?'테스트 알림을 실발송했습니다.':'테스트 알림을 시뮬레이션 기록에 저장했습니다.');
      renderDesign();
    }catch(e){setSave(e.message,true);bTest.disabled=false}
  });
  actRow.append(bSave,bTest);
  L.append(sec('알림 정책 설정',[frm,actRow],'저장 즉시 서버에 반영됩니다'));

  // 우측: Zalo API 개통 체크리스트
  const chkRows=[
    ['ZALO_APP_ID','Zalo 개발자 앱 ID',env.appId],
    ['ZALO_APP_SECRET','앱 시크릿 키 (토큰 자동 갱신)',env.appSecret],
    ['ZALO_OA_ID','공식 계정(OA) ID',env.oaId],
    ['ZALO_REFRESH_TOKEN','OA Refresh Token (자동 로테이션 저장)',env.refreshToken],
    ['ZALO_ZNS_TEMPLATE_ID','ZNS 승인 템플릿 ID (ZNS 모드 시 선택)',env.znsTemplateId]
  ];
  const guide=el('div','note');guide.style.marginTop='10px';guide.style.lineHeight='1.6';
  guide.innerHTML='<b>Zalo API 구매 후 개통 3단계 (코드 수정 불필요)</b><br>'
    +'1) Cloud Run 환경변수(또는 .env)에 위 4개 키 등록 후 배포 스크립트 실행<br>'
    +'2) <b>계정 관리</b>에서 사내 팀원별 전화번호 또는 Zalo User ID 입력<br>'
    +'3) 왼쪽 <b>시뮬레이션 모드</b> 체크 해제 후 [알림 설정 저장] -> [테스트 알림 실행]';
  R.append(sec('Zalo API 개통 준비 체크리스트',[
    dTable(['환경변수','용도','상태'],chkRows.map(([k,desc,ok])=>({cells:[[el('span','mono',k)],[desc],[dTag(ok?'등록됨':'미등록',ok?'ok':'')]]}))),
    guide
  ],'v4 OAuth Refresh Token 자동 갱신 지원'));

  // 4) 최근 발송 · 시뮬레이션 로그
  wrap.append(sec('최근 알림 발송 · 시뮬레이션 기록 (최대 50건)',
    logs.length
      ? dTable(['시각 (VN)','이벤트','채널','수신 대상','상태','내용 / 사유',''],logs.map(x=>{
          const stInfo=D_NOTIFY_ST[x.status]||[x.status||'기록',''];
          const brief=(x.title||'')+(x.error?' ('+x.error+')':'');
          const cBtn=dBtn('문구 복사','icon',e=>{e.stopPropagation();dCopy(x.body||x.title,'알림 원문을 복사했습니다.')});
          return {cells:[
            [x.at||'-'],
            [x.eventLabel||x.eventType],
            [D_NOTIFY_CH[x.channel]||x.channel],
            [x.recipient||'-'],
            [dTag(stInfo[0],stInfo[1])],
            [brief.slice(0,90),x.body?x.body.split('\n').slice(1,3).join(' · ').slice(0,110):''],
            [cBtn]
          ]};
        }))
      : el('div','note','아직 알림 기록이 없습니다. 위 [테스트 알림 실행]을 누르거나 협의 요청을 보내면 기록됩니다.'),
    '자동 집계 스케줄: 평일·토 08:30(일일) · 매주 월 08:00(주간)'));
}

/* ---------- T017 관리자: 리비전 로그 (output/back/API_REVLOG.md 6절) ----------
   차수 · 변경 내용 = 화면 저장소의 revisions.json, 차수별 운영 메모 · 가동 서버 표기 = 서버 rev_list (관리자만).
   모든 글은 텍스트 노드로만 그린다 (innerHTML 금지). 메모 저장 = rev_note_save (판 rev 필수, STALE 이면 서버 메모를 보여 주고 확인 뒤 다시 저장).
   서버가 답하지 않으면 쓴 글을 이 브라우저에 임시 보관 (decv_revnote_ 접두사 : 사용자 글이라 캐시 공간 정리 (decv_cache_) 에는 안 걸리고, 열쇠 지우기 (brdCacheClearAll) 때 함께 지워짐) */
const RV_TYPES={feat:'신규 기능',perf:'속도·구조',fix:'오류 수정',sec:'권한·보안'};
const RV_TAG_RE=/^R\d{2}(\.\d{1,2})?$/,RV_MAX=2000;
const RV={gen:0,c:null,rel:null,relErr:'',srv:null,srvErr:'',srvOff:false,srvLate:false,notes:{},f:'all',q:'',cards:{},hist:false,skip:0,sesGen:0,
  listWait:10000,saveWait:10000};   // T017 fix1 (V1R1-03 · 04): 이 창 안 대기 상한 (공통 api() 는 그대로). rev_list 는 넘으면 차수 표부터, 메모 저장은 넘으면 안내 + 다시 저장 가능
const RV_LIST_WAIT_MSG='서버 메모를 불러오지 못했습니다 : 응답이 없습니다 (늦게 오면 채웁니다).';
/** 저장 중인 카드가 있으면 창을 닫지 않는다 (uiWin lock : ✕ · Esc · 뒤로 · [다시 불러오기] 잠금). T017 fix1 (V1R1-02) */
function rvBusyAny(){return Object.keys(RV.cards).some(t=>RV.cards[t].busy)}
function rvBusy(k,on){k.busy=!!on;const c=RV.c;if(!c||!c.dlg.open)return;if(on)c.hideBand();c.refresh();   // T017 fix2 (V1R2-01): 잠글 때 미리 떠 있던 띠 (메모 버리고 닫기) 를 숨김 (c.save · 열쇠 갱신 · 마법사와 같게)
  c.setStatus(rvBusyAny()?'메모 저장 중...':'')}
function rvIsAdmin(){const authed=typeof hasAuth==='function'?hasAuth():(typeof KEY!=='undefined'&&!!KEY);return !!(authed&&PERMS&&PERMS.all&&!PERMS.external&&!(typeof EXTERNAL!=='undefined'&&EXTERNAL))}
function rvTx(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=String(text);return n}
function rvTagKey(t){const m=/^R(\d{2})(?:\.(\d{1,2}))?$/.exec(String(t||''));return m?[+m[1],m[2]==null?-1:+m[2]]:null}
function rvTagCmp(a,b){const x=rvTagKey(a),y=rvTagKey(b);if(!x||!y)return x?-1:y?1:String(a)<String(b)?-1:String(a)>String(b)?1:0;return x[0]-y[0]||x[1]-y[1]}
/** 지금 화면의 ?v= 캐시 번호 (배포기가 design.js?v=<번호> 로 바꿈, 개발판은 0) */
function rvCacheNo(){const s=document.querySelector('script[src*="design.js"]');const m=s&&/[?&]v=([^&#]*)/.exec(s.getAttribute('src')||'');try{return m?decodeURIComponent(m[1]):''}catch(e){return m?m[1]:''}}
/** revisions.json 검사 : 형식이 맞는 차수만 쓰고 나머지는 센다 (화면이 깨지지 않게) */
function rvParse(j){
  if(!j||typeof j!=='object'||j.schema!=='brd-revisions/1'||!Array.isArray(j.releases))throw new Error('revisions.json 형식이 맞지 않습니다.');
  const out=[],seen={};let bad=0;
  j.releases.forEach(r=>{
    if(!r||typeof r!=='object'||typeof r.tag!=='string'||!RV_TAG_RE.test(r.tag)||seen[r.tag]||(r.status!=='deployed'&&r.status!=='planned')||!Array.isArray(r.changes)){bad++;return}
    seen[r.tag]=1;const s=v=>v==null?'':String(v);
    const ch=r.changes.filter(c=>c&&typeof c==='object'&&RV_TYPES[c.type]&&typeof c.text==='string'&&c.text.trim()).map(c=>({type:c.type,text:c.text,ref:s(c.ref)}));
    bad+=r.changes.length-ch.length;
    const rd=Array.isArray(r.redeploys)?r.redeploys.filter(x=>x&&typeof x==='object').map(x=>({deployedAt:s(x.deployedAt),server:s(x.server),front:s(x.front),cache:s(x.cache)})):[];
    out.push({tag:r.tag,status:r.status,deployedAt:s(r.deployedAt),server:s(r.server),front:s(r.front),cache:s(r.cache),title:s(r.title),changes:ch,redeploys:rd})});
  out.sort((a,b)=>rvTagCmp(b.tag,a.tag));   // 최신 차수 먼저
  return {list:out,bad:bad,generatedAt:j.generatedAt?String(j.generatedAt):''};
}
async function rvLoadRel(){
  const ac=typeof AbortController==='function'?new AbortController():null,to=ac?setTimeout(()=>ac.abort(),10000):0;
  try{const r=await fetch('revisions.json',{cache:'no-cache',credentials:'omit',signal:ac?ac.signal:undefined});
    if(!r.ok)throw new Error('revisions.json 을 받지 못했습니다 ('+r.status+').');
    let j;try{j=await r.json()}catch(e){throw new Error('revisions.json 을 읽지 못했습니다.')}
    return rvParse(j)}
  catch(e){throw new Error(e&&e.name==='AbortError'?'revisions.json 응답이 없습니다.':(e&&e.message)||'revisions.json 을 받지 못했습니다.')}
  finally{if(to)clearTimeout(to)}
}
/* 이 브라우저 임시 보관 (서버 미응답 때만) : {tag:{note, base, at}} */
/* T017 fix2 (V1R2-04): 키 = decv_revnote_<열쇠 해시>. 예전 키 (decv_cache_revnote_, 개발 중에만 생김) 에 남은 글은 창을 열 때 옮긴다 */
const RV_DRAFT_PRE='decv_revnote_';
function rvDraftKey(){const k=typeof IS_JWT!=='undefined'&&IS_JWT?(typeof AUTH_UID!=='undefined'&&AUTH_UID||(PERMS&&PERMS.uid)||''):(typeof KEY!=='undefined'?KEY:'');return k&&typeof brdKeyHash==='function'?RV_DRAFT_PRE+brdKeyHash(k):''}
function rvDraftMove(){const k=rvDraftKey(),o=typeof brdCacheKey==='function'?brdCacheKey('revnote'):'';if(!k||!o)return;
  try{const v=localStorage.getItem(o);if(v==null)return;let a={};try{a=JSON.parse(v)}catch(e){}
    if(a&&typeof a==='object'&&!Array.isArray(a)){const m=Object.assign(a,rvDrafts());if(Object.keys(m).length)localStorage.setItem(k,JSON.stringify(m))}   // 새 키의 글이 있으면 그것이 우선
    localStorage.removeItem(o)}catch(e){}}
function rvDrafts(){const k=rvDraftKey();if(!k)return {};try{const o=JSON.parse(localStorage.getItem(k)||'{}');return o&&typeof o==='object'&&!Array.isArray(o)?o:{}}catch(e){return {}}}
function rvDraftSet(tag,v){const k=rvDraftKey();if(!k)return false;try{const o=rvDrafts();if(v==null)delete o[tag];else o[tag]=v;
  if(Object.keys(o).length)localStorage.setItem(k,JSON.stringify(o));else localStorage.removeItem(k);return true}catch(e){return false}}
/** 서버 메모 다듬기 (서버 규칙과 같게 : 줄바꿈 \n, 제어 문자 제거, 앞뒤 공백) : 고친 것 판단 · 글자 수 표시용 */
function rvNorm(s){return String(s==null?'':s).replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g,'').trim()}
function rvFmtAt(s){s=String(s||'');const m=/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/.exec(s);return m?m[1]+(m[2]?' '+m[2]:''):s}
/** 임시 글 보관 시각 (toISOString, UTC) 을 호찌민 시각 (+07:00 고정, 서머타임 없음) 으로. 서버 시각 (revNow_) · deployedAt 과 같은 기준이라 브라우저 시간대에 따라 바뀌지 않음.
 *  시간대 표시가 없는 글은 rvFmtAt 그대로. T017 fix2 (V1R2-03) · fix3 (V1R3-02) */
function rvFmtHcm(s){s=String(s||'');const t=/(Z|[+-]\d{2}:?\d{2})$/.test(s)?Date.parse(s):NaN;if(isNaN(t))return rvFmtAt(s);
  const d=new Date(t+7*3600e3),p=n=>(n<10?'0':'')+n;return d.getUTCFullYear()+'-'+p(d.getUTCMonth()+1)+'-'+p(d.getUTCDate())+' '+p(d.getUTCHours())+':'+p(d.getUTCMinutes())}
/** 화면 차수 : ?v= 번호가 같은 차수. 0 · 빈 값 = 개발판.
 *  T017 fix4 (V1R4-01) : 최상위 cache = 그 차수의 최신 배포 (redeploys 가 있으면 재배포판 re), redeploys 안 cache = 재배포 전 옛 빌드 (old, 계약 8절 "이전 점") */
function rvFrontTag(list,cache){if(!cache||cache==='0')return {dev:true};
  for(const r of list)if(r.cache===cache)return {tag:r.tag,re:r.redeploys.length>0};
  for(const r of list)if(r.redeploys.some(x=>x.cache===cache))return {tag:r.tag,old:true};
  return {unknown:true}}
function rvSrvTag(ver){const m=/(?:^|[^A-Za-z0-9])(R\d{2}(?:\.\d{1,2})?)(?![0-9])/.exec(String(ver||''));return m?m[1]:''}
function rvFeatsNoRev(){return Array.isArray(typeof BRD_FEATS!=='undefined'?BRD_FEATS:null)&&BRD_FEATS.indexOf('revlog')<0}

function showRevLog(){
  if(!rvIsAdmin())return;
  rvDraftMove();
  const gen=++RV.gen;RV.sesGen=BRD_SESSION_GEN;RV.rel=null;RV.relErr='';RV.srv=null;RV.srvErr='';RV.srvOff=rvFeatsNoRev();RV.srvLate=false;RV.notes={};RV.cards={};RV.f='all';RV.q='';
  const reload=uiBtn('다시 불러오기','',()=>{
    const dirtyTags=Object.keys(RV.cards).filter(t=>{const k=RV.cards[t];return k.ta&&rvNorm(k.ta.value)!==rvNorm(k.clean)});
    if(dirtyTags.length){
      c.showBand('저장하지 않은 메모가 있습니다 ('+dirtyTags.join(', ')+'). 저장하거나 지운 뒤 눌러 주세요.','warn');
      const first=RV.cards[dirtyTags[0]];if(first&&first.card&&first.card.scrollIntoView)try{first.card.scrollIntoView({behavior:'smooth',block:'center'})}catch(e){}
      return;
    }
    showRevLog();
  });reload.title='revisions.json 과 서버 메모를 다시 받습니다';
  const c=uiWin({id:'revlogwin',title:'리비전 로그',cls:'rvwin',extraHead:[reload],discardText:'메모 버리고 닫기',dirtyMsg:()=>'저장하지 않은 메모가 있습니다.',lock:rvBusyAny,
    onClose:()=>{if(RV.c===c)RV.c=null;RV.gen++;if(RV.hist){RV.hist=false;try{if(history.state&&history.state.rv){RV.skip++;history.back()}}catch(e){}}}});
  RV.c=c;
  c.setDirtyFn(()=>Object.keys(RV.cards).some(t=>{const k=RV.cards[t];return k.ta&&rvNorm(k.ta.value)!==rvNorm(k.clean)}));
  if(!RV.hist){try{history.pushState(Object.assign({},history.state||(typeof navState==='function'?navState():{}),{rv:1}),'');RV.hist=true}catch(e){}}   // 브라우저 [뒤로] = 이 창 닫기
  const sum=rvTx('div','rv-sum'),bar=rvTx('div','rv-bar'),list=rvTx('div','rv-list'),cnt=rvTx('span','rv-cnt');
  sum.setAttribute('aria-label','지금 가동 버전');list.setAttribute('aria-live','polite');
  const fl=rvTx('div','rv-filter');fl.setAttribute('role','group');fl.setAttribute('aria-label','구분');
  [['all','전체']].concat(Object.keys(RV_TYPES).map(k=>[k,RV_TYPES[k]])).forEach(([k,t])=>{const b=uiBtn(t,'rv-f');b.dataset.f=k;b.setAttribute('aria-pressed',String(k==='all'));b.onclick=()=>{RV.f=k;rvApply()};fl.append(b)});
  const q=rvTx('input','rv-q');q.type='search';q.placeholder='차수 · 내용 · 참조 · 메모 검색';q.setAttribute('aria-label','리비전 검색');q.maxLength=100;q.oninput=()=>{RV.q=q.value;rvApply()};
  bar.append(fl,q,cnt);
  list.append(rvTx('div','note','불러오는 중입니다.'));
  c.body.append(sum,bar,list);rvSum();
  const alive=()=>gen===RV.gen&&RV.c===c&&c.dlg.open&&RV.sesGen===BRD_SESSION_GEN&&rvIsAdmin();
  const pRel=rvLoadRel().then(r=>{RV.rel=r},e=>{RV.relErr=e.message});
  let srvDone=false;
  const pSrv=RV.srvOff?Promise.resolve():api('rev_list',{},{flow:'리비전 로그'}).then(r=>{
      if(gen!==RV.gen)return;   // 닫고 다시 연 창의 값을 늦은 응답이 바꾸지 않게
      RV.srv={version:String(r.version||''),api:r.api,feats:Array.isArray(r.feats)?r.feats:[],today:String(r.today||'')};
      if(!Array.isArray(r.notes)){RV.srvErr='서버가 리비전 메모를 지원하지 않습니다.';RV.srvOff=true;return}
      r.notes.forEach(n=>{if(n&&typeof n.release_tag==='string')RV.notes[n.release_tag]={note:String(n.note==null?'':n.note),updatedAt:String(n.updatedAt||''),updatedBy:String(n.updatedBy||''),rev:Number(n.rev)||0}})},
    e=>{if(gen!==RV.gen)return;RV.srvErr=e&&e.code==='REV_FORBIDDEN'?e.message:'서버 메모를 불러오지 못했습니다'+(e&&e.message?' : '+e.message:'.')});
  /* T017 fix1 (V1R1-03): rev_list 가 RV.listWait 안에 답하지 않으면 revisions.json 만으로 차수 표를 그린다 (계약 6절). 요청은 늘리지 않고 늦은 응답을 기다린다 */
  const pSrvCap=RV.srvOff?pSrv:Promise.race([pSrv,new Promise(z=>setTimeout(()=>{if(!srvDone&&gen===RV.gen){RV.srvErr=RV_LIST_WAIT_MSG;RV.srvLate=true}z()},RV.listWait))]);
  pRel.then(()=>{if(alive()){rvSum();if(RV.relErr)rvDraw()}});
  pSrv.then(()=>{srvDone=true;if(!alive())return;
    if(RV.srvLate){RV.srvLate=false;   // 늦게 온 응답 : 쓰던 메모가 없으면 메모 칸을 채우고, 있으면 덮지 않고 안내만
      if(RV.srv&&!RV.srvOff&&RV.srvErr===RV_LIST_WAIT_MSG){if(!RV.rel&&!RV.relErr){RV.srvErr='';rvSum();return}   // 차수 표를 아직 안 그렸으면 Promise.all 이 그린다
        const a=document.activeElement,lst=c.body.querySelector('.rv-list');
        if(!c.isDirty()&&!rvBusyAny()&&!(a&&lst&&lst.contains(a)&&a.tagName==='TEXTAREA')){RV.srvErr='';rvSum();rvDraw();return}
        RV.srvErr='서버 메모가 늦게 도착했습니다. 쓰던 글을 저장 (임시 보관) 한 뒤 [다시 불러오기] 를 누르면 보입니다.'}}
    rvSum()});
  Promise.all([pRel,pSrvCap]).then(()=>{if(alive()){rvSum();rvDraw()}});
}
/** 위쪽 요약 띠 : 화면 차수 · ?v= · 서버 D_VERSION · 기록된 서버 배포판 · 정합 배지 */
function rvSum(){const c=RV.c;if(!c)return;const box=c.body.querySelector('.rv-sum');if(!box)return;box.replaceChildren();
  const cache=rvCacheNo(),L=RV.rel?RV.rel.list:[],ft=RV.rel?rvFrontTag(L,cache):null;
  const it=(lb,val,sub)=>{const d=rvTx('div','rv-it');d.append(rvTx('span','rv-lb',lb),rvTx('b','',val));if(sub)d.append(rvTx('small','',sub));box.append(d)};
  const fTag=ft&&ft.tag?ft.tag:'',fRel=fTag?L.find(r=>r.tag===fTag):null;
  it('화면 차수',!RV.rel?(RV.relErr?'확인 불가':'확인 중'):ft.dev?'개발판 (배포 전)':ft.unknown?'기록 없음':fTag+(ft.old?' (옛 빌드)':ft.re?' (재배포)':''),'캐시 ?v='+(cache||'없음'));
  const srvVer=RV.srv&&RV.srv.version?RV.srv.version:(typeof DS!=='undefined'&&DS.ver&&DS.ver!=='mock'?String(DS.ver):'');
  const fe=RV.srv&&RV.srv.feats&&RV.srv.feats.length?'기능 '+RV.srv.feats.length+'종'+(RV.srv.feats.indexOf('revlog')>=0?' (revlog 포함)':''):'';   // 보조 표시만 (일치 판단에 안 씀)
  it('가동 서버',srvVer||(RV.srv||RV.srvErr?'확인 불가':'확인 중'),[RV.srv&&RV.srv.api!=null?'API '+RV.srv.api:'',fe].filter(Boolean).join(' · '));
  const lastDep=L.find(r=>r.status==='deployed');
  it('서버 배포판 (기록)',fRel&&fRel.server?'v'+fRel.server:lastDep&&lastDep.server?'v'+lastDep.server:'-',fRel?fTag+' 기록':lastDep?lastDep.tag+' (마지막 배포)':'');
  const sTag=rvSrvTag(srvVer);let bt,bk,bh='';
  /* T017 fix4 (V1R4-02) : 옛 화면 = 화면 차수가 revisions.json 의 최신 deployed 차수 (lastDep, planned 제외) 보다 앞이거나 화면 cache 가 redeploys 안 (같은 차수 옛 빌드).
     배포 기록 (no-cache 로 새로 받음) 에 근거하므로 3바퀴 "화면이 옛 판" 과 같은 빨강. 서버 표기가 화면보다 높은 경우는 3바퀴 문구 그대로 */
  const oldFront=!!fTag&&(!!ft.old||!!lastDep&&rvTagCmp(fTag,lastDep.tag)<0)&&!(sTag&&rvTagCmp(sTag,fTag)>0);
  /* T017 fix3 (V1R3-01) : 서버 표기 차수는 D_VERSION 글에서 뽑은 참고값 (계약에 차수 규칙 없음). 표기가 화면보다 앞 차수면 주의만, 화면이 옛 판 (표기가 더 높음) 일 때만 빨강 */
  if(!RV.rel&&!RV.relErr||!RV.srv&&!RV.srvErr&&!RV.srvOff){bt='확인 중';bk=''}
  else if(oldFront){bt=ft.old?'옛 빌드 : 화면 '+fTag+' (재배포 전)':'옛 화면 : 화면 '+fTag+' · 최신 '+lastDep.tag;bk='bad';bh='화면이 옛 판일 수 있습니다. 새로 고침해 주세요.'}
  else if(!srvVer){bt='서버 확인 불가';bk='warn'}
  else if(!fTag){bt=ft&&ft.dev?'개발판 : 비교 안 함':'화면 차수 확인 불가';bk=''}
  else if(!sTag){bt='서버 표기에 차수 없음';bk='warn'}
  else if(sTag===fTag){bt='화면 · 서버 일치 ('+fTag+')';bk='ok'}
  else if(rvTagCmp(sTag,fTag)<0){bt='서버 표기 '+sTag+' · 화면 '+fTag;bk='warn';bh='서버 표기가 앞 차수입니다. 서버 배포 여부를 확인해 주세요.'}
  else{bt='다름 : 화면 '+fTag+' · 서버 '+sTag;bk='bad';bh='화면이 옛 판일 수 있습니다. 새로 고침해 주세요.'}
  const bd=rvTx('div','rv-it');const b=rvTx('span','rv-badge'+(bk?' '+bk:''),bt);b.setAttribute('role','status');bd.append(rvTx('span','rv-lb','정합'),b);if(bh)bd.append(rvTx('small','',bh));if(bk==='bad')bd.append(uiBtn('지금 새로 고침','icon',()=>location.reload()));box.append(bd);
  if(RV.srvOff&&!RV.srvErr)box.append(rvTx('div','note rv-wide','이 서버는 아직 리비전 메모를 지원하지 않습니다 (서버 R03 배포 전). 차수 기록만 보이고, 메모는 이 브라우저에 임시 보관됩니다.'));
  else if(RV.srvErr)box.append(rvTx('div','note rv-wide rv-err',RV.srvErr+' 차수 기록만 보이고, 메모는 이 브라우저에 임시 보관됩니다.'));
}
function rvDraw(){const c=RV.c;if(!c)return;const list=c.body.querySelector('.rv-list');if(!list)return;list.replaceChildren();RV.cards={};
  if(!RV.rel){list.append(rvTx('div','dbox rv-err',(RV.relErr||'revisions.json 을 받지 못했습니다.')+' 차수 기록을 볼 수 없습니다.'));}
  const L=RV.rel?RV.rel.list.slice():[];
  Object.keys(RV.notes).forEach(t=>{if(!L.some(r=>r.tag===t))L.push({tag:t,status:'',deployedAt:'',server:'',front:'',cache:'',title:'',changes:[],redeploys:[],extra:true})});   // revisions.json 에 없는 차수의 서버 메모도 보인다
  const dr=rvDrafts();Object.keys(dr).forEach(t=>{if(RV_TAG_RE.test(t)&&!L.some(r=>r.tag===t))L.push({tag:t,status:'',deployedAt:'',server:'',front:'',cache:'',title:'',changes:[],redeploys:[],extra:true})});
  L.sort((a,b)=>rvTagCmp(b.tag,a.tag));
  if(RV.rel&&RV.rel.bad)list.append(rvTx('div','note','형식이 맞지 않아 뺀 기록 '+RV.rel.bad+'건이 있습니다 (revisions.json 확인 필요).'));
  L.forEach(r=>list.append(rvCard(r,dr[r.tag])));
  rvApply();
}
function rvCard(r,draft){
  const card=rvTx('section','dbox rv-card'+(r.status==='planned'?' planned':''));card.dataset.tag=r.tag;
  const hd=rvTx('div','rv-hd');const h=rvTx('h3','',r.tag);hd.append(h);
  hd.append(rvTx('span','rv-st '+(r.status||'none'),r.status==='deployed'?'배포됨':r.status==='planned'?'예정':'기록 없음'));
  const meta=[];if(r.deployedAt)meta.push(rvFmtAt(r.deployedAt));if(r.server)meta.push('서버 v'+r.server);if(r.front)meta.push('화면 '+r.front);if(r.cache)meta.push('?v='+r.cache);
  if(meta.length)hd.append(rvTx('span','rv-meta',meta.join(' · ')));
  card.append(hd);
  if(r.title)card.append(rvTx('div','rv-title',r.title));
  if(r.redeploys.length)card.append(rvTx('div','note','재배포 '+r.redeploys.length+'회 : '+r.redeploys.map(x=>[rvFmtAt(x.deployedAt),x.server?'v'+x.server:'',x.front,x.cache?'?v='+x.cache:''].filter(Boolean).join(' ')).join(', ')));
  const ul=rvTx('ul','rv-ch'),items=[];
  r.changes.forEach(x=>{const li=rvTx('li','');li.dataset.type=x.type;li.append(rvTx('span','rv-type t-'+x.type,RV_TYPES[x.type]),rvTx('span','rv-text',x.text));if(x.ref)li.append(rvTx('span','rv-ref',x.ref));ul.append(li);items.push({li:li,type:x.type,s:(x.text+' '+x.ref).toLowerCase()})});
  if(r.changes.length)card.append(ul);else if(r.extra)card.append(rvTx('div','note','revisions.json 에 없는 차수입니다 (메모만 있음).'));
  const k={card:card,r:r,items:items,ta:null,clean:'',base:0,busy:false,tok:0,head:(r.tag+' '+r.title).toLowerCase()};RV.cards[r.tag]=k;
  card.append(rvMemo(k,draft));
  return card;
}
/** 차수 카드의 운영 메모 칸 */
function rvMemo(k,draft){
  const tag=k.r.tag,box=rvTx('div','rv-memo'),n=RV.notes[tag]||null,srvOk=!!RV.srv&&!RV.srvOff&&!RV.srvErr;
  const id='rvnote-'+tag.replace(/\./g,'_');const lb=rvTx('label','rv-lb','운영 메모');lb.htmlFor=id;
  const info=rvTx('span','rv-ninfo');const st=rvTx('div','rv-nst');st.setAttribute('role','status');st.setAttribute('aria-live','polite');
  const ta=rvTx('textarea','rv-ta');ta.id=id;ta.maxLength=RV_MAX;ta.rows=2;ta.placeholder=srvOk?'이 차수의 운영 메모 (배포 확인 · 문제 · 되돌림 등)':'서버 메모를 불러오지 못했습니다. 쓴 글은 이 브라우저에 임시 보관됩니다.';
  const len=rvTx('small','rv-len');const conf=rvTx('div','rv-conf');conf.hidden=true;const hist=rvTx('div','rv-hist');hist.hidden=true;
  k.ta=ta;k.base=n?n.rev:0;k.clean=n?n.note:'';ta.value=k.clean;
  const setInfo=()=>{const x=RV.notes[tag];info.textContent=!srvOk?'서버 메모 없음 (불러오지 못함)':x&&x.note?'마지막 저장 '+rvFmtAt(x.updatedAt)+' · '+(x.updatedBy||'')+' · 판 '+x.rev:x?'메모 없음 (지움, 판 '+x.rev+')':'메모 없음'};
  const upLen=()=>{len.textContent=ta.value.length+' / '+RV_MAX+'자'};
  setInfo();
  if(draft&&typeof draft.note==='string'&&rvNorm(draft.note)!==rvNorm(k.clean)){ta.value=draft.note;k.base=Number(draft.base)||0;k.clean=draft.note;
    st.textContent='이 브라우저에 임시 보관한 글을 불러왔습니다 ('+rvFmtHcm(draft.at)+'). '+(srvOk?'[메모 저장] 을 누르면 서버에 올라갑니다.':'서버가 응답하면 [메모 저장] 으로 올려 주세요.');st.className='rv-nst warn';
    const drop=uiBtn('임시 글 버리기','',()=>{rvDraftSet(tag,null);const x=RV.notes[tag];ta.value=x?x.note:'';k.clean=ta.value;k.base=x?x.rev:0;st.textContent='임시 글을 버렸습니다.';st.className='rv-nst';drop.remove();upLen()});st.append(' ',drop)}
  else if(draft)rvDraftSet(tag,null);   // 서버 글과 같아진 임시 글은 지운다
  upLen();ta.oninput=upLen;
  const sv=uiBtn(srvOk?'메모 저장':'임시 보관','primary rv-save');let hb=null;
  const pub=o=>({note:String(o.note==null?'':o.note),updatedAt:String(o.updatedAt||''),updatedBy:String(o.updatedBy||''),rev:Number(o.rev)||0});
  /* T017 fix1 : 저장 순서
     V1R1-04 보내기 전에 이 브라우저에 임시 보관 (응답이 없어도 글이 남음), 성공 · 서버 거절 때 지움 (거절 때 글은 칸에 그대로), 연결 실패 때 남김
     V1R1-02 저장 중에는 창을 닫지 않음 (rvBusy = uiWin lock). RV.saveWait 이 지나도 답이 없으면 잠금을 풀고 안내 (다시 저장하면 판 검사로 덮어쓰기 막힘)
     V1R1-01 응답 때 칸이 보낸 글과 같을 때만 서버 글로 바꿈. 저장 중에 이어 쓴 글은 그대로 두고 고친 것으로 남김
     V1R1-07 저장하면 펼친 이력을 접음 (다시 펼치면 새로 받음, 요청 추가 없음) */
  const save=async(baseOverride)=>{
    const text=ta.value,norm=rvNorm(text),gen=RV.gen;
    if(norm.length>RV_MAX){st.textContent='메모는 '+RV_MAX+'자까지 쓸 수 있습니다.';st.className='rv-nst bad';ta.focus();return}
    if(!srvOk){const ok=rvDraftSet(tag,{note:text,base:k.base,at:new Date().toISOString()});k.clean=text;
      st.textContent=ok?'서버에 올리지 못해 이 브라우저에 임시 보관했습니다. 서버가 응답하면 다시 저장해 주세요.':'이 브라우저에 보관하지 못했습니다. 글을 따로 복사해 두세요.';st.className='rv-nst '+(ok?'warn':'bad');return}
    if(k.busy)return;
    const base=baseOverride!=null?baseOverride:k.base,tok=++k.tok,prevClean=k.clean;
    const kept=rvDraftSet(tag,{note:text,base:base,at:new Date().toISOString()});
    rvBusy(k,true);sv.disabled=true;st.textContent='저장 중...';st.className='rv-nst';
    let late=false;
    const to=setTimeout(()=>{if(tok!==k.tok||!k.busy||gen!==RV.gen)return;late=true;rvBusy(k,false);sv.disabled=false;
      if(kept&&ta.value===text)k.clean=text;   // 임시 보관한 글은 닫아도 다시 열면 돌아온다
      st.textContent='서버 응답이 없습니다. '+(kept?'쓴 글은 이 브라우저에 임시 보관했습니다. 잠시 뒤 다시 저장해 주세요.':'글을 따로 복사해 두세요.');st.className='rv-nst bad'},RV.saveWait);
    try{const res=await api('rev_note_save',{tag:tag,note:text,rev:base},{flow:'리비전 메모 저장'});
      if(gen!==RV.gen||!RV.c)return;
      const x=res&&res.note?pub(res.note):null;
      if(tok!==k.tok){if(x&&(!RV.notes[tag]||x.rev>RV.notes[tag].rev)){RV.notes[tag]=x;setInfo()}return}   // 늦게 온 앞 저장 응답 : 판 표시만 (뒤 저장이 판 검사를 받음)
      conf.hidden=true;conf.replaceChildren();
      const d=rvDrafts()[tag];if(!d||d.note===text)rvDraftSet(tag,null);
      const same=ta.value===text;
      if(x){RV.notes[tag]=x;k.base=x.rev;k.clean=x.note;if(same)ta.value=x.note}else if(same)k.clean=text;
      if(hb&&!hist.hidden){hist.hidden=true;hist.replaceChildren();hb.setAttribute('aria-expanded','false')}
      setInfo();upLen();st.textContent=(res&&res.unchanged?'바뀐 내용이 없어 저장하지 않았습니다.':x&&!x.note?'메모를 지웠습니다.':'저장했습니다.')+(same?'':' 저장 중에 고친 글은 아직 저장하지 않았습니다.');st.className='rv-nst '+(same?'ok':'warn')}
    catch(e){if(gen!==RV.gen||!RV.c||tok!==k.tok)return;   // T017 fix2 (V1R2-01): 창이 닫힌 뒤 온 응답은 임시 글을 건드리지 않음. 저장 중에는 띠가 숨고 ✕ · Esc · 뒤로가 잠겨 사용자가 버리고 닫을 길이 없으므로, 이때 닫힘은 강제 (세션 정리 등) 이고 칸의 글은 임시 글에만 남음
      if(e&&e.resp){const d=rvDrafts()[tag];if(d&&d.note===text)rvDraftSet(tag,null);if(late&&k.clean===text)k.clean=prevClean}   // 서버가 답한 거절 : 보내기 전 임시 보관을 지우고 글은 칸에 그대로 (고친 것 = 닫을 때 띠)
      if(typeof isStale==='function'&&isStale(e)){const cur=e.resp&&e.resp.cur&&typeof e.resp.cur==='object'?e.resp.cur:null;rvConflict(k,conf,cur,e,save,setInfo,st);st.textContent='';st.className='rv-nst';}
      else if(e&&e.code==='REV_FORBIDDEN'){st.textContent=e.message;st.className='rv-nst bad'}
      else if(e&&e.resp){st.textContent=e.message;st.className='rv-nst bad';if(/메모|차수/.test(e.message))ta.focus()}   // 서버가 답한 거절 (길이 · 형식 · 잠금) : 글은 그대로
      else{const ok=rvDraftSet(tag,{note:text,base:base,at:new Date().toISOString()});if(ok&&ta.value===text)k.clean=text;   // 임시 보관한 글은 닫아도 다시 열면 돌아온다
        st.textContent='서버에 저장하지 못했습니다 ('+(e&&e.message||'응답 없음')+'). '+(ok?'쓴 글은 이 브라우저에 임시 보관했습니다. 잠시 뒤 다시 저장해 주세요.':'글을 따로 복사해 두세요.');st.className='rv-nst bad'}}
    finally{clearTimeout(to);if(tok===k.tok){if(k.busy)rvBusy(k,false);sv.disabled=false}}};
  sv.onclick=()=>save();
  box.setAttribute('data-own-save','1');box._ownSave=()=>{if(!k.busy)save()};   // T017 fix1 (V1R1-11): 메모 칸 Ctrl+S · Ctrl+Enter = 이 카드 저장 (T004 data-own-save 규칙)
  const acts=rvTx('div','rv-nacts');acts.append(sv);
  if(srvOk){hb=uiBtn('이력','',async()=>{if(!hist.hidden){hist.hidden=true;hb.setAttribute('aria-expanded','false');return}
      hist.hidden=false;hb.setAttribute('aria-expanded','true');hist.replaceChildren(rvTx('div','note','불러오는 중입니다.'));const gen=RV.gen;
      try{const r=await api('rev_list',{hist:tag},{flow:'리비전 메모 이력'});if(gen!==RV.gen||!RV.c)return;hist.replaceChildren();const H=Array.isArray(r.hist)?r.hist:[];
        if(!H.length){hist.append(rvTx('div','note','바꾼 기록이 없습니다.'));return}
        const ol=rvTx('ol','rv-hl');H.forEach(x=>{const li=rvTx('li','');li.append(rvTx('b','',rvFmtAt(x.at)+' · '+String(x.by||'')+' · '+String(x.action||'')+' (판 '+String(x.fromRev==null?'':x.fromRev)+' → '+String(x.toRev==null?'':x.toRev)+')'));
          li.append(rvTx('div','rv-pre',String(x.after==null?'':x.after)||'(빈 메모)'));ol.append(li)});hist.append(ol)}
      catch(e){if(gen===RV.gen)hist.replaceChildren(rvTx('div','note rv-err','이력을 불러오지 못했습니다 : '+(e&&e.message||'')))}});
    hb.setAttribute('aria-expanded','false');hb.title='이 차수 메모를 바꾼 기록 (최근 50줄)';acts.append(hb)}
  const top=rvTx('div','rv-nhd');top.append(lb,info);
  const foot=rvTx('div','rv-nft');foot.append(len,acts);
  box.append(top,ta,foot,st,conf,hist);
  return box;
}
/** 판 충돌 (STALE · REV_REQUIRED) : 서버 메모를 보여 주고 사용자가 고른다. 쓴 글은 지우지 않는다 */
function rvConflict(k,conf,cur,e,save,setInfo,st){
  conf.replaceChildren();conf.hidden=false;
  conf.append(rvTx('b','',(e&&e.message)||'다른 사람이 먼저 고쳤습니다. 새로 고침 뒤 다시 저장해 주세요.'));
  if(cur){conf.append(rvTx('div','note','서버의 지금 메모 ('+rvFmtAt(cur.updatedAt)+' · '+String(cur.updatedBy||'')+' · 판 '+String(cur.rev)+') :'),rvTx('div','rv-pre',String(cur.note==null?'':cur.note)||'(빈 메모)'))}
  else conf.append(rvTx('div','note','서버에 이 차수 메모가 없습니다.'));
  const nr=cur?Number(cur.rev)||0:0;
  const take=uiBtn('서버 메모로 바꾸기','',()=>{const x=cur?{note:String(cur.note==null?'':cur.note),updatedAt:String(cur.updatedAt||''),updatedBy:String(cur.updatedBy||''),rev:nr}:null;
    if(x)RV.notes[k.r.tag]=x;else delete RV.notes[k.r.tag];k.base=nr;k.ta.value=x?x.note:'';k.clean=k.ta.value;rvDraftSet(k.r.tag,null);conf.hidden=true;conf.replaceChildren();setInfo();k.ta.dispatchEvent(new Event('input'));st.textContent='서버 메모를 불러왔습니다.';st.className='rv-nst'});
  const mine=uiBtn('내 글로 다시 저장','primary',()=>{const x=cur?{note:String(cur.note==null?'':cur.note),updatedAt:String(cur.updatedAt||''),updatedBy:String(cur.updatedBy||''),rev:nr}:null;if(x)RV.notes[k.r.tag]=x;setInfo();k.base=nr;save(nr)});
  const row=rvTx('div','rv-nacts');row.append(take,mine);conf.append(row);
}
/** 구분 필터 · 검색 : 카드와 항목을 숨기기만 한다 (쓰던 메모 칸 유지) */
function rvApply(){const c=RV.c;if(!c)return;
  c.body.querySelectorAll('.rv-f').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.f===RV.f)));
  const terms=String(RV.q||'').toLowerCase().split(/\s+/).filter(Boolean);let nc=0,ni=0;
  Object.keys(RV.cards).forEach(t=>{const k=RV.cards[t],memo=k.ta?k.ta.value.toLowerCase():'';
    const tg=k.r.tag.toLowerCase(),cardHit=w=>k.head.indexOf(w)>=0||memo.indexOf(w)>=0;let shown=0;
    const typ=k.items.filter(x=>RV.f==='all'||x.type===RV.f),hit=typ.filter(x=>terms.every(w=>x.s.indexOf(w)>=0||tg.indexOf(w)>=0));   // 항목 글 · 참조 · 차수 표기로 찾는다
    const wide=!hit.length&&terms.length&&RV.f==='all'&&terms.every(cardHit);   // 항목에 없고 차수 제목 · 메모에만 있으면 (전체 구분일 때) 차수 전체를 보인다
    const pick=new Set(wide?typ:hit);
    k.items.forEach(x=>{const ok=pick.has(x);x.li.hidden=!ok;if(ok)shown++});
    const vis=shown>0||(RV.f==='all'&&(!terms.length||wide));
    k.card.hidden=!vis;if(vis){nc++;ni+=shown}});
  const cnt=c.body.querySelector('.rv-cnt');if(cnt)cnt.textContent=nc+'개 차수 · '+ni+'개 항목';
  let em=c.body.querySelector('.rv-empty');const list=c.body.querySelector('.rv-list');
  if(!nc&&Object.keys(RV.cards).length){if(!em&&list){em=rvTx('div','note rv-empty','조건에 맞는 항목이 없습니다.');list.prepend(em)}}else if(em)em.remove();
}
/* 브라우저 [뒤로] = 리비전 로그 창 닫기 (다른 화면 기록보다 먼저 받는다). 저장 안 한 메모가 있으면 닫지 않고 띠, 기록은 되돌려 둔다 */
window.addEventListener('popstate',ev=>{
  if(RV.skip>0){RV.skip--;ev.stopImmediatePropagation();return}
  const c=RV.c;
  if(c&&c.dlg.open&&RV.hist){RV.hist=false;ev.stopImmediatePropagation();
    if(!c.close(false)){try{history.pushState(Object.assign({},history.state||{},{rv:1}),'');RV.hist=true}catch(e){}}
    return}
  if(ev.state&&ev.state.rv&&(typeof hasAuth==='function'?hasAuth():(typeof KEY!=='undefined'&&!!KEY)))ev.stopImmediatePropagation();   // [앞으로] 로 창 기록에 다시 와도 창은 다시 열지 않는다 (화면 그대로)
},true);

/* ---------- 열쇠 관리 (관리자) ---------- */
const D_ROLE_SUB='흥옌 주간보고 관리자';   // 법인 서브 관리자 (서버 src/weekly_org.js 의 SUB_ROLES 와 같은 이름)
const D_ROLES_IN=['관리자','설계파트','사내 담당','견적팀',D_ROLE_SUB],D_ROLES_EX=['외부 설계사','외부 협력사'];
const D_ROLE_HELP={'관리자':'모든 화면 편집, 계정 관리, 알림 · 백업 관리','설계파트':'설계도서 전체 등록·승인·종결·삭제. 프로젝트 관리는 고른 파트만 편집',
  '사내 담당':'설계도서 열람과 오류·의견 등록. 프로젝트 관리는 고른 파트만 편집','견적팀':'사내 담당과 같음 (적산 담당 표시용)',[D_ROLE_SUB]:'흥옌 주간보고만 보고 고침. 프로젝트, 설계도서, 계정, 다른 구역은 볼 수 없음',
  '외부 설계사':'고른 현장만: 도면 등록·파일 올리기, 제출도서, 의견 회신과 상태(설계사 확인·수정 예정·부분반영)','외부 협력사':'고른 현장만: 열람, 파일 받기, 의견 회신'};
async function dCopy(text,okMsg){try{await navigator.clipboard.writeText(text)}catch(e){const t=el('textarea');t.value=text;document.body.append(t);t.select();document.execCommand('copy');t.remove()}setSave(okMsg||'복사했습니다.')}
const dKeyState=(k,today)=>k.status==='중지'?'중지':k.locked?'잠금':k.expiry&&k.expiry<today?'만료':'사용';
const dIsAccMode=K=>(typeof IS_JWT!=='undefined'&&IS_JWT)||!!(K&&K.keys&&K.keys.length&&K.keys[0].uid&&!K.keys[0].key);
const dBoardBaseUrl=()=>{try{return location.origin+location.pathname}catch(e){return ''}};
const dAccMsg=(k,tempPw)=>{const u=dBoardBaseUrl();const sub=k.role===D_ROLE_SUB,lines=[(sub?'[흥옌 주간업무보고] ':'[DECV 프로젝트 관리] ')+k.name+'님 로그인 안내입니다.','접속 주소: '+u,'아이디: '+(k.loginId||'(미설정)')];if(tempPw)lines.push('임시 비밀번호: '+tempPw,'첫 로그인 후 비밀번호를 바로 변경해 주세요.');if(k.expiry)lines.push('사용 기간: '+k.expiry+'까지');const st=Array.isArray(k.sites)?k.sites.join(', '):String(k.sites||'');if(sub)lines.push('작성 링크 (로그인 불필요): '+u+'?wr=weekly&org=hungyen');else if(st&&st!=='전체'&&st!=='*')lines.push('볼 수 있는 현장: '+st);return lines.join('\n')};
const dKeyMsg=(k,url)=>'[DECV 설계도서] '+k.name+'님 접속 주소입니다.\n'+url+'\n\n이 주소가 곧 열쇠이니 다른 사람과 공유하지 마세요.'+(k.expiry?'\n사용 기간: '+k.expiry+'까지':'')+((k.sites&&k.sites!=='전체')?'\n볼 수 있는 현장: '+k.sites:'');
async function dKeysPage(box){
  const jwtUi=typeof IS_JWT!=='undefined'&&IS_JWT;
  const head=el('div','dbox dban');
  head.append(el('b','',jwtUi?'사내 · 외부 계정을 아이디와 비밀번호로 관리합니다. 외부는 현장과 만료일을 꼭 정합니다.':'열쇠 = 접속 주소입니다. 사람마다 하나씩 발급하고, 외부는 현장과 만료일을 꼭 정합니다.'),
    el('div','note',jwtUi?'계정 중지 · 만료 시 즉시 차단됩니다. 비밀번호를 잊었거나 잠겼으면 "비밀번호 초기화"로 1회용 임시 비밀번호를 발급하세요.':'중지하거나 만료일이 지나면 바로 접속이 막힙니다. 주소가 새어 나갔으면 "열쇠 교체"로 새 주소를 만들면 이전 주소는 즉시 무효가 됩니다.'));
  box.append(head);
  const wrap=el('div');wrap.textContent=(jwtUi?'계정':'열쇠')+' 목록을 불러오는 중';box.append(wrap);
  let K;try{K=await dKeysGet()}catch(e){wrap.textContent=e.message;return}   // T001-U03
  /* T001-V1R4-01: DS.keys 는 dKeysGet 이 지금 요청 성공 때만 채운다. 여기서 다시 쓰면 버린 요청의 늦은 옛 응답이 캐시를 덮는다 */
  const accMode=dIsAccMode(K);const today=K.today||dToday();
  wrap.innerHTML='';
  if(!accMode&&!K.boardUrl)wrap.append(el('div','why','화면 주소가 등록되지 않아 접속 주소를 만들 수 없습니다. 구글 시트 메뉴 "2. 화면 주소 등록"을 먼저 실행하세요.'));
  const fb=el('div','dfilter');const st=DS.kf||(DS.kf={q:'',f:'전체'});
  const q=el('input');q.type='search';q.placeholder=accMode?'이름·아이디·소속·현장 검색':'이름·소속·현장 검색';q.value=st.q;q.setAttribute('aria-label',accMode?'계정 검색':'열쇠 검색');
  const sel=el('select');sel.setAttribute('aria-label',accMode?'계정 필터':'열쇠 필터');
  (accMode?['전체','외부','사내','사용','잠금','미전환','만료 임박','중지·만료']:['전체','외부','사내','사용','만료 임박','중지·만료']).forEach(v=>{const o=el('option');o.value=v;o.textContent=v;sel.append(o)});sel.value=st.f;
  fb.append(q,sel,el('span','grow'),dBtn(accMode?'+ 사내 계정 발급':'+ 사내 열쇠 발급','',()=>dKeyForm(null,false)),dBtn(accMode?'+ 외부 계정 발급':'+ 외부 열쇠 발급','primary',()=>dKeyForm(null,true)));wrap.append(fb);
  const tw=el('div');wrap.append(tw);
  const ddK=(a,b)=>Math.round((new Date(a)-new Date(b))/864e5);
  const draw=()=>{tw.innerHTML='';const qq=st.q.trim().toLowerCase();
    const L=K.keys.filter(k=>{const ext=String(k.role||'').indexOf('외부')===0,ks=dKeyState(k,today),soon=k.status!=='중지'&&k.expiry&&k.expiry>=today&&ddK(k.expiry,today)<=30;
      if(st.f==='외부'&&!ext||st.f==='사내'&&ext||st.f==='사용'&&ks!=='사용'||st.f==='잠금'&&!k.locked||st.f==='미전환'&&k.migrated!==false||st.f==='만료 임박'&&!soon||st.f==='중지·만료'&&ks==='사용')return false;
      const sitesStr=Array.isArray(k.sites)?k.sites.join(','):String(k.sites||'');
      const partsStr=Array.isArray(k.parts)?k.parts.join(','):String(k.parts||'');
      return !qq||[k.name,k.loginId,k.org,sitesStr,k.role,partsStr].join(' ').toLowerCase().includes(qq)})
      .sort((a,b)=>((b.all||b.me)?1:0)-((a.all||a.me)?1:0)||(String(a.role||'').indexOf('외부')===0)-(String(b.role||'').indexOf('외부')===0)||(a.name<b.name?-1:1));
    if(!L.length){tw.append(el('div','dbox note','조건에 맞는 '+(accMode?'계정':'열쇠')+'이 없습니다.'));return}
    const cols=accMode?['이름 / 아이디','역할 · 소속','도서 현장','편집 파트','만료일','상태','최근 접속','']:['이름 / 소속','역할','도서 현장','편집 파트 (프로젝트 관리)','만료일','상태','최근 접속',''];
    tw.append(dTable(cols,L.map(k=>{const ks=dKeyState(k,today);
      const sitesStr=Array.isArray(k.sites)?k.sites.join(', '):String(k.sites||'');
      const partsStr=Array.isArray(k.parts)?k.parts.join(', '):String(k.parts||'');
      const lastStr=String(k.last||k.lastSeen||'').slice(0,16).replace('T',' ');
      const act=el('div','rowx');
      if(accMode)act.append(dBtn('접속 안내 복사','icon',e=>{e.stopPropagation();dCopy(dAccMsg(k,''),k.name+'님 접속 주소와 아이디 안내를 복사했습니다.')}));
      else act.append(dBtn('주소 복사','icon',e=>{e.stopPropagation();dCopy(dKeyMsg(k,k.url),k.name+'님 안내 문구와 주소를 복사했습니다.')}));
      if(accMode){
        const stLab=ks!=='사용'?ks:(k.migrated===false?'미전환':k.mustChangePw?'임시비번':'사용');
        const stCls=stLab==='사용'?'ok':(stLab==='미전환'||stLab==='임시비번')?'chk':'warn';
        const roleDisp=k.role||(k.all?'관리자':(k.external?'외부 열람':'사내 담당'));
        return {rec:k,cells:[[k.name+(k.me||(PERMS&&k.uid===PERMS.uid)?' (나)':''),k.loginId||'(미전환)'],[roleDisp,k.org||(String(roleDisp).indexOf('외부')===0?'외부':'사내')],[sitesStr||(String(roleDisp).indexOf('외부')===0?'지정 필요':'전체')],[k.all||roleDisp==='관리자'?'전체':partsStr||'-'],[k.expiry||'-'],[dTag(stLab,stCls)],[lastStr||'접속 기록 없음'],[act]]};
      }
      return {rec:k,cells:[[k.name+(k.me?' (나)':''),k.org||(k.role.indexOf('외부')===0?'외부':'사내')],[k.role],[sitesStr||(k.role.indexOf('외부')===0?'지정 필요':'전체')],[k.role==='관리자'?'전체':partsStr||'-'],
        [k.expiry||'-'],[dTag(ks,ks==='사용'?'ok':'warn')],[lastStr||'접속 기록 없음'],[act]]}}),k=>dKeyForm(k,String(k.role||'').indexOf('외부')===0)));
    tw.append(el('div','note dfoot',accMode?'줄을 누르면 권한 수정 · 비밀번호 초기화 · 강제 로그아웃을 할 수 있습니다.':'줄을 누르면 수정·중지·열쇠 교체를 할 수 있습니다. "주소 복사"는 상대에게 보낼 안내 문구까지 함께 복사합니다.'))};
  q.oninput=()=>{st.q=q.value;draw()};sel.onchange=()=>{st.f=sel.value;draw()};draw();
}
function dKeyForm(k,ext){
  if(dWinBusy())return;
  const gen=++D_WIN.gen;let renewing=false,f0='',mode=k?'read':'edit',issued=false,f=null;
  const K=DS.keys||{keys:[]},today=K.today||dToday(),accMode=dIsAccMode(K),me=k&&(k.me||(typeof PERMS!=='undefined'&&PERMS&&k.uid&&k.uid===PERMS.uid));
  let nm=null,lid=null,og=null,rl=null,ex=null,ph=null,zid=null,sb=null,ss=null,F={},pw=null,out=el('div');
  /* T004 · T013(C-13 · C-14): 공통 창 틀. 기존 항목(k)는 읽기 보기 먼저 -> 머리줄 [고치기]. 발급 뒤 입력칸 전부 잠금(안내 문구 복사는 유지) */
  const ctl=uiWin({id:'dform',title:k?(accMode?'계정 · ':'열쇠 · ')+k.name:(ext?(accMode?'외부 계정 발급':'외부 열쇠 발급'):(accMode?'사내 계정 발급':'사내 열쇠 발급')),cls:'uiw-narrow',ro:mode==='read',saveText:k?'저장':'발급',onSave:()=>save(),
    isDirty:()=>mode==='edit'&&!issued&&!!f&&uiSnap(f)!==f0,lock:()=>renewing,onClose:dWinClosed});ctl._gen=gen;ctl._h.title='';
  const dlg=ctl.body,live=()=>ctl._gen===gen&&ctl.dlg.open;
  const showUrl=(item,url,title,tempPw)=>{out.innerHTML='';const b=el('div','dbox dkeyout');b.append(el('b','',esc(title)));const ta=el('textarea');ta.rows=5;ta.readOnly=true;ta.value=accMode?dAccMsg(item,tempPw):dKeyMsg(item,url);ta.setAttribute('aria-label','보낼 안내 문구');b.append(ta);
    b.append(dBtn('안내 문구 복사','primary',()=>dCopy(ta.value,'안내 문구를 복사했습니다. 메일이나 메신저로 보내세요.')));out.append(b)};
  const keySec=()=>{const sec=el('section','dgrp');const hd=el('div','dgrph');const h=el('h3','');h.textContent=accMode?'보안 · 비밀번호':'주소 · 열쇠';hd.append(h);sec.append(hd);
    const ar=el('div','dacts');
    if(accMode){
      ar.append(dBtn('접속 안내 복사','',()=>dCopy(dAccMsg(k,''),'접속 주소와 아이디 안내를 복사했습니다.')));
      const rb=dBtn('비밀번호 초기화','danger',async()=>{if(rb.disabled||renewing)return;
        if(!await uiAsk(k.name+'님의 비밀번호를 초기화하고 1회용 임시 비밀번호를 발급합니다.\n기존 로그인 세션은 즉시 해제되며 로그인 잠금도 함께 풀립니다.\n계속할까요?',{ok:'비밀번호 초기화',danger:true}))return;
        if(!live()||renewing||ctl._saving)return;
        rb.disabled=true;renewing=true;ctl.refresh();ctl.hideBand();
        try{const r=await api('d_key_reset_pw',{uid:k.uid},{flow:'비밀번호 초기화'});DS.keysAt=0;DS.keysP=null;
          if(live())showUrl(k,'','1회용 임시 비밀번호를 발급했습니다. 아래 문구를 '+k.name+'님께 안전하게 전달하세요.',r.tempPassword);
          setSave(k.name+'님 비밀번호를 초기화했습니다.');DS.formRender=true}
        catch(e){DS.keysAt=0;DS.keysP=null;if(live())ctl.showBand(e.message,'bad')}
        finally{renewing=false;rb.disabled=false;if(ctl._gen===gen)ctl.refresh()}});
      const rv=dBtn('강제 로그아웃','',async()=>{if(rv.disabled||renewing)return;
        if(!await uiAsk(k.name+'님의 모든 PC · 모바일 로그인 세션을 즉시 해제할까요?',{ok:'강제 로그아웃',danger:true}))return;
        if(!live()||renewing||ctl._saving)return;
        rv.disabled=true;renewing=true;ctl.refresh();ctl.hideBand();
        try{await api('d_key_revoke',{uid:k.uid},{flow:'강제 로그아웃'});DS.keysAt=0;DS.keysP=null;setSave(k.name+'님의 모든 기기 세션을 해제했습니다.');DS.formRender=true}
        catch(e){if(live())ctl.showBand(e.message,'bad')}
        finally{renewing=false;rv.disabled=false;if(ctl._gen===gen)ctl.refresh()}});
      ar.append(rb,rv);
      if(!me){
        const db=dBtn('계정 삭제','danger',async()=>{if(db.disabled||renewing)return;
          if(!await uiAsk(k.name+'('+(k.loginId||'미전환')+') 계정을 영구 삭제할까요?\n삭제 후에는 복구할 수 없으며, 로그인 세션도 즉시 차단됩니다.',{title:'계정 삭제',ok:'영구 삭제',danger:true}))return;
          if(!live()||renewing||ctl._saving)return;
          db.disabled=true;renewing=true;ctl.refresh();ctl.hideBand();
          try{await api('d_key_delete',{uid:k.uid},{flow:'계정 삭제'});DS.keysAt=0;DS.keysP=null;setSave(k.name+'님 계정을 삭제했습니다.');DS.formRender=true;if(live())ctl.close(true)}
          catch(e){if(live())ctl.showBand(e.message,'bad')}
          finally{renewing=false;db.disabled=false;if(ctl._gen===gen)ctl.refresh()}});
        ar.append(db);
      }
      sec.append(ar,out);return sec;
    }
    ar.append(dBtn('주소 복사','',()=>dCopy(dKeyMsg(k,k.url),'주소를 복사했습니다.')));
    const kb=dBtn('열쇠 교체','danger',async()=>{if(kb.disabled||renewing)return;
      if(!await uiAsk(k.name+'님의 열쇠를 새로 만듭니다.\n지금 주소는 바로 막히고, 새 주소를 다시 보내야 합니다.'+(me?'\n\n지금 쓰고 있는 열쇠라 교체 후 새 주소로 다시 열립니다.':'')+'\n계속할까요?',{ok:'열쇠 교체',danger:true}))return;   // T004: confirm 대신 창
      if(!live()||renewing||ctl._saving)return;   // 답하는 동안 창이 닫혔거나 다른 일이 시작됐으면 하지 않는다
      kb.disabled=true;renewing=true;ctl.refresh();ctl.hideBand();
      try{const tKr=performance.now();const r=await api('d_key_renew',{row:k.row,key:k.key},{flow:'응답 대기 작업 (열쇠 교체)'});DS.keysAt=0;DS.keysP=null;   // T001-U03 · T001-V1R3-02: 바뀐 열쇠는 다시 받는다
        if(typeof perfFlow==='function'){const ms=Math.round(performance.now()-tKr);perfFlow('응답 대기 작업 (열쇠 교체)',1,ms,ms,k.name,ms)}
        if(r.me){renewing=false;if(typeof brdCacheDropKey==='function')brdCacheDropKey();if(r.url){await uiNote('새 주소로 다시 엽니다. 즐겨찾기를 이 주소로 바꾸세요.');location.href=r.url}else{await uiNote('새 열쇠: '+r.key+'\n화면 주소 뒤에 ?k='+r.key+' 를 붙여 다시 여세요.')}return}   // T004 · T010: 본인 열쇠 교체 시 이전 열쇠 보관본 삭제
        k.key=r.key;k.url=r.url;if(live())showUrl(k,r.url,'새 주소를 만들었습니다. 아래 문구를 '+k.name+'님께 보내세요.');setSave(k.name+'님 열쇠를 교체했습니다.');DS.formRender=true}
      catch(e){DS.keysAt=0;DS.keysP=null;if(live())ctl.showBand(e.message,'bad')}   // T001-V1-02 · T001-V1R3-02: 실패해도 다음에 열 때 서버에서 다시 받는다
      finally{renewing=false;kb.disabled=false;if(ctl._gen===gen)ctl.refresh()}});ar.append(kb);   // T002-V1D-04: 교체 요청 중에는 단추를 잠가 같은 요청을 두 번 보내지 않는다
    sec.append(ar,out);return sec};
  function drawKey(){
    dlg.replaceChildren();ctl.hideBand();
    if(me)dlg.append(el('div','dbox note',accMode?'지금 쓰고 있는 관리자 계정입니다. 역할·상태·만료일은 바꿀 수 없습니다.':'지금 쓰고 있는 관리자 열쇠입니다. 역할·상태·만료일은 바꿀 수 없고, 이름 수정과 열쇠 교체만 됩니다.'));
    if(mode==='read'&&k){
      f=null;f0='';
      const wrap=el('div','dfw dfread');
      const sec=el('section','dgrp dgrp-full');const hd=el('div','dgrph');const h=el('h3','');h.textContent=accMode?'계정 정보':'열쇠 정보';hd.append(h);sec.append(hd);
      const grid=el('div','drd');
      const ks=dKeyState(k,today);
      const sitesStr=Array.isArray(k.sites)?k.sites.join(', '):String(k.sites||'');
      const partsStr=Array.isArray(k.parts)?k.parts.join(', '):String(k.parts||'');
      const lastStr=String(k.last||k.lastSeen||'').slice(0,16).replace('T',' ');
      const rows=[['name','이름',k.name+(me?' (나)':'')]];
      if(accMode)rows.push(['loginId','로그인 ID',k.loginId||'(미전환)']);
      rows.push(['org','소속',k.org||(ext?'외부':'사내')],
        ['role','역할',k.role+(D_ROLE_HELP[k.role]?' ('+D_ROLE_HELP[k.role]+')':'')],
        ['expiry','만료일',k.expiry||'기한 없음']);
      if(accMode&&!ext)rows.push(['phone','전화번호 (Zalo ZNS)',k.phone||'-'],['zaloUserId','Zalo User ID (OA)',k.zaloUserId||'-']);
      rows.push(['sites','도서 현장',sitesStr||(ext?'지정 필요':'전체'),true]);
      if(!ext&&k.role!=='관리자'&&k.role!==D_ROLE_SUB)rows.push(['parts','편집 파트 (프로젝트 관리)',partsStr||'-',true]);
      rows.push(['status','상태',k.status+(ks&&ks!==k.status?' ('+ks+')':'')]);
      rows.push(['last','최근 접속',lastStr||'접속 기록 없음']);
      rows.forEach(([key,lab,val,wide])=>grid.append(dReadField({k:key,l:lab,wide:!!wide},val)));
      sec.append(grid);wrap.append(sec,keySec());dlg.append(wrap);
      const eb=dBtn('고치기','',()=>{mode='edit';drawKey();if(nm&&nm.focus)nm.focus()});
      ctl.setExtra([eb]);ctl.setRo(true);return}
    f=el('div','dfm');F={};
    const fld=(key,l,node,wide,help)=>{const w=el('label','dff'+(wide?' wide':''));w.append(el('span','dfl',l),node);if(help){const hh=el('small','note');hh.textContent=help;w.append(hh)}f.append(w);F[key]=node;return w};
    nm=el('input');nm.value=k?k.name:'';fld('name','이름 <i>*</i>',nm);
    if(accMode){
      lid=el('input');lid.value=k?(k.loginId||''):'';lid.placeholder='영문 소문자·숫자 3~40자 (예: seoho.lee)';lid.autocapitalize='none';lid.spellcheck=false;lid.disabled=!!k;
      fld('loginId','로그인 ID <i>*</i>',lid,false,k?'로그인 ID는 생성 후 바꿀 수 없습니다.':'첫 발급 시 1회용 임시 비밀번호가 자동 생성됩니다.');
    }
    og=el('input');og.value=k?k.org:'';og.placeholder=ext?'예: A건축':'예: CM팀';fld('org','소속',og);
    rl=el('select');(ext?D_ROLES_EX:D_ROLES_IN).forEach(r=>{const o=el('option');o.value=o.textContent=r;rl.append(o)});rl.value=k?k.role:(ext?'외부 설계사':'사내 담당');rl.disabled=!!me;
    const rh=fld('role','역할 <i>*</i>',rl,false,D_ROLE_HELP[rl.value]);rl.onchange=()=>{rh.querySelector('small').textContent=D_ROLE_HELP[rl.value];subHide()};
    const subHide=()=>{const s=rl.value===D_ROLE_SUB;if(pw)pw.style.display=s||rl.value==='관리자'?'none':'';['sites','phone','zaloUserId'].forEach(x=>{const w=F[x]&&F[x].closest('.dff');if(w)w.style.display=s?'none':''})};
    ex=el('input');ex.type='date';ex.disabled=!!me;
    if(k)ex.value=k.expiry||'';else if(ext){const d=new Date(day(today)*864e5);d.setUTCMonth(d.getUTCMonth()+6);ex.value=d.toISOString().slice(0,10)}
    fld('expiry','만료일'+(ext?' <i>*</i>':''),ex,false,ext?'기본 6개월. 계약 기간에 맞추세요.':'비우면 기한 없음');
    if(accMode&&!ext){
      ph=el('input');ph.type='tel';ph.value=k?(k.phone||''):'';ph.placeholder='예: 090-123-4567';
      fld('phone','전화번호 (Zalo ZNS용 · 선택)',ph,false,'베트남 번호 09x 또는 84x. Zalo ZNS 연동 시 사용합니다.');
      zid=el('input');zid.value=k?(k.zaloUserId||''):'';zid.placeholder='Zalo OA 팔로워 User ID (추후 입력)';
      fld('zaloUserId','Zalo User ID (OA 1:1용 · 선택)',zid,false,'Zalo OA 개통 후 수신자 User ID를 입력하면 1:1 자동 알림이 발송됩니다.');
    }
    // 현장
    const cur=new Set((Array.isArray(k&&k.sites)?k.sites:String(k?k.sites:'').split(',')).map(x=>String(x).trim()).filter(Boolean));
    sb=el('div','dchk dsitechk');const sites=dSites();
    if(!ext){const l=el('label');const c=el('input');c.type='checkbox';c.value='전체';c.checked=!k||!cur.size||cur.has('전체')||cur.has('*');l.append(c,document.createTextNode(' 전체 현장'));sb.append(l);
      c.onchange=()=>sb.querySelectorAll('input:not([value="전체"])').forEach(x=>{x.disabled=c.checked})}
    sites.forEach(r=>{const l=el('label');const c=el('input');c.type='checkbox';c.value=r.id;c.checked=cur.has(r.id);l.append(c,document.createTextNode(' '+r.id+' · '+(r.data.name||'')));sb.append(l)});
    if(!ext&&(!k||!cur.size||cur.has('전체')||cur.has('*')))sb.querySelectorAll('input:not([value="전체"])').forEach(x=>{x.disabled=true});
    fld('sites','도서 현장'+(ext?' <i>*</i>':''),sb,true,ext?'이 사람이 볼 수 있는 현장만 고릅니다.':'설계도서 탭에서 볼 현장');
    // 프로젝트 관리 편집 파트 (사내)
    pw=el('span');
    if(!ext){const pb=el('div','dchk');const curP=new Set((Array.isArray(k&&k.parts)?k.parts:String(k?k.parts:'').split(',')).map(x=>String(x).trim()).filter(Boolean));
      (typeof PARTDEF!=='undefined'?PARTDEF:[]).forEach(p=>{const l=el('label');const c=el('input');c.type='checkbox';c.value=p.name;c.checked=curP.has(p.name);l.append(c,document.createTextNode(' '+p.name));pb.append(l)});
      if(!pb.children.length)pb.append(el('small','note','등록된 파트가 없습니다.'));
      pw=fld('parts','편집 파트 (프로젝트 관리)',pb,true,'고른 파트의 업무만 고칠 수 있고, 나머지는 보기만 합니다.');}
    subHide();
    ss=el('select');(accMode?['활성','중지']:['사용','중지']).forEach(v=>{const o=el('option');o.value=o.textContent=v;ss.append(o)});ss.value=k?(accMode?(k.status==='중지'?'중지':'활성'):k.status):(accMode?'활성':'사용');ss.disabled=!!me;fld('status','상태',ss);
    dlg.append(f);f0=uiSnap(f);
    if(k)dlg.append(keySec());
    else dlg.append(out);
    ctl.setExtra([]);ctl.setRo(false);
  }
  async function save(){
    if(mode!=='edit'||issued)return false;
    let sites=[...sb.querySelectorAll('input:checked')].map(x=>x.value);if(sites.indexOf('전체')>=0)sites=['전체'];
    const partsArr=F.parts?[...F.parts.querySelectorAll('input:checked')].map(x=>x.value):[];
    const parts=partsArr.join(', ');
    const loginIdVal=lid?lid.value.trim().toLowerCase():'';
    const item={row:k?k.row:0,key:k?k.key:'',uid:k?k.uid:'',loginId:loginIdVal,name:nm.value.trim(),org:og.value.trim(),role:rl.value,expiry:ex.value,status:ss.value,sites:sites,parts:parts};
    if(!item.name)return {ok:false,error:'이름을 입력하세요.',field:nm};
    if(accMode&&!k&&!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(loginIdVal))return {ok:false,error:'로그인 ID는 영문 소문자 · 숫자로 시작하고 3~40자여야 합니다.',field:lid};
    if(ext&&!sites.length)return {ok:false,error:'볼 수 있는 현장을 하나 이상 고르세요.',field:sb.querySelector('input')};
    if(ext&&!item.expiry)return {ok:false,error:'만료일을 정하세요.',field:ex};
    const phoneVal=ph?ph.value.trim():'';
    const zaloUidVal=zid?zid.value.trim():'';
    const pay=accMode?{uid:k?k.uid:'',loginId:loginIdVal,name:item.name,org:item.org,role:item.role,expiry:item.expiry,status:item.status,sites:sites,parts:partsArr,phone:phoneVal,zaloUserId:zaloUidVal}:{item:item};
    try{const tKs=performance.now();const r=await api('d_key_save',pay,{flow:'응답 대기 작업 ('+(accMode?'계정':'열쇠')+' 저장)'});DS.keysAt=0;DS.keysP=null;const view=Object.assign({},item,{sites:sites.join(', ')});
      if(typeof perfFlow==='function'){const ms=Math.round(performance.now()-tKs);perfFlow('응답 대기 작업 ('+(accMode?'계정':'열쇠')+' 저장)',1,ms,ms,item.name,ms)}
      DS.formRender=true;
      if(r.created||r.tempPassword){issued=true;if(live()){
        if(f){f.querySelectorAll('input,select,textarea,button').forEach(x=>{if(x.tagName==='INPUT'&&(x.type==='text'||x.type==='date'||x.type==='url'))x.readOnly=true;x.disabled=true});f.classList.add('dkey-locked');f0=uiSnap(f)}
        showUrl(view,r.url||'',accMode?'계정을 발급했습니다. 1회용 임시 비밀번호를 '+item.name+'님께 안전하게 보내세요.':'발급했습니다. 아래 문구를 '+item.name+'님께 보내세요.',r.tempPassword||'');ctl.setExtra([]);ctl.setRo(true)}
        setSave(item.name+'님 '+(accMode?'계정':'열쇠')+'을 발급했습니다.')}
      else{setSave(item.name+'님 '+(accMode?'계정':'열쇠')+' 정보를 저장했습니다.');if(live())ctl.close(true)}
      return true}
    catch(e){DS.keysAt=0;DS.keysP=null;throw e}
  }
  drawKey();
}

/* ---------- 입력 양식 ---------- */
function dSpecRaw(kind){
  const opt=a=>a.map(v=>Array.isArray(v)?{v:v[0],l:v[1]}:{v:v,l:v});
  /* T006 DM-01 · DM-05: 제출도서 · 도면 새 칸 (모두 선택). 창에서는 "구분 · 계약 연결" 접힌 구역 */
  const NEW=()=>[{k:'docClass',l:'도서 구분',opts:opt(D_DOC_CLASS),none:D_DC_NONE,help:'비우면 "구분 미지정" 입니다.'},{k:'specialType',l:'특화 구분',opts:opt(D_SPECIAL_TYPE),help:'도서 구분이 특화도서일 때만 저장합니다.'},
    {k:'contractRef',l:'계약 번호 · 이름',help:'설계 용역 계약 (예: PAX 용역계약). 비우면 "계약 연결 안 됨" 으로 셉니다.'},{k:'contractStage',l:'계약 기성 단계',help:'예: BD 납품, 실시도서 납품'},{k:'budgetItem',l:'예산 항목'},
    {k:'vendor',l:'업체 (설계사)',t:'vendor',help:'분야별 설계사 목록에서 고르거나 직접 입력합니다.'}];
  if(kind==='drawing')return [
    {k:'title',l:'도면 / 도서명',req:1,wide:1},{k:'discipline',l:'공종',opts:opt(D_DISC),req:1},{k:'stage',l:'설계단계',opts:opt(D_DRAW_STAGE),req:1},
    {k:'number',l:'도면번호',help:'종합도서는 목록·도면번호를 추후 별도 등록합니다.'},{k:'revision',l:'Revision',req:1,help:'확인되지 않으면 "미확인"으로 기록합니다.'},
    {k:'receivedDate',l:'접수일',t:'date',help:'최종본 순서와 중복 검사 기준일입니다 (기본 오늘). 비우면 발행일을 접수일로 봅니다.'},
    {k:'date',l:'도면 발행일',t:'date',req:1},{k:'dateNote',l:'날짜 구분',opts:opt(['도면 발행일','접수일 (발행일 미확인)']),req:1},
    {k:'docState',l:'도면 상태',opts:opt(D_DOC_ST),help:'최종 여부와 별개입니다. 비우면 "상태 미지정".'},{k:'sheetState',l:'시트 상태',opts:opt([['삭제됨','삭제됨 (세트에서 빠진 시트)']]),help:'설계 변경으로 없어진 시트를 새 차수로 등록할 때만 고릅니다.'},{k:'siteIssued',l:'현장 배포',opts:opt([['예','현장에 배포함']])},{k:'tower',l:'동 / 구역'},{k:'floor',l:'층 / 층 범위'},...NEW(),
    {k:'file',l:'원본 파일',t:'file',wide:1,help:'파일당 2GB · 이미 드라이브에 있는 파일은 닫고 "드라이브에서 가져오기"가 훨씬 빠릅니다. 외부 링크만 등록해도 됩니다.'},
    {k:'sourceUrl',l:'원본 자료 링크 (NAS·드라이브 등)',t:'url',wide:1},{k:'notes',l:'도면목록 / 판독 한계 / 관리 메모',area:1,wide:1}];
  if(kind==='issue'||kind==='comment')return [
    {k:'title',l:'검토 제목',req:1,wide:1},{k:'priority',l:'중요도',opts:opt(Object.keys(D_PRI).map(x=>[x,D_PRI[x]])),req:1},{k:'certainty',l:'확인 상태',opts:opt(D_CERT),req:1},
    {k:'tower',l:'동 / 구역'},{k:'floor',l:'층'},{k:'grid',l:'Grid / 상세 위치',wide:1},{k:'archId',l:'건축도면 및 Revision',t:'drawA'},{k:'strId',l:'구조도면 및 Revision',t:'drawS'},
    {k:'archValue',l:'건축도면 내용 / 수치',area:1},{k:'strValue',l:'구조도면 내용 / 수치',area:1},{k:'commentKo',l:'DECV 검토의견 (한국어)',area:1,wide:1},{k:'commentEn',l:'DECV 검토의견 (English)',area:1,wide:1},{k:'reviewerNote',l:'담당자 의견 (AI 지적에 대한 판단 · 내부용)',area:1,wide:1},
    {k:'impact',l:'영향 범위 / 설계사 확인 요청',area:1,wide:1},{k:'response',l:'설계사 회신',area:1,wide:1},{k:'status',l:'조치 상태',opts:opt(D_ISSUE_ST),req:1},{k:'assignee',l:'담당자 / 회신기한'},
    {sec:'수정 반영 확인 · 종결 시 아래 항목 필수'},{k:'aiFollow',l:'AI 반영 확인 기록 (참고용 · 사람이 확인 후 종결)',area:1,wide:1},{k:'evidenceDrawing',l:'실제 확인한 수정도면',t:'drawing1'},{k:'verifiedRevision',l:'확인 Revision'},
    {k:'evidence',l:'검증 근거 · 페이지·위치·비교 결과',area:1,wide:1},{k:'verifiedBy',l:'확인자'},{k:'verifiedDate',l:'확인일',t:'date'}];
  if(kind==='coverage')return [
    {k:'tower',l:'동 / 구역'},{k:'floor',l:'층',req:1},{k:'scope',l:'검토 범위',opts:opt(D_SCOPES),req:1},{k:'status',l:'검토 상태',opts:opt(['미검토','진행 중','검토 완료','자료 부족']),req:1},
    {k:'archId',l:'건축도면',t:'drawA'},{k:'strId',l:'구조도면',t:'drawS'},{k:'evidence',l:'검토 근거 / 결과 / 미검토·자료 부족 사유',area:1,wide:1},{k:'reviewer',l:'검토자'},{k:'reviewedDate',l:'검토일',t:'date'}];
  if(kind==='change')return [
    {k:'title',l:'변경 항목',req:1,wide:1},{k:'before',l:'이전 값 / 내용',area:1,req:1},{k:'after',l:'변경 값 / 내용',area:1,req:1},{k:'fromRevision',l:'이전 단계·Revision',req:1},{k:'toRevision',l:'변경 단계·Revision',req:1},
    {k:'tower',l:'동'},{k:'floor',l:'층 / Grid'},{k:'evidence',l:'근거 도면번호·페이지·위치',area:1,req:1,wide:1},{k:'impact',l:'영향 범위·연관 도면',area:1,wide:1}];
  if(kind==='overview')return [
    {k:'metric',l:'개요 항목명',req:1},{k:'value',l:'도면 확인 값',req:1},{k:'unit',l:'단위'},{k:'revision',l:'설계단계·Revision'},{k:'tower',l:'동 / 구역'},{k:'floor',l:'층 / 타입'},
    {k:'source',l:'근거 도면번호·페이지·위치',req:1,wide:1},{k:'notes',l:'확인 메모',area:1,wide:1}];
  if(kind==='project')return [
    {k:'name',l:'현장명',req:1},{k:'subtitle',l:'사업내용'},{k:'category',l:'현장 유형',opts:opt(['복합개발','공동주택','신도시','인프라','기타'])},{k:'location',l:'위치',wide:1},
    {k:'method',l:'사업방식'},{k:'client',l:'발주처'},{k:'scale',l:'사업규모',wide:1},{k:'units',l:'세대수'},{k:'area',l:'대지면적'},{k:'gfa',l:'연면적'},{k:'designer',l:'설계사'},{k:'designers',l:'분야별 설계사',t:'designers',wide:1,help:'분야마다 설계사를 적습니다. 새 줄의 기본 제안값 : 외부환경 = PAX (고칠 수 있습니다).'},{k:'period',l:'사업 일정'},
    {k:'focus',l:'관리 과제',wide:1},{sec:'현재 관리 기준'},{k:'baselineStage',l:'기준 설계단계',req:1},{k:'baselineDate',l:'기준일',t:'date'},{k:'baselineDrawing',l:'기준본 도면 (비교 기준)',t:'drawing1'},{k:'baselineNote',l:'기준 메모',wide:1,area:1},
    {k:'image',l:'현장 이미지 주소',wide:1,help:'저장소 projects 폴더에 올린 파일 (예: projects/C3HH1.jpg). 비우면 머리글자 기본 그림.'},{k:'imageCaption',l:'이미지 설명',wide:1},{k:'source',l:'기본개요 출처',wide:1},{k:'notes',l:'메모',wide:1,area:1}];
  if(kind==='stage')return [
    {k:'stage',l:'단계',opts:opt(D_STAGE_LIST.map(z=>[z[0],z[1]+' · '+z[2]])),req:1,ro:1},{k:'scope',l:'대상 범위 / 공구'},
    {sec:'표 1 · 도면 출도'},{k:'issueState',l:'출도 상태',opts:opt(['미등록','완료','예정','미정']),req:1},{k:'issuedPeriod',l:'출도 완료 시점 (월)',t:'month'},{k:'issueTargetPeriod',l:'출도 목표 시점 (월)',t:'month'},{k:'issueSource',l:'출도 근거'},
    {sec:'표 2 · 최종 완료 / 승인'},{k:'finalTargetDate',l:'최종 목표일',t:'date'},{k:'finalCompletedDate',l:'최종 완료·승인일',t:'date'},{k:'completionType',l:'완료·승인 유형',opts:opt(['완료·승인 구분 필요','설계 완료','관청 승인'])},
    {k:'verification',l:'증빙 확인 상태',opts:opt(['증빙 미확인','도서 확인','승인서 확인']),req:1},{k:'approvalNumber',l:'승인번호'},{k:'finalSource',l:'완료·승인 자료 출처'},{k:'owner',l:'담당자'},{k:'revision',l:'관련 Revision'},
    {k:'drawingIds',l:'관련 도서 연결 · 복수 선택',t:'drawings',wide:1},{k:'evidence',l:'검증 근거',area:1,wide:1},{k:'checkedBy',l:'확인자'},{k:'checkedDate',l:'확인일',t:'date'},{k:'notes',l:'메모 · 일정 차이·대상 범위 확인',area:1,wide:1}];
  const isP=kind==='permit';
  const sp=[{k:'title',l:isP?'인허가·검사 항목':'제출·검토 도서명',req:1,wide:1}];
  if(isP)sp.push({k:'category',l:'분야',opts:opt(D_PERMIT_CAT),req:1});
  else sp.push({k:'stage',l:'설계단계',opts:opt(D_SUB_STAGE),req:1},{k:'discipline',l:'공종',opts:opt(D_SUB_DISC),req:1},{k:'revision',l:'Revision',req:1},...NEW());
  sp.push({k:'status',l:'조치 상태',opts:opt(isP?D_PERMIT_ST:D_SUB_ST),req:1},{k:'targetPeriod',l:'목표 시점 (월 / 분기)',help:'YYYY-MM 또는 YYYY-Q1~Q4. 미확정이면 공란.',pat:'^\\d{4}-(0[1-9]|1[0-2]|Q[1-4])$'},
    {k:'targetDate',l:'정확한 목표일 (선택)',t:'date'},{k:'owner',l:'담당자'},isP?{k:'authority',l:'관할·승인기관'}:{k:'reviewer',l:'검토자'},{k:'submittedDate',l:'실제 접수일',t:'date'},
    isP?{k:'applicability',l:'적용 여부',opts:opt(['적용 여부 확인','적용','해당 없음'])}:{k:'transmittal',l:'제출문서 번호 (Transmittal)'},{k:'drawingIds',l:'관련 도서 연결 · 복수 선택',t:'drawings',wide:1});
  if(isP)sp.push({k:'predecessorId',l:'선행 인허가 항목',t:'permit'},{k:'replyDue',l:'보완 회신기한',t:'date'},{k:'preconditions',l:'선행조건 / 제출 필요자료',area:1,wide:1},{k:'supplement',l:'보완 요청사항 · 담당 조치',area:1,wide:1},{k:'response',l:'설계사·관청 회신',area:1,wide:1},
    {sec:'승인 확인 · 상태를 승인으로 처리할 때 필수'},{k:'approvedDate',l:'실제 승인일',t:'date'},{k:'approvalNumber',l:'승인번호'},{k:'approvalUrl',l:'승인서 / 허가문서 링크',t:'url',wide:1},{k:'approvalDrawing',l:'승인 도서 연결',t:'drawing1'},{k:'approvedRevision',l:'승인 Revision'},
    {k:'approvalEvidence',l:'승인 증빙 확인 내용',area:1,wide:1},{k:'conditions',l:'승인조건 / 후속조치',area:1,wide:1},{k:'applicabilityReason',l:'해당 없음의 판단 근거',area:1,wide:1});
  else sp.push({k:'permitId',l:'관련 인허가 항목',t:'permit',wide:1},{k:'scope',l:'검토 범위 / 보완내용',area:1,wide:1},{k:'transmittalUrl',l:'제출 공문 / 회신 링크',t:'url',wide:1},{k:'evidence',l:'검토 완료 근거',area:1,wide:1});
  sp.push({k:'checkedBy',l:'확인자'},{k:'checkedDate',l:'확인일',t:'date'},{k:'source',l:'자료 출처',wide:1},{k:'notes',l:'메모 · 확인 필요사항',area:1,wide:1});
  return sp;
}
/* T004: 칸 묶음 (구역). 칸 이름 · 순서 · 저장 값은 그대로, 화면에서 어느 구역에 둘지만 정한다. 여기 없는 칸 = '기본 정보'. {sec} 줄은 바로 뒤 칸의 구역 안 소제목 */
const D_GFOLD='구분 · 계약 연결';   // T006: 기본 정보 아래 접힌 구역 (DM-01 · DM-05 새 칸)
const D_GROUPS=['기본 정보',D_GFOLD,'내용','처리 · 회신','근거 · 파일'];
const D_GMAP={
  issue:{'내용':'archValue strValue commentKo commentEn reviewerNote impact','처리 · 회신':'response status assignee aiFollow evidenceDrawing verifiedRevision evidence verifiedBy verifiedDate','근거 · 파일':'archId strId'},
  drawing:{'내용':'notes','근거 · 파일':'file sourceUrl',[D_GFOLD]:D_NEW_KEYS.join(' ')},
  coverage:{'처리 · 회신':'status reviewer reviewedDate','근거 · 파일':'archId strId evidence'},
  change:{'내용':'before after impact','근거 · 파일':'evidence'},
  overview:{'내용':'notes','근거 · 파일':'source'},
  project:{'내용':'focus notes','처리 · 회신':'baselineStage baselineDate baselineDrawing baselineNote','근거 · 파일':'image imageCaption source'},
  stage:{'내용':'issueState issuedPeriod issueTargetPeriod issueSource finalTargetDate finalCompletedDate completionType verification approvalNumber finalSource','처리 · 회신':'checkedBy checkedDate notes','근거 · 파일':'drawingIds evidence'},
  permit:{'내용':'preconditions supplement notes','처리 · 회신':'response approvedDate approvalNumber approvalUrl approvalDrawing approvedRevision approvalEvidence conditions applicabilityReason','근거 · 파일':'drawingIds checkedBy checkedDate source'},
  submission:{'내용':'scope notes','처리 · 회신':'evidence checkedBy checkedDate','근거 · 파일':'drawingIds transmittalUrl source',[D_GFOLD]:D_NEW_KEYS.join(' ')}};
D_GMAP.comment=D_GMAP.issue;
function dSpec(kind){
  const sp=dSpecRaw(kind),m=D_GMAP[kind]||{},of={};
  Object.keys(m).forEach(g=>m[g].split(' ').forEach(k=>{of[k]=g}));
  sp.forEach(x=>{if(!x.sec)x.g=of[x.k]||D_GROUPS[0]});
  sp.forEach((x,i)=>{if(x.sec){const n=sp.slice(i+1).find(y=>!y.sec);x.g=n?n.g:D_GROUPS[0]}});
  return sp;
}
const D_STAFF_KEYS=['docState','sheetState','siteIssued'].concat(D_NEW_KEYS);   // T005 fix1 (V1R1-01): 설계파트만 고르는 도면 칸. T006: 구분 · 계약 연결 칸도 (DECISIONS 26.12.07 07:55 "구분은 설계파트가 정한다")
const D_KIND_NAME={project:'현장 개요',stage:'설계단계',permit:'인허가',submission:'제출도서',drawing:'도면',issue:'오류',comment:'검토의견',coverage:'검토단위',change:'변경 이력',overview:'설계개요'};
const dRecName=(kind,d)=>d.title||d.name||d.metric||(kind==='stage'?dStageName(d.stage):kind==='coverage'?[d.tower,d.floor,d.scope].filter(Boolean).join(' '):'');
/* T004: design.js 창 (dForm · 드라이브 가져오기 · 열쇠) 은 공통 창 틀 uiWin 의 같은 id 'dform' 을 쓴다.
   창을 열 때마다 gen 을 올려, 늦게 끝난 저장 · 동작은 자기 창 (gen 이 같고 열려 있음) 일 때만 닫는다 (inventory F02) */
const D_WIN={gen:0};
function dWin(){const d=$('dform');return d&&d._uiw||null}
function dWinBusy(){const c=dWin();if(c&&c.dlg.open&&(c._saving||c.locked())){setSave('저장 중인 창이 있습니다. 끝난 뒤 다시 여세요.',true);return true}return false}
function dWinRefresh(){const c=dWin();if(c&&c.dlg.open)c.refresh()}
function dWinClosed(){if(DS.formRender){DS.formRender=false;renderDesign()}}   // 드라이브 가져오기 · 열쇠 발급처럼 창 안에서 서버에 반영된 것은 닫을 때 목록을 다시 그림
/** 읽기 보기 값 글: 선택지는 표시 이름, 도면 id 는 도면 이름 · Revision. 빈 값 = null */
function dValText(sp,v){
  if(sp.k==='siteIssued')v=dSiteIssued({siteIssued:v})?'예':'';
  if(dP().external&&D_EXT_PERSON.indexOf(sp.k)>=0)v=dExtMaskName(v);
  if(dP().external&&sp.k==='commentKo')v=dExtMaskKo(v);
  if(v==null||v===''||(Array.isArray(v)&&!v.length))return null;
  if(sp.opts){const o=sp.opts.find(o=>o.v===v);return o?o.l:String(v)}
  if(sp.t==='drawA'||sp.t==='drawS'||sp.t==='drawing1')return dDrawLabel(v)||v+' (확인 필요)';
  if(sp.t==='permit'){const r=dRec(v);return r?r.data.title||v:v+' (확인 필요)'}
  if(sp.t==='drawings')return [].concat(v).map(id=>{const r=dRec(id);return r?dDrawOpt(r)+' · '+(r.data.discipline||'-'):id+' (확인 필요)'}).join('\n');
  if(sp.t==='designers')return dDesigners({designers:v}).map(dDsgText).join('\n')||null;   // T006 DM-03
  if(typeof v==='object')return JSON.stringify(v);
  return String(v);
}
/** 읽기 모양 칸 하나: 이름표 (작게) 위, 값 (글) 아래. 긴 글은 창 폭 전체 */
function dReadField(sp,text){
  const long=sp.area||sp.wide||(text&&(text.length>60||text.indexOf('\n')>=0));
  const w=el('div','drf'+(long?' wide':'')+(text==null?' dempty':''));w.dataset.k=sp.k;
  const l=el('div','drl');l.textContent=sp.l;const v=el('div','drv'+(sp.area?' area':''));
  if(text==null)v.textContent='-';
  else if(sp.t==='url'&&/^https?:\/\//i.test(text)){const a=el('a');a.href=text;a.target='_blank';a.rel='noopener';a.textContent=text;v.append(a)}
  else v.textContent=text;
  w.append(l,v);return w;
}
/** 내용만큼 늘어나는 입력칸 (최소 3줄, 안쪽 스크롤 없음, 창 본문이 스크롤) */
function dFit(ta){if(!ta.isConnected)return;const sc=ta.closest('.uiw-body'),top=sc?sc.scrollTop:0;
  ta.style.height='auto';ta.style.height=(ta.scrollHeight+ta.offsetHeight-ta.clientHeight)+'px';if(sc)sc.scrollTop=top}
function dForm(kind,rec,site,preset,fo){   // T006: fo = {focus: 처음 포커스 칸}. fix1 (V1R1-06): 기존 기록은 늘 읽기 보기 먼저 (edit 열기 없앰), 읽기 보기에서는 그 칸을 펼쳐 보이고 [고치기] 뒤 포커스
  if(dWinBusy())return;fo=fo||{};
  if(rec&&rec._optTemp){setSave('방금 추가한 항목을 저장 중입니다. 완료된 뒤 열어 주세요.');return}
  const gen=++D_WIN.gen;
  const can=dCan(kind,rec),P=dP(),data=Object.assign({},rec?rec.data:{},rec?{}:preset||{});
  if(!rec&&kind==='permit'){data.status=data.status||'계획';data.applicability=data.applicability||'적용 여부 확인';data.category=data.category||D_PERMIT_CAT[0];data.drawingIds=data.drawingIds||[]}   // T006: 미리 채운 값 (DOC 검사 넣기) 은 그대로
  if(!rec&&kind==='submission'){data.status='제출 예정';data.stage='TD';data.discipline='ARCH';data.drawingIds=[]}
  if(!rec&&(kind==='issue'||kind==='comment')){data.status=data.status||'미조치';data.priority=data.priority||'B';data.certainty=data.certainty||'설계사 확인 필요'}
  if(!rec&&kind==='coverage')data.status=data.status||'미검토';
  if(!rec&&kind==='drawing'){const pj=dRec(site);data.stage=data.stage||(pj&&D_DRAW_STAGE.indexOf(pj.data.baselineStage)>=0?pj.data.baselineStage:'TD');data.dateNote=data.dateNote||'도면 발행일';if(data.receivedDate===undefined)data.receivedDate=dToday()}
  const wasDocInsp=kind==='permit'&&((!!rec&&dIsDocInsp(rec))||(!rec&&!!preset&&preset.category===D_CAT_DONE&&/DOC\s*검사/i.test(String(preset.title||''))));
  const dReadVal=sp=>{if(kind==='drawing'&&rec&&sp.k==='receivedDate'&&!String(data.receivedDate||'').trim()){const rd=String(data.date||'').trim()?dRecvDate(data):'';return rd?rd+(data.dateNote==='도면 발행일'?' (발행일 대용)':' (기존 날짜)'):null}
    const v=P.external&&kind==='overview'&&sp.k==='notes'?dExtMaskOvrNote(data[sp.k]):data[sp.k];return dValText(sp,v)};
  const ro=kind==='drawing'&&!!rec;
  const hideNew=sp=>(D_NEW_KEYS.indexOf(sp.k)>=0||sp.k==='designers')&&(P.external||(can&&!dStaff()));   // T006: 새 칸 (구분 · 계약 연결 · 분야별 설계사) 은 외부 화면에 없고, 설계파트가 아니면서 고칠 수 있는 사람 (외부 설계사) 창에도 없음
  const spec=dSpec(kind).filter(sp=>sp.sec||!((sp.t==='file'&&ro)||((sp.k==='reviewerNote'||sp.k==='aiFollow')&&P.external)||(kind==='drawing'&&!rec&&!dStaff()&&D_STAFF_KEYS.indexOf(sp.k)>=0)||hideNew(sp)));   // T005 fix1 (V1R1-01): 새 칸 (도면 상태 · 시트 상태 · 현장 배포) 은 설계파트 (dStaff) 의 등록 창에만   // T002-B204: "내부용" 담당자 의견은 외부 사용자 창에 보이지 않게 (저장 때는 기존 값 그대로 보냄)
  const off=sp=>!can||(sp.ro&&!!rec)||dLocked(kind,rec,sp.k);
  const editable=(!ro||dStaff())&&can&&spec.some(sp=>!sp.sec&&!off(sp));   // T007 (Q2): 등록된 도면도 설계파트는 좁은 칸을 고친다
  const title=(rec?'':'새 ')+D_KIND_NAME[kind]+(rec&&kind!=='project'?' · '+dRecName(kind,data):'');
  const stSp=spec.find(sp=>sp.k==='status'),stText=stSp?dValText(stSp,data.status):null;
  const status=[rec?rec.id:'',stText?(stSp.l+': '+stText):''].filter(Boolean).join(' · ');
  let mode=((!rec||fo.refill||fo.closeEdit)&&editable)?'edit':'read',inputs={},fileIn=null,attIn=null,base='',busy=0,upDone=null,ro2=null,lockBtns=[],foldOpen=!!fo.focus&&D_NEW_KEYS.indexOf(fo.focus)>=0;
  if(fo.refill&&Object.keys(fo.refill).some(k=>D_NEW_KEYS.indexOf(k)>=0))foldOpen=true;   // T007: 다시 채울 칸이 접힌 구역에 있으면 펼친다
  let stale=null;   // T007: 판 검사 거절 {e, mine, copy}. 새로 고치기 전에는 같은 판으로 다시 보내지 않는다
  const draws=dBy(site,'drawing').filter(r=>!r._optTemp),permits=dBy(site,'permit').filter(r=>!r._optTemp&&(!rec||r.id!==rec.id));
  const snap=()=>JSON.stringify(Object.keys(inputs).filter(k=>inputs[k].edit).map(k=>inputs[k].raw()).concat(fileIn&&fileIn.files&&fileIn.files.length?[fileIn.files[0].name+':'+fileIn.files[0].size]:[]));
  const ctl=uiWin({id:'dform',title:title,status:status,ro:mode!=='edit',saveText:rec?'저장':'등록',onSave:editable?()=>save():null,
    isDirty:()=>mode==='edit'&&snap()!==base,roDirty:()=>!!(attIn&&attIn.isConnected&&attIn.files&&attIn.files.length),lock:()=>busy>0||!!DS.deleting||!!DS.overriding,
    onRefresh:lk=>{
      lockBtns.forEach(b=>{if(b&&b.isConnected)b.disabled=lk||(b.dataset.optlock==='1'&&!!rec&&dIsOptSaving(rec.id))});
      const df=$('dform'),fb=df&&df.querySelector('.dfinbox');
      if(fb&&rec){const ii=dDrawInfo(rec);const sv=dIsOptSaving(rec.id)||!!(ii&&ii.g&&ii.g.list.some(x=>dIsOptSaving(x.id)));const ex=fb.querySelector('.opt-saving');if(sv&&!ex)fb.append(el('span','opt-saving','저장 중'));else if(!sv&&ex)ex.remove()}
    },onClose:dWinClosed});
  ctl._gen=gen;
  ctl.dlg._optRecId=rec?rec.id:'';
  ctl._onOwnOptCommit=saved=>{
    if(!live()||!rec||!saved||saved.id!==rec.id)return;
    rec=saved;
    if(mode==='read'){
      Object.keys(data).forEach(k=>{delete data[k]});
      Object.assign(data,saved.data||{});
      const stEl=ctl.body&&ctl.body.querySelector('.dstamp');
      if(stEl&&rec.created)stEl.textContent='등록 '+dTime(rec.created)+(!P.external&&rec.data.createdBy?' · '+rec.data.createdBy:'')+(rec.updated&&rec.updated!==rec.created?' / 최종 수정 '+dTime(rec.updated)+(!P.external&&rec.data.updatedBy?' · '+rec.data.updatedBy:''):'');
    }else{
      const sd=saved.data||{};
      Object.keys(sd).forEach(k=>{if(!inputs[k]||!inputs[k].edit)data[k]=sd[k]});
      Object.keys(data).forEach(k=>{if((!inputs[k]||!inputs[k].edit)&&!Object.prototype.hasOwnProperty.call(sd,k))delete data[k]});
    }
  };
  const live=()=>ctl._gen===gen&&ctl.dlg.open;
  const run=async fn=>{busy++;ctl.refresh();try{return await fn()}finally{busy--;if(ctl._gen===gen)ctl.refresh()}};   // 창 안 서버 동작 중에는 닫기 잠금
  const bad=m=>{if(live())ctl.showBand(m,'bad')};
  /* T005 DM-00 (4): 도면 고르기 = 최종본이 맨 위 (최종본 · 지난 도면 · 삭제됨 묶음), 글은 dDrawOpt. 지난 도면을 고르면 창 안 띠로 확인 */
  const drawOrd=L=>dPickSort(L,site);   // T005 fix1 (V1R1-05): 순위 · 표시 글을 정렬 전에 한 번 계산
  /* T005 fix1 (V1R1-06): 지난 도면을 고르고 띠에 아직 답하지 않은 칸. 답하면 (그대로 · 최종본으로 · 취소) 빠지고, 남아 있으면 저장을 막고 띠를 다시 보인다 */
  const pend=new Map();
  const askPast=(node,r,act)=>{const w={canUse:act.canUse};['keep','use','undo'].forEach(k=>{if(k==='use'&&!act.use)return;w[k]=(...a)=>{pend.delete(node);act[k]&&act[k](...a)}});
    if(dPastAsk(ctl,r,w)){pend.set(node,{r:r,w:w});return true}
    if(pend.delete(node))ctl.hideBand();return false};
  const pendLeft=()=>{for(const [node,p] of pend){if(!node.isConnected||(node.tagName==='SELECT'?node.value!==p.r.id:!node.checked)){pend.delete(node);continue}return [node,p]}return null};
  const drawSel=(v,filt)=>{const se=el('select');const o=el('option');o.value='';o.textContent=draws.length?'선택 안 함':'등록된 도면 없음';se.append(o);
    const grp={};D_PICK_GRP.forEach(l=>{grp[l]=el('optgroup');grp[l].label=l});
    const PS=drawOrd(draws.filter(r=>!filt||r.data.discipline===filt));PS.list.forEach(r=>{const op=el('option');op.value=r.id;op.textContent=PS.text(r);const k=PS.rank(r);if(PS.past(r))op.className='dpast';grp[D_PICK_GRP[k]].append(op)});
    Object.values(grp).forEach(g=>{if(g.children.length)se.append(g)});
    if(v&&!draws.some(r=>r.id===v)){const op=el('option');op.value=v;op.textContent=v+' (확인 필요)';se.append(op)}se.value=v||'';
    let was=se.value;const has=f=>[...se.options].some(o=>o.value===f.id);
    const act={keep:()=>{was=se.value},canUse:has,use:f=>{if(has(f))se.value=f.id;was=se.value;se.dispatchEvent(new Event('input',{bubbles:true}))},undo:()=>{se.value=was}};
    se.addEventListener('change',()=>{const r=dRec(se.value);
      if(!r){if(pend.delete(se))ctl.hideBand();was=se.value;return}
      if(!askPast(se,r,act))was=se.value});
    se._askOpen=()=>{const r=dRec(se.value);if(!r)return false;was='';return askPast(se,r,act)};   // T005 fix2 (V1R2-01): 미리 채운 값이 지난 도면이면 열 때 확인 ([선택 취소] = 빈 칸)
    return se};
  /** 고치기 보기 칸 하나. 입력 요소는 고칠 수 없는 칸도 예전과 똑같이 만들어 (붙이지는 않음) 저장 값이 예전과 같게 한다 */
  function buildField(sp){
    const lock=off(sp);
    let v=data[sp.k];
    if(sp.k==='siteIssued')v=dSiteIssued({siteIssued:v})?'예':'';
    if(P.external&&D_EXT_PERSON.indexOf(sp.k)>=0)v=dExtMaskName(v);
    if(P.external&&sp.k==='commentKo')v=dExtMaskKo(v);
    if(P.external&&kind==='overview'&&sp.k==='notes')v=dExtMaskOvrNote(v);
    let inp;
    if(sp.opts){let opts=sp.opts;
      if(sp.k==='status'&&(kind==='issue'||kind==='comment')){
        if(P.role==='외부 설계사'&&rec)opts=rec.data.status==='종결'?opts.filter(o=>o.v==='종결'):opts.filter(o=>o.v===v||D_DESIGNER_ST.indexOf(o.v)>=0);
        else if(!dStaff()&&!P.external&&v!=='종결')opts=opts.filter(o=>o.v!=='종결');   // T013(K02 · C-12): 사내 비설계파트에게 '종결' 선택지 숨김
        else if(dStaff()&&rec&&rec.data.status==='종결')opts=opts.filter(o=>['종결','재검토','재발'].indexOf(o.v)>=0);   // T013(K02): 종결 건 재개는 재검토 · 재발만
      }
      inp=el('select');if(!sp.req){const o=el('option');o.value='';o.textContent=sp.none||'선택 안 함';inp.append(o)}
      opts.forEach(o=>{const op=el('option');op.value=o.v;op.textContent=o.l;inp.append(op)});
      if(v&&!opts.some(o=>o.v===v)){const op=el('option');op.value=v;op.textContent=v+' (기존 값)';inp.append(op)}inp.value=v||(sp.req?opts[0].v:'')}
    else if(sp.t==='permit'){inp=el('select');const o=el('option');o.value='';o.textContent='선택 안 함';inp.append(o);permits.forEach(r=>{const op=el('option');op.value=r.id;op.textContent=r.data.title;inp.append(op)});inp.value=v||''}
    else if(sp.t==='drawing1')inp=drawSel(v);
    else if(sp.t==='drawA')inp=drawSel(v,'ARCH');
    else if(sp.t==='drawS')inp=drawSel(v,'STR');
    else if(sp.t==='file'){inp=el('input');inp.type='file';inp.accept=D_EXT.map(x=>'.'+x).join(',');fileIn=inp}
    else if(sp.t==='vendor'){inp=el('input');inp.type='text';inp.value=v||'';const dl=el('datalist');dl.id='dvendor-'+gen;dVendors(site).forEach(f=>{const o=el('option');o.value=f;dl.append(o)});inp.setAttribute('list',dl.id);inp._dl=dl}   // T006 DM-05: 분야별 설계사에서 고르거나 직접 입력
    else if(sp.t==='designers'){inp=dDsgEdit(v,gen);inputs[sp.k]={get:inp._get,raw:inp._raw,edit:!lock,el:inp._first(),blank:inp._blank,l:sp.l,set:nv=>{inp._set(nv);inputs[sp.k].el=inp._first()}}}   // T006 DM-03 · T007 fix4 (V1R4-12): STALE 다시 채우기
    else if(sp.t==='drawings'){inp=el('div','dchk');const sel=new Set(v||[]);
      if(!draws.length)inp.append(el('small','note','먼저 "도면·기준본"에서 도면을 등록해야 연결할 수 있습니다.'));
      const PS=drawOrd(draws);PS.list.forEach(r=>{const l=el('label',PS.past(r)?'dpast':'');const c=el('input');c.type='checkbox';c.value=r.id;c.checked=sel.has(r.id);l.append(c,document.createTextNode(' '+PS.text(r)+' · '+(r.data.discipline||'-')));inp.append(l);
        c.addEventListener('change',()=>{if(c.checked)askPast(c,r,{undo:()=>{c.checked=false},canUse:f=>!!inp.querySelector('input[value="'+CSS.escape(f.id)+'"]'),use:f=>{c.checked=false;const o=inp.querySelector('input[value="'+CSS.escape(f.id)+'"]');if(o)o.checked=true}});else if(pend.delete(c))ctl.hideBand()})});   // T005: 지난 도면을 고르면 창 안 띠로 확인
      const g=()=>[...inp.querySelectorAll('input:checked')].map(c=>c.value);
      inputs[sp.k]={get:g,raw:g,edit:!lock,el:inp.querySelector('input')||inp,l:sp.l,set:v=>{const a=[].concat(v||[]);inp.querySelectorAll('input').forEach(c=>{c.checked=a.indexOf(c.value)>=0})}}}
    else if(sp.area){inp=el('textarea');inp.rows=3;inp.value=v||''}
    else{inp=el('input');inp.type=sp.t||'text';inp.value=v||'';if(sp.pat)inp.pattern=sp.pat}
    if(sp.t!=='drawings'&&sp.t!=='designers'){inp.name=sp.k;if(sp.req)inp.required=true;
      if(sp.t!=='file')inputs[sp.k]={get:()=>inp.value.trim(),raw:()=>inp.value,req:sp.req&&!lock,l:sp.l,edit:!lock,el:inp}}
    if(lock){const n=dReadField(sp,dReadVal(sp));if(ro||(rec&&(kind==='issue'||kind==='comment'))){n.classList.add('dlocked');n.querySelector('.drl').append(el('small','dlockt',' · 잠금'))}return n}   // 못 고치는 칸 = 읽기 모양 글 (잠긴 입력칸 대신). T007 · T013(K02): 잠금 표시
    const w=el(sp.t==='designers'?'div':'label','dff'+(sp.wide||sp.area||sp.t==='drawings'?' wide':'')+(ro?' dcanedit':''));w.dataset.k=sp.k;
    const lb=el('span','dfl');lb.textContent=sp.l;if(sp.req){const i=el('i');i.textContent=' *';lb.append(i)}w.append(lb,inp);
    if(sp.help){const h=el('small','note');h.textContent=sp.help;w.append(h)}
    if(inp._dl)w.append(inp._dl);
    if(sp.area){inp.classList.add('dgrow');inp.addEventListener('input',()=>dFit(inp))}
    return w;
  }
  /** T008: 읽기 보기(.dfw.dfread) 2단 구역 배치 : 긴 글·파일 목록·이력은 전체 폭(.dgrp-full), 홀로 남은 짧은 구역은 .dgrp-solo */
  function syncReadLayout(wrap){
    if(mode!=='read'||!wrap)return;
    const grps=[...wrap.querySelectorAll(':scope>.dgrp')];
    grps.forEach(sec=>{
      sec.classList.remove('dgrp-full','dgrp-solo');
      if(sec.classList.contains('dgrp-hist')||sec.querySelector('.dbox')){sec.classList.add('dgrp-full');return}
      if(sec.classList.contains('dfold')&&!sec.classList.contains('dfopen'))return;
      const showE=sec.classList.contains('showempty');
      const isLong=[...sec.querySelectorAll('.drf')].some(f=>{
        if(f.style.display==='none')return false;
        const empty=f.classList.contains('dempty');
        if(empty&&!showE)return false;
        if(empty)return false;
        const v=f.querySelector('.drv');if(!v)return false;
        if(v.classList.contains('area'))return true;
        const t=v.textContent||'';
        return t.length>80||t.indexOf('\n')>=0;
      });
      if(isLong)sec.classList.add('dgrp-full');
    });
    let run=[];
    const flush=()=>{if(run.length%2===1)run[run.length-1].classList.add('dgrp-solo');run=[]};
    [...wrap.children].forEach(ch=>{if(!ch.classList.contains('dgrp')||ch.classList.contains('dgrp-full'))flush();else run.push(ch)});
    flush();
  }
  /** 구역 하나: 제목 + 동작 줄 + 칸 (빈 칸은 접고 "빈 칸 n개 보기") */
  function group(name,items,acts){
    const sec=el('section','dgrp');sec.dataset.g=name;const hd=el('div','dgrph');const h=el('h3','');h.textContent=name;hd.append(h);sec.append(hd);
    if(acts&&acts.length){const ar=el('div','dacts');acts.forEach(a=>ar.append(a));sec.append(ar)}
    const grid=el('div',mode==='edit'?'dfm2':'drd');let cur=null,n=0;
    items.forEach(it=>{if(it.sec){cur=el('div','dfsec');cur.textContent=it.sec;cur._f=[];grid.append(cur);return}
      grid.append(it.node);if(cur)cur._f.push(it.node);if(it.node.classList.contains('dempty'))n++});
    [...grid.querySelectorAll('.dfsec')].forEach(s=>{if(s._f.length&&s._f.every(x=>x.classList.contains('dempty')))s.classList.add('dempty')});
    if(n){const b=dBtn('빈 칸 '+n+'개 보기','dempty-btn',()=>{const on=sec.classList.toggle('showempty');b.textContent=on?'빈 칸 접기':'빈 칸 '+n+'개 보기';b.setAttribute('aria-expanded',String(on));syncReadLayout(sec.parentElement)});
      b.setAttribute('aria-expanded','false');hd.append(el('span','grow'),b)}
    if(name===D_GFOLD){sec.classList.add('dfold');   // T006: 접힌 구역. 머리줄에 요약 (구분 · 계약 연결) + [펼치기]
      const sm=el('span','note dfoldsum');
      const sumUp=()=>{const d=Object.assign({},data);['docClass','specialType','contractRef'].forEach(k=>{if(inputs[k]&&inputs[k].edit&&inputs[k].el&&inputs[k].el.isConnected)d[k]=inputs[k].get()});
        sm.textContent=dDcText(d)+' · '+(dNoContract(d)?'계약 연결 없음':'계약 '+String(d.contractRef).trim())};
      sumUp();if(mode==='edit'){sec.addEventListener('input',sumUp);sec.addEventListener('change',sumUp)}   // T006 fix1 (V1R1-04): 고치기 보기에서는 고른 값을 따라 요약을 다시 씀
      const tb=dBtn(foldOpen?'접기':'펼치기','dfold-btn',()=>{foldOpen=!foldOpen;sec.classList.toggle('dfopen',foldOpen);tb.textContent=foldOpen?'접기':'펼치기';tb.setAttribute('aria-expanded',String(foldOpen));syncReadLayout(sec.parentElement)});
      tb.setAttribute('aria-expanded',String(foldOpen));sec.classList.toggle('dfopen',foldOpen);hd.insertBefore(sm,h.nextSibling);if(!n)hd.append(el('span','grow'));hd.append(tb)}
    if(items.some(it=>!it.sec))sec.append(grid);
    return sec;
  }
  function draw(){
    const B=ctl.body;B.replaceChildren();inputs={};fileIn=null;lockBtns=[];ctl.hideBand();pend.clear();
    const wrap=el('div','dfw '+(mode==='edit'?'dfedit':'dfread'));B.append(wrap);
    if(rec&&rec.created){const s=el('div','note dstamp');s.textContent='등록 '+dTime(rec.created)+(!P.external&&rec.data.createdBy?' · '+rec.data.createdBy:'')+(rec.updated&&rec.updated!==rec.created?' / 최종 수정 '+dTime(rec.updated)+(!P.external&&rec.data.updatedBy?' · '+rec.data.updatedBy:''):'');wrap.append(s)}
    if(ro){const pb=dPastBand(rec,async f=>{if(ctl._saving||busy>0||DS.deleting||DS.overriding)return;if(ctl.isDirty()&&!await uiAsk('연결하려고 고른 파일(또는 고친 내용)이 있습니다. 버리고 이동할까요?',{title:'도면 열기',ok:'버리고 열기',danger:true}))return;if(!live()||ctl._saving||busy>0||DS.deleting||DS.overriding)return;dForm('drawing',f,site)});if(pb){wrap.prepend(pb);pb.querySelectorAll('button').forEach(b=>lockBtns.push(b))}   // T005 DM-00 · T013(C-09)
      wrap.append(el('div','dbox note dronote',esc(mode==='edit'?D_NARROW_WHY:'등록된 도면은 덮어쓰지 않습니다. 내용이 바뀌면 "새 Revision 등록"으로 별도 등록합니다.'+(editable?' 상태 · 현장 배포 · 구분 · 계약 연결 · 빈 도면번호는 [고치기] 로 고칩니다.':''))));   // T007 (Q2) · T013(K07): 잠금 이유 한 줄
      wrap.append(finBox());const ib=intakeBox();if(ib)wrap.append(ib)}
    else if(!can)wrap.append(el('div','dbox note dronote',esc((rec&&(kind==='issue'||kind==='comment')&&dIssueDeny(rec))||'보기 전용입니다.')));
    else if(rec&&(kind==='issue'||kind==='comment')&&P.external)wrap.append(el('div','dbox note dronote',rec.data.status==='종결'?'종결된 검토의견의 조치 상태는 바꿀 수 없습니다. 회신만 작성할 수 있습니다.':('설계사 회신'+(P.role==='외부 설계사'?'과 조치 상태':'')+'만 작성할 수 있습니다.')));
    else if(rec&&(kind==='issue'||kind==='comment')&&!dStaff()&&!P.external){
      if(rec.data.status==='종결')wrap.append(el('div','dbox note dronote','종결된 검토의견은 관리자 · 설계파트만 다시 열 수 있습니다. 기존 종결 증빙 칸은 잠겨 있습니다.'));
      else if(D_EVID_KEYS.some(k=>dHasEv(rec.data[k])))wrap.append(el('div','dbox note dronote','이미 등록된 종결 증빙 칸은 관리자 · 설계파트만 지우거나 바꿀 수 있습니다.'))}
    const rbBox=reopenBox();if(rbBox)wrap.append(rbBox);
    if(!P.external&&rec&&kind==='overview'&&(rec.data.reviewSource||rec.data.reviewerNote))wrap.append(el('div','dbox note',esc([rec.data.reviewSource,rec.data.reviewerNote?'담당자 의견 (내부용) : '+rec.data.reviewerNote:''].filter(Boolean).join(' · '))));
    if(kind==='stage'&&dStageDiff(data))wrap.append(el('div','why','출도 목표('+esc(dPeriodLabel(data.issueTargetPeriod))+')와 최종 목표('+esc(data.finalTargetDate)+')가 다릅니다. 두 값의 의미와 대상 Revision·공구를 확인하고, 어느 한 값을 임의로 최종값으로 채택하지 않습니다.'));
    let docWarn=null;
    if(mode==='edit'&&wasDocInsp){docWarn=el('div','why ddocwarn','"DOC 검사" 이름이나 "준공·사용승인" 분야를 바꾸면 단계 Tracker의 "준공 (DOC 검사 포함)" 줄에서 빠집니다.');docWarn.setAttribute('role','status');docWarn.hidden=true;wrap.append(docWarn)}
    // 칸 (dSpec 순서대로 만들어 저장 값 · 필수 검사 순서가 예전과 같게)
    const items=spec.map(sp=>sp.sec?{sec:sp.sec,g:sp.g}:{g:sp.g,node:mode==='edit'?buildField(sp):dReadField(sp,dReadVal(sp))});
    const acts=ro&&mode==='read'?recActs():{};   // T007: 고치기 보기에서는 기록 동작 (새 Revision · 파일 연결 등) 을 두지 않는다
    D_GROUPS.forEach(g=>{const its=items.filter(x=>x.g===g),a=acts[g]||[];
      if(!its.some(x=>!x.sec)&&!a.length)return;wrap.append(group(g,its,a))});
    if(acts.files)wrap.querySelector('.dgrp[data-g="근거 · 파일"]').append(acts.files);
    if(mode==='read'&&editable&&fo.focus){const fw=wrap.querySelector('.drf[data-k="'+fo.focus+'"]'),fsp=spec.find(sp=>sp.k===fo.focus);   // T006 fix1 (V1R1-06): 읽기 보기로 연 뒤 그 칸이 보이게 펼치고 [고치기] 안내
      if(fw&&fsp){const g=fw.closest('.dgrp');if(fw.classList.contains('dempty')&&g&&!g.classList.contains('showempty')){const xb=g.querySelector('.dempty-btn');if(xb)xb.click()}
        wrap.prepend(el('div','dbox note dfocusnote',esc(fsp.l+' : [고치기] 를 누르면 이 칸에 넣을 수 있습니다.')));setTimeout(()=>{if(fw.isConnected)try{fw.scrollIntoView({block:'center'})}catch(e){}},0)}}
    if(rec){const hs=el('section','dgrp dgrp-hist');hs.dataset.g='이력';const hd=el('div','dgrph');const h=el('h3','');h.textContent='이력';hd.append(h);hs.append(hd);
      const ar=el('div','dacts');const hist=el('div','dhist');
      ar.append(dBtn('변경 이력 불러오기','',async ev=>{const b=ev.currentTarget;if(b.disabled)return;b.disabled=true;   // T001-U05: 받는 동안 잠가 두 번 요청하지 않는다
        hist.textContent='이력을 불러오는 중';try{const r=await api('d_history',{project:site,record:rec.id});dHist(hist,r.events)}catch(e){hist.textContent=e.message}finally{b.disabled=false}}));
      if(dStaff()&&kind!=='project'){const db=dBtn('삭제','danger',()=>{if(db.disabled||busy>0||DS.deleting||DS.overriding||(rec&&dIsOptSaving(rec.id)))return;dDeleteMany([rec.id],()=>{if(live())ctl.close(true);renderDesign()})});db.dataset.optlock='1';if(dIsOptSaving(rec.id))db.disabled=true;lockBtns.push(db);ar.append(db)}
      hs.append(ar,hist);wrap.append(hs)}
    if(!P.external&&(kind==='drawing'||kind==='issue'||kind==='comment')&&typeof llSuggestBox==='function'){
      const llTxt=[data.title,data.notes,data.commentKo,data.commentEn,data.issue,data.discipline].filter(Boolean).join(' ');
      const sug=llSuggestBox({text:llTxt,discipline:data.discipline||'',site:site});
      if(sug){sug.classList.add('dgrp-full');wrap.append(sug)}
    }
    const extReply=P.external&&(kind==='issue'||kind==='comment');
    const eb=mode==='read'&&editable?dBtn(extReply?'회신 작성':'고치기','',async()=>{
      if(ctl.isDirty()&&!await uiAsk('연결하려고 고른 파일이 있습니다. 버리고 고치기 보기로 바꿀까요?',{title:'고치기',ok:'버리고 고치기',danger:true}))return;
      if(!live()||mode!=='read'||busy>0||DS.deleting||DS.overriding)return;
      mode='edit';if(ro)foldOpen=true;draw();
      const target=extReply&&inputs.response&&inputs.response.edit&&inputs.response.el?inputs.response:Object.keys(inputs).map(k=>inputs[k]).find(x=>x.edit&&x.el&&x.el.isConnected);
      if(target&&target.el){try{target.el.scrollIntoView({block:'center'})}catch(e){}if(target.el.focus)target.el.focus()}}):null;
    ctl.setTitle(title);ctl._h.title=title;ctl.setStatus(status);ctl.setExtra([eb]);ctl.setRo(mode!=='edit');
    if(fo.focus&&mode==='edit'&&inputs[fo.focus]&&inputs[fo.focus].el){const f=inputs[fo.focus].el;fo.focus=null;setTimeout(()=>{if(f.isConnected){try{f.scrollIntoView({block:'center'})}catch(e){}f.focus()}},0)}   // T006 S-04: [이미지 주소 넣기] 로 열면 그 칸
    // T006 DM-01: 특화 구분은 도서 구분 = 특화도서일 때만 보인다 (읽기 보기는 값이 있어도 특화도서가 아니면 숨김)
    const spW=wrap.querySelector('[data-k="specialType"]');
    if(spW){const sync=()=>{const c=inputs.docClass&&inputs.docClass.edit?inputs.docClass.el.value:data.docClass;spW.style.display=c===D_DC_SPECIAL?'':'none'};sync();if(inputs.docClass&&inputs.docClass.edit)inputs.docClass.el.addEventListener('change',sync)}
    if(docWarn){const syncDoc=()=>{const tv=inputs.title&&inputs.title.edit?inputs.title.el.value:String(data.title||'');const cv=inputs.category&&inputs.category.edit?inputs.category.el.value:String(data.category||'');docWarn.hidden=cv===D_CAT_DONE&&/DOC\s*검사/i.test(String(tv||''))};syncDoc();if(inputs.title&&inputs.title.edit)inputs.title.el.addEventListener('input',syncDoc);if(inputs.category&&inputs.category.edit)inputs.category.el.addEventListener('change',syncDoc)}
    if(mode==='read')syncReadLayout(wrap);
    if(mode==='edit'){
      if(fo.closeEdit&&inputs.status&&inputs.status.edit&&inputs.status.el){
        inputs.status.el.value='종결';fo.closeEdit=false;
        wrap.prepend(el('div','dbox note dfocusnote','종결 처리를 위해 수정도면 · 확인 Revision · 반영 근거 · 확인자 · 확인일 5칸을 입력한 뒤 [저장]을 눌러 주세요.'));
      }
      wrap.querySelectorAll('textarea.dgrow').forEach(dFit);base=snap();
      // T005 fix2 (V1R2-01): 새 기록에 미리 채운 (preset) 도면 칸이 지난 도면이면 그 칸을 확인 대기에 넣고 띠를 보인다 (첫 칸 띠가 보이게 뒤에서부터)
      if(!rec&&preset)Object.keys(inputs).map(k=>inputs[k].el).filter(x=>x&&x.isConnected&&x._askOpen).reverse().forEach(x=>x._askOpen());
      if(ro2)ro2.disconnect();let lw=0;ro2=new ResizeObserver(()=>{const w=wrap.clientWidth;if(w===lw)return;lw=w;wrap.querySelectorAll('textarea.dgrow').forEach(dFit)});ro2.observe(wrap);   // 폭이 바뀌면 (넓게 · 화면 크기) 높이 다시
      if(fo.refill)refill(wrap)}   // T007: 새로 고친 뒤 내 입력 다시 채우기 (base 뒤라 고친 것으로 셈 : 닫을 때 묻는다)
    if(mode==='read'&&fo.focus==='intake'){fo.focus=null;const x=wrap.querySelector('.dintake select,.dintake button');if(x)setTimeout(()=>{if(x.isConnected){try{x.scrollIntoView({block:'center'})}catch(e){}x.focus()}},0)}   // T007: 목록의 [접수 확인] 으로 열면 확인 칸
  }
  /** T007: 내 입력 (열 때 값과 다른 고친 칸) = {칸: 값} */
  const norm=v=>v==null?'':Array.isArray(v)||typeof v==='object'?JSON.stringify(v):String(v).trim();
  const normF=(k,v)=>k==='siteIssued'?(dSiteIssued({siteIssued:v})?'예':''):norm(v);
  function mine(){const o={};Object.keys(inputs).forEach(k=>{const x=inputs[k];if(!x.edit||!x.get)return;const v=x.get();let bv=data[k];if(P.external&&D_EXT_PERSON.indexOf(k)>=0)bv=dExtMaskName(bv);if(P.external&&k==='commentKo')bv=dExtMaskKo(bv);if(P.external&&kind==='overview'&&k==='notes')bv=dExtMaskOvrNote(bv);if(normF(k,v)!==normF(k,bv))o[k]=v});return o}
  const lb=k=>{const x=spec.find(sp=>sp.k===k);return k==='intake'?'접수 확인':x?x.l:k};
  const mineText=m=>D_KIND_NAME[kind]+' '+(rec?rec.id+' ':'')+dRecName(kind,data)+' : 내 입력\n'+Object.keys(m).map(k=>lb(k)+' : '+(Array.isArray(m[k])||typeof m[k]==='object'?(dValText(spec.find(sp=>sp.k===k)||{},m[k])||JSON.stringify(m[k])):m[k])).join('\n');
  /** T007: 거절 띠. [새로 고침] = 기록을 다시 받고 창을 다시 열어 내가 고친 칸만 다시 채우고, 다른 사람이 바꾼 칸을 표시 (fix4 V1R4-04: 거절 뒤 이어 고친 입력 반영) */
  const curMine=()=>live()&&mode==='edit'&&Object.keys(inputs).some(k=>inputs[k].edit&&inputs[k].el&&inputs[k].el.isConnected)?mine():(stale?stale.mine:{});
  function staleShow(){if(!stale||!live())return;dStaleWin(ctl,stale.e,staleRefresh,()=>mineText(curMine()))}
  async function staleRefresh(){if(!stale)return;const S=stale,old=rec;let m=curMine();S.mine=m;if(!await dReload())return;
    if(live()&&mode==='edit'){m=curMine();S.mine=m}
    const nr=old?dRec(old.id):(kind==='project'?dRec(site):null);
    if(old&&!nr){renderDesign();if(live()){const dm='다른 사람이 이 기록을 지웠습니다. [내 입력 복사] 로 내 입력을 옮겨 두세요.';ctl.showBand(dm,'bad',[{text:'내 입력 복사',onClick:()=>copyText(mineText(curMine()),'내 입력을 복사했습니다.')}]);setSave(dm,true)}return}
    if(!nr){stale=null;renderDesign();if(live()){ctl.showBand('새 내용을 불러왔습니다. 다시 저장해 주세요.','warn');setSave('새 내용을 불러왔습니다.')}return}
    const skip=['createdBy','updatedBy','intakeBy','intakeAt'],od=old?old.data:{};
    const theirs=Object.keys(Object.assign({},od,nr.data)).filter(k=>skip.indexOf(k)<0&&JSON.stringify(od[k])!==JSON.stringify(nr.data[k]));
    renderDesign();if(!live())return;
    setSave('새 내용을 불러왔습니다.');
    dForm(kind,nr,site,null,{refill:m,theirs:theirs,copy:mineText(m)})}   // 창을 닫지 않고 같은 창에 새 내용으로 다시 그린다 (닫으면 close 알림이 새 띠를 지움)
  /** T007 fix4 (V1R4-01 · 08): 도면 읽기 동작 STALE [새로 고침] 공통 (삭제된 기록이면 창을 닫지 않고 삭제 안내 · 복사 띠 유지) */
  const roRefresh=(copyFn,foNext)=>async()=>{const cp=typeof copyFn==='function'?copyFn():(copyFn||''),nx=typeof foNext==='function'?foNext():foNext;
    if(!await dReload())return false;renderDesign();if(!live())return false;
    const nr=dRec(rec.id);
    if(!nr){const dm='다른 사람이 이 도면을 지웠습니다. [내 입력 복사] 로 내용을 옮겨 두세요.';ctl.showBand(dm,'bad',[{text:'내 입력 복사',onClick:()=>copyText(cp,'내 입력을 복사했습니다.')}]);setSave(dm,true);return false}
    setSave('새 내용을 불러왔습니다.');dForm('drawing',nr,site,null,nx);return true};
  /** T007: 다시 채우기 (draw 끝, 고치기 보기). 고친 칸 = "내 입력 다시 채움", 다른 사람이 바꾼 칸 = "다른 사람이 바꾼 칸" */
  function refill(wrap){const R=fo.refill,th=fo.theirs||[],cp=fo.copy||'';fo.refill=null;const got=[],miss=[];
    Object.keys(R).forEach(k=>{const x=inputs[k],v=R[k];if(!x||!x.edit||!x.el||!x.el.isConnected){miss.push(k);return}
      if(x.set)x.set(v);
      else if(x.el.tagName==='SELECT'){if(![...x.el.options].some(o=>o.value===v)){if(k==='status'&&(kind==='issue'||kind==='comment')){miss.push(k);return}const op=el('option');op.value=v;op.textContent=v+' (내 입력)';x.el.append(op)}x.el.value=v;x.el.dispatchEvent(new Event('change',{bubbles:true}))}
      else if(x.el.type==='checkbox'){x.el.checked=v===x.on;x.el.dispatchEvent(new Event('change',{bubbles:true}))}
      else if('value' in x.el&&typeof v!=='object'){x.el.value=v;x.el.dispatchEvent(new Event('input',{bubbles:true}))}
      else{miss.push(k);return}
      const w=x.el.closest('[data-k]')||x.el.closest('.dff');if(w){w.classList.add('drefill');w.append(el('small','note drefill-n','내 입력 다시 채움'))}got.push(k)});
    th.forEach(k=>{const w=wrap.querySelector('[data-k="'+k+'"]');if(w){w.classList.add('dtheirs');w.append(el('small','note dtheirs-n','다른 사람이 바꾼 칸'))}});
    const both=th.filter(k=>Object.prototype.hasOwnProperty.call(R,k));
    ctl.showBand('새 내용을 불러와 내가 고친 칸 '+got.length+'개를 다시 채웠습니다. 확인 뒤 저장해 주세요.'+(both.length?' 다른 사람도 고친 칸 : '+both.map(lb).join(', ')+'.':'')+(miss.length?' 다시 채우지 못한 칸 : '+miss.map(lb).join(', ')+' ([내 입력 복사] 로 옮겨 적어 주세요).':''),'warn',[{text:'내 입력 복사',onClick:()=>copyText(cp,'내 입력을 복사했습니다.')}])}
  /** T007 (Q3): 접수 확인. 확인 대기 도면 = 배지 + (설계파트) 구분 고르기 · [접수 확인], 고치기 보기에서는 확인 칸. 외부 화면은 상태만 */
  function intakeBox(){const d=rec.data,stf=dStaff();
    if(!dWaiting(d)){if(d.intake!==D_INTAKE_OK)return null;   // 칸 없는 옛 기록 = 확인 (따로 보이지 않음)
      const ok=el('div','note dintake-ok',esc('접수 확인 : 확인'+(!P.external&&d.intakeBy?' · '+d.intakeBy:'')+(!P.external&&d.intakeAt?' · '+dTime(d.intakeAt):'')));ok.dataset.k='intake';   // T007 fix4 (V1R4-14): refill() .dtheirs 표시 매칭
      if(fo.intakePre&&stf){const ip=fo.intakePre,mine=ip.dc+(ip.dc===D_DC_SPECIAL&&ip.sp?' · '+ip.sp:''),th=(d.docClass||'미지정')+(d.docClass===D_DC_SPECIAL&&d.specialType?' · '+d.specialType:'');   // T007 fix2 (V1R2-05): 거절 뒤 다른 사람이 먼저 확인했으면 내 구분을 알린다
        const m=mine===th?'다른 사람이 같은 구분 ('+th+') 으로 먼저 확인했습니다.':'다른 사람이 먼저 확인했습니다 (도서 구분 '+th+'). 내가 고른 구분 : '+mine+'. 바꾸려면 [고치기] 로 고쳐 주세요.';
        ok.classList.add('dtheirs');ok.append(el('div','warn dtheirs-n',esc(m)));if(fo.intakeSay!==ip){fo.intakeSay=ip;setSave(m,mine!==th)}}
      return ok}
    const b=el('div','dbox dintake');b.append(dTag('접수 확인 대기','warn dwait'),document.createTextNode(' '));
    if(!stf){b.append(el('span','note','설계파트가 접수를 확인하면 최종본 판정에 들어갑니다.'));return b}
    if(mode==='edit'){const lab=el('label','dff');lab.dataset.k='intake';const cb=el('input');cb.type='checkbox';lab.append(cb,document.createTextNode(' 접수 확인 (확인 대기 → 확인). 도서 구분을 함께 고릅니다.'));b.append(lab);
      inputs.intake={get:()=>cb.checked?D_INTAKE_OK:D_INTAKE_WAIT,raw:()=>String(cb.checked),edit:true,el:cb,on:D_INTAKE_OK,l:'접수 확인'};return b}
    b.append(el('span','note',dDrawNo(d)?'외부 설계사가 등록한 도면입니다. 구분을 고르고 확인하면 최종본 판정에 들어갑니다.':'외부 설계사가 등록한 도면입니다 (도면번호 미입력). 구분을 고르고 확인하며, 도면번호를 함께 넣으면 바로 최종본 판정에 들어갑니다.'));
    const row=el('div','rowx dintake-row'),pre=fo.intakePre||{};
    const dc=el('select');dc.setAttribute('aria-label','도서 구분');[['','도서 구분 고르기']].concat(D_DOC_CLASS.map(x=>[x,x])).forEach(([v,l])=>{const o=el('option');o.value=v;o.textContent=l;dc.append(o)});dc.value=pre.dc||d.docClass||'';
    const sp=el('select');sp.setAttribute('aria-label','특화 구분');[['','특화 구분 (선택)']].concat(D_SPECIAL_TYPE.map(x=>[x,x])).forEach(([v,l])=>{const o=el('option');o.value=v;o.textContent=l;sp.append(o)});sp.value=pre.sp||d.specialType||'';
    let numIn=null;
    if(!dDrawNo(d)){numIn=el('input','dnum-in');numIn.type='text';numIn.maxLength=200;numIn.placeholder='도면번호 (선택)';numIn.setAttribute('aria-label','도면번호 (선택)');numIn.value=pre.num||''}
    const sync=()=>{sp.hidden=dc.value!==D_DC_SPECIAL};sync();dc.onchange=sync;
    if(fo.intakePre){row.classList.add('drefill');row.append(el('small','note drefill-n','내 입력 다시 채움'))}
    const go=dBtn('접수 확인','primary',async()=>{if(go.disabled||ctl._saving||busy>0||DS.deleting||DS.overriding)return;
      if(!dc.value){bad('접수 확인 : 도서 구분을 골라 주세요.');dc.focus();return}
      const numVal=numIn?numIn.value.trim():'';
      if(numVal.length>200){bad('도면번호는 200자까지 입력할 수 있습니다.');numIn.focus();return}
      if(numVal){const dup=dDupFind(site,Object.assign({},rec.data,{number:numVal}),rec.id);if(dup){bad(D_DUP_MSG+' ('+dup.id+').');numIn.focus();return}}
      if(stale){staleShow();return}
      if(ctl.isDirty()&&!await uiAsk('연결하려고 고른 파일이 있습니다. 파일은 연결되지 않고 버려집니다. 접수 확인을 진행할까요?',{title:'접수 확인',ok:'버리고 확인',danger:true}))return;
      if(!live()||go.disabled||ctl._saving||busy>0||DS.deleting||DS.overriding)return;
      const t0=performance.now(),ip0={dc:dc.value,sp:dc.value===D_DC_SPECIAL?sp.value:'',num:numVal};
      const ipTxt='접수 확인 : '+(rec.data.title||'')+' ('+rec.id+') · 도서 구분 '+(ip0.dc||'미지정')+(ip0.sp?' · 특화 구분 '+ip0.sp:'')+(ip0.num?' · 도면번호 '+ip0.num:'');
      const nd=Object.assign({},rec.data,{intake:D_INTAKE_OK,docClass:ip0.dc});if(ip0.dc===D_DC_SPECIAL&&ip0.sp)nd.specialType=ip0.sp;else delete nd.specialType;if(ip0.num)nd.number=ip0.num;
      const hasNo=!!dDrawNo(nd);
      const onFail=e=>{
        if(isStale(e)){
          dStaleTop(e,ipTxt,async()=>{if(!await dReload())return false;renderDesign();const nr=dRec(rec.id);if(!nr){const dm='다른 사람이 이 도면을 지웠습니다. [내 입력 복사] 로 내용을 옮겨 두세요.';topBand(dm,[{text:'내 입력 복사',onClick:()=>copyText(ipTxt,'내 입력을 복사했습니다.')}],[ipTxt],'design');setSave(dm,true);return true}dForm('drawing',nr,site,null,{intakePre:ip0,focus:'intake'});return true});
          return;
        }
        const em='접수 확인을 저장하지 못했습니다: '+dErrMsg(e);
        topBand(em,[{text:'다시 열기',cls:'primary',onClick:()=>{topBandHide();const nr=dRec(rec.id);if(nr)dForm('drawing',nr,site,null,{intakePre:ip0,focus:'intake'})}},{text:'내 입력 복사',onClick:()=>copyText(ipTxt,'내 입력을 복사했습니다.')}],[ipTxt],'design');
        setSave(em,true);
      };
      const okQ=dOptEnqueue({
        id:rec.id,isNew:false,site:site,kind:'drawing',record:dRecBody(rec,rec.id,site,'drawing',nd),prevRec:rec,copyText:ipTxt,
        onStaleBlocked:e=>{const curIp=()=>live()&&dc.isConnected?{dc:dc.value,sp:dc.value===D_DC_SPECIAL?sp.value:'',num:numIn?numIn.value.trim():''}:ip0;const curTxt=()=>{const x=curIp();return '접수 확인 : '+(rec.data.title||'')+' ('+rec.id+') · 도서 구분 '+(x.dc||'미지정')+(x.sp?' · 특화 구분 '+x.sp:'')+(x.num?' · 도면번호 '+x.num:'')};if(live())dStaleWin(ctl,e,roRefresh(curTxt,()=>({intakePre:curIp(),focus:'intake'})),curTxt);else onFail(e)},
        onCommit:()=>'접수를 확인했습니다: '+(rec.data.title||rec.id)+(hasNo?' · 최종본 판정에 들어갑니다.':' · 도면번호가 비어 있어 "번호 입력 필요" 목록으로 이동합니다.'),
        onRollback:onFail
      });
      if(!okQ)return;
      if(live())ctl.close(true);
      renderDesign();
      const uiMs=Math.round(performance.now()-t0);const qi=D_SAVE_Q.find(q=>q.id===rec.id);if(qi)qi.uiMs=uiMs;
      setSave('접수 확인 저장 중: '+(rec.data.title||rec.id))});
    lockBtns.push(go);row.append(dc,sp);if(numIn)row.append(numIn);row.append(go);b.append(row);return b}
  /** T013(K02 · K08): 종결된 검토의견 재개 단추 ([재검토] · [재발]). 관리자 · 설계파트 (dStaff) 만 */
  function reopenBox(){
    if(!dStaff()||!rec||(kind!=='issue'&&kind!=='comment')||rec.data.status!=='종결'||mode!=='read')return null;
    const b=el('div','dbox rowx dreopen');
    b.append(el('span','note','종결된 '+D_KIND_NAME[kind]+'입니다. 다시 열려면 상태를 고르세요.'));
    const setDis=v=>{b.querySelectorAll('button').forEach(x=>{x.disabled=v})};
    ['재검토','재발'].forEach(nextSt=>{
      const rbt=dBtn(nextSt,'',async ev=>{
        const bt=ev.currentTarget;if(bt.disabled||busy>0||DS.deleting||DS.overriding)return;
        if(!await uiAsk('종결된 '+D_KIND_NAME[kind]+'의 조치 상태를 "'+nextSt+'"(으)로 다시 열까요?',{title:'종결 재개',ok:nextSt}))return;
        if(!live()||busy>0||DS.deleting||DS.overriding)return;
        const t0=performance.now(),cur=dRec(rec.id)||rec,nd=Object.assign({},cur.data,{status:nextSt});
        const cp='종결 재개 : '+cur.id+' ('+dRecName(kind,cur.data)+') -> '+nextSt;
        const onFail=e=>{
          if(isStale(e)){dStaleTop(e,cp);return}
          const em='종결 재개를 저장하지 못했습니다: '+dErrMsg(e);
          topBand(em,[{text:'다시 열기',cls:'primary',onClick:()=>{topBandHide();const nr=dRec(cur.id);if(nr)dForm(kind,nr,site)}},{text:'내 입력 복사',onClick:()=>copyText(cp,'내 입력을 복사했습니다.')}],[cp],'design');
          setSave(em,true);
        };
        const okQ=dOptEnqueue({
          id:cur.id,isNew:false,site:site,kind:kind,record:dRecBody(cur,cur.id,site,kind,nd),prevRec:cur,copyText:cp,
          onStaleBlocked:e=>{if(live())dStaleWin(ctl,e,async()=>{if(!await dReload())return false;renderDesign();if(!live())return false;const nr=dRec(cur.id);if(nr)dForm(kind,nr,site);return true},cp);else onFail(e)},
          onCommit:()=>D_KIND_NAME[kind]+' "'+dRecName(kind,nd)+'" 상태를 "'+nextSt+'"(으)로 다시 열었습니다.',
          onRollback:onFail
        });
        if(!okQ)return;
        if(live())ctl.close(true);
        renderDesign();
        const uiMs=Math.round(performance.now()-t0);const qi=D_SAVE_Q.find(q=>q.id===cur.id);if(qi)qi.uiMs=uiMs;
        setSave(D_KIND_NAME[kind]+' "'+dRecName(kind,nd)+'" 상태를 "'+nextSt+'"(으)로 저장 중')});
      lockBtns.push(rbt);b.append(rbt)});
    return b}
  /** T005 · T013(K01 나): 등록된 도면의 최종 여부 줄 (표시 조각 + 직접 바꿈 기록). 관리자 · 설계파트 (dStaff) 만 [최종본 직접 바꾸기] · [직접 바꾸기 풀기] (asOf 보기 숨김, 사유 필수) */
  function finBox(){const b=el('div','dfinbox');const i=dDrawInfo(rec);const asOfView=!!(DS.page==='site'&&DS.site===site&&DS.sub==='drawing'&&DS.drwAsOf);
    b.append(el('span','dfl','최종 여부'),dDrawTag(rec));
    if(dIsOptSaving(rec.id)||(i&&i.g&&i.g.list.some(x=>dIsOptSaving(x.id))))b.append(el('span','opt-saving','저장 중'));
    if(i&&i.g.override)b.append(el('small','note',esc((i.g.override===rec?'':'이 도면번호의 최종본은 '+dFinalBrief(i.g.override)+' · ')+dFoText(i.g.override.data.finalOverride))));
    else if(i&&i.g.expiredOverride){
      const exTxt=i.g.lastDeleted?'가장 늦은 차수가 삭제됨으로 등록되어 최종 세트에서 빠졌습니다. 이전 '+dFoText(i.g.expiredOverride.data.finalOverride)+' 은 적용되지 않습니다.'
        :'이전 '+dFoText(i.g.expiredOverride.data.finalOverride)+' ('+dFinalBrief(i.g.expiredOverride)+') 뒤 새 차수가 접수되어 자동 판정으로 돌아갔습니다.';
      b.append(el('small','note',esc(exTxt)))}
    else if(i&&i.g.lastDeleted)b.append(el('small','note','가장 늦은 차수가 삭제됨이어서 최종본으로 직접 바꿀 수 없습니다.'));
    if(i&&i.total>1)b.append(el('small','note',esc('같은 도면번호 '+i.total+'개 차수 중 '+i.seq+'차'+(rec.data.supersedes&&dRec(rec.data.supersedes)?' · 직전 차수 '+dDrawOpt(dRec(rec.data.supersedes)):''))));
    const onFoStale=(e,cp)=>{const w=dWin();if(w&&w.dlg&&w.dlg.open&&w.dlg._optRecId===rec.id){
      const canReopen=!w.isDirty()&&w.dlg.querySelector('.dfread');
      if(canReopen){const nr0=dRec(rec.id);if(nr0)dForm('drawing',nr0,site)}
      const w2=dWin();
      if(w2&&w2.dlg&&w2.dlg.open)dStaleWin(w2,e,async()=>{if(!await dReload())return false;renderDesign();const nr=dRec(rec.id);if(!nr){const dm='다른 사람이 이 도면을 지웠습니다. [내 입력 복사] 로 내용을 옮겨 두세요.';const w3=dWin();if(w3&&w3.dlg.open)w3.showBand(dm,'bad',[{text:'내 입력 복사',onClick:()=>copyText(cp,'내 입력을 복사했습니다.')}]);setSave(dm,true);return false}setSave('새 내용을 불러왔습니다.');dForm('drawing',nr,site);const w3=dWin();if(w3&&w3.dlg.open)w3.showBand('새 내용을 불러왔습니다. 필요하면 사유를 복사해 다시 진행해 주세요.','warn',[{text:'내 입력 복사',onClick:()=>copyText(cp,'내 입력을 복사했습니다.')}]);return true},cp);else dStaleTop(e,cp)}else dStaleTop(e,cp)};
    const onFoErr=(em,cp)=>{const cpBtn=cp?[{text:'사유 복사',onClick:()=>copyText(cp,'사유를 복사했습니다.')}]:[];
      const w=dWin();if(w&&w.dlg&&w.dlg.open&&w.dlg._optRecId===rec.id){
        const canReopen=!w.isDirty()&&w.dlg.querySelector('.dfread');
        if(canReopen){const nr0=dRec(rec.id);if(nr0)dForm('drawing',nr0,site)}
        const w2=dWin();if(w2&&w2.dlg&&w2.dlg.open){w2.showBand(em,'bad',cpBtn);return}}
      topBand(em,cpBtn,cp?String(cp).split('\n'):[],'design')};
    if(dStaff()&&!asOfView&&i&&i.g.override){const ub=dBtn('직접 지정 풀기','',async ev=>{const bt=ev.currentTarget;if(bt.disabled||busy>0||DS.deleting||DS.overriding)return;
      if(ctl.isDirty()){if(mode==='edit'){bad('고친 칸을 먼저 저장하거나 버린 뒤 직접 지정을 풀어 주세요.');return}
        if(!await uiAsk('연결하려고 고른 파일이 있습니다. 버리고 직접 지정을 풀까요?',{title:'직접 지정 풀기',ok:'버리고 풀기',danger:true}))return;
        if(!live()||bt.disabled||busy>0||DS.deleting||DS.overriding)return}
      bt.disabled=true;ctl.hideBand();
      let ok=false;await run(async()=>{ok=await dFinalUnoverride(rec,site,onFoStale,onFoErr)});if(!live())return;
      if(!ok){const nr=dRec(rec.id);if(nr&&nr!==rec){rec=nr;Object.keys(data).forEach(k=>{delete data[k]});Object.assign(data,nr.data);
        const pb=[...ctl.band.childNodes],pc=ctl.band.className,ph=ctl.band.hidden;draw();
        if(!ph&&pb.length){ctl.band.replaceChildren(...pb);ctl.band.className=pc;ctl.band.hidden=false}return}
        bt.disabled=false;return}
      ctl.close(true);renderDesign();const nr=dRec(rec.id);if(nr)dForm('drawing',nr,site)},'설계파트만 · 사유를 적고 자동 판정으로 되돌립니다');lockBtns.push(ub);b.append(ub)}
    if(dStaff()&&!asOfView&&i&&i.st!=='final'&&!(i.g.override&&i.g.override.id===rec.id)&&!i.g.lastDeleted){const ob=dBtn('최종본 직접 지정','',async ev=>{const bt=ev.currentTarget;if(bt.disabled||busy>0||DS.deleting||DS.overriding)return;
      if(ctl.isDirty()){if(mode==='edit'){bad('고친 칸을 먼저 저장하거나 버린 뒤 최종본을 지정해 주세요.');return}
        if(!await uiAsk('연결하려고 고른 파일이 있습니다. 버리고 최종본을 지정할까요?',{title:'최종본 직접 지정',ok:'버리고 지정',danger:true}))return;
        if(!live()||bt.disabled||busy>0||DS.deleting||DS.overriding)return}
      bt.disabled=true;ctl.hideBand();
      let ok=false;await run(async()=>{ok=await dFinalOverride(rec,site,onFoStale,onFoErr)});if(!live())return;if(!ok){bt.disabled=false;return}
      ctl.close(true);renderDesign();const nr=dRec(rec.id);if(nr)dForm('drawing',nr,site)},'설계파트만 · 철회 · 잘못 접수일 때 사유를 적고 지정합니다');lockBtns.push(ob);b.append(ob)}
    return b}
  /** 등록된 도면: 기록 동작 (예전 아래 줄 단추) 을 구역 안 동작 줄로. 권한 조건 그대로 (K31: 외부 내려받기는 도면만, C-09: 새 Revision 등록 전 고른 파일 확인) */
  function recActs(){
    const A={'기본 정보':[],'근거 · 파일':[]},F=A['근거 · 파일'],canDl=!P.external||rec.kind==='drawing';
    if(dHasFile(rec)&&!P.external&&!dIsBundle(rec))F.push(dBtn('드라이브에서 보기','',()=>window.open(dDriveView(rec),'_blank','noopener'),'CM팀 드라이브 폴더 접근 권한이 있는 구글 계정에서 열립니다'));
    if(canDl&&(dHasFile(rec)||rec.data.sourceUrl)){F.push(dBtn(dViewable(rec)||!dHasFile(rec)?'원본 열기':'원본 내려받기','',()=>dOpen(rec).catch(e=>bad(e.message))));
      if(dHasFile(rec)&&dViewable(rec))F.push(dBtn('내려받기','',()=>dOpen(rec,true).catch(e=>bad(e.message))))}
    const pj=dRec(site);
    if(dStaff()&&pj&&pj.data.baselineDrawing!==rec.id){const bb=dBtn('기준본으로 지정','',async ev=>{const b=ev.currentTarget;if(b.disabled||ctl._saving||busy>0||DS.deleting||DS.overriding)return;
      if(ctl.isDirty()&&!await uiAsk('연결하려고 고른 파일이 있습니다. 버리고 기준본으로 지정할까요?',{title:'기준본으로 지정',ok:'버리고 지정',danger:true}))return;
      if(!live()||b.disabled||ctl._saving||busy>0||DS.deleting||DS.overriding)return;
      // T010 (V1R4B-02): 현장 기록은 누를 때 다시 읽는다. 앞선 현장 저장이 진행 중이면 먼저 배출해 확정판을 기준으로 삼는다
      let pj=dRec(site);
      if(pj&&dIsOptSaving(site)){
        const myGen=typeof BRD_SESSION_GEN==='number'?BRD_SESSION_GEN:0;b.disabled=true;
        try{if(live())ctl.setStatus('앞선 저장 완료 대기 중');await dOptFlushNow()}finally{if(b.isConnected)b.disabled=false}
        if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;
        if(!live())return;
        if(dIsOptSaving(site)){bad('앞선 저장이 아직 진행 중입니다. 완료된 뒤 다시 지정해 주세요.');return}
        pj=dRec(site);
      }
      if(!pj){bad('현장 기록을 찾을 수 없습니다. 새로 고침 뒤 다시 지정해 주세요.');return}
      const t0=performance.now(),nd=Object.assign({},pj.data,{baselineDrawing:rec.id,baselineStage:rec.data.stage,baselineDate:rec.data.date});
      const cp='기준본으로 지정 : '+site+' · '+rec.data.title+' ('+rec.id+')';
      const okQ=dOptEnqueue({
        id:site,isNew:false,site:site,kind:'project',record:dRecBody(pj,site,site,'project',nd),prevRec:pj,copyText:cp,
        onStaleBlocked:e=>{if(live())dStaleWin(ctl,e,roRefresh(cp),cp);else dStaleTop(e,cp)},
        onCommit:()=>'"'+rec.data.title+'"을(를) 기준본으로 지정했습니다.',
        onRollback:e=>{if(isStale(e)){dStaleTop(e,cp,async()=>{if(!await dReload())return false;renderDesign();const nr=dRec(rec.id);if(!nr){const dm='다른 사람이 이 도면을 지웠습니다. [내 입력 복사] 로 내용을 옮겨 두세요.';topBand(dm,[{text:'내 입력 복사',onClick:()=>copyText(cp,'내 입력을 복사했습니다.')}],[cp],'design');setSave(dm,true);return true}return true});return}
          const em='기준본으로 지정하지 못했습니다: '+dErrMsg(e);
          topBand(em,[{text:'내 입력 복사',onClick:()=>copyText(cp,'내 입력을 복사했습니다.')}],[cp],'design');setSave(em,true)}
      });
      if(!okQ)return;
      if(live())ctl.close(true);
      renderDesign();
      const uiMs=Math.round(performance.now()-t0);const qi=D_SAVE_Q.find(q=>q.id===site);if(qi)qi.uiMs=uiMs;
      setSave('"'+rec.data.title+'" 기준본 지정 저장 중')});lockBtns.push(bb);A['기본 정보'].push(bb)}   // T007 fix4 (V1R4-08) · T010 먼저 보여 주기
    if(dCan('drawing'))A['기본 정보'].push(dBtn('새 Revision 등록','',async()=>{
      if(busy>0||DS.deleting||DS.overriding)return;
      if(ctl.isDirty()&&!await uiAsk('연결하려고 고른 파일(또는 고친 내용)이 있습니다. 버리고 새 Revision 등록 창을 열까요?',{title:'새 Revision 등록',ok:'버리고 열기',danger:true}))return;
      if(!live()||busy>0||DS.deleting||DS.overriding)return;
      const d=rec.data;const pr={title:d.title,discipline:d.discipline,stage:d.stage,number:d.number,tower:d.tower,floor:d.floor};if(dStaff())D_NEW_KEYS.forEach(k=>{if(d[k])pr[k]=d[k]});dForm('drawing',null,site,pr)}));
    if(dStaff()&&!dHasFile(rec)&&!dIsBundle(rec)){const fin=el('input');fin.type='file';fin.accept=D_EXT.map(x=>'.'+x).join(',');fin.setAttribute('aria-label','연결할 원본 파일');attIn=fin;   // T004 fix1 (V1R1-11): 파일을 골라 두고 닫으면 띠로 묻는다 (읽기 전용 창이라 [계속 고치기] [버리고 닫기])
      const go=dBtn('원본 파일 연결','primary',async()=>{const file=fin.files&&fin.files[0];if(!file){bad('연결할 파일을 고르세요.');fin.focus();return}
        go.disabled=true;ctl.hideBand();
        await run(async()=>{const tAtt=performance.now(),myGen=typeof BRD_SESSION_GEN==='number'?BRD_SESSION_GEN:0;try{const sk=dStaleKey(dRecBody(rec,rec.id,site,'drawing',{}));if(sk&&D_STALE[sk])throw dStaleErr(D_STALE[sk]);   // T007 fix2 (V1R2-07): 거절된 판이면 파일을 올리기 전에 막는다 (요청 0)
          // T010 V1R3-03: 같은 도면에 진행 중인 낙관 저장(좁은 수정·최종본 지정 등)이 있으면 업로드 전 먼저 배출·동기화해 고아 파일 업로드 차단
          if(dIsOptSaving(rec.id)){
            const preUpd=String(rec.updated||''),preDataStr=JSON.stringify(rec.data||{});
            if(live())ctl.setStatus('앞선 수정 저장 완료 대기 중');
            await dOptFlushNow();
            if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;
            if(dIsOptSaving(rec.id))throw new Error('앞선 수정 저장이 아직 진행 중입니다. 완료된 뒤 다시 시도해 주세요.');
            const sk2=dStaleKey(dRecBody(rec,rec.id,site,'drawing',{}));if(sk2&&D_STALE[sk2])throw dStaleErr(D_STALE[sk2]);
            const curAfter=dRec(rec.id);
            if(!curAfter){
              const se=new Error('다른 사람이 이 도면을 먼저 고쳤거나 지웠습니다. 새로 고침 뒤 다시 연결해 주세요.');se.code='STALE';se.resp={code:'STALE',by:'',at:''};
              if(sk2)D_STALE[sk2]={message:se.message,code:se.code,resp:se.resp};throw se;
            }
            if(String(curAfter.updated||'')===preUpd&&JSON.stringify(curAfter.data||{})!==preDataStr){
              rec=curAfter;Object.keys(data).forEach(k=>{delete data[k]});Object.assign(data,curAfter.data||{});
              throw new Error('앞선 수정 저장이 완료되지 않아 원본 파일 연결을 중단했습니다. 확인 뒤 다시 시도해 주세요.');
            }
            rec=curAfter;Object.keys(data).forEach(k=>{delete data[k]});Object.assign(data,curAfter.data||{});
          }
          if(typeof CACHE_STATE!=='undefined'&&CACHE_STATE.dsStale){
            if(live())ctl.setStatus('최신 판을 확인하는 중');
            if(CACHE_STATE.bootPromise){try{await CACHE_STATE.bootPromise}catch(e){}}
            if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;
            if(CACHE_STATE.dsStale){const pay=(typeof SRV_T162!=='undefined'&&SRV_T162&&DS.since)?{since:DS.since}:{};const dd=await api('d_data',pay,{flow:'보관본 판 확인'});if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;CACHE_STATE.dsStale=false;if(typeof setSyncInd==='function'&&!CACHE_STATE.pmStale)setSyncInd(false);dApplyDeltaOrFull(dd,{fromCache:true,keepOpt:true})}
          }
          // T010 V1R2-11: dsStale 여부와 무관하게 파일 올리기 전 DS.recs 최신 판과 상시 대조 (고아 파일 업로드 차단)
          const latest=dRec(rec.id);
          if(!latest||String(latest.updated||'')!==String(rec.updated||'')){
            const se=new Error('다른 사람이 이 도면을 먼저 고쳤거나 지웠습니다. 새로 고침 뒤 다시 연결해 주세요.');se.code='STALE';se.resp={code:'STALE',by:(latest&&latest.data&&latest.data.updatedBy)||'',at:(latest&&latest.updated)||''};
            const skCur=dStaleKey(dRecBody(rec,rec.id,site,'drawing',{}));if(skCur)D_STALE[skCur]={message:se.message,code:se.code,resp:se.resp};throw se;
          }
          const up=await dUpload(site,file,p=>{if(live())ctl.setStatus('올리는 중 '+Math.round(p*100)+'%')});
          if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;
          const nd=Object.assign({},rec.data,{fileKey:up.fileKey,fileName:up.fileName,size:up.size,fileType:up.fileType});
          const r=await dApiSave('d_save',{record:dRecBody(rec,rec.id,site,'drawing',nd)},{flow:'응답 대기 작업 (파일 연결)'});
          if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))||!Array.isArray(DS.recs)))return;
          const rIdx=DS.recs.findIndex(x=>x.id===rec.id);if(rIdx>=0)DS.recs[rIdx]=r.record;else DS.recs.push(r.record);dFinalReset();if(typeof brdCacheSaveDs==='function')brdCacheSaveDs();
          if(typeof perfFlow==='function'){const ms=Math.round(performance.now()-tAtt);perfFlow('응답 대기 작업 (파일 연결)',1,ms,ms,rec.id,ms)}
          if(live())ctl.close(true);setSave('"'+rec.data.title+'"에 원본 파일을 연결했습니다.');renderDesign()}
        catch(e){if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))||e._aborted))return;if(live())ctl.setStatus(status);
          if(isStale(e)&&live()){const cp=()=>{const f=(fin.isConnected&&fin.files&&fin.files[0])||file;return '원본 파일 연결 : '+rec.data.title+' ('+rec.id+') · 고른 파일 '+f.name+' (새로 고친 뒤 다시 골라 주세요)'};dStaleWin(ctl,e,roRefresh(cp),cp)}   // T007 fix4 (V1R4-08)
          else bad(e.message);go.disabled=false}})});
      const box2=el('div','rowx dattach');box2.append(fin,go);F.push(box2)}
    // 파일 정보 · 묶음 파일 목록 (근거 · 파일 구역 끝)
    if(dIsBundle(rec)&&canDl){const fi=el('div','dbox');const files=rec.data.files;
      const hd=el('div','dsec');hd.append(el('b','',esc('도서 묶음 · 파일 '+files.length+'개 · '+dSize(files.reduce((a,f)=>a+(f.size||0),0)))),el('span','grow'));
      if(rec.data.folderId&&!P.external){const a=el('a','','드라이브 폴더 열기');a.href='https://drive.google.com/drive/folders/'+rec.data.folderId;a.target='_blank';a.rel='noopener';hd.append(a)}
      fi.append(hd);const q=el('input');q.type='search';q.placeholder='파일 이름 검색';q.setAttribute('aria-label','묶음 안 파일 검색');q.className='dbq';fi.append(q);
      const wrap=el('div','dtwrap dimplist');fi.append(wrap);const pick=new Set();const say=t=>{if(live())ctl.setStatus(t)};
      const bar=el('div','rowx');const getSel=dBtn('선택 받기','',async()=>{const list=[...pick];for(let k=0;k<list.length;k++){say((k+1)+' / '+list.length+' 받는 중');try{await dOpen(dFileRec(rec,list[k]),true)}catch(e){say(status);bad(e.message);return}}say('받기를 마쳤습니다.')});getSel.disabled=true;
      bar.append(getSel,el('small','note','PDF·이미지는 "열기"로 바로 보고, 여러 파일은 골라서 차례로 받습니다.'));fi.append(bar);
      const drawF=()=>{wrap.innerHTML='';const t=el('table','dt');const th=el('tr');['','파일','크기',''].forEach(x=>th.append(el('th','',x)));const thd=el('thead');thd.append(th);t.append(thd);const tb=el('tbody');
        const qq=q.value.trim().toLowerCase();
        files.forEach((f,i)=>{if(qq&&!(f.name+' '+(f.path||'')).toLowerCase().includes(qq))return;const tr=el('tr');const c=el('input');c.type='checkbox';c.checked=pick.has(i);c.setAttribute('aria-label',f.name);c.onchange=()=>{c.checked?pick.add(i):pick.delete(i);getSel.disabled=!pick.size;getSel.textContent=pick.size?'선택 받기 ('+pick.size+')':'선택 받기'};
          const td0=el('td');td0.append(c);const td1=el('td');td1.append(el('div','',esc(f.name)));if(f.path)td1.append(el('small','',esc(f.path)));
          const td3=el('td');const fr=dFileRec(rec,i);
          if(dViewable(fr))td3.append(dBtn('열기','icon',()=>dOpen(fr).catch(e=>bad(e.message)),f.size>D_VIEW_MAX?'큰 파일이라 시간이 걸립니다':''));
          td3.append(dBtn('받기','icon',()=>dOpen(fr,true).catch(e=>bad(e.message))));
          if(!P.external)td3.append(dBtn('드라이브','icon',()=>window.open('https://drive.google.com/file/d/'+f.id+'/view','_blank','noopener')));
          tr.append(td0,td1,el('td','',esc(dSize(f.size))),td3);tb.append(tr)});
        t.append(tb);wrap.append(t)};
      q.oninput=drawF;drawF();A.files=fi}
    else{const fi=el('div','dbox');fi.append(el('b','','원본 파일'),el('div','',dHasFile(rec)?esc((rec.data.fileName||'')+' · '+dSize(rec.data.size)):dLegacy(rec)?'이전 앱의 원본 파일이 아직 이관되지 않았습니다.':rec.data.sourceUrl?'외부 원본 링크':'연결된 파일이 없습니다.'));
      if(rec.data.legacyFileKey)fi.append(el('small','note','이전 파일키: '+esc(rec.data.legacyFileKey)));A.files=fi}
    return A;
  }
  /** 저장: 머리줄 [저장] · Ctrl+S · Ctrl+Enter (공통 틀). 실패 = {ok:false, error, field} 로 띠 + 그 칸 */
  async function save(){
    if(mode!=='edit')return false;
    if(stale){staleShow();return {ok:false,error:''}}   // T007: 같은 판으로 다시 보내지 않는다 ([새로 고침] 뒤 다시 저장)
    if(ro)return saveNarrow();
    const pl=pendLeft();if(pl){const [node,p]=pl,fin=dPastCanUse(p.r,p.w);   // fix2 (V1R2-02): 고를 수 없는 최종본이면 [최종본으로 바꾸기] 안내 없음   // T005 fix1 (V1R1-06): 지난 도면 확인에 답하기 전에는 저장하지 않는다
      dPastAsk(ctl,p.r,p.w,'지난 도면을 골랐습니다. 띠에서 '+(fin?'[그대로 쓰기] 또는 [최종본으로 바꾸기]':'[그대로 쓰기] 또는 [선택 취소]')+' 를 눌러 주세요. ');
      return {ok:false,error:'',field:node}}
    const nd=Object.assign({},data);
    if(rec&&(kind==='issue'||kind==='comment')){
      Object.keys(inputs).forEach(k=>{if(inputs[k].edit)nd[k]=inputs[k].get()});   // T013(C-04 · K02): 외부 회신 · 비설계파트 잠금 칸은 원본 유지 (없던 빈 칸 덧붙이지 않음)
      if(P.external&&rec.data.status==='종결')nd.status='종결';
    }else Object.keys(inputs).forEach(k=>{nd[k]=inputs[k].get()});
    if(kind==='stage')nd.stage=data.stage||nd.stage;
    /* T006: 새 칸은 비면 저장하지 않는다 (칸을 지움, 옛 기록 모양 그대로). 창에 없는 칸 (외부 화면 등) 은 받은 값 그대로. 특화 구분은 도서 구분 = 특화도서일 때만 */
    D_NEW_KEYS.concat(['designers','image']).forEach(k=>{if(!inputs[k])return;const v=nd[k];if(v==null||v===''||(Array.isArray(v)&&!v.length))delete nd[k]});
    if(inputs.docClass&&nd.docClass!==D_DC_SPECIAL)delete nd.specialType;
    if(Array.isArray(nd.designers)){const b=nd.designers.find(x=>!x.firm);if(b)return {ok:false,error:'분야별 설계사: '+(b.field||'분야')+' 줄에 설계사 이름을 넣어 주세요.',field:(inputs.designers.blank&&inputs.designers.blank())||inputs.designers.el}}   // T006 fix (V1R2-03): 포커스 = 문제 줄의 설계사 칸 (그때 찾음)
    if(inputs.image&&nd.image&&!/^\/?projects\/(?![\s\S]*(?:\.\.|%2[eEfF]|%5[cC]|\\))[^\s/][^\t\n\r\f\v\u2028\u2029]*$/.test(nd.image))return {ok:false,error:'현장 이미지 주소: 저장소 projects 폴더의 파일 경로 (예: projects/C3HH1.jpg) 로 넣습니다.',field:inputs.image.el};   // T006 fix1 (V1R1-08): projects/ 경로만 (https 등 바깥 주소 받지 않음). fix (V1R2-01): %2e · %2f · %5c · 역슬래시도 막아 폴더 벗어남 우회 차단. fix (V1R3-03): 가운데 띄어쓰기는 받음 (앞뒤 공백은 get 의 trim 그대로). fix (V1R4-01): 앞보기를 [\s\S] 로 (줄 구분 글자 뒤의 .. 도 봄), 끝 부분은 줄 구분 글자 (U+2028 · U+2029) 도 받지 않음
    const miss=Object.keys(inputs).find(k=>inputs[k].req&&!nd[k]);if(miss)return {ok:false,error:inputs[miss].l+': 필수 항목을 입력해야 합니다.',field:inputs[miss].el};
    if(kind==='drawing'&&!rec){
      const rdEl=inputs.receivedDate&&inputs.receivedDate.el;
      if((rdEl&&rdEl.validity&&rdEl.validity.badInput)||(nd.receivedDate&&!dDateOk(nd.receivedDate)))return {ok:false,error:'접수일은 YYYY-MM-DD 로 입력합니다.',field:rdEl};   // T013(K03)
      if(!nd.receivedDate)delete nd.receivedDate;
    }
    if(kind==='permit'&&wasDocInsp&&!(nd.category===D_CAT_DONE&&/DOC\s*검사/i.test(String(nd.title||'')))){
      if(!await uiAsk('"DOC 검사" 이름이나 "준공·사용승인" 분야를 바꾸면 단계 Tracker의 "준공 (DOC 검사 포함)" 줄에서 빠집니다.\n그래도 저장할까요?',{title:'DOC 검사 이름 변경 확인',ok:'계속 저장',cancel:'취소'}))return {ok:false,error:'',field:inputs.title&&inputs.title.el};
      if(!live())return false;
    }
    const file=fileIn&&fileIn.files&&fileIn.files[0];
    if(kind==='drawing'&&!file&&!nd.sourceUrl)return {ok:false,error:'원본 파일 또는 원본 자료 링크가 필요합니다.',field:fileIn||(inputs.sourceUrl&&inputs.sourceUrl.el)};
    if(kind==='drawing'&&!rec){D_STAFF_KEYS.forEach(k=>{if(nd[k]===''||!dStaff())delete nd[k]});   // T005: 새 칸은 고른 때만 저장 (옛 기록과 같은 모양). fix1 (V1R1-01): 설계파트 (dStaff) 가 아니면 싣지 않음
      if(typeof nd.supersedes==='string'&&nd.supersedes.indexOf('~opt_')===0){const mp=D_OPT_ID_MAP[nd.supersedes];if(mp&&dRec(mp))nd.supersedes=mp;else delete nd.supersedes}
      const commDraws=dBy(site,'drawing').filter(r=>!r._optTemp);
      const nx={id:'~new',project:site,kind:'drawing',data:nd,created:'~'},x=dFinalCalc(commDraws.map(r=>dWaiting(r.data)?Object.assign({},r,{data:Object.assign({},r.data,{intake:''})}):r).concat([nx]),'').info['~new'];   // T007 fix3 (V1R3-03): 직전 차수는 접수일 순서상 바로 앞 차수 (확인 대기 포함, 과제 전과 같음). T010 V1R3-01: 미확정 임시 도면(_optTemp) 제외
      if(x&&x.seq>1&&!nd.supersedes)nd.supersedes=x.g.list[x.seq-2].id;   // T005 DM-07-A: 직전 차수 ID 자동 (새로 저장하는 기록에만)
    }
    if(kind==='drawing'&&!rec){const dup=dDupFind(site,nd,'');if(dup)return {ok:false,error:D_DUP_MSG+' ('+dup.id+').',field:inputs.number&&inputs.number.el}}   // T007 (Q1): 서버와 같은 규칙 · 문구 (공종 · 번호 · Rev · 접수일, 단계 무시, 번호 빈 값 · Rev '미확인' 제외)
    // T010: 파일 업로드 없는 저장은 먼저 보여 주기 + 0.8초 모으기 (d_save / d_save_many). 파일 첨부 동반 시 업로드 대기 유지
    if(!file){
      const t0=performance.now(),srvBase=rec&&dIsOptSaving(rec.id)?dOptServerBase(rec.id):null;
      const myMine=srvBase?(()=>{const o={},bd=srvBase.data||{};Object.keys(inputs).forEach(k=>{const x=inputs[k];if(!x.edit||!x.get)return;const v=x.get();let bv=bd[k];if(P.external&&D_EXT_PERSON.indexOf(k)>=0)bv=dExtMaskName(bv);if(P.external&&k==='commentKo')bv=dExtMaskKo(bv);if(P.external&&kind==='overview'&&k==='notes')bv=dExtMaskOvrNote(bv);if(normF(k,v)!==normF(k,bv))o[k]=v});return o})():mine();
      const myCopy=mineText(myMine),isNew=!rec&&kind!=='project';
      const optId=rec?rec.id:(kind==='project'?site:'~opt_'+(++D_OPT_SEQ));
      const retryBase={updated:rec?String(rec.updated||''):'',record:rec?dRecBody(rec,rec.id,site,kind,nd):{id:kind==='project'?site:'',project:site,kind:kind,data:nd}};
      let prevOv=null;
      if(kind==='drawing'&&!rec){const pk=dDrawKey(site,nd);if(pk){const pg=dFinalSet(site,'').groups.find(g=>g.key===pk);if(pg&&pg.override)prevOv=pg.override}}
      const buildOkMsg=saved=>{
        const sup=kind==='drawing'&&!rec&&nd.supersedes&&dRec(nd.supersedes);
        const ni=kind==='drawing'&&!rec?dDrawInfo(saved):null,delNew=!!(ni&&ni.st==='deleted'),reverted=!!(ni&&ni.st==='final'&&prevOv&&!ni.g.override),kept=ni&&ni.st==='past'&&ni.g.override&&ni.g.override!==saved,late=ni&&ni.st==='past'&&!kept;
        const wt=kind==='drawing'&&!rec&&dWaiting(saved.data);
        const prevFin=sup&&dWaiting(sup.data)&&ni&&ni.seq>1?ni.g.list[ni.seq-2]:null;
        const supTxt=sup?(dWaiting(sup.data)?' 직전 차수 ('+dDrawText(sup)+') 는 아직 접수 확인 대기 상태입니다.'+(prevFin&&(dDrawInfo(prevFin)||{}).st==='past'?' 직전 확정 차수 ('+dDrawText(prevFin)+') 는 이제 지난 도면입니다.':''):' 직전 차수 ('+dDrawText(sup)+') 는 이제 지난 도면입니다.'):'';
        return D_KIND_NAME[kind]+' "'+dRecName(kind,nd)+'"을(를) 저장했습니다.'+(wt?' 접수 확인 대기로 등록했습니다. 설계파트가 확인하면 최종본 판정에 들어갑니다.':delNew?(prevOv?' 이 차수가 삭제됨으로 등록되어 이전 직접 지정 ('+dDrawText(prevOv)+') 이 무효화되었고, 이 도면번호는 최종 세트에서 빠졌습니다.':' 이 차수가 삭제됨으로 등록되어 이 도면번호는 최종 세트에서 빠졌습니다.'):reverted?' 이전 직접 지정 ('+dDrawText(prevOv)+') 은 자동 판정으로 돌아갔고, 이 차수가 최종본입니다.':kept?' 직접 바꾼 최종본이 유지됩니다. 새 차수를 최종본으로 하려면 [최종본 직접 바꾸기] 를 쓰세요.':late?((prevOv&&!ni.g.override?' 이전 직접 지정 ('+dDrawText(prevOv)+') 은 자동 판정으로 돌아갔고,':'')+(ni.g.deleted?' 이 도면번호는 '+ni.g.seq+'차에서 삭제됨으로 등록되어 최종 세트에서 빠졌습니다. 이 차수는 지난 도면입니다.':' 접수일이 더 늦은 최종본 ('+ni.g.seq+'차) 이 있어 이 차수는 지난 도면입니다.')):supTxt);
      };
      const onBaseAdvance=(newUpd,newRec)=>{retryBase.updated=String(newUpd||'');if(newRec)retryBase.record=newRec};
      const doRetry=()=>{
        topBandHide();
        const cur2=rec?dRec(rec.id):null;
        if(rec&&(!cur2||String(cur2.updated||'')!==retryBase.updated)){
          const se=new Error('그사이 다른 사람이 이 기록을 고쳤거나 지웠습니다. 새로 고침 뒤 다시 저장해 주세요.');
          se.code='STALE';se.resp={code:'STALE',by:(cur2&&cur2.data&&cur2.data.updatedBy)||'',at:(cur2&&cur2.updated)||''};
          const sk=dStaleKey(retryBase.record);if(sk&&retryBase.updated)D_STALE[sk]={message:se.message,code:se.code,resp:se.resp};
          onFail(se);return;
        }
        if(isNew&&kind==='drawing'&&retryBase.record&&retryBase.record.data&&typeof retryBase.record.data.supersedes==='string'&&retryBase.record.data.supersedes.indexOf('~opt_')===0){
          const mp=D_OPT_ID_MAP[retryBase.record.data.supersedes];
          if(mp&&dRec(mp))retryBase.record.data.supersedes=mp;else delete retryBase.record.data.supersedes;
        }
        if(dOptEnqueue({id:optId,isNew:isNew,site:site,kind:kind,record:retryBase.record,prevRec:cur2||rec,copyText:myCopy,onBaseAdvance:onBaseAdvance,onCommit:buildOkMsg,onRollback:onFail})){renderDesign();setSave(D_KIND_NAME[kind]+' "'+dRecName(kind,nd)+'" 다시 저장 중')}
      };
      const onFail=e=>{
        if(isStale(e)){
          const sm=staleMsg(e),oldRec=rec;
          topBand(sm,[
            {text:'새로 고침 후 내 입력 채우기',cls:'primary',onClick:async()=>{
              if(!await dReload())return;topBandHide();renderDesign();
              const nr=oldRec?dRec(oldRec.id):(kind==='project'?dRec(site):null);
              if(oldRec&&!nr){const dm='다른 사람이 이 기록을 지웠습니다. [내 입력 복사] 로 내 입력을 옮겨 두세요.';topBand(dm,[{text:'내 입력 복사',onClick:()=>copyText(myCopy,'내 입력을 복사했습니다.')}],[myCopy],'design');setSave(dm,true);return}
              if(!nr){dForm(kind,null,site,nd);return}
              const skip=['createdBy','updatedBy','intakeBy','intakeAt'],od=oldRec?oldRec.data:{};
              const theirs=Object.keys(Object.assign({},od,nr.data)).filter(k=>skip.indexOf(k)<0&&JSON.stringify(od[k])!==JSON.stringify(nr.data[k]));
              dForm(kind,nr,site,null,{refill:myMine,theirs:theirs,copy:myCopy});
            }},
            {text:'내 입력 복사',onClick:()=>copyText(myCopy,'내 입력을 복사했습니다.')}
          ],myCopy.split('\n'),'design');
          setSave(sm,true);
          return;
        }
        const em=D_KIND_NAME[kind]+' 저장에 실패해 되돌렸습니다: '+dErrMsg(e);
        topBand(em,[
          {text:'내 입력 다시 열기',cls:'primary',onClick:()=>{topBandHide();const nr=rec?dRec(rec.id):null;if(isNew){const rd=Object.assign({},nd);if(typeof rd.supersedes==='string'&&rd.supersedes.indexOf('~opt_')===0)delete rd.supersedes;dForm(kind,null,site,rd)}else dForm(kind,nr||rec,site,null,{refill:myMine,copy:myCopy})}},
          {text:'다시 시도',onClick:doRetry},
          {text:'내 입력 복사',onClick:()=>copyText(myCopy,'내 입력을 복사했습니다.')}
        ],myCopy.split('\n'),'design');
        setSave(em,true);
      };
      const okQ=dOptEnqueue({
        id:optId,isNew:isNew,site:site,kind:kind,record:retryBase.record,prevRec:rec,copyText:myCopy,onBaseAdvance:onBaseAdvance,
        onStaleBlocked:e=>{stale={e:e,mine:myMine};staleShow()},
        onCommit:buildOkMsg,
        onRollback:onFail
      });
      if(!okQ)return {ok:false,error:''};
      if(live())ctl.close(true);
      renderDesign();
      const uiMs=Math.round(performance.now()-t0);const qi=D_SAVE_Q.find(q=>q.id===optId);if(qi)qi.uiMs=uiMs;
      setSave(D_KIND_NAME[kind]+' "'+dRecName(kind,nd)+'" 저장 중');
      return true;
    }
    const tUp=performance.now(),myGen=typeof BRD_SESSION_GEN==='number'?BRD_SESSION_GEN:0;
    try{
      if(file){dCheckFile(file);
        if(rec&&typeof CACHE_STATE!=='undefined'&&CACHE_STATE.dsStale){
          if(live())ctl.setStatus('최신 판을 확인하는 중');
          if(CACHE_STATE.bootPromise){try{await CACHE_STATE.bootPromise}catch(e){}}
          if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return {ok:false,error:''};
          if(CACHE_STATE.dsStale){const pay=(typeof SRV_T162!=='undefined'&&SRV_T162&&DS.since)?{since:DS.since}:{};const dd=await api('d_data',pay,{flow:'보관본 판 확인'});if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return {ok:false,error:''};CACHE_STATE.dsStale=false;if(typeof setSyncInd==='function'&&!CACHE_STATE.pmStale)setSyncInd(false);dApplyDeltaOrFull(dd,{fromCache:true,keepOpt:true})}
          const latest=dRec(rec.id);
          if(!latest||String(latest.updated||'')!==String(rec.updated||'')){
            const se=new Error('보관된 지난 화면이 낡았습니다. 다른 사람이 먼저 고쳤습니다. 새로 고침 뒤 다시 저장해 주세요.');se.code='STALE';se.resp={code:'STALE',by:(latest&&latest.data&&latest.data.updatedBy)||'',at:(latest&&latest.updated)||''};
            stale={e:se,mine:mine()};staleShow();return {ok:false,error:''};
          }
        }
        const up=upDone&&upDone.f===file?upDone.up:await dUpload(site,file,(p,m)=>{if(live())ctl.setStatus('올리는 중 '+Math.round(p*100)+'%'+(m==='중계'?' (중계)':''))});
        if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return {ok:false,error:''};
        upDone={f:file,up:up};
        Object.assign(nd,{fileKey:up.fileKey,fileName:up.fileName,size:up.size,fileType:up.fileType})}
      if(file&&live())ctl.setStatus('저장 중...');   // T009 (C-02): 파일 올리기가 끝나면 기록 저장을 기다리는 동안 "올리는 중 100%" 대신 "저장 중"
      let r;try{r=await dApiSave('d_save',{record:rec?dRecBody(rec,rec.id,site,kind,nd):{id:kind==='project'?site:'',project:site,kind:kind,data:nd}},{flow:'응답 대기 작업 (파일 등록)'})}   // T007: 기존 기록은 열 때의 updated 를 baseUpdated 로
      catch(e){if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))||e._aborted))return {ok:false,error:''};if(!isStale(e))throw e;stale={e:e,mine:mine()};staleShow();return {ok:false,error:''}}
      if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))||!Array.isArray(DS.recs)))return {ok:false,error:''};
      let prevOv=null;
      if(kind==='drawing'&&!rec){const pk=dDrawKey(site,r.record.data);if(pk){const pg=dFinalSet(site,'').groups.find(g=>g.key===pk);if(pg&&pg.override)prevOv=pg.override}}
      const i=DS.recs.findIndex(x=>x.id===r.record.id);if(i>=0)DS.recs[i]=r.record;else DS.recs.push(r.record);
      if(typeof brdCacheSaveDs==='function')brdCacheSaveDs();
      if(typeof perfFlow==='function'){const ms=Math.round(performance.now()-tUp);perfFlow('응답 대기 작업 (파일 등록)',1,ms,ms,r.record.id,ms)}
      if(live())ctl.close(true);   // 이 창이 아직 같은 창일 때만 닫는다 (F02)
      dFinalReset();const sup=kind==='drawing'&&!rec&&nd.supersedes&&dRec(nd.supersedes);
      // T005 fix1 (V1R1-02): 안내는 새 기록의 실제 최종 여부 (dFinalSet) 로. 직접 바꾼 최종본이 있으면 새 차수는 최종이 아니므로 그 사실을 알린다
      // fix2 (V1R2-03): 새 기록이 지난 도면이면 (접수일이 더 늦은 최종본) 그 사실을, 직전 차수 문구는 새 기록이 지난 도면이 아닐 때만
      // fix3 (V1R3-01): 묶음의 가장 늦은 차수가 삭제됨이면 (최종 세트에서 빠짐) "최종본" 이라 부르지 않고 dPastBand 와 같은 말로. kept 분기는 V1R1-07 결정 대기라 그대로
      const ni=kind==='drawing'&&!rec?dDrawInfo(r.record):null,delNew=!!(ni&&ni.st==='deleted'),reverted=!!(ni&&ni.st==='final'&&prevOv&&!ni.g.override),kept=ni&&ni.st==='past'&&ni.g.override&&ni.g.override!==r.record,late=ni&&ni.st==='past'&&!kept;
      const wt=kind==='drawing'&&!rec&&dWaiting(r.record.data);   // T007 fix2 (V1R2-10): 확인 대기로 등록되면 최종본 판정 전이다
      const prevFin=sup&&dWaiting(sup.data)&&ni&&ni.seq>1?ni.g.list[ni.seq-2]:null;   // T007 fix4 (V1R4-13): 직전 차수가 확인 대기이면 지난 도면이라 부르지 않고 실제 상태 안내
      const supTxt=sup?(dWaiting(sup.data)?' 직전 차수 ('+dDrawText(sup)+') 는 아직 접수 확인 대기 상태입니다.'+(prevFin&&(dDrawInfo(prevFin)||{}).st==='past'?' 직전 확정 차수 ('+dDrawText(prevFin)+') 는 이제 지난 도면입니다.':''):' 직전 차수 ('+dDrawText(sup)+') 는 이제 지난 도면입니다.'):'';
      setSave(D_KIND_NAME[kind]+' "'+dRecName(kind,nd)+'"을(를) 저장했습니다.'+(wt?' 접수 확인 대기로 등록했습니다. 설계파트가 확인하면 최종본 판정에 들어갑니다.':delNew?(prevOv?' 이 차수가 삭제됨으로 등록되어 이전 직접 지정 ('+dDrawText(prevOv)+') 이 무효화되었고, 이 도면번호는 최종 세트에서 빠졌습니다.':' 이 차수가 삭제됨으로 등록되어 이 도면번호는 최종 세트에서 빠졌습니다.'):reverted?' 이전 직접 지정 ('+dDrawText(prevOv)+') 은 자동 판정으로 돌아갔고, 이 차수가 최종본입니다.':kept?' 직접 바꾼 최종본이 유지됩니다. 새 차수를 최종본으로 하려면 [최종본 직접 바꾸기] 를 쓰세요.':late?((prevOv&&!ni.g.override?' 이전 직접 지정 ('+dDrawText(prevOv)+') 은 자동 판정으로 돌아갔고,':'')+(ni.g.deleted?' 이 도면번호는 '+ni.g.seq+'차에서 삭제됨으로 등록되어 최종 세트에서 빠졌습니다. 이 차수는 지난 도면입니다.':' 접수일이 더 늦은 최종본 ('+ni.g.seq+'차) 이 있어 이 차수는 지난 도면입니다.')):supTxt));renderDesign();return true}
    finally{if(live()&&ctl._st.textContent.indexOf('올리는 중')===0)ctl.setStatus('저장 중...')}
  }
  /** T007 (Q2) · T013(K07): 등록된 도면의 좁은 수정. 받은 기록 그대로에 고친 칸만 바꿔 보낸다 (서버는 좁은 칸 밖이 바뀌면 거절). 바뀐 칸마다 서버가 이력 '도면 수정 : <칸>' */
  async function saveNarrow(){
    const nd=Object.assign({},rec.data),ch=[];
    Object.keys(inputs).forEach(k=>{const x=inputs[k];if(!x.edit||!x.get)return;const v=x.get();if(normF(k,v)===normF(k,rec.data[k]))return;if(k==='siteIssued')nd.siteIssued=v==='예'?'예':'';else if(v===''||v==null)delete nd[k];else nd[k]=v;ch.push(k)});
    if(inputs.docClass&&inputs.docClass.edit&&norm(nd.docClass)!==norm(rec.data.docClass)&&nd.docClass!==D_DC_SPECIAL&&'specialType' in nd){delete nd.specialType;if(ch.indexOf('specialType')<0)ch.push('specialType')}
    if(!ch.length){if(live())ctl.close(true);setSave('바뀐 칸이 없어 저장하지 않았습니다.');return true}
    if(nd.intake===D_INTAKE_OK&&dWaiting(rec.data)&&!nd.docClass)return {ok:false,error:'접수 확인 : 도서 구분을 골라 주세요.',field:inputs.docClass&&inputs.docClass.el};
    if(ch.indexOf('number')>=0){const no=String(nd.number||'').trim();
      if(no.length>200)return {ok:false,error:'도면번호는 200자까지 입력할 수 있습니다.',field:inputs.number.el};
      const dup=dDupFind(site,nd,rec.id);if(dup)return {ok:false,error:D_DUP_MSG+' ('+dup.id+').',field:inputs.number.el}}
    const t0=performance.now(),srvBase=rec&&dIsOptSaving(rec.id)?dOptServerBase(rec.id):null;
    const myMine=srvBase?(()=>{const o={},bd=srvBase.data||{};Object.keys(inputs).forEach(k=>{const x=inputs[k];if(!x.edit||!x.get)return;const v=x.get();if(normF(k,v)!==normF(k,bd[k]))o[k]=v});return o})():mine();
    const myCopy=mineText(myMine),oldRec=srvBase||rec;
    const onFail=e=>{
      if(isStale(e)){
        const sm=staleMsg(e);
        topBand(sm,[
          {text:'새로 고침 후 내 입력 채우기',cls:'primary',onClick:async()=>{
            if(!await dReload())return;topBandHide();renderDesign();
            const nr=dRec(oldRec.id);
            if(!nr){const dm='다른 사람이 이 도면을 지웠습니다. [내 입력 복사] 로 내 입력을 옮겨 두세요.';topBand(dm,[{text:'내 입력 복사',onClick:()=>copyText(myCopy,'내 입력을 복사했습니다.')}],[myCopy],'design');setSave(dm,true);return}
            const skip=['createdBy','updatedBy','intakeBy','intakeAt'],od=oldRec.data||{};
            const theirs=Object.keys(Object.assign({},od,nr.data)).filter(k=>skip.indexOf(k)<0&&JSON.stringify(od[k])!==JSON.stringify(nr.data[k]));
            dForm('drawing',nr,site,null,{refill:myMine,theirs:theirs,copy:myCopy});
          }},
          {text:'내 입력 복사',onClick:()=>copyText(myCopy,'내 입력을 복사했습니다.')}
        ],myCopy.split('\n'),'design');
        setSave(sm,true);return;
      }
      const em='도면 수정을 저장하지 못해 되돌렸습니다: '+dErrMsg(e);
      topBand(em,[
        {text:'내 입력 다시 열기',cls:'primary',onClick:()=>{topBandHide();dForm('drawing',dRec(oldRec.id)||oldRec,site,null,{refill:myMine,copy:myCopy})}},
        {text:'내 입력 복사',onClick:()=>copyText(myCopy,'내 입력을 복사했습니다.')}
      ],myCopy.split('\n'),'design');
      setSave(em,true);
    };
    const okQ=dOptEnqueue({
      id:rec.id,isNew:false,site:site,kind:'drawing',record:dRecBody(rec,rec.id,site,'drawing',nd),prevRec:rec,copyText:myCopy,
      onStaleBlocked:e=>{stale={e:e,mine:myMine};staleShow()},
      onCommit:()=>{if(ch.indexOf('number')>=0){delete D_NUM_PEND[rec.id];const sb=$('staleband');if(sb&&!sb.hidden&&(sb.dataset.numpend===rec.id||sb.dataset.numfilled===rec.id))topBandHide()}
        return '도면 "'+(rec.data.title||rec.id)+'" 의 '+ch.map(lb).join(', ')+' 을(를) 고쳤습니다. 바뀐 칸은 이력에 남습니다.'},
      onRollback:onFail
    });
    if(!okQ)return {ok:false,error:''};
    if(ch.indexOf('number')>=0){delete D_NUM_PEND[rec.id];const sb=$('staleband');if(sb&&!sb.hidden&&(sb.dataset.numpend===rec.id||sb.dataset.numfilled===rec.id))topBandHide()}
    if(live())ctl.close(true);
    renderDesign();
    const uiMs=Math.round(performance.now()-t0);const qi=D_SAVE_Q.find(q=>q.id===rec.id);if(qi)qi.uiMs=uiMs;
    setSave('도면 "'+(rec.data.title||rec.id)+'" 수정 저장 중');return true}
  draw();
}
/** T006 DM-05: 업체 고르기 목록 = 현장의 분야별 설계사 (DM-03) + 기존 설계사 칸 */
function dVendors(site){const pj=dRec(site),d=pj?pj.data:{};const out=[];dDesigners(d).forEach(x=>{const f=String(x.firm||'').trim();if(f)out.push(f)});
  String(d.designer||'').split(/[,·/]/).map(x=>x.trim()).filter(Boolean).forEach(x=>out.push(x));return [...new Set(out)]}
/** T006 DM-03: 분야별 설계사 입력 (줄마다 분야 · 설계사 · 범위 + [빼기], [+ 분야 추가]). 새 줄 기본 제안값 = 외부환경 · PAX (외부환경 줄이 없을 때만, 고칠 수 있음) */
function dDsgEdit(v,gen){
  const w=el('div','ddsg'),rows=el('div','ddsgrows'),dl=el('datalist');dl.id='ddsgf-'+gen;D_DSG_FIELDS.forEach(f=>{const o=el('option');o.value=f;dl.append(o)});
  const vals=()=>[...rows.children].map(r=>{const o={};r.querySelectorAll('input').forEach(i=>{o[i.dataset.f]=i.value.trim()});return o});
  const addRow=x=>{const r=el('div','ddsgrow');const mk=(k,ph)=>{const i=el('input');i.type='text';i.value=x&&x[k]?String(x[k]):'';i.placeholder=ph;i.dataset.f=k;i.setAttribute('aria-label',ph);return i};
    const f=mk('field','분야 (예: 외부환경)');f.setAttribute('list',dl.id);
    r.append(f,mk('firm','설계사 (예: PAX)'),mk('scope','범위 (선택)'),dBtn('빼기','icon',()=>{r.remove()},'이 줄 빼기'));rows.append(r);return r};
  (Array.isArray(v)?v:[]).forEach(x=>{if(x&&typeof x==='object')addRow(x)});
  const add=dBtn('+ 분야 추가','',()=>{const has=vals().some(o=>o.field===D_DSG_SUGGEST.field);const r=addRow(has?null:D_DSG_SUGGEST);const i=r.querySelector('input');if(i)i.focus()},'새 줄의 기본 제안값 : 외부환경 = PAX');add.classList.add('ddsgadd');
  w.append(rows,add,dl);
  w._get=()=>vals().filter(o=>o.field||o.firm||o.scope).map(o=>{const z={field:o.field,firm:o.firm};if(o.scope)z.scope=o.scope;return z});
  w._raw=()=>JSON.stringify(vals());w._first=()=>rows.querySelector('input')||add;
  w._set=nv=>{rows.replaceChildren();(Array.isArray(nv)?nv:[]).forEach(x=>{if(x&&typeof x==='object')addRow(x)})};   // T007 fix4 (V1R4-12)
  w._blank=()=>{const r=[...rows.children].find(r=>{const o={};r.querySelectorAll('input').forEach(i=>{o[i.dataset.f]=i.value.trim()});return (o.field||o.scope)&&!o.firm});return r?r.querySelector('input[data-f="firm"]'):null};   // T006 fix (V1R2-03): 설계사가 빈 첫 줄의 설계사 칸
  return w}
function dHist(box,ev){
  box.innerHTML='';
  const ext=!!dP().external,lab=k=>{const x=dSpecRaw('drawing').find(sp=>sp.k===k);return k==='intake'?'접수 확인':k==='finalOverride'?'최종본':x?x.l:k};
  const list=ext?(ev||[]).filter(e=>{const m=/^도면 수정 : ([A-Za-z0-9_]+)/.exec(String(e&&e.action||''));return !(m&&D_EXT_HIDE_KEYS.indexOf(m[1])>=0)}):(ev||[]);
  if(!list.length){box.textContent='이력이 없습니다.';return}
  box.append(el('h3','','변경 이력'));
  const vt=(v,k)=>{if(ext&&k&&D_EXT_PERSON.indexOf(k)>=0){const mv=dExtMaskName(v);return mv||'(빈 값)'}
    return v==null||v===''?'(빈 값)':typeof v==='object'?(v.reason&&!ext?'사유 '+v.reason:v.at?dTime(v.at):'지정'):String(v)};
  list.slice(0,30).forEach(e=>{const r=el('div','dhrow');let ch='';const act=String(e.action||'');
    const nm=act.replace(/^도면 수정 : (\S+)/,(m,k)=>'도면 수정 : '+lab(k));   // T007 · T013(K07): '도면 수정 : <칸>' 은 칸 이름표로
    try{const b=e.before?JSON.parse(e.before):{},a=JSON.parse(e.after);
      const ks=Object.keys(Object.assign({},b,a)).filter(k=>(!ext||D_EXT_HIDE_KEYS.indexOf(k)<0)&&JSON.stringify(b[k])!==JSON.stringify(a[k]));
      if(/^수정/.test(act))ch=ks.slice(0,6).join(', ')+(ks.length>6?' 외':'');   // T007 (V1R1-01): '수정 (판 검사 없음)' 도 바뀐 칸 요약
      else if(/^최종본 해제/.test(act)){const ur=!ext&&a&&typeof a.unoverrideReason==='string'&&a.unoverrideReason.trim()?a.unoverrideReason.trim():'';ch=vt(b.finalOverride,'finalOverride')+' → (해제)'+(ur?' · 사유 '+ur:'')}
      else if(/^(도면 수정 : |최종본 |접수 확인)/.test(act)&&ks.length===1)ch=vt(b[ks[0]],ks[0])+' → '+vt(a[ks[0]],ks[0]);   // 좁은 수정 : 칸 하나의 앞 → 뒤
    }catch(x){}
    r.append(el('b','',esc(nm)),el('span','',esc(ext?dExtMaskActor(e.actor):e.actor)),el('span','note',esc(String(e.at).replace('T',' ').slice(0,16))),el('small','note',esc(ch)));box.append(r)});   // T013(K04): 외부 화면은 본인만 이름, 나머지는 '사내'
}

/* ---------- 탭 ---------- */
/* T016 : [프로젝트] 탭 · 제목 (h1) = 전체 현황. 일정표에서는 위치 바 [전체 현황] (#homebtn) 과 같은 showHome (같은 뒤로 가기 기록 · 미저장 규칙), 외부 · 열쇠 없음 · 사업 없음 · 이미 전체 현황이면 아무 일 없음 */
function homeGoOk(){if(EXTERNAL||document.body.classList.contains('ext'))return false;if(view==='design'||view==='lessons')return true;return view==='board'&&(typeof hasAuth==='function'?hasAuth():(typeof KEY!=='undefined'&&!!KEY))&&!!project}
function goHomeTab(){if(!homeGoOk())return;const fromBoard=view==='board';showHome();if(!fromBoard&&typeof syncBoardSince==='function')syncBoardSince('탭 이동')}
function updHomeGo(){const ok=homeGoOk(),t=$('tabPM'),h=document.querySelector('.bar1 h1'),g=h&&(h.querySelector('.h1go')||h);
  if(t){t.classList.toggle('homego',ok);if(ok)t.title='전체 현황으로 이동';else t.removeAttribute('title')}
  if(h){h.classList.toggle('homego',ok);if(ok){g.title='전체 현황으로 이동';g.tabIndex=0;if(g!==h)g.setAttribute('role','button')}else{g.removeAttribute('title');g.removeAttribute('tabindex');g.removeAttribute('role')}}}   // T016 r2 (V1R2-05): h1 은 제목 (1단계) 그대로, 안쪽 글자 (.h1go) 만 누를 수 있을 때 단추 역할 · 초점 · 안내 (title)
$('tabPM').onclick=goHomeTab;
(()=>{const h=document.querySelector('.bar1 h1');if(!h)return;h.addEventListener('click',goHomeTab);h.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&homeGoOk()){e.preventDefault();goHomeTab()}});updHomeGo()})();
$('tabDS').onclick=()=>{if(view!=='design'||D_ADMIN[DS.page])showDesign()};   // T001-U13: 관리자 화면에서도 설계도서 탭이 동작
