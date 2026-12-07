/* ===== AI 업무 마법사 =====
   목표 → 노드(+)를 누르면 AI가 다음 업무 후보를 점선 카드로 제안 → 고르면 실선 노드 → 다시 + …
   여러 개를 고르면 가지가 갈라지고, 앞 업무가 여럿이면 합쳐진다. 마무리하면 일정표에 그룹으로 들어간다.
   index.html의 전역(T, ORDER, C, nextId, iso, day, PARTS, canPart, api, el, esc, changed …)을 쓴다. */
const WZ={nodes:[],seq:0,busy:false,advice:'',question:'',answer:'',cons:[],cost:0,calls:0};
let WZ_ED=null;   // T004 fix1: 지금 카드 안 편집의 done (없으면 null)
const WZ_W=210,WZ_GX=26,WZ_GY=70;

function openWizard(){
  if(typeof EXTERNAL!=='undefined'&&EXTERNAL)return;
  /* T004: 공통 창 틀 (uiWin). [넓게] 없음 (그림판 크기 고정).
     T004 fix2 (V1R2-02) · fix3 (V1R3-02): 고친 것 = 처음 화면 입력 (연 때 값과 다름), 또는 만들어 둔 노드 (일정표에 아직 안 넣음). 있으면 Esc · ✕ · 창 밖 누름에 띠.
     띠는 2단추 : [저장하고 닫기] (= 일정표에 넣기) 는 두지 않는다 (닫기 길에서 일정표에 업무가 들어가면 놀라움이 큼).
     노드는 닫아도 새로 고침 전까지 남으므로 노드 화면의 띠는 그 사실을 알리고 [닫기] 로 (버리지 않음). 처음 화면 글은 닫으면 사라지므로 [버리고 닫기] */
  uiWin({id:'wz',title:'✦ AI 업무 마법사',cls:'uiw-wz',wideBtn:false,isDirty:wzDirty,noSaveClose:true,saveText:'일정표에 넣기',onSave:null,
    dirtyMsg:()=>WZ.nodes.length?'일정표에 아직 넣지 않았습니다. 만든 노드는 새로 고침 전까지 남습니다.':'적은 내용이 있습니다. 닫으면 지워집니다.',
    discardText:()=>WZ.nodes.length?'닫기':'버리고 닫기',
    status:'목표를 적고 시작하면, 노드의 + 로 다음 업무를 제안받아 고르면서 이어 갑니다'});
  wzRender();
}
/* T004 fix2 (V1R2-02): 마법사 고친 것 = 만든 노드, 또는 처음 화면 입력.
   T004 fix3 (V1R3-02): 처음 화면은 파트 · 시작일 · 담당 · 업무 설명 등 모든 입력을 그린 때 값 (기본값 포함, WZ_SNAP) 과 비교 */
let WZ_SNAP=null;
function wzDirty(){if(WZ.nodes.length)return true;const f=$('wz')&&$('wz').querySelector('.wzsetup');return !!(f&&WZ_SNAP!=null&&uiSnap(f)!==WZ_SNAP)}
function wzReset(){Object.assign(WZ,{nodes:[],seq:0,advice:'',question:'',answer:'',cons:[],cost:0,calls:0,goal:'',start:'',part:'',owner:'',group:''})}

/* ---------- 그리기 ---------- */
function wzRender(){
  WZ_ED=null;   // T004 fix1: 다시 그리면 열려 있던 카드 편집은 없어짐
  const ctl=$('wz')&&$('wz')._uiw;if(!ctl)return;const dlg=ctl.body;dlg.innerHTML='';ctl.hideBand();   // T004 fix4 (V1R4-01): 화면이 바뀌면 옛 닫기 띠 (글 · 단추) 를 지움
  ctl._x.title='닫기 (만든 내용은 새로 고침 전까지 남습니다)';
  let r=null;if(WZ.nodes.length){r=el('button','','처음부터');r.type='button';r.onclick=()=>{uiAsk('지금까지 만든 노드를 모두 지울까요?',{ok:'모두 지우기',danger:true}).then(ok=>{if(ok){wzReset();wzRender()}})}}   // T004: confirm 대신 창
  ctl.setExtra([r]);
  ctl.opt.onSave=WZ.nodes.length?wzHeadSave:null;ctl.refresh();   // T004 impl2: [일정표에 넣기] = 머리줄 저장 자리 (노드 화면에서만, Ctrl+S · Ctrl+Enter 도 같음)
  if(!WZ.nodes.length)return wzSetup(dlg);
  const body=el('div','wzbody');const L=el('div','wzgraph'),R=el('div','wzside');body.append(L,R);dlg.append(body);
  wzGraph(L);wzSide(R);
}
function wzSetup(dlg){
  const f=el('div','wzsetup');
  const mk=(lab,node,wide)=>{const l=el('label',wide?'wide':'');l.append(el('span','note',lab),node);f.append(l);return node};
  const ps=mk('파트',el('select'));PARTS.filter(canPart).forEach(p=>{const o=el('option');o.value=o.textContent=p;ps.append(o)});if(WZ.part)ps.value=WZ.part;
  const st=mk('시작일',el('input'));st.type='date';st.value=WZ.start||iso(C.next(TODAY));
  const ow=mk('담당',el('input'));ow.value=WZ.owner||PERMS.name||'';
  const g=mk('무엇을 하려는 업무인가요? (평소 말투로)',el('textarea'),1);g.rows=4;g.value=WZ.goal||'';
  g.placeholder='예) K2CT1 변경계약 예산관리. 발주처 설계변경분 반영해 변경실행예산 편성하고 발주처 승인까지. 인테리어 외주견적 포함.';
  const go=el('button','primary','✦ 시작하기');go.type='button';
  const msg=el('div','why');msg.setAttribute('role','status');
  go.onclick=()=>{if(!ps.value){msg.textContent='편집할 수 있는 파트가 없습니다.';return}if(g.value.trim().length<5){msg.textContent='업무 설명을 조금 더 적어 주세요.';g.focus();return}
    if(isNaN(day(st.value))){msg.textContent='시작일을 고르세요.';st.focus();return}   // T002-B103
    Object.assign(WZ,{part:ps.value,start:st.value,owner:ow.value.trim(),goal:g.value.trim(),group:g.value.trim().split(/[.\n]/)[0].slice(0,40)});
    WZ.nodes=[{key:'root',title:WZ.group||'목표',detail:WZ.goal,state:'root',after:[]}];wzRender();wzAsk('root')};
  const row=el('div','rowx');row.append(el('span','grow'),go);
  WZ_SNAP=uiSnap(f);   // T004 fix3 (V1R3-02): 그린 때 값 (기본값) = 안 고친 상태
  dlg.append(f,el('div','note','한 번 제안받을 때 약 10~30초, 약 2센트가 듭니다. 기존 일정표의 업무를 참고해 다른 파트와의 연결도 함께 제안합니다.'),msg,row);
  setTimeout(()=>g.focus(),50);
}
/* 노드 배치: 앞 업무 중 가장 깊은 것 + 1 층 */
function wzLayout(){
  const by={};WZ.nodes.forEach(n=>by[n.key]=n);const depth={};
  const dep=n=>{if(depth[n.key]!=null)return depth[n.key];depth[n.key]=0;const ps=(n.after||[]).map(k=>by[k]).filter(Boolean);
    depth[n.key]=n.key==='root'?0:(ps.length?Math.max(...ps.map(dep)):0)+1;return depth[n.key]};
  WZ.nodes.forEach(dep);
  const rows=[];WZ.nodes.filter(n=>n.state!=='skip').forEach(n=>{(rows[depth[n.key]]=rows[depth[n.key]]||[]).push(n)});
  const maxN=Math.max(1,...rows.map(r=>r?r.length:0));const W=maxN*(WZ_W+WZ_GX);
  const pos={};let y=10;
  rows.forEach(r=>{if(!r)return;const off=(W-r.length*(WZ_W+WZ_GX))/2;let hMax=0;
    r.forEach((n,i)=>{const hh=n.state==='root'?64:n.state==='sugg'?104:96;pos[n.key]={x:off+i*(WZ_W+WZ_GX)+WZ_GX/2,y:y,h:hh};hMax=Math.max(hMax,hh)});y+=hMax+WZ_GY});
  return {pos:pos,W:W+20,H:y,by:by};
}
function wzGraph(box){
  const Lay=wzLayout(),wrap=el('div','wzcanvas');wrap.style.width=Lay.W+'px';wrap.style.height=Lay.H+'px';
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('width',Lay.W);svg.setAttribute('height',Lay.H);svg.classList.add('wzlines');
  WZ.nodes.forEach(n=>{if(n.state==='skip'||!Lay.pos[n.key])return;(n.after||[]).forEach(k=>{const a=Lay.pos[k];if(!a)return;const b=Lay.pos[n.key];
    const x1=a.x+WZ_W/2,y1=a.y+a.h,x2=b.x+WZ_W/2,y2=b.y,my=(y1+y2)/2;
    const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d','M'+x1+' '+y1+' C'+x1+' '+my+','+x2+' '+my+','+x2+' '+(y2-4));
    p.setAttribute('class',n.state==='sugg'?'sugg':'');svg.append(p)})});
  wrap.append(svg);
  WZ.nodes.forEach(n=>{const p=Lay.pos[n.key];if(!p)return;const c=wzCard(n,Lay.by);c.style.left=p.x+'px';c.style.top=p.y+'px';c.style.width=WZ_W+'px';wrap.append(c)});
  box.append(wrap);
  if(WZ.busy){const b=el('div','wzbusy','✦ AI가 다음 업무를 생각하는 중…');box.append(b)}
}
function wzCard(n,by){
  const c=el('div','wznode '+n.state+(n.fresh?' pop':''));n.fresh=false;
  if(n.state==='root'){c.append(el('b','',esc(n.title)),el('small','',esc(WZ.part+' · '+WZ.start)));c.append(wzPlus(n));return c}
  const top=el('div','wzt');if(n.milestone)top.append(el('span','wzms','◆'));top.append(el('b','',esc(n.title)));c.append(top);
  const meta=[n.milestone?'핵심 일정':(n.days||1)+'일',n.group&&n.group!=='병행'?n.group:'',n.role||''].filter(Boolean).join(' · ');c.append(el('small','',esc(meta)));
  const ext=(n.after||[]).filter(k=>!by[k]&&T[k]);if(ext.length)c.append(el('small','wzext',esc('← '+ext.map(k=>k+' '+(T[k].name||'')).join(', '))));   // T002-B102
  c.title=[n.detail,n.why].filter(Boolean).join('\n');
  if(n.state==='sugg'){
    const r=el('div','wzact');const pick=el('button','primary','고르기');pick.type='button';pick.onclick=()=>{n.state='chosen';n.fresh=true;wzRender()};
    const no=el('button','','빼기');no.type='button';no.onclick=()=>{n.state='skip';wzRender()};r.append(pick,no);c.append(r);c.onclick=ev=>{if(ev.target===c){n.state='chosen';wzRender()}};
  }else{
    const r=el('div','wzact');
    const ed=el('button','icon','✎');ed.type='button';ed.title='이름·기간 고치기';ed.setAttribute('aria-label',n.title+' 이름·기간 고치기');ed.onclick=ev=>{ev.stopPropagation();wzEdit(n,c)};
    const rm=el('button','icon','✕');rm.type='button';rm.title='빼기';rm.onclick=()=>{n.state='skip';WZ.nodes.forEach(m=>{if(m.state==='sugg'&&(m.after||[]).indexOf(n.key)>=0)m.state='skip'});wzRender()};
    r.append(ed,rm,el('span','grow'),wzPlus(n));c.append(r);
  }
  return c;
}
function wzPlus(n){const b=el('button','wzplus','+');b.type='button';b.title='이 업무 다음에 올 일 제안받기 · 직접 추가';b.setAttribute('aria-label',n.title+' 다음 업무');
  b.onclick=ev=>{ev.stopPropagation();wzPlusMenu(n,b)};return b}
function wzPlusMenu(n,anchor){
  document.querySelectorAll('.wzmenu').forEach(x=>x.remove());
  const m=el('div','wzmenu');const a=el('button','','✦ AI에게 다음 업무 제안받기');a.type='button';a.onclick=()=>{m.remove();wzAsk(n.key)};
  const inp=el('input');inp.placeholder='직접 추가: 업무 이름';const d=el('input');d.type='number';d.min='0';d.value='5';d.title='근무일 (0이면 핵심 일정)';d.style.width='64px';
  const add=el('button','','추가');add.type='button';add.onclick=()=>{if(!inp.value.trim())return;
    WZ.nodes.push({key:'n'+(++WZ.seq),title:inp.value.trim(),days:+d.value||0,milestone:!(+d.value),after:n.key==='root'?[]:[n.key],link:'FS',state:'chosen',src:'user',fresh:true,rootChild:n.key==='root'});m.remove();wzRender()};
  inp.onkeydown=ev=>{if(ev.key==='Enter'&&!ev.isComposing)add.click()};   // T002-B108: 한글 입력 중 Enter 는 무시
  const row=el('div','rowx');row.append(inp,d,add);m.append(a,row);
  row.setAttribute('data-own-save','1');row._ownSave=()=>add.click();   // T009 (C-17): 직접 추가 줄의 Ctrl+Enter 는 [추가] (머리줄 [일정표에 넣기] 로 가지 않음, index.html 창 단축키가 data-own-save 를 먼저 봄)
  anchor.closest('.wznode').append(m);inp.focus();
  setTimeout(()=>document.addEventListener('click',function off(ev){if(!m.contains(ev.target)){m.remove();document.removeEventListener('click',off)}}),0);
}
/* T004 (P01 · F13): 브라우저 입력창 2번 대신 카드 안에서 이름 · 근무일을 바로 고친다. Enter = 저장, Esc = 취소 (창 닫기로 새지 않음), 카드 밖 클릭 = 취소. 근무일 0 = 핵심 일정 */
function wzEdit(n,card){
  if(!card)return;document.querySelectorAll('.wzmenu').forEach(x=>x.remove());
  card.replaceChildren();card.classList.add('editing');card.setAttribute('data-own-esc','1');card.setAttribute('data-own-save','1');card.onclick=null;
  const nm=el('input');nm.type='text';nm.value=n.title;nm.setAttribute('aria-label','업무 이름');
  const dd=el('input');dd.type='number';dd.min='0';dd.value=n.milestone?0:n.days||1;dd.setAttribute('aria-label','근무일 (0이면 핵심 일정)');dd.title='근무일 (0이면 핵심 일정)';
  const drow=el('label','wzed-d');drow.append(dd,el('small','','근무일 (0 = 핵심 일정)'));
  const ok=el('button','primary','저장');ok.type='button';const no=el('button','','취소');no.type='button';
  let over=false;
  const out=ev=>{if(!card.isConnected){document.removeEventListener('pointerdown',out,true);return}
    if(ev.target&&ev.target.closest&&ev.target.closest('#wz .uiw-save'))return;   // T004 fix1 (V1R1-04): 머리줄 [일정표에 넣기] 는 편집을 먼저 반영 (wzHeadSave), 버리지 않음
    if(!card.contains(ev.target))done(false)};
  const done=save=>{if(over)return;over=true;if(WZ_ED===done)WZ_ED=null;document.removeEventListener('pointerdown',out,true);
    if(save){n.title=nm.value.trim()||n.title;n.days=Math.max(0,+dd.value||0);n.milestone=!n.days}wzRender()};
  const key=ev=>{if(ev.isComposing||ev.keyCode===229)return;   // 한글 입력 중 Enter 는 무시 (T002-B108)
    if(ev.key==='Enter'&&!(ev.ctrlKey||ev.metaKey)){ev.preventDefault();ev.stopPropagation();done(true)}
    else if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();done(false)}};
  WZ_ED=done;card._ownSave=()=>done(true);   // T004 fix1 (V1R1-03): 편집 중 Ctrl+Enter · Ctrl+S = 카드 저장 (index.html 창 단축키가 data-own-save 를 먼저 봄)
  nm.addEventListener('keydown',key);dd.addEventListener('keydown',key);
  ok.onclick=ev=>{ev.stopPropagation();done(true)};no.onclick=ev=>{ev.stopPropagation();done(false)};
  const r=el('div','wzact');r.append(ok,no);card.append(nm,drow,r);
  setTimeout(()=>{if(!over)document.addEventListener('pointerdown',out,true)},0);
  nm.focus();nm.select();
}
/* 오른쪽: 어드바이저 + 일정 미리보기 */
function wzSide(R){
  const a=el('section','wzadv');a.append(el('h3','','어드바이저'));
  a.append(el('div','',WZ.advice?esc(WZ.advice):'<span class="note">노드의 + 를 누르면 분석과 제안이 여기에 나옵니다.</span>'));
  if(WZ.question){const q=el('div','wzq');q.append(el('b','','확인 질문'),el('div','',esc(WZ.question)));const i=el('input');i.placeholder='답하면 다음 제안에 반영됩니다';i.value=WZ.answer||'';i.oninput=()=>WZ.answer=i.value;q.append(i);a.append(q)}
  if(WZ.cons.length){const cs=el('div','wzcons');cs.append(el('b','','동시에 고려할 것'));
    WZ.cons.forEach(c=>{const l=el('label');const k=el('input');k.type='checkbox';k.checked=!!c.added;k.disabled=!!c.added;
      k.onchange=()=>{c.added=true;WZ.nodes.push({key:'n'+(++WZ.seq),title:c.title,why:c.why,days:c.days||(c.asTask?3:0),milestone:!(c.days||c.asTask),after:c.from&&c.from!=='root'?[c.from]:[],link:'SS',state:'chosen',fresh:true});wzRender()};
      l.append(k,el('span','',' <b>'+esc(c.title)+'</b><br><small class="note">'+esc(c.why||'')+'</small>'));cs.append(l)});
    cs.append(el('small','note','체크하면 업무 노드로 추가됩니다.'));a.append(cs)}
  R.append(a);
  const plan=wzPlan(),p=el('section','wzplan');
  p.append(el('h3','','만들어질 일정 '+plan.list.length+'건'));
  if(plan.list.length){const ol=el('ol');plan.list.forEach(x=>ol.append(el('li','',(x.n.milestone?'◆ ':'')+esc(x.n.title)+' <small class="note">'+iso(x.s)+(x.n.milestone?'':' ~ '+iso(x.e))+'</small>')));p.append(ol);
    p.append(el('div','note','완료 예상 '+iso(plan.end)+' · 근무일 기준'))}
  else p.append(el('div','note','고른 업무가 여기에 순서대로 쌓입니다.'));
  const gi=el('input');gi.value=WZ.group||'';gi.setAttribute('aria-label','그룹 이름');gi.placeholder='그룹 이름';gi.oninput=()=>WZ.group=gi.value;
  const row=el('div','rowx');row.append(gi);p.append(row);   // T004 impl2: [일정표에 넣기] 는 머리줄 한곳 (wzHeadSave)
  p.append(el('small','note','AI 사용 '+WZ.calls+'회 · 약 $'+WZ.cost.toFixed(2)));
  R.append(p);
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
/* ---------- AI 호출 ---------- */
async function wzAsk(key){
  if(WZ.busy)return;const by={};WZ.nodes.forEach(n=>by[n.key]=n);const focus=by[key];
  WZ.busy=true;wzRender();
  const chosen=WZ.nodes.filter(n=>n.state==='chosen').map(n=>({key:n.key,title:n.title,days:n.milestone?0:n.days,after:n.after}));
  const existing=ORDER.filter(i=>T[i]&&!isGrp(i)).slice(0,120).map(i=>({id:i,part:T[i].part,name:T[i].name,s:iso(T[i].s),e:iso(T[i].e)}));
  try{const r=await api('wf_step',{project:project,part:WZ.part,start:WZ.start,goal:WZ.goal,answer:WZ.answer,step:WZ.calls+1,chosen:chosen,existing:existing,
      focus:key==='root'?'':focus.title+' ('+key+')'});
    const st=r.step||{};WZ.calls++;WZ.cost+=r.cost||0;WZ.advice=st.advice||'';WZ.question=st.question||'';
    const map={};(st.options||[]).forEach(o=>{map[o.key]='n'+(++WZ.seq)});
    const fresh=new Set(Object.values(map));
    (st.options||[]).forEach(o=>{let after=[...new Set((o.after||[]).map(k=>map[k]||k))].filter(k=>fresh.has(k)||(by[k]&&by[k].state!=='skip'&&k!=='root')||(!by[k]&&T[k]));
      if(key!=='root'&&!after.some(k=>fresh.has(k)||by[k]))after.unshift(key);
      WZ.nodes.push({key:map[o.key],title:String(o.title||'').slice(0,80),detail:o.detail,why:o.why,days:Math.max(0,Math.round(+o.days||0)),milestone:!!o.milestone||!(+o.days),
        after:after,link:o.link==='SS'?'SS':'FS',role:o.role,group:o.group,state:'sugg',fresh:true})});
    (st.considerations||[]).forEach(c=>{if(!WZ.cons.some(x=>x.title===c.title))WZ.cons.push({title:c.title,why:c.why,asTask:!!c.asTask,days:+c.days||0,from:key})});
    if(st.done&&!(st.options||[]).length)WZ.advice=(WZ.advice?WZ.advice+' ':'')+'필요한 업무가 거의 갖춰졌습니다. 오른쪽에서 확인하고 일정표에 넣으세요.';
    WZ.answer='';
  }catch(e){WZ.advice='제안을 받지 못했습니다: '+e.message}
  WZ.busy=false;wzRender();
}
/* ---------- 일정표에 넣기 ---------- */
/** 머리줄 [일정표에 넣기]. 고른 업무가 없으면 띠로 알림 (예전에는 단추가 잠겨 있었음) */
function wzHeadSave(){
  if(WZ_ED)WZ_ED(true);   // T004 fix1 (V1R1-04): 카드 편집 중이면 그 내용을 먼저 반영한 뒤 넣는다
  const plan=wzPlan();if(!plan.list.length)return {ok:false,error:'일정표에 넣을 업무를 먼저 고르세요.'};
  wzCommit(plan);return true}
function wzCommit(plan){
  const part=WZ.part;if(!canPart(part)){uiNote('이 파트를 편집할 권한이 없습니다.');return}   // T004: alert 대신 창
  const list=plan.list;if(!list.length)return;
  const gid=nextId(part),ids={};
  T[gid]={id:gid,part:part,p:'',name:(WZ.group||'AI 업무').slice(0,60),owner:WZ.owner,s:list[0].s,e:plan.end,status:'todo',delay:0,move:0,deps:[],ms:[]};
  let at=ORDER.length;for(let i=ORDER.length-1;i>=0;i--){if(T[ORDER[i]]&&T[ORDER[i]].part===part){at=i+1;break}}
  ORDER.splice(at++,0,gid);
  list.forEach(x=>{const id=nextId(part);ids[x.n.key]=id;T[id]={id:id,part:part,p:gid,name:x.n.title,owner:WZ.owner,s:x.s,e:x.e,status:'todo',delay:0,move:0,deps:[],ms:[]};if(x.n.milestone)T[id].kind='ms';ORDER.splice(at++,0,id)});
  list.forEach(x=>{T[ids[x.n.key]].deps=(x.n.after||[]).map(k=>ids[k]?{id:ids[k],type:x.n.link||'FS'}:T[k]&&k!==gid?{id:k,type:x.n.link||'FS'}:null).filter(Boolean)});
  folded[part]=false;folded['g:'+gid]=false;sel=gid;$('wz').close();
  msg='AI 업무 마법사로 '+list.length+'건을 "'+part+'"에 넣었습니다. 확인 후 저장을 누르세요. 되돌리기로 취소할 수 있습니다.';
  if(plan.end>END-10)setRange();changed();wzReset();
}
