// ===== ScanMeal - script.js (متربط بـ Firebase) =====

// 1) المتغيرات الأساسية
let meals = [];                                   // وجبات المستخدم (جاية من Firestore)
let goals = { cal: 2000, p: 90, c: 250, f: 65 };  // الأهداف اليومية
let profile = {};                                 // بيانات ملف المستخدم
let USER = null;                                  // المستخدم المسجل دخول (null لو مفيش)
let authReady = false;                            // بقى true لما Firebase يخلّص يتأكد من الدخول
let creating = false;                             // true أثناء إنشاء حساب جديد
let unsubMeals = null;
let plan = [];                                   // مخطط الوجبات (users/{uid}/plan)
let unsubPlan = null;                            // لإيقاف متابعة الوجبات عند الخروج
const L = () => document.documentElement.lang;    // اللغة الحالية

// 2) دوال مساعدة
const $ = id => document.getElementById(id);
const pad = n => ("0" + n).slice(-2);
const dateStr = t => { const d = new Date(t); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
// بتختار النص حسب اللغة (لو النص مفيهوش "|" بترجّعه زي ما هو)
const pick = s => { const p = String(s).split("|"); return (p[L() === "ar" ? 1 : 0] || p[0]).trim(); };
// بتمنع أي نص جاي من الداتابيز إنه يتنفّذ كـ HTML
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// بتعرض رسالة في عنصر (isErr=true لون الخطأ)
function msg(id, text, isErr = true) {
    const e = $(id); if (!e) return;
    if (!text) { e.hidden = true; return; }
    e.textContent = pick(text); e.classList.toggle("err", isErr); e.hidden = false;
}

const DAYS = ["Saturday|السبت", "Sunday|الأحد", "Monday|الاثنين", "Tuesday|الثلاثاء", "Wednesday|الأربعاء", "Thursday|الخميس", "Friday|الجمعة"];
const RATING = { healthy: "Healthy|صحية", moderate: "Moderate|معقولة", unhealthy: "Unhealthy|غير صحية" };
const ACT = { low: "Low|منخفض", medium: "Medium|متوسط", high: "High|عالي" };
const GOAL = { maintain: "Maintain weight|تثبيت الوزن", lose: "Lose weight|إنقاص الوزن", gain: "Gain weight|زيادة الوزن", healthier: "Eat healthier|أكل صحي أكتر" };

// 3) تبديل اللغة: أي عنصر فيه data-t="English|عربي"
function setLang(l) {
    document.documentElement.lang = l;
    document.documentElement.dir = l === "ar" ? "rtl" : "ltr";
    document.querySelectorAll("[data-t]").forEach(e => {
        const [en, ar] = e.dataset.t.split("|");
        e.textContent = l === "ar" ? ar : en;
    });
    document.querySelectorAll("[data-p]").forEach(e => {
        const [en, ar] = e.dataset.p.split("|");
        e.placeholder = l === "ar" ? ar : en;
    });
    refreshUI();
}
function toggleLang() { setLang(L() === "ar" ? "en" : "ar"); }

// 4) تحويل وثيقة الوجبة من Firestore لشكل الداشبورد
// الحقول في Firestore: n=الاسم, k=سعرات, p=بروتين, c=كربو, f=دهون, i=ألياف, s=التقييم, v=الحكم, t=وقت الحفظ
function normalize(d) {
    return { food: d.n || "—", rating: d.v || "", cal: Math.round(d.k || 0), p: d.p || 0, c: d.c || 0, f: d.f || 0, score: d.s || 0, t: d.t || 0, date: dateStr(d.t || 0) };
}
const sum = (arr, key) => arr.reduce((a, m) => a + m[key], 0);
const todayMeals = () => meals.filter(m => m.date === dateStr(Date.now()));

// 5) تحميل بيانات المستخدم ومتابعة وجباته لحظيًا
function loadUserData() {
    const ref = db.collection("users").doc(USER.uid);
    ref.get().then(doc => {
        profile = doc.exists ? doc.data() : {};
        if (profile.goals) goals = Object.assign({ cal: 2000, p: 90, c: 250, f: 65 }, profile.goals);
        refreshUI();
    }).catch(() => msg("app-msg", "Could not load your profile. Check your connection or security rules.|ما قدرتش أحمّل بياناتك. اتأكد من النت أو من قواعد الأمان."));
    if (unsubMeals) unsubMeals();
    // onSnapshot: أي وجبة تتحفظ من التطبيق بتظهر هنا لوحدها
    unsubMeals = ref.collection("meals").onSnapshot(snap => {
        meals = snap.docs.map(d => normalize(d.data())).sort((a, b) => a.t - b.t);
        msg("app-msg", "");
        refreshUI();
    }, () => msg("app-msg", "Could not load meals. Check your connection or security rules.|ما قدرتش أحمّل الوجبات. اتأكد من النت أو من قواعد الأمان."));
    // مخطط الوجبات: بيتحدّث لحظيًا زي الوجبات
    if (unsubPlan) unsubPlan();
    unsubPlan = ref.collection("plan").onSnapshot(snap => {
        plan = snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
        renderPlan();
    }, () => msg("app-msg", "Could not load the planner. Check security rules.|ما قدرتش أحمّل المخطط. اتأكد من قواعد الأمان."));
}

// 6) تحديث الشاشة كلها من البيانات
function refreshUI() {
    showName(); fillTables(); fillForms(); renderPlan(); drawVisibleCharts();
}
function showName() {
    const name = profile.name || (USER && (USER.displayName || USER.email)) || "";
    $("user-name").textContent = name;
    $("pf-name").value = name;
    $("pf-email").value = USER ? USER.email : "";
}
function fillTables() {
    const dot = r => r ? `<span class="tag">${pick(RATING[r] || r)}</span>` : "";
    const row = m => `<tr><td>${esc(pick(m.food))}</td><td>${dot(m.rating)}</td><td>${m.cal}</td><td>${m.date}</td></tr>`;
    const newest = meals.slice().reverse();
    const empty = '<tr><td colspan="4" class="empty">' + pick("No meals yet|لا توجد وجبات") + "</td></tr>";
    $("tbl-recent").innerHTML = newest.slice(0, 5).map(row).join("") || empty;
    $("tbl-history").innerHTML = newest.map(row).join("") || empty;

    const t = todayMeals(), eaten = Math.round(sum(t, "cal"));
    document.querySelectorAll(".js-eaten").forEach(e => e.textContent = eaten);
    document.querySelectorAll(".js-left").forEach(e => e.textContent = goals.cal - eaten);
    document.querySelectorAll(".js-goal").forEach(e => e.textContent = goals.cal);
    const w = (v, g) => Math.min(100, g ? v / g * 100 : 0) + "%";
    $("bar-p").style.width = w(sum(t, "p"), goals.p);
    $("bar-c").style.width = w(sum(t, "c"), goals.c);
    $("bar-f").style.width = w(sum(t, "f"), goals.f);
}
// بتملا الفورمز والكروت بالبيانات المحفوظة
function fillForms() {
    $("g-cal").value = goals.cal; $("g-p").value = goals.p; $("g-c").value = goals.c; $("g-f").value = goals.f;
    $("sp-age").value = profile.age || ""; $("sp-height").value = profile.height || ""; $("sp-weight").value = profile.weight || "";
    $("sp-activity").value = profile.activity || "medium"; $("sp-goal").value = profile.goal || "healthier"; $("sp-allergy").value = profile.allergies || "";
    $("pf-weight").value = profile.weight || "";
    $("pv-body").textContent = [profile.age, profile.height && profile.height + " cm", profile.weight && profile.weight + " kg"].filter(Boolean).join(" · ") || "—";
    $("pv-goal").textContent = pick(GOAL[profile.goal] || "—");
    $("pv-act").textContent = pick(ACT[profile.activity] || "—");
    $("pv-allergy").textContent = profile.allergies || pick("None|لا يوجد");
}

// 7) الشارتات (Chart.js): بتتعمل من جديد كل ما البيانات تتغير
const charts = {};
function lastDays(n) {
    const out = [];
    for (let i = n - 1; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); out.push(dateStr(d.getTime())); }
    return out;
}
function drawChart(id, days) {
    const el = $(id);
    if (!el || typeof Chart === "undefined") return;
    if (charts[id]) charts[id].destroy();
    const labels = lastDays(days);
    const data = labels.map(day => Math.round(sum(meals.filter(m => m.date === day), "cal")));
    charts[id] = new Chart(el, {
        type: "bar",
        data: { labels: labels.map(l => l.slice(5)), datasets: [{ label: "kcal", data, backgroundColor: "#6FA82E", borderColor: "#1B4D2B" }] },
        options: { responsive: true }
    });
}
function drawVisibleCharts() {
    const id = currentId();
    if (id === "s06") drawChart("c-dash", 7);
    if (id === "s18") drawChart("c-daily", 7);
    if (id === "s19") drawChart("c-an", +$("an-range").value || 7);
}

// 8) تسجيل الدخول والحسابات (Firebase Auth)
function authErr(c) {
    return ({
        "auth/email-already-in-use": "This email is already registered. Please log in.|الإيميل ده مسجل قبل كده، سجّل دخول.",
        "auth/invalid-email": "Invalid email.|الإيميل غير صحيح.",
        "auth/weak-password": "Password must be at least 6 characters.|كلمة المرور لازم 6 حروف على الأقل.",
        "auth/user-not-found": "Wrong email or password.|الإيميل أو كلمة المرور غلط.",
        "auth/wrong-password": "Wrong email or password.|الإيميل أو كلمة المرور غلط.",
        "auth/invalid-credential": "Wrong email or password.|الإيميل أو كلمة المرور غلط.",
        "auth/network-request-failed": "No internet connection.|مفيش اتصال بالنت.",
        "auth/too-many-requests": "Too many attempts. Try again later.|محاولات كتير، جرّب بعد شوية.",
        "auth/operation-not-allowed": "Email login is not enabled in Firebase.|تسجيل الدخول بالإيميل مش متفعّل في Firebase.",
        "auth/unauthorized-domain": "This domain is not authorized in Firebase.|الدومين ده مش مضاف في Firebase."
    })[c] || ("Something went wrong (" + (c || "unknown") + ").|حصلت مشكلة (" + (c || "unknown") + ").");
}
function signUp(e) {
    e.preventDefault(); msg("su-msg", "");
    const name = $("su-name").value.trim(), email = $("su-email").value.trim(), pw = $("su-pw").value;
    if (pw !== $("su-pw2").value) return msg("su-msg", "Passwords do not match.|كلمتا المرور غير متطابقتين.");
    creating = true;
    auth.createUserWithEmailAndPassword(email, pw)
        .then(cred => cred.user.updateProfile({ displayName: name })
            .then(() => db.collection("users").doc(cred.user.uid).set({ name, email, createdAt: Date.now() }, { merge: true })))
        .then(() => { creating = false; loadUserData(); location.hash = "#s05"; })
        .catch(err => { creating = false; msg("su-msg", authErr(err.code)); });
}
function logIn(e) {
    e.preventDefault(); msg("li-msg", "");
    const P = firebase.auth.Auth.Persistence;
    auth.setPersistence($("li-remember").checked ? P.LOCAL : P.SESSION)
        .then(() => auth.signInWithEmailAndPassword($("li-email").value.trim(), $("li-pw").value))
        .then(() => { location.hash = "#s06"; })
        .catch(err => msg("li-msg", authErr(err.code)));
}
function resetPw(e) {
    e.preventDefault(); msg("fp-msg", "");
    auth.sendPasswordResetEmail($("fp-email").value.trim())
        .then(() => msg("fp-msg", "Reset link sent. Check your email.|تم إرسال رابط الاستعادة. افحص بريدك.", false))
        .catch(err => msg("fp-msg", authErr(err.code)));
}
function changePw() {
    if (!USER) return;
    auth.sendPasswordResetEmail(USER.email)
        .then(() => msg("pf-msg", "We sent a link to your email to change your password.|بعتنا لينك على إيميلك لتغيير كلمة المرور.", false))
        .catch(err => msg("pf-msg", authErr(err.code)));
}
function logout() { auth.signOut(); location.hash = "#s03"; }

// 9) حفظ البيانات في Firestore (users/{uid})
function saveUser(data, msgId, next) {
    if (!USER) return;
    db.collection("users").doc(USER.uid).set(data, { merge: true })
        .then(() => { Object.assign(profile, data); if (data.goals) goals = data.goals; refreshUI(); if (msgId) msg(msgId, "Saved ✓|تم الحفظ ✓", false); if (next) location.hash = next; })
        .catch(() => msg(msgId || "app-msg", "Could not save. Check your connection.|ما قدرتش أحفظ. اتأكد من النت."));
}
function saveSetup(e) {
    e.preventDefault();
    saveUser({ age: +$("sp-age").value || null, height: +$("sp-height").value || null, weight: +$("sp-weight").value || null, activity: $("sp-activity").value, goal: $("sp-goal").value, allergies: $("sp-allergy").value.trim() }, null, "#s06");
}
function saveGoals(e) {
    e.preventDefault();
    saveUser({ goals: { cal: +$("g-cal").value || 2000, p: +$("g-p").value || 0, c: +$("g-c").value || 0, f: +$("g-f").value || 0 } }, "g-msg");
}
function saveProfile(e) {
    e.preventDefault();
    const name = $("pf-name").value.trim();
    USER.updateProfile({ displayName: name });
    saveUser({ name, weight: +$("pf-weight").value || null }, "pf-msg");
}

// 9.5) إضافة وجبة أكلتيها (بتتحفظ في users/{uid}/meals بنفس شكل تطبيق صحتك في طبقك)
// التقييم بيتحسب بنفس قواعد التطبيق: بروتين قليل، كربو عالي، دهون عالية، ألياف قليلة
function scoreMeal(k, p, c, f, i) {
    const tot = p * 4 + c * 4 + f * 9 || 1, pp = p * 4 / tot * 100, pc = c * 4 / tot * 100, pf = f * 9 / tot * 100;
    let sc = 100;
    if (pp < 12) sc -= 18;
    if (pc > 65) sc -= 15;
    if (pf > 38) sc -= 18;
    if (i / Math.max(1, k / 1000) < 10) sc -= 14;
    return Math.max(10, sc);
}
function addMeal(e) {
    e.preventDefault(); msg("am-msg", "");
    if (!USER) return;
    const k = +$("am-k").value || 0, p = +$("am-p").value || 0, c = +$("am-c").value || 0, f = +$("am-f").value || 0, i = +$("am-i").value || 0;
    const s = scoreMeal(k, p, c, f, i), v = s >= 80 ? "healthy" : s >= 60 ? "moderate" : "unhealthy";
    const form = e.target;
    db.collection("users").doc(USER.uid).collection("meals").add({ n: $("am-name").value.trim(), k, p, c, f, i, s, v, t: Date.now() })
        .then(() => { form.reset(); msg("am-msg", "Meal saved ✓|تم حفظ الوجبة ✓", false); })
        .catch(() => msg("am-msg", "Could not save. Check your connection or security rules.|ما قدرتش أحفظ. اتأكد من النت أو من قواعد الأمان."));
}

// 9.6) مخطط الوجبات (users/{uid}/plan): كل وثيقة = {day: 0..6, slot, name}
function renderPlan() {
    const body = $("plan-body"); if (!body) return;
    body.innerHTML = DAYS.map((d, di) => "<tr><td>" + pick(d) + "</td>" +
        ["breakfast", "lunch", "dinner"].map(s =>
            "<td>" + plan.filter(x => x.day === di && x.slot === s).map(x =>
                `<div>${esc(x.name)} <button type="button" class="btn alt" style="padding:0 .5rem;margin:0" aria-label="Remove" onclick="delPlan('${esc(x.id)}')">×</button></div>`).join("") + "</td>").join("") +
        "</tr>").join("");
}
function addPlan(e) {
    e.preventDefault(); msg("pl-msg", "");
    if (!USER) return;
    const form = e.target;
    db.collection("users").doc(USER.uid).collection("plan").add({ day: +$("pl-day").value, slot: $("pl-slot").value, name: $("pl-name").value.trim(), t: Date.now() })
        .then(() => { $("pl-name").value = ""; msg("pl-msg", "Added ✓|تمت الإضافة ✓", false); })
        .catch(() => msg("pl-msg", "Could not save. Check your connection or security rules.|ما قدرتش أحفظ. اتأكد من النت أو من قواعد الأمان."));
}
function delPlan(id) {
    if (!USER) return;
    db.collection("users").doc(USER.uid).collection("plan").doc(id).delete()
        .catch(() => msg("pl-msg", "Could not delete.|ما قدرتش أحذف."));
}

// 10) التنقل بين الشاشات بالـ hash (#s06)
const publicIds = ["s01", "s02", "s03", "s04"];
const currentId = () => ((location.hash || "#s01").slice(1));
// أي شاشة غير الأربعة العامة محتاجة تسجيل دخول
const needsLogin = id => !publicIds.includes(id);
function route() {
    const id = currentId();
    if (needsLogin(id)) {
        if (!authReady) return;                              // لسه بنتأكد من الدخول
        if (!USER) { location.hash = "#s03"; return; }       // مش مسجل: ارجع للّوجين
    }
    const scr = $(id) || $("s01");
    document.querySelectorAll(".screen").forEach(s => s.classList.remove("show"));
    scr.classList.add("show");
    document.body.classList.toggle("public", publicIds.includes(scr.id));
    document.querySelectorAll(".side a").forEach(a => a.classList.toggle("on", a.getAttribute("href") === "#" + scr.id));
    drawVisibleCharts();
    window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);

// 11) متابعة حالة الدخول
auth.onAuthStateChanged(u => {
    USER = u; authReady = true;
    if (u) { if (!creating) loadUserData(); }
    else { if (unsubMeals) unsubMeals(); unsubMeals = null; if (unsubPlan) unsubPlan(); unsubPlan = null; plan = []; meals = []; profile = {}; goals = { cal: 2000, p: 90, c: 250, f: 65 }; refreshUI(); }
    route();
});
window.addEventListener("DOMContentLoaded", () => { setLang("en"); route(); });