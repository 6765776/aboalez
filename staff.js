const sb=supabase.createClient(SUPABASE_URL,SUPABASE_KEY),$=id=>document.getElementById(id);
let RV=[],prevQ=-1;
let D={rooms:[],queue:[],bookings:[],records:[],logs:[],stats:{},avg:10},target=null,tm;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const mins=t=>Math.max(0,Math.round((Date.now()-new Date(t))/60000));
const fd=t=>t?new Date(t).toLocaleString('ar',{dateStyle:'short',timeStyle:'short'}):'—';
const AC={booking_created:'حجز جديد',queue_added:'تسجيل انتظار',seated:'تسليم غرفة',room_released:'تحرير غرفة',queue_cancelled:'إلغاء انتظار',booking_arrived:'وصول حجز',booking_cancelled:'إلغاء حجز',settings:'تعديل الإعدادات',reset:'إعادة ضبط'};
function toast(m){const t=$('appMessage');t.textContent=m;t.classList.remove('hidden');clearTimeout(tm);tm=setTimeout(()=>t.classList.add('hidden'),3500)}
const view=id=>['loginPage','dashboardPage'].forEach(p=>$(p).classList.toggle('hidden',p!==id));
async function rpc(n,a){const {data,error}=await sb.rpc(n,a);if(error){toast('خطأ: '+error.message);return null}return data??true}

async function load(){
  const {data,error}=await sb.rpc('dashboard');
  if(error){$('connectionStatus').textContent='⚠️ '+error.message;return}
  D=data;if(D.manager){const r=await sb.rpc('staff_reviews');RV=r.data||[]}
  if(prevQ>=0&&D.queue.length>prevQ)beep();prevQ=D.queue.length;
  $('connectionStatus').textContent='● متصل (مباشر)';render();
}
function render(){
  const free=D.rooms.filter(r=>r.status==='available').length,q=D.queue,s=D.stats;
  $('totalRooms').textContent=D.rooms.length;$('freeRooms').textContent=free;
  $('busyRooms').textContent=D.rooms.length-free;$('waitingCount').textContent=q.length;
  $('statsLine').textContent=`اليوم: خدمنا ${s.served} مجموعة · متوسط الانتظار ${s.wait??'—'} د · متوسط الجلوس ${s.stay??'—'} د`;
  document.querySelectorAll('.mgr').forEach(x=>x.classList.toggle('hidden',!D.manager));
  $('roomCount').value=D.rooms.length;$('avgMin').value=D.avg;
  $('roomsGrid').innerHTML=D.rooms.map(r=>{const b=r.status==='occupied';
    return `<div class="room ${b?'busy':''}"><h3>غرفة ${r.id}</h3><span class="status ${b?'busy':''}">${b?'مشغولة':'متاحة'}</span>
    ${b?`<p>${esc(r.name||'')} · ${r.people||''} أشخاص<br>منذ ${mins(r.since)} دقيقة</p><button class="btn danger" data-a="release" data-id="${r.id}">تحرير الغرفة</button>`:'<p>جاهزة للاستقبال</p>'}</div>`}).join('');
  $('queueList').innerHTML=q.map((g,i)=>{const w=mins(g.at);
    return `<div class="item"><div><b>🎫 ${g.ticket} — ${esc(g.name)}</b>${g.visits>0?` <span class="status">⭐ ${g.visits} زيارات سابقة</span>`:''}${w>D.avg*3?' ⚠️ طال انتظاره':''}
    <small>${esc(g.phone)} · ${g.people} أشخاص · ينتظر ${w} د · تقدير ${i*D.avg} د</small></div>
    <div><button class="btn gold" data-a="deliver" data-id="${g.id}">تسليم غرفة</button> <button class="btn danger" data-a="cancel" data-id="${g.id}">إلغاء</button></div></div>`}).join('')||'<p class="muted">لا يوجد أحد في الانتظار 🎉</p>';
  $('bookingsList').innerHTML=D.bookings.map(g=>`<div class="item"><div><b>${esc(g.name)}</b><small>${esc(g.phone)} · ${g.people} أشخاص · ${fd(g.at)}</small></div>
    <div><button class="btn gold" data-a="arrive" data-id="${g.id}">وصل → للانتظار</button> <button class="btn danger" data-a="cancelb" data-id="${g.id}">إلغاء</button></div></div>`).join('')||'<p class="muted">لا حجوزات قادمة</p>';
  $('logsList').innerHTML=D.logs.map(l=>`<tr><td>${AC[l.action]||esc(l.action)}</td><td>${esc(l.staff||'—')}</td><td>${fd(l.created_at)}</td></tr>`).join('');
  $('reviewsList').innerHTML=RV.map(r=>{const o=((r.food+r.service+r.clean)/3).toFixed(1);
    return `<div class="item"><div><b>${'★'.repeat(Math.round(o))} ${o}</b> ${o<=2.5?'⚠️':''} ${r.status==='hidden'?'<span class="status busy">مخفي</span>':''}
    <small>${esc(r.name)} · ${esc(r.phone)} · أكل ${r.food} · خدمة ${r.service} · نظافة ${r.clean}<br>${esc(r.comment||'بدون تعليق')}${r.reply?'<br>↩️ '+esc(r.reply):''}</small></div>
    <div><button class="btn outline" data-a="reply" data-id="${r.id}">رد</button> <button class="btn danger" data-a="hidr" data-id="${r.id}">${r.status==='hidden'?'إظهار':'إخفاء'}</button></div></div>`}).join('')||'<p class="muted">لا تقييمات بعد</p>';
  records();
}
function beep(){try{const c=new AudioContext(),o=c.createOscillator();o.connect(c.destination);o.frequency.value=880;o.start();setTimeout(()=>{o.stop();c.close()},250)}catch(e){}}
function records(){
  const k=$('recordSearch').value.trim().toLowerCase();
  $('recordsList').innerHTML=D.records.filter(g=>!k||[g.name,g.phone,g.room].join(' ').toLowerCase().includes(k))
   .map(g=>`<tr><td>${esc(g.name)}</td><td>${esc(g.phone)}</td><td>${g.room}</td><td>${g.people}</td><td>${fd(g.check_in)}</td><td>${g.check_out?fd(g.check_out):'داخل الغرفة'}</td></tr>`).join('');
}
function openDeliver(id){
  const free=D.rooms.filter(r=>r.status==='available'),g=D.queue.find(x=>x.id===id);
  if(!g)return toast('لا يوجد زبون في الانتظار');
  if(!free.length)return toast('لا توجد غرف متاحة الآن');
  target=g;$('deliveryGuest').textContent=`🎫 ${g.ticket} — ${g.name} — ${g.people} أشخاص`;
  $('deliveryRoom').innerHTML=free.map(r=>`<option value="${r.id}">غرفة ${r.id}</option>`).join('');
  $('deliveryModal').classList.remove('hidden');
}
async function act(a,id){
  if(a==='hidr'){const r=RV.find(x=>x.id===id);if(await rpc('hide_review',{p:id,p_hide:r.status==='published'}))load();return}
  if(a==='reply'){const t=prompt('اكتب ردك على الزبون:');if(t&&await rpc('reply_review',{p:id,p_text:t}))load();return}
  if(a==='deliver')return openDeliver(id);
  if((a==='cancel'||a==='cancelb')&&!confirm('إلغاء هذا الزبون؟'))return;
  const m={release:['release_room',{p_room:+id}],cancel:['cancel_queue',{p:id}],cancelb:['cancel_booking',{p:id}],arrive:['arrive_booking',{p:id}]}[a];
  if(await rpc(...m))load();
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(b)act(b.dataset.a,b.dataset.id)});
$('deliverNextBtn').onclick=$('deliverFromQueueBtn').onclick=()=>openDeliver(D.queue[0]?.id);
$('cancelDeliveryBtn').onclick=()=>$('deliveryModal').classList.add('hidden');
$('confirmDeliveryBtn').onclick=async()=>{
  const ok=await rpc('seat_guest',{p_queue:target.id,p_room:+$('deliveryRoom').value});
  $('deliveryModal').classList.add('hidden');if(ok){toast('تم التسليم ✅ وخرج الزبون من الانتظار');load()}
};
document.querySelectorAll('.tab').forEach(t=>t.onclick=()=>{
  document.querySelectorAll('.tab,.panel').forEach(x=>x.classList.remove('active'));
  t.classList.add('active');$(t.dataset.tab).classList.add('active')});
$('guestType').onchange=e=>['bookingDateLabel','bookingDate'].forEach(i=>$(i).classList.toggle('hidden',e.target.value!=='booking'));
$('recordSearch').oninput=records;
$('registerForm').onsubmit=async e=>{
  e.preventDefault();const phone=norm($('guestPhone').value),kind=$('guestType').value;
  if(phone.length<8)return $('registerMessage').textContent='رقم الجوال غير صحيح';
  if(kind==='booking'&&!$('bookingDate').value)return $('registerMessage').textContent='حدد موعد الحجز';
  const r=await rpc('register_guest',{p_name:$('guestName').value.trim(),p_phone:phone,p_people:+$('guestPeople').value,p_kind:kind,p_at:kind==='booking'?new Date($('bookingDate').value).toISOString():null});
  if(!r)return;e.target.reset();$('registerMessage').textContent='';
  toast(r.kind==='waiting'?`تم الحفظ ✅ تذكرة رقم ${r.ticket} — ترتيبه ${r.position}`:'تم حفظ الحجز ✅');load();
};
$('saveRoomsBtn').onclick=async()=>{if(await rpc('set_settings',{p_rooms:+$('roomCount').value,p_avg:+$('avgMin').value||10})){toast('تم الحفظ ✅');load()}};
$('copyLinkBtn').onclick=()=>{navigator.clipboard.writeText(new URL('index.html',location.href).href);toast('تم نسخ رابط العميل 📋')};
$('backupBtn').onclick=()=>{const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(D,null,1)],{type:'application/json'}));
  a.download='backup-'+new Date().toISOString().slice(0,10)+'.json';a.click()};
$('resetBtn').onclick=async()=>{
  if(!confirm('سيتم إغلاق كل الزيارات وإلغاء الانتظار والحجوزات القائمة (السجلات تبقى). متأكد؟')||prompt('اكتب: تأكيد')!=='تأكيد')return;
  if(await rpc('reset_system')){toast('تمت إعادة الضبط');load()}
};
$('loginForm').onsubmit=async e=>{
  e.preventDefault();$('loginMessage').textContent='جاري الدخول...';
  const {error}=await sb.auth.signInWithPassword({email:$('email').value,password:$('password').value});
  $('loginMessage').textContent=error?'بيانات الدخول غير صحيحة':'';
};
$('logoutBtn').onclick=()=>sb.auth.signOut();
let started=false,deb;
sb.auth.onAuthStateChange((_,s)=>{
  if(!s){view('loginPage');return}
  view('dashboardPage');$('staffName').textContent=s.user.email;
  if(started)return;started=true;load();
  const f=()=>{clearTimeout(deb);deb=setTimeout(load,400)};
  sb.channel('live').on('postgres_changes',{event:'*',schema:'public',table:'waiting_queue'},f)
    .on('postgres_changes',{event:'*',schema:'public',table:'rooms'},f)
    .on('postgres_changes',{event:'*',schema:'public',table:'bookings'},f).subscribe();
  setInterval(load,60000);
});
$('year').textContent=new Date().getFullYear();
setInterval(()=>$('clock').textContent=new Date().toLocaleTimeString('ar'),1000);

$('qrBtn').onclick=()=>window.open('https://api.qrserver.com/v1/create-qr-code/?size=500x500&margin=20&data='+encodeURIComponent(new URL('index.html',location.href).href),'_blank');
