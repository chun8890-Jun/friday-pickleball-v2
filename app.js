'use strict';
// 2.0 測試版原有部署網址，請勿改成 1.0 的 API。
const API_URL='https://script.google.com/macros/s/AKfycbxjoRLAqO3kr94Pur2eODe9_ajRgDgWsSad0zV65-B1AqmPPZw1IeTP1QAFTQOTdBqa/exec';
const VERSION='2.0.12';
const GROUP_REGISTRATION_MAX=8;
const MANAGER_GROUP_REGISTRATION_MAX=16;
const LEVELS=['沒有打過','初學者程度','能來回擊球程度'];
const PADDLES=['自備球拍','沒有球拍，需租借公用球拍'];
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const yes=v=>v===true||v==='true'||v==='1';
const options=(items,selected)=>items.map(x=>'<option '+(x===selected?'selected':'')+'>'+esc(x)+'</option>').join('');
const opt=(v,t,selected)=>'<option value="'+esc(v)+'" '+(String(v)===String(selected)?'selected':'')+'>'+esc(t)+'</option>';
const button=(label,act,id='',cls='secondary',extra='')=>'<button type="button" class="btn '+cls+'" data-act="'+esc(act)+'" data-id="'+esc(id)+'" '+extra+'>'+esc(label)+'</button>';
const show=id=>$(id).classList.remove('hidden'),hide=id=>$(id).classList.add('hidden');
const dataForm=form=>Object.fromEntries(new FormData(form).entries());
const statusText=e=>e.hidden?'已隱藏（'+({cancelled:'活動取消',closed:'停止報名',open:'原為開放'}[e.status]||'停止報名')+'）':e.status==='cancelled'?'活動取消':e.past?'已結束':e.registrationClosed?'已截止':e.confirmed>=e.capacity?(e.waitFull?'已額滿':'開放候補'):'開放報名';
const fmtDate=v=>v||'';
const fmtDeadline=v=>v?new Date(v).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false,month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'未設定';
const imageURL=url=>/^https:\/\//i.test(url||'')||url==='20270101.jpg'?url:'';
let events=[],dash=null,token='',participantEvent='',modalBusy=false,publicDataLoaded=false;
let publicEventsEpoch=0,dashEpoch=0,publicScope='',resourceEpoch=0;
const sectionEpochs={venues:0,members:0,hosts:0};
let selectedEvent=new URL(location.href).searchParams.get('event')||'';
let dashboardTab='manage';
function jsonp(params,timeout=18000){return new Promise((resolve,reject)=>{
 const cb='jsonp_'+Date.now()+'_'+Math.random().toString(36).slice(2),script=document.createElement('script');
 let done=false;const timer=setTimeout(()=>finish(new Error('連線逾時')),timeout);
 function finish(error,value){if(done)return;done=true;clearTimeout(timer);delete window[cb];script.remove();error?reject(error):resolve(value);}
 window[cb]=value=>finish(null,value);script.onerror=()=>finish(new Error('無法連線 Apps Script，請檢查部署網址及權限'));
 script.src=API_URL+'?'+new URLSearchParams({...params,callback:cb});script.referrerPolicy='no-referrer';document.head.appendChild(script);
});}
const EARLY_RESULT_ACTIONS=new Set(['register','registerGroup','managerRegister','managerRegisterGroup','batchRegister','cancel','deleteRegistration','swapRegistration','clearRegistrations','resetCancelCode']);
function checkedResult(r){if(!r.ok)throw new Error(r.error||'操作失敗');return r;}
async function post(data){
 const requestId=crypto.randomUUID(),proof=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
 const params={action:'getResult',requestId,proof};
 // 不重送 POST。對報名與名單異動，若 POST 較慢可提早查一次結果；後端只在 flush 完成後回傳。
 const submitted=fetch(API_URL,{method:'POST',mode:'no-cors',body:new URLSearchParams({...data,lite:'1',requestId,proof}),headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8'},referrerPolicy:'no-referrer'}).then(()=>true,()=>false);
 if(EARLY_RESULT_ACTIONS.has(data.action)){
  let timerId;
  const first=await Promise.race([submitted.then(()=>false),new Promise(resolve=>{timerId=setTimeout(()=>resolve(true),900);})]);
  clearTimeout(timerId);
  if(first){
   // 限制探查等待時間，且網路錯誤時保留原有確認流程；不無限制平行輪詢。
   let ready=null;try{ready=await jsonp(params,4500);}catch(err){}
   if(ready&&!ready.pending)return checkedResult(ready);
  }
 }
 if(!await submitted)throw new Error('連線中斷，請先更新頁面確認是否已送出，避免重複操作');
 for(let i=0;i<25;i++){if(i>0)await new Promise(r=>setTimeout(r,i<3?600:1200));const r=await jsonp(params);if(!r.pending)return checkedResult(r);}
 throw new Error('系統尚未回覆，請先重新整理確認結果，勿重複送出。');
}
const api=p=>post({...p,token});
function note(id,msg,error=false){const el=$(id);el.textContent=msg;el.classList.remove('hidden','error','success');el.classList.add(error?'error':'success');}
function result(msg,error=false){const el=$('modalResult');el.className='result '+(error?'error':'success');el.textContent=msg;}
function modal(title,body,submit){if(modalBusy)return;$('modalTitle').textContent=title;$('modalBody').innerHTML=body;result('');
 if(!$('modal').open)$('modal').showModal();const form=$('modalBody').querySelector('form');
 if(form&&submit)form.addEventListener('submit',async e=>{e.preventDefault();if(modalBusy)return;modalBusy=true;const btn=e.submitter;btn.disabled=true;result('處理中，請稍候…');try{const r=await submit(dataForm(form),form);if(r!==undefined)result(typeof r==='string'?r:r.message||'完成');}catch(err){result(err.message,true);}finally{modalBusy=false;if(btn.isConnected)btn.disabled=false;}});
}
function closeModal(){if(!modalBusy&&$('modal').open)$('modal').close();}
$('modalClose').onclick=closeModal;$('modal').addEventListener('cancel',e=>{if(modalBusy)e.preventDefault();});
$('modal').addEventListener('close',()=>{$('modalBody').innerHTML='';result('');});
function shareURL(id){const url=new URL(location.href);url.search='';url.hash='';url.searchParams.set('event',id);return url.href;}
async function share(id){const url=shareURL(id);try{await navigator.clipboard.writeText(url);alert('場次網址已複製，可貼到 LINE 群組');}catch(e){prompt('請複製場次網址',url);}}
function promotionBadge(){return '<span class="promotion-badge">候補遞補成功</span>';}
function historyTime(t){if(!t)return '';const d=new Date(t);return Number.isFinite(+d)?d.toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'}):'';}
function rosterHTML(e){if(e.past||e.status==='cancelled')return '';const names=(v,marks)=>v?.length?'<ol>'+v.map((n,i)=>'<li>'+esc(n)+(marks?.[i]===true?promotionBadge():'')+'</li>').join('')+'</ol>':'<p class="muted">暫無</p>';
 return '<details class="roster" open><summary>報名名單（正取 '+e.confirmed+'／候補 '+e.waitlist+'）</summary><div class="roster-cols"><div><h4>正取</h4>'+names(e.confirmedNames,e.confirmedPromoted)+'</div><div><h4>候補</h4>'+names(e.waitlistNames)+'</div></div></details>';}
function uniqueCourts(items){
 const seen=new Set();return items.filter(v=>typeof v==='string').map(v=>v.trim()).filter(v=>{const k=v.normalize('NFKC').toLowerCase();if(!v||seen.has(k))return false;seen.add(k);return true;});
}
function courtArray(v){return Array.isArray(v)?uniqueCourts(v):[];}
function parseCourtText(text){return uniqueCourts(String(text||'').split(/[,，、;；\r\n]+/));}
function checkedCourts(form){const arr=uniqueCourts([...form.getAll('courtChoice'),...parseCourtText(form.get('courtOther'))]);return validateCourts(arr);}
function validateCourts(arr){if(arr.length>30||arr.some(v=>v.length>40||/[\u0000-\u001f\u007f,，、;；]/.test(v)))throw new Error('最多 30 個球場編號，每個限 40 字');return arr;}
function courtSummary(v){return courtArray(v).join('、');}
function courtLine(v,label='球場'){const s=courtSummary(v);return s?'<div class="court-display">'+label+'：'+esc(s)+'</div>':'';}
function courtChoices(available,selected=[]){
 const keys=new Set(courtArray(selected).map(v=>v.normalize('NFKC').toLowerCase()));
 const values=uniqueCourts([...courtArray(selected),...courtArray(available)]);
 return values.length?values.map(v=>'<label class="court-option"><input type="checkbox" name="courtChoice" value="'+esc(v)+'" '+(keys.has(v.normalize('NFKC').toLowerCase())?'checked':'')+'><span>'+esc(v)+'</span></label>').join(''):'<p class="muted">尚無預設球場選項，可在下方自行輸入。</p>';
}
function courtPicker(available,selected){
 return '<fieldset class="span2 court-picker"><legend>球場編號／名稱（可複選、可留空）</legend><div id="courtChoices" class="court-options">'+courtChoices(available,selected)+'</div><label>自行輸入其他球場<input name="courtOther" id="courtOther" maxlength="1500" placeholder="例如 C 場、D 場、3 號場"></label><p class="muted">使用逗號、頓號分隔。切換常用地址會清除原球場勾選；正取人數請另外設定。</p></fieldset>';
}
function mapLink(e){return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(e.address||e.venue);}
function publicCard(e){const full=e.confirmed>=e.capacity,regClosed=e.registrationClosed||(full&&e.waitFull),img=imageURL(e.imageUrl),progress=Math.max(0,Math.min(100,e.confirmed/Math.max(1,e.capacity)*100));
 return '<article class="event-card"><div class="card-title"><h3>'+esc(e.title||'歡樂打球')+'</h3><span class="tag '+(e.registrationClosed?'closed':full?'wait':'')+'">'+esc(statusText(e))+'</span></div><div class="role-line">團主：'+esc(e.hostName)+(e.teamName?' ｜ '+esc(e.teamName):'')+'</div><div class="event-meta"><div>📅 '+esc(fmtDate(e.date))+' '+esc(e.weekday)+'　'+esc(e.startTime)+'–'+esc(e.endTime)+'</div><div>📍 '+esc(e.venue)+'</div>'+courtLine(e.courts)+(e.address?'<div class="address">'+esc(e.address)+'　<a href="'+esc(mapLink(e))+'" target="_blank" rel="noopener noreferrer">地圖導航</a></div>':'')+'<div>每人 '+esc(e.fee||0)+' 元</div><div class="status-note">截止：'+esc(fmtDeadline(e.deadline))+'</div></div>'+
 (e.announcement?'<p class="announce">'+esc(e.announcement)+'</p>':'')+(e.description?'<div class="description">'+esc(e.description)+'</div>':'')+(img?'<a class="image-link" href="'+esc(img)+'" target="_blank" rel="noopener noreferrer"><img loading="lazy" class="dm" src="'+esc(img)+'" alt="活動 DM"></a>':'')+
 '<div class="counts"><span class="pill">正取 '+e.confirmed+'/'+e.capacity+'</span><span class="pill wait">候補 '+e.waitlist+(e.waitLimit===null?'':'/'+e.waitLimit)+'</span></div><div class="progress"><span style="width:'+progress+'%"></span></div>'+rosterHTML(e)+'<div class="card-actions">'+button(regClosed?(e.registrationClosed?'已截止':'候補額滿'):full?'加入候補':'立即報名','register',e.eventId,'primary',regClosed?'disabled':'')+button('幫親友代報','groupRegister',e.eventId,'secondary',regClosed?'disabled':'')+button('取消報名','cancel',e.eventId,'secondary',e.cancellationClosed?'disabled':'')+button('複製場次連結','share',e.eventId,'secondary')+'<a class="btn secondary" href="https://social-plugins.line.me/lineit/share?url='+encodeURIComponent(shareURL(e.eventId))+'" target="_blank" rel="noopener noreferrer">LINE 分享</a></div></article>';
}
function renderEvents(){if(!publicDataLoaded)return;let list=events.slice();const q=$('search').value.trim().toLowerCase(),date=$('filterDate').value,host=$('filterHost').value,mode=$('filterStatus').value;
 if(selectedEvent){list=list.filter(e=>e.eventId===selectedEvent);show('showAll');}else{hide('showAll');list=list.filter(e=>(!q||[e.title,e.venue,e.address,courtSummary(e.courts),e.hostName,e.teamName].join(' ').toLowerCase().includes(q))&&(!date||e.date===date)&&(!host||e.hostName===host)&&(mode==='all'||mode==='history'&&e.past||mode==='upcoming'&&!e.past||mode==='available'&&!e.registrationClosed&&!(e.confirmed>=e.capacity&&e.waitFull)));}
 $('events').innerHTML=list.map(publicCard).join('')||'<p class="loading">'+(selectedEvent?'此場次不存在、已隱藏或已移除。':'沒有符合的場次。')+'</p>';
}
function requestedPublicScope(){return selectedEvent?'detail:'+selectedEvent:({history:'history',all:'all'}[$('filterStatus').value]||'upcoming');}
async function loadEvents(strict=false){const epoch=++publicEventsEpoch,scope=requestedPublicScope();
 if(scope!==publicScope){publicDataLoaded=false;$('events').innerHTML='<p class="loading">場次載入中…</p>';if(selectedEvent)show('showAll');}
 try{const r=await jsonp({action:'getEvents',scope:selectedEvent?'detail':scope,...(selectedEvent?{eventId:selectedEvent}:{})});if(epoch!==publicEventsEpoch)return;if(!r.ok)throw new Error(r.error);if(r.version!==VERSION)throw new Error('後端尚未升級成功，請先完成新版 Apps Script 部署');
 events=r.data||[];publicScope=scope;publicDataLoaded=true;const names=[...new Set(events.map(e=>e.hostName))];let h=$('filterHost').value;if(h&&!names.includes(h))names.push(h);$('filterHost').innerHTML=opt('','所有團主',h)+names.map(n=>opt(n,n,h)).join('');
 $('updatedAt').textContent='更新：'+new Date().toLocaleTimeString('zh-TW');hide('notice');renderEvents();
 }catch(err){if(epoch!==publicEventsEpoch)return;if(strict===true)throw err;note('notice',err.message,true);if(!publicDataLoaded)$('events').innerHTML='<p class="loading">場次載入失敗，請點選更新場次。</p>';}}
 $('refreshBtn').onclick=loadEvents;['search','filterDate','filterHost'].forEach(id=>$(id).addEventListener('input',renderEvents));
 $('filterStatus').addEventListener('input',()=>{if(publicScope!==requestedPublicScope()||!publicDataLoaded)loadEvents();else renderEvents();});
 $('showAll').onclick=()=>{selectedEvent='';const u=new URL(location.href);u.searchParams.delete('event');history.replaceState(null,'',u.href);loadEvents();};
 function eventById(id,managed=false){const e=(managed?dash?.events:events)?.find(e=>e.eventId===id);if(!e)throw new Error('找不到場次，請重新整理');return e;}
 function paddleBorrowNote(){return '<aside class="paddle-borrow-note"><strong>球拍借用</strong><p>建議自己準備或跟球友借，球場可租借但需要押金</p></aside>';}
 function regFields(publicForm=true,withNotice=true){return '<label>姓名／暱稱<input name="name" required maxlength="40" placeholder="請輸入報名姓名"></label><label>自訂四位數取消碼<input name="cancelCode" required inputmode="numeric" pattern="[0-9]{4}" maxlength="4" '+(!publicForm?'value="1234"':'')+' placeholder="請設定四位數字"></label><label>球技程度<select name="level">'+options(LEVELS,LEVELS[0])+'</select></label><label>球拍需求<select name="paddleRental">'+options(PADDLES,PADDLES[0])+'</select></label>'+(withNotice?paddleBorrowNote()+'<p class="muted">'+(publicForm?'送出後，所填姓名／暱稱會顯示在公開報名名單。可使用暱稱，請勿填寫私密資訊。':'代為報名的姓名／暱稱會公開顯示，請先取得球友同意。取消碼預設 1234，可自行修改；因預設碼容易被猜到，建議更改並私下轉告。')+'</p>':'');}
 function disableForm(form){form.querySelectorAll('input,select,textarea,button').forEach(el=>el.disabled=true);}
 // 成功回覆內含最新本場名單，只更新本場；資料過大或附加讀取失敗時才重新向伺服器查詢。
 async function refreshRegistrationViews(r,id,managed=false){
  const f=r.refresh;
  if(f){
   const managerReady=!managed||!!(f.managedEvent?.eventId===id&&f.participants?.ok&&dash?.events?.some(e=>e.eventId===id));
   const scope=publicScope||requestedPublicScope(),ev=f.publicEvent;
   const relevant=!!ev&&(scope.startsWith('detail:')?scope==='detail:'+id:scope==='all'||(scope==='history'?ev.past:!ev.past));
   const exists=events.some(e=>e.eventId===id);
   const publicReady=(!relevant&&!exists)||(publicDataLoaded&&(!relevant||exists));
   if(publicReady&&managerReady){
    if(publicDataLoaded&&exists){publicEventsEpoch++;events=relevant?events.map(e=>e.eventId===id?ev:e):events.filter(e=>e.eventId!==id);$('updatedAt').textContent='更新：'+new Date().toLocaleTimeString('zh-TW');hide('notice');renderEvents();}
    if(managed){dashEpoch++;dash.events=dash.events.map(e=>e.eventId===id?f.managedEvent:e);renderManaged();await viewParticipants(id,false,f.participants);}
    return;
   }
  }
  // 快照缺失時才重新查詢；範圍切換後不回到完整歷史清單。
  await Promise.all([loadEvents(true),managed?(async()=>{await loadDash(true);if(dash?.events?.some(e=>e.eventId===id))await viewParticipants(id);})():Promise.resolve()]);
 }
 async function registrationSuccess(r,id,managed,msg){
  result(msg);
  try{await refreshRegistrationViews(r,id,managed);}
  catch(err){result(msg+'\n\n操作已成功，名單畫面更新未完成，請關閉視窗後手動更新名單。');}
 }
 function openRegister(id,managed=false){const e=eventById(id,managed);modal(managed?'代為報名':'活動報名','<p class="muted">'+esc(e.title)+'｜'+esc(e.date)+' '+esc(e.startTime)+'</p><form>'+regFields(!managed)+'<button class="btn primary full" type="submit">送出報名</button></form>',async(d,form)=>{
  const r=await (managed?api:post)({...d,action:managed?'managerRegister':'register',eventId:id});form.remove();await registrationSuccess(r,id,managed,r.message+'\n取消碼：'+r.cancelCode+'（請私下保存或轉告球友）');
 });}
 // 多人資料使用同名欄位，FormData.getAll 按畫面排列收集；不把取消碼儲存在瀏覽器。
 function guestRowHTML(i,managed=false){
  return '<fieldset class="guest-row"><legend>第 '+i+' 位球友</legend><div class="form-grid">' +regFields(!managed,false)+'</div><button class="btn secondary small guest-remove" type="button" data-remove-guest '+(i===1?'disabled':'')+'>移除此位</button></fieldset>';
 }
 function groupPeople(formData,managed=false){
  const max=managed?MANAGER_GROUP_REGISTRATION_MAX:GROUP_REGISTRATION_MAX;
  const fields=['name','cancelCode','level','paddleRental'],lists=fields.map(k=>formData.getAll(k)),n=lists[0].length;
  if(n<1||n>max||lists.some(a=>a.length!==n))throw new Error('每次可代報 1 至 '+max+' 人，請確認每位球友資料');
  const names=new Set();
  return Array.from({length:n},(_,i)=>{
   const p=Object.fromEntries(fields.map((k,j)=>[k,String(lists[j][i]).trim()]));
   if(!p.name||p.name.length>40||/[\u0000-\u001f\u007f]/.test(p.name)||!/^\d{4}$/.test(p.cancelCode)||!LEVELS.includes(p.level)||!PADDLES.includes(p.paddleRental))throw new Error('請確認第 '+(i+1)+' 位球友的資料及四位數取消碼');
   const key=p.name.normalize('NFKC').toLowerCase();if(names.has(key))throw new Error('第 '+(i+1)+' 位姓名重複，請使用不同暱稱');names.add(key);return p;
  });
 }
 function groupResultText(r){return r.message+'\n\n'+r.added.map((p,i)=>(i+1)+'. '+p.name+'｜'+(p.status==='confirmed'?'正取':'候補第 '+p.queueNo+' 位')+'\n取消碼：'+p.cancelCode).join('\n\n')+'\n\n請私下保存各人的取消碼或分別轉告本人。取消報名時可個別使用該姓名及取消碼。';}
 function groupCapacityHint(e){
  const free=Math.max(0,Number(e.capacity)-Number(e.confirmed)),wait=e.waitLimit==null?'候補不限':'剩餘候補 '+Math.max(0,Number(e.waitLimit)-Number(e.waitlist))+' 位';
  return '目前剩餘正取 '+free+' 位｜'+wait+'（以送出時為準）';
 }
 function bindGuestRows(list,add,submit,managed=false){
  const max=managed?MANAGER_GROUP_REGISTRATION_MAX:GROUP_REGISTRATION_MAX;
  const refresh=()=>{const rows=Array.from(list.querySelectorAll('.guest-row'));rows.forEach((row,i)=>{row.querySelector('legend').textContent='第 '+(i+1)+' 位球友';row.querySelector('[data-remove-guest]').disabled=rows.length===1;});add.disabled=rows.length>=max;submit.textContent='送出 '+rows.length+' 位報名';};
  add.onclick=()=>{if(modalBusy)return;const n=list.querySelectorAll('.guest-row').length;if(n>=max)return;list.insertAdjacentHTML('beforeend',guestRowHTML(n+1,managed));refresh();list.lastElementChild.querySelector('input').focus();};
  list.onclick=e=>{const b=e.target.closest('[data-remove-guest]');if(!b||b.disabled||modalBusy||list.querySelectorAll('.guest-row').length<=1)return;b.closest('.guest-row').remove();refresh();};
  refresh();return refresh;
 }
 function openGroupRegister(id,managed=false){
  const e=eventById(id,managed),max=managed?MANAGER_GROUP_REGISTRATION_MAX:GROUP_REGISTRATION_MAX;
  if(managed&&(e.hidden||e.status==='cancelled'))throw new Error('請先恢復場次');
  if(!managed&&(e.registrationClosed||(e.confirmed>=e.capacity&&e.waitFull)))throw new Error('本場已截止或候補額滿');
  if(managed&&e.confirmed>=e.capacity&&e.waitFull)throw new Error('正取及候補已額滿，請先調整名額');
  let refresh=()=>{};
  const managedNote=managed?'<div class="group-availability manager-group-note">'+(e.registrationClosed?'目前未對外開放報名；管理端仍可代報，不會重新開放報名。':'目前使用管理端代報。')+' 取消碼預設 1234，可個別修改。預設碼容易被猜到，建議每位球友改用自己的取消碼。</div>':'';
  const intro=managed?'可以一次替多位球友新增報名。':'可包含自己及親友。';
  modal(managed?'多人代報':'幫親友代報','<p class="muted">'+esc(e.title)+'｜'+esc(e.date)+' '+esc(e.startTime)+'</p><div class="group-availability">'+esc(groupCapacityHint(e))+'</div>'+managedNote+'<p class="muted">'+intro+'每人各占一個名額，依填寫順序分配正取、候補；姓名／暱稱會公開，請先取得本人同意，勿填寫私密資訊。若剩餘名額不足，本次所有人均不新增。</p><form id="groupRegForm" autocomplete="off">'+paddleBorrowNote()+'<div id="guestRows">'+guestRowHTML(1,managed)+'</div><button type="button" class="btn secondary full" id="addGuest">＋ 再新增一位球友（最多 '+max+' 位）</button><button id="submitGuests" type="submit" class="btn primary full">送出 1 位報名</button></form>',async(d,form)=>{
   const people=groupPeople(new FormData(form),managed);
   disableForm(form);
   let r;try{r=await (managed?api:post)({action:managed?'managerRegisterGroup':'registerGroup',eventId:id,people:JSON.stringify(people)});}
   catch(err){form.querySelectorAll('input,select,textarea,button').forEach(el=>el.disabled=false);refresh();throw err;}
   // 已成功時移除表單，避免再次點擊送出。取消碼只放在此私人回覆，即使頁面更新失敗也保留。
   form.remove();await registrationSuccess(r,id,managed,groupResultText(r));
  });
  refresh=bindGuestRows($('guestRows'),$('addGuest'),$('submitGuests'),managed);
 }
 function openCancel(id){const e=eventById(id);modal('取消報名','<p class="muted">'+esc(e.title)+'</p><form><label>報名姓名／暱稱<input name="name" required maxlength="40"></label><label>取消碼<input name="cancelCode" required inputmode="numeric" pattern="[0-9]{4,6}" maxlength="6"></label><button class="btn danger full">確認取消</button></form>',async(d,f)=>{const r=await post({...d,action:'cancel',eventId:id});f.remove();await registrationSuccess(r,id,false,r.message);});}
function openLogin(){modal('團主／管理員登入','<form><label>登入身分<select name="role" id="loginRole"><option value="host">團主</option><option value="admin">管理員</option></select></label><label id="usernameLabel">團主帳號<input name="username" autocomplete="username" required></label><label>密碼<input name="password" type="password" required autocomplete="current-password"></label><button class="btn primary full">登入</button></form>',async(d,f)=>{
 const r=await post(d.role==='admin'?{action:'adminLogin',pin:d.password}:{action:'hostLogin',username:d.username,password:d.password});token=r.token;dashboardTab='manage';$('manageFilter').value='active';
 try{await loadDash(true);}catch(err){token='';throw err;}f.reset();$('modal').close();hide('publicPanel');show('dashboard');switchTab('manage');return undefined;
 });$('loginRole').onchange=()=>{const admin=$('loginRole').value==='admin';$('usernameLabel').classList.toggle('hidden',admin);$('usernameLabel').querySelector('input').required=!admin;};}
function openApply(){modal('申請團主','<p class="muted">申請後需由管理員核准，才可登入開團。</p><form><label>團主名稱<input name="name" required maxlength="40"></label><label>團名<input name="teamName" required maxlength="80"></label><label>帳號（英文、數字、底線）<input name="username" required pattern="[A-Za-z0-9_.-]{4,40}" autocomplete="username"></label><label>自訂密碼（至少 12 字元，包含英文及數字）<input name="password" required minlength="12" maxlength="128" type="password" autocomplete="new-password"></label><label>再次確認密碼<input name="confirmPassword" required type="password" autocomplete="new-password"></label><button class="btn primary full">送出申請</button></form>',async(d,f)=>{if(d.password!==d.confirmPassword)throw new Error('兩次密碼不同');const {confirmPassword,...rest}=d;const r=await post({...rest,action:'hostApply'});f.reset();disableForm(f);return r;});}
$('loginOpen').onclick=()=>token?(hide('publicPanel'),show('dashboard'),loadDash()):openLogin();$('applyOpen').onclick=openApply;
$('backHome').onclick=()=>{hide('dashboard');show('publicPanel');loadEvents();loadAnnouncements();};
async function logout(){try{if(token)await api({action:'logout'});}catch(e){}token='';dash=null;resourceEpoch++;participantEvent='';hide('dashboard');show('publicPanel');hide('participantsPanel');$('participants').innerHTML='';$('managedEvents').innerHTML='';$('hosts').innerHTML='';$('members').innerHTML='';$('venues').innerHTML='';$('profileForm').reset();managedAnnouncements=[];managedAnnouncementEpoch++;$('managedAnnouncements').innerHTML='';hide('announcementTab');loadEvents();loadAnnouncements();}
$('logout').onclick=logout;
function dashNote(msg,error=false){note('dashMessage',msg,error);}
async function loadDash(strict=false){const epoch=++dashEpoch,session=token;try{const r=await api({action:'dashboard',lite:'1',scope:$('manageFilter').value||'active'});if(epoch!==dashEpoch||token!==session)return;resourceEpoch++;dash={venues:[],members:[],hosts:[],archivedGroups:[],...r};const a=r.actor;
 $('dashTitle').textContent=a.role==='admin'?'管理員專區':'團主專區';$('dashIdentity').textContent=a.name+(a.teamName?' ｜ '+a.teamName:'');
 $('hostTab').classList.toggle('hidden',a.role!=='admin');$('announcementTab').classList.toggle('hidden',a.role!=='admin');if(a.role!=='admin'&&dashboardTab==='announcements')switchTab('manage');show('profileTab');
 const admin=a.role==='admin',pf=$('profileForm');$('profileNameLabel').textContent=admin?'管理員顯示名稱':'團主名稱';$('profileTeamLabel').textContent=admin?'團名（選填）':'團名';pf.elements.name.value=a.name||'';pf.elements.teamName.value=a.teamName||'';pf.elements.teamName.required=!admin;['currentPassword','password'].forEach(n=>{pf.elements[n].disabled=admin;pf.elements[n].closest('label').classList.toggle('hidden',admin);});
 renderManaged();
 if(participantEvent&&!dash.events.some(e=>e.eventId===participantEvent)){participantEvent='';participantViewEpoch++;hide('participantsPanel');$('participants').innerHTML='';}
 if(['venues','members','hosts'].includes(dashboardTab))await loadSection(dashboardTab);
 return r;
 }catch(err){if(epoch!==dashEpoch||token!==session)return;if(strict)throw err;dashNote(err.message,true);if(/重新登入|逾時|權限已變更/.test(err.message)){token='';dash=null;hide('dashboard');show('publicPanel');alert(err.message);}}}
$('dashRefresh').onclick=async()=>{await loadDash();if(participantEvent)await viewParticipants(participantEvent);if(dashboardTab==='announcements')await loadManagedAnnouncements();};
function switchTab(tab){if(tab==='announcements'&&dash?.actor?.role!=='admin')return;dashboardTab=tab;['manage','venues','members','hosts','profile','announcements'].forEach(t=>$('panel-'+t).classList.toggle('hidden',t!==tab));document.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('primary',b.dataset.tab===tab);b.classList.toggle('secondary',b.dataset.tab!==tab);});if(tab==='announcements')loadManagedAnnouncements();else if(['venues','members','hosts'].includes(tab))loadSection(tab);}
$('tabs').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b)switchTab(b.dataset.tab);});
// 每個管理資料分類於點選時取得最新資料；舊請求不能蓋掉新登入或刷新結果。
async function fetchResources(section,eventId=''){
 const session=token,epoch=resourceEpoch,base=dash;
 const r=await api({action:'dashboardResources',section,eventId});
 if(session!==token||epoch!==resourceEpoch||dash!==base)throw new Error('管理資料已更新，請重新操作');
 return r;
}
async function loadSection(section){
 if(!dash||section==='hosts'&&dash.actor.role!=='admin')return;
 const base=dash,el=$(section),ticket=++sectionEpochs[section];el.textContent='載入中…';
 const add=section==='venues'?$('addVenue'):section==='members'?$('addMember'):null;if(add)add.disabled=true;
 try{const r=await fetchResources(section);if(dash!==base||dashboardTab!==section||sectionEpochs[section]!==ticket)return;
  Object.assign(dash,r);({venues:renderVenues,members:renderMembers,hosts:renderHosts})[section]();if(add)add.disabled=false;
 }catch(err){if(dash===base&&dashboardTab===section&&sectionEpochs[section]===ticket)el.textContent=err.message+'（請點選更新資料重試）';}
}
async function openEventWithOptions(id='',copy=false){
 const r=await fetchResources('eventForm',copy?'':id);Object.assign(dash,r);openEvent(id,copy);
}
async function batchWithOptions(id){
 const r=await fetchResources('batch',id);Object.assign(dash,r);batch(id);
}
function archivedGroup(id){return (dash?.archivedGroups||[]).find(g=>g.hostId===id);}
function renderManaged(){if(!dash)return;const mode=$('manageFilter').value;
 const list=dash.events.filter(e=>{const h=e.hidden;return mode==='all'||mode==='hidden'&&h||mode==='history'&&e.past&&!h||mode==='active'&&!e.past&&!h;});
 $('managedEvents').innerHTML=list.map(e=>'<div class="admin-event"><div class="admin-event-head"><strong>'+esc(e.title)+'｜'+esc(e.date)+' '+esc(e.startTime)+'</strong><span class="tag '+(e.registrationClosed?'closed':'')+'">'+esc(statusText(e))+'</span></div><p>團主 '+esc(e.hostName)+(e.archivedOwner||archivedGroup(e.ownerId)?'（管理員接管）':'')+'｜'+esc(e.venue)+' '+esc(e.address)+(courtSummary(e.courts)?'<br>球場：'+esc(courtSummary(e.courts)):'')+'<br>正取 '+e.confirmed+'/'+e.capacity+'｜候補 '+e.waitlist+'｜需租借球拍 '+e.paddleCount+' 人</p><div class="card-actions">'+button('報名名單','view',e.eventId,'primary small')+button('編輯場次','editEvent',e.eventId,'secondary small')+button('複製場次','copyEvent',e.eventId,'secondary small')+(e.hidden?button('恢復顯示場次','restoreEvent',e.eventId,'secondary small'):button(e.status==='open'?'停止報名':'重新開放','toggle',e.eventId,'secondary small')+(e.status!=='cancelled'?button('取消活動','cancelEvent',e.eventId,'secondary small'):'')+button('隱藏場次','hideEvent',e.eventId,'secondary small'))+button('永久刪除場次','deleteEvent',e.eventId,'danger small')+'</div></div>').join('')||'<p class="empty">目前沒有符合的場次。</p>';
}
$('manageFilter').onchange=()=>{$('managedEvents').textContent='載入中…';loadDash();};
function memberChoice(members,forNew=true){return '<label>固定團友加入方式<select name="memberMode" class="member-mode"><option value="none">不加入固定團友</option><option value="selected">手動勾選固定團友</option><option value="all">自動加入全部固定團友</option></select></label><div class="checklist hidden">'+(members.length?members.map(m=>'<label class="choice"><input type="checkbox" name="memberIds" value="'+esc(m.memberId)+'">'+esc(m.name)+'（'+esc(m.level)+'）</label>').join(''):'<p class="muted">尚未建立固定團友名單。</p>')+'</div><p class="muted">加入場次的固定團友姓名／暱稱會公開顯示，請先取得球友同意。</p>';}
function bindMembers(){const x=$('modalBody').querySelector('.member-mode');if(x)x.onchange=()=>x.closest('form').querySelector('.checklist').classList.toggle('hidden',x.value!=='selected');}
function codesText(added){return added?.length?'\n請私下轉告各球友取消碼：\n'+added.map(a=>a.name+'：'+a.cancelCode+'（'+(a.status==='confirmed'?'正取':'候補 '+a.queueNo)+'）').join('\n'):'';}
function inputField(label,name,value='',extra=''){return '<label>'+label+'<input name="'+name+'" value="'+esc(value)+'" '+extra+'></label>';}
function openEvent(id='',copy=false){const e=id?eventById(id,true):{},newEvent=!id||copy,venues=(!newEvent&&archivedGroup(e.ownerId)?.venues)||dash.venues,def=venues.find(v=>yes(v.isDefault));let uploaded=e.imageUrl||'';
 const saved=id?venues.find(v=>v.venue===e.venue&&v.address===e.address):def;
 const admin=dash.actor.role==='admin'&&(!id||copy||e.ownerId==='admin');const ownSource=e.ownerId==='admin';const title=copy?'複製場次（只複製設定）':id?'編輯場次':'新增場次';
 modal(title,'<form><div class="form-grid">'+inputField('活動名稱','title',e.title||'歡樂打球','required maxlength="80"')+inputField('日期','date',copy?'':e.date||'','required type="date"')+inputField('開始時間','startTime',e.startTime||'20:00','required type="time"')+inputField('結束時間','endTime',e.endTime||'22:00','required type="time"')+
 (admin?inputField('本場團主名稱（留空沿用個人設定）','hostName',ownSource?e.hostNameOverride||'':'','maxlength="40" placeholder="'+esc(dash.actor.name)+'"')+inputField('本場團名（留空沿用個人設定）','teamName',ownSource?e.teamNameOverride||'':'','maxlength="80" placeholder="'+esc(dash.actor.teamName||'')+'"'):'')+
 '<label class="span2">選擇常用地址<select id="savedVenue"><option value="">自行輸入</option>'+venues.map(v=>opt(v.venueId,v.venue+'｜'+v.address,saved?.venueId||'')).join('')+'</select></label>'+inputField('場地名稱','venue',id?(e.venue??''):(def?.venue??''),'required maxlength="80"')+inputField('詳細地址','address',id?(e.address??''):(def?.address??''),'maxlength="200"')+courtPicker(saved?.courtOptions,e.courts)+
 inputField('正取人數上限','capacity',e.capacity||8,'type="number" min="1" max="300" required')+inputField('候補上限（留空不限）','waitLimit',e.waitLimit??'','type="number" min="0" max="300"')+
 inputField('每人活動費用（元）','fee',e.fee??80,'type="number" min="0" max="100000" required')+inputField('開始前幾小時截止報名／取消','cutoffHours',e.cutoffHours??4,'type="number" min="0" max="168" required')+
 '<label class="span2">活動說明<textarea name="description" rows="4" maxlength="3000">'+esc(e.description||'')+'</textarea></label><label class="span2">上傳活動 DM（JPG／PNG／WEBP，最大 5MB）<input id="imageFile" type="file" accept="image/jpeg,image/png,image/webp"></label><div class="span2"><img class="dm '+(imageURL(uploaded)?'':'hidden')+'" id="dmPreview" src="'+esc(imageURL(uploaded))+'" alt="活動 DM 預覽"><button type="button" id="removeImage" class="btn secondary small">移除活動圖片</button></div></div>'+
 (newEvent?memberChoice(dash.members):'')+'<button class="btn primary full">'+(newEvent?'建立場次':'儲存修改')+'</button></form>',async(d,f)=>{
  const formData=new FormData(f),courts=JSON.stringify(checkedCourts(formData));
  const file=$('imageFile').files[0];if(file){if(file.size>5*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('請選擇 5MB 以下 JPG、PNG 或 WEBP');result('圖片上傳中…');
  const raw=await new Promise((resolve,reject)=>{const fr=new FileReader();fr.onload=()=>resolve(fr.result.split(',')[1]);fr.onerror=()=>reject(new Error('圖片讀取失敗'));fr.readAsDataURL(file);});
  const image=await api({action:'uploadImage',base64:raw,mimeType:file.type,fileName:file.name});uploaded=image.imageUrl;$('imageFile').value='';}
  result('儲存場次中…');const r=await api({...d,action:'eventSave',eventId:newEvent?'':id,imageUrl:uploaded,courts,memberIds:JSON.stringify(formData.getAll('memberIds'))});disableForm(f);await loadEvents();await loadDash();return r.message+codesText(r.added);
 });
 $('savedVenue').onchange=()=>{const v=venues.find(v=>v.venueId===$('savedVenue').value);if(v){const f=$('modalBody').querySelector('form');f.elements.venue.value=v.venue;f.elements.address.value=v.address;}$('courtChoices').innerHTML=courtChoices(v?.courtOptions);$('courtOther').value='';};
 $('removeImage').onclick=()=>{uploaded='';$('imageFile').value='';hide('dmPreview');$('dmPreview').removeAttribute('src');};
 $('imageFile').onchange=()=>{const file=$('imageFile').files[0];if(!file)return;if(file.size>5*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type)){result('圖片格式或大小不符合規定',true);$('imageFile').value='';return;}const fr=new FileReader();fr.onload=()=>{$('dmPreview').src=fr.result;show('dmPreview');};fr.readAsDataURL(file);};bindMembers();
}
$('addEvent').onclick=async()=>{const b=$('addEvent');b.disabled=true;try{await openEventWithOptions();}catch(err){dashNote(err.message,true);}finally{b.disabled=false;}};
async function changeEvent(id,status){const e=eventById(id,true);if(!confirm('確定將「'+e.title+'」'+(status==='open'?'重新開放？（仍受截止時間限制）':status==='hidden'?'隱藏？報名資料、活動狀態及公告會保留。':status==='restore'?'恢復顯示？原活動狀態及公告會保留。':'停止報名？') ))return;const r=await api({action:'eventState',eventId:id,status});dashNote(r.message);await loadDash();if(participantEvent===id&&dash?.events.some(e=>e.eventId===id))await viewParticipants(id);await loadEvents();}
function cancelEvent(id){const e=eventById(id,true);modal('取消整場活動','<p>「'+esc(e.title)+'」將標示為取消，並停止報名及取消操作，名單保留供團主查閱。</p><form><label>取消公告<textarea name="announcement" required maxlength="300"></textarea></label><button class="btn danger full">確認取消活動</button></form>',async(d,f)=>{const r=await api({...d,action:'eventState',eventId:id,status:'cancelled'});disableForm(f);await loadDash();if(participantEvent===id)await viewParticipants(id);await loadEvents();return r;});}
function permanent(id){const e=eventById(id,true);modal('永久刪除場次','<p class="announce">「'+esc(e.title)+'」及該場所有報名資料、取消及遞補紀錄將永久刪除，無法在網站復原。若只是不要顯示，請使用隱藏場次。</p><form><label>輸入目前登入密碼確認<input name="currentPassword" type="password" required autocomplete="current-password"></label><button class="btn danger full">永久刪除場次及報名</button></form>',async(d,f)=>{let r;try{r=await api({...d,action:'eventDelete',eventId:id});}finally{f.elements.currentPassword.value='';}disableForm(f);if(participantEvent===id){participantEvent='';hide('participantsPanel');}await loadDash();await loadEvents();return r;});}
const historyActionLabels={cancel:'取消報名',removed:'管理端刪除報名',cleared:'清空名單移除',autoPromoted:'自動遞補',swapIn:'手動轉為正取',swapOut:'手動轉為候補'};
const registrationStatusLabels={confirmed:'正取',waitlist:'候補',cancelled:'取消'};
function historyRowsHTML(items){return items.map(x=>{
 const label=historyActionLabels[x.action]||'報名異動',old=registrationStatusLabels[x.fromStatus]||'',next=registrationStatusLabels[x.toStatus]||'';
 return '<li class="history-entry"><div class="history-entry-head"><strong>'+esc(x.name)+'</strong><span class="history-kind '+(x.action==='autoPromoted'?'history-promoted':(['cancel','removed','cleared'].includes(x.action)?'history-cancelled':''))+'">'+esc(label)+'</span></div><div class="history-description">'+esc(old+(old&&next?' → ':'')+next)+'<span>｜'+esc(x.actor)+'</span></div>'+(x.reason?'<div class="history-reason">'+esc(x.reason)+'</div>':'')+'<time class="muted">'+esc(historyTime(x.time))+'</time></li>';
 }).join('');}
function historyMoreHTML(page){return page?.next?button('顯示較早紀錄','moreHistory',page.next,'secondary small'):'';}
function historyPanelHTML(page){
 if(!page)return '<section class="registration-history" id="deferredHistory"><h4>取消及遞補紀錄</h4><p class="muted">需要查看誰取消、誰遞補時，點選下方按鈕。</p>'+button('查看取消及遞補紀錄','loadHistory','','secondary')+'</section>';
 const items=page?.items||[];
 return '<section class="registration-history"><div class="section-head"><h4>取消及遞補紀錄（'+Number(page?.total||0)+' 筆）</h4></div><p class="muted">只有管理員與本場團主可查看；記錄自 2.0.8 版啟用後開始累積。取消碼驗證不代表能辨識實際操作人。</p><ul class="history-list" id="registrationHistoryList">'+historyRowsHTML(items)+'</ul>'+(items.length?'':'<p class="muted">目前沒有異動紀錄。</p>')+'<div id="registrationHistoryMore">'+historyMoreHTML(page)+'</div></section>';
}
let participantViewEpoch=0;
async function loadHistory(){
 const eid=participantEvent,epoch=participantViewEpoch;if(!eid)return;
 const r=await api({action:'registrationHistory',eventId:eid});
 if(participantEvent!==eid||participantViewEpoch!==epoch)return;
 const el=$('deferredHistory');if(el)el.outerHTML=historyPanelHTML(r.history);
}
async function moreHistory(before){const eid=participantEvent,epoch=participantViewEpoch;if(!eid||!before)return;
 const r=await api({action:'registrationHistory',eventId:eid,before});
 if(participantEvent!==eid||participantViewEpoch!==epoch)return;
 const list=$('registrationHistoryList'),more=$('registrationHistoryMore');if(!list||!more)return;
 list.insertAdjacentHTML('beforeend',historyRowsHTML(r.history.items));more.innerHTML=historyMoreHTML(r.history);
}
async function viewParticipants(id,scroll=false,initial=null){const epoch=++participantViewEpoch;const e=eventById(id,true);participantEvent=id;show('participantsPanel');$('participantsTitle').textContent=e.title+'｜報名名單';$('participantActions').innerHTML=(e.hidden||e.status==='cancelled'?'':button('＋ 代為報名','managerRegister',id,'primary')+button('＋ 多人代報','managerGroupRegister',id,'primary')+button('加入固定團友','batch',id))+button('更新名單','view',id,'secondary')+button('清空本場名單','clear',id,'danger');$('participants').innerHTML='<p class="muted">載入中…</p>';
 try{const r=initial||await api({action:'participants',eventId:id});if(participantEvent!==id||participantViewEpoch!==epoch)return;const list=r.data||[];const c=list.filter(r=>r.status==='confirmed'),w=list.filter(r=>r.status==='waitlist');const rental=c.filter(r=>r.paddleRental===PADDLES[1]).length;
 function table(rs,heading){return '<h4>'+heading+'（'+rs.length+' 人）</h4>'+(rs.length?'<div class="table-wrap"><table><thead><tr><th>姓名</th><th>程度</th><th>球拍</th><th>操作</th></tr></thead><tbody>'+rs.map(r=>'<tr><td>'+esc(r.status==='waitlist'?r.queueNo+'. ':'')+esc(r.name)+(r.status==='confirmed'&&r.promotedAt?promotionBadge()+'<span class="promotion-time">'+esc(historyTime(r.promotedAt))+'</span>':'')+(yes(r.publicName)?'':'<br><span class="muted">舊報名未公開</span>')+'</td><td>'+esc(r.level||'未填寫')+'</td><td>'+esc(r.paddleRental||'未填寫')+'</td><td><div class="card-actions">'+button('刪除報名','deleteReg',r.registrationId,'danger small')+button('重設取消碼','resetCode',r.registrationId,'secondary small')+(r.status==='confirmed'&&w.length&&!e.hidden&&e.status!=='cancelled'?button('與候補互換','swap',r.registrationId,'secondary small'):'')+'</div></td></tr>').join('')+'</tbody></table></div>':'<p class="muted">暫無名單</p>');}
 $('participants').innerHTML='<p>正取 '+c.length+'/'+e.capacity+' 人｜候補 '+w.length+' 人｜正取需租借球拍 '+rental+' 人</p>'+table(c,'正取')+table(w,'候補')+historyPanelHTML(r.history);if(scroll)$('participantsPanel').scrollIntoView({behavior:'smooth',block:'start'});
 }catch(err){if(participantEvent===id&&participantViewEpoch===epoch)$('participants').textContent=err.message;}}
 $('closeParticipants').onclick=()=>{participantEvent='';participantViewEpoch++;hide('participantsPanel');$('participants').innerHTML='';};
 function batch(id){const e=eventById(id,true),group=archivedGroup(e.ownerId);if(e.ownerId!==dash.actor.id&&dash.actor.role==='admin'&&!group){modal('加入固定團友','<p>此場次屬於其他團主。你仍可代為報名，該團主登入後可使用自己的固定團友名單。</p>');return;}
 modal('加入固定團友','<p class="muted">已報名的姓名會自動略過。'+(group?' 本場使用原團隊的封存固定團友名單。':'')+'</p><form>'+memberChoice(group?group.members:dash.members)+'<button class="btn primary full">加入名單</button></form>',async(d,f)=>{if(d.memberMode==='none')throw new Error('請先選擇加入方式');const r=await api({...d,action:'batchRegister',eventId:id,memberIds:JSON.stringify(new FormData(f).getAll('memberIds'))});f.remove();await registrationSuccess(r,id,true,r.message+codesText(r.added));});bindMembers();}
 function clearRegs(id){const e=eventById(id,true);modal('清空整場報名','<p class="announce">將永久刪除「'+esc(e.title)+'」所有現有報名資料，場次及異動紀錄保留；清空也會記錄操作。</p><form><label>輸入目前登入密碼確認<input name="currentPassword" type="password" required autocomplete="current-password"></label><button class="btn danger full">確認清空</button></form>',async(d,f)=>{let r;try{r=await api({...d,action:'clearRegistrations',eventId:id});}finally{f.elements.currentPassword.value='';}f.remove();await registrationSuccess(r,id,true,r.message);});}
 async function openSwap(id){
 const eid=participantEvent,e=eventById(eid,true),r=await api({action:'participants',eventId:eid});
 if(participantEvent!==eid)return;
 const current=r.data.find(x=>x.registrationId===id&&x.status==='confirmed');
 const waiting=r.data.filter(x=>x.status==='waitlist');
 if(!current||!waiting.length)throw new Error('名單已變動，請重新整理報名名單');
 modal('正取與候補互換','<p>正取球友：'+esc(current.name)+'</p><p class="muted">請選擇一位候補與其交換。原正取球友將排到候補最後，其餘候補維持原順序。</p><form><label>選擇候補球友<select name="waitlistId" required><option value="">請選擇</option>'+waiting.map(x=>opt(x.registrationId,x.queueNo+'. '+x.name,'')).join('')+'</select></label><button class="btn primary full">確認互換</button></form>',async(d,f)=>{const result=await api({action:'swapRegistration',registrationId:id,waitlistId:d.waitlistId});f.remove();await registrationSuccess(result,eid,true,result.message);});
 }
 function renderVenues(){if(!dash)return;$('venues').innerHTML=dash.venues.map(v=>'<div class="admin-event"><strong>'+esc(v.venue)+(yes(v.isDefault)?'（預設）':'')+'</strong><p>'+esc(v.address)+'</p>'+courtLine(v.courtOptions,'可選球場')+'<div class="card-actions">'+button('編輯','editVenue',v.venueId,'secondary small')+button('刪除','deleteVenue',v.venueId,'danger small')+'</div></div>').join('')||'<p class="empty">尚未儲存常用地址。</p>';}
 function openVenue(id=''){const v=[...dash.venues,...(dash.archivedGroups||[]).flatMap(g=>g.venues)].find(v=>v.venueId===id)||{};modal(id?'編輯地址':'新增常用地址','<form>'+inputField('場地名稱','venue',v.venue,'required maxlength="80"')+inputField('詳細地址','address',v.address,'required maxlength="200"')+'<label>可選球場編號／名稱（選填）<textarea name="courtOptionsText" rows="3" maxlength="1500" placeholder="例如 A 場、B 場、C 場、D 場">'+esc(courtArray(v.courtOptions).join('、'))+'</textarea></label><p class="muted">可輸入英文字母、數字或自訂名稱，以逗號、頓號或換行分隔，最多 30 個。設定後新增場次即可勾選。</p><label class="choice"><input type="checkbox" name="isDefault" value="true" '+(yes(v.isDefault)?'checked':'')+'>設為預設場地</label><button class="btn primary full">儲存地址</button></form>',async(d,f)=>{const r=await api({...d,action:'venueSave',venueId:id,courtOptions:JSON.stringify(validateCourts(parseCourtText(d.courtOptionsText)))});disableForm(f);await loadDash();return r;});}
 $('addVenue').onclick=()=>openVenue();
 function renderMembers(){if(!dash)return;const q=$('memberSearch').value.trim().toLowerCase();$('members').innerHTML=dash.members.filter(m=>m.name.toLowerCase().includes(q)).map(m=>'<div class="admin-event"><strong>'+esc(m.name)+'</strong><p>'+esc(m.level)+'｜'+esc(m.paddleRental)+'</p><div class="card-actions">'+button('編輯','editMember',m.memberId,'secondary small')+button('刪除','deleteMember',m.memberId,'danger small')+'</div></div>').join('')||'<p class="empty">沒有符合的固定團友。</p>';}
 function openMember(id=''){const m=[...dash.members,...(dash.archivedGroups||[]).flatMap(g=>g.members)].find(m=>m.memberId===id)||{};modal(id?'編輯團友':'新增固定團友','<form>'+inputField('姓名／暱稱','name',m.name,'required maxlength="40"')+'<label>球技程度<select name="level">'+options(LEVELS,m.level)+'</select></label><label>球拍需求<select name="paddleRental">'+options(PADDLES,m.paddleRental)+'</select></label><button class="btn primary full">儲存團友</button></form>',async(d,f)=>{const r=await api({...d,action:'memberSave',memberId:id});disableForm(f);await loadDash();return r;});}
 $('addMember').onclick=()=>openMember();$('memberSearch').oninput=renderMembers;
 function renderArchives(){const list=dash.archivedGroups||[];
 return '<section class="subpanel"><h3>已刪除帳號的團隊資料</h3><p class="muted">場次及報名由管理員接管；固定團友、常用地址依原團隊分開保留。</p>'+(list.length?list.map(g=>'<details class="admin-event"><summary><strong>'+esc(g.name)+'｜'+esc(g.teamName)+'</strong>（場次 '+g.eventCount+'、固定團友 '+g.members.length+'、地址 '+g.venues.length+'）</summary><h4>固定團友</h4>'+(g.members.length?g.members.map(m=>'<div class="admin-event"><strong>'+esc(m.name)+'</strong><p>'+esc(m.level)+'｜'+esc(m.paddleRental)+'</p><div class="card-actions">'+button('編輯','editMember',m.memberId,'secondary small')+button('刪除','deleteMember',m.memberId,'danger small')+'</div></div>').join(''):'<p class="muted">暫無固定團友</p>')+'<h4>常用地址</h4>'+(g.venues.length?g.venues.map(v=>'<div class="admin-event"><strong>'+esc(v.venue)+(yes(v.isDefault)?'（預設）':'')+'</strong><p>'+esc(v.address)+'</p>'+courtLine(v.courtOptions,'可選球場')+'<div class="card-actions">'+button('編輯','editVenue',v.venueId,'secondary small')+button('刪除','deleteVenue',v.venueId,'danger small')+'</div></div>').join(''):'<p class="muted">暫無常用地址</p>')+'</details>').join(''):'<p class="muted">目前沒有已刪除帳號的團隊。</p>')+'</section>';
 }
 function renderHosts(){if(!dash)return;const labels={pending:'待審核',approved:'已開通',rejected:'未通過',disabled:'已停用'};
 $('hosts').innerHTML=(dash.hosts.map(h=>'<div class="admin-event"><div class="admin-event-head"><strong>'+esc(h.name)+'｜'+esc(h.teamName)+'</strong><span class="tag '+esc(h.status)+'">'+esc(labels[h.status]||h.status)+'</span></div><p>帳號：'+esc(h.username)+'</p><div class="card-actions">'+(h.status!=='approved'?button('核准開通','approve',h.hostId,'primary small'):'')+(h.status==='pending'?button('不通過','reject',h.hostId,'danger small'):'')+(h.status==='approved'?button('停用帳號','disable',h.hostId,'danger small'):'')+button('編輯名稱／團名','renameHost',h.hostId,'secondary small') +button('重設團主密碼','resetHost',h.hostId,'secondary small')+button('永久刪除帳號','deleteHost',h.hostId,'danger small')+'</div></div>').join('')||'<p class="empty">目前沒有團主帳號。</p>')+renderArchives();}
 function renameHost(id){const h=dash.hosts.find(h=>h.hostId===id);if(!h)return;modal('編輯團主名稱與團名','<form>'+inputField('團主名稱','name',h.name,'required maxlength="40"')+inputField('團名','teamName',h.teamName,'required maxlength="80"')+'<button class="btn primary full">儲存名稱</button></form>',async(d,f)=>{const r=await api({...d,action:'hostRename',hostId:id});disableForm(f);await loadDash();await loadEvents();return r;});}
 function deleteHost(id){const h=dash.hosts.find(x=>x.hostId===id);if(!h)return;
 modal('永久刪除團主帳號','<p class="announce">將永久刪除「'+esc(h.name)+'｜'+esc(h.teamName)+'」（帳號：'+esc(h.username)+'）的登入帳號及密碼驗證資料，原帳號無法重新啟用。</p><p>既有場次、報名名單、取消碼及活動狀態均保留，由管理員接管。固定團友與常用地址依原團隊分開封存，不會混入管理員自己的名單。</p><form><label>輸入目前管理員登入密碼確認<input name="currentPassword" type="password" required autocomplete="current-password"></label><button class="btn danger full">永久刪除團主帳號</button></form>',async(d,f)=>{let r;try{r=await api({action:'hostDelete',hostId:id,currentPassword:d.currentPassword});}finally{f.elements.currentPassword.value='';}disableForm(f);await loadDash();if(participantEvent)await viewParticipants(participantEvent);await loadEvents();return r;});
 }
 function resetHost(id){modal('重設團主密碼','<p class="muted">請私下轉告團主新密碼，並提醒團主自行登入更改。</p><form><label>新密碼（至少 12 字元）<input name="password" type="password" required minlength="12" maxlength="128" autocomplete="new-password"></label><button class="btn primary full">重設密碼</button></form>',async(d,f)=>{const r=await api({...d,action:'hostReset',hostId:id});f.reset();disableForm(f);await loadDash();return r;});}
 $('profileForm').onsubmit=async e=>{e.preventDefault();const btn=e.submitter;btn.disabled=true;try{const r=await api({...dataForm(e.target),action:'profile'});e.target.elements.currentPassword.value='';e.target.elements.password.value='';if(r.relogin){alert(r.message);logout();}else{dashNote(r.message);await loadDash();await loadEvents();}}catch(err){dashNote(err.message,true);}finally{btn.disabled=false;}};
// 全站公告獨立載入，公告服務異常不阻礙原本的報名。
let announcementList=[],managedAnnouncements=[],announcementEpoch=0,managedAnnouncementEpoch=0;
let showOlderAnnouncements=false;
const annDate=v=>v&&!isNaN(+new Date(v))?new Date(v).toLocaleDateString('zh-TW',{timeZone:'Asia/Taipei'}):'';
function announcementImage(url){const u=String(url||'');return /^https:\/\/drive\.google\.com\/thumbnail\?id=[A-Za-z0-9_-]+&sz=w1600$/.test(u)?u:'';}
function announcementContent(p,defer=false){const img=announcementImage(p.imageUrl);return '<div class="announcement-content">'+(p.body?'<div class="announcement-text">'+esc(p.body)+'</div>':'')+(img?'<a href="'+esc(img)+'" target="_blank" rel="noopener noreferrer" class="announcement-image-link"><img class="announcement-picture" loading="lazy" '+(defer?'data-src':'src')+'="'+esc(img)+'" alt="'+esc(p.title)+' 的公告圖片"><span>點圖片放大</span></a>':'')+'</div>';}
function renderAnnouncements(){
 const list=showOlderAnnouncements?announcementList:announcementList.slice(0,3);
 $('publicAnnouncements').innerHTML=list.map(p=>'<details class="announcement-post"><summary><span class="announcement-summary"><span class="tag">'+esc(p.category)+'</span><strong>'+esc(p.title)+'</strong></span><span class="announcement-meta">'+esc(annDate(p.createdAt))+' · 查看公告</span></summary>'+announcementContent(p,true)+'</details>').join('')||'<p class="muted announcement-empty">目前沒有新公告。</p>';
 // details 的 toggle 只在展開後指定實際圖片網址。
 const holder=$('publicAnnouncements');
 if(holder.querySelectorAll)holder.querySelectorAll('details').forEach(el=>el.addEventListener('toggle',()=>{if(el.open)el.querySelectorAll('img[data-src]').forEach(img=>{img.src=img.dataset.src;img.removeAttribute('data-src');});}));
 $('moreAnnouncements').classList.toggle('hidden',announcementList.length<=3);
 $('moreAnnouncements').textContent=showOlderAnnouncements?'收合較早公告':'查看全部公告（'+announcementList.length+' 則）';
}
async function loadAnnouncements(){
 const epoch=++announcementEpoch;
 try{const r=await jsonp({action:'getAnnouncements'});if(epoch!==announcementEpoch)return;
 if(!r.ok||r.version!==VERSION||!Array.isArray(r.data))throw new Error('公告尚未載入');
 announcementList=r.data;renderAnnouncements();
 }catch(e){if(epoch!==announcementEpoch)return;$('publicAnnouncements').textContent='公告暫時無法載入，可點選上方「更新公告」重試。';hide('moreAnnouncements');}
}
$('refreshAnnouncements').onclick=loadAnnouncements;
$('moreAnnouncements').onclick=()=>{showOlderAnnouncements=!showOlderAnnouncements;renderAnnouncements();};
function renderManagedAnnouncements(){
 if(dash?.actor?.role!=='admin')return;
 $('managedAnnouncements').innerHTML=managedAnnouncements.map(p=>'<article class="admin-event announcement-admin-post"><div class="admin-event-head"><strong>'+esc(p.title)+'</strong><span class="tag">'+esc(p.category)+'</span></div><p>'+esc(annDate(p.createdAt))+(p.updatedAt!==p.createdAt?'（已編輯）':'')+'</p>'+announcementContent(p)+(p.cleanupPending?'<p class="notice error">舊圖片尚未清理，請再次儲存或刪除重試。</p>':'')+'<div class="card-actions">'+button('編輯公告','editAnnouncement',p.announcementId,'secondary small')+button('刪除公告及圖片','deleteAnnouncement',p.announcementId,'danger small')+'</div></article>').join('')||'<p class="empty">目前沒有公告，請點選新增公告。</p>';
}
async function loadManagedAnnouncements(){
 if(dash?.actor?.role!=='admin')return;
 const t=token,epoch=++managedAnnouncementEpoch;
 $('addAnnouncement').disabled=true;$('managedAnnouncements').textContent='正在載入公告…';
 try{const r=await api({action:'announcementList'});if(t!==token||epoch!==managedAnnouncementEpoch||dash?.actor?.role!=='admin')return;
 managedAnnouncements=r.data||[];renderManagedAnnouncements();$('addAnnouncement').disabled=false;
 }catch(e){if(t===token&&epoch===managedAnnouncementEpoch)$('managedAnnouncements').textContent=e.message+'（請點選更新資料重試）';}
}
function readAnnouncementFile(file){return new Promise((resolve,reject)=>{const fr=new FileReader();fr.onload=()=>resolve(String(fr.result));fr.onerror=()=>reject(new Error('無法讀取圖片'));fr.readAsDataURL(file);});}
function validAnnouncementFile(file){return file&&file.size>0&&file.size<=5*1024*1024&&['image/jpeg','image/png','image/webp'].includes(file.type);}
function openAnnouncement(id=''){
 if(dash?.actor?.role!=='admin')return;
 const p=id?managedAnnouncements.find(x=>x.announcementId===id):{};if(!p)return;
 let remove=false;
 modal(id?'編輯公告':'新增公告','<form>'+inputField('公告標題','title',p.title||'','required maxlength="100" placeholder="例如：報名及打球注意事項"')+'<label>公告分類<select name="category">'+options(['一般公告','報名注意事項'],p.category||'一般公告')+'</select></label><label>公告內容（可分行）<textarea name="body" rows="7" maxlength="3000" placeholder="輸入公告內容，也可只放圖片">'+esc(p.body||'')+'</textarea></label><label>上傳公告圖片（選填，一張，最大 5MB）<input id="announcementFile" type="file" accept="image/jpeg,image/png,image/webp"></label><div id="annPreviewArea" class="'+(announcementImage(p.imageUrl)?'':'hidden')+'"><img class="announcement-picture" id="announcementPreview" '+(announcementImage(p.imageUrl)?'src="'+esc(p.imageUrl)+'"':'')+' alt="公告圖片預覽"><button type="button" id="removeAnnouncementImage" class="btn secondary small">移除圖片</button></div><p class="muted">公告和圖片皆為公開資訊，請勿上傳個資。編輯時移除或更換圖片，舊圖會一併清理。</p><button class="btn primary full" type="submit">'+(id?'儲存公告':'發布公告')+'</button></form>',async(d,f)=>{
  const file=$('announcementFile').files[0];let payload={...d,action:'announcementSave',announcementId:id,revision:p.revision||'',imageAction:file?'replace':remove?'remove':'keep'};
  if(file){if(!validAnnouncementFile(file))throw new Error('請選擇 5MB 以下 JPG、PNG 或 WEBP 圖片');result('圖片上傳及儲存中…');payload.base64=(await readAnnouncementFile(file)).split(',')[1];payload.mimeType=file.type;}
  if(!d.body.trim()&&!file&&(remove||!p.imageUrl))throw new Error('請輸入公告內容或上傳圖片');
  const r=await api(payload);disableForm(f);await Promise.all([loadAnnouncements(),loadManagedAnnouncements()]);return r;
 });
 const fileInput=$('announcementFile');
 fileInput.onchange=async()=>{const file=fileInput.files[0];if(!file){if(!remove&&announcementImage(p.imageUrl)){$('announcementPreview').src=p.imageUrl;show('annPreviewArea');}else hide('annPreviewArea');return;}
  if(!validAnnouncementFile(file)){fileInput.value='';result('圖片格式或大小不符合規定',true);fileInput.onchange();return;}
  try{const data=await readAnnouncementFile(file);if(!fileInput.isConnected||fileInput.files[0]!==file)return;$('announcementPreview').src=data;show('annPreviewArea');result('');}catch(e){if(fileInput.isConnected)result(e.message,true);}
 };
 $('removeAnnouncementImage').onclick=()=>{remove=true;fileInput.value='';$('announcementPreview').removeAttribute('src');hide('annPreviewArea');};
}
function deleteAnnouncement(id){
 if(dash?.actor?.role!=='admin')return;
 const p=managedAnnouncements.find(x=>x.announcementId===id);if(!p)return;
 modal('刪除公告及圖片','<p class="announce">將刪除「'+esc(p.title)+'」整則公告。相關公告圖片會撤銷公開分享並移至 Google 雲端硬碟垃圾桶，不影響場次及報名。</p><form><label>輸入目前管理員登入密碼<input name="currentPassword" type="password" autocomplete="current-password" required></label><button class="btn danger full">確認刪除公告及圖片</button></form>',async(d,f)=>{
  let r;try{r=await api({action:'announcementDelete',announcementId:id,revision:p.revision,currentPassword:d.currentPassword});}finally{f.elements.currentPassword.value='';}
  disableForm(f);await Promise.all([loadAnnouncements(),loadManagedAnnouncements()]);return r;
 });
}
$('addAnnouncement').onclick=()=>openAnnouncement();

 document.addEventListener('click',async e=>{const b=e.target.closest('[data-act]');if(!b||b.disabled)return;const id=b.dataset.id,act=b.dataset.act;b.disabled=true;
 try{
 switch(act){
 case 'share':await share(id);break;case 'register':openRegister(id);break;case 'groupRegister':openGroupRegister(id);break;case 'cancel':openCancel(id);break;
 case 'managerRegister':openRegister(id,true);break;case 'managerGroupRegister':openGroupRegister(id,true);break;case 'view':await viewParticipants(id,true);break;case 'moreHistory':await moreHistory(id);break;case 'loadHistory':await loadHistory();break;
 case 'editEvent':await openEventWithOptions(id);break;case 'copyEvent':await openEventWithOptions(id,true);break;
 case 'toggle':await changeEvent(id,eventById(id,true).status==='open'?'closed':'open');break;case 'hideEvent':await changeEvent(id,'hidden');break;case 'restoreEvent':await changeEvent(id,'restore');break;
 case 'cancelEvent':cancelEvent(id);break;case 'deleteEvent':permanent(id);break;
 case 'batch':await batchWithOptions(id);break;case 'clear':clearRegs(id);break;
 case 'editVenue':openVenue(id);break;case 'editMember':openMember(id);break;
 case 'deleteVenue':case 'deleteMember':if(confirm('確定刪除？不影響已建立的活動及報名。')){const r=await api({action:act==='deleteVenue'?'venueDelete':'memberDelete',[act==='deleteVenue'?'venueId':'memberId']:id});dashNote(r.message);await loadDash();}break;
 case 'approve':case 'reject':case 'disable':if(confirm('確定變更此團主帳號狀態？')){const r=await api({action:'hostStatus',hostId:id,status:{approve:'approved',reject:'rejected',disable:'disabled'}[act]});dashNote(r.message);await loadDash();}break;
 case 'resetHost':resetHost(id);break;case 'renameHost':renameHost(id);break;case 'deleteHost':deleteHost(id);break;
 case 'editAnnouncement':openAnnouncement(id);break;case 'deleteAnnouncement':deleteAnnouncement(id);break;
 case 'swap':await openSwap(id);break;
 case 'deleteReg':case 'resetCode':{
 const ask={deleteReg:'確定移除此筆報名？候補將依序遞補，並保留異動紀錄。',resetCode:'確定重設取消碼？舊取消碼將失效。'}[act];if(!confirm(ask))break;
 const eid=participantEvent,r=await api({action:{deleteReg:'deleteRegistration',resetCode:'resetCancelCode'}[act],registrationId:id});dashNote(r.message);if(r.cancelCode)alert(r.message+'：'+r.cancelCode);try{await refreshRegistrationViews(r,eid,true);}catch(err){dashNote(r.message+'；名單更新未完成，請手動更新。');}break;}
 }
 }catch(err){alert(err.message);}finally{if(b.isConnected)b.disabled=false;}});
 loadAnnouncements();loadEvents();
