// 將此處替換成 Apps Script「網頁應用程式」部署網址（結尾 /exec）
const API_URL = "https://script.google.com/macros/s/AKfycbxjoRLAqO3kr94Pur2eODe9_ajRgDgWsSad0zV65-B1AqmPPZw1IeTP1QAFTQOTdBqa/exec";let adminToken = sessionStorage.getItem("pickle_admin_token") || "";
const $ = id => document.getElementById(id);
const esc = s => String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dateText = v => {if(!v)return "";const d=new Date(v);return isNaN(d)?String(v):d.toLocaleDateString("zh-TW",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:"Asia/Taipei"});};
function jsonp(params){
  return new Promise((resolve,reject)=>{
    if(!API_URL.startsWith("https://"))return reject(new Error("請先設定 Apps Script 部署網址"));
    const cb="jsonp_"+Date.now()+"_"+Math.random().toString(36).slice(2);
    const script=document.createElement("script");const timer=setTimeout(()=>finish(new Error("連線逾時")),15000);
    function finish(err,data){clearTimeout(timer);delete window[cb];script.remove();err?reject(err):resolve(data);}
    window[cb]=data=>finish(null,data);
    script.onerror=()=>finish(new Error("無法連線 Apps Script，請檢查部署權限及網址"));
    script.src=API_URL+"?"+new URLSearchParams({...params,callback:cb}).toString();document.body.appendChild(script);
  });
}
async function post(data){
  if(!API_URL.startsWith("https://"))throw new Error("請先設定 Apps Script 部署網址");
  const requestId=crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random();
  // simple form-urlencoded POST avoids CORS preflight; result is retrieved separately via JSONP.
  const body=new URLSearchParams({...data,requestId});
  await fetch(API_URL,{method:"POST",mode:"no-cors",body,headers:{"Content-Type":"application/x-www-form-urlencoded;charset=UTF-8"}});
  for(let i=0;i<12;i++){
    await new Promise(r=>setTimeout(r,900));
    const result=await jsonp({action:"getResult",requestId});
    if(!result.pending)return result;
  }
  throw new Error("系統尚未回覆，請稍後重新整理確認，避免重複送出。");
}
function show(id){$(id).classList.remove("hidden");}
function hide(id){$(id).classList.add("hidden");}
document.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",()=>hide(b.dataset.close)));
document.querySelectorAll(".modal").forEach(m=>m.addEventListener("click",e=>{if(e.target===m)m.classList.add("hidden")}));
function notice(msg){$("notice").textContent=msg;$("notice").classList.remove("hidden");}
async function loadEvents(){
  $("events").innerHTML='<div class="loading">正在載入場次…</div>';
  try{
    const res=await jsonp({action:"getEvents"});if(!res.ok)throw new Error(res.error||"讀取失敗");
    const events=res.data||[];$("updatedAt").textContent="更新時間："+new Date().toLocaleTimeString("zh-TW");
    if(!events.length){$("events").innerHTML='<div class="loading">目前尚無開放場次，請留意群組公告。</div>';return;}
    $("events").innerHTML=events.map(e=>{
      const closed=e.status!=="open",full=Number(e.confirmed)>=Number(e.capacity);
      return `<article class="event-card"><h3>${esc(e.title||"歡樂打球")}</h3><div class="event-meta"><div>📅 ${esc(dateText(e.date))}（${esc(e.weekday||"")})</div><div>🕒 ${esc(e.startTime)}－${esc(e.endTime)}</div><div>📍 ${esc(e.venue)}</div><div>💰 每人 ${esc(e.fee)} 元</div>${e.description?`<div>ℹ️ ${esc(e.description)}</div>`:""}</div>${e.imageUrl&&/^https:\/\//i.test(e.imageUrl)?`<img src="${esc(e.imageUrl)}" alt="活動DM" style="width:100%;height:auto;border-radius:12px;margin:10px 0;">`:""}<div class="counts"><span class="pill">正取 ${e.confirmed||0}/${e.capacity}</span><span class="pill wait">候補 ${e.waitlist||0}</span></div><div class="card-actions"><button class="btn primary" ${closed?"disabled":""} onclick="openRegister('${esc(e.eventId)}','${esc(e.title||"歡樂打球")}')">${closed?"已截止":full?"加入候補／報名":"立即報名"}</button><button class="btn secondary" onclick="openCancel('${esc(e.eventId)}')">取消報名</button></div></article>`;
    }).join("");
  }catch(e){$("events").innerHTML=`<div class="loading">${esc(e.message)}</div>`;}
}
window.openRegister=(id,title)=>{$("regEventId").value=id;$("regEventName").textContent=title;$("regResult").textContent="";$("registerForm").reset();$("regEventId").value=id;show("registerModal")};
window.openCancel=id=>{$("cancelEventId").value=id;$("cancelResult").textContent="";$("cancelForm").reset();$("cancelEventId").value=id;show("cancelModal")};
$("registerForm").addEventListener("submit",async e=>{
  e.preventDefault();const btn=e.submitter;btn.disabled=true;$("regResult").textContent="送出中…";
  try{const r=await post({action:"register",eventId:$("regEventId").value,name:$("regName").value,cancelCode:$("regCancelCode").value,level:$("regLevel").value});
    if(!r.ok)throw new Error(r.error);$("regResult").className="result success";$("regResult").textContent=r.message+"\n請保存取消碼："+r.cancelCode+"\n取消報名時需要使用此碼。";$("registerForm").reset();loadEvents();
  }catch(err){$("regResult").className="result error";$("regResult").textContent=err.message;}finally{btn.disabled=false;}
});
$("cancelForm").addEventListener("submit",async e=>{
  e.preventDefault();const btn=e.submitter;btn.disabled=true;$("cancelResult").textContent="處理中…";
  try{const r=await post({action:"cancel",eventId:$("cancelEventId").value,name:$("cancelName").value,cancelCode:$("cancelCode").value});
    if(!r.ok)throw new Error(r.error);$("cancelResult").className="result success";$("cancelResult").textContent=r.message;loadEvents();
  }catch(err){$("cancelResult").className="result error";$("cancelResult").textContent=err.message;}finally{btn.disabled=false;}
});
$("refreshBtn").onclick=loadEvents;$("adminOpen").onclick=()=>show("adminModal");
$("adminLoginBtn").onclick=async()=>{
  const b=$("adminLoginBtn");b.disabled=true;$("adminMessage").textContent="驗證中…";
  try{const r=await post({action:"adminLogin",pin:$("adminPin").value});if(!r.ok)throw new Error(r.error);
    adminToken=r.token;sessionStorage.setItem("pickle_admin_token",adminToken);show("adminPanel");hide("adminLoginBox");$("adminMessage").textContent="登入成功";loadAdminEvents();
  }catch(e){$("adminMessage").className="result error";$("adminMessage").textContent=e.message;}finally{b.disabled=false;}
};
$("logoutBtn").onclick=()=>{adminToken="";sessionStorage.removeItem("pickle_admin_token");hide("adminPanel");show("adminLoginBox");$("adminParticipants").innerHTML="";};
$("eventForm").addEventListener("submit", async e => {
  e.preventDefault();
  const b = e.submitter;
  b.disabled = true;

  try {
    let imageUrl = $("evImageUrl").value.trim();
    const file = $("evImageFile")?.files[0];

    if (file) {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        throw new Error("請選擇 JPG、PNG 或 WEBP 圖片");
      }

      if (file.size > 5 * 1024 * 1024) {
        throw new Error("圖片不可超過 5MB");
      }

      $("adminMessage").textContent = "圖片上傳中，請稍候…";

      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = () => reject(new Error("圖片讀取失敗"));
        reader.readAsDataURL(file);
      });

      const upload = await post({
        action: "adminUploadImage",
        token: adminToken,
        fileName: file.name,
        mimeType: file.type,
        base64: base64
      });

      if (!upload.ok || !upload.imageUrl) {
        throw new Error(upload.error || "圖片上傳失敗");
      }

      imageUrl = upload.imageUrl;
    }

    $("adminMessage").textContent = "新增場次中…";

    const r = await post({
      action: "adminAddEvent",
      token: adminToken,
      title: $("evTitle").value,
      date: $("evDate").value,
      startTime: $("evStart").value,
      endTime: $("evEnd").value,
      venue: $("evVenue").value,
      capacity: $("evCapacity").value,
      fee: $("evFee").value,
      description: $("evDescription").value,
      imageUrl: imageUrl
    });

    if (!r.ok) throw new Error(r.error);

    $("adminMessage").className = "result success";
    $("adminMessage").textContent = r.message;
    $("eventForm").reset();
    $("evTitle").value = "週五歡樂打球";
    $("evStart").value = "20:00";
    $("evEnd").value = "22:00";
    $("evCapacity").value = 12;
    $("evFee").value = 50;

    loadEvents();
    loadAdminEvents();

  } catch (err) {
    $("adminMessage").className = "result error";
    $("adminMessage").textContent = err.message;
  } finally {
    b.disabled = false;
  }
});
async function loadAdminEvents(){
  try{const r=await jsonp({action:"getEvents"});if(!r.ok)throw new Error(r.error);
    $("adminEvents").innerHTML=(r.data||[]).map(e=>`<div class="admin-event"><div class="admin-event-head"><strong>${esc(e.title)} · ${esc(dateText(e.date))}</strong><span class="tag">${e.status==="open"?"開放":"已截止"}</span></div><p>${esc(e.startTime)}－${esc(e.endTime)}｜${esc(e.venue)}｜正取 ${e.confirmed}/${e.capacity}｜候補 ${e.waitlist}</p><div class="card-actions"><button class="btn secondary small" onclick="viewParticipants('${esc(e.eventId)}')">報名名單</button><button class="btn secondary small" onclick="toggleEvent('${esc(e.eventId)}','${e.status==="open"?"closed":"open"}')">${e.status==="open"?"停止報名":"重新開放"}</button><button class="btn danger small" onclick="deleteEvent('${esc(e.eventId)}')">隱藏場次</button></div></div>`).join("")||"目前沒有場次";
  }catch(e){$("adminEvents").textContent=e.message;}
}
window.viewParticipants=async id=>{
  try{const r=await jsonp({action:"getParticipants",eventId:id,token:adminToken});if(!r.ok)throw new Error(r.error);
    const list=r.data||[];$("adminParticipants").innerHTML="<h3>報名名單</h3>"+(list.length?`<div class="table-wrap"><table><thead><tr><th>姓名</th><th>狀態</th><th>操作</th></tr></thead><tbody>${list.map(p=>`<tr><td>${esc(p.name)}</td><td>${esc(p.status==="confirmed"?"正取":p.status==="waitlist"?"候補":"已取消")}</td><td><button class="btn secondary small" onclick="cycleStatus('${esc(p.registrationId)}','${p.status}')">調整狀態</button><button class="btn danger small" onclick="deleteRegistration('${esc(p.registrationId)}','${esc(id)}')">刪除報名</button></td></tr>`).join("")}</tbody></table></div>`:"尚無報名資料");
  }catch(e){$("adminParticipants").textContent=e.message;}
};
window.deleteRegistration=async(id,eventId)=>{
  if(!confirm("確定刪除此筆報名？"))return;
  try{
    const r=await post({
      action:"adminDeleteRegistration",
      token:adminToken,
      registrationId:id
    });
    if(!r.ok)throw new Error(r.error);
    await viewParticipants(eventId);
    loadAdminEvents();
    loadEvents();
  }catch(e){alert(e.message);}
};
window.cycleStatus=async(id,status)=>{const next=status==="confirmed"?"waitlist":status==="waitlist"?"cancelled":"confirmed";const r=await post({action:"adminUpdateStatus",token:adminToken,registrationId:id,status:next});if(!r.ok)alert(r.error);else{loadAdminEvents();}};
window.toggleEvent=async(id,status)=>{const evs=await jsonp({action:"getEvents"});const e=evs.data.find(x=>x.eventId===id);if(!e)return;const r=await post({action:"adminUpdateEvent",token:adminToken,eventId:id,date:e.date,startTime:e.startTime,endTime:e.endTime,venue:e.venue,capacity:e.capacity,fee:e.fee,title:e.title,description:e.description,status});if(!r.ok)alert(r.error);loadAdminEvents();loadEvents();};
window.deleteEvent=async id=>{if(!confirm("確定隱藏此場次？既有報名紀錄會保留。"))return;const r=await post({action:"adminDeleteEvent",token:adminToken,eventId:id});if(!r.ok)alert(r.error);loadAdminEvents();loadEvents();};
loadEvents();
