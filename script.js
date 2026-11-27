```javascript
/* =========================================================
   مشويات أبو العز - script.js
   يعتمد على الجداول المرسلة في قاعدة Supabase.
   لا تضع Service Role Key في هذا الملف مطلقاً.
   ========================================================= */

const SUPABASE_URL = "https://uutsfztnbyoqfviqpoqo.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_gws-kgNlbkv7pr27c27O6w_2omqIoHR";

const { createClient } = window.supabase;
const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const $ = (id) => document.getElementById(id);

const state = {
  user: null,
  profile: null,
  rooms: [],
  queue: [],
  bookings: [],
  visits: [],
  customers: [],
  pendingDelivery: null,
  clockTimer: null,
  refreshTimer: null
};

const PAGE_IDS = ["loginPage", "customerPage", "dashboardPage"];

const ALL_TABLES = [
  "staff_profiles",
  "rooms",
  "customers",
  "waiting_queue",
  "bookings",
  "visits",
  "activity_logs"
];

function showToast(message, duration = 3500) {
  const el = $("appMessage");
  if (!el) return;

  el.textContent = message;
  el.classList.remove("hidden");

  clearTimeout(showToast.timer);

  showToast.timer = setTimeout(() => {
    el.classList.add("hidden");
  }, duration);
}

function setMessage(id, message, isError = false) {
  const el = $(id);
  if (!el) return;

  el.textContent = message;
  el.style.color = isError ? "#ffaaaa" : "";
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[ch]);
}

function showPage(id) {
  PAGE_IDS.forEach(pageId => {
    $(pageId)?.classList.toggle("hidden", pageId !== id);
  });
}

window.showCustomerPage = () => {
  $("customerResult")?.classList.add("hidden");
  showPage("customerPage");
};

window.showLoginPage = () => showPage("loginPage");

function formatDate(value) {
  if (!value) return "—";

  return new Date(value).toLocaleString("ar-SA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function startClock() {
  const update = () => {
    if ($("clock")) {
      $("clock").textContent = new Date().toLocaleString("ar-SA");
    }

    if ($("year")) {
      $("year").textContent = new Date().getFullYear();
    }
  };

  update();

  clearInterval(state.clockTimer);
  state.clockTimer = setInterval(update, 1000);
}

async function logActivity(action, details = {}) {
  if (!state.user) return;

  const { error } = await db.from("activity_logs").insert({
    staff_id: state.user.id,
    action,
    details
  });

  if (error) {
    console.warn("تعذر تسجيل العملية:", error.message);
  }
}

async function requireStaffProfile() {
  const { data, error } = await db
    .from("staff_profiles")
    .select("user_id,full_name,role")
    .eq("user_id", state.user.id)
    .maybeSingle();

  if (error) throw error;

  if (!data) {
    await db.auth.signOut();
    state.user = null;

    throw new Error("هذا الحساب غير مضاف إلى قائمة موظفي المطعم.");
  }

  state.profile = data;
}

async function login(email, password) {
  setMessage("loginMessage", "جارٍ التحقق...");

  const { data, error } = await db.auth.signInWithPassword({
    email,
    password
  });

  if (error) throw error;

  state.user = data.user;

  await requireStaffProfile();

  $("staffName").textContent =
    `مرحباً ${state.profile.full_name} — ${
      state.profile.role === "manager" ? "مدير" : "موظف استقبال"
    }`;

  showPage("dashboardPage");

  await logActivity("login", {
    full_name: state.profile.full_name
  });

  await refreshDashboard();
  startAutoRefresh();

  setMessage("loginMessage", "");
}

async function logout() {
  stopAutoRefresh();

  await logActivity("logout");

  const { error } = await db.auth.signOut();

  if (error) {
    return showToast(error.message);
  }

  state.user = null;
  state.profile = null;

  showPage("loginPage");
  showToast("تم تسجيل الخروج");
}

function startAutoRefresh() {
  stopAutoRefresh();

  state.refreshTimer = setInterval(() => {
    if (state.user) {
      refreshDashboard().catch(err => console.error(err));
    }
  }, 12000);
}

function stopAutoRefresh() {
  clearInterval(state.refreshTimer);
  state.refreshTimer = null;
}

async function loadRooms() {
  const { data, error } = await db
    .from("rooms")
    .select("*")
    .order("id");

  if (error) throw error;

  state.rooms = data || [];
  renderRooms();
}

function renderRooms() {
  const grid = $("roomsGrid");
  if (!grid) return;

  const activeVisits = new Map(
    state.visits.map(v => [v.room_id, v])
  );

  grid.innerHTML = state.rooms.map(room => {
    const visit = activeVisits.get(room.id);
    const busy = room.status === "occupied" || !!visit;
    const customer = visit?.customers?.full_name || "الغرفة مشغولة";

    return `<article class="room ${busy ? "busy" : ""}">
      <h3>الغرفة ${room.id}</h3>
      <span class="status ${busy ? "busy" : ""}">
        ${busy ? "مشغولة" : "متاحة"}
      </span>
      ${
        busy
          ? `<p>${escapeHTML(customer)}</p>
             <button class="btn outline" data-checkout="${room.id}">
               إنهاء الزيارة
             </button>`
          : `<p>جاهزة لاستقبال الزبائن</p>`
      }
    </article>`;
  }).join("");

  grid.querySelectorAll("[data-checkout]").forEach(btn => {
    btn.addEventListener("click", () => {
      checkoutRoom(Number(btn.dataset.checkout));
    });
  });

  const total = state.rooms.length;
  const busy = state.rooms.filter(r => r.status === "occupied").length;

  $("totalRooms").textContent = total;
  $("busyRooms").textContent = busy;
  $("freeRooms").textContent = total - busy;
}

async function loadQueue() {
  const { data, error } = await db
    .from("waiting_queue")
    .select("id,ticket_number,customer_id,people_count,status,created_at,customers(full_name,phone)")
    .in("status", ["waiting", "called"])
    .order("created_at", { ascending: true });

  if (error) throw error;

  state.queue = data || [];
  renderQueue();
}

function renderQueue() {
  const list = $("queueList");

  if (list) {
    list.innerHTML = state.queue.length
      ? state.queue.map(item => `
        <div class="item">
          <div>
            <strong>${escapeHTML(item.customers?.full_name || "زبون")}</strong>
            <small>
              رقم الدور: ${item.ticket_number} ·
              ${escapeHTML(item.customers?.phone || "")} ·
              ${item.people_count} أشخاص
            </small>
            <small>وقت التسجيل: ${formatDate(item.created_at)}</small>
          </div>

          <div>
            <span class="status">
              ${item.status === "called" ? "تم النداء" : "ينتظر"}
            </span>

            <button class="btn outline" data-cancel-queue="${item.id}">
              إلغاء
            </button>
          </div>
        </div>
      `).join("")
      : `<p class="muted">لا يوجد زبائن في الانتظار حالياً.</p>`;

    list.querySelectorAll("[data-cancel-queue]").forEach(btn => {
      btn.addEventListener("click", () => {
        cancelQueue(btn.dataset.cancelQueue);
      });
    });
  }

  $("waitingCount").textContent =
    state.queue.filter(q => q.status === "waiting").length;
}

async function loadBookings() {
  const { data, error } = await db
    .from("bookings")
    .select("id,customer_id,people_count,booking_time,status,created_at,customers(full_name,phone)")
    .in("status", ["booked", "arrived"])
    .order("booking_time");

  if (error) throw error;

  state.bookings = data || [];
  renderBookings();
}

function renderBookings() {
  const list = $("bookingsList");
  if (!list) return;

  list.innerHTML = state.bookings.length
    ? state.bookings.map(b => `
      <div class="item">
        <div>
          <strong>${escapeHTML(b.customers?.full_name || "زبون")}</strong>
          <small>
            ${escapeHTML(b.customers?.phone || "")} ·
            ${b.people_count} أشخاص
          </small>
          <small>موعد الحجز: ${formatDate(b.booking_time)}</small>
        </div>

        <div>
          <span class="status">
            ${b.status === "arrived" ? "وصل" : "محجوز"}
          </span>

          ${
            b.status === "booked"
              ? `<button class="btn outline" data-arrived="${b.id}">
                   تسجيل الوصول
                 </button>`
              : ""
          }

          <button class="btn danger" data-cancel-booking="${b.id}">
            إلغاء
          </button>
        </div>
      </div>
    `).join("")
    : `<p class="muted">لا توجد حجوزات قادمة.</p>`;

  list.querySelectorAll("[data-arrived]").forEach(btn => {
    btn.addEventListener("click", () => {
      markBookingArrived(btn.dataset.arrived);
    });
  });

  list.querySelectorAll("[data-cancel-booking]").forEach(btn => {
    btn.addEventListener("click", () => {
      cancelBooking(btn.dataset.cancelBooking);
    });
  });
}async function loadVisits() {
  const { data, error } = await db
    .from("visits")
    .select("id,customer_id,room_id,people_count,queue_id,check_in,check_out,customers(full_name,phone)")
    .is("check_out", null);

  if (error) throw error;

  state.visits = data || [];
  renderRooms();
}

async function loadRecords(searchText = "") {
  const { data, error } = await db
    .from("visits")
    .select("id,room_id,people_count,check_in,check_out,customers(full_name,phone)")
    .order("check_in", { ascending: false })
    .limit(300);

  if (error) throw error;

  const q = searchText.trim().toLowerCase();

  const rows = (data || []).filter(v => {
    const text = `${
      v.customers?.full_name || ""
    } ${
      v.customers?.phone || ""
    } ${v.room_id}`.toLowerCase();

    return !q || text.includes(q);
  });

  $("recordsList").innerHTML = rows.map(v => `
    <tr>
      <td>${escapeHTML(v.customers?.full_name || "—")}</td>
      <td>${escapeHTML(v.customers?.phone || "—")}</td>
      <td>${v.check_out ? "انتهت الزيارة" : "داخل المطعم"}</td>
      <td>${v.room_id}</td>
      <td>${formatDate(v.check_in)}</td>
    </tr>
  `).join("") || `
    <tr>
      <td colspan="5">لا توجد سجلات مطابقة.</td>
    </tr>
  `;
}

async function refreshDashboard() {
  const results = await Promise.all([
    loadRooms(),
    loadVisits(),
    loadQueue(),
    loadBookings(),
    loadRecords($("recordSearch")?.value || "")
  ]);

  const status = $("connectionStatus");

  if (status) {
    status.textContent = "متصل";
    status.style.color = "#75d5a4";
  }

  return results;
}

async function findOrCreateCustomer(fullName, phone) {
  const normalizedPhone = phone.trim();

  const { data: existing, error: findError } = await db
    .from("customers")
    .select("id,full_name,phone")
    .eq("phone", normalizedPhone)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (findError) throw findError;

  if (existing) {
    if (existing.full_name !== fullName.trim()) {
      const { error } = await db
        .from("customers")
        .update({ full_name: fullName.trim() })
        .eq("id", existing.id);

      if (error) throw error;
    }

    return existing.id;
  }

  const { data, error } = await db
    .from("customers")
    .insert({
      full_name: fullName.trim(),
      phone: normalizedPhone
    })
    .select("id")
    .single();

  if (error) throw error;

  return data.id;
}

async function registerGuest(event) {
  event.preventDefault();

  const fullName = $("guestName").value.trim();
  const phone = $("guestPhone").value.trim();
  const people = Number($("guestPeople").value);
  const type = $("guestType").value;
  const bookingValue = $("bookingDate").value;

  if (!fullName || !phone || !Number.isInteger(people) || people < 1) {
    return setMessage(
      "registerMessage",
      "يرجى إدخال بيانات صحيحة.",
      true
    );
  }

  if (type === "booking" && !bookingValue) {
    return setMessage(
      "registerMessage",
      "حدد موعد الحجز أولاً.",
      true
    );
  }

  try {
    setMessage("registerMessage", "جارٍ الحفظ...");

    const customerId = await findOrCreateCustomer(fullName, phone);

    if (type === "waiting") {
      const { data, error } = await db
        .from("waiting_queue")
        .insert({
          customer_id: customerId,
          people_count: people
        })
        .select("ticket_number")
        .single();

      if (error) throw error;

      await logActivity("register_waiting", {
        full_name: fullName,
        phone,
        ticket_number: data.ticket_number
      });

      setMessage(
        "registerMessage",
        `تم التسجيل بنجاح. رقم الدور: ${data.ticket_number}`
      );

    } else {
      const { error } = await db
        .from("bookings")
        .insert({
          customer_id: customerId,
          people_count: people,
          booking_time: new Date(bookingValue).toISOString()
        });

      if (error) throw error;

      await logActivity("create_booking", {
        full_name: fullName,
        phone,
        booking_time: bookingValue
      });

      setMessage("registerMessage", "تم حفظ الحجز بنجاح.");
    }

    $("registerForm").reset();
    $("guestPeople").value = 4;

    toggleBookingDate();

    await refreshDashboard();

  } catch (err) {
    setMessage(
      "registerMessage",
      `تعذر الحفظ: ${err.message}`,
      true
    );
  }
}

async function cancelQueue(id) {
  if (!confirm("هل تريد إلغاء هذا الدور؟")) return;

  const { error } = await db
    .from("waiting_queue")
    .update({ status: "cancelled" })
    .eq("id", id);

  if (error) return showToast(error.message);

  await logActivity("cancel_queue", {
    queue_id: id
  });

  await refreshDashboard();

  showToast("تم إلغاء الدور");
}

async function markBookingArrived(id) {
  const { error } = await db
    .from("bookings")
    .update({ status: "arrived" })
    .eq("id", id);

  if (error) return showToast(error.message);

  await logActivity("booking_arrived", {
    booking_id: id
  });

  await refreshDashboard();

  showToast("تم تسجيل وصول صاحب الحجز");
}

async function cancelBooking(id) {
  if (!confirm("هل تريد إلغاء هذا الحجز؟")) return;

  const { error } = await db
    .from("bookings")
    .update({ status: "cancelled" })
    .eq("id", id);

  if (error) return showToast(error.message);

  await logActivity("cancel_booking", {
    booking_id: id
  });

  await refreshDashboard();

  showToast("تم إلغاء الحجز");
}

function openDeliveryForNext() {
  const next = state.queue.find(q => q.status === "waiting");

  if (!next) {
    return showToast("لا يوجد زبائن في قائمة الانتظار.");
  }

  const available = state.rooms.filter(
    r => r.status === "available"
  );

  if (!available.length) {
    return showToast("لا توجد غرف متاحة حالياً.");
  }

  state.pendingDelivery = next;

  $("deliveryGuest").textContent =
    `${next.customers?.full_name || "الزبون"} — الدور رقم ${next.ticket_number} — ${next.people_count} أشخاص`;

  $("deliveryRoom").innerHTML = available.map(r =>
    `<option value="${r.id}">الغرفة ${r.id}</option>`
  ).join("");

  $("deliveryModal").classList.remove("hidden");
}

async function confirmDelivery() {
  const guest = state.pendingDelivery;
  const roomId = Number($("deliveryRoom").value);

  if (!guest || !roomId) return;

  try {
    // التحقق مجدداً من أن الغرفة لا تزال متاحة.
    const { data: room, error: roomError } = await db
      .from("rooms")
      .select("id,status")
      .eq("id", roomId)
      .single();

    if (roomError) throw roomError;

    if (room.status !== "available") {
      throw new Error("هذه الغرفة لم تعد متاحة.");
    }

    const { data: visit, error: visitError } = await db
      .from("visits")
      .insert({
        customer_id: guest.customer_id,
        room_id: roomId,
        people_count: guest.people_count,
        queue_id: guest.id
      })
      .select("id")
      .single();

    if (visitError) throw visitError;

    const { error: roomUpdateError } = await db
      .from("rooms")
      .update({ status: "occupied" })
      .eq("id", roomId);

    if (roomUpdateError) throw roomUpdateError;

    const { error: queueError } = await db
      .from("waiting_queue")
      .update({ status: "seated" })
      .eq("id", guest.id);

    if (queueError) throw queueError;

    await logActivity("deliver_room", {
      visit_id: visit.id,
      room_id: roomId,
      ticket_number: guest.ticket_number,
      customer_id: guest.customer_id
    });

    $("deliveryModal").classList.add("hidden");
    state.pendingDelivery = null;

    await refreshDashboard();

    showToast(`تم تسليم الغرفة ${roomId} بنجاح`);

  } catch (err) {
    showToast(
      `تعذر تسليم الغرفة: ${err.message}`,
      5000
    );
  }
}async function checkoutRoom(roomId) {
  const visit = state.visits.find(v => v.room_id === roomId);

  if (!visit) {
    return showToast("لم يتم العثور على زيارة نشطة لهذه الغرفة.");
  }

  if (!confirm(`إنهاء زيارة الغرفة ${roomId}؟`)) return;

  try {
    const { error: visitError } = await db
      .from("visits")
      .update({ check_out: new Date().toISOString() })
      .eq("id", visit.id);

    if (visitError) throw visitError;

    const { error: roomError } = await db
      .from("rooms")
      .update({ status: "available" })
      .eq("id", roomId);

    if (roomError) throw roomError;

    if (visit.queue_id) {
      await db
        .from("waiting_queue")
        .update({ status: "completed" })
        .eq("id", visit.queue_id);
    }

    await logActivity("checkout_room", {
      room_id: roomId,
      visit_id: visit.id
    });

    await refreshDashboard();

    showToast(`أصبحت الغرفة ${roomId} متاحة`);

  } catch (err) {
    showToast(
      `تعذر إنهاء الزيارة: ${err.message}`,
      5000
    );
  }
}

async function saveRoomCount() {
  const count = Number($("roomCount").value);

  if (!Number.isInteger(count) || count < 10 || count > 20) {
    return showToast("عدد الغرف يجب أن يكون بين 10 و20.");
  }

  if (state.profile?.role !== "manager") {
    return showToast("هذه العملية متاحة للمدير فقط.");
  }

  try {
    const { data: current, error } = await db
      .from("rooms")
      .select("id,status")
      .order("id");

    if (error) throw error;

    const maxId = Math.max(0, ...current.map(r => r.id));

    if (count > current.length) {
      const existing = new Set(current.map(r => r.id));
      const additions = [];

      for (let id = 1; id <= count; id++) {
        if (!existing.has(id)) {
          additions.push({
            id,
            status: "available"
          });
        }
      }

      if (additions.length) {
        const { error: insertError } = await db
          .from("rooms")
          .insert(additions);

        if (insertError) throw insertError;
      }

    } else if (count < current.length) {
      const toRemove = current.filter(r => r.id > count);

      if (toRemove.some(r => r.status === "occupied")) {
        throw new Error(
          "لا يمكن تقليل العدد لأن هناك غرفاً مشغولة ضمن الغرف المراد حذفها."
        );
      }

      if (toRemove.length) {
        const { error: deleteError } = await db
          .from("rooms")
          .delete()
          .in("id", toRemove.map(r => r.id));

        if (deleteError) throw deleteError;
      }
    }

    await logActivity("change_room_count", {
      old_count: current.length,
      new_count: count,
      previous_max_id: maxId
    });

    await refreshDashboard();

    showToast("تم حفظ عدد الغرف");

  } catch (err) {
    showToast(
      `تعذر حفظ عدد الغرف: ${err.message}`,
      5000
    );
  }
}

async function downloadBackup() {
  try {
    const backup = {
      exported_at: new Date().toISOString(),
      tables: {}
    };

    for (const table of ALL_TABLES) {
      const { data, error } = await db
        .from(table)
        .select("*");

      if (error) {
        throw new Error(`${table}: ${error.message}`);
      }

      backup.tables[table] = data;
    }

    const blob = new Blob(
      [JSON.stringify(backup, null, 2)],
      { type: "application/json" }
    );

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");

    a.href = url;
    a.download =
      `abu-al-ezz-backup-${new Date().toISOString().slice(0, 10)}.json`;

    a.click();

    URL.revokeObjectURL(url);

    await logActivity("download_backup");

    showToast("تم تنزيل النسخة الاحتياطية");

  } catch (err) {
    showToast(
      `فشل إنشاء النسخة الاحتياطية: ${err.message}`,
      5000
    );
  }
}

async function resetSystem() {
  if (state.profile?.role !== "manager") {
    return showToast("إعادة الضبط متاحة للمدير فقط.");
  }

  const answer = prompt("للتأكيد اكتب: إعادة ضبط");

  if (answer !== "إعادة ضبط") return;

  try {
    // لا نحذف العملاء ولا السجلات؛ ننهي الزيارات ونلغي الأدوار والحجوزات المفتوحة.
    const now = new Date().toISOString();

    const { error: visitsError } = await db
      .from("visits")
      .update({ check_out: now })
      .is("check_out", null);

    if (visitsError) throw visitsError;

    const { error: roomsError } = await db
      .from("rooms")
      .update({ status: "available" });

    if (roomsError) throw roomsError;

    const { error: queueError } = await db
      .from("waiting_queue")
      .update({ status: "cancelled" })
      .in("status", ["waiting", "called"]);

    if (queueError) throw queueError;

    const { error: bookingsError } = await db
      .from("bookings")
      .update({ status: "cancelled" })
      .in("status", ["booked", "arrived"]);

    if (bookingsError) throw bookingsError;

    await logActivity("system_reset");

    await refreshDashboard();

    showToast(
      "تمت إعادة ضبط التشغيل الحالي دون حذف السجلات أو بيانات الزبائن."
    );

  } catch (err) {
    showToast(
      `تعذرت إعادة الضبط: ${err.message}`,
      5000
    );
  }
}

async function lookupCustomerTurn(event) {
  event.preventDefault();

  const phone = $("customerPhone").value.trim();
  const result = $("customerResult");

  result.classList.remove("hidden");
  result.textContent = "جارٍ البحث...";

  // يجب إنشاء دالة customer_queue_status في SQL Editor.
  const { data, error } = await db.rpc(
    "customer_queue_status",
    { p_phone: phone }
  );

  if (error) {
    result.textContent =
      "تعذر الاستعلام. تأكد من إضافة دالة customer_queue_status إلى Supabase.";

    console.error(error);
    return;
  }

  const item = Array.isArray(data) ? data[0] : data;

  if (!item) {
    result.textContent =
      "لم يتم العثور على دور انتظار نشط لهذا الرقم.";

    return;
  }

  result.innerHTML = `
    <div>رقم دورك</div>
    <div class="customer-number">
      ${escapeHTML(item.ticket_number)}
    </div>
    <p>
      الحالة: ${escapeHTML(item.status_label || item.status)}
    </p>
    <p>
      عدد الأشخاص: ${escapeHTML(item.people_count)}
    </p>
  `;
}

function toggleBookingDate() {
  const isBooking = $("guestType")?.value === "booking";

  $("bookingDate")?.classList.toggle("hidden", !isBooking);
  $("bookingDateLabel")?.classList.toggle("hidden", !isBooking);

  if ($("bookingDate")) {
    $("bookingDate").required = isBooking;
  }
}

function bindTabs() {
  document.querySelectorAll(".tab[data-tab]").forEach(tab => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach(t => {
        t.classList.remove("active");
      });

      document.querySelectorAll(".panel").forEach(p => {
        p.classList.remove("active");
      });

      tab.classList.add("active");

      $(tab.dataset.tab)?.classList.add("active");

      if (tab.dataset.tab === "recordsSection") {
        loadRecords($("recordSearch").value);
      }
    });
  });
}

function bindEvents() {
  $("loginForm")?.addEventListener("submit", async e => {
    e.preventDefault();

    try {
      await login(
        $("email").value.trim(),
        $("password").value
      );

    } catch (err) {
      setMessage(
        "loginMessage",
        err.message || "تعذر تسجيل الدخول.",
        true
      );
    }
  });

  $("logoutBtn")?.addEventListener("click", logout);

  $("registerForm")?.addEventListener(
    "submit",
    registerGuest
  );

  $("customerForm")?.addEventListener(
    "submit",
    lookupCustomerTurn
  );

  $("guestType")?.addEventListener(
    "change",
    toggleBookingDate
  );

  $("deliverNextBtn")?.addEventListener(
    "click",
    openDeliveryForNext
  );

  $("deliverFromQueueBtn")?.addEventListener(
    "click",
    openDeliveryForNext
  );

  $("confirmDeliveryBtn")?.addEventListener(
    "click",
    confirmDelivery
  );

  $("cancelDeliveryBtn")?.addEventListener("click", () => {
    $("deliveryModal").classList.add("hidden");
    state.pendingDelivery = null;
  });

  $("saveRoomsBtn")?.addEventListener(
    "click",
    saveRoomCount
  );

  $("backupBtn")?.addEventListener(
    "click",
    downloadBackup
  );

  $("resetBtn")?.addEventListener(
    "click",
    resetSystem
  );

  $("recordSearch")?.addEventListener("input", e => {
    loadRecords(e.target.value);
  });

  bindTabs();
}

async function initialize() {
  startClock();
  bindEvents();
  toggleBookingDate();

  if (
    SUPABASE_URL.startsWith("ضع_") ||
    SUPABASE_ANON_KEY.startsWith("ضع_")
  ) {
    const status = $("connectionStatus");

    if (status) {
      status.textContent =
        "أدخل إعدادات Supabase في script.js";

      status.style.color = "#ffaaaa";
    }

    return;
  }

  try {
    const {
      data: { session },
      error
    } = await db.auth.getSession();

    if (error) throw error;

    if (session?.user) {
      state.user = session.user;

      await requireStaffProfile();

      $("staffName").textContent =
        `مرحباً ${state.profile.full_name}`;

      showPage("dashboardPage");

      await refreshDashboard();

      startAutoRefresh();

    } else {
      showPage("loginPage");
    }

    const status = $("connectionStatus");

    if (status) {
      status.textContent = "تم الاتصال";
      status.style.color = "#75d5a4";
    }

  } catch (err) {
    console.error(err);

    const status = $("connectionStatus");

    if (status) {
      status.textContent =
        "خطأ في الاتصال أو الصلاحيات";

      status.style.color = "#ffaaaa";
    }

    showToast(
      err.message || "تعذر الاتصال بـ Supabase",
      5000
    );
  }

  db.auth.onAuthStateChange((_event, session) => {
    if (!session) {
      state.user = null;
      state.profile = null;

      stopAutoRefresh();
    }
  });
}

document.addEventListener(
  "DOMContentLoaded",
  initialize
);
