
const KEY = "abu_alizz_restaurant_v2";

function initialData() {
  return {
    rooms:Array.from({length:15},(_,i)=>({
      id:i+1,status:"متاحة",guest:null
    })),
    queue:[],
    bookings:[],
    records:[],
    employee:"موظف الاستقبال",
    counter:1
  };
}

let data;
try {
  data=JSON.parse(localStorage.getItem(KEY))||initialData();
  if(!data.rooms||!data.queue||!data.records) data=initialData();
} catch {
  data=initialData();
}

function save() {
  localStorage.setItem(KEY,JSON.stringify(data));
  render();
}

function now() {
  return new Date().toLocaleString("ar-YE");
}

function esc(s) {
  return String(s??"").replace(/[&<>"']/g,c=>({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
}

function log(action,g,room="—") {
  data.records.unshift({
    name:g?.name||"—",
    phone:g?.phone||"—",
    action,room,
    people:g?.people||"—",
    date:now(),
    employee:data.employee
  });
}

function showTab(id) {
  document.querySelectorAll(".section").forEach(s=>s.classList.remove("active"));
  document.querySelectorAll(".tab").forEach(b=>
    b.classList.toggle("active",b.dataset.tab===id)
  );
  document.getElementById(id).classList.add("active");
  render();
}

document.querySelectorAll(".tab").forEach(b=>
  b.addEventListener("click",()=>showTab(b.dataset.tab))
);

function toggleAppointment() {
  document.getElementById("appointmentField").hidden=
    document.getElementById("guestType").value!=="حجز مسبق";
}

function registerGuest() {
  const name=document.getElementById("guestName").value.trim();
  const phone=document.getElementById("guestPhone").value.trim();
  const people=Number(document.getElementById("guestCount").value);
  const type=document.getElementById("guestType").value;
  const appointment=document.getElementById("appointment").value;

  if(!name||!Number.isInteger(people)||people<1) {
    alert("يرجى إدخال الاسم وعدد الأشخاص بشكل صحيح");
    return;
  }
  if(type==="حجز مسبق"&&!appointment) {
    alert("يرجى تحديد موعد الحجز");
    return;
  }

  const guest={id:data.counter++,name,phone,people,appointment};

  if(type==="انتظار") {
    data.queue.push(guest);
    log("إضافة إلى الانتظار",guest);
  } else {
    data.bookings.push(guest);
    log("تسجيل حجز مسبق",guest);
  }

  document.getElementById("guestName").value="";
  document.getElementById("guestPhone").value="";
  document.getElementById("guestCount").value=4;
  document.getElementById("appointment").value="";

  save();
  alert("تم حفظ بيانات الزبون");
  showTab(type==="انتظار"?"queue":"bookings");
}

function openDelivery() {
  if(!data.queue.length) {
    alert("لا يوجد زبائن في الانتظار");
    return;
  }
  const free=data.rooms.filter(r=>r.status==="متاحة");
  if(!free.length) {
    alert("جميع الغرف مشغولة");
    return;
  }

  document.getElementById("nextGuest").textContent=
    "الزبون التالي: "+data.queue[0].name;

  document.getElementById("selectedRoom").innerHTML=
    free.map(r=>`<option value="${r.id}">غرفة رقم ${r.id}</option>`).join("");

  document.getElementById("deliveryModal").classList.add("show");
}

function closeModal() {
  document.getElementById("deliveryModal").classList.remove("show");
}

function confirmDelivery() {
  const id=Number(document.getElementById("selectedRoom").value);
  const room=data.rooms.find(r=>r.id===id);

  if(!room||room.status!=="متاحة"||!data.queue.length) {
    alert("الغرفة غير متاحة");
    return;
  }

  const guest=data.queue.shift();
  room.status="مشغولة";
  room.guest={...guest,checkIn:now()};

  log("تسليم غرفة",guest,"غرفة "+id);
  closeModal();
  save();
  alert("تم تسليم غرفة "+id+" إلى "+guest.name);
}

function releaseRoom(id) {
  const room=data.rooms.find(r=>r.id===id);
  if(!room||!room.guest)return;

  if(!confirm("هل تؤكد مغادرة "+room.guest.name+"؟"))return;

  const guest={...room.guest};
  log("إنهاء استخدام الغرفة",guest,"غرفة "+id);
  data.records[0].checkIn=guest.checkIn;
  data.records[0].checkOut=now();

  room.status="متاحة";
  room.guest=null;
  save();
}

function arriveBooking(id) {
  const i=data.bookings.findIndex(b=>b.id===id);
  if(i<0)return;
  const g=data.bookings.splice(i,1)[0];
  data.queue.push(g);
  log("تأكيد حضور حجز",g);
  save();
}

function cancelBooking(id) {
  const i=data.bookings.findIndex(b=>b.id===id);
  if(i<0)return;
  const g=data.bookings[i];
  if(!confirm("هل تريد إلغاء الحجز؟"))return;
  data.bookings.splice(i,1);
  log("إلغاء حجز",g);
  save();
}

function roomHTML(r) {
  const busy=r.status==="مشغولة";
  return `<div class="room ${busy?"busy":"available"}">
    <h3>🚪 غرفة ${r.id}</h3>
    <span class="status ${busy?"busy":"available"}">${r.status}</span>
    ${busy?
      `<p>الزبون: ${esc(r.guest.name)}</p>
       <p>الأشخاص: ${r.guest.people}</p>
       <button class="btn danger" onclick="releaseRoom(${r.id})">إنهاء الاستخدام</button>`
      :`<p>الغرفة جاهزة للاستقبال</p>`}
  </div>`;
}

function renderRecords() {
  const q=(document.getElementById("search")?.value||"").toLowerCase();
  const rows=data.records.filter(r=>
    [r.name,r.phone,r.action,r.room].join(" ").toLowerCase().includes(q)
  );

  document.getElementById("recordsBody").innerHTML=
    rows.map(r=>`<tr>
      <td>${esc(r.name)}</td><td>${esc(r.phone)}</td>
      <td>${esc(r.action)}</td><td>${esc(r.room)}</td>
      <td>${esc(r.people)}</td><td>${esc(r.date)}</td>
    </tr>`).join("")||'<tr><td colspan="6">لا توجد سجلات</td></tr>';
}

function render() {
  const free=data.rooms.filter(r=>r.status==="متاحة").length;
  const busy=data.rooms.length-free;

  const values={
    total:data.rooms.length,free,busy,waiting:data.queue.length,
    homeFree:free,homeBusy:busy,homeQueue:data.queue.length,
    homeBookings:data.bookings.length
  };

  Object.entries(values).forEach(([id,v])=>
    document.getElementById(id).textContent=v
  );

  document.getElementById("roomsGrid").innerHTML=data.rooms.map(roomHTML).join("");
  document.getElementById("homeRooms").innerHTML=data.rooms.map(roomHTML).join("");
  document.getElementById("employee").value=data.employee;
  document.getElementById("roomNumber").value=data.rooms.length;

  document.getElementById("queueList").innerHTML=
    data.queue.length?data.queue.map((g,i)=>`
      <div class="item">
        <div><b>الدور ${i+1} — ${esc(g.name)}</b>
        <small>${esc(g.phone)} | ${g.people} أشخاص</small></div>
        <span>${i===0?"التالي":"انتظار"}</span>
      </div>`).join(""):'<div class="empty">لا يوجد زبائن</div>';

  document.getElementById("bookingList").innerHTML=
    data.bookings.length?data.bookings.map(g=>`
      <div class="item">
        <div><b>${esc(g.name)}</b>
        <small>${esc(g.phone)} | ${g.people} أشخاص</small>
        <small>${esc(g.appointment)}</small></div>
        <div>
          <button class="btn green" onclick="arriveBooking(${g.id})">تأكيد الوصول</button>
          <button class="btn danger" onclick="cancelBooking(${g.id})">إلغاء</button>
        </div>
      </div>`).join(""):'<div class="empty">لا توجد حجوزات</div>';

  renderRecords();
}

function changeRooms() {
  const n=Number(document.getElementById("roomNumber").value);
  if(n<data.rooms.filter(r=>r.status==="مشغولة").length) {
    alert("لا يمكن تقليل عدد الغرف عن عدد الغرف المشغولة");
    return;
  }
  if(n<data.rooms.length&&!confirm("هل تريد حذف الغرف الزائدة؟"))return;

  data.rooms=Array.from({length:n},(_,i)=>
    data.rooms[i]||{id:i+1,status:"متاحة",guest:null}
  );
  save();
  alert("تم تحديث الغرف");
}

function saveEmployee() {
  const name=document.getElementById("employee").value.trim();
  if(!name){alert("أدخل اسم الموظف");return;}
  data.employee=name;
  save();
  alert("تم حفظ اسم الموظف");
}

function resetSystem() {
  if(!confirm("تحذير: سيتم حذف جميع الحجوزات والسجلات والانتظار. هل تريد المتابعة؟"))return;
  if(!confirm("تأكيد أخير: هل أنت متأكد تماماً؟"))return;

  const n=data.rooms.length;
  data=initialData();
  data.rooms=Array.from({length:n},(_,i)=>({
    id:i+1,status:"متاحة",guest:null
  }));
  save();
  alert("تمت إعادة ضبط النظام");
}

function download(blob,name) {
  const a=document.createElement("a");
  const url=URL.createObjectURL(blob);
  a.href=url;a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function backup() {
  download(
    new Blob([JSON.stringify(data,null,2)],{type:"application/json"}),
    "abu-alizz-backup.json"
  );
}

function restore(e) {
  const file=e.target.files[0];
  if(!file)return;
  const reader=new FileReader();

  reader.onload=()=>{
    try {
      const x=JSON.parse(reader.result);
      if(!x.rooms||!x.queue||!x.records||!x.bookings)throw Error();
      if(!confirm("سيتم استبدال البيانات الحالية. هل تريد المتابعة؟"))return;
      data=x;save();alert("تمت الاستعادة بنجاح");
    } catch {
      alert("ملف النسخة الاحتياطية غير صالح");
    }
  };
  reader.readAsText(file);
  e.target.value="";
}

function exportCSV() {
  const rows=[
    ["الاسم","الهاتف","العملية","الغرفة","الأشخاص","التاريخ"],
    ...data.records.map(r=>[
      r.name,r.phone,r.action,r.room,r.people,r.date
    ])
  ];
  const csv="\uFEFF"+rows.map(r=>r.map(v=>
    '"'+String(v??"").replace(/"/g,'""')+'"'
  ).join(",")).join("\n");

  download(new Blob([csv],{type:"text/csv;charset=utf-8"}),"abu-alizz-records.csv");
}

function tick() {
  const d=new Date();
  document.getElementById("clock").textContent=d.toLocaleTimeString("ar-YE");
  document.getElementById("date").textContent=d.toLocaleDateString("ar-YE");
}

document.getElementById("year").textContent=new Date().getFullYear();
tick();
setInterval(tick,1000);
render();
