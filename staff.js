const sb=supabase.createClient(SUPABASE_URL,SUPABASE_KEY),$=id=>document.getElementById(id);
let rooms=[],guests=[],cfg={avg_minutes:10},target=null;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const mins=t=>Math.max(0,Math.round((Date.now()-new Date(t))/60000));
const ST={waiting:'انتظار',seated:'في الغرفة',done:'منتهي',cancelled:'ملغي'};
function toast(m){const t=$('appMessage');t.textContent=m;t.classList.remove('hidden');setTimeout(()=>t.classList.add('hidden'),3000)}
const view=id=>['loginPage','dashboardPage'].forEach(p=>$(p).classList.toggle('hidden',p!==id));
const queue=()=>guests.filter(g=>g.status==='waiting'&&g.kind==='waiting').sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
const bookings=()=>guests.filter(g=>g.status==='waiting'&&g.kind==='booking').sort((a,b)=>new Date(a.booking_at)-new Date(b.booking_at));

async function load(){
  const [r,g,s]=await Promise.all([sb.from('rooms').select('*').order('id'),
    sb.from('guests').select('*').order('created_at',{ascending:false}).limit(1000),
    sb.from('settings').select('*').eq('id',1).maybeSingle()]);
  if(r.error||g.error){$('connectionStatus').textContent='⚠️ مشكلة اتصال';return}
  rooms=r.data;guests=g.data;if(s.data)cfg=s.data;
  $('connectionStatus').textContent='● متصل (مباشر)';render();
}
function render(){
  const q=queue(),free=rooms.filter(r=>r.status==='free');
  $('totalRooms').textContent=rooms.length;$('freeRooms').textContent=free.length;
  $('busyRooms').textContent=rooms.length-free.length;$('waitingCount').textContent=q.length;
  $('roomCount').value=rooms.length;$('avgMin').value=cfg.avg_minutes;
  $('roomsGrid').innerHTML=rooms.map(r=>{const g=guests.find(x=>x.id===r.guest_id),b=r.status==='busy';
    return `<div class="room ${b?'busy':''}"><h3>${esc(r.name)}</h3><span class="status ${b?'busy':''}">${b?'مشغولة':'متاحة'}</span>
    ${b?`<p>${esc(g?.name||'')} · ${g?.people||''} أشخاص<br>منذ ${mins(r.since)} دقيقة</p><button class="btn danger" data-a="release" data-id="${r.id}">تحرير الغرفة</button>`:'<p>جاهزة للاستقبال</p>'}</div>`}).join('');
  $('queueList').innerHTML=q.map((g,i)=>`<div class="item"><div><b>#${i+1} ${esc(g.name)}</b><small>${esc(g.phone)} · ${g.people} أشخاص · ينتظر ${mins(g.created_at)} د · تقدير ${i*cfg.avg_minutes} د</small></div>
    <div><button class="btn gold" data-a="deliver" data-id="${g.id}">تسليم غرفة</button> <button class="btn danger" data-a="cancel" data-id="${g.id}">إلغاء</button></div></div>`).join('')||'<p class="muted">لا يوجد أحد في الانتظار 🎉</p>';
  $('bookingsList').innerHTML=bookings().map(g=>`<div class="item"><div><b>${esc(g.name)}</b><small>${esc(g.phone)} · ${g.people} أشخاص · ${new Date(g.booking_at).toLocaleString('ar',{dateStyle:'medium',timeStyle:'short'})}</small></div>
    <div><button class="btn gold" data-a="arrive" data-id="${g.id}">وصل → للانتظار</button> <button class="btn danger" data-a="cancel" data-id="${g.id}">إلغاء</button></div></div>`).join('')||'<p class="muted">لا حجوزات قادمة</p>';
  records();
}
function records(){
  const k=$('recordSearch').value.trim().toLowerCase();
  $('recordsList').innerHTML=guests.filter(g=>!k||[g.name,g.phone,g.room_id].join(' ').toLowerCase().includes(k)).slice(0,200)
   .map(g=>`<tr><td>${esc(g.name)}</td><td>${esc(g.phone)}</td><td>${ST[g.status]}${g.kind==='booking'?' (حجز)':''}</td><td>${g.room_id??'-'}</td><td>${new Date(g.created_at).toLocaleString('ar')}</td></tr>`).join('');
}
function openDeliver(id){
  const free=rooms.filter(r=>r.status==='free'),g=guests.find(x=>x.id===id);
  if(!g)return toast('لا يوجد زبون في الانتظار');
  if(!free.length)return toast('لا توجد غرف متاحة الآن');
  target=g;$('deliveryGuest').textContent=`${g.name} — ${g.people} أشخاص — ${g.phone}`;
  $('deliveryRoom').innerHTML=free.map(r=>`<option value="${r.id}">${esc(r.name)}</option>`).join('');
  $('deliveryModal').classList.remove('hidden');
}
const next=()=>openDeliver(queue()[0]?.id);
async function act(a,id){
  let e;
  if(a==='deliver')return openDeliver(id);
  if(a==='release')({error:e}=await sb.rpc('release_room',{p_room:+id}));
  if(a==='cancel'&&confirm('إلغاء هذا الزبون؟'))({error:e}=await sb.from('guests').update({status:'cancelled',left_at:new Date()}).eq('id',id));
  if(a==='arrive')({error:e}=await sb.from('guests').update({kind:'waiting',created_at:new Date()}).eq('id',id));
  if(e)toast('خطأ: '+e.message);else load();
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(b)act(b.dataset.a,b.dataset.id)});
$('deliverNextBtn').onclick=$('deliverFromQueueBtn').onclick=next;
$('cancelDeliveryBtn').onclick=()=>$('deliveryModal').classList.add('hidden');
$('confirmDeliveryBtn').onclick=async()=>{
  const {error}=await sb.rpc('seat_guest',{p_guest:target.id,p_room:+$('deliveryRoom').value});
  $('deliveryModal').classList.add('hidden');error?toast('خطأ: '+error.message):(toast('تم التسليم ✅ وخرج الزبون من الانتظار'),load());
};
document.querySelectorAll('.tab').forEach(t=>t.onclick=()=>{
  document.querySelectorAll('.tab,.panel').forEach(x=>x.classList.remove('active'));
  t.classList.add('active');$(t.dataset.tab).classList.add('active')});
$('guestType').onchange=e=>['bookingDateLabel','bookingDate'].forEach(i=>$(i).classList.toggle('hidden',e.target.value!=='booking'));
$('recordSearch').oninput=records;
$('registerForm').onsubmit=async e=>{
  e.preventDefault();const phone=norm($('guestPhone').value),kind=$('guestType').value;
  if(phone.length<8)return $('registerMessage').textContent='رقم الجوال غير صحيح';
  if(guests.some(g=>g.phone===phone&&g.status==='waiting'&&g.kind===kind))return $('registerMessage').textContent='هذا الرقم مسجّل مسبقاً ⚠️';
  if(kind==='booking'&&!$('bookingDate').value)return $('registerMessage').textContent='حدد موعد الحجز';
  const {error}=await sb.from('guests').insert({name:$('guestName').value.trim(),phone,people:+$('guestPeople').value,kind,
    booking_at:kind==='booking'?new Date($('bookingDate').value):null});
  if(error)return $('registerMessage').textContent='خطأ: '+error.message;
  e.target.reset();$('registerMessage').textContent='';toast('تم الحفظ ✅');await load();
  if(kind==='waiting')toast(`تم الحفظ ✅ ترتيبه ${queue().length}`);
};
$('saveRoomsBtn').onclick=async()=>{
  const n=+$('roomCount').value;
  if(rooms.some(r=>r.id>n&&r.status==='busy'))return toast('حرّر الغرف المشغولة الزائدة أولاً');
  await sb.from('rooms').upsert(Array.from({length:n},(_,i)=>({id:i+1,name:'غرفة '+(i+1),...(rooms[i]?{}:{status:'free'})})).filter(r=>!rooms.some(x=>x.id===r.id)));
  await sb.from('rooms').delete().gt('id',n);
  await sb.from('settings').upsert({id:1,avg_minutes:+$('avgMin').value||10});
  toast('تم الحفظ ✅');load();
};
$('copyLinkBtn').onclick=()=>{navigator.clipboard.writeText(new URL('index.html',location.href).href);toast('تم نسخ رابط العميل 📋')};
$('backupBtn').onclick=()=>{const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify({rooms,guests},null,1)],{type:'application/json'}));
  a.download='backup-'+new Date().toISOString().slice(0,10)+'.json';a.click()};
$('resetBtn').onclick=async()=>{
  if(!confirm('سيتم حذف كل الزبائن والسجلات. متأكد؟')||prompt('اكتب: تأكيد')!=='تأكيد')return;
  await sb.from('rooms').update({status:'free',guest_id:null,since:null}).gt('id',0);
  await sb.from('guests').delete().not('id','is',null);load();
};
$('loginForm').onsubmit=async e=>{
  e.preventDefault();$('loginMessage').textContent='جاري الدخول...';
  const {error}=await sb.auth.signInWithPassword({email:$('email').value,password:$('password').value});
  $('loginMessage').textContent=error?'بيانات الدخول غير صحيحة':'';
};
$('logoutBtn').onclick=()=>sb.auth.signOut();
let started=false;
sb.auth.onAuthStateChange((_,s)=>{
  if(!s){view('loginPage');return}
  view('dashboardPage');$('staffName').textContent=s.user.email;
  if(started)return;started=true;load();
  sb.channel('live').on('postgres_changes',{event:'*',schema:'public'},load).subscribe();
  setInterval(render,30000);
});
$('year').textContent=new Date().getFullYear();
setInterval(()=>$('clock').textContent=new Date().toLocaleTimeString('ar'),1000);
