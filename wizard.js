/* ===== AI 업무 마법사 =====
   목표 → 첫 제안은 절차서 틀(wf_seed)로 즉시 표시, 없으면 AI(wf_step) 제안 → 노드(+)로 다음 업무 이어 가기.
   여러 개를 고르면 가지가 갈라지고, 앞 업무가 여럿이면 합쳐진다. 마무리하면 일정표에 그룹으로 들어간다.
   index.html의 전역(T, ORDER, C, nextId, iso, day, PARTS, canPart, api, el, esc, changed …)을 쓴다. */
const WZ={nodes:[],seq:0,busy:false,advice:'',question:'',answer:'',cons:[],cost:0,calls:0,
  title:'',desc:'',req:'',titles:[],goal:'',start:'',part:'',owner:'',group:'',
  basis:[],fromSeed:false,busyKey:'',busySec:0,busyMode:'',busyAt:0,fail:null,runSeq:0,timings:[],timingOpen:false,history:[]};
let WZ_ED=null;   // T004 fix1: 지금 카드 안 편집의 done (없으면 null)
let WZ_TIMER=null;
const WZ_W=210,WZ_GX=26,WZ_GY=70;
const wzIsAdmin=()=>typeof PERMS!=='undefined'&&!!PERMS&&!!PERMS.all;

function wzStopTimer(){if(WZ_TIMER){clearInterval(WZ_TIMER);WZ_TIMER=null}}
function wzStartTimer(){
  wzStopTimer();
  const d=$('wz');
  if(!WZ.busy||!d||!d.open)return;
  WZ.busySec=Math.max(0,Math.floor((Date.now()-(WZ.busyAt||Date.now()))/1000));
  d.querySelectorAll('.wzsec').forEach(n=>{n.textContent='분석 중 '+WZ.busySec+'초'});
  WZ_TIMER=setInterval(()=>{
    const dlg=$('wz');
    if(!WZ.busy||!dlg||!dlg.open){wzStopTimer();return}
    WZ.busySec=Math.max(0,Math.floor((Date.now()-(WZ.busyAt||Date.now()))/1000));
    dlg.querySelectorAll('.wzsec').forEach(n=>{n.textContent='분석 중 '+WZ.busySec+'초'});
  },1000);
}

function openWizard(defaultPart){
  if(typeof EXTERNAL!=='undefined'&&EXTERNAL)return;
  if(defaultPart&&!WZ.nodes.length){WZ.part=String(defaultPart)}
  /* T004 · T008: 공통 창 틀 (uiWin).
     T004 fix2 (V1R2-02) · fix3 (V1R3-02): 고친 것 = 처음 화면 입력 (연 때 값과 다름), 또는 만들어 둔 노드 (일정표에 아직 안 넣음). 있으면 Esc · ✕ · 창 밖 누름에 띠.
     띠는 2단추 : [저장하고 닫기] (= 일정표에 넣기) 는 두지 않는다 (닫기 길에서 일정표에 업무가 들어가면 놀라움이 큼).
     노드는 닫아도 새로 고침 전까지 남으므로 노드 화면의 띠는 그 사실을 알리고 [닫기] 로 (버리지 않음). 처음 화면 글은 닫으면 사라지므로 [버리고 닫기] */
  uiWin({id:'wz',title:'✦ AI 업무 마법사',cls:'uiw-wz',isDirty:wzDirty,noSaveClose:true,saveText:'일정표에 넣기',onSave:null,
    onClose:wzStopTimer,
    dirtyMsg:()=>WZ.nodes.length?'일정표에 아직 넣지 않았습니다. 만든 노드는 새로 고침 전까지 남습니다.':'적은 내용이 있습니다. 닫으면 지워집니다.',
    discardText:()=>WZ.nodes.length?'닫기':'버리고 닫기',
    status:'목표를 적고 시작하면, 노드의 + 로 다음 업무를 제안받아 고르면서 이어 갑니다'});
  wzRender();
}
/* T004 fix2 (V1R2-02): 마법사 고친 것 = 만든 노드, 또는 처음 화면 입력.
   T004 fix3 (V1R3-02): 처음 화면은 파트 · 시작일 · 담당 · 업무 설명 등 모든 입력을 그린 때 값 (기본값 포함, WZ_SNAP) 과 비교 */
let WZ_SNAP=null;
function wzDirty(){if(WZ.nodes.length)return true;const f=$('wz')&&$('wz').querySelector('.wzsetup');return !!(f&&WZ_SNAP!=null&&uiSnap(f)!==WZ_SNAP)}
function wzReset(){
  wzStopTimer();
  const nextSeq=(WZ.runSeq||0)+1;
  Object.assign(WZ,{nodes:[],seq:0,busy:false,advice:'',question:'',answer:'',cons:[],cost:0,calls:0,
    title:'',desc:'',req:'',titles:[],goal:'',start:'',part:'',owner:'',group:'',
    basis:[],fromSeed:false,busyKey:'',busySec:0,busyMode:'',busyAt:0,fail:null,runSeq:nextSeq,timings:[],timingOpen:false,history:[]});
}
function wzPushHist(){
  const snap={
    nodes:WZ.nodes.map(n=>Object.assign({},n,{after:(n.after||[]).slice()})),
    seq:WZ.seq,advice:WZ.advice,question:WZ.question,answer:WZ.answer,
    cons:WZ.cons.map(c=>Object.assign({},c)),
    basis:WZ.basis.map(b=>b?Object.assign({},b):b),
    fromSeed:WZ.fromSeed,title:WZ.title,group:WZ.group,titles:(WZ.titles||[]).slice()
  };
  WZ.history=WZ.history||[];
  WZ.history.push(snap);
  if(WZ.history.length>30)WZ.history.shift();
}
function wzUndo(){
  if(WZ.busy||!WZ.history||!WZ.history.length)return;
  const s=WZ.history.pop();
  Object.assign(WZ,{nodes:s.nodes,seq:s.seq,advice:s.advice,question:s.question,answer:s.answer,
    cons:s.cons,basis:s.basis,fromSeed:s.fromSeed,title:s.title,group:s.group,titles:s.titles,fail:null});
  wzRender();
}
function wzBackToSetup(){
  const go=()=>{
    wzStopTimer();
    const nextSeq=(WZ.runSeq||0)+1;
    Object.assign(WZ,{nodes:[],seq:0,busy:false,advice:'',question:'',answer:'',cons:[],
      titles:[],basis:[],fromSeed:false,busyKey:'',busySec:0,busyMode:'',busyAt:0,fail:null,runSeq:nextSeq,history:[]});
    wzRender();
  };
  if(WZ.nodes.length>1){
    uiAsk('만든 노드를 비우고 처음 입력 화면으로 돌아갈까요? 입력한 업무명 · 설명 · 요구사항은 그대로 남습니다.',{ok:'입력 고치기'}).then(ok=>{if(ok)go()});
  }else go();
}
function wzNoteText(){
  const d=String(WZ.desc||'').trim(),q=String(WZ.req||'').trim();
  if(d&&q)return d+'\n[요구사항 · 제약] '+q;
  if(d)return d;
  if(q)return '[요구사항 · 제약] '+q;
  return '';
}
function wzCut(s,max){
  const t=String(s==null?'':s);
  if(t.length<=max)return t;
  const c=t.charCodeAt(max-1);
  return t.slice(0,c>=0xD800&&c<=0xDBFF?max-1:max);
}
function wzCleanTitles(arr){
  if(!Array.isArray(arr))return [];
  const out=[],seen=new Set();
  for(let i=0;i<arr.length&&out.length<3;i++){
    const x=arr[i];
    if(typeof x!=='string'&&(typeof x!=='number'||!Number.isFinite(x)))continue;
    const v=wzCut(String(x).replace(/\s+/g,' ').trim(),60).trim();
    if(!v||seen.has(v))continue;
    seen.add(v);out.push(v);
  }
  return out;
}
function wzRootTitle(){
  const t=String(WZ.title||'').trim()||String(WZ.group||'').trim();
  if(t)return t;
  if(WZ.busy)return '업무명 추천 중';
  return Array.isArray(WZ.titles)&&WZ.titles.length?'후보에서 고르세요':'새 업무';
}
function wzSyncRoot(){
  const rn=WZ.nodes.find(x=>x.key==='root');
  if(!rn)return;
  const rt=wzRootTitle();
  rn.title=rt;
  const dlg=$('wz');
  if(!dlg)return;
  const rb=dlg.querySelector('.wznode.root b');
  if(rb){rb.textContent=rt;rb.title=rt}
  const rc=dlg.querySelector('.wznode.root');
  if(rc)rc.title=[rt,String(rn.detail||'').trim()].filter(Boolean).join('\n');
}

function wzExtractBasis(o,basis){
  const why=String((o&&o.why)||'');
  const m=/\(근거:\s*/.exec(why);
  if(m){
    const start=m.index+m[0].length;
    let depth=1,end=-1;
    for(let i=start;i<why.length;i++){
      const ch=why[i];
      if(ch==='(')depth++;
      else if(ch===')'){depth--;if(depth===0){end=i;break}}
    }
    if(end<0)end=why.lastIndexOf(')');
    if(end>start){const hit=why.slice(start,end).trim();if(hit)return hit}
  }
  if(Array.isArray(basis)&&basis.length){
    const b=basis.find(x=>x&&x.used)||basis[0];
    if(b)return [b.code,b.name,b.pages].filter(Boolean).join(' ');
  }
  return '';
}
const wzSafeMs=v=>{if(v==null||v===''||typeof v==='boolean')return null;const n=Number(v);return Number.isFinite(n)?Math.round(n):null};

/* ---------- 그리기 ---------- */
function wzRender(){
  WZ_ED=null;   // T004 fix1: 다시 그리면 열려 있던 카드 편집은 없어짐
  const ctl=$('wz')&&$('wz')._uiw;if(!ctl)return;const dlg=ctl.body;dlg.innerHTML='';ctl.hideBand();   // T004 fix4 (V1R4-01): 화면이 바뀌면 옛 닫기 띠 (글 · 단추) 를 지움
  ctl._x.title='닫기 (만든 내용은 새로 고침 전까지 남습니다)';
  const extras=[];
  if(WZ.nodes.length){
    const u=el('button','','↶ 되돌리기');u.type='button';u.disabled=WZ.busy||!(WZ.history&&WZ.history.length);u.title='마지막 노드 변경 되돌리기';u.onclick=wzUndo;
    const edIn=el('button','','입력 고치기');edIn.type='button';edIn.title='입력한 설명과 요구사항을 유지한 채 처음 입력 화면으로 돌아갑니다';edIn.onclick=wzBackToSetup;
    const r=el('button','','처음부터');r.type='button';r.onclick=()=>{uiAsk('지금까지 만든 노드와 입력 내용을 모두 지울까요?',{ok:'모두 지우기',danger:true}).then(ok=>{if(ok){wzReset();wzRender()}})};
    extras.push(u,edIn,r);
  }
  ctl.setExtra(extras);
  ctl.opt.onSave=WZ.nodes.length?wzHeadSave:null;ctl.refresh();   // T004 impl2: [일정표에 넣기] = 머리줄 저장 자리 (노드 화면에서만, Ctrl+S · Ctrl+Enter 도 같음)
  if(!WZ.nodes.length){wzStopTimer();return wzSetup(dlg)}
  const body=el('div','wzbody');const L=el('div','wzgraph'),R=el('div','wzside');body.append(L,R);dlg.append(body);
  if(WZ.busy)WZ.busySec=Math.max(0,Math.floor((Date.now()-(WZ.busyAt||Date.now()))/1000));
  wzGraph(L);wzSide(R);
  if(WZ.busy)wzStartTimer();else wzStopTimer();
}
function wzSetup(dlg){
  const f=el('div','wzsetup');
  const mk=(lab,node,wide,extra)=>{const l=el('label',wide?'wide':'');l.append(el('span','note',lab),node);if(extra)l.append(extra);f.append(l);return node};
  const ps=mk('파트',el('select'));PARTS.filter(canPart).forEach(p=>{const o=el('option');o.value=o.textContent=p;ps.append(o)});if(WZ.part)ps.value=WZ.part;
  const st=mk('시작일',el('input'));st.type='date';st.value=WZ.start||iso(C.next(TODAY));
  const ow=mk('담당',el('input'));ow.value=WZ.owner||PERMS.name||'';
  const tcnt=el('small','note wz-tcnt');
  const ti=mk('업무명 (짧게 · 20자 안내, 비워도 됨)',el('input','wz-title'),1,tcnt);
  ti.type='text';ti.maxLength=60;ti.value=WZ.title||'';
  ti.placeholder='예) K2CT1 변경계약 예산관리 (비우면 후보 3개를 제안합니다)';
  const updCnt=()=>{const n=ti.value.trim().length;
    tcnt.textContent=n===0?'0/20자 · 비우면 후보 3개를 제안합니다':n>20?n+'/20자 · 20자 안쪽이 보기 좋습니다':n+'/20자'};
  ti.oninput=updCnt;updCnt();
  const g=mk('업무 설명 (자연어로 편하게 적으세요)',el('textarea','wz-desc'),1);g.rows=4;g.value=WZ.desc||WZ.goal||'';
  g.placeholder='예) K2CT1 변경계약 예산관리. 발주처 설계변경분 반영해 변경실행예산 편성하고 발주처 승인까지. 인테리어 외주견적 포함.';
  const rq=mk('요구사항 · 제약 (선택 : 기한, 산출물, 관련 부서)',el('input','wz-req'),1);
  rq.type='text';rq.maxLength=1000;rq.value=WZ.req||'';
  rq.placeholder='예) 12월 말 발주처 보고, 외주견적서 포함, 도서관리 · 외주관리 협의';
  const go=el('button','primary','✦ 시작하기');go.type='button';
  const msg=el('div','why');msg.setAttribute('role','status');
  go.onclick=()=>{if(!ps.value){msg.textContent='편집할 수 있는 파트가 없습니다.';return}
    const tVal=ti.value.replace(/\s+/g,' ').trim(),dVal=g.value.trim(),rVal=rq.value.trim();
    if((tVal+dVal).length<5){msg.textContent='업무 설명을 조금 더 적어 주세요.';g.focus();return}
    if(isNaN(day(st.value))){msg.textContent='시작일을 고르세요.';st.focus();return}   // T002-B103
    Object.assign(WZ,{part:ps.value,start:st.value,owner:ow.value.trim(),title:tVal,desc:dVal,req:rVal,goal:tVal&&dVal?tVal+' : '+dVal:(dVal||tVal),group:tVal,titles:[],
      basis:[],fromSeed:false,fail:null,timings:[],timingOpen:false});
    WZ.nodes=[{key:'root',title:WZ.title||'업무명 정하는 중',detail:wzNoteText(),state:'root',after:[]}];wzRender();wzAsk('root')};
  const row=el('div','rowx');row.append(el('span','grow'),go);
  WZ_SNAP=uiSnap(f);   // T004 fix3 (V1R3-02): 그린 때 값 (기본값) = 안 고친 상태
  dlg.append(f,el('div','note','첫 제안은 절차서 틀로 바로 보여 드립니다. 맞는 틀이 없거나 이어서 제안받을 때 AI를 부릅니다 (약 10~30초, 약 2센트). 기존 일정표의 업무를 참고해 다른 파트와의 연결도 함께 제안합니다.'),msg,row);
  setTimeout(()=>g.focus(),50);
}
/* 노드 배치: 앞 업무 중 가장 깊은 것 + 1 층 (대기 빈 카드 3장 · 실패 카드 포함) */
function wzLayout(extra){
  const all=WZ.nodes.concat(extra||[]);
  const active=all.filter(n=>n.state!=='skip');
  const by={};active.forEach(n=>by[n.key]=n);const depth={};
  const dep=n=>{if(depth[n.key]!=null)return depth[n.key];depth[n.key]=0;const ps=(n.after||[]).map(k=>by[k]).filter(Boolean);
    depth[n.key]=n.key==='root'?0:(ps.length?Math.max(...ps.map(dep)):0)+1;return depth[n.key]};
  active.forEach(dep);
  const rows=[];active.forEach(n=>{(rows[depth[n.key]]=rows[depth[n.key]]||[]).push(n)});
  const maxN=Math.max(1,...rows.filter(Boolean).map(r=>r.length));const W=maxN*(WZ_W+WZ_GX);
  const pos={};let y=10;
  rows.forEach((r,ri)=>{if(!r)return;const off=(W-r.length*(WZ_W+WZ_GX))/2;let hMax=0;
    r.forEach((n,i)=>{
      let hh=n.state==='root'?64:n.state==='skel'?104:n.state==='fail'?120:n.state==='sugg'?104:96;
      const hasDet=!!String(n.detail||'').trim();
      if(n.state==='root'&&hasDet)hh+=34;
      if(n.state==='sugg'||n.state==='chosen'){
        if(hasDet)hh+=34;
        if(n.fromSeed)hh+=n.basisText?50:24;
        const ext=(n.after||[]).filter(k=>!by[k]&&T[k]);
        if(ext.length)hh+=18;
      }
      pos[n.key]={x:off+i*(WZ_W+WZ_GX)+WZ_GX/2,y:y,h:hh,row:ri};hMax=Math.max(hMax,hh)});
    y+=hMax+WZ_GY});
  return {pos:pos,rows:rows,all:all,W:W+20,H:y,by:by};
}
function wzGraph(box){
  const by0={};WZ.nodes.forEach(n=>{if(n.state!=='skip')by0[n.key]=n});
  const extra=[];
  if(WZ.busy){
    const pk=by0[WZ.busyKey]?WZ.busyKey:'root';
    for(let i=0;i<3;i++)extra.push({key:'__skel'+i,state:'skel',after:[pk],idx:i});
  }else if(WZ.fail&&(WZ.fail.key==='root'||by0[WZ.fail.key])){
    const pk=by0[WZ.fail.key]?WZ.fail.key:'root';
    extra.push({key:'__fail',state:'fail',after:[pk],msg:WZ.fail.msg});
  }
  const Lay=wzLayout(extra),wrap=el('div','wzcanvas');wrap.style.width=Lay.W+'px';wrap.style.height=Lay.H+'px';
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('width',Lay.W);svg.setAttribute('height',Lay.H);svg.classList.add('wzlines');
  wrap.append(svg);
  const cards={};
  Lay.all.forEach(n=>{const p=Lay.pos[n.key];if(!p)return;
    const c=n.state==='skel'?wzSkelCard(n):n.state==='fail'?wzFailCard(n):wzCard(n,Lay.by);
    c.style.left=p.x+'px';c.style.top=p.y+'px';c.style.width=WZ_W+'px';wrap.append(c);cards[n.key]=c});
  box.append(wrap);
  // 실제 카드 높이를 측정해 행 간 겹침을 0으로 보정하고 SVG 선을 정확한 위·아래 중앙에 연결
  let y=10;
  Lay.rows.forEach(r=>{if(!r)return;let hMax=0;
    r.forEach(n=>{const p=Lay.pos[n.key],c=cards[n.key];if(!p||!c)return;
      const ah=c.offsetHeight;if(ah>0)p.h=ah;p.y=y;c.style.top=y+'px';hMax=Math.max(hMax,p.h)});
    y+=hMax+WZ_GY});
  wrap.style.height=y+'px';svg.setAttribute('height',y);
  Lay.all.forEach(n=>{if(n.state==='skip'||!Lay.pos[n.key])return;(n.after||[]).forEach(k=>{const a=Lay.pos[k];if(!a)return;const b=Lay.pos[n.key];
    const x1=a.x+WZ_W/2,y1=a.y+a.h,x2=b.x+WZ_W/2,y2=b.y,my=(y1+y2)/2;
    const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d','M'+x1+' '+y1+' C'+x1+' '+my+','+x2+' '+my+','+x2+' '+(y2-4));
    p.setAttribute('class',n.state==='sugg'||n.state==='skel'||n.state==='fail'?'sugg':'');svg.append(p)})});
  if(WZ.busy){
    const b=el('div','wzbusy');b.setAttribute('role','status');
    const cancelBtn=el('button','icon','대기 취소');cancelBtn.type='button';
    cancelBtn.style.marginLeft='8px';cancelBtn.style.background='rgba(255,255,255,.18)';cancelBtn.style.color='#fff';cancelBtn.style.borderColor='rgba(255,255,255,.45)';
    cancelBtn.title='화면 대기만 취소합니다. 이미 서버로 보낸 AI 요청 비용은 청구될 수 있습니다.';
    cancelBtn.onclick=()=>{WZ.runSeq=(WZ.runSeq||0)+1;WZ.busy=false;wzStopTimer();WZ.advice='대기를 취소했습니다. 다시 제안받으려면 노드의 + 를 누르세요.';wzRender()};
    b.append(document.createTextNode('✦ '),el('span','wzsec','분석 중 '+WZ.busySec+'초'),cancelBtn);
    box.append(b);
  }
}
function wzSkelCard(n){
  const c=el('div','wznode wzskel');c.setAttribute('aria-hidden',n.idx===0?'false':'true');
  c.append(el('div','wzsk wzsk-t'),el('div','wzsk wzsk-m'),el('div','wzsk wzsk-b'));
  if(n.idx===0)c.append(el('small','wzsec','분석 중 '+WZ.busySec+'초'));
  return c;
}
function wzFailCard(n){
  const c=el('div','wznode wzfail');c.setAttribute('role','alert');
  c.append(el('b','','제안을 받지 못했습니다'),el('small','why',esc(n.msg||'요청이 실패했습니다.')));
  const r=el('div','wzact');
  const retry=el('button','primary','다시');retry.type='button';
  retry.onclick=()=>{if(WZ.fail)wzAsk(WZ.fail.key,WZ.fail.forceAi)};
  r.append(retry);c.append(r);
  return c;
}
function wzSkipNode(n){
  if(!n||n.state==='skip')return;
  const skipped=new Set([n.key]);
  n.state='skip';
  if(WZ.fail&&WZ.fail.key===n.key)WZ.fail=null;
  const by={};WZ.nodes.forEach(x=>{by[x.key]=x});
  let more=true;
  while(more){
    more=false;
    WZ.nodes.forEach(m=>{
      if(m.state!=='sugg')return;
      const aft=m.after||[];
      if(!aft.some(k=>skipped.has(k)))return;
      if(aft.some(k=>by[k]&&by[k].state!=='skip'))return;
      m.state='skip';
      skipped.add(m.key);
      if(WZ.fail&&WZ.fail.key===m.key)WZ.fail=null;
      more=true;
    });
  }
  const isSkip=k=>skipped.has(k)||(!!by[k]&&by[k].state==='skip');
  WZ.nodes.forEach(m=>{
    if(m.state==='skip'||!Array.isArray(m.after)||!m.after.length)return;
    if(m.after.some(isSkip))m.after=m.after.filter(k=>!isSkip(k));
  });
}
function wzCard(n,by){
  const c=el('div','wznode '+n.state+(n.fresh?' pop':''));n.fresh=false;
  const det=String(n.detail||'').trim();
  if(n.state==='root'){
    const rt=wzRootTitle();n.title=rt;
    const b=el('b','wztitle-1',esc(rt));b.title=rt;
    c.append(b);
    if(det){const ds=el('small','wzdesc',esc(det));ds.title=det;c.append(ds)}
    c.append(el('small','',esc(WZ.part+' · '+WZ.start)));
    c.title=[rt,det].filter(Boolean).join('\n');
    c.append(wzPlus(n));return c;
  }
  if(n.fromSeed)c.append(el('span','wzbadge','절차서 기준'));
  const top=el('div','wzt');if(n.milestone)top.append(el('span','wzms','◆'));
  const tb=el('b','wztitle-1',esc(n.title));tb.title=n.title;top.append(tb);c.append(top);
  if(det){const ds=el('small','wzdesc',esc(det));ds.title=det;c.append(ds)}
  const meta=[n.milestone?'핵심 일정':(n.days||1)+'일',n.group&&n.group!=='병행'?n.group:'',n.role||''].filter(Boolean).join(' · ');c.append(el('small','',esc(meta)));
  if(n.fromSeed&&n.basisText)c.append(el('small','wzbasis',esc('근거: '+n.basisText)));
  const ext=(n.after||[]).filter(k=>!by[k]&&T[k]);if(ext.length)c.append(el('small','wzext',esc('← '+ext.map(k=>k+' '+(T[k].name||'')).join(', '))));   // T002-B102
  const w=String(n.why||'').trim();c.title=[n.title,det,w&&w!==det?w:''].filter(Boolean).join('\n');
  if(n.state==='sugg'){
    const r=el('div','wzact');const pick=el('button','primary','고르기');pick.type='button';pick.onclick=()=>{wzPushHist();n.state='chosen';n.fresh=true;wzRender()};
    const no=el('button','','빼기');no.type='button';no.onclick=()=>{wzPushHist();wzSkipNode(n);wzRender()};r.append(pick,no);c.append(r);c.onclick=ev=>{if(ev.target===c){wzPushHist();n.state='chosen';wzRender()}};
  }else{
    const r=el('div','wzact');
    const ed=el('button','icon','✎');ed.type='button';ed.title='이름 · 설명 · 기간 고치기';ed.setAttribute('aria-label',n.title+' 이름 · 설명 · 기간 고치기');ed.onclick=ev=>{ev.stopPropagation();wzEdit(n,c)};
    const rm=el('button','icon','✕');rm.type='button';rm.title='빼기';rm.onclick=()=>{wzPushHist();wzSkipNode(n);wzRender()};
    r.append(ed,rm,el('span','grow'),wzPlus(n));c.append(r);
  }
  return c;
}
function wzPlus(n){const b=el('button','wzplus','+');b.type='button';b.disabled=!!WZ.busy;b.title=WZ.busy?'AI 분석이 끝난 뒤 사용할 수 있습니다':'이 업무 다음에 올 일 제안받기 · 직접 추가';b.setAttribute('aria-label',n.title+' 다음 업무');
  b.onclick=ev=>{ev.stopPropagation();if(WZ.busy)return;wzPlusMenu(n,b)};return b}
function wzPlusMenu(n,anchor){
  document.querySelectorAll('.wzmenu').forEach(x=>x.remove());
  const m=el('div','wzmenu');
  const a=el('button','','✦ AI에게 다음 업무 제안받기');a.type='button';a.disabled=!!WZ.busy;a.onclick=()=>{if(WZ.busy)return;m.remove();wzAsk(n.key,true)};
  const box=el('div','wzmenu-add');
  const inp=el('input','wzmenu-title');inp.type='text';inp.maxLength=60;inp.placeholder='직접 추가: 업무 이름 (20자 안내)';inp.setAttribute('aria-label','직접 추가 업무 이름');
  const d=el('input');d.type='number';d.min='0';d.value='5';d.title='근무일 (0이면 핵심 일정)';d.setAttribute('aria-label','근무일 (0이면 핵심 일정)');d.style.flex='none';d.style.width='64px';
  const descInp=el('textarea','wzmenu-desc');descInp.rows=2;descInp.placeholder='설명 (선택: 무엇을 하는지)';descInp.setAttribute('aria-label','직접 추가 업무 설명');
  const add=el('button','','추가');add.type='button';add.onclick=()=>{if(!inp.value.trim()){inp.focus();return}
    wzPushHist();
    const days=Math.max(0,Math.round(+d.value||0));
    WZ.nodes.push({key:'n'+(++WZ.seq),title:inp.value.trim(),detail:descInp.value.trim(),days:days,milestone:!days,after:n.key==='root'?[]:[n.key],link:'FS',state:'chosen',src:'user',fresh:true,rootChild:n.key==='root'});m.remove();wzRender()};
  const onEnter=ev=>{if(ev.key==='Enter'&&!ev.isComposing&&ev.keyCode!==229&&!(ev.ctrlKey||ev.metaKey)){ev.preventDefault();add.click()}};   // T002-B108: 한글 입력 중 Enter 는 무시
  inp.onkeydown=onEnter;d.onkeydown=onEnter;
  m.addEventListener('keydown',ev=>{if(ev.key==='Escape'&&!ev.isComposing&&ev.keyCode!==229){ev.preventDefault();ev.stopPropagation();m.remove();if(anchor&&anchor.isConnected)anchor.focus()}});
  const row=el('div','rowx');row.append(inp,d);
  const arow=el('div','rowx');arow.append(el('span','grow'),add);
  box.append(row,descInp,arow);
  m.setAttribute('data-own-save','1');m.setAttribute('data-own-esc','1');m._ownSave=()=>{if(box.contains(document.activeElement))add.click()};   // T009 (C-17) · T011 R1: 메뉴 안 Esc/Ctrl+Enter 격리, 직접 추가 칸에서만 Ctrl+Enter = [추가]
  m.append(a,box);
  const card=anchor.closest('.wznode');
  card.append(m);
  const gr=card.closest('.wzgraph');
  if(gr){
    const grR=gr.getBoundingClientRect(),cR=card.getBoundingClientRect(),mR=m.getBoundingClientRect();
    const inL=grR.left+gr.clientLeft,inT=grR.top+gr.clientTop,inR=inL+gr.clientWidth,inB=inT+gr.clientHeight;
    if(mR.right>inR&&mR.width<=cR.right-inL){m.style.left='auto';m.style.right='0'}
    const mR2=m.getBoundingClientRect();
    if(mR2.bottom>inB&&mR2.height+6<=cR.top-inT){m.style.top='auto';m.style.bottom='100%';m.style.marginTop='0';m.style.marginBottom='6px'}
  }
  inp.focus();
  if(gr&&m.scrollIntoView)m.scrollIntoView({block:'nearest',inline:'nearest'});
  setTimeout(()=>document.addEventListener('click',function off(ev){if(!m.isConnected||!m.contains(ev.target)){if(m.isConnected)m.remove();document.removeEventListener('click',off)}}),0);
}
/* T004 (P01 · F13) · T011: 카드 안에서 이름 · 설명 · 근무일을 바로 고친다 (#wz .wznode.editing input 은 2개 유지). Enter = 저장 (설명 칸은 줄바꿈), Ctrl+Enter/S = 저장, Esc = 취소 (창 닫기로 새지 않음), 카드 밖 클릭 = 취소 */
function wzEdit(n,card){
  if(!card)return;document.querySelectorAll('.wzmenu').forEach(x=>x.remove());
  card.replaceChildren();card.classList.add('editing');card.setAttribute('data-own-esc','1');card.setAttribute('data-own-save','1');card.onclick=null;
  const nm=el('input');nm.type='text';nm.maxLength=60;nm.value=n.title;nm.setAttribute('aria-label','업무 이름');
  const descEl=el('textarea','wzed-desc');descEl.rows=2;descEl.value=String(n.detail||'');descEl.placeholder='설명 (선택)';descEl.setAttribute('aria-label','업무 설명');
  const dd=el('input');dd.type='number';dd.min='0';dd.value=n.milestone?0:n.days||1;dd.setAttribute('aria-label','근무일 (0이면 핵심 일정)');dd.title='근무일 (0이면 핵심 일정)';
  const drow=el('label','wzed-d');drow.append(dd,el('small','','근무일 (0 = 핵심 일정)'));
  const ok=el('button','primary','저장');ok.type='button';const no=el('button','','취소');no.type='button';
  let over=false;
  const out=ev=>{if(!card.isConnected){document.removeEventListener('pointerdown',out,true);return}
    if(ev.target&&ev.target.closest&&ev.target.closest('#wz .uiw-save'))return;   // T004 fix1 (V1R1-04): 머리줄 [일정표에 넣기] 는 편집을 먼저 반영 (wzHeadSave), 버리지 않음
    if(!card.contains(ev.target))done(false)};
  const done=save=>{if(over)return;over=true;if(WZ_ED===done)WZ_ED=null;document.removeEventListener('pointerdown',out,true);
    if(save){wzPushHist();n.title=nm.value.trim()||n.title;n.detail=descEl.value.trim();n.days=Math.max(0,Math.round(+dd.value||0));n.milestone=!n.days}wzRender()};
  const key=ev=>{if(ev.isComposing||ev.keyCode===229)return;   // 한글 입력 중 Enter 는 무시 (T002-B108)
    if(ev.key==='Enter'&&!(ev.ctrlKey||ev.metaKey)){ev.preventDefault();ev.stopPropagation();done(true)}};
  card.addEventListener('keydown',ev=>{if(ev.isComposing||ev.keyCode===229)return;
    if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();done(false)}});
  WZ_ED=done;card._ownSave=()=>done(true);   // T004 fix1 (V1R1-03): 편집 중 Ctrl+Enter · Ctrl+S = 카드 저장 (index.html 창 단축키가 data-own-save 를 먼저 봄)
  nm.addEventListener('keydown',key);dd.addEventListener('keydown',key);
  ok.onclick=ev=>{ev.stopPropagation();done(true)};no.onclick=ev=>{ev.stopPropagation();done(false)};
  const r=el('div','wzact');r.append(ok,no);card.append(nm,descEl,drow,r);
  setTimeout(()=>{if(!over)document.addEventListener('pointerdown',out,true)},0);
  nm.focus();nm.select();
}
function wzTimingFill(det){
  if(!det)return;
  const list=WZ.timings||[];
  const fm=v=>{const n=wzSafeMs(v);return n!=null?n+'ms':'-'};
  const sumMs=list.reduce((a,x)=>a+(wzSafeMs(x.clientMs)||0),0);
  det.replaceChildren();
  det.append(el('summary','',esc(list.length?'걸린 시간 ('+list.length+'회 · 왕복 '+sumMs+'ms)':'걸린 시간')));
  const pSum0=typeof perfSummaryText==='function'?perfSummaryText():'';
  if(!list.length){
    det.append(el('div','note','아직 호출 기록이 없습니다.'));
    if(pSum0){
      det.append(el('div','note dflowsum',esc(pSum0)));
      const cp0=el('button','icon','복사');cp0.type='button';
      cp0.onclick=()=>{
        const txt=(typeof perfCopyLines==='function'?perfCopyLines():[pSum0]).join('\n');
        if(typeof copyText==='function')copyText(txt,'걸린 시간을 복사했습니다.');
        else if(typeof dCopy==='function')dCopy(txt,'걸린 시간을 복사했습니다.');
      };
      det.append(cp0);
    }
    return;
  }
  const tw=el('div','dtwrap'),tb=el('table','dtimtab'),th=el('thead'),hr=el('tr');
  ['요청','대상','왕복','서버','그리기','결과','비용'].forEach((h,i)=>{const c=el('th',i>=2&&i<=4||i===6?'num':'',esc(h));hr.append(c)});
  th.append(hr);tb.append(th);const bd=el('tbody');
  list.forEach(x=>{
    const costN=Number.isFinite(Number(x.cost))?Number(x.cost):0;
    const tr=el('tr');
    tr.append(
      el('td','',esc(x.action)),
      el('td','',esc(x.target)),
      el('td','num',esc(fm(x.clientMs))),
      el('td','num',esc(fm(x.serverMs))),
      el('td','num',esc(fm(x.renderMs))),
      el('td','',esc(x.result)),
      el('td','num',esc('$'+costN.toFixed(3)))
    );
    bd.append(tr);
  });
  tb.append(bd);tw.append(tb);det.append(tw);
  const pSum=typeof perfSummaryText==='function'?perfSummaryText():'';
  if(pSum)det.append(el('div','note dflowsum',esc(pSum)));
  const cp=el('button','icon','복사');cp.type='button';
  cp.onclick=()=>{
    const lines=['[마법사 걸린 시간] 총 왕복 '+sumMs+'ms'].concat(list.map(x=>{const costN=Number.isFinite(Number(x.cost))?Number(x.cost):0;return [x.action,x.target,'왕복='+fm(x.clientMs),'서버='+fm(x.serverMs),'그리기='+fm(x.renderMs),'결과='+x.result,'비용=$'+costN.toFixed(4)].join(' | ')}));
    if(typeof perfCopyLines==='function')lines.push(...perfCopyLines());
    const txt=lines.join('\n');
    if(typeof copyText==='function')copyText(txt,'걸린 시간을 복사했습니다.');
    else if(typeof dCopy==='function')dCopy(txt,'걸린 시간을 복사했습니다.');
  };
  det.append(cp);
}
/* 오른쪽: 어드바이저 + 일정 미리보기 + (관리자 전용) 걸린 시간 */
function wzSide(R){
  const a=el('section','wzadv');a.append(el('h3','','어드바이저'));
  a.append(el('div','',WZ.advice?esc(WZ.advice):'<span class="note">노드의 + 를 누르면 분석과 제안이 여기에 나옵니다.</span>'));
  if(WZ.basis&&WZ.basis.length){
    const bb=el('div','wzbasisbox');
    bb.append(el('b','','절차서 기준'));
    const ul=el('ul');
    WZ.basis.forEach(b=>{
      if(!b)return;
      const li=el('li');
      const parts=[b.code,b.name].filter(Boolean).join(' ');
      li.append(document.createTextNode(parts||'절차서'));
      if(b.pages)li.append(el('small','note',esc(' · '+b.pages)));
      if(b.ref)li.append(document.createTextNode(' '),el('small','note','(참고용)'));
      ul.append(li);
    });
    bb.append(ul);a.append(bb);
  }
  if(WZ.question){
    const q=el('div','wzq');q.append(el('b','','확인 질문'),el('div','',esc(WZ.question)));
    const qr=el('div','rowx');
    const i=el('input');i.style.flex='1';i.placeholder='답을 적고 보내기를 누르세요';i.value=WZ.answer||'';
    const sendQ=()=>{
      if(WZ.busy||!String(WZ.answer||'').trim())return;
      const chosenList=WZ.nodes.filter(x=>x.state==='chosen');
      const targetKey=chosenList.length?chosenList[chosenList.length-1].key:'root';
      wzAsk(targetKey,true);
    };
    const sb=el('button','primary','답변 보내기');sb.type='button';sb.disabled=WZ.busy||!String(WZ.answer||'').trim();
    sb.onclick=sendQ;
    i.oninput=()=>{WZ.answer=i.value;sb.disabled=WZ.busy||!i.value.trim()};
    i.onkeydown=ev=>{if(ev.key==='Enter'&&!ev.isComposing&&ev.keyCode!==229){ev.preventDefault();sendQ()}};
    qr.append(i,sb);q.append(qr);a.append(q);
  }
  if(WZ.cons.length){const cs=el('div','wzcons');cs.append(el('b','','동시에 고려할 것'));
    WZ.cons.forEach(c=>{const l=el('label');const k=el('input');k.type='checkbox';k.checked=!!c.added;k.disabled=!!c.added;
      k.onchange=()=>{wzPushHist();c.added=true;const fp=c.from&&c.from!=='root'?WZ.nodes.find(x=>x.key===c.from&&x.state!=='skip'):null;WZ.nodes.push({key:'n'+(++WZ.seq),title:c.title,detail:String(c.why||'').trim(),days:c.days||(c.asTask?3:0),milestone:!(c.days||c.asTask),after:fp?[c.from]:[],link:'SS',state:'chosen',fresh:true});wzRender()};
      l.append(k,el('span','',' <b>'+esc(c.title)+'</b><br><small class="note">'+esc(c.why||'')+'</small>'));cs.append(l)});
    cs.append(el('small','note','체크하면 업무 노드로 추가됩니다.'));a.append(cs)}
  R.append(a);
  const plan=wzPlan(),p=el('section','wzplan');
  p.append(el('h3','','만들어질 일정 '+plan.list.length+'건'));
  if(plan.list.length){const ol=el('ol');plan.list.forEach(x=>{
    const li=el('li','wzpli');const inner=el('span','wzpli-in');
    const full=[x.n.title,String(x.n.detail||'').trim()].filter(Boolean).join('\n');
    const sp=el('span','wzplt',(x.n.milestone?'◆ ':'')+esc(x.n.title));sp.title=full;
    const dt=el('small','note wzpld',esc(iso(x.s)+(x.n.milestone?'':' ~ '+iso(x.e))));
    inner.append(sp,dt);li.title=full;li.append(inner);ol.append(li)});p.append(ol);
    p.append(el('div','note','완료 예상 '+iso(plan.end)+' · 근무일 기준'))}
  else p.append(el('div','note','고른 업무가 여기에 순서대로 쌓입니다.'));
  const gInit=String(WZ.group||'').trim()||String(WZ.title||'').trim()||'';if(!gInit&&WZ.group)WZ.group='';
  const gi=el('input');gi.type='text';gi.maxLength=60;gi.value=gInit;
  gi.setAttribute('aria-label','업무명 (그룹 이름)');
  gi.placeholder=WZ.titles&&WZ.titles.length?'후보를 고르거나 직접 입력 (20자 안내)':'업무명 (20자 안내)';
  const gcnt=el('small','note wz-tcnt');
  const updGiCnt=()=>{const n=gi.value.trim().length;gcnt.textContent=n>20?n+'/20자 · 20자 안쪽이 보기 좋습니다':n+'/20자'};
  let chipWrap=null;
  if(Array.isArray(WZ.titles)&&WZ.titles.length){
    const cbox=el('div','wztcbox');
    cbox.append(el('small','note','업무명 후보 (고르거나 아래에서 고쳐 쓰세요)'));
    chipWrap=el('div','wztchips');chipWrap.setAttribute('role','group');chipWrap.setAttribute('aria-label','업무명 후보');
    WZ.titles.forEach(ct=>{
      const ch=el('button','wztchip');ch.type='button';ch.textContent=ct;ch.title=ct;ch.dataset.t=ct;
      ch.setAttribute('aria-pressed',String(String(WZ.title||'').trim()===ct));
      ch.onclick=()=>{
        WZ.title=ct;WZ.group=ct;gi.value=ct;
        wzSyncRoot();
        chipWrap.querySelectorAll('.wztchip').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.t===ct)));
        updGiCnt();
      };
      chipWrap.append(ch);
    });
    cbox.append(chipWrap);p.append(cbox);
  }
  gi.oninput=()=>{
    WZ.group=gi.value;WZ.title=gi.value.trim();
    wzSyncRoot();
    if(chipWrap)chipWrap.querySelectorAll('.wztchip').forEach(b=>b.setAttribute('aria-pressed',String(WZ.title===b.dataset.t)));
    updGiCnt();
  };
  updGiCnt();
  const row=el('div','rowx');row.append(gi);p.append(row,gcnt);   // T004 impl2: [일정표에 넣기] 는 머리줄 한곳 (wzHeadSave)
  p.append(el('small','note','AI 사용 '+WZ.calls+'회 · 약 $'+WZ.cost.toFixed(2)));
  R.append(p);
  if(wzIsAdmin()){
    const det=el('details','dtiming wztiming');det.open=!!WZ.timingOpen;
    det.addEventListener('toggle',()=>{WZ.timingOpen=det.open});
    wzTimingFill(det);
    R.append(det);
  }
}
/* 근무일 달력으로 날짜 계산 */
function wzPlan(){
  const by={};WZ.nodes.forEach(n=>by[n.key]=n);const S0=C.next(day(WZ.start)),done={},out=[];
  const calc=n=>{if(done[n.key])return done[n.key];done[n.key]={s:S0,e:S0};
    let s=S0;(n.after||[]).forEach(k=>{let ps,pe;if(by[k]&&by[k].state==='chosen'){const r=calc(by[k]);ps=r.s;pe=r.e}else if(T[k]){ps=T[k].s;pe=T[k].e}else return;
      s=Math.max(s,n.link==='SS'?ps:C.add(pe,1))});
    s=C.next(s);const e=n.milestone?s:C.add(s,Math.max(1,n.days||1)-1);return done[n.key]={s:s,e:e,n:n}};
  WZ.nodes.filter(n=>n.state==='chosen').forEach(n=>out.push(Object.assign({n:n},calc(n))));
  out.sort((a,b)=>a.s-b.s||a.e-b.e);
  return {list:out,end:out.length?Math.max(...out.map(x=>x.e)):S0};
}
/* ---------- 절차서 틀 (wf_seed) · AI 호출 (wf_step) ---------- */
async function wzAsk(key,forceAi){
  if(WZ.busy)return;
  const by={};WZ.nodes.forEach(n=>by[n.key]=n);const focus=by[key];
  if(key!=='root'&&(!focus||focus.state==='skip')){if(WZ.fail&&WZ.fail.key===key){WZ.fail=null;wzRender()}return}
  const seq=++WZ.runSeq;
  const chosen=WZ.nodes.filter(n=>n.state==='chosen').map(n=>({key:n.key,title:n.title,days:n.milestone?0:n.days,after:(n.after||[]).filter(k=>!(by[k]&&by[k].state==='skip'))}));
  const existing=ORDER.filter(i=>T[i]&&!isGrp(i)).slice(0,120).map(i=>({id:i,part:T[i].part,name:T[i].name,s:iso(T[i].s),e:iso(T[i].e)}));
  const trySeed=!forceAi&&key==='root'&&chosen.length===0;
  const aTitle=String(WZ.title||'').replace(/\s+/g,' ').trim(),rawDesc=String(WZ.desc||'').trim(),aGoal=aTitle+(aTitle&&rawDesc?' : ':'')+rawDesc,aDesc=aGoal.length<5?(String(WZ.goal||'').trim()||rawDesc):rawDesc;
  const target=key==='root'?'시작':String(focus.title||key).slice(0,24);
  WZ.busy=true;WZ.busyKey=key;WZ.busyMode=trySeed?'seed':'ai';WZ.busyAt=Date.now();WZ.busySec=0;WZ.fail=null;
  wzSyncRoot();
  wzRender();
  let lastTim=null;
  try{
    let r=null,fromSeed=false;
    if(trySeed){
      const t0=performance.now();
      try{
        const sr=await api('wf_seed',{project:project,part:WZ.part,start:WZ.start,title:aTitle,desc:aDesc,req:WZ.req||'',answer:WZ.answer,step:WZ.calls+1,chosen:chosen,existing:existing});
        if(seq!==WZ.runSeq)return;
        const cMs=Math.round(performance.now()-t0);
        if(sr&&!sr.fallback&&sr.step&&Array.isArray(sr.step.options)&&sr.step.options.length){
          r=sr;fromSeed=true;
          lastTim={action:'wf_seed',target:target,clientMs:cMs,serverMs:wzSafeMs(sr.ms),renderMs:0,result:'틀',cost:0};
          WZ.timings.push(lastTim);
        }else{
          WZ.timings.push({action:'wf_seed',target:target,clientMs:cMs,serverMs:wzSafeMs(sr&&sr.ms),renderMs:0,result:'폴백',cost:0});
        }
      }catch(se){
        if(seq!==WZ.runSeq)return;
        const cMs=Math.round(performance.now()-t0);
        if(/알 수 없는|unknown|지원하지/i.test(String((se&&se.message)||''))){
          WZ.timings.push({action:'wf_seed',target:target,clientMs:cMs,serverMs:null,renderMs:0,result:'폴백',cost:0});
        }else{
          lastTim={action:'wf_seed',target:target,clientMs:cMs,serverMs:null,renderMs:0,result:'실패',cost:0};
          WZ.timings.push(lastTim);
          throw se;
        }
      }
    }
    if(!fromSeed){
      WZ.busyMode='ai';
      const t0=performance.now();
      try{
        r=await api('wf_step',{project:project,part:WZ.part,start:WZ.start,title:aTitle,desc:aDesc,req:WZ.req||'',answer:WZ.answer,step:WZ.calls+1,chosen:chosen,existing:existing,
          focus:key==='root'?'':focus.title+' ('+key+')'});
        if(seq!==WZ.runSeq)return;
        const cMs=Math.round(performance.now()-t0);
        const rCost=Number.isFinite(Number(r&&r.cost))?Number(r.cost):0;
        lastTim={action:'wf_step',target:target,clientMs:cMs,serverMs:wzSafeMs(r&&r.ms),renderMs:0,result:'AI',cost:rCost};
        WZ.timings.push(lastTim);
      }catch(ae){
        if(seq!==WZ.runSeq)return;
        const cMs=Math.round(performance.now()-t0);
        lastTim={action:'wf_step',target:target,clientMs:cMs,serverMs:null,renderMs:0,result:'실패',cost:0};
        WZ.timings.push(lastTim);
        throw ae;
      }
    }
    if(!String(WZ.title||'').trim()&&Array.isArray(r&&r.titles)){
      const ct=wzCleanTitles(r.titles);
      if(ct.length)WZ.titles=ct;
    }
    const st=(r&&r.step)||{};
    if((st.options||[]).length||(st.considerations||[]).length)wzPushHist();
    if(!fromSeed){WZ.calls++;WZ.cost+=Number(r.cost||0)}
    else{WZ.fromSeed=true;WZ.basis=Array.isArray(r.basis)?r.basis.slice():[]}
    WZ.advice=st.advice||'';WZ.question=st.question||'';
    const parentAlive=key==='root'||(!!focus&&focus.state!=='skip');
    const map={};(st.options||[]).forEach(o=>{map[o.key]='n'+(++WZ.seq)});
    const fresh=new Set(Object.values(map));
    (st.options||[]).forEach(o=>{let after=[...new Set((o.after||[]).map(k=>map[k]||k))].filter(k=>fresh.has(k)||(by[k]&&by[k].state!=='skip'&&k!=='root')||(!by[k]&&T[k]));
      if(key!=='root'&&parentAlive&&!after.some(k=>fresh.has(k)||by[k]))after.unshift(key);
      WZ.nodes.push({key:map[o.key],title:String(o.title||'').slice(0,80),detail:String(o.detail==null?'':o.detail).trim(),why:o.why,days:Math.max(0,Math.round(+o.days||0)),milestone:!!o.milestone||!(+o.days),
        after:after,link:o.link==='SS'?'SS':'FS',role:o.role,group:o.group,state:'sugg',fresh:true,
        fromSeed:fromSeed,basisText:fromSeed?wzExtractBasis(o,r.basis):''})});
    (st.considerations||[]).forEach(c=>{if(!WZ.cons.some(x=>x.title===c.title))WZ.cons.push({title:c.title,why:c.why,asTask:!!c.asTask,days:+c.days||0,from:parentAlive?key:'root'})});
    if(st.done&&!(st.options||[]).length)WZ.advice=(WZ.advice?WZ.advice+' ':'')+'필요한 업무가 거의 갖춰졌습니다. 오른쪽에서 확인하고 일정표에 넣으세요.';
    WZ.answer='';WZ.fail=null;
  }catch(e){
    if(seq!==WZ.runSeq)return;
    const em=e&&e.message?e.message:'요청이 실패했습니다.';
    WZ.advice='제안을 받지 못했습니다: '+em;
    if(key==='root'||(focus&&focus.state!=='skip'))WZ.fail={key:key,forceAi:!!forceAi||WZ.busyMode==='ai',msg:em};
    else WZ.fail=null;
  }
  if(seq!==WZ.runSeq)return;
  WZ.busy=false;wzStopTimer();wzSyncRoot();
  const rt0=performance.now();
  wzRender();
  if(lastTim){
    lastTim.renderMs=Math.round(performance.now()-rt0);
    if(wzIsAdmin()){const det=$('wz')&&$('wz').querySelector('.wztiming');if(det)wzTimingFill(det)}
  }
}
/* ---------- 일정표에 넣기 ---------- */
/** 머리줄 [일정표에 넣기]. 고른 업무가 없으면 띠로 알림 (예전에는 단추가 잠겨 있었음) */
function wzHeadSave(){
  if(WZ_ED)WZ_ED(true);   // T004 fix1 (V1R1-04): 카드 편집 중이면 그 내용을 먼저 반영한 뒤 넣는다
  const plan=wzPlan();if(!plan.list.length)return {ok:false,error:'일정표에 넣을 업무를 먼저 고르세요.'};
  wzCommit(plan);return true}
function wzCommit(plan){
  const part=WZ.part;if(!canPart(part)){uiNote('이 파트를 편집할 권한이 없습니다.');return}
  const list=plan.list;if(!list.length)return;
  const gid=nextId(part),ids={};
  const explicit=String(WZ.group||'').trim()||String(WZ.title||'').trim();
  const rawCand=!explicit&&Array.isArray(WZ.titles)?WZ.titles[0]:null;
  const autoCand=(typeof rawCand==='string'||(typeof rawCand==='number'&&Number.isFinite(rawCand)))?String(rawCand).replace(/\s+/g,' ').trim():'';
  const gname=wzCut(explicit||autoCand||(part?part+' 업무':'AI 업무'),60).trim()||'AI 업무';
  T[gid]={id:gid,part:part,p:'',name:gname,owner:WZ.owner,s:list[0].s,e:plan.end,status:'todo',delay:0,move:0,deps:[],ms:[],note:wzNoteText(),doneDate:'',due0:'',dueAdj:0};
  let at=ORDER.length;for(let i=ORDER.length-1;i>=0;i--){if(T[ORDER[i]]&&T[ORDER[i]].part===part){at=i+1;break}}
  ORDER.splice(at++,0,gid);
  list.forEach(x=>{const id=nextId(part);ids[x.n.key]=id;T[id]={id:id,part:part,p:gid,name:x.n.title,owner:WZ.owner,s:x.s,e:x.e,status:'todo',delay:0,move:0,deps:[],ms:[],note:String(x.n.detail||'').trim(),doneDate:'',due0:'',dueAdj:0};if(x.n.milestone)T[id].kind='ms';ORDER.splice(at++,0,id)});
  list.forEach(x=>{T[ids[x.n.key]].deps=(x.n.after||[]).map(k=>ids[k]?{id:ids[k],type:x.n.link||'FS'}:T[k]&&k!==gid?{id:k,type:x.n.link||'FS'}:null).filter(Boolean)});
  folded[part]=false;folded['g:'+gid]=false;sel=gid;$('wz').close();
  msg='AI 업무 마법사로 '+list.length+'건을 "'+part+'"에 넣었습니다.'+(autoCand?' 업무명을 비워 두어 추천 후보 "'+gname+'"(으)로 넣었습니다.':'')+' 확인 후 저장을 누르세요. 되돌리기로 취소할 수 있습니다.';
  if(plan.end>END-10)setRange();changed();wzReset();
}

/* =====================================================================
   T012: 막힌 업무 풀기 (조정안 시뮬레이션 · AI 조언 · 한 번에 적용) + 협의 요청
   ===================================================================== */

/* === UNBLOCK_SIM_START === */
const UNB_KIND_LAB={shorten:'내 기간 줄이기',push:'후속 밀기',deadline:'마감 조정',parallel:'병행 전환',split:'나누기'};
const unbDay=s=>{if(typeof s==='number')return s;const a=String(s||'').split('-').map(Number);if(a.length!==3||a.some(isNaN))return NaN;return Date.UTC(a[0],a[1]-1,a[2])/864e5};
const unbIso=n=>Number.isFinite(n)?new Date(n*864e5).toISOString().slice(0,10):'';
const unbFmt=n=>{if(!Number.isFinite(n))return '';const d=new Date(n*864e5);return (d.getUTCMonth()+1)+'/'+d.getUTCDate()};
function unbValidDateStr(s){
  if(!/^(19|20)\d{2}-\d{2}-\d{2}$/.test(String(s||'')))return false;
  const n=unbDay(s);
  return Number.isFinite(n)&&unbIso(n)===s;
}
function unbMakeCal(cal){
  if(cal&&typeof cal.isWork==='function'&&typeof cal.add==='function'&&typeof cal.diff==='function')return cal;
  const c=cal||{workdays:[1,2,3,4,5],holidays:[]};
  const wk={};let any=false;(c.workdays||[1,2,3,4,5]).forEach(w=>{wk[w]=true;any=true});
  const off={},on={};
  (c.holidays||[]).forEach(h=>{const n=unbDay(h.d);if(isNaN(n))return;if(h.type==='근무')on[n]=true;else if(h.type!=='미적용')off[n]=true});
  const isWork=n=>{if(!any)return true;if(on[n])return true;if(off[n])return false;return !!wk[((n+4)%7+7)%7]};
  const next=n=>{for(let i=0;i<3700;i++)if(isWork(n+i))return n+i;return n};
  const prev=n=>{for(let i=0;i<3700;i++)if(isWork(n-i))return n-i;return n};
  const add=(n,k)=>{let d=k>=0?next(n):prev(n);const st=k>=0?1:-1;let cnt=Math.abs(k),g=0;while(cnt>0&&g++<40000){d+=st;if(isWork(d))cnt--}return d};
  const count=(a,b)=>{let cnt=0;for(let n=a;n<=b;n++)if(isWork(n))cnt++;return cnt};
  const diff=(a,b)=>b>=a?count(a+1,b):-count(b+1,a);
  return {isWork,next,prev,add,count,diff};
}
const unbIsMs=t=>!!(t&&t.kind==='ms');
function unbPlanOf(t,C){
  const S=C.next(t.s);
  if(unbIsMs(t))return {S,E:S,D:1};
  const E=Math.max(S,C.prev(t.e));
  return {S,E,D:Math.max(1,C.count(S,E))};
}
function unbKidsOf(Tm,ORD){
  const K=Object.create(null);
  ORD.forEach(id=>{const t=Tm[id];if(t&&t.p&&Tm[t.p]&&t.p!==id)(K[t.p]=K[t.p]||[]).push(id)});
  return K;
}
function unbClone(Tm,ORD){
  const T2=Object.create(null),O2=ORD.slice();
  O2.forEach(id=>{
    const t=Tm[id];if(!t)return;
    T2[id]={
      id:t.id,part:t.part||'',p:t.p||'',name:t.name||'',owner:t.owner||'',
      s:unbDay(t.s),e:unbDay(t.e),status:t.status||'todo',
      delay:+t.delay||0,move:+t.move||0,kind:t.kind||'',
      deps:(t.deps||[]).map(d=>({id:d.id,type:d.type||'FS'})),
      ms:(t.ms||[]).map(m=>({d:unbDay(m.d),label:m.label||'',key:!!m.key})),
      note:t.note||'',doneDate:t.doneDate||'',due0:t.due0||'',dueAdj:+t.dueAdj||0
    };
  });
  return {T:T2,ORDER:O2};
}
function unbFindCycles(Tm,ORD){
  const K=unbKidsOf(Tm,ORD);
  const adj=Object.create(null);
  const addE=(u,v)=>{if(!u||!v||!Tm[u]||!Tm[v])return;(adj[u]=adj[u]||[]).push(v)};
  ORD.forEach(id=>{
    const t=Tm[id];if(!t)return;
    (t.deps||[]).forEach(d=>{if(Tm[d.id])addE(d.id,id)});
    if(K[id]){
      K[id].forEach(c=>addE(c,id));
      const spread=(gid,deps)=>{(K[gid]||[]).forEach(c=>{deps.forEach(d=>{if(d.type==='FS'||d.type==='SS')addE(d.id,c)});if(K[c])spread(c,deps)})};
      if(t.deps&&t.deps.length)spread(id,t.deps);
    }
  });
  const col=Object.create(null),stk=[],cycles=[];
  const dfs=u=>{
    col[u]=1;stk.push(u);
    (adj[u]||[]).forEach(v=>{
      if(col[v]===1){const i=stk.indexOf(v);if(i>=0&&cycles.length<10)cycles.push(stk.slice(i).concat([v]))}
      else if(!col[v])dfs(v);
    });
    stk.pop();col[u]=2;
  };
  ORD.forEach(id=>{if(!col[id]&&Tm[id])dfs(id)});
  return {hasCycle:cycles.length>0,cycles};
}
function unbWouldCycle(Tm,ORD,predId,succId){
  if(!predId||!succId||predId===succId||!Tm[predId]||!Tm[succId])return true;
  const cl=unbClone(Tm,ORD);
  if(!cl.T[succId].deps.some(d=>d.id===predId))cl.T[succId].deps.push({id:predId,type:'FS'});
  return unbFindCycles(cl.T,cl.ORDER).hasCycle;
}
function unbCompute(Tm,ORD,cal,today){
  const C=unbMakeCal(cal),R=Object.create(null),vis=Object.create(null),K=unbKidsOf(Tm,ORD);
  const inh=t=>{const out=[];let q=t.p,g=0;while(q&&Tm[q]&&g++<5){(Tm[q].deps||[]).forEach(d=>{if(d.type==='FS'||d.type==='SS')out.push(Object.assign({via:q},d))});q=Tm[q].p}return out};
  const visit=id=>{
    if(R[id])return R[id];
    if(vis[id]||!Tm[id])return null;
    vis[id]=true;
    const t=Tm[id];
    if(K[id]&&K[id].length){
      const cs=K[id].map(visit).filter(Boolean);
      if(cs.length){
        let s=Infinity,e=-Infinity,S=Infinity,E=-Infinity;
        cs.forEach(c=>{s=Math.min(s,c.s);e=Math.max(e,c.e);S=Math.min(S,c.S);E=Math.max(E,c.E)});
        const st=cs.every(c=>c.st==='done')?'done':cs.some(c=>c.st!=='todo')?'doing':'todo';
        const r={s,e,S,E,D:C.count(S,E),startShift:C.diff(S,s),endShift:C.diff(E,e),dur:C.count(s,e),inherited:0,cause:null,st,grp:true,n:cs.length};
        r.late=cs.some(c=>c.late);r.cls=st==='done'?'done':r.late?'late':(r.endShift>0||cs.some(c=>c.cls==='push'))?'push':st;
        R[id]=r;return r;
      }
    }
    const st=t.status||'todo',done=st==='done';
    const {S,E,D}=unbPlanOf(t,C);
    const S1=C.add(S,t.move||0);
    if(unbIsMs(t)){
      let s=S1,cs=null;
      if(!done)(t.deps||[]).concat(inh(t)).forEach(d=>{const p=visit(d.id);if(!p)return;const c=(d.type==='SS'||d.type==='SF')?p.s:p.e;if(c>s){s=c;cs=d}});
      const r={s,e:s,S,E:S,D:0,startShift:C.diff(S,s),endShift:C.diff(S,s),dur:0,inherited:C.diff(S1,s),cause:cs,st,ms:true};
      r.late=!done&&s<today;r.cls=done?'done':r.late?'late':(r.endShift>0?'push':'todo');
      R[id]=r;return r;
    }
    let s=S1,cs=null;
    if(!done)(t.deps||[]).concat(inh(t)).forEach(d=>{const p=visit(d.id);if(!p)return;
      const c=d.type==='FS'?C.add(p.e,1):d.type==='SS'?p.s:null;
      if(c!=null&&c>s){s=c;cs=d}});
    const E1=C.add(s,Math.max(0,D-1+(t.delay||0)));
    let e=E1,ce=null;
    if(!done)(t.deps||[]).forEach(d=>{const p=visit(d.id);if(!p)return;
      const c=d.type==='FF'?p.e:d.type==='SF'?p.s:null;
      if(c!=null&&c>e){e=c;ce=d}});
    const pushS=C.diff(S1,s),pushE=C.diff(E1,e);
    const r={s,e,S,E,D,startShift:C.diff(S,s),endShift:C.diff(E,e),dur:C.count(s,e),inherited:Math.max(pushS,pushE),cause:pushE>pushS?ce:cs,st};
    r.late=!done&&e<today;r.cls=done?'done':r.late?'late':(r.endShift>0?'push':st);
    R[id]=r;return r;
  };
  ORD.forEach(visit);
  return {R,cycles:unbFindCycles(Tm,ORD)};
}
function unbSuccMap(Tm,ORD){
  const SM=Object.create(null);
  ORD.forEach(id=>{const t=Tm[id];if(!t)return;(t.deps||[]).forEach(d=>{if(!Tm[d.id]||d.id===id)return;(SM[d.id]=SM[d.id]||[]).push({id,type:d.type||'FS'})})});
  return SM;
}
function unbEdgeSlack(predT,predR,succT,succR,type,C){
  if(!predR||!succR)return 0;
  if(unbIsMs(succT)){
    const req=(type==='SS'||type==='SF')?predR.s:predR.e;
    return C.diff(req,succR.s);
  }
  if(type==='FS')return C.diff(C.add(predR.e,1),succR.s);
  if(type==='SS')return C.diff(predR.s,succR.s);
  if(type==='FF')return C.diff(predR.e,succR.e);
  return C.diff(predR.s,succR.e);
}
function unbChain(taskId,Tm,ORD,R0,C){
  const K=unbKidsOf(Tm,ORD),SM=unbSuccMap(Tm,ORD);
  const inh=t=>{const out=[];let q=t.p,g=0;while(q&&Tm[q]&&g++<5){(Tm[q].deps||[]).forEach(d=>{if(d.type==='FS'||d.type==='SS')out.push({id:d.id,type:d.type,via:q})});q=Tm[q].p}return out};
  const preds=[],seenP=new Set([taskId]),qP=[{id:taskId,depth:0}];
  while(qP.length){
    const cur=qP.shift();
    if(cur.depth>=3)continue;
    const t=Tm[cur.id];if(!t)continue;
    (t.deps||[]).concat(inh(t)).forEach(d=>{
      if(!Tm[d.id]||seenP.has(d.id))return;
      seenP.add(d.id);
      const pt=Tm[d.id],pr=R0[d.id],cr=R0[cur.id];
      const slack=unbEdgeSlack(pt,pr,t,cr,d.type,C);
      preds.push({id:d.id,name:pt.name,part:pt.part,owner:pt.owner||'',depth:cur.depth+1,link:d.type,slack,toId:cur.id,st:pr?pr.st:pt.status,late:!!(pr&&pr.late),s:pr?pr.s:pt.s,e:pr?pr.e:pt.e,isMs:unbIsMs(pt),grp:!!(pr&&pr.grp)});
      qP.push({id:d.id,depth:cur.depth+1});
    });
  }
  const succs=[],seenS=new Set([taskId]),qS=[{id:taskId,depth:0}];
  const pushS=(nid,depth,link,fromId)=>{
    if(!Tm[nid]||seenS.has(nid)||(R0[nid]&&R0[nid].st==='done'))return;
    seenS.add(nid);
    const st=Tm[nid],sr=R0[nid],fr=R0[fromId],ft=Tm[fromId];
    const slack=unbEdgeSlack(ft,fr,st,sr,link,C);
    succs.push({id:nid,name:st.name,part:st.part,owner:st.owner||'',depth,link,slack,fromId,st:sr?sr.st:st.status,late:!!(sr&&sr.late),s:sr?sr.s:st.s,e:sr?sr.e:st.e,isMs:unbIsMs(st),grp:!!(sr&&sr.grp)});
    qS.push({id:nid,depth});
  };
  const followEdge=(e,cur)=>{
    if(K[e.id]&&K[e.id].length&&e.type!=='FS'&&e.type!=='SS')return;
    pushS(e.id,cur.depth+1,e.type,cur.id);
    if(K[e.id]&&K[e.id].length&&(e.type==='FS'||e.type==='SS')){
      const sp=gid=>{(K[gid]||[]).forEach(c=>{pushS(c,cur.depth+1,e.type,cur.id);if(K[c])sp(c)})};
      sp(e.id);
    }
  };
  while(qS.length){
    const cur=qS.shift();
    (SM[cur.id]||[]).forEach(e=>followEdge(e,cur));
    let anc=Tm[cur.id]&&Tm[cur.id].p,g=0;
    while(anc&&Tm[anc]&&g++<5){
      (SM[anc]||[]).forEach(e=>followEdge(e,cur));
      anc=Tm[anc].p;
    }
  }
  const directFsSuccs=(SM[taskId]||[]).filter(e=>e.type==='FS'&&Tm[e.id]&&(!R0[e.id]||R0[e.id].st!=='done')).map(e=>e.id);
  const directFsPreds=(Tm[taskId]&&Tm[taskId].deps||[]).filter(d=>d.type==='FS'&&Tm[d.id]&&(!R0[d.id]||R0[d.id].st!=='done')).map(d=>d.id);
  return {preds,succs,directFsSuccs,directFsPreds};
}
function unbCollectMilestones(taskId,Tm,ORD,R0,Rsim,C,chainInfo){
  const scope=new Set([taskId]);
  (chainInfo?chainInfo.succs:unbChain(taskId,Tm,ORD,R0,C).succs).forEach(x=>scope.add(x.id));
  const out=[],seen=new Set();
  ORD.forEach(id=>{
    if(!scope.has(id))return;
    const t=Tm[id],r0=R0[id],rs=Rsim[id];
    if(!t||!r0||!rs||r0.grp||t.status==='done'||r0.st==='done')return;
    if(unbIsMs(t)){
      const k='ms:'+id;if(!seen.has(k)){seen.add(k);
        out.push({id,taskId:id,name:t.name,key:true,isTaskMs:true,baseDate:r0.S,curDate:r0.s,simDate:rs.s,shift:C.diff(r0.S,rs.s),deltaFromCur:C.diff(r0.s,rs.s)});}
    }
    (t.ms||[]).forEach((m,idx)=>{
      if(!Number.isFinite(m.d))return;
      const k='mk:'+id+':'+idx;if(seen.has(k))return;seen.add(k);
      const atEnd=m.d>=t.e;
      const curSh=Math.max(0,atEnd?r0.endShift:r0.startShift);
      const simSh=Math.max(0,atEnd?C.diff(r0.E,rs.e):C.diff(r0.S,rs.s));
      const curD=curSh>0?C.add(m.d,curSh):m.d;
      const simD=simSh>0?C.add(m.d,simSh):m.d;
      out.push({id:id+'#m'+idx,taskId:id,name:m.label||t.name,key:!!m.key,isTaskMs:false,baseDate:m.d,curDate:curD,simDate:simD,shift:simSh,deltaFromCur:simSh-curSh});
    });
  });
  out.sort((a,z)=>(z.key-a.key)||(a.baseDate-z.baseDate)||a.id.localeCompare(z.id));
  return out;
}
function unbOwnDur(t,C){
  if(!t||unbIsMs(t))return 0;
  return Math.max(1,unbPlanOf(t,C).D+(t.delay||0));
}
function unbIsPushedCh(ch){
  return !!(ch&&(ch.days>0||(ch.days===0&&ch.s1>ch.s0)));
}
function unbDrift(taskId,Tm,ORD,C,today,R0,chainInfo){
  const t=Tm[taskId],r0=R0[taskId],T0=C.next(today);
  let driftS=r0.s,driftE=r0.e;
  if(r0.st!=='done'){
    if(unbIsMs(t)&&r0.s<today){driftS=driftE=T0}
    else if(!unbIsMs(t)&&r0.st==='todo'&&r0.s<today){driftS=T0;driftE=C.add(T0,Math.max(0,unbOwnDur(t,C)-1))}
    else if(!unbIsMs(t)&&r0.e<today){driftS=r0.s;driftE=T0}
  }
  const cl=unbClone(Tm,ORD);
  const changed=driftS!==r0.s||driftE!==r0.e;
  if(changed){
    cl.T[taskId].s=driftS;cl.T[taskId].e=driftE;cl.T[taskId].move=0;cl.T[taskId].delay=0;
  }
  const sim=unbCompute(cl.T,cl.ORDER,C,today);
  const Rd=sim.R;
  const rdX=Rd[taskId]||r0;
  const down=[];
  (chainInfo?chainInfo.succs:[]).forEach(x=>{
    const r0i=R0[x.id],rdi=Rd[x.id];
    if(!r0i||!rdi||r0i.grp||r0i.st==='done')return;
    const planShift=C.diff(r0i.E,rdi.e),addShift=C.diff(r0i.e,rdi.e);
    if(planShift>0||addShift>0)down.push({id:x.id,name:x.name,part:x.part,owner:x.owner,s0:r0i.s,e0:r0i.e,s1:rdi.s,e1:rdi.e,planShift,addShift});
  });
  const ms=unbCollectMilestones(taskId,Tm,ORD,R0,Rd,C,chainInfo);
  return {
    T:cl.T,R:Rd,driftS:rdX.s,driftE:rdX.e,changed,
    slipWork:Math.max(0,C.diff(r0.E,rdX.e)),
    lateDays:r0.late?Math.max(1,today-r0.e):(r0.st==='todo'&&!unbIsMs(t)&&r0.s<today?Math.max(1,today-r0.s):0),
    workLate:r0.late?Math.max(0,C.diff(r0.e,today)):(r0.st==='todo'&&!unbIsMs(t)&&r0.s<today?Math.max(0,C.diff(r0.s,today)):0),
    down,milestones:ms,maxMsShift:ms.reduce((a,m)=>Math.max(a,m.shift),0)
  };
}
function unbFreeFloat(taskId,Tm,ORD,R0,C){
  const SM=unbSuccMap(Tm,ORD),K=unbKidsOf(Tm,ORD);
  const direct=SM[taskId]||[];
  const isTaskMs=unbIsMs(Tm[taskId]);
  let limit=null;
  const check=(sid,type)=>{
    const st=Tm[sid],sr=R0[sid];
    if(!st||!sr||sr.st==='done')return;
    if(K[sid]&&K[sid].length){
      if(type==='FS'||(isTaskMs&&type==='SS'))K[sid].forEach(c=>check(c,type));
      return;
    }
    if(type==='FS'){
      const lim=unbIsMs(st)?sr.s:C.add(sr.s,-1);
      limit=limit===null?lim:Math.min(limit,lim);
    }else if(type==='FF'){
      limit=limit===null?sr.e:Math.min(limit,sr.e);
    }else if(isTaskMs&&(type==='SS'||type==='SF')){
      const lim=type==='SS'?sr.s:sr.e;
      limit=limit===null?lim:Math.min(limit,lim);
    }
  };
  direct.forEach(e=>check(e.id,e.type));
  let anc=Tm[taskId]&&Tm[taskId].p,g=0;
  while(anc&&Tm[anc]&&g++<5){
    (SM[anc]||[]).forEach(e=>check(e.id,e.type));
    anc=Tm[anc].p;
  }
  const r0=R0[taskId];
  return {freeLimit:limit,freeDays:limit===null?null:Math.max(0,C.diff(r0.e,limit))};
}
function unbNextSplitId(Tm,ORD,baseId,part,customId,reservedIds){
  const res=reservedIds instanceof Set?reservedIds:new Set(reservedIds||[]);
  if(customId&&!Tm[customId]&&!res.has(customId))return customId;
  const m=String(baseId||'TK01').match(/^([A-Za-z]+)(\d+)$/);
  const pre=m?m[1]:'TK';
  let max=0;
  const bump=id=>{const k=String(id).match(/^([A-Za-z]+)(\d+)$/);if(k&&k[1].toUpperCase()===pre.toUpperCase())max=Math.max(max,+k[2])};
  ORD.forEach(bump);
  res.forEach(bump);
  let n=max+1,id;
  do{id=pre+String(n).padStart(2,'0');n++}while(Tm[id]||res.has(id));
  return id;
}
function unbDiffChanges(taskId,origTm,baseR,simTm,simR,simOrd,C,meta){
  meta=meta||{};
  const blockPart=origTm[taskId]?origTm[taskId].part:'';
  const changes=[],seen=new Set();
  const pushOne=id=>{
    if(seen.has(id)||!simTm[id]||!simR[id])return;
    const depCh=meta.depChanges&&meta.depChanges[id]||null;
    const isGroup=!!simR[id].grp;
    if(isGroup&&!depCh)return;
    const ot=origTm[id],br=baseR[id],st=simTm[id],sr=simR[id];
    const isNew=!ot;
    const datesCh=isNew||!br||sr.s!==br.s||sr.e!==br.e||st.s!==ot.s||st.e!==ot.e;
    if(!datesCh&&!depCh&&id!==taskId)return;
    seen.add(id);
    const s0=isNew?sr.s:br.s,e0=isNew?sr.e:br.e;
    const rawS0=isNew?unbIso(sr.s):unbIso(ot.s),rawE0=isNew?unbIso(sr.e):unbIso(ot.e);
    const rawDays=(id===taskId&&meta.targetDays!=null)?meta.targetDays:(isNew?C.count(sr.s,sr.e):C.diff(br.e,sr.e));
    const days=rawDays===0?0:rawDays;
    changes.push({
      id,name:st.name,part:st.part,owner:st.owner||'',
      s0,e0,rawS0,rawE0,s1:sr.s,e1:sr.e,
      s0Iso:unbIso(s0),e0Iso:unbIso(e0),s1Iso:unbIso(sr.s),e1Iso:unbIso(sr.e),
      days,isNew,isGroup,isTarget:id===taskId,depChange:depCh,afterId:isNew?(meta.newAfterId||taskId):''
    });
  };
  pushOne(taskId);
  simOrd.forEach(id=>{if(id!==taskId)pushOne(id)});
  const pMap=Object.create(null);
  if(!meta.noOtherParts){
    changes.forEach(c=>{
      if(c.part===blockPart||c.isNew)return;
      if(!c.depChange&&(!meta.movedIds||!meta.movedIds.has(c.id))&&!unbIsPushedCh(c))return;
      const g=pMap[c.part]=pMap[c.part]||{part:c.part,owner:c.owner||'',count:0,taskIds:[],whats:[]};
      g.count++;g.taskIds.push(c.id);
      if(!g.owner&&c.owner)g.owner=c.owner;
      const act=c.depChange?(c.id+' '+c.depChange+(c.isGroup?'':' ('+unbFmt(c.s1)+'~'+unbFmt(c.e1)+')')):(c.id+' '+unbFmt(c.s0)+'~'+unbFmt(c.e0)+' → '+unbFmt(c.s1)+'~'+unbFmt(c.e1));
      if(g.whats.length<4)g.whats.push(act);
    });
  }
  const otherParts=Object.values(pMap).map(g=>({part:g.part,owner:g.owner,count:g.count,taskIds:g.taskIds,what:g.whats.join(', ')}));
  return {changes,otherParts};
}
function unbEvalPlan(kind,taskId,Tm,ORD,cal,today,R0,drift,chainInfo,opts){
  opts=opts||{};
  const C=unbMakeCal(cal),t0=Tm[taskId],r0=R0[taskId];
  if(!t0||!r0||r0.grp)return null;
  const isMs=unbIsMs(t0),cl=unbClone(Tm,ORD);
  const depChanges=Object.create(null),ops=[];
  let title=UNB_KIND_LAB[kind]||kind,summary='',note='',feasible=true,canApply=true,shortfall=0,params={};
  const driftDur=isMs?0:Math.max(1,C.count(drift.driftS,drift.driftE));
  const T0=C.next(today);

  if(kind==='shorten'){
    if(isMs)return null;
    const minEnd=t0.status!=='done'?Math.max(drift.driftS,T0):drift.driftS;
    const rawMaxCut=Math.max(0,C.diff(minEnd,drift.driftE));
    const msCount=drift.milestones.length;
    const goalLab=msCount>0?'마일스톤':('계획 기한('+unbFmt(r0.E)+')');
    const checkCut=cut=>{
      const c2=unbClone(Tm,ORD);
      const ne=Math.max(minEnd,C.add(drift.driftE,-cut));
      c2.T[taskId].s=drift.driftS;c2.T[taskId].e=Math.max(drift.driftS,ne);c2.T[taskId].move=0;c2.T[taskId].delay=0;
      const sim2=unbCompute(c2.T,c2.ORDER,C,today);
      const ms2=unbCollectMilestones(taskId,Tm,ORD,R0,sim2.R,C,chainInfo);
      const maxSh=ms2.reduce((a,m)=>Math.max(a,m.shift),0);
      const sumSh=ms2.reduce((a,m)=>a+Math.max(0,m.shift),0);
      const selfSh=Math.max(0,C.diff(r0.E,sim2.R[taskId].e));
      return {maxSh,sumSh,selfSh,sim2,end:sim2.R[taskId].e};
    };
    const bestRaw=checkCut(rawMaxCut);
    const predBlocked=rawMaxCut>0&&bestRaw.end>=drift.driftE;
    let maxCut=rawMaxCut;
    if(predBlocked){
      maxCut=0;
    }else if(rawMaxCut>0){
      for(let c=1;c<=rawMaxCut;c++){
        if(checkCut(c).end<=bestRaw.end){maxCut=c;break}
      }
    }
    let needCut=0,hit=false;
    for(let c=0;c<=maxCut;c++){
      const r=checkCut(c);
      if((msCount>0?r.maxSh<=0:r.selfSh<=0)){needCut=c;hit=true;break}
    }
    if(!hit){
      const best=checkCut(maxCut);
      shortfall=msCount>0?best.maxSh:best.selfSh;
      feasible=false;
      needCut=maxCut;
      for(let c=0;c<=maxCut;c++){
        const r=checkCut(c);
        if(msCount>0?(r.maxSh<=best.maxSh&&r.sumSh<=best.sumSh&&r.selfSh<=best.selfSh):r.selfSh<=best.selfSh){needCut=c;break}
      }
    }
    const defCut=maxCut===0?0:(hit&&needCut>0?needCut:Math.min(maxCut,Math.max(1,needCut||drift.slipWork||r0.endShift||1)));
    const cutDays=opts.cutDays!=null&&Number.isFinite(+opts.cutDays)?Math.max(0,Math.min(maxCut,Math.round(+opts.cutDays))):defCut;
    const ne=Math.max(minEnd,C.add(drift.driftE,-cutDays));
    cl.T[taskId].s=drift.driftS;cl.T[taskId].e=Math.max(drift.driftS,ne);cl.T[taskId].move=0;cl.T[taskId].delay=0;
    const sim=unbCompute(cl.T,cl.ORDER,C,today);
    const actualCut=Math.max(0,C.diff(sim.R[taskId].e,drift.driftE));
    const msImpact=unbCollectMilestones(taskId,Tm,ORD,R0,sim.R,C,chainInfo);
    const maxMsShift=msImpact.reduce((a,m)=>Math.max(a,m.shift),0);
    const selfShort=Math.max(0,C.diff(r0.E,sim.R[taskId].e));
    const curShort=!hit&&cutDays===maxCut?shortfall:(msCount>0?maxMsShift:selfShort);
    if(predBlocked||(cutDays>0&&actualCut===0)){
      feasible=false;canApply=false;
      shortfall=Math.max(shortfall,curShort);
      summary='선행 연결 제약으로 내 기간을 줄여도 종료일('+unbFmt(drift.driftE)+')을 앞당길 수 없음'+(shortfall>0?' ('+shortfall+'일 모자람)':'');
    }else if(maxCut===0){
      feasible=false;canApply=false;
      shortfall=Math.max(shortfall,curShort);
      const why0=driftDur<=1?'기간이 1근무일이라 더 줄일 수 없음':'오늘('+unbFmt(T0)+') 이전으로는 줄일 수 없음';
      summary=why0+(shortfall>0?' ('+shortfall+'일 모자람)':'');
    }else if(cutDays===0){
      canApply=false;
      summary='줄일 일수가 0일입니다 (1근무일 이상 입력해 주세요)';
    }else if(!hit){
      summary=cutDays<maxCut?(actualCut+'근무일 단축 (현재 '+curShort+'일 모자람 · 최대 '+maxCut+'근무일 줄여도 '+shortfall+'일 모자람)'):('최대 '+maxCut+'근무일 줄여도 '+shortfall+'일 모자람');
    }else if(needCut===0){
      summary=goalLab+' 여유 있음 · '+actualCut+'근무일 단축 시 '+unbFmt(sim.R[taskId].e)+' 종료';
    }else{
      summary=cutDays>=needCut?(actualCut+'근무일 줄이면 '+goalLab+' 유지 ('+unbFmt(sim.R[taskId].e)+' 종료)'):(actualCut+'근무일 단축 ('+goalLab+' 유지에 '+needCut+'일 필요 · '+curShort+'일 모자람)');
    }
    title='내 기간 '+actualCut+'근무일 줄이기';
    note='내 기간 줄이기 (-'+actualCut+'근무일, '+unbFmt(r0.e)+' → '+unbFmt(sim.R[taskId].e)+')';
    params={cutDays:actualCut,maxCut,needCut,durDrift:driftDur};
    const {changes,otherParts}=unbDiffChanges(taskId,Tm,R0,cl.T,sim.R,cl.ORDER,C,{targetDays:actualCut>0?-actualCut:undefined});
    if(canApply){
      ops.push({op:'dates',id:taskId,s:sim.R[taskId].s,e:sim.R[taskId].e,part:t0.part});
      changes.forEach(ch=>{if(!ch.isTarget&&!ch.isGroup&&unbIsPushedCh(ch))ops.push({op:'dates',id:ch.id,s:ch.s1,e:ch.e1,part:ch.part})});
    }
    return {kind,kindLabel:UNB_KIND_LAB[kind],title,summary,note,feasible:feasible&&canApply&&curShort===0,canApply,shortfall:curShort,params,changes,msImpact,maxMsShift,otherParts,cycleSafe:!sim.cycles.hasCycle,ops};
  }

  if(kind==='push'){
    const dur0=unbOwnDur(t0,C);
    const defPush=drift.changed?Math.max(1,C.diff(r0.e,drift.driftE),(r0.st==='todo'&&!isMs)?C.diff(r0.s,drift.driftS):0):(r0.endShift>0?1:2);
    const pushDays=opts.pushDays!=null&&Number.isFinite(+opts.pushDays)?Math.max(0,Math.min(365,Math.round(+opts.pushDays))):defPush;
    let newS,newE;
    if(isMs){
      newS=newE=C.add(r0.s,pushDays);
    }else if(r0.st==='todo'){
      newS=C.add(r0.s,pushDays);
      newE=C.add(newS,dur0-1);
    }else{
      newS=r0.s;
      newE=C.add(r0.e,pushDays);
    }
    cl.T[taskId].s=newS;cl.T[taskId].e=Math.max(newS,newE);cl.T[taskId].move=0;cl.T[taskId].delay=0;
    const sim=unbCompute(cl.T,cl.ORDER,C,today);
    const msImpact=unbCollectMilestones(taskId,Tm,ORD,R0,sim.R,C,chainInfo);
    const maxMsShift=msImpact.reduce((a,m)=>Math.max(a,m.shift),0);
    const {changes,otherParts}=unbDiffChanges(taskId,Tm,R0,cl.T,sim.R,cl.ORDER,C);
    const succCh=changes.filter(c=>!c.isTarget&&unbIsPushedCh(c)).length;
    const simT=sim.R[taskId];
    const stillPast=r0.st!=='done'&&simT&&(simT.e<today||(r0.st==='todo'&&!isMs&&simT.s<today));
    title='후속 밀기 (+'+pushDays+'근무일)';
    summary='후속 '+succCh+'건 이동 · 마일스톤 '+(maxMsShift>0?'+'+maxMsShift+'근무일 밀림':'영향 없음')+(stillPast?' · 오늘('+unbFmt(today)+') 이전 일정':'');
    note='후속 밀기 ('+unbFmt(r0.e)+' → '+unbFmt(simT.e)+', 후속 '+succCh+'건)';
    params={pushDays,targetEnd:unbIso(simT.e)};
    changes.forEach(ch=>{if(ch.isTarget){const sOp=ch.s1,eOp=isMs?sOp:Math.min(ch.e1,C.add(sOp,Math.max(1,dur0)-1));ops.push({op:'dates',id:ch.id,s:sOp,e:Math.max(sOp,eOp),part:ch.part})}else if(unbIsPushedCh(ch))ops.push({op:'dates',id:ch.id,s:ch.s1,e:ch.e1,part:ch.part})});
    return {kind,kindLabel:UNB_KIND_LAB[kind],title,summary,note,feasible:!sim.cycles.hasCycle&&!stillPast,canApply:true,shortfall:0,params,changes,msImpact,maxMsShift,otherParts,cycleSafe:!sim.cycles.hasCycle,ops};
  }

  if(kind==='deadline'){
    const ff=unbFreeFloat(taskId,Tm,ORD,R0,C);
    let defEnd=drift.driftE;
    if(ff.freeLimit!==null){
      if(ff.freeLimit>=drift.driftE&&drift.driftE>r0.e)defEnd=drift.driftE;
      else if(ff.freeLimit>r0.e)defEnd=ff.freeLimit;
      else defEnd=Math.max(r0.e,ff.freeLimit);
    }else{
      defEnd=Math.max(drift.driftE,C.add(r0.e,1));
    }
    let rawNewEnd=defEnd;
    if(opts.newEnd&&unbValidDateStr(opts.newEnd)){
      const cand=unbDay(opts.newEnd);
      if(Number.isFinite(cand)&&Math.abs(cand-r0.e)<=3650)rawNewEnd=cand;
    }
    const newE=Number.isFinite(rawNewEnd)?C.next(rawNewEnd):defEnd;
    const newS=isMs?newE:(drift.changed&&r0.st==='todo'?(newE>=drift.driftS?drift.driftS:Math.min(r0.s,newE)):Math.min(r0.s,newE));
    cl.T[taskId].s=newS;cl.T[taskId].e=Math.max(newS,newE);cl.T[taskId].move=0;cl.T[taskId].delay=0;
    const sim=unbCompute(cl.T,cl.ORDER,C,today);
    const simT=sim.R[taskId];
    const simE=simT?simT.e:newE;
    const msImpact=unbCollectMilestones(taskId,Tm,ORD,R0,sim.R,C,chainInfo);
    const maxMsShift=msImpact.reduce((a,m)=>Math.max(a,m.shift),0);
    const {changes,otherParts}=unbDiffChanges(taskId,Tm,R0,cl.T,sim.R,cl.ORDER,C);
    const succPushed=changes.filter(c=>!c.isTarget&&unbIsPushedCh(c)).length;
    const succPulled=changes.filter(c=>!c.isTarget&&(c.days<0||(c.days===0&&c.s1<c.s0))).length;
    const overFree=ff.freeLimit!==null&&simE>ff.freeLimit;
    title='마감 조정 ('+unbIso(simE)+')';
    if(succPushed>0){
      if(overFree){
        summary='여유 '+ff.freeDays+'근무일 초과 · '+unbIso(simE)+' 조정 시 후속 '+succPushed+'건 밀림 (무영향 최대 '+unbIso(ff.freeLimit)+')';
      }else{
        summary='시작일 이동으로 후속 '+succPushed+'건 밀림 ('+unbIso(simE)+' 마감)';
      }
    }else if(succPulled>0){
      summary=unbIso(simE)+'로 마감 앞당김 · 후속 '+succPulled+'건 앞당겨짐';
    }else if(ff.freeLimit===null){
      summary='후속 제약 없음 · '+unbIso(simE)+'로 마감 조정 (후속 영향 0)';
    }else{
      const remToday=drift.driftE>simE?C.diff(simE,drift.driftE):0;
      summary='여유 안에서 마감 조정 (최대 '+unbIso(ff.freeLimit)+'까지 후속 영향 0'+(remToday>0?' · 오늘 기준 '+remToday+'일 부족':'')+')';
    }
    if(simE!==newE)summary+=' · 선행 제약 반영';
    note='마감 조정 ('+unbFmt(r0.e)+' → '+unbFmt(simE)+', 후속 영향 '+succPushed+'건)';
    params={newEnd:unbIso(simE),freeLimit:ff.freeLimit!==null?unbIso(ff.freeLimit):'',freeDays:ff.freeDays};
    changes.forEach(ch=>{if(ch.isTarget||unbIsPushedCh(ch))ops.push({op:'dates',id:ch.id,s:ch.s1,e:ch.e1,part:ch.part})});
    return {kind,kindLabel:UNB_KIND_LAB[kind],title,summary,note,feasible:succPushed===0&&!sim.cycles.hasCycle,canApply:true,shortfall:0,params,changes,msImpact,maxMsShift,otherParts,cycleSafe:!sim.cycles.hasCycle,ops};
  }

  if(kind==='parallel'){
    const succTargets=chainInfo.directFsSuccs.filter(sid=>cl.T[sid]&&!unbIsMs(cl.T[sid]));
    const fsPreds=chainInfo.directFsPreds.filter(pid=>cl.T[pid]&&!unbIsMs(cl.T[pid]));
    const predMode=!succTargets.length&&fsPreds.length>0&&!isMs;
    if(!succTargets.length&&!predMode)return null;
    const K=unbKidsOf(cl.T,cl.ORDER);
    const leafDesc=gid=>{
      const out=[];
      const go=id=>{(K[id]||[]).forEach(c=>{if(K[c]&&K[c].length)go(c);else out.push(c)})};
      go(gid);return out;
    };
    const activeLeavesOf=sid=>(K[sid]&&K[sid].length)?leafDesc(sid).filter(c=>cl.T[c]&&(!R0[c]||R0[c].st!=='done')):[sid];
    if(drift.changed){
      cl.T[taskId].s=drift.driftS;cl.T[taskId].e=drift.driftE;cl.T[taskId].move=0;cl.T[taskId].delay=0;
    }
    const blockingPred=predMode?fsPreds.slice().sort((a,z)=>((R0[z]?R0[z].e:0)-(R0[a]?R0[a].e:0)))[0]:'';
    const allTodoSucc=!predMode&&succTargets.every(sid=>{
      const leaves=activeLeavesOf(sid);
      return leaves.length>0&&leaves.every(c=>{const ct=cl.T[c];return ct&&ct.status==='todo'&&!unbIsMs(ct)});
    });
    const effSpanS=!predMode?(allTodoSucc?Math.max(drift.driftS,T0):drift.driftS):(t0.status==='todo'&&!isMs?Math.max(R0[blockingPred].s,T0):R0[blockingPred].s);
    const effSpanE=!predMode?drift.driftE:R0[blockingPred].e;
    const maxOv=Math.max(1,effSpanE>=effSpanS?C.count(effSpanS,effSpanE):1);
    const defOv=Math.min(maxOv,Math.max(1,drift.slipWork||Math.ceil(maxOv/2)));
    const overlapDays=opts.overlapDays!=null&&Number.isFinite(+opts.overlapDays)?Math.max(1,Math.min(maxOv,Math.round(+opts.overlapDays))):defOv;
    let actualOverlap=0;
    const movedIds=new Set((predMode||drift.changed)?[taskId]:[]);
    if(!predMode){
      const xS=drift.driftS,xE=drift.driftE;
      succTargets.forEach(sid=>{
        const st=cl.T[sid];if(!st)return;
        st.deps.forEach(d=>{if(d.id===taskId&&d.type==='FS')d.type='SS'});
        depChanges[sid]=taskId+' FS → SS';
        ops.push({op:'dep',id:sid,predId:taskId,fromType:'FS',toType:'SS',part:st.part});
        const wantS0=Math.max(xS,C.add(xE,-(overlapDays-1)));
        if(K[sid]&&K[sid].length){
          const kids=activeLeavesOf(sid);
          if(!kids.length)return;
          const baseS=Math.min(...kids.map(c=>R0[c]?R0[c].s:cl.T[c].s));
          const grpNewS=Math.max(wantS0,kids.every(c=>cl.T[c].status==='todo'&&!unbIsMs(cl.T[c]))?T0:wantS0);
          const delta=Math.min(0,C.diff(baseS,grpNewS));
          kids.forEach(c=>{
            const ct=cl.T[c],cr0=R0[c];
            const durC=unbOwnDur(ct,C);
            let ns=C.add(cr0?cr0.s:ct.s,delta);
            if(ct.status==='todo'&&!unbIsMs(ct)&&ns<T0)ns=T0;
            ct.s=ns;ct.e=unbIsMs(ct)?ns:C.add(ns,durC-1);ct.move=0;ct.delay=0;
            movedIds.add(c);
          });
        }else{
          const durS=unbOwnDur(st,C);
          const newS=(st.status==='todo'&&!unbIsMs(st))?Math.max(wantS0,T0):wantS0;
          st.s=newS;st.e=unbIsMs(st)?newS:C.add(newS,durS-1);st.move=0;st.delay=0;
          movedIds.add(sid);
        }
      });
    }else{
      const pid=blockingPred,pr=R0[pid];
      cl.T[taskId].deps.forEach(d=>{if(d.id===pid&&d.type==='FS')d.type='SS'});
      depChanges[taskId]=pid+' FS → SS';
      const durT=unbOwnDur(t0,C);
      const wantS0=Math.max(pr.s,C.add(pr.e,-(overlapDays-1)));
      const wantS=(t0.status==='todo'&&!isMs)?Math.max(wantS0,T0):wantS0;
      cl.T[taskId].s=wantS;cl.T[taskId].e=isMs?wantS:C.add(wantS,durT-1);cl.T[taskId].move=0;cl.T[taskId].delay=0;
      ops.push({op:'dep',id:taskId,predId:pid,fromType:'FS',toType:'SS',part:t0.part});
    }
    const sim=unbCompute(cl.T,cl.ORDER,C,today);
    if(!predMode){
      succTargets.forEach(sid=>{
        const xr=sim.R[taskId];if(!xr)return;
        const kids=activeLeavesOf(sid).filter(c=>sim.R[c]);
        if(!kids.length)return;
        const effS=Math.min(...kids.map(c=>sim.R[c].s));
        const effE=Math.max(...kids.map(c=>sim.R[c].e));
        if(effS<=xr.e)actualOverlap=Math.max(actualOverlap,C.count(Math.max(xr.s,effS),Math.min(xr.e,effE)));
      });
    }else{
      const pid=blockingPred,pr=sim.R[pid],xr=sim.R[taskId];
      if(pr&&xr&&xr.s<=pr.e)actualOverlap=C.count(Math.max(pr.s,xr.s),Math.min(pr.e,xr.e));
    }
    const msImpact=unbCollectMilestones(taskId,Tm,ORD,R0,sim.R,C,chainInfo);
    const maxMsShift=msImpact.reduce((a,m)=>Math.max(a,m.shift),0);
    const {changes,otherParts}=unbDiffChanges(taskId,Tm,R0,cl.T,sim.R,cl.ORDER,C,{depChanges,movedIds});
    canApply=actualOverlap>0;
    if(canApply){
      changes.forEach(ch=>{
        if(ch.isGroup)return;
        if(movedIds.has(ch.id)){
          const ct=cl.T[ch.id];
          const sOp=ch.s1;
          const durOp=unbOwnDur(ct,C);
          const eOp=unbIsMs(ct)?sOp:Math.min(ch.e1,C.add(sOp,Math.max(1,durOp)-1));
          ops.push({op:'dates',id:ch.id,s:sOp,e:Math.max(sOp,eOp),part:ch.part});
        }else if(unbIsPushedCh(ch)){
          ops.push({op:'dates',id:ch.id,s:ch.s1,e:ch.e1,part:ch.part});
        }
      });
    }else{
      ops.length=0;
    }
    title='병행 전환 (FS → SS, '+actualOverlap+'근무일 겹침)';
    summary=canApply?((predMode?'선행 '+blockingPred+'와 병행':'후속 '+succTargets.join(', ')+'를 SS로 전환')+' · '+actualOverlap+'근무일 겹침 · 마일스톤 '+(maxMsShift>0?'+'+maxMsShift+'일':'유지')):'다른 선행 제약 또는 일정 조건으로 겹칠 수 있는 근무일이 없음 (적용 불가)';
    note='병행 전환 ('+(predMode?blockingPred+' → '+taskId:taskId+' → '+succTargets.join(','))+' FS→SS, '+actualOverlap+'근무일 겹침)';
    params={overlapDays,maxOverlap:maxOv,actualOverlap,targets:predMode?[blockingPred]:succTargets,predMode};
    return {kind,kindLabel:UNB_KIND_LAB[kind],title,summary,note,feasible:!sim.cycles.hasCycle&&actualOverlap>0,canApply,shortfall:0,params,changes,msImpact,maxMsShift,otherParts,cycleSafe:!sim.cycles.hasCycle,ops};
  }

  if(kind==='split'){
    if(isMs||driftDur<2)return null;
    const maxSplit=driftDur-1;
    const isDoingOverdue=t0.status==='doing'&&drift.driftE<=T0;
    let defSplit=Math.max(1,Math.floor(driftDur/2));
    if(t0.status==='doing'&&drift.driftS<=today&&today<drift.driftE){
      defSplit=Math.min(maxSplit,Math.max(1,C.count(drift.driftS,C.prev(today))));
    }else if(isDoingOverdue){
      defSplit=Math.min(maxSplit,Math.max(1,driftDur-1));
    }
    const splitDays=opts.splitDays!=null&&Number.isFinite(+opts.splitDays)?Math.max(1,Math.min(maxSplit,Math.round(+opts.splitDays))):defSplit;
    const remDays0=Math.max(1,driftDur-splitDays);
    const e1=C.add(drift.driftS,splitDays-1);
    let s2=isDoingOverdue?Math.max(C.add(e1,1),T0):C.add(e1,1);
    let e2=isDoingOverdue?C.add(s2,remDays0-1):drift.driftE;
    const newId=unbNextSplitId(cl.T,cl.ORDER,taskId,t0.part,opts.newId,opts.reservedIds);
    // 그룹 소속 업무 분할 시 상위 그룹에 후속 선행(FS/FF)이 걸려 있으면 잔여 업무를 해당 그룹 밖에 두어 1차 종료로 선행을 실제로 해제
    const SM0=unbSuccMap(cl.T,cl.ORDER),K0=unbKidsOf(cl.T,cl.ORDER);
    let topConstrainedAnc='',ancCur=t0.p,ancGuard=0;
    while(ancCur&&cl.T[ancCur]&&ancGuard++<5){
      if((SM0[ancCur]||[]).some(e=>e.type==='FS'||e.type==='FF'))topConstrainedAnc=ancCur;
      ancCur=cl.T[ancCur].p;
    }
    const remParent=topConstrainedAnc?(cl.T[topConstrainedAnc].p||''):(t0.p||'');
    let addAfterId=taskId;
    if(topConstrainedAnc){
      const descIds=new Set([topConstrainedAnc]);
      const collectD=gid=>{(K0[gid]||[]).forEach(c=>{descIds.add(c);collectD(c)})};
      collectD(topConstrainedAnc);
      let lastIdx=cl.ORDER.indexOf(topConstrainedAnc);
      cl.ORDER.forEach((id,i)=>{if(descIds.has(id)&&i>lastIdx)lastIdx=i});
      if(lastIdx>=0)addAfterId=cl.ORDER[lastIdx];
    }
    cl.T[taskId].s=drift.driftS;cl.T[taskId].e=e1;cl.T[taskId].move=0;cl.T[taskId].delay=0;
    const remTask={
      id:newId,part:t0.part,p:remParent,name:t0.name+' (잔여)',owner:t0.owner||'',
      s:s2,e:e2,status:'todo',delay:0,move:0,kind:'',
      deps:[{id:taskId,type:'FS'}],ms:[],note:'',doneDate:'',due0:'',dueAdj:0
    };
    cl.T[newId]=remTask;
    const idx=cl.ORDER.indexOf(addAfterId);
    cl.ORDER.splice(idx>=0?idx+1:cl.ORDER.length,0,newId);
    let sim=unbCompute(cl.T,cl.ORDER,C,today);
    const ffConstrained=!!(sim.R[taskId]&&sim.R[taskId].e>e1);
    if(ffConstrained){
      const a1=sim.R[taskId];
      if(a1.e>=drift.driftE)return null;
      const act1Tmp=Math.max(1,C.count(a1.s,a1.e));
      const remDaysFf=Math.max(1,driftDur-act1Tmp);
      s2=isDoingOverdue?Math.max(C.add(a1.e,1),T0):C.add(a1.e,1);
      e2=isDoingOverdue?C.add(s2,remDaysFf-1):Math.max(s2,drift.driftE);
      cl.T[taskId].s=a1.s;cl.T[taskId].e=a1.e;
      remTask.s=s2;remTask.e=e2;
      sim=unbCompute(cl.T,cl.ORDER,C,today);
    }
    const act1=sim.R[taskId],act2=sim.R[newId];
    const act1S=act1?act1.s:drift.driftS,act1E=act1?act1.e:e1;
    const act2S=act2?act2.s:s2,act2E=act2?act2.e:e2;
    const act1Days=Math.max(1,C.count(act1S,act1E));
    const actRemDays=Math.max(1,C.count(act2S,act2E));
    const msImpact=unbCollectMilestones(taskId,Tm,ORD,R0,sim.R,C,chainInfo);
    const maxMsShift=msImpact.reduce((a,m)=>Math.max(a,m.shift),0);
    const {changes,otherParts}=unbDiffChanges(taskId,Tm,R0,cl.T,sim.R,cl.ORDER,C,{newAfterId:addAfterId});
    ops.push({op:'dates',id:taskId,s:act1S,e:act1E,part:t0.part});
    ops.push({op:'add',id:newId,afterId:addAfterId,originId:taskId,part:t0.part,task:Object.assign({},remTask,{s:act2S,e:act2E})});
    changes.forEach(ch=>{if(!ch.isTarget&&!ch.isNew&&unbIsPushedCh(ch))ops.push({op:'dates',id:ch.id,s:ch.s1,e:ch.e1,part:ch.part})});
    const splitSuccPush=changes.filter(c=>!c.isTarget&&!c.isNew&&unbIsPushedCh(c)).length;
    const splitWorsened=maxMsShift>drift.maxMsShift;
    title='업무 나누기 (1차 '+act1Days+'일 / 잔여 '+actRemDays+'일)';
    const phaseNote=splitWorsened?' (마일스톤 추가 지연)':(ffConstrained?' (선행 제약 반영)':(splitSuccPush===0?'로 후속 선행 해제':''));
    summary='1차 '+unbFmt(act1E)+' 종료'+phaseNote+' · 잔여('+newId+') '+unbFmt(act2S)+'~'+unbFmt(act2E)+' · 마일스톤 '+(maxMsShift>0?'+'+maxMsShift+'일':'유지');
    note='업무 나누기 (1차 '+unbFmt(act1S)+'~'+unbFmt(act1E)+', 잔여 '+newId+' '+unbFmt(act2S)+'~'+unbFmt(act2E)+')';
    params={splitDays,actualSplitDays:act1Days,maxSplit,remDays:actRemDays,newId};
    return {kind,kindLabel:UNB_KIND_LAB[kind],title,summary,note,feasible:!sim.cycles.hasCycle&&!splitWorsened,canApply:true,shortfall:0,params,changes,msImpact,maxMsShift,otherParts,cycleSafe:!sim.cycles.hasCycle,ops};
  }
  return null;
}
function unbGeneratePlans(taskId,Tm,ORD,cal,today,opts){
  opts=opts||{};
  const C=unbMakeCal(cal);
  const base=unbCompute(Tm,ORD,C,today);
  const R0=base.R,t0=Tm[taskId],r0=R0[taskId];
  if(!t0||!r0||r0.grp)return null;
  const chainInfo=unbChain(taskId,Tm,ORD,R0,C);
  const drift=unbDrift(taskId,Tm,ORD,C,today,R0,chainInfo);
  const freeFloat=unbFreeFloat(taskId,Tm,ORD,R0,C);
  const kinds=['shorten','push','deadline','parallel','split'];
  const keys=['A','B','C','D','E'];
  const plans=[];
  kinds.forEach(k=>{
    const p=unbEvalPlan(k,taskId,Tm,ORD,C,today,R0,drift,chainInfo,opts[k]||{});
    if(p){p.key=keys[plans.length]||('P'+(plans.length+1));plans.push(p)}
  });
  return {
    taskId,
    block:{id:t0.id,name:t0.name,part:t0.part,owner:t0.owner||'',s:r0.s,e:r0.e,S:r0.S,E:r0.E,status:t0.status,late:drift.lateDays,workLate:drift.workLate,endShift:r0.endShift,isMs:unbIsMs(t0)},
    R0,drift,chain:chainInfo,freeFloat,plans,cycles:base.cycles
  };
}
function unbProjectOverview(projName,Tm,ORD,cal,today,blkItems){
  const C=unbMakeCal(cal),base=unbCompute(Tm,ORD,C,today),R0=base.R;
  const msMap=Object.create(null);
  const ranked=(blkItems||[]).map(it=>{
    const ch=unbChain(it.id,Tm,ORD,R0,C);
    const dr=unbDrift(it.id,Tm,ORD,C,today,R0,ch);
    const score=(it.kind==='overdue'?10000:it.kind==='unstarted'?5000:it.kind==='waiting'?2000:500)+(it.lateDays||0)*20+(dr.slipWork||0)*15+(it.endShift||0)*10+(it.succCnt||0)*2;
    dr.milestones.forEach(m=>{
      const key=m.taskId+':'+m.name+':'+m.baseDate;
      const g=msMap[key]=msMap[key]||{id:m.id,taskId:m.taskId,name:m.name,key:m.key,baseDate:m.baseDate,maxShift:0,simDate:m.baseDate,blockers:[]};
      if(m.shift>g.maxShift){g.maxShift=m.shift;g.simDate=m.simDate}
      if(!g.blockers.some(b=>b.id===it.id))g.blockers.push({id:it.id,name:it.name,part:it.part,shift:m.shift,lateDays:it.lateDays||0});
    });
    return Object.assign({},it,{score,slipWork:dr.slipWork,maxMsShift:dr.maxMsShift,msCount:dr.milestones.length});
  }).sort((a,z)=>z.score-a.score||z.lateDays-a.lateDays||z.endShift-a.endShift||a.id.localeCompare(z.id));
  const commonMilestones=Object.values(msMap).sort((a,z)=>(z.blockers.length-a.blockers.length)||(z.maxShift-a.maxShift)||(a.baseDate-z.baseDate));
  return {project:projName,items:ranked,commonMilestones,sharedCount:commonMilestones.filter(m=>m.blockers.length>=2).length};
}
/* === UNBLOCK_SIM_END === */

/* ---------- 협의 요청 상태 · 알림 · 요청함 (T012 · API_UNBLOCK.md 3절) ---------- */
let REQ_LIST_SEQ=0,REQ_INBOX_LOAD_SEQ=0,REQ_ACK_INFLIGHT=0,REQ_INBOX_STATE={tab:'recv',tabExplicit:false,part:'',project:'',focusId:'',inline:null,busy:false,msg:'',lastApplied:null,scrolledFocus:false};
const REQ_SAVING_IDS=new Set();
let REQ_SEND_STATE=null;
function reqNormCount(c){
  const parts=Object.create(null);
  if(!c||typeof c!=='object')return {answer:0,unread:0,back:0,parts};
  if(c.parts&&typeof c.parts==='object'){
    Object.keys(c.parts).forEach(p=>{
      const x=c.parts[p];
      if(x&&typeof x==='object')parts[p]={unread:Math.max(0,+x.unread||0),wait:Math.max(0,+x.wait||0)};
    });
  }
  return {answer:Math.max(0,+c.answer||0),unread:Math.max(0,+c.unread||0),back:Math.max(0,+c.back||0),parts};
}
function reqHasAny(c){
  if(!c)return false;
  if(c.answer>0||c.unread>0||c.back>0)return true;
  return Object.keys(c.parts||{}).some(p=>Object.prototype.hasOwnProperty.call(c.parts,p)&&c.parts[p]&&c.parts[p].wait>0);
}
function reqUpdateCount(cnt,autoLoad){
  if(typeof EXTERNAL!=='undefined'&&EXTERNAL)return;
  if(REQ_SAVING_IDS.size>0||REQ_ACK_INFLIGHT>0)return;   // T010 V1R2-10: 확인 완료 전송 중 구 서버 개수로 덮어쓰기 · 점멸 부활 · 실패 이중 가산 차단
  if(cnt&&typeof cnt==='object')REQ_COUNT=reqNormCount(cnt);
  reqRenderTopBtn();
  if(REQ_COUNT&&!reqHasAny(REQ_COUNT)){
    REQ_LIST_SEQ++;
    REQ_CACHE={loaded:false,recv:[],sent:[],others:[],at:0};
    return;
  }
  if(autoLoad&&REQ_COUNT&&reqHasAny(REQ_COUNT))reqRefreshList(true);
}
function reqInvalidateOnData(){
  if(typeof EXTERNAL!=='undefined'&&EXTERNAL)return;
  if(REQ_CACHE.loaded||(REQ_COUNT&&reqHasAny(REQ_COUNT)))reqRefreshList(true);
}
let REQ_PART_USERS=Object.create(null),REQ_LAST_SILENT_AT=0;
function reqSetPartUsers(map){
  if(!map||typeof map!=='object')return;
  REQ_PART_USERS=Object.assign(Object.create(null),map);
}
async function reqRefreshList(silent,force){
  if((typeof EXTERNAL!=='undefined'&&EXTERNAL)||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY)))return null;
  if(silent&&!force&&REQ_CACHE.loaded&&Date.now()-REQ_LAST_SILENT_AT<3000)return null;
  if(silent)REQ_LAST_SILENT_AT=Date.now();
  const seq=++REQ_LIST_SEQ,myGen=typeof BRD_SESSION_GEN==='number'?BRD_SESSION_GEN:0,tS=performance.now();
  try{
    const r=await api('req_list',{},{flow:silent?'협의 알림 (자동)':'협의 요청 목록',bg:!!silent});
    if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return null;
    if(seq!==REQ_LIST_SEQ)return null;
    const ms=Math.round(performance.now()-tS);
    if(!silent&&typeof perfFlow==='function')perfFlow('협의 요청 목록',1,ms,ms,'목록 갱신',ms);
    else if(silent&&typeof perfFlow==='function')perfFlow('협의 알림 (자동)',1,0,0,'배경 갱신',ms);
    if(r.partUsers&&typeof r.partUsers==='object')reqSetPartUsers(r.partUsers);
    REQ_CACHE={
      loaded:true,
      recv:Array.isArray(r.recv)?r.recv:[],
      sent:Array.isArray(r.sent)?r.sent:[],
      others:Array.isArray(r.others)?r.others:[],
      at:Date.now()
    };
    // 진행 중인 낙관 확인 완료(REQ_SAVING_IDS)가 있으면 덮어쓰지 않고 유지
    if(REQ_SAVING_IDS.size)reqPatchCacheAck([...REQ_SAVING_IDS],new Date().toISOString());
    if(r.reqCount&&!REQ_SAVING_IDS.size)REQ_COUNT=reqNormCount(r.reqCount);
    reqRenderTopBtn();
    const rsDlg=$('reqsend');if(rsDlg&&rsDlg.open&&REQ_SEND_STATE&&!REQ_SEND_STATE.sentTalk)reqSendRender();
    if(view==='home'||view==='board')render();
    return r;
  }catch(e){
    if(!silent)throw e;
    return null;
  }
}
function reqAllCached(){
  if(!REQ_CACHE.loaded)return [];
  const seen=new Set(),out=[];
  [REQ_CACHE.recv,REQ_CACHE.sent,REQ_CACHE.others].forEach(arr=>{
    (arr||[]).forEach(x=>{if(x&&x.id&&!seen.has(x.id)){seen.add(x.id);out.push(x)}});
  });
  return out;
}
function reqPartStatus(part,proj){
  if(typeof EXTERNAL!=='undefined'&&EXTERNAL)return null;
  if(!REQ_COUNT&&!REQ_CACHE.loaded)return null;
  const myPart=Array.isArray(PERMS.parts)&&PERMS.parts.indexOf(part)>=0;
  let unread=0,wait=0,mineUnread=0,mineWait=0,globalFallback=false;
  const gp=REQ_COUNT&&REQ_COUNT.parts&&Object.prototype.hasOwnProperty.call(REQ_COUNT.parts,part)?REQ_COUNT.parts[part]:null;
  if(REQ_CACHE.loaded){
    const all=reqAllCached().filter(x=>x.state==='요청'&&x.toPart===part&&(!proj||x.project===proj));
    all.forEach(x=>{
      wait++;if(!x.ack)unread++;
      if(x.mine&&x.mine.recv){mineWait++;if(!x.ack)mineUnread++}
    });
    // 다른 사람/파트끼리 주고받아 내 req_list(recv/sent)에는 없지만 REQ_COUNT.parts에는 있는 건 보완 (비관리자)
    if(!PERMS.all&&gp){
      const knownAll=reqAllCached().filter(x=>x.state==='요청'&&x.toPart===part).length;
      if(gp.wait>knownAll){
        wait+=gp.wait-knownAll;
        globalFallback=true;
        const knownUn=reqAllCached().filter(x=>x.state==='요청'&&x.toPart===part&&!x.ack).length;
        if(gp.unread>knownUn)unread+=gp.unread-knownUn;
      }
    }
  }else if(gp){
    unread=gp.unread||0;
    wait=gp.wait||0;
    globalFallback=!!proj;
    if(myPart){
      const myUnreadParts=PERMS.parts.filter(p=>Object.prototype.hasOwnProperty.call(REQ_COUNT.parts,p)&&REQ_COUNT.parts[p]&&REQ_COUNT.parts[p].unread>0);
      const myWaitParts=PERMS.parts.filter(p=>Object.prototype.hasOwnProperty.call(REQ_COUNT.parts,p)&&REQ_COUNT.parts[p]&&REQ_COUNT.parts[p].wait>0);
      const myUnreadSum=myUnreadParts.reduce((a,p)=>a+(REQ_COUNT.parts[p].unread||0),0);
      const myWaitSum=myWaitParts.reduce((a,p)=>a+(REQ_COUNT.parts[p].wait||0),0);
      if(myUnreadParts.length<=1||REQ_COUNT.unread>=myUnreadSum)mineUnread=REQ_COUNT.unread>0?Math.min(unread,REQ_COUNT.unread):0;
      if(myWaitParts.length<=1||REQ_COUNT.answer>=myWaitSum)mineWait=REQ_COUNT.answer>0?Math.min(wait,REQ_COUNT.answer):0;
    }
  }
  if(!wait)return null;
  const mine=mineWait>0;
  const blink=mineUnread>0;
  const shortLabel=blink?('✉ '+mineUnread):(mine?('✉ 답 대기 '+mineWait):('✉ '+wait));
  const tip=part+' 앞으로 온 협의 요청 '+wait+'건'+(globalFallback?' (전체 사업 기준)':'')+(mine?(mineUnread?' (내 미확인 '+mineUnread+'건)':' (확인함 · 답 대기 '+mineWait+'건)'):(unread?' (미확인 '+unread+'건)':' (모두 확인함 · 답 대기)'))+' · 누르면 요청함을 엽니다';
  return {unread,wait,mineUnread,mineWait,mine,blink,shortLabel,tip};
}
function reqPartMailEl(part,proj){
  const st=reqPartStatus(part,proj);
  if(!st)return null;
  const b=el('button','req-mail '+(st.blink?'blink':(st.mine?'wait':'other')),esc(st.shortLabel));
  b.type='button';b.dataset.reqPart=part;if(proj)b.dataset.reqProj=proj;
  b.title=st.tip;b.setAttribute('aria-label',st.tip);
  b.onclick=ev=>{ev.stopPropagation();openReqInbox({part:part,project:proj||''})};
  return b;
}
function reqRenderTopBtn(){
  const b=$('reqbtn');if(!b)return;
  if((typeof EXTERNAL!=='undefined'&&EXTERNAL)||!PERMS||!PERMS.name){b.hidden=true;return}
  b.hidden=false;
  const c=REQ_COUNT||{answer:0,unread:0,back:0,parts:{}};
  b.className='req-topbtn req-mail'+(c.unread>0?' blink':c.answer>0?' wait':c.back>0?' back':'');
  const bits=[];
  if(c.unread>0)bits.push('새 요청 '+c.unread);
  else if(c.answer>0)bits.push('답 대기 '+c.answer);
  if(c.back>0)bits.push('답변 '+c.back);
  b.textContent='✉ '+(bits.length?bits.join(' · '):'요청함');
  b.title='협의 요청함'+(bits.length?' ('+bits.join(', ')+')':'');
}
function reqOriginBlockId(group){
  const m=String(group||'').match(/^UB:([^:]+):/);
  return m?m[1]:'';
}
function reqElapsedDays(at,now){
  const d=unbDay(String(at||'').slice(0,10));
  if(!Number.isFinite(d))return 1;
  return Math.max(1,now-d+1);
}
function reqTaskMeta(proj,taskId,waitPreds,now){
  if(!REQ_CACHE.loaded)return null;
  const predSet=new Set((waitPreds||[]).map(w=>w.id));
  const pending=[],reply=[];
  let overdueDue=null;
  (REQ_CACHE.sent||[]).forEach(r=>{
    if(!r||r.project!==proj)return;
    const orig=reqOriginBlockId(r.group);
    const hit=orig===taskId||(r.task&&r.task.id===taskId)||(r.task&&predSet.has(r.task.id));
    if(!hit)return;
    if(r.state==='요청'){
      const elp=reqElapsedDays(r.at,now);
      pending.push({id:r.id,toPart:r.toPart,toName:r.toName||'',due:r.due||'',elapsedDays:elp,taskId:r.task&&r.task.id||''});
      if(r.due){
        const dd=unbDay(r.due);
        if(Number.isFinite(dd)&&dd<now){
          const days=now-dd;
          if(!overdueDue||days>overdueDue.days)overdueDue={reqId:r.id,part:r.toPart,due:r.due,days};
        }
      }
    }else if((r.state==='수락'||r.state==='거절'||r.state==='대안'||r.state==='적용됨')&&!r.seen){
      reply.push({id:r.id,toPart:r.toPart,state:r.state,group:r.group||'',answer:r.answer||null});
    }
  });
  if(!pending.length&&!reply.length)return null;
  return {pending,reply,overdueDue};
}
function reqTaskDotInfo(proj,taskId){
  if(!REQ_CACHE.loaded)return null;
  const hit=reqAllCached().filter(r=>r&&r.project===proj&&r.state==='요청'&&((r.task&&r.task.id===taskId)||reqOriginBlockId(r.group)===taskId));
  if(!hit.length)return null;
  const r=hit[0],elp=reqElapsedDays(r.at,NOW);
  return {count:hit.length,tip:'협의 중 ('+r.toPart+', '+elp+'일째'+(r.due?' · 회신 희망 '+r.due:'')+')'};
}

/* ---------- 막힌 업무 풀기 창 (T012 항목 1 ~ 6) ---------- */
let UNB=null,UNB_AI_SEQ=0,UNB_GROUP_SEQ=0;
function unbMemoStamp(){
  const s=iso(NOW);
  return s.slice(2,4)+'.'+s.slice(5,7)+'.'+s.slice(8,10);
}
function unbAppendMemo(t,reason){
  const line='조정 '+unbMemoStamp()+' : '+String(reason||'일정 조정').trim();
  const cur=String(t.note||'').trim();
  t.note=cur?cur+'\n'+line:line;
}
function unbReservedIds(){
  const s=new Set();
  if(typeof NODATE!=='undefined'&&Array.isArray(NODATE)){
    NODATE.forEach(r=>{
      if(r.id)s.add(String(r.id).trim());
      if(typeof parseDeps==='function')parseDeps(r.deps).forEach(d=>s.add(d.id));
      if(r.p)s.add(String(r.p).trim());
    });
  }
  if(typeof ORDER!=='undefined'&&typeof T!=='undefined'){
    ORDER.forEach(i=>{
      if(T[i]&&T[i].rd&&typeof parseDeps==='function')parseDeps(T[i].rd).forEach(d=>s.add(d.id));
    });
  }
  return s;
}
function unbUiPlanOpts(baseOpts,taskId){
  const o=Object.assign({},baseOpts||{});
  const t0=T[taskId];
  const sp=Object.assign({},o.split||{});
  sp.reservedIds=unbReservedIds();
  if(t0&&typeof nextId==='function')sp.newId=nextId(t0.part);
  o.split=sp;
  return o;
}
function unbEnsureProject(projName,onReady){
  if(!projName||projName===project){onReady();return}
  if(PROJECTS.indexOf(projName)<0){
    uiNote('"'+projName+'" 사업을 찾을 수 없습니다 (이름이 바뀌었거나 삭제되었습니다).');
    return;
  }
  if(saving){setSave('저장이 끝난 뒤 다른 사업의 막힌 업무를 여세요.',true);return}
  const doSwitch=()=>{
    project=projName;$('proj').value=projName;
    openProject(false,view==='home');
    setSavedState();
    onReady();
  };
  if(dirty()){
    const from=project;
    uiAsk('"'+from+'"에 저장하지 않은 변경이 있습니다. 버리고 "'+projName+'"의 막힌 업무를 열까요?',{ok:'버리고 열기'}).then(ok=>{
      if(!ok||project!==from||saving||PROJECTS.indexOf(projName)<0)return;
      doSwitch();
    });
    return;
  }
  doSwitch();
}
function openUnblock(projName,taskId,extraOpts){
  if(typeof EXTERNAL!=='undefined'&&EXTERNAL)return;
  const p=projName||project;
  if(!p)return;
  unbEnsureProject(p,()=>{
    if(!T[taskId]||isGrp(taskId)){uiNote('선택한 업무를 찾지 못했습니다.');return}
    UNB_AI_SEQ++;
    const baseOpts=Object.assign({},extraOpts&&extraOpts.planOpts||{});
    const alt=extraOpts&&extraOpts.altDates||null;
    if(alt&&alt.e&&alt.taskId===taskId&&!baseOpts.deadline)baseOpts.deadline={newEnd:alt.e};
    const sim=unbGeneratePlans(taskId,T,ORDER,C,TODAY,unbUiPlanOpts(baseOpts,taskId));
    if(!sim||!sim.plans.length){uiNote('이 업무에 대한 조정안을 계산할 수 없습니다.');return}
    const altPlan=(alt&&alt.taskId===taskId)?sim.plans.find(x=>x.kind==='deadline'):null;
    UNB={
      mode:'single',project:project,taskId:taskId,
      sim:sim,planOpts:Object.assign({},baseOpts),
      selKey:altPlan?altPlan.key:sim.plans[0].key,
      planRev:0,
      partialAppliedKey:'',partialAppliedPlan:null,
      ai:null,aiBusy:false,aiErr:'',aiStale:false,aiAnswer:'',
      consultList:null,consultPlan:null,consultAiTalk:null,
      fromHome:view==='home'
    };
    const ctl=uiWin({
      id:'unb',title:'막힌 업무 풀기 : '+taskId+' '+T[taskId].name,cls:'uiw-unb',
      isDirty:()=>!!(UNB&&UNB.aiAnswer&&UNB.aiAnswer.trim()),
      onClose:()=>{UNB_AI_SEQ++}
    });
    if(alt&&alt.s&&alt.e){
      const altTxt='상대방('+(alt.part||'')+(alt.by?' '+alt.by:'')+') 대안 회신 : '+(alt.taskId||'')+' '+alt.s+' ~ '+alt.e+(alt.note?' ("'+alt.note+'")':'')+(alt.taskId===taskId?' · 마감 조정안에 자동 반영했습니다.':'');
      const altBtns=[];
      if(alt.taskId&&alt.taskId!==taskId&&T[alt.taskId]&&!isGrp(alt.taskId)){
        altBtns.push({text:'대안 대상('+alt.taskId+') 바로 풀기',cls:'primary',onClick:()=>openUnblock(project,alt.taskId,{altDates:alt})});
      }
      ctl.showBand(altTxt,'warn',altBtns);
    }else if(extraOpts&&extraOpts.bandMsg)ctl.showBand(extraOpts.bandMsg,extraOpts.bandKind||'warn');
    unbRender();
  });
}
function unbPickBestOverviewProject(){
  if(!PROJECTS.length)return '';
  const countBlk=p=>{
    const rows=p===project?null:ALL.filter(r=>r.project===p);
    const b=p===project?{T,ORDER}:build(rows);
    const R=computeOf(b.T,b.ORDER,TODAY);
    return classifyBlocked(p,b,R,TODAY).all.length;
  };
  if(project&&PROJECTS.indexOf(project)>=0&&countBlk(project)>0)return project;
  let best=project&&PROJECTS.indexOf(project)>=0?project:PROJECTS[0],bestN=-1;
  PROJECTS.forEach(p=>{const n=countBlk(p);if(n>bestN){bestN=n;best=p}});
  return best;
}
function openUnblockOverview(projName){
  if(typeof EXTERNAL!=='undefined'&&EXTERNAL)return;
  const p=projName||unbPickBestOverviewProject();
  if(!p)return;
  unbEnsureProject(p,()=>{
    UNB_AI_SEQ++;
    UNB={mode:'overview',project:project,taskId:'',sim:null,planOpts:{},selKey:'',planRev:0,partialAppliedKey:'',partialAppliedPlan:null,ai:null,aiBusy:false,aiErr:'',aiStale:false,aiAnswer:'',consultList:null,consultPlan:null,consultAiTalk:null,fromHome:view==='home'};
    uiWin({id:'unb',title:'막힌 업무 한꺼번에 보기 : '+project,cls:'uiw-unb',isDirty:()=>false,onClose:()=>{UNB_AI_SEQ++}});
    unbRender();
  });
}
function unbCtrlNoteText(p){
  if(p.kind==='shorten')return '최대 '+p.params.maxCut+'일'+(p.params.needCut>0?' · '+(p.msImpact.length?'마일스톤':'기한')+' 유지 필요 '+p.params.needCut+'일':'');
  if(p.kind==='push')return '새 종료 '+p.params.targetEnd;
  if(p.kind==='deadline')return p.params.freeLimit?'후속 무영향 최대 '+p.params.freeLimit:'후속 제약 없음';
  if(p.kind==='parallel')return '실제 겹침 '+p.params.actualOverlap+'근무일';
  if(p.kind==='split')return '잔여 '+p.params.remDays+'근무일 ('+p.params.newId+')';
  return '';
}
function unbFillCardHead(ch,p,aiPickKey){
  ch.replaceChildren();
  ch.append(el('span','unb-card-k',esc(p.key)),el('b','',esc(p.kindLabel)),el('span','note',esc(p.title)));
  if(aiPickKey===p.key)ch.append(el('span','pill doing','AI 권고'));
  if(p.shortfall>0)ch.append(el('span','pill late',esc(p.shortfall+'일 모자람')));
  else if(p.msImpact.length===0)ch.append(el('span','pill todo','마일스톤 없음'));
  else if(p.maxMsShift===0)ch.append(el('span','pill done','마일스톤 유지'));
  else ch.append(el('span','pill push',esc('마일스톤 +'+p.maxMsShift+'일')));
}
function unbPlanApplyStats(plan){
  const out={editableCount:0,consultCount:0,editIds:new Set(),consultIds:new Set()};
  if(!plan||!UNB)return out;
  const splitTargetBlocked=plan.kind==='split'&&(!T[UNB.taskId]||!canEdit(T[UNB.taskId])||!canPart(T[UNB.taskId].part));
  (plan.ops||[]).forEach(op=>{
    if(splitTargetBlocked){
      if(op.op==='add'){out.consultIds.add(op.id);return}
      const t=T[op.id];
      if(op.id===UNB.taskId||(t&&!canEdit(t)))out.consultIds.add(op.id);
      return;
    }
    if(op.op==='add'){
      if(canPart(op.part))out.editIds.add(op.id);
      else out.consultIds.add(op.id);
      return;
    }
    const t=T[op.id];if(!t)return;
    if(canEdit(t))out.editIds.add(op.id);
    else out.consultIds.add(op.id);
  });
  out.editableCount=out.editIds.size;
  out.consultCount=out.consultIds.size;
  return out;
}
function unbFillCardBody(cb,p,isSel){
  cb.replaceChildren();
  const stInfo=unbPlanApplyStats(p);
  if(p.changes.length){
    const tab=el('table','unb-tab');
    tab.innerHTML='<thead><tr><th>업무</th><th>파트</th><th>전 → 후</th><th>변동</th><th>처리</th></tr></thead><tbody></tbody>';
    const tb=tab.querySelector('tbody');
    p.changes.slice(0,isSel?10:4).forEach(c=>{
      const tr=el('tr');
      const tag=c.isNew?' (신규)':(c.depChange?' ['+c.depChange+']':'');
      const canDo=c.isNew?canPart(c.part):(T[c.id]?canEdit(T[c.id]):canPart(c.part));
      const modeCell=el('td');
      const needC=stInfo.consultIds.has(c.id)||!canDo;
      modeCell.append(el('span','pill '+(needC?'push':'done'),needC?'협의 필요':'즉시 반영'));
      tr.append(
        el('td','',esc(c.id+' '+c.name+tag)),
        el('td','',esc(c.part)),
        el('td','mono',esc(c.isNew?('신규 '+unbFmt(c.s1)+'~'+unbFmt(c.e1)):(unbFmt(c.s0)+'~'+unbFmt(c.e0)+' → '+unbFmt(c.s1)+'~'+unbFmt(c.e1)))),
        el('td','mono',esc(c.isNew?(c.days+'일'):(c.days>0?'+'+c.days+'일':c.days+'일'))),
        modeCell
      );
      tb.append(tr);
    });
    if(p.changes.length>(isSel?10:4)){
      const tr=el('tr');tr.innerHTML='<td colspan="5" class="note">외 '+(p.changes.length-(isSel?10:4))+'건</td>';tb.append(tr);
    }
    cb.append(tab);
  }
  const ft=el('div','unb-card-foot');
  ft.append(
    el('span','',esc('마일스톤 영향 : '+(p.maxMsShift>0?'+'+p.maxMsShift+'근무일':'0일'))),
    el('span','',esc('즉시 반영 '+stInfo.editableCount+'건 · 협의 필요 '+stInfo.consultCount+'건'+(p.otherParts.length?' ('+p.otherParts.map(x=>x.part).join(', ')+')':'')))
  );
  cb.append(ft);
}
function unbFillConsult(wrap,plan){
  wrap.replaceChildren();
  if(!UNB||!UNB.consultList||!UNB.consultList.length)return;
  const cb=el('div','unb-consult');
  cb.append(el('b','','협의 필요 목록 (편집 권한 없는 다른 파트 '+UNB.consultList.length+'건)'));
  const blockT=T[UNB.taskId];
  const myFromPart=PERMS.all?'':(blockT&&canPart(blockT.part)?blockT.part:(PERMS.parts[0]||''));
  const sendable=UNB.consultList.filter(c=>c&&!c.isNew&&!c.isGroup&&T[c.id]&&(PERMS.all||!myFromPart||T[c.id].part!==myFromPart)&&(c.rawS0!==c.s1Iso||c.rawE0!==c.e1Iso));
  const nonSend=UNB.consultList.filter(c=>sendable.indexOf(c)<0);
  UNB.consultList.forEach(c=>{
    if(c.isNew){
      cb.append(el('div','',esc('· ['+c.part+'] '+c.id+' '+c.name+' (신규 잔여) : '+c.s1Iso+' ~ '+c.e1Iso)));
      return;
    }
    const extra=(c.isGroup?' (그룹)':'')+(c.depChange?' ['+c.depChange+']':'');
    const rng=(c.rawS0!==c.s1Iso||c.rawE0!==c.e1Iso)?(' : '+c.s0Iso+' ~ '+c.e0Iso+' → '+c.s1Iso+' ~ '+c.e1Iso):' : 날짜 변동 없음';
    cb.append(el('div','',esc('· ['+c.part+'] '+c.id+' '+c.name+extra+rng)));
  });
  const btnRow=el('div','rowx');btnRow.style.marginTop='6px';
  if(sendable.length&&(PERMS.all||PERMS.parts.length)){
    btnRow.append(uiBtn('협의 요청 보내기 ('+sendable.length+'건)','primary',()=>openReqSend({project:UNB.project,blockId:UNB.taskId,plan:UNB.consultPlan||plan,items:sendable,aiTalkOverride:UNB.consultAiTalk})));
  }
  if(nonSend.length||UNB.consultList.some(c=>c&&!c.isNew&&c.depChange)){
    const manualItems=UNB.consultList.filter(c=>c&&(sendable.indexOf(c)<0||(!c.isNew&&c.depChange)));
    const hasNew=manualItems.some(c=>c.isNew);
    const hasSendableDep=sendable.some(c=>c&&!c.isNew&&c.depChange);
    const hasDepOrGrp=manualItems.some(c=>!c.isNew);
    const copyTxt=UNB.project+' 협의 요청 ('+UNB.taskId+'):\n'+manualItems.map(c=>c.isNew?('· ['+c.part+'] '+c.id+' '+c.name+' (신규 잔여) '+c.s1Iso+' ~ '+c.e1Iso):('· ['+c.part+'] '+c.id+' '+c.name+(c.isGroup?' (그룹)':'')+(c.depChange?' ['+c.depChange+']':'')+(sendable.indexOf(c)>=0?(' ('+c.s0Iso+'~'+c.e0Iso+' → '+c.s1Iso+'~'+c.e1Iso+')'):''))).join('\n');
    const noteMsg=hasSendableDep?'연결 전환(FS → SS)은 협의 요청 수락으로 자동 바뀌지 않습니다. 상대 파트 담당자가 연결을 직접 SS로 바꾸도록 아래 내용 복사나 요청 문구로 함께 전달해 주세요.':(hasNew&&hasDepOrGrp?'신규 잔여 업무 · 연결 변경(FS → SS) · 그룹 항목은 정식 협의 요청 대신 아래 내용 복사로 전달해 주세요.':(hasNew?'신규 잔여 업무 분할은 정식 협의 요청으로 보낼 수 없어 아래 내용 복사로 전달해 주세요.':'날짜 변동 없는 연결 변경(FS → SS) · 그룹 항목은 정식 협의 요청 대신 아래 내용 복사로 전달해 주세요.'));
    cb.append(el('div','note',noteMsg));
    btnRow.append(uiBtn('협의 내용 복사','',()=>copyText(copyTxt,'협의 내용을 복사했습니다.')));
  }
  if(btnRow.childNodes.length)cb.append(btnRow);
  wrap.append(cb);
}
function unbOtherSendableTargets(plan,b){
  if(!plan)return [];
  const opIds=new Set((plan.ops||[]).filter(o=>o&&o.op!=='add').map(o=>o.id));
  const blockT=UNB&&T[UNB.taskId];
  const myFromPart=PERMS.all?'':(blockT&&canPart(blockT.part)?blockT.part:(PERMS.parts[0]||''));
  return plan.changes.filter(c=>c&&!c.isNew&&!c.isGroup&&T[c.id]&&opIds.has(c.id)&&(c.part!==b.part||!canEdit(T[c.id]))&&(!myFromPart||c.part!==myFromPart)&&(c.rawS0!==c.s1Iso||c.rawE0!==c.e1Iso));
}
function unbSyncActs(acts,plan){
  if(!acts||!UNB||!UNB.sim||!plan)return;
  const b=UNB.sim.block;
  const stInfo=unbPlanApplyStats(plan);
  const apBtn=acts.querySelector('.unb-apply-btn');
  if(apBtn){
    const already=UNB.partialAppliedKey&&UNB.partialAppliedKey===plan.key;
    const noOps=stInfo.editableCount===0&&stInfo.consultCount===0;
    apBtn.disabled=!plan.cycleSafe||plan.canApply===false||!!already||noOps;
    if(stInfo.editableCount>0&&stInfo.consultCount>0)apBtn.textContent='내 파트 '+stInfo.editableCount+'건 적용 (나머지 '+stInfo.consultCount+'건 협의)';
    else if(stInfo.editableCount===0&&stInfo.consultCount>0)apBtn.textContent='협의 필요 목록 보기 ('+stInfo.consultCount+'건)';
    else if(stInfo.editableCount>0)apBtn.textContent='이 안으로 적용 ('+stInfo.editableCount+'건)';
    else apBtn.textContent='이 안으로 적용';
    apBtn.title=already?'이 안은 이미 내 파트에 반영했습니다. 숫자를 바꾸거나 다른 안을 고르면 다시 적용할 수 있습니다.':(plan.canApply===false?'이 안은 적용할 수 없습니다.':(noOps?'적용할 변경 사항이 없습니다.':''));
  }
  const reqBtn=acts.querySelector('.unb-reqsend-btn');
  if(reqBtn){
    const hasConsult=!!(UNB.consultList&&UNB.consultList.length);
    const otherTargets=hasConsult?[]:unbOtherSendableTargets(plan,b);
    const show=!hasConsult&&otherTargets.length>0&&(PERMS.all||PERMS.parts.length);
    reqBtn.hidden=!show;
    if(show)reqBtn.textContent='협의 요청 보내기 ('+otherTargets.length+'건)';
  }
}
function unbSyncDynamicUI(changedKind,fromInput){
  const d=$('unb'),ctl=d&&d._uiw;
  if(!ctl||!UNB||UNB.mode!=='single'||!UNB.sim)return;
  const s=UNB.sim,plan=unbCurPlan();
  const aiPickKey=UNB.ai&&UNB.ai.pick?UNB.ai.pick.key:'';
  s.plans.forEach(p=>{
    const card=ctl.body.querySelector('.unb-card[data-plan-kind="'+p.kind+'"]');
    if(!card)return;
    const isSel=!!(plan&&plan.key===p.key);
    card.classList.toggle('sel',isSel);
    card.setAttribute('aria-pressed',String(isSel));
    const ch=card.querySelector('.unb-card-h');
    if(ch)unbFillCardHead(ch,p,aiPickKey);
    const sm=card.querySelector('.unb-card-sum');
    if(sm)sm.textContent=p.summary;
    const cn=card.querySelector('.unb-ctrl-note');
    if(cn)cn.textContent=unbCtrlNoteText(p);
    if(!fromInput&&changedKind===p.kind){
      const inp=card.querySelector('.unb-card-ctrl input');
      if(inp){
        const val=p.kind==='shorten'?String(p.params.cutDays):p.kind==='push'?String(p.params.pushDays):p.kind==='deadline'?p.params.newEnd:p.kind==='parallel'?String(p.params.overlapDays):String(p.params.splitDays);
        if(inp.value!==val)inp.value=val;
      }
    }
    const cb=card.querySelector('.unb-card-body');
    if(cb)unbFillCardBody(cb,p,isSel);
  });
  const miniWrap=ctl.body.querySelector('.unb-mini-wrap');
  if(miniWrap&&plan)miniWrap.replaceChildren(unbBuildMiniGantt(plan));
  const consultWrap=ctl.body.querySelector('.unb-consult-wrap');
  if(consultWrap&&plan)unbFillConsult(consultWrap,plan);
  const acts=ctl.body.querySelector('.unb-acts');
  if(acts&&plan)unbSyncActs(acts,plan);
  const pickBtn=ctl.body.querySelector('.unb-ai-pick-btn');
  if(pickBtn&&UNB.ai&&UNB.ai.pick){
    const pObj=s.plans.find(x=>x.key===UNB.ai.pick.key);
    pickBtn.hidden=!pObj||!!(plan&&plan.key===pObj.key);
  }
  const stWrap=ctl.body.querySelector('.unb-ai-stale-wrap');
  if(stWrap){
    stWrap.replaceChildren();
    if(UNB.aiStale)stWrap.append(el('div','unb-drop','조정안 숫자를 바꿨습니다. 바뀐 안으로 조언을 보려면 [조언 다시 받기]를 누르세요.'));
  }
}
function unbRecomputePlan(kind,patch,fromInput){
  if(!UNB||!UNB.sim)return;
  UNB.planOpts[kind]=Object.assign({},UNB.planOpts[kind]||{},patch);
  const sim=UNB.sim;
  const idx=sim.plans.findIndex(p=>p.kind===kind);
  if(idx<0)return;
  const oldKey=sim.plans[idx].key;
  const evalOpt=kind==='split'?Object.assign({},UNB.planOpts[kind],{reservedIds:unbReservedIds(),newId:T[UNB.taskId]?nextId(T[UNB.taskId].part):undefined}):UNB.planOpts[kind];
  const updated=unbEvalPlan(kind,UNB.taskId,T,ORDER,C,TODAY,sim.R0,sim.drift,sim.chain,evalOpt);
  if(!updated)return;
  updated.key=oldKey;
  sim.plans[idx]=updated;
  UNB.selKey=oldKey;
  UNB.planRev=(UNB.planRev||0)+1;
  UNB.partialAppliedKey='';UNB.partialAppliedPlan=null;
  if(UNB.ai||UNB.aiBusy)UNB.aiStale=true;
  UNB.consultList=null;UNB.consultPlan=null;UNB.consultAiTalk=null;
  unbSyncDynamicUI(kind,!!fromInput);
}
function unbCurPlan(){
  if(!UNB||!UNB.sim)return null;
  return UNB.sim.plans.find(p=>p.key===UNB.selKey)||UNB.sim.plans[0]||null;
}
function unbBuildMiniGantt(plan){
  const box=el('div','unb-mini');
  box.append(el('div','note','일정표 미리 보기 (바뀌는 막대만 겹쳐 표시 : 점선 전 · 실선 후)'));
  if(!plan||!plan.changes.length){box.append(el('div','note','바뀌는 일정이 없습니다.'));return box}
  let a=TODAY,z=TODAY;
  plan.changes.forEach(c=>{a=Math.min(a,c.s0,c.s1);z=Math.max(z,c.e0,c.e1)});
  a-=2;z+=3;const span=Math.max(1,z-a+1);
  const pc=n=>((n-a)/span*100).toFixed(2)+'%';
  const pw=(s,e)=>Math.max(2,(e-s+1)/span*100).toFixed(2)+'%';
  plan.changes.slice(0,8).forEach(c=>{
    const row=el('div','unb-mini-row');
    const lb=el('span','',esc(c.id+' '+c.name));lb.title=c.id+' '+c.name+' ('+c.part+')';
    lb.style.overflow='hidden';lb.style.textOverflow='ellipsis';lb.style.whiteSpace='nowrap';
    const tr=el('div','unb-mini-track');
    const td=el('i','unb-mini-td');td.style.left=pc(TODAY);tr.append(td);
    if(!c.isNew){const b0=el('div','unb-mini-b0');b0.style.left=pc(c.s0);b0.style.width=pw(c.s0,c.e0);b0.title='전: '+c.s0Iso+' ~ '+c.e0Iso;tr.append(b0)}
    const b1=el('div','unb-mini-b1'+(c.isNew?' new':''));b1.style.left=pc(c.s1);b1.style.width=pw(c.s1,c.e1);b1.title='후: '+c.s1Iso+' ~ '+c.e1Iso;tr.append(b1);
    row.append(lb,tr);box.append(row);
  });
  if(plan.changes.length>8)box.append(el('div','note','외 '+(plan.changes.length-8)+'건'));
  return box;
}
function unbShowOnBoard(plan){
  if(!UNB||!plan)return;
  const chMap=Object.create(null),newAfter=Object.create(null);
  plan.changes.forEach(c=>{
    if(c.isNew){const k=c.afterId||UNB.taskId;(newAfter[k]=newAfter[k]||[]).push(c)}
    else chMap[c.id]=c;
  });
  UNB_AI_SEQ++;
  const savedUnb=UNB;
  savedUnb.aiBusy=false;
  const snapAtPreview=snap();
  PREVIEW={
    project:UNB.project,
    label:'조정안 미리 보기 : 안 '+plan.key+' ('+plan.title+')',
    sub:'바뀌는 업무 '+plan.changes.length+'건만 겹쳐 표시합니다',
    changes:chMap,newAfter:newAfter,
    returnLabel:'풀기 창으로 돌아가기',
    returnFn:()=>{
      PREVIEW=null;setRange();render();
      if(!T[savedUnb.taskId]||isGrp(savedUnb.taskId)){uiNote('선택한 업무를 찾지 못했습니다.');return}
      if(project===savedUnb.project&&snap()===snapAtPreview){
        UNB=savedUnb;
        UNB.aiBusy=false;
        uiWin({id:'unb',title:'막힌 업무 풀기 : '+UNB.taskId+' '+T[UNB.taskId].name,cls:'uiw-unb',isDirty:()=>!!(UNB&&UNB.aiAnswer&&UNB.aiAnswer.trim()),onClose:()=>{UNB_AI_SEQ++}});
        unbRender();
      }else{
        openUnblock(project,savedUnb.taskId,{planOpts:savedUnb.planOpts});
      }
    }
  };
  const d=$('unb');if(d&&d.open)d._uiw.close(true);
  if(view!=='board')showBoard();
  // 미리 보기 대상 후속 업무 · split 신규 기준 업무가 필터/접힘에 가리지 않도록 모두 펼침
  const pvIds=Object.keys(chMap).concat(Object.keys(newAfter));
  const R0pv=compute(),blk0pv=classifyBlocked(project,{T,ORDER},R0pv,TODAY);
  let needAllFilt=false;
  pvIds.forEach(pid=>{
    if(!T[pid])return;
    folded[T[pid].part]=false;ancestors(pid).forEach(a=>{folded['g:'+a]=false});
    if(partFilter&&T[pid].part!==partFilter)partFilter='';
    if(filter!=='all'&&!visible(pid,R0pv,blk0pv))needAllFilt=true;
  });
  if(needAllFilt){filter='all';document.querySelectorAll('#filter button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.v==='all')))}
  setRange();
  openTask0(UNB.taskId);
}
function unbApplyPlan(plan){
  if(!UNB||!plan||plan.canApply===false||!plan.cycleSafe)return;
  if(UNB.partialAppliedKey&&UNB.partialAppliedKey===plan.key)return;
  const editable=[],needConsult=[],deferredDeps=[];
  const seenConsult=new Set();
  const pushConsult=(op,t)=>{
    let ch=plan.changes.find(c=>c.id===op.id);
    if(!ch&&t){
      const rr=UNB.sim&&UNB.sim.R0&&UNB.sim.R0[op.id];
      const s0=rr?rr.s:t.s,e0=rr?rr.e:t.e;
      ch={
        id:t.id,name:t.name,part:t.part,owner:t.owner||'',
        s0,e0,rawS0:unbIso(t.s),rawE0:unbIso(t.e),s1:s0,e1:e0,
        s0Iso:unbIso(s0),e0Iso:unbIso(e0),s1Iso:unbIso(s0),e1Iso:unbIso(e0),
        days:0,isNew:false,isTarget:false,isGroup:isGrp(t.id),
        depChange:op.op==='dep'?(op.predId+' '+op.fromType+' → '+op.toType):null
      };
    }
    if(ch&&!seenConsult.has(ch.id)){seenConsult.add(ch.id);needConsult.push(ch)}
    if(op.op==='dep')deferredDeps.push(op);
  };
  const splitTargetBlocked=plan.kind==='split'&&(!T[UNB.taskId]||!canEdit(T[UNB.taskId])||!canPart(T[UNB.taskId].part));
  plan.ops.forEach(op=>{
    if(splitTargetBlocked){
      if(op.op==='add'){pushConsult(op,null);return}
      const t=T[op.id];
      if(op.id===UNB.taskId||(t&&!canEdit(t)))pushConsult(op,t);
      return;
    }
    if(op.op==='add'){
      if(canPart(op.part))editable.push(op);
      else pushConsult(op,null);
      return;
    }
    const t=T[op.id];if(!t)return;
    if(canEdit(t))editable.push(op);
    else pushConsult(op,t);
  });
  if(needConsult.length&&!editable.length){
    UNB.consultList=needConsult;UNB.consultPlan=plan;
    UNB.consultAiTalk=(UNB.ai&&!UNB.aiStale&&Array.isArray(UNB.ai.talk))?UNB.ai.talk:null;
    const ctl=$('unb')&&$('unb')._uiw;
    if(ctl)ctl.showBand(splitTargetBlocked?('원 업무('+UNB.taskId+') 편집 권한이 없어 나누기를 적용하지 않고 협의 필요 목록으로 남겼습니다.'):('다른 파트 업무 '+needConsult.length+'건은 편집 권한이 없어 적용하지 않고 협의 필요 목록으로 남겼습니다.'),'warn');
    unbRender();
    return;
  }
  let appliedCount=0,appliedDepCount=0;
  const touchedIds=new Set();
  const resv=unbReservedIds();
  editable.forEach(op=>{
    if(op.op==='dep'){
      const t=T[op.id];if(!t)return;
      t.deps.forEach(d=>{if(d.id===op.predId&&d.type===op.fromType){d.type=op.toType;touchedIds.add(t.id);appliedCount++;appliedDepCount++}});
    }else if(op.op==='dates'){
      const t=T[op.id];if(!t)return;
      const te=isMs(t)?op.s:Math.max(op.s,op.e);
      if(t.s===op.s&&t.e===te&&!t.move&&!t.delay)return;
      const P=planOf(t),oldE=t.e,baseDue=Math.max(oldE,P.E);
      t.s=op.s;t.e=te;t.move=0;t.delay=0;
      if(t.e>baseDue)recordDuePush(t,oldE,t.e);
      touchedIds.add(t.id);appliedCount++;
    }else if(op.op==='add'){
      const src=op.task;
      const newId=(T[src.id]||resv.has(src.id))?nextId(src.part):src.id;
      resv.add(newId);
      T[newId]={
        id:newId,part:src.part,p:src.p||'',name:src.name,owner:src.owner||'',
        s:src.s,e:src.e,status:'todo',delay:0,move:0,
        deps:(src.deps||[]).map(d=>({id:d.id,type:d.type||'FS'})),ms:[],
        note:'',doneDate:'',due0:'',dueAdj:0
      };
      const at=ORDER.indexOf(op.afterId);
      ORDER.splice(at>=0?at+1:ORDER.length,0,newId);
      touchedIds.add(newId);appliedCount++;
    }
  });
  if(appliedCount===0&&!needConsult.length){
    const ctl=$('unb')&&$('unb')._uiw;
    if(ctl)ctl.showBand('바뀌는 일정이 없어 적용하지 않았습니다.','warn');
    return;
  }
  let memoNote=plan.note;
  if(plan.kind==='parallel'&&deferredDeps.length>0){
    const dIds=deferredDeps.map(o=>o.id).join(',');
    memoNote=appliedDepCount>0?('병행 전환 일부 반영 ('+dIds+' 협의 대기)'):('일정 조정 ('+dIds+' 병행 전환 협의 대기)');
  }
  let doneMsg='';
  if(appliedCount>0){
    touchedIds.forEach(id=>{if(T[id])unbAppendMemo(T[id],memoNote)});
    PREVIEW=null;
    setRange();
    doneMsg='안 '+plan.key+' ('+plan.title+')을 적용했습니다 ('+touchedIds.size+'건 반영 · 되돌리기 한 번으로 원상 복구). 저장을 눌러 확정하세요.'+(needConsult.length?' 권한 없는 다른 파트 '+needConsult.length+'건은 협의 필요 목록으로 남겼습니다.':'');
    msg=doneMsg;
    changed();
  }
  if(needConsult.length){
    UNB_AI_SEQ++;
    UNB.aiBusy=false;
    UNB.planRev=(UNB.planRev||0)+1;
    UNB.consultAiTalk=(UNB.ai&&!UNB.aiStale&&Array.isArray(UNB.ai.talk))?UNB.ai.talk:null;
    if(UNB.ai)UNB.aiStale=true;
    const fresh=unbGeneratePlans(UNB.taskId,T,ORDER,C,TODAY,unbUiPlanOpts(UNB.planOpts,UNB.taskId));
    if(fresh&&fresh.plans.length){
      const matchIdx=fresh.plans.findIndex(x=>x.kind===plan.kind);
      if(matchIdx>=0&&appliedCount>0){
        // 방금 부분 적용한 안 자체는 이중 밀림이 아닌 적용 당시 1차 스냅샷을 유지(카드/미니간트/미리보기/협의목록 일치)
        const keptKey=fresh.plans[matchIdx].key;
        fresh.plans[matchIdx]=Object.assign({},plan,{key:keptKey});
        UNB.selKey=keptKey;
        UNB.partialAppliedKey=keptKey;
      }else{
        const matched=matchIdx>=0?fresh.plans[matchIdx]:null;
        UNB.selKey=matched?matched.key:fresh.plans[0].key;
        UNB.partialAppliedKey=matched&&appliedCount>0?matched.key:'';
      }
      UNB.sim=fresh;
    }else{
      UNB.partialAppliedKey='';
    }
    UNB.partialAppliedPlan=appliedCount>0?plan:null;
    UNB.consultList=needConsult;UNB.consultPlan=plan;
    const ctl=$('unb')&&$('unb')._uiw;
    if(ctl)ctl.showBand(appliedCount>0?('내 파트 '+touchedIds.size+'건을 반영했고, 권한 없는 다른 파트 '+needConsult.length+'건은 협의 필요 목록으로 남겼습니다.'):('다른 파트 업무 '+needConsult.length+'건은 편집 권한이 없어 협의 필요 목록으로 남겼습니다.'),'warn');
    unbRender();
    return;
  }
  const d=$('unb');if(d&&d.open)d._uiw.close(true);
  if(view!=='board')showBoard();
  openTask0(UNB.taskId);
  if(doneMsg&&view==='board'){
    msg=doneMsg;
    const R=compute();renderPanel(R,classifyBlocked(project,{T,ORDER},R,TODAY));
  }
}
function unbAiPlanTitle(p){
  if(p.kind==='split')return '업무 나누기';
  if(p.kind==='parallel')return '병행 전환 (FS→SS)';
  if(p.kind==='shorten')return p.params.cutDays>0&&p.changes[0]&&Math.abs(p.changes[0].days)===p.params.cutDays?('내 기간 '+p.params.cutDays+'근무일 줄이기'):'내 기간 줄이기';
  if(p.kind==='push')return p.changes[0]&&p.changes[0].days>0?('후속 밀기 (+'+p.changes[0].days+'근무일)'):'후속 밀기';
  if(p.kind==='deadline')return p.changes[0]?('마감 조정 ('+p.changes[0].e1Iso+')'):'마감 조정';
  return p.title;
}
function unbAiPlanNote(p,shownMaxMs){
  if(p.canApply===false)return '적용 불가';
  const msMax=shownMaxMs!=null?shownMaxMs:p.maxMsShift;
  if(p.kind==='shorten'){
    const t=p.changes[0];
    return t?(p.params.cutDays+'근무일 단축, 종료 '+t.e1Iso+(msMax>0?', 마일스톤 +'+msMax+'일':'')):'단축 조정';
  }
  if(p.kind==='push'){
    const t=p.changes[0],sc=p.changes.filter(c=>!c.isTarget&&c.days>0).length;
    return '후속 '+sc+'건 이동'+(t?', 종료 '+t.e1Iso:'')+(msMax>0?', 마일스톤 +'+msMax+'일':', 마일스톤 영향 없음');
  }
  if(p.kind==='deadline'){
    const t=p.changes[0],sc=p.changes.filter(c=>!c.isTarget&&c.days>0).length;
    return (t?t.e1Iso+'로 마감 조정':'마감 조정')+', 후속 밀림 '+sc+'건'+(msMax>0?', 마일스톤 +'+msMax+'일':'');
  }
  if(p.kind==='parallel'){
    const tg=(p.params.targets||[]).join(', ');
    return (p.params.predMode?'선행 '+tg+'와 병행':'후속 '+tg+' SS 전환')+(msMax>0?', 마일스톤 +'+msMax+'일':', 마일스톤 유지');
  }
  if(p.kind==='split'){
    const c1=p.changes[0],c2=p.changes.find(c=>c.isNew);
    return (c1?'1차 '+c1.s1Iso+'~'+c1.e1Iso:'1차')+(c2?', 잔여 '+c2.id+' '+c2.s1Iso+'~'+c2.e1Iso:'')+(msMax>0?', 마일스톤 +'+msMax+'일':', 마일스톤 유지');
  }
  return '';
}
function unbBuildAiPayload(){
  if(!UNB||!UNB.sim)return null;
  const s=UNB.sim,b=s.block,t0=T[UNB.taskId];
  const links=[];
  s.chain.preds.slice(0,20).forEach(x=>{links.push({id:x.id,name:x.name,part:x.part,owner:x.owner,kind:'선행',link:x.link==='SS'?'SS':'FS',slack:x.slack})});
  s.chain.succs.slice(0,20).forEach(x=>{links.push({id:x.id,name:x.name,part:x.part,owner:x.owner,kind:'후속',link:x.link==='SS'?'SS':'FS',slack:x.slack})});
  const milestones=s.drift.milestones.slice().sort((a,z)=>(z.shift-a.shift)||(a.baseDate-z.baseDate)).slice(0,10).map(m=>({id:m.taskId,name:m.name,date:unbIso(m.baseDate),shift:m.shift}));
  const defDue=unbIso(C.add(C.next(TODAY),2));
  const applicable=s.plans.filter(p=>p.canApply!==false);
  const srcPlans=(applicable.length?applicable:s.plans).slice(0,6);
  const plans=srcPlans.map(p=>{
    const msTop=p.msImpact.slice().sort((a,z)=>(z.shift-a.shift)||(a.baseDate-z.baseDate)).slice(0,10);
    const shownMaxMs=msTop.reduce((a,m)=>Math.max(a,m.shift),0);
    return {
      key:p.key,kind:p.kind,title:unbAiPlanTitle(p),note:unbAiPlanNote(p,shownMaxMs),
      changes:p.changes.slice(0,25).map(c=>({id:c.id,name:c.name,part:c.part,owner:c.owner,s0:c.s0Iso,e0:c.e0Iso,s1:c.s1Iso,e1:c.e1Iso,days:c.days===0?0:c.days})),
      msShift:msTop.map(m=>({id:m.taskId,name:m.name,days:m.shift})),
      parts:p.otherParts.slice(0,10).map(x=>({part:x.part,owner:x.owner,what:x.what})),
      due:p.otherParts.length?defDue:''
    };
  });
  const payload={
    project:UNB.project,
    block:{id:b.id,name:b.name,part:b.part,owner:b.owner,s:unbIso(b.s),e:unbIso(b.e),late:b.late,status:stOut(t0)},
    links,milestones,plans,answer:(UNB.aiAnswer||'').trim().slice(0,500)
  };
  const clip=(v,n)=>typeof v==='string'&&v.length>n?v.slice(0,n):v;
  if(JSON.stringify(payload).length>28500){
    payload.links=payload.links.slice(0,12);
    payload.plans.forEach(p=>{p.changes=p.changes.slice(0,10)});
  }
  if(JSON.stringify(payload).length>28500){
    payload.links.forEach(l=>{l.name=clip(l.name,40)});
    payload.milestones.forEach(m=>{m.name=clip(m.name,40)});
    payload.plans.forEach(p=>{
      p.note=clip(p.note,100);
      p.changes.forEach(c=>{c.name=clip(c.name,40)});
      p.parts.forEach(x=>{x.what=clip(x.what,80)});
    });
  }
  if(JSON.stringify(payload).length>28500){
    payload.links=payload.links.slice(0,6);
    payload.plans.forEach(p=>{
      p.changes=p.changes.slice(0,5);
      p.parts=p.parts.slice(0,5);
    });
  }
  if(JSON.stringify(payload).length>28500){
    payload.links=payload.links.slice(0,4);
    payload.milestones=payload.milestones.slice(0,5);
    payload.plans.forEach(p=>{
      p.changes=p.changes.slice(0,3);
      p.changes.forEach(c=>{c.name=clip(c.name,20)});
      p.parts.forEach(x=>{x.what=clip(x.what,40)});
    });
  }
  if(JSON.stringify(payload).length>28500){
    payload.plans=payload.plans.slice(0,3);
  }
  return payload;
}
async function unbCallAi(isAnswer){
  if(!UNB||!UNB.sim||UNB.aiBusy)return;
  if(isAnswer===true&&!(UNB.aiAnswer||'').trim())return;
  const t0=T[UNB.taskId];
  if(!t0||!canEdit(t0))return;
  const seq=++UNB_AI_SEQ,reqTaskId=UNB.taskId,reqProj=UNB.project,reqRev=UNB.planRev||0;
  UNB.aiBusy=true;UNB.aiErr='';UNB.aiStale=false;
  unbRender();
  try{
    const payload=unbBuildAiPayload();
    const r=await api('wf_unblock',payload);
    if(seq!==UNB_AI_SEQ||!UNB||UNB.taskId!==reqTaskId||UNB.project!==reqProj)return;
    UNB.ai=r;UNB.aiBusy=false;UNB.aiErr='';UNB.aiAnswer='';
    UNB.aiStale=(UNB.planRev||0)!==reqRev;
  }catch(e){
    if(seq!==UNB_AI_SEQ||!UNB||UNB.taskId!==reqTaskId||UNB.project!==reqProj)return;
    UNB.aiBusy=false;UNB.aiErr=(e&&e.message)||'AI 조언을 받지 못했습니다.';
  }
  unbRender();
}
function unbAiDraftForPart(part,talkOverride){
  if(Array.isArray(talkOverride)){
    return talkOverride.find(x=>x&&x.part===part)||null;
  }
  if(!UNB||!UNB.ai||UNB.aiStale||!Array.isArray(UNB.ai.talk))return null;
  return UNB.ai.talk.find(x=>x&&x.part===part)||null;
}
function unbRenderOverview(ctl){
  const box=ctl.body;box.replaceChildren();
  const R=compute(),blk=classifyBlocked(project,{T,ORDER},R,TODAY);
  const ov=unbProjectOverview(project,T,ORDER,C,TODAY,blk.all);
  ctl.setTitle('막힌 업무 한꺼번에 보기 : '+project);
  ctl.setStatus('총 '+ov.items.length+'건 · 공통 마일스톤 '+ov.sharedCount+'건');
  const extras=[];
  if(PROJECTS.length>1){
    const ps=el('select');ps.setAttribute('aria-label','사업 바꾸기');
    PROJECTS.forEach(p=>{
      const o=el('option');o.value=p;
      const bp=p===project?{T,ORDER}:build(ALL.filter(r=>r.project===p));
      const rp=computeOf(bp.T,bp.ORDER,TODAY);
      const cnt=classifyBlocked(p,bp,rp,TODAY).all.length;
      o.textContent=p+' (막힘 '+cnt+'건)';
      ps.append(o);
    });
    ps.value=project;
    ps.onchange=()=>{const to=ps.value;ps.value=project;if(to!==project)openUnblockOverview(to)};
    extras.push(ps);
  }
  if(UNB.taskId&&T[UNB.taskId])extras.push(uiBtn('단일 업무로 돌아가기','',()=>{UNB.mode='single';unbRender()}));
  ctl.setExtra(extras);
  const grid=el('div','unb-ov-grid');
  const left=el('div','unb-ov-card');
  left.append(el('h3','','지연 큰 순 막힌 업무 ('+ov.items.length+'건)'));
  if(!ov.items.length){left.append(el('div','note','이 사업에는 막힌 업무가 없습니다.'))}
  ov.items.forEach(it=>{
    const row=el('div','unb-ov-row');
    const pillCls=it.kind==='overdue'||it.kind==='unstarted'||it.reqOverdue?'late':'push';
    const info=el('div');info.style.flex='1';info.style.minWidth='0';
    info.append(el('div','',`<span class="pill ${pillCls}">${esc(it.delayLabel)}</span> <b>${esc(it.id+' '+it.name)}</b>`),
      el('div','note',esc(it.part+' · '+it.owner+' · 후속 '+it.succCnt+'건'+(it.maxMsShift>0?' · 마일스톤 +'+it.maxMsShift+'근무일':''))));
    const bt=uiBtn('풀기','unb-btn',()=>openUnblock(project,it.id));
    row.append(info,bt);left.append(row);
  });
  const right=el('div','unb-ov-card');
  right.append(el('h3','','공통으로 걸린 마일스톤 ('+ov.commonMilestones.length+'건)'));
  if(!ov.commonMilestones.length){right.append(el('div','note','영향받는 마일스톤이 없습니다.'))}
  ov.commonMilestones.forEach(m=>{
    const row=el('div','unb-ov-row');
    const info=el('div');info.style.flex='1';info.style.minWidth='0';
    const shared=m.blockers.length>=2;
    info.append(
      el('div','',(shared?'<span class="pill late">공통 '+m.blockers.length+'건</span> ':'<span class="pill todo">1건</span> ')+'<b>◆ '+esc(m.name)+'</b> <span class="mono note">'+esc(unbIso(m.baseDate))+'</span>'),
      el('div','note',esc((m.maxShift>0?'최대 +'+m.maxShift+'근무일 밀림 ('+unbIso(m.simDate)+')':'일정 유지')+' · 걸린 업무: '+m.blockers.map(b=>b.id+' '+b.name).join(', ')))
    );
    row.append(info);right.append(row);
  });
  grid.append(left,right);box.append(grid);
}
function unbRender(){
  const d=$('unb'),ctl=d&&d._uiw;
  if(!ctl||!UNB)return;
  if(UNB.mode==='overview'){unbRenderOverview(ctl);return}
  const s=UNB.sim,b=s.block,t0=T[UNB.taskId],plan=unbCurPlan();
  if(!t0){ctl.close(true);return}
  const R=compute(),blk=classifyBlocked(project,{T,ORDER},R,TODAY);
  ctl.setTitle('막힌 업무 풀기 : '+b.id+' '+b.name);
  ctl.setStatus(b.part+' · '+(b.owner||'담당 미정')+' · 계획 '+unbFmt(b.S)+'~'+unbFmt(b.E));
  const extras=[];
  if(blk.all.length>=2)extras.push(uiBtn('한꺼번에 보기 ('+blk.all.length+'건)','',()=>{UNB.mode='overview';unbRender()}));
  ctl.setExtra(extras);

  const box=ctl.body;box.replaceChildren();
  if(s.cycles&&s.cycles.hasCycle){
    box.append(el('div','unb-drop','경고 : 연결에 순환이 감지되었습니다 ('+esc(s.cycles.cycles[0].join(' → '))+'). 순환 구간은 안전 모드로 계산합니다.'));
  }
  const grid=el('div','unb-grid');

  // 1. 왼쪽: 상황
  const colL=el('section','unb-col');colL.setAttribute('aria-label','상황');
  colL.append(el('h3','','1. 상황'));
  const kv=el('div','unb-kv');
  const kvItem=(k,v,cls)=>{const x=el('div',cls||'');x.append(document.createTextNode(k),el('b','',esc(v)));kv.append(x)};
  kvItem('지연 일수',b.late>0?(b.late+'일'+(b.workLate?' ('+b.workLate+'근무일)':'')):(b.endShift>0?'+'+b.endShift+'근무일 밀림':'0일'),b.late>0?'bad':b.endShift>0?'warn':'');
  kvItem('현재 예상',b.isMs?unbIso(b.s):(unbFmt(b.s)+' ~ '+unbFmt(b.e)),'');
  kvItem('그대로 두면',s.drift.changed?(unbFmt(s.drift.driftS)+' ~ '+unbFmt(s.drift.driftE)):'현재와 같음',s.drift.slipWork>0?'warn':'');
  kvItem('후속 여유',s.freeFloat.freeDays===null?'제약 없음':s.freeFloat.freeDays+'근무일',s.freeFloat.freeDays===0?'warn':'');
  colL.append(kv);

  // 선행 · 후속 사슬 작은 그림
  colL.append(el('div','note','선행 · 후속 사슬'));
  const chBox=el('div','unb-chain');
  if(s.chain.preds.length){
    const pr=el('div','unb-chain-row');
    s.chain.preds.slice(0,4).forEach(x=>{
      const nd=el('span','unb-node'+(x.late?' push':''),esc(x.id+' '+x.name)+' <small class="note">('+esc(x.part+' · '+x.link+' 여유 '+x.slack+'일')+')</small>');
      pr.append(nd,el('span','unb-arrow','→'));
    });
    if(s.chain.preds.length>4)pr.append(el('span','note','외 '+(s.chain.preds.length-4)+'건 →'));
    chBox.append(pr);
  }
  {const cr=el('div','unb-chain-row');
    cr.append(el('span','unb-node cur',esc(b.id+' '+b.name)+' <small>('+esc(b.part)+')</small>'));
    chBox.append(cr)}
  if(s.chain.succs.length){
    const sr=el('div','unb-chain-row');
    sr.append(el('span','unb-arrow','→'));
    s.chain.succs.slice(0,5).forEach((x,i)=>{
      if(i>0)sr.append(el('span','unb-arrow','·'));
      sr.append(el('span','unb-node'+(x.isMs?' ms':''),esc((x.isMs?'◆ ':'')+x.id+' '+x.name)+' <small class="note">('+esc(x.part+' · '+x.link+' 여유 '+x.slack+'일')+')</small>'));
    });
    if(s.chain.succs.length>5)sr.append(el('span','note','외 '+(s.chain.succs.length-5)+'건'));
    chBox.append(sr);
  }
  if(s.drift.milestones.length){
    const mr=el('div','unb-chain-row');
    mr.append(el('span','unb-arrow','◆'));
    s.drift.milestones.slice(0,4).forEach(m=>{
      mr.append(el('span','unb-node ms',esc(m.name)+' <small>'+esc(unbFmt(m.baseDate)+(m.shift>0?' (+'+m.shift+'일)':''))+'</small>'));
    });
    chBox.append(mr);
  }
  colL.append(chBox);

  // 그대로 두면 밀리는 후속 · 마일스톤
  colL.append(el('div','note','그대로 두면 밀리는 후속 업무 ('+s.drift.down.length+'건)'));
  const dl=el('div','unb-list');
  if(!s.drift.down.length)dl.append(el('div','note','밀리는 후속 업무 없음'));
  s.drift.down.slice(0,8).forEach(x=>{
    const r=el('div','unb-list-row');
    r.append(el('span','',esc(x.id+' '+x.name)+' <small class="note">('+esc(x.part)+')</small>'),el('span','mono '+(x.planShift>0?'why':'note'),esc('+'+Math.max(x.planShift,x.addShift)+'근무일')));
    dl.append(r);
  });
  colL.append(dl);

  const msHit=s.drift.milestones.filter(m=>m.shift>0);
  colL.append(el('div','note','영향 마일스톤 ('+msHit.length+'/'+s.drift.milestones.length+'건 밀림)'));
  const ml=el('div','unb-list');
  if(!s.drift.milestones.length)ml.append(el('div','note','연결된 마일스톤 없음'));
  s.drift.milestones.slice(0,6).forEach(m=>{
    const r=el('div','unb-list-row');
    r.append(el('span','','◆ '+esc(m.name)+' <small class="mono note">'+esc(unbIso(m.baseDate))+'</small>'),
      el('span','mono '+(m.shift>0?'reclate':'note'),esc(m.shift>0?('+'+m.shift+'근무일 ('+unbFmt(m.simDate)+')'):'유지')));
    ml.append(r);
  });
  colL.append(ml);

  // 2. 가운데: 조정안 (3 ~ 5개 카드)
  const colM=el('section','unb-col');colM.setAttribute('aria-label','조정안');
  colM.append(el('h3','','2. 조정안 ('+s.plans.length+'개) <span class="note">근무일 달력 · 선후행 자동 계산</span>'));
  const cards=el('div','unb-plans');
  const aiPickKey=UNB.ai&&UNB.ai.pick?UNB.ai.pick.key:'';
  s.plans.forEach(p=>{
    const isSel=plan&&plan.key===p.key;
    const card=el('div','unb-card'+(isSel?' sel':''));
    card.tabIndex=0;card.setAttribute('role','button');card.setAttribute('aria-pressed',String(!!isSel));
    card.dataset.planKey=p.key;card.dataset.planKind=p.kind;
    const selectCard=()=>{
      if(UNB.selKey!==p.key){
        UNB.selKey=p.key;UNB.consultList=null;UNB.consultPlan=null;UNB.consultAiTalk=null;
        unbSyncDynamicUI(null,false);
      }
    };
    card.onclick=ev=>{
      if(ev.target.closest('input,button,select,textarea'))return;
      selectCard();
    };
    card.onkeydown=ev=>{
      if(ev.target!==card)return;
      if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();selectCard()}
    };
    const ch=el('div','unb-card-h');
    unbFillCardHead(ch,p,aiPickKey);
    const sm=el('div','note unb-card-sum',esc(p.summary));
    card.append(ch,sm);

    // 직접 숫자 조정 칸 (DOM 유지: 입력 직후 버튼 클릭 · 포커스 유지)
    const ctrl=el('div','unb-card-ctrl');
    const cNote=el('span','note unb-ctrl-note',esc(unbCtrlNoteText(p)));
    const bindNum=(inp,kind,field)=>{
      const restore=()=>{
        const curP=UNB&&UNB.sim&&UNB.sim.plans.find(x=>x.kind===kind);
        if(curP&&curP.params&&curP.params[field]!=null)inp.value=String(curP.params[field]);
      };
      const run=isInp=>{
        if(inp.value===''){if(!isInp)restore();return}
        const n=Number(inp.value);
        if(!Number.isFinite(n)){if(!isInp)restore();return}
        const patch={};patch[field]=n;
        unbRecomputePlan(kind,patch,isInp);
      };
      inp.oninput=()=>run(true);
      inp.onchange=()=>run(false);
      inp.onblur=()=>{if(inp.value===''||!Number.isFinite(Number(inp.value)))restore()};
    };
    if(p.kind==='shorten'){
      ctrl.append(el('span','','줄일 일수 (근무일)'));
      const inp=el('input');inp.type='number';inp.min=p.params.maxCut>0?'1':'0';inp.max=String(p.params.maxCut);inp.value=String(p.params.cutDays);
      inp.disabled=p.params.maxCut===0;inp.setAttribute('aria-label','안 '+p.key+' 줄일 일수');
      bindNum(inp,'shorten','cutDays');
      ctrl.append(inp,cNote);
    }else if(p.kind==='push'){
      ctrl.append(el('span','','밀 일수 (근무일)'));
      const inp=el('input');inp.type='number';inp.min='0';inp.max='365';inp.value=String(p.params.pushDays);
      inp.setAttribute('aria-label','안 '+p.key+' 밀 일수');
      bindNum(inp,'push','pushDays');
      ctrl.append(inp,cNote);
    }else if(p.kind==='deadline'){
      ctrl.append(el('span','','새 기한'));
      const inp=el('input');inp.type='date';inp.min='2000-01-01';inp.max='2099-12-31';inp.value=p.params.newEnd;
      inp.setAttribute('aria-label','안 '+p.key+' 새 기한');
      const runDate=isInp=>{
        if((inp.validity&&inp.validity.badInput)||!unbValidDateStr(inp.value)){
          if(!isInp&&plan){const curP=UNB.sim.plans.find(x=>x.kind==='deadline');if(curP)inp.value=curP.params.newEnd}
          return;
        }
        unbRecomputePlan('deadline',{newEnd:inp.value},isInp);
      };
      inp.oninput=()=>runDate(true);
      inp.onchange=()=>runDate(false);
      ctrl.append(inp,cNote);
    }else if(p.kind==='parallel'){
      ctrl.append(el('span','','겹칠 일수 (근무일)'));
      const inp=el('input');inp.type='number';inp.min='1';inp.max=String(p.params.maxOverlap);inp.value=String(p.params.overlapDays);
      inp.setAttribute('aria-label','안 '+p.key+' 겹칠 일수');
      bindNum(inp,'parallel','overlapDays');
      ctrl.append(inp,cNote);
    }else if(p.kind==='split'){
      ctrl.append(el('span','','1차 기간 (근무일)'));
      const inp=el('input');inp.type='number';inp.min='1';inp.max=String(p.params.maxSplit);inp.value=String(p.params.splitDays);
      inp.setAttribute('aria-label','안 '+p.key+' 1차 기간');
      bindNum(inp,'split','splitDays');
      ctrl.append(inp,cNote);
    }
    card.append(ctrl);

    const cb=el('div','unb-card-body');
    unbFillCardBody(cb,p,isSel);
    card.append(cb);
    cards.append(card);
  });
  colM.append(cards);

  if(plan){
    const miniWrap=el('div','unb-mini-wrap');
    miniWrap.append(unbBuildMiniGantt(plan));
    colM.append(miniWrap);
    const consultWrap=el('div','unb-consult-wrap');
    unbFillConsult(consultWrap,plan);
    colM.append(consultWrap);
    const acts=el('div','unb-acts');
    const apBtn=uiBtn('이 안으로 적용','primary unb-apply-btn',()=>unbApplyPlan(unbCurPlan()));
    const pvBtn=uiBtn('일정표에서 미리 보기','',()=>unbShowOnBoard(unbCurPlan()));
    const reqBtn=uiBtn('협의 요청 보내기','unb-reqsend-btn',()=>{
      const cp=unbCurPlan();if(!cp)return;
      const ot=unbOtherSendableTargets(cp,UNB.sim.block);
      openReqSend({project:UNB.project,blockId:UNB.taskId,plan:cp,items:ot});
    });
    acts.append(apBtn,pvBtn,reqBtn);
    unbSyncActs(acts,plan);
    colM.append(acts);
  }

  // 3. 오른쪽: AI 조언 (수동 호출 전용)
  const colR=el('section','unb-col');colR.setAttribute('aria-label','AI 조언');
  colR.append(el('h3','','3. AI 조언'));
  const aiBox=el('div','unb-ai-box');
  const canAi=canEdit(t0);
  const aiBtn=uiBtn(UNB.aiBusy?'AI 분석 중...':(UNB.ai?'조언 다시 받기':'조언 받기'),'primary unb-ai-btn',()=>unbCallAi(false));
  aiBtn.disabled=UNB.aiBusy||!canAi;
  aiBox.append(aiBtn,el('div','note','예상 비용 : 호출당 약 $0.014 (캐시 적중 시 더 낮음 · 버튼을 눌러야 호출)'));
  if(!canAi){
    const canReq=PERMS.all||(Array.isArray(PERMS.parts)&&PERMS.parts.length>0);
    aiBox.append(el('div','note','이 파트('+esc(b.part)+') 편집 권한이 있는 사내 사용자만 AI 조언을 호출할 수 있습니다. '+(canReq?'시뮬레이션과 협의 요청은 바로 쓸 수 있습니다.':'시뮬레이션만 미리 확인할 수 있습니다.')));
  }
  const stWrap=el('div','unb-ai-stale-wrap');
  if(UNB.aiStale)stWrap.append(el('div','unb-drop','조정안 숫자를 바꿨습니다. 바뀐 안으로 조언을 보려면 [조언 다시 받기]를 누르세요.'));
  aiBox.append(stWrap);
  if(UNB.aiErr){
    const eb=el('div','unb-drop');
    eb.append(el('b','','AI 조언 실패 : '),document.createTextNode(UNB.aiErr+' · AI 없이도 왼쪽 조정안을 바로 적용할 수 있습니다.'));
    aiBox.append(eb);
  }
  if(UNB.ai){
    const ai=UNB.ai;
    if(ai.partial)aiBox.append(el('div','unb-drop',esc(ai.note||'답이 길어 일부만 받았습니다. 다시 누르면 새로 받습니다.')));
    if(Array.isArray(ai.dropped)&&ai.dropped.length){
      const db=el('div','unb-drop');
      db.append(el('b','','숫자 확인 필요'),document.createTextNode(' : 확인되지 않은 날짜 · 일수가 든 문장 '+ai.dropped.length+'개를 뺐습니다.'));
      const det=el('details');det.append(el('summary','','뺀 문장 보기'));
      ai.dropped.forEach(x=>{det.append(el('div','note',esc('['+x.where+'] '+x.text+(x.bad&&x.bad.length?' (원인: '+x.bad.join(', ')+')':''))))});
      db.append(det);aiBox.append(db);
    }
    if(ai.pick){
      const pk=el('div','unb-ai-pick');
      const pObj=s.plans.find(x=>x.key===ai.pick.key);
      const head=el('div','rowx');
      head.append(el('b','',esc('권하는 안 : 안 '+ai.pick.key+(pObj?' ('+pObj.title+')':''))));
      if(pObj){
        const pb=uiBtn('이 안 고르기','unb-ai-pick-btn',()=>{
          UNB.selKey=pObj.key;UNB.consultList=null;UNB.consultPlan=null;UNB.consultAiTalk=null;
          unbRender();
        });
        pb.hidden=!!(plan&&plan.key===pObj.key);
        head.append(pb);
      }
      pk.append(head);
      (ai.pick.why||[]).forEach(w=>{pk.append(el('div','',esc('· '+w)))});
      aiBox.append(pk);
    }
    if(Array.isArray(ai.rank)&&ai.rank.length){
      const rs=el('div','unb-ai-sec');rs.append(el('h4','','안별 한 줄 평가'));
      ai.rank.forEach(x=>{
        rs.append(el('div','','<b>안 '+esc(x.key)+'</b> : '+esc(x.note||'')+(x.risk?' <span class="note">(위험: '+esc(x.risk)+')</span>':'')));
      });
      aiBox.append(rs);
    }
    if(Array.isArray(ai.talk)&&ai.talk.length){
      const ts=el('div','unb-ai-sec');ts.append(el('h4','','협의 대상 · 보낼 말 초안'));
      ai.talk.forEach(tk=>{
        const card=el('div','unb-talk');
        card.append(el('b','',esc([tk.part,tk.owner].filter(Boolean).join(' · ')||'협의 대상')));
        if(tk.what)card.append(el('div','',esc('무엇을 : '+tk.what)));
        if(tk.by)card.append(el('div','note',esc('언제까지 : '+tk.by)));
        if(tk.msg){
          card.append(el('div','unb-talk-msg',esc(tk.msg)));
          const r=el('div','rowx');
          r.append(uiBtn('보낼 말 복사','',()=>copyText(tk.msg,'협의 문구를 복사했습니다.')));
          card.append(r);
        }
        ts.append(card);
      });
      aiBox.append(ts);
    }
    if(Array.isArray(ai.watch)&&ai.watch.length){
      const ws=el('div','unb-ai-sec');ws.append(el('h4','','놓치기 쉬운 것'));
      ai.watch.forEach(w=>{
        ws.append(el('div','','· '+esc(w.text)+(w.basis?' <span class="note">('+esc(w.basis)+')</span>':'')));
      });
      aiBox.append(ws);
    }
    if(ai.ask){
      const qs=el('div','unb-ai-sec');qs.append(el('h4','','AI 추가 질문'),el('div','',esc(ai.ask)));
      const qr=el('div','rowx');
      const qi=el('input');qi.type='text';qi.style.flex='1';qi.placeholder='추가 답변을 적고 보내기를 누르세요';qi.value=UNB.aiAnswer||'';
      const qb=uiBtn('답변 보내기','primary',()=>unbCallAi(true));
      qb.disabled=UNB.aiBusy||!canAi||!(UNB.aiAnswer||'').trim();
      qi.oninput=()=>{UNB.aiAnswer=qi.value;qb.disabled=UNB.aiBusy||!canAi||!qi.value.trim()};
      qr.append(qi,qb);qs.append(qr);aiBox.append(qs);
    }
    if(ai.cost!=null||ai.ms!=null){
      aiBox.append(el('div','note',esc('호출 결과 : '+(ai.cost!=null?'$'+Number(ai.cost).toFixed(3):'')+(ai.ms!=null?' · '+(Number(ai.ms)/1000).toFixed(1)+'초':''))));
    }
  }else if(!UNB.aiBusy&&!UNB.aiErr){
    aiBox.append(el('div','note','[조언 받기]를 누르면 화면이 계산한 조정안을 비교해 권하는 안, 협의 대상, 보낼 말 초안을 정리해 줍니다.'));
  }
  colR.append(aiBox);

  grid.append(colL,colM,colR);
  box.append(grid);
}

/* ---------- 협의 요청 보내기 창 (T012 항목 8 · req_send) ---------- */
function reqSendFormSnap(st){
  if(!st||!Array.isArray(st.items))return '';
  return JSON.stringify(st.items.map(x=>[!!x.checked,x.toName,x.due,!!x.dueBad,x.reason,x.msg]));
}
function reqOpAlreadyOnBoard(op){
  if(!op)return true;
  if(op.op==='dates'){
    const t=T[op.id];if(!t)return true;
    const te=isMs(t)?op.s:Math.max(op.s,op.e);
    return t.s===op.s&&t.e===te&&!t.move&&!t.delay;
  }
  if(op.op==='dep'){
    const t=T[op.id];if(!t)return true;
    return !t.deps.some(d=>d.id===op.predId&&d.type===op.fromType);
  }
  if(op.op==='add'){
    const src=op.task;if(!src)return true;
    const origId=op.originId||(src.deps&&src.deps[0]&&src.deps[0].id)||op.afterId;
    return ORDER.some(i=>T[i]&&T[i].name===src.name&&T[i].part===src.part&&(!origId||T[i].deps.some(d=>d.id===origId)));
  }
  return false;
}
let REQ_PENDING_SAVE_ACKS=Object.create(null);
function closeUnbIfOpen(){
  const u=$('unb');
  if(u&&u.open&&u._uiw)u._uiw.close(true);
}
async function reqBgAck(ids){
  if(!Array.isArray(ids)||!ids.length)return;
  const myGen=typeof BRD_SESSION_GEN==='number'?BRD_SESSION_GEN:0;
  try{
    for(let i=0;i<ids.length;i+=100){
      const chunk=ids.slice(i,i+100);
      const r=await api('req_ack',{ids:chunk},{flow:'협의 확인 (자동)',bg:true});
      if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;
      if(r.reqCount&&!REQ_SAVING_IDS.size&&!REQ_ACK_INFLIGHT)REQ_COUNT=reqNormCount(r.reqCount);
      reqPatchCacheAck(Array.isArray(r.acked)?r.acked:chunk,r.at);
      reqRenderTopBtn();
    }
    if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;
    if(!REQ_INBOX_STATE.busy){
      const ref=await reqRefreshList(true);
      if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;
      if(!ref&&(view==='home'||view==='board'))render();
      const d=$('reqbox');
      if(d&&d.open&&!REQ_INBOX_STATE.busy)reqInboxRender();
    }
  }catch(e){}
}
function reqOnProjectSaved(proj){
  const list=proj&&REQ_PENDING_SAVE_ACKS[proj];
  if(!Array.isArray(list)||!list.length)return;
  delete REQ_PENDING_SAVE_ACKS[proj];
  if(project!==proj)return;
  const ids=[];
  list.forEach(entry=>{
    if(!entry||!entry.id)return;
    const ops=Array.isArray(entry.ops)?entry.ops:[];
    if(!ops.length||ops.every(op=>reqOpAlreadyOnBoard(op)))ids.push(entry.id);
  });
  if(ids.length)reqBgAck(ids);
}
function reqIsSenderOwnOp(op,fromPart){
  if(!op||!canPart(op.part))return false;
  if(op.part===fromPart)return true;
  return !PERMS.all&&Array.isArray(PERMS.parts)&&PERMS.parts.indexOf(op.part)>=0;
}
function openReqSend(opts){
  if(typeof EXTERNAL!=='undefined'&&EXTERNAL)return;
  if(!PERMS.all&&!PERMS.parts.length){uiNote('일정을 고칠 권한이 있는 사내 사용자만 협의 요청을 보낼 수 있습니다.');return}
  const proj=opts.project||project,plan=opts.plan,blockId=opts.blockId||'';
  const blockT=T[blockId];
  const fromPart=blockT&&canPart(blockT.part)?blockT.part:(PERMS.parts[0]||'');
  const allEligible=(opts.items||[]).filter(c=>c&&!c.isNew&&!c.isGroup&&T[c.id]&&(PERMS.all||!fromPart||T[c.id].part!==fromPart)&&(c.rawS0!==c.s1Iso||c.rawE0!==c.e1Iso));
  if(!allEligible.length){uiNote('날짜가 바뀌는 다른 파트 업무가 없습니다.');return}
  const truncatedCount=Math.max(0,allEligible.length-10);
  const rawItems=allEligible.slice(0,10);
  const sentTaskIds=new Set(rawItems.map(c=>c.id));
  const defDue=unbIso(C.add(C.next(TODAY),2));
  const splitNew=plan&&plan.kind==='split'&&Array.isArray(plan.changes)?plan.changes.find(x=>x&&x.isNew):null;
  const splitRemNote=splitNew?(splitNew.id+' '+splitNew.name+' ('+splitNew.s1Iso+' ~ '+splitNew.e1Iso+')'):'';
  const items=rawItems.map(c=>{
    const aiTk=unbAiDraftForPart(c.part,opts.aiTalkOverride);
    const t=T[c.id];
    const s0=unbIso(t.s),e0=unbIso(t.e);
    const depCh=c.depChange||(plan&&Array.isArray(plan.changes)&&(plan.changes.find(x=>x&&x.id===c.id)||{}).depChange)||'';
    const depTail=depCh?(' 선행 연결('+depCh+')도 직접 바꿔 주셔야 병행이 반영됩니다.'):'';
    const splitTail=(splitNew&&c.id===blockId)?(' 신규 잔여 업무('+splitNew.name+', '+splitNew.s1Iso+' ~ '+splitNew.e1Iso+')는 수락 시 자동 생성되지 않으므로 일정표에 직접 추가 부탁드립니다.'):'';
    const defMsg=(aiTk&&aiTk.msg)?aiTk.msg:(proj+'의 "'+t.name+'" 일정을 '+s0+' ~ '+e0+'에서 '+c.s1Iso+' ~ '+c.e1Iso+'로 조정하는 협의를 요청드립니다.'+depTail+splitTail+' 확인 후 회신 부탁드립니다.');
    return {
      checked:true,taskId:c.id,taskName:t.name,toPart:t.part,
      toName:'',ownerHint:t.owner||(aiTk&&aiTk.owner)||'',
      s0,e0,s1:c.s1Iso,e1:c.e1Iso,depChange:depCh,
      reason:(blockT?blockT.id+' '+blockT.name+' ':'')+(plan?plan.note:'일정 조정'),
      due:defDue,dueBad:false,msg:defMsg
    };
  });
  const planOps=plan&&Array.isArray(plan.ops)?plan.ops.slice():[];
  const myOps=planOps.filter(op=>reqIsSenderOwnOp(op,fromPart)&&!sentTaskIds.has(op.id));
  REQ_SEND_STATE={
    project:proj,blockId,planKey:plan?plan.key:'X',planTitle:plan?plan.title:'',planNote:plan?plan.note:'',
    fromPart,items,myOps,planOps,truncatedCount,totalEligible:allEligible.length,splitRemNote,
    sentTalk:'',busy:false,initSnap:''
  };
  REQ_SEND_STATE.initSnap=reqSendFormSnap(REQ_SEND_STATE);
  uiWin({
    id:'reqsend',title:'협의 요청 보내기 : '+proj,cls:'uiw-narrow',
    saveText:'요청 보내기',
    noSaveClose:true,
    lock:()=>!!(REQ_SEND_STATE&&REQ_SEND_STATE.busy),
    onSave:reqSendSubmit,
    isDirty:()=>!!(REQ_SEND_STATE&&!REQ_SEND_STATE.sentTalk&&reqSendFormSnap(REQ_SEND_STATE)!==REQ_SEND_STATE.initSnap)
  });
  reqSendRender();
}
function reqSendRender(){
  const d=$('reqsend'),ctl=d&&d._uiw;
  if(!ctl||!REQ_SEND_STATE)return;
  const st=REQ_SEND_STATE,box=ctl.body;box.replaceChildren();
  if(st.sentTalk){
    ctl.setStatus('협의 요청을 보냈습니다');
    ctl.setRo(true);
    box.append(el('div','req-banner-box','<b>협의 요청을 보냈습니다.</b> 받는 파트의 메일 아이콘으로 알림이 표시됩니다.'));
    const ta=el('textarea');ta.readOnly=true;ta.rows=4;ta.style.width='100%';ta.value=st.sentTalk;
    box.append(el('div','note','메신저 · 메일 전달용 요약'),ta);
    const acts=el('div','rowx');acts.style.marginTop='8px';
    acts.append(uiBtn('전달 문구 복사','primary',()=>copyText(st.sentTalk,'협의 요청 문구를 복사했습니다.')),
      uiBtn('요청함 열기','',()=>{ctl.close(true);openReqInbox({tab:'sent'})}));
    box.append(acts);
    return;
  }
  box.append(el('div','note','다른 파트 업무의 일정 변경을 정식 협의 요청으로 남깁니다. 받는 담당을 비우면 해당 파트 편집 권한자 전체에게 알림이 갑니다.'));
  if(st.truncatedCount>0){
    box.append(el('div','unb-drop','한 번에 최대 10건까지 보낼 수 있어 전체 '+st.totalEligible+'건 중 앞 10건만 담았습니다 (제외 '+st.truncatedCount+'건).'));
  }
  if(st.splitRemNote){
    box.append(el('div','unb-drop','주의 : 업무 나누기의 신규 잔여 업무('+esc(st.splitRemNote)+')는 협의 요청 수락으로 자동 생성되지 않습니다. 상대 파트 담당자가 일정표에 직접 잔여 업무를 추가해야 기간이 유실되지 않습니다.'));
  }
  if(!Object.keys(REQ_PART_USERS).length)reqRefreshList(true,true);
  st.items.forEach((it,idx)=>{
    const card=el('div','req-form-item');
    const hd=el('label','rowx');
    const cb=el('input');cb.type='checkbox';cb.checked=it.checked;cb.onchange=()=>{it.checked=cb.checked};
    hd.append(cb,el('b','',esc('['+it.toPart+'] '+it.taskId+' '+it.taskName)),el('span','mono note',esc(it.s0+'~'+it.e0+' → '+it.s1+'~'+it.e1)));
    card.append(hd);
    const g=el('div','req-form-grid');
    const mk=(lab,node,wide)=>{const l=el('label',wide?'wide':'');l.append(document.createTextNode(lab),node);g.append(l);return node};
    const isMyPart=Array.isArray(PERMS.parts)&&PERMS.parts.indexOf(it.toPart)>=0;
    const cands=(REQ_PART_USERS[it.toPart]||[]).filter(nm=>nm&&nm!==PERMS.name);
    const dlId='req-to-list-'+idx;
    const tnLab=isMyPart?'받는 담당 (필수 · 본인도 이 파트 편집 권한 보유)':'받는 담당 (선택 · 비우면 파트 전체)';
    const tn=mk(tnLab,el('input'));tn.type='text';tn.value=it.toName;
    if(cands.length){
      tn.setAttribute('list',dlId);
      const dl=el('datalist');dl.id=dlId;
      cands.forEach(nm=>{const o=el('option');o.value=nm;dl.append(o)});
      tn.parentNode.append(dl);
      const hint=el('small','note','선택 가능: '+cands.slice(0,6).join(', ')+(cands.length>6?' 외':''));
      tn.parentNode.append(hint);
    }
    tn.placeholder=cands.length?(isMyPart?'목록에서 고르거나 이름 입력':'비우면 파트 전체 (또는 목록 선택)'):(it.ownerHint?('참고: '+it.ownerHint+' (열쇠 이름과 일치해야 함)'):(isMyPart?'받는 사람 열쇠 이름을 입력하세요':'비우면 파트 전체'));
    tn.oninput=()=>{it.toName=tn.value};
    const du=mk('회신 희망일',el('input'));du.type='date';du.min='2000-01-01';du.max='2099-12-31';du.value=it.due;
    const syncDue=()=>{it.due=du.value;it.dueBad=!!(du.validity&&du.validity.badInput)};
    du.oninput=syncDue;du.onchange=syncDue;
    const rs=mk('사유',el('input'),true);rs.type='text';rs.value=it.reason;rs.oninput=()=>{it.reason=rs.value};
    const ms=mk('보낼 말',el('textarea'),true);ms.value=it.msg;ms.oninput=()=>{it.msg=ms.value};
    card.append(g);
    box.append(card);
  });
}
async function reqSendSubmit(){
  if(!REQ_SEND_STATE||REQ_SEND_STATE.busy)return false;
  const st=REQ_SEND_STATE;
  const chosen=st.items.filter(x=>x.checked);
  if(!chosen.length)return {ok:false,error:'보낼 요청을 하나 이상 선택해 주세요.'};
  for(const x of chosen){
    const tn=x.toName.trim();
    const isMyPart=Array.isArray(PERMS.parts)&&PERMS.parts.indexOf(x.toPart)>=0;
    if(isMyPart&&!tn)return {ok:false,error:'본인도 편집 권한이 있는 파트('+x.toPart+')에는 받는 담당 이름을 지정해 주세요 ('+x.taskId+').'};
    if(tn&&PERMS.name&&tn===PERMS.name)return {ok:false,error:'본인('+PERMS.name+')에게는 협의 요청을 보낼 수 없습니다 ('+x.taskId+').'};
    if(x.dueBad||(x.due&&(!unbValidDateStr(x.due)||!validIso(x.due))))return {ok:false,error:'회신 희망일 형식이 올바르지 않습니다 ('+x.taskId+').'};
    if(x.s1>x.e1)return {ok:false,error:'시작일이 종료일보다 늦습니다 ('+x.taskId+').'};
  }
  const uid=Date.now().toString(36).slice(-5)+Math.random().toString(36).slice(2,5);
  const group=('UB:'+st.blockId+':'+st.planKey+':'+uid+(++UNB_GROUP_SEQ)).slice(0,40);
  const payload={
    project:st.project,fromPart:st.fromPart,group:group,
    items:chosen.map(x=>({taskId:x.taskId,toPart:x.toPart,toName:x.toName.trim(),s0:x.s0,e0:x.e0,s1:x.s1,e1:x.e1,reason:x.reason.trim(),due:x.due.trim(),msg:x.msg.trim()}))
  };
  st.busy=true;
  const myGen=typeof BRD_SESSION_GEN==='number'?BRD_SESSION_GEN:0;
  try{
    const tRs=performance.now();
    const r=await api('req_send',payload,{flow:'협의 요청 발송'});
    if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY)))){st.busy=false;return {ok:false,error:''}}
    if(typeof perfFlow==='function'){const ms=Math.round(performance.now()-tRs);perfFlow('협의 요청 발송',1,ms,ms,chosen.length+'건',ms)}
    st.busy=false;
    const chosenIds=new Set(chosen.map(x=>x.taskId));
    const finalMyOps=(st.planOps||st.myOps||[]).filter(op=>reqIsSenderOwnOp(op,st.fromPart)&&!chosenIds.has(op.id));
    if(finalMyOps.length){
      REQ_LOCAL_PLANS[group]={project:st.project,blockId:st.blockId,title:st.planTitle,note:st.planNote,ops:finalMyOps};
    }
    if(r.reqCount)REQ_COUNT=reqNormCount(r.reqCount);
    if(Array.isArray(r.sent)&&REQ_CACHE.loaded){
      REQ_CACHE.sent=r.sent.concat((REQ_CACHE.sent||[]).filter(o=>!r.sent.some(n=>n.id===o.id)));
    }
    reqRefreshList(true,true);
    st.sentTalk=r.talk||'협의 요청을 보냈습니다.';
    reqRenderTopBtn();
    if(view==='home'||view==='board')render();
    reqSendRender();
    return {ok:true};
  }catch(e){
    st.busy=false;
    if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return {ok:false,error:''};
    if(e&&e.code==='REQ_STALE'){
      const m=e.message||'대상 업무 날짜가 바뀌었습니다.';
      return {ok:false,error:m.indexOf('새로 고침')>=0?m:(m+' 새로 고침 뒤 다시 보내 주세요.')};
    }
    return {ok:false,error:(e&&e.message)||'협의 요청을 보내지 못했습니다.'};
  }
}

/* ---------- 협의 요청함 창 (T012 항목 8 · req_list · req_ack · req_answer) ---------- */
function reqInboxInlineDirty(){
  const inl=REQ_INBOX_STATE&&REQ_INBOX_STATE.inline;
  if(!inl)return false;
  if(inl.kind==='reject')return !!(inl.note&&inl.note.trim());
  if(inl.kind==='alt')return !!(inl.note&&inl.note.trim())||inl.s!==inl.s0||inl.e!==inl.e0||!!inl.sBad||!!inl.eBad;
  return false;
}
function reqPatchCacheAck(ackedIds,at){
  if(!REQ_CACHE.loaded||!Array.isArray(ackedIds)||!ackedIds.length)return;
  const set=new Set(ackedIds),stamp=at||iso(NOW);
  const by=(PERMS&&PERMS.name)||'';
  (REQ_CACHE.recv||[]).forEach(x=>{if(x&&set.has(x.id)&&x.state==='요청'&&!x.ack)x.ack={by,at:stamp}});
  (REQ_CACHE.sent||[]).forEach(x=>{if(x&&set.has(x.id)&&x.state!=='요청'&&!x.seen)x.seen=stamp});
}
function reqPatchCacheItem(updated){
  if(!REQ_CACHE.loaded||!updated||!updated.id)return;
  ['recv','sent','others'].forEach(k=>{
    const arr=REQ_CACHE[k];if(!Array.isArray(arr))return;
    const i=arr.findIndex(x=>x&&x.id===updated.id);
    if(i>=0){
      const old=arr[i];
      arr[i]=Object.assign({},old,updated,{mine:updated.mine||old.mine,can:updated.can||Object.assign({},old.can,{answer:updated.state==='요청'&&old.can&&old.can.answer,accept:updated.state==='요청'&&old.can&&old.can.accept,apply:updated.state==='수락'&&old.can&&old.can.apply,cancel:updated.state!=='취소'&&updated.state!=='적용됨'&&old.can&&old.can.cancel})});
    }
  });
}
function openReqInbox(opts){
  if(typeof EXTERNAL!=='undefined'&&EXTERNAL)return;
  opts=opts||{};
  REQ_INBOX_STATE={
    tab:opts.tab||'recv',tabExplicit:!!opts.tab,
    part:opts.part||'',project:opts.project||'',focusId:opts.focusId||'',
    inline:null,busy:false,msg:'',lastApplied:null,scrolledFocus:false
  };
  uiWin({
    id:'reqbox',title:'협의 요청함',cls:'',
    lock:()=>!!(REQ_INBOX_STATE&&REQ_INBOX_STATE.busy),
    isDirty:reqInboxInlineDirty
  });
  reqInboxLoad();
}
async function reqInboxLoad(){
  const d=$('reqbox'),ctl=d&&d._uiw;
  if(!ctl)return;
  const seq=++REQ_INBOX_LOAD_SEQ;
  REQ_INBOX_STATE.busy=true;
  ctl.setStatus('불러오는 중...');
  ctl.refresh();
  reqInboxRender();
  try{
    await reqRefreshList(false);
    if(seq!==REQ_INBOX_LOAD_SEQ)return;
    REQ_INBOX_STATE.busy=false;
    ctl.setStatus('');
    const st=REQ_INBOX_STATE;
    if(!st.tabExplicit){
      const filt=list=>(list||[]).filter(x=>(!st.part||x.toPart===st.part||x.from&&x.from.part===st.part)&&(!st.project||x.project===st.project));
      const rL=filt(REQ_CACHE.recv),sL=filt(REQ_CACHE.sent),oL=PERMS.all?filt(REQ_CACHE.others):[];
      const activeRecv=rL.filter(x=>x.state==='요청'||(x.state==='수락'&&x.can&&x.can.apply));
      const unseenSent=sL.filter(x=>!x.seen&&x.state!=='요청'&&x.state!=='취소');
      if(st.focusId){
        if(rL.some(x=>x.id===st.focusId))st.tab='recv';
        else if(sL.some(x=>x.id===st.focusId))st.tab='sent';
        else if(oL.some(x=>x.id===st.focusId))st.tab='others';
      }else if(st.tab==='recv'){
        if(activeRecv.length===0&&unseenSent.length>0)st.tab='sent';
        else if(rL.length===0){
          if(sL.length>0)st.tab='sent';
          else if(oL.length>0)st.tab='others';
        }
      }
      st.tabExplicit=true;
    }
  }catch(e){
    if(seq!==REQ_INBOX_LOAD_SEQ)return;
    REQ_INBOX_STATE.busy=false;
    ctl.setStatus('불러오기 실패','bad');
    ctl.showBand((e&&e.message)||'협의 요청 목록을 불러오지 못했습니다.','bad');
  }
  ctl.refresh();
  reqInboxRender();
}
async function reqDoAck(ids){
  if(!ids||!ids.length||REQ_INBOX_STATE.busy)return;
  const targetIds=ids.filter(id=>id&&!REQ_SAVING_IDS.has(id));
  if(!targetIds.length)return;
  const ctl=$('reqbox')&&$('reqbox')._uiw;
  const t0=performance.now(),myGen=typeof BRD_SESSION_GEN==='number'?BRD_SESSION_GEN:0;
  // 되돌리기용 스냅샷 (이 호출의 targetIds 항목분만 복원)
  const prevRecv=(REQ_CACHE.recv||[]).filter(x=>x&&targetIds.indexOf(x.id)>=0).map(x=>({id:x.id,ack:x.ack?Object.assign({},x.ack):null}));
  const prevSent=(REQ_CACHE.sent||[]).filter(x=>x&&targetIds.indexOf(x.id)>=0).map(x=>({id:x.id,seen:x.seen||''}));
  const idSet=new Set(targetIds);
  // T010 먼저 보여 주기 : 즉시 점멸 중지 · 확인 완료 반영 · 줄 옆 "저장 중"
  let decUnread=0,decBack=0;
  const decParts=Object.create(null);
  (REQ_CACHE.recv||[]).forEach(x=>{if(x&&idSet.has(x.id)&&x.state==='요청'&&!x.ack){decUnread++;if(x.toPart)decParts[x.toPart]=(decParts[x.toPart]||0)+1}});
  (REQ_CACHE.sent||[]).forEach(x=>{if(x&&idSet.has(x.id)&&x.state!=='요청'&&!x.seen)decBack++});
  reqPatchCacheAck(targetIds,new Date().toISOString());
  if(REQ_COUNT){
    REQ_COUNT.unread=Math.max(0,(REQ_COUNT.unread||0)-decUnread);
    REQ_COUNT.back=Math.max(0,(REQ_COUNT.back||0)-decBack);
    Object.keys(decParts).forEach(pt=>{if(REQ_COUNT.parts&&REQ_COUNT.parts[pt])REQ_COUNT.parts[pt].unread=Math.max(0,(REQ_COUNT.parts[pt].unread||0)-decParts[pt])});
  }
  targetIds.forEach(id=>REQ_SAVING_IDS.add(id));
  REQ_ACK_INFLIGHT++;
  REQ_INBOX_STATE.msg='확인 완료 처리했습니다 ('+targetIds.length+'건).';
  reqRenderTopBtn();
  if(ctl)ctl.refresh();
  reqInboxRender();
  if(view==='home'||view==='board')render();
  const uiMs=Math.round(performance.now()-t0);
  const tS=performance.now();
  let totalAcked=0,okDone=false;
  try{
    for(let i=0;i<targetIds.length;i+=100){
      const chunk=targetIds.slice(i,i+100);
      const r=await api('req_ack',{ids:chunk},{flow:'협의 확인',bg:true});
      if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;
      if(r.reqCount&&REQ_ACK_INFLIGHT<=1)REQ_COUNT=reqNormCount(r.reqCount);
      reqPatchCacheAck(Array.isArray(r.acked)?r.acked:chunk,r.at);
      reqRenderTopBtn();
      totalAcked+=r.acked?r.acked.length:chunk.length;
    }
    okDone=true;
    targetIds.forEach(id=>REQ_SAVING_IDS.delete(id));
    REQ_INBOX_STATE.msg='확인 완료 처리했습니다 ('+totalAcked+'건).';
    if(typeof brdCacheSavePm==='function')brdCacheSavePm();
    if(typeof perfFlow==='function')perfFlow('협의 확인',Math.ceil(targetIds.length/100),0,uiMs,'먼저 보여 주기',Math.round(performance.now()-tS));
  }catch(e){
    targetIds.forEach(id=>REQ_SAVING_IDS.delete(id));
    if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;
    // 이 호출에서 차감한 건수만 되돌려 동시 진행 중인 다른 확인 완료 건을 건드리지 않는다
    if(REQ_COUNT){
      REQ_COUNT.unread=(REQ_COUNT.unread||0)+decUnread;
      REQ_COUNT.back=(REQ_COUNT.back||0)+decBack;
      Object.keys(decParts).forEach(pt=>{if(REQ_COUNT.parts&&REQ_COUNT.parts[pt])REQ_COUNT.parts[pt].unread=(REQ_COUNT.parts[pt].unread||0)+decParts[pt]});
    }
    const rMap=Object.create(null);prevRecv.forEach(p=>{if(p.id)rMap[p.id]=p.ack});
    const sMap=Object.create(null);prevSent.forEach(p=>{if(p.id)sMap[p.id]=p.seen});
    (REQ_CACHE.recv||[]).forEach(x=>{if(x&&idSet.has(x.id)&&Object.prototype.hasOwnProperty.call(rMap,x.id))x.ack=rMap[x.id]});
    (REQ_CACHE.sent||[]).forEach(x=>{if(x&&idSet.has(x.id)&&Object.prototype.hasOwnProperty.call(sMap,x.id))x.seen=sMap[x.id]});
    REQ_INBOX_STATE.msg='';
    reqRenderTopBtn();
    const em=(e&&e.message)||'확인 완료 처리에 실패했습니다.';
    if(ctl&&ctl.dlg.open)ctl.showBand(em,'bad',[{text:'다시 시도',cls:'primary',onClick:()=>{ctl.hideBand();reqDoAck(targetIds)}}]);
    else if(typeof topBand==='function')topBand('협의 확인을 저장하지 못했습니다: '+em,[{text:'다시 시도',cls:'primary',onClick:()=>{topBandHide();reqDoAck(targetIds)}}],[],'board');
    if(view==='home'||view==='board')render();
  }finally{
    REQ_ACK_INFLIGHT=Math.max(0,REQ_ACK_INFLIGHT-1);
  }
  if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;
  if(okDone&&REQ_ACK_INFLIGHT===0&&!REQ_SAVING_IDS.size){
    const ref=await reqRefreshList(true,true);
    if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;
    if(!ref&&(view==='home'||view==='board'))render();
  }
  if(ctl)ctl.refresh();
  reqInboxRender();
}
function reqPreviewOnBoard(item){
  if(REQ_INBOX_STATE.busy)return;
  const ctl=$('reqbox')&&$('reqbox')._uiw;
  if(reqInboxInlineDirty()){if(ctl)ctl.close(false);return}
  const tk=item.task;if(!tk)return;
  const s0=unbDay(tk.s0),e0=unbDay(tk.e0),s1=unbDay(tk.s1),e1=unbDay(tk.e1);
  if(!Number.isFinite(s1)||!Number.isFinite(e1))return;
  const savedInbox=Object.assign({},REQ_INBOX_STATE,{inline:null});
  unbEnsureProject(item.project,()=>{
    if(!T[tk.id]){uiNote('대상 업무('+tk.id+')를 현재 사업에서 찾을 수 없습니다.');return}
    const chMap=Object.create(null);
    chMap[tk.id]={id:tk.id,name:tk.name,part:item.toPart,s0,e0,s1,e1};
    PREVIEW={
      project:item.project,
      label:'협의 요청 미리 보기 : '+item.id+' ('+tk.id+' '+tk.name+')',
      sub:tk.s0+'~'+tk.e0+' → '+tk.s1+'~'+tk.e1,
      changes:chMap,newAfter:Object.create(null),
      returnLabel:'요청함으로 돌아가기',
      returnFn:()=>{PREVIEW=null;setRange();render();openReqInbox(savedInbox)}
    };
    const d=$('reqbox');if(d&&d.open)d._uiw.close(true);
    closeUnbIfOpen();
    if(view!=='board')showBoard();
    setRange();
    openTask0(tk.id);
  });
}
async function reqApplyAcceptedToBoard(item){
  const ctl=$('reqbox')&&$('reqbox')._uiw;
  const myGen=typeof BRD_SESSION_GEN==='number'?BRD_SESSION_GEN:0;
  const tk=item.task;
  if(!tk)return {ok:false,alreadyDone:false};
  if(saving){
    if(ctl)ctl.showBand('저장이 끝난 뒤 진행해 주세요.','warn');
    return {ok:false,alreadyDone:false};
  }
  if(dirty()){
    if(ctl)ctl.showBand('현재 열려 있는 "'+project+'"에 저장하지 않은 변경이 있어 바로 적용할 수 없습니다. 먼저 저장하거나 되돌린 뒤 진행해 주세요.','warn');
    return {ok:false,alreadyDone:false};
  }
  if(PROJECTS.indexOf(item.project)<0){
    if(ctl)ctl.showBand('"'+item.project+'" 사업을 찾을 수 없습니다 (이름이 바뀌었거나 삭제되었습니다).','bad');
    return {ok:false,alreadyDone:false};
  }
  if(item.revNow!=null&&Number(REVS[item.project]||0)<Number(item.revNow)){
    await load();
    if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return {ok:false,alreadyDone:false};
    if(PROJECTS.indexOf(item.project)<0){
      if(ctl)ctl.showBand('"'+item.project+'" 사업을 찾을 수 없습니다 (이름이 바뀌었거나 삭제되었습니다).','bad');
      return {ok:false,alreadyDone:false};
    }
    if(Number(REVS[item.project]||0)<Number(item.revNow)){
      if(ctl)ctl.showBand('최신 일정 판을 동기화하지 못해 적용을 중단했습니다. 새로 고침 뒤 [일정 적용 · 완료 표시]를 눌러 주세요.','warn');
      return {ok:false,alreadyDone:false};
    }
  }
  if(item.project!==project){
    project=item.project;$('proj').value=project;openProject(false,view==='home');setSavedState();
  }
  const t=T[tk.id];
  if(!t||!canEdit(t)){
    if(ctl)ctl.showBand('이 업무('+tk.id+')를 편집할 권한이 없습니다.','bad');
    return {ok:false,alreadyDone:false};
  }
  const ns=unbDay(tk.s1),ne=unbDay(tk.e1);
  if(!Number.isFinite(ns)||!Number.isFinite(ne))return {ok:false,alreadyDone:false};
  const targetE=isMs(t)?ns:Math.max(ns,ne);
  // 이미 서버에 요청 날짜가 반영되어 있으면(task.done===true 또는 날짜 동일) 불필요한 save/메모 중복 없이 완료 표시만 호출
  if(tk.done===true||(t.s===ns&&t.e===targetE&&!dirty())){
    try{
      const r2=await api('req_answer',{id:item.id,kind:'applied'});
      if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return {ok:false,alreadyDone:false};
      if(r2.reqCount)REQ_COUNT=reqNormCount(r2.reqCount);
      if(r2.item)reqPatchCacheItem(r2.item);
      reqRenderTopBtn();
      if(t.s!==ns||t.e!==targetE)await load();
      return {ok:true,alreadyDone:true};
    }catch(e){
      if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return {ok:false,alreadyDone:false};
      if(ctl)ctl.showBand('적용 완료 표시가 실패했습니다: '+((e&&e.message)||''),'warn');
      return {ok:false,alreadyDone:false};
    }
  }
  const P=planOf(t),oldE=t.e,baseDue=Math.max(oldE,P.E);
  t.s=ns;t.e=targetE;t.move=0;t.delay=0;
  if(t.e>baseDue)recordDuePush(t,oldE,t.e);
  unbAppendMemo(t,'협의 수락 ('+item.id+', '+tk.s0+'~'+tk.e0+' → '+tk.s1+'~'+tk.e1+')');
  setRange();
  msg='협의 요청 '+item.id+'을 반영해 서버에 저장했습니다 (협의 종결됨).';
  changed();
  await save();
  if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return {ok:false,alreadyDone:false};
  if(dirty()||STALE_M[project]||SAVE_ERR[project]){
    if(ctl)ctl.showBand('일정표에는 반영했으나 서버 저장이 완료되지 않았습니다. 저장 완료 뒤 [일정 적용 · 완료 표시]를 눌러 주세요.','warn');
    return {ok:false,alreadyDone:false};
  }
  try{
    const r2=await api('req_answer',{id:item.id,kind:'applied'});
    if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return {ok:false,alreadyDone:false};
    if(r2.reqCount)REQ_COUNT=reqNormCount(r2.reqCount);
    if(r2.item)reqPatchCacheItem(r2.item);
    reqRenderTopBtn();
    if(view!=='board')REQ_INBOX_STATE.lastApplied={project:item.project,taskId:tk.id,id:item.id};
    return {ok:true,alreadyDone:false};
  }catch(e){
    if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return {ok:false,alreadyDone:false};
    if(ctl)ctl.showBand('일정은 저장했으나 적용 표시가 실패했습니다: '+((e&&e.message)||''),'warn');
    return {ok:false,alreadyDone:false};
  }
}
async function reqDoAnswer(item,kind,extra){
  if(REQ_INBOX_STATE.busy)return;
  const ctl=$('reqbox')&&$('reqbox')._uiw;
  const myGen=typeof BRD_SESSION_GEN==='number'?BRD_SESSION_GEN:0;
  const st=REQ_INBOX_STATE;
  extra=extra||{};
  if(kind==='cancel'){
    const ok=await uiAsk(item.id+' 협의 요청을 취소할까요?',{ok:'취소하기',danger:true});
    if(!ok||(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY)))))return;
  }
  if(kind==='accept'||kind==='applied'){
    if(saving){
      if(ctl)ctl.showBand('저장이 끝난 뒤 진행해 주세요.','warn');
      else setSave('저장이 끝난 뒤 진행해 주세요.',true);
      return;
    }
    if(dirty()){
      if(ctl)ctl.showBand('현재 열려 있는 "'+project+'"에 저장하지 않은 변경이 있어 수락 · 즉시 적용을 진행할 수 없습니다. 먼저 저장하거나 되돌린 뒤 진행해 주세요.','warn',[{text:'해당 사업으로 이동',cls:'primary',onClick:()=>{ctl.close(true);closeUnbIfOpen();showBoard()}}]);
      else if(typeof dirtyBlockNotice==='function')dirtyBlockNotice('현재 열려 있는 "'+project+'"에 저장하지 않은 변경이 있어 수락 · 즉시 적용을 진행할 수 없습니다. 먼저 저장하거나 되돌린 뒤 진행해 주세요.');
      else setSave('저장하지 않은 변경이 있어 수락할 수 없습니다.',true);
      return;
    }
    if(PROJECTS.indexOf(item.project)<0){
      if(ctl)ctl.showBand('"'+item.project+'" 사업을 찾을 수 없습니다 (이름이 바뀌었거나 삭제되었습니다). 새로 고침해 주세요.','bad');
      else setSave('"'+item.project+'" 사업을 찾을 수 없습니다. 새로 고침해 주세요.',true);
      return;
    }
  }
  if(kind==='accept'){
    const tk=item.task||{};
    const ok=await uiAsk(
      item.id+' 협의 요청을 수락할까요?\n\n'
      +'대상 : '+item.project+' · '+(tk.id||'')+' '+(tk.name||'')+'\n'
      +'변경 : '+(tk.s0||'?')+' ~ '+(tk.e0||'?')+' → '+(tk.s1||'?')+' ~ '+(tk.e1||'?')+'\n\n'
      +'수락하면 일정표에 즉시 반영되어 서버 시트에 저장되고, 이 협의 요청은 "적용됨"으로 종결됩니다.',
      {title:'협의 요청 수락 확인',ok:'수락하고 저장',cancel:'취소'}
    );
    if(!ok||(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY)))))return;
    if(saving||dirty()){
      if(ctl)ctl.showBand('확인 중 보드 상태가 바뀌었습니다. 저장하거나 되돌린 뒤 다시 시도해 주세요.','warn');
      else setSave('확인 중 보드 상태가 바뀌었습니다. 저장하거나 되돌린 뒤 다시 시도해 주세요.',true);
      return;
    }
  }
  const savedInline=st.inline;
  st.busy=true;st.lastApplied=null;
  if(ctl){ctl.hideBand();ctl.refresh()}
  reqInboxRender();
  let calledApi=false;
  try{
    const needSync=item.revNow!=null&&(
      kind==='accept'
        ? Number(REVS[item.project]||0)!==Number(item.revNow)
        : (kind==='applied'&&!(item.task&&item.task.done===true)&&Number(REVS[item.project]||0)<Number(item.revNow))
    );
    if(needSync){
      calledApi=true;
      await load();
      if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;
      if(PROJECTS.indexOf(item.project)<0){
        if(ctl)ctl.showBand('"'+item.project+'" 사업을 찾을 수 없습니다 (이름이 바뀌었거나 삭제되었습니다).','bad');
        return;
      }
      if(kind==='accept'){
        const freshRow=item.task&&ALL.find(r=>r.project===item.project&&r.id===item.task.id);
        if(!freshRow||freshRow.s!==item.task.s0||freshRow.e!==item.task.e0){
          if(ctl)ctl.showBand('그사이 서버 일정이 바뀌어 수락할 수 없습니다. 목록을 새로 고쳤습니다.','warn');
          return;
        }
      }
      if(Number(REVS[item.project]||0)<Number(item.revNow)){
        if(ctl)ctl.showBand('최신 일정 판을 동기화하지 못해 진행을 중단했습니다. 새로 고침 뒤 다시 시도해 주세요.','warn');
        return;
      }
    }
    if(kind==='applied'){
      calledApi=true;
      const res=await reqApplyAcceptedToBoard(item);
      if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;
      if(res.ok){
        st.inline=null;
        st.msg=res.alreadyDone?(item.id+' 일정이 이미 반영되어 있어 완료 표시했습니다.'):(item.id+' 일정을 적용해 서버에 저장하고 완료 표시했습니다 (협의 종결됨).');
      }
    }else{
      calledApi=true;
      const payload=Object.assign({id:item.id,kind:kind},extra);
      const tRa=performance.now();
      const r=await api('req_answer',payload,{flow:'협의 회신'});
      if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;
      if(typeof perfFlow==='function'){const ms=Math.round(performance.now()-tRa);perfFlow('협의 회신',1,ms,ms,kind,ms)}
      st.inline=null;
      if(r.reqCount)REQ_COUNT=reqNormCount(r.reqCount);
      if(r.item)reqPatchCacheItem(r.item);
      reqRenderTopBtn();
      if(kind==='accept'){
        const res=await reqApplyAcceptedToBoard(r.item||item);
        if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;
        st.msg=res.ok?(res.alreadyDone?(item.id+' 요청을 수락하고 완료 표시했습니다.'):(item.id+' 요청을 수락하고 일정표에 저장했습니다 (협의 종결됨).')):(item.id+' 요청은 수락되었습니다. 일정표 저장 후 [일정 적용 · 완료 표시]를 눌러 주세요.');
      }else{
        const lab={reject:'거절',alt:'대안 회신',cancel:'취소'}[kind]||kind;
        st.msg=item.id+' 요청을 '+lab+' 처리했습니다.';
      }
    }
  }catch(e){
    if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;
    if(savedInline)st.inline=savedInline;
    if(ctl)ctl.showBand((e&&e.message)||'처리에 실패했습니다.','bad');
    else setSave((e&&e.message)||'처리에 실패했습니다.',true);
  }finally{
    st.busy=false;
    if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;
    if(calledApi){
      const ref=await reqRefreshList(true,true);
      if(typeof BRD_SESSION_GEN==='number'&&(myGen!==BRD_SESSION_GEN||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))))return;
      if(!ref&&(view==='home'||view==='board'))render();
    }
    if(ctl)ctl.refresh();
    else if(st.msg)setSave(st.msg);
    reqInboxRender();
  }
}
async function reqSyncAndOpenUnblock(it,bid,ctl,altDates){
  const st=REQ_INBOX_STATE;
  if(st.busy)return;
  if(reqInboxInlineDirty()){if(ctl)ctl.close(false);return}
  if(it.revNow!=null&&Number(REVS[it.project]||0)<Number(it.revNow)){
    if(saving){if(ctl)ctl.showBand('저장이 끝난 뒤 다시 계산해 주세요.','warn');return}
    if(dirty()){if(ctl)ctl.showBand('현재 열려 있는 "'+project+'"에 저장하지 않은 변경이 있어 최신 일정을 불러올 수 없습니다. 먼저 저장하거나 되돌린 뒤 다시 시도해 주세요.','warn',[{text:'해당 사업으로 이동',cls:'primary',onClick:()=>{ctl.close(true);closeUnbIfOpen();showBoard()}}]);return}
    st.busy=true;if(ctl){ctl.hideBand();ctl.refresh()}reqInboxRender();
    try{
      await load();
    }finally{
      st.busy=false;if(ctl)ctl.refresh();
    }
    if(PROJECTS.indexOf(it.project)<0){if(ctl)ctl.showBand('"'+it.project+'" 사업을 찾을 수 없습니다 (이름이 바뀌었거나 삭제되었습니다).','bad');reqInboxRender();return}
    if(Number(REVS[it.project]||0)<Number(it.revNow)){if(ctl)ctl.showBand('최신 일정 판을 동기화하지 못했습니다. 새로 고침 뒤 다시 시도해 주세요.','warn');reqInboxRender();return}
  }
  if(ctl)ctl.close(true);
  closeUnbIfOpen();
  openUnblock(it.project,bid,altDates?{altDates:altDates}:undefined);
}
async function reqApplySenderSide(item){
  if(REQ_INBOX_STATE.busy)return;
  const ctl=$('reqbox')&&$('reqbox')._uiw;
  if(reqInboxInlineDirty()){if(ctl)ctl.close(false);return}
  if(saving){if(ctl)ctl.showBand('저장이 끝난 뒤 진행해 주세요.','warn');else setSave('저장이 끝난 뒤 진행해 주세요.',true);return}
  if(PROJECTS.indexOf(item.project)<0){
    uiNote('"'+item.project+'" 사업을 찾을 수 없습니다 (이름이 바뀌었거나 삭제되었습니다).');
    return;
  }
  const lp=item.group&&REQ_LOCAL_PLANS[item.group];
  const blockId=reqOriginBlockId(item.group);
  // 로컬 보드가 이미 해당 사업이고 lp.ops 전부 현재 보드에 반영되어 있는지 확인 (되돌리기 · 불러오기 시 재적용 허용)
  if(lp&&lp.ops&&lp.ops.length&&project===lp.project&&lp.ops.every(op=>reqOpAlreadyOnBoard(op))){
    uiNote('내 쪽 변경은 이미 일정표에 반영되어 있습니다.'+(item.seen?'':' 확인 후 [답변 확인]을 눌러 주세요.'));
    return;
  }
  if(dirty()){
    const dm='현재 열려 있는 "'+project+'"에 저장하지 않은 변경이 있어 바로 적용할 수 없습니다. 먼저 저장하거나 되돌린 뒤 진행해 주세요.';
    if(ctl)ctl.showBand(dm,'warn');else uiNote(dm);
    return;
  }
  const ok=await uiAsk(item.toPart+' 파트가 요청('+item.id+')을 수락했습니다. 내 쪽 변경도 함께 적용할까요?',{title:'내 쪽 변경 함께 적용',ok:'함께 적용',cancel:'나중에'});
  if(!ok)return;
  if(saving||dirty()){
    if(ctl)ctl.showBand('진행 전 보드 상태가 바뀌었습니다. 저장하거나 되돌린 뒤 다시 시도해 주세요.','warn');
    return;
  }
  // 받는 쪽 수락 · 저장으로 서버 판이 올라간 경우 적용 전에 최신 판(load) 동기화
  if(item.revNow!=null&&Number(REVS[item.project]||0)<Number(item.revNow)){
    REQ_INBOX_STATE.busy=true;if(ctl){ctl.hideBand();ctl.refresh()}reqInboxRender();
    try{
      await load();
    }finally{
      REQ_INBOX_STATE.busy=false;if(ctl)ctl.refresh();
    }
    if(PROJECTS.indexOf(item.project)<0){
      if(ctl)ctl.showBand('"'+item.project+'" 사업을 찾을 수 없습니다 (이름이 바뀌었거나 삭제되었습니다).','bad');
      reqInboxRender();return;
    }
    if(Number(REVS[item.project]||0)<Number(item.revNow)){
      if(ctl)ctl.showBand('최신 일정 판을 동기화하지 못해 진행을 중단했습니다. 새로 고침 뒤 다시 시도해 주세요.','warn');
      reqInboxRender();return;
    }
  }
  if(lp&&lp.ops&&lp.ops.length){
    unbEnsureProject(lp.project,()=>{
      if(lp.ops.every(op=>reqOpAlreadyOnBoard(op))){
        uiNote('내 쪽 변경은 이미 일정표에 반영되어 있습니다.'+(item.seen?'':' 확인 후 [답변 확인]을 눌러 주세요.'));
        return;
      }
      const touchedIds=new Set(),appliedOps=[];
      let skippedMissing=false;
      const resv=unbReservedIds();
      lp.ops.forEach(op=>{
        if(op.op==='dates'&&T[op.id]&&canEdit(T[op.id])){
          const t=T[op.id],te=isMs(t)?op.s:Math.max(op.s,op.e);
          if(t.s===op.s&&t.e===te&&!t.move&&!t.delay)return;
          const P=planOf(t),oldE=t.e,baseDue=Math.max(oldE,P.E);
          t.s=op.s;t.e=te;t.move=0;t.delay=0;
          if(t.e>baseDue)recordDuePush(t,oldE,t.e);
          touchedIds.add(t.id);appliedOps.push(op);
        }else if(op.op==='dep'&&T[op.id]&&canEdit(T[op.id])){
          let depHit=0;
          T[op.id].deps.forEach(d=>{if(d.id===op.predId&&d.type===op.fromType){d.type=op.toType;depHit++}});
          if(depHit>0){touchedIds.add(op.id);appliedOps.push(op)}
        }else if(op.op==='add'&&canPart(op.part)){
          const src=op.task;
          const origId=op.originId||(src.deps&&src.deps[0]&&src.deps[0].id)||op.afterId;
          if(origId&&!T[origId]){skippedMissing=true;return}
          if(ORDER.some(i=>T[i]&&T[i].name===src.name&&T[i].part===src.part&&(!origId||T[i].deps.some(d=>d.id===origId))))return;
          const newId=(T[src.id]||resv.has(src.id))?nextId(src.part):src.id;
          resv.add(newId);
          T[newId]={
            id:newId,part:src.part,p:(src.p&&T[src.p])?src.p:'',name:src.name,owner:src.owner||'',
            s:src.s,e:src.e,status:'todo',delay:0,move:0,
            deps:(src.deps||[]).filter(d=>d&&T[d.id]).map(d=>({id:d.id,type:d.type||'FS'})),
            ms:(src.ms||[]).map(m=>({d:m.d,label:m.label||'',key:!!m.key})),
            note:'',doneDate:'',due0:'',dueAdj:0
          };
          const at=(op.afterId&&T[op.afterId])?ORDER.indexOf(op.afterId):ORDER.indexOf(origId);
          ORDER.splice(at>=0?at+1:ORDER.length,0,newId);
          touchedIds.add(newId);appliedOps.push(op);
        }
      });
      if(touchedIds.size>0){
        const memoTxt=lp.note||'협의 수락 연동 ('+item.id+')';
        touchedIds.forEach(id=>{if(T[id])unbAppendMemo(T[id],memoTxt)});
        setRange();
        const doneMsg='협의 수락에 맞춰 내 쪽 변경 '+touchedIds.size+'건을 함께 적용했습니다 (되돌리기 가능). 저장을 눌러 확정하세요.';
        changed();
        const d=$('reqbox');if(d&&d.open)d._uiw.close(true);
        closeUnbIfOpen();
        if(view!=='board')showBoard();
        if(blockId&&T[blockId])openTask0(blockId);
        msg=doneMsg;
        if(view==='board'){const R=compute();renderPanel(R,classifyBlocked(project,{T,ORDER},R,TODAY))}
        setSave(doneMsg);
        if(!item.seen){
          const q=REQ_PENDING_SAVE_ACKS[lp.project]=REQ_PENDING_SAVE_ACKS[lp.project]||[];
          if(!q.some(e=>e.id===item.id))q.push({id:item.id,ops:appliedOps});
        }
      }else if(skippedMissing){
        uiNote('원 업무('+blockId+')가 삭제되어 잔여 업무를 추가하지 않았습니다.'+(item.seen?'':' 확인 후 요청함에서 [답변 확인]을 눌러 주세요.'));
      }else{
        uiNote('이미 일정표에 반영되어 있어 추가로 바뀐 항목이 없습니다.'+(item.seen?'':' 요청함에서 [답변 확인]을 눌러 주세요.'));
      }
    });
  }else if(blockId){
    // 새로 고침 등으로 메모리 계획이 없을 때는 ack를 미리 처리하지 않고 풀기 창을 열어 직접 적용하게 안내
    const d=$('reqbox');if(d&&d.open)d._uiw.close(true);
    closeUnbIfOpen();
    openUnblock(item.project,blockId,{
      bandMsg:'새로 고침 후에는 이전 조정안 초안이 없어 풀기 창을 다시 열었습니다. 내 쪽 조정안을 적용한 뒤 요청함에서 [답변 확인]을 눌러 주세요.',
      bandKind:'warn'
    });
  }else{
    const d=$('reqbox');if(d&&d.open)d._uiw.close(true);
    closeUnbIfOpen();
    unbEnsureProject(item.project,()=>{
      if(view!=='board')showBoard();
      if(item.task&&T[item.task.id])openTask0(item.task.id);
      uiNote('이 요청에는 자동 조정안 묶음 정보가 없어 해당 업무를 열었습니다. 직접 반영한 뒤 요청함에서 [답변 확인]을 눌러 주세요.');
    });
  }
}
function reqInboxRender(){
  const d=$('reqbox'),ctl=d&&d._uiw;
  if(!ctl)return;
  const st=REQ_INBOX_STATE,box=ctl.body;box.replaceChildren();
  const filt=list=>(list||[]).filter(x=>(!st.part||x.toPart===st.part||x.from&&x.from.part===st.part)&&(!st.project||x.project===st.project));
  const recvAll=REQ_CACHE.recv||[],sentAll=REQ_CACHE.sent||[],othAll=REQ_CACHE.others||[];
  const recv=filt(recvAll),sent=filt(sentAll),oth=filt(othAll);
  const unreadRecv=recv.filter(x=>x.state==='요청'&&!x.ack);
  const unseenSentAcc=sentAll.filter(x=>(x.state==='수락'||x.state==='적용됨')&&!x.seen);

  const extras=[uiBtn('새로 고침','',reqInboxLoad)];
  if(unreadRecv.length){
    const ackIds=unreadRecv.slice(0,100).map(x=>x.id);
    const ackLab=unreadRecv.length>100?('모두 확인 완료 (100/'+unreadRecv.length+')'):('모두 확인 완료 ('+unreadRecv.length+')');
    extras.unshift(uiBtn(ackLab,'primary',()=>reqDoAck(ackIds)));
  }
  ctl.setExtra(extras);

  if(st.msg){
    const mBox=el('div','msg');
    mBox.append(document.createTextNode(st.msg));
    if(st.lastApplied&&view!=='board'){
      const la=st.lastApplied;
      const goBtn=uiBtn('일정표에서 보기','',()=>{
        if(st.busy)return;
        if(reqInboxInlineDirty()){ctl.close(false);return}
        ctl.close(true);
        closeUnbIfOpen();
        if(PROJECTS.indexOf(la.project)>=0){
          if(project!==la.project){project=la.project;$('proj').value=project;openProject(false,true);setSavedState()}
          showBoard();
          if(T[la.taskId])openTask0(la.taskId);
        }
      });
      goBtn.style.marginLeft='8px';
      mBox.append(goBtn);
    }
    box.append(mBox);
  }
  if(unseenSentAcc.length){
    const acc=(st.focusId&&unseenSentAcc.find(x=>x.id===st.focusId))||unseenSentAcc[0];
    const bn=el('div','req-banner-box');
    bn.append(el('span','','<b>'+esc(acc.toPart)+'</b> 파트가 '+esc(acc.id+' ('+(acc.task&&acc.task.name||'')+')')+' 요청을 수락했습니다. 내 쪽 변경도 함께 적용할까요?'),
      uiBtn('내 쪽 변경 함께 적용','primary',()=>reqApplySenderSide(acc)),
      uiBtn('답변 확인','',()=>reqDoAck([acc.id])));
    box.append(bn);
  }

  const tabs=el('div','req-tabs');
  const tGrp=el('div','tabs');
  [['recv','받은 요청 ('+recv.length+')'],['sent','보낸 요청 ('+sent.length+')']].concat(PERMS.all&&othAll.length?[['others','다른 파트 참고 ('+oth.length+')']]:[]).forEach(([k,lb])=>{
    const b=el('button','',esc(lb));b.type='button';b.setAttribute('aria-pressed',String(st.tab===k));
    b.onclick=()=>{if(st.busy)return;st.tab=k;st.tabExplicit=true;st.inline=null;reqInboxRender()};
    tGrp.append(b);
  });
  tabs.append(tGrp);
  if(st.part||st.project){
    tabs.append(el('span','pill doing',esc([st.project,st.part].filter(Boolean).join(' · '))),
      uiBtn('전체 보기','',()=>{if(st.busy)return;st.part='';st.project='';reqInboxRender()}));
  }
  box.append(tabs);

  const list=st.tab==='sent'?sent:st.tab==='others'?oth:recv;
  if(!list.length){
    let emptyTxt='표시할 협의 요청이 없습니다.';
    if(st.busy)emptyTxt='불러오는 중입니다...';
    else if(st.part&&!PERMS.all&&!(Array.isArray(PERMS.parts)&&PERMS.parts.indexOf(st.part)>=0)){
      emptyTxt='다른 파트('+st.part+') 간 협의 요청의 상세 내용은 당사자와 관리자만 볼 수 있습니다.';
    }
    box.append(el('div','note',esc(emptyTxt)));
    if(st.busy)box.querySelectorAll('button,input,select,textarea').forEach(n=>{n.disabled=true});
    return;
  }
  let focusCard=null;
  list.forEach(it=>{
    const tk=it.task||{};
    const isUnread=it.state==='요청'&&!it.ack;
    const isWait=it.state==='요청'&&!!it.ack;
    const isMoved=it.state==='요청'&&(tk.moved||it.revChanged);
    const isFocus=!!(st.focusId&&st.focusId===it.id);
    const card=el('div','req-item'+(isUnread?' unread':isWait?' wait':'')+(isMoved?' moved':'')+(isFocus?' focus':''));
    card.dataset.reqId=it.id;
    if(isFocus)focusCard=card;
    const hd=el('div','req-item-h');
    const stCls=it.state==='요청'?(isUnread?'late':'push'):(it.state==='수락'||it.state==='적용됨')?'done':it.state==='거절'?'late':'doing';
    const stTxt=it.state==='요청'?(isUnread?'미확인 (새 요청)':'확인함 · 답 대기'):it.state;
    hd.append(
      el('span','mono note',esc(it.id)),
      el('span','pill '+stCls,esc(stTxt)),
      el('b','',esc((it.from&&it.from.name||'')+(it.from&&it.from.part?' ('+it.from.part+')':'')+' → '+it.toPart+(it.toName?' '+it.toName:''))),
      el('span','note',esc(it.project+' · '+(it.at||'')))
    );
    if(REQ_SAVING_IDS.has(it.id))hd.append(el('span','opt-saving','저장 중'));
    if(it.due){
      const ov=it.state==='요청'&&unbDay(it.due)<NOW;
      hd.append(el('span','pill '+(ov?'late':'todo'),esc('회신 희망 '+it.due+(ov?' (지연)':''))));
    }
    card.append(hd);

    card.append(
      el('div','','<b>'+esc((tk.id||'')+' '+(tk.name||''))+'</b> · <span class="mono">'+esc((tk.s0||'?')+' ~ '+(tk.e0||'?')+' → '+(tk.s1||'?')+' ~ '+(tk.e1||'?'))+'</span>'),
      it.reason?el('div','note',esc('이유 : '+it.reason)):'',
      it.msg?el('div','unb-talk-msg',esc(it.msg)):''
    );
    if(it.ack)card.append(el('div','note',esc('확인 완료 : '+it.ack.by+' ('+it.ack.at+')'+(it.state==='요청'?' · 아직 답변 전 (봤지만 답 안 함)':''))));
    if(it.answer){
      const a=it.answer;
      card.append(el('div','note',esc('답변 ('+a.kind+') : '+a.by+' ('+a.at+')'+(a.s?' · 대안 '+a.s+' ~ '+a.e:'')+(a.note?' · "'+a.note+'"':''))));
    }
    if(it.applied)card.append(el('div','note',esc('일정 적용 완료 : '+it.applied.by+' ('+it.applied.at+')')));

    if(isMoved){
      const mw=el('div','req-moved-warn');
      mw.append(el('span','','요청 때와 일정이 다릅니다'+(tk.now?' (현재 '+esc(tk.now.s+' ~ '+tk.now.e)+')':' (업무가 지워졌거나 사업명이 바뀜)')));
      const bid=reqOriginBlockId(it.group)||tk.id;
      if(bid)mw.append(uiBtn('다시 계산','',()=>reqSyncAndOpenUnblock(it,bid,ctl)));
      card.append(mw);
    }

    const acts=el('div','req-item-acts');
    acts.append(uiBtn('일정표에서 보기','',()=>reqPreviewOnBoard(it)));
    if(st.tab==='recv'){
      if(isUnread)acts.append(uiBtn('확인 완료','',()=>reqDoAck([it.id])));
      if(it.can&&it.can.answer){
        const acc=uiBtn('수락 (일정 적용)','primary',()=>reqDoAnswer(it,'accept'));
        acc.disabled=!(it.can&&it.can.accept)||st.busy;
        if(!(it.can&&it.can.accept))acc.title='요청 때와 일정이 달라 수락할 수 없습니다. 대안이나 거절로 답해 주세요.';
        acts.append(acc,
          uiBtn('대안 보내기','',()=>{
            const s0=tk.s1||tk.s0||iso(NOW),e0=tk.e1||tk.e0||iso(NOW);
            st.inline={id:it.id,kind:'alt',s:s0,e:e0,s0:s0,e0:e0,sBad:false,eBad:false,note:''};
            reqInboxRender();
          }),
          uiBtn('거절','danger',()=>{st.inline={id:it.id,kind:'reject',note:''};reqInboxRender()}));
      }
      if(it.state==='수락'&&it.can&&it.can.apply){
        acts.append(uiBtn('일정 적용 · 완료 표시','primary',()=>reqDoAnswer(it,'applied')));
      }
    }else if(st.tab==='sent'){
      if((it.state==='수락'||it.state==='적용됨'))acts.append(uiBtn('내 쪽 변경 함께 적용','primary',()=>reqApplySenderSide(it)));
      if(it.state==='대안'&&it.answer&&it.answer.s){
        const bid=reqOriginBlockId(it.group)||tk.id;
        const altInfo={s:it.answer.s,e:it.answer.e,by:it.answer.by||'',note:it.answer.note||'',taskId:tk.id||'',taskName:tk.name||'',part:it.toPart||''};
        acts.append(uiBtn('대안으로 다시 풀기','',()=>reqSyncAndOpenUnblock(it,bid,ctl,altInfo)));
      }
      if(!it.seen&&it.state!=='요청'&&it.state!=='취소')acts.append(uiBtn('답변 확인','',()=>reqDoAck([it.id])));
      if(it.can&&it.can.cancel)acts.append(uiBtn('요청 취소','danger',()=>reqDoAnswer(it,'cancel')));
    }else if(st.tab==='others'){
      if(it.can&&it.can.cancel)acts.append(uiBtn('관리자 취소','danger',()=>reqDoAnswer(it,'cancel')));
    }
    card.append(acts);

    if(st.inline&&st.inline.id===it.id){
      const ib=el('div','req-inline-box');
      if(st.inline.kind==='alt'){
        const sIn=el('input');sIn.type='date';sIn.min='2000-01-01';sIn.max='2099-12-31';sIn.value=st.inline.s;sIn.setAttribute('aria-label','대안 시작일');
        const syncS=()=>{st.inline.s=sIn.value;st.inline.sBad=!!(sIn.validity&&sIn.validity.badInput)};
        sIn.oninput=syncS;sIn.onchange=syncS;
        const eIn=el('input');eIn.type='date';eIn.min='2000-01-01';eIn.max='2099-12-31';eIn.value=st.inline.e;eIn.setAttribute('aria-label','대안 종료일');
        const syncE=()=>{st.inline.e=eIn.value;st.inline.eBad=!!(eIn.validity&&eIn.validity.badInput)};
        eIn.oninput=syncE;eIn.onchange=syncE;
        const nIn=el('input');nIn.type='text';nIn.placeholder='한마디 (선택)';nIn.style.flex='1';nIn.value=st.inline.note;nIn.oninput=()=>{st.inline.note=nIn.value};
        ib.append(el('span','note','대안 날짜'),sIn,document.createTextNode('~'),eIn,nIn,
          uiBtn('대안 전송','primary',()=>{
            if(st.inline.sBad||st.inline.eBad||!unbValidDateStr(st.inline.s)||!unbValidDateStr(st.inline.e)||!validIso(st.inline.s)||!validIso(st.inline.e)||st.inline.s>st.inline.e){ctl.showBand('올바른 대안 날짜를 입력해 주세요.','bad');return}
            if(st.inline.s===tk.s1&&st.inline.e===tk.e1){ctl.showBand('요청과 같은 날짜입니다. 수락으로 답해 주세요.','warn');return}
            reqDoAnswer(it,'alt',{s:st.inline.s,e:st.inline.e,note:st.inline.note});
          }),
          uiBtn('취소','',()=>{st.inline=null;reqInboxRender()}));
      }else if(st.inline.kind==='reject'){
        const nIn=el('input');nIn.type='text';nIn.placeholder='거절 사유 · 한마디';nIn.style.flex='1';nIn.value=st.inline.note;nIn.oninput=()=>{st.inline.note=nIn.value};
        ib.append(nIn,
          uiBtn('거절 확정','danger',()=>reqDoAnswer(it,'reject',{note:st.inline.note})),
          uiBtn('취소','',()=>{st.inline=null;reqInboxRender()}));
      }
      card.append(ib);
    }
    box.append(card);
  });
  if(st.busy)box.querySelectorAll('button,input,select,textarea').forEach(n=>{n.disabled=true});
  if(focusCard&&!st.scrolledFocus){
    st.scrolledFocus=true;
    try{focusCard.scrollIntoView({block:'nearest'})}catch(e){}
  }
}
function reqRecvPendingList(){
  if(!REQ_CACHE||!Array.isArray(REQ_CACHE.recv))return [];
  return REQ_CACHE.recv.filter(it=>it&&it.state==='요청');
}
function reqEnsureLoadedForHome(){
  if(EXTERNAL||(typeof hasAuth==='function'?!hasAuth():(typeof KEY==='undefined'||!KEY))||loading)return;
  if(REQ_CACHE&&REQ_CACHE.loaded)return;
  if(REQ_COUNT&&((REQ_COUNT.wait||0)>0||(REQ_COUNT.unread||0)>0)){
    reqRefreshList(true);
  }
}
