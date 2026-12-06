'use strict';
const KEY = 'aman-v1';
const blank = () => ({
  seq: 100, orders: [], customers: {}, catalog: {}, couriers: [], ledger: [],
  settings: { pct: 20, extra: 5, areas: { 'كفر داود': 20, 'مدينة السادات': 20, 'أم سعاد': 20 } }
});
let db = blank(), storageOk = true;
try { const s = localStorage.getItem(KEY); if (s) db = Object.assign(blank(), JSON.parse(s)); }
catch (e) { storageOk = false; }

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// يقبل الأرقام العربي والإنجليزي
const digits = v => String(v ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.').replace(/[,٬،\s]/g, '');
const num = v => { const n = parseFloat(digits(v)); return Number.isFinite(n) ? n : 0; };
const filled = v => digits(v) !== '' && Number.isFinite(Number(digits(v)));
const r2 = n => Math.round(n * 100) / 100;
const sum = (a, f) => r2(a.reduce((t, x) => t + f(x), 0));
const day = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const TYPES = { shop: 'طلبات مشتريات', merchant: 'شحنة تاجر', errand: 'مشوار أو طرد' };
const STATUS = { pending: 'عندي (لسه ما اتسلمش للمندوب)', out: 'مع المندوب', delivered: 'الفلوس عليه', collected: 'اتحصل', cancelled: 'ملغي' };

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { storageOk = false; toast('تحذير: البيانات ما اتحفظتش على الجهاز'); }
}
let tt;
function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, 3500); }

/* ===== الحسابات ===== */
const goodsSell = o => o.type === 'shop' ? sum(o.items, i => num(i.sell)) : 0;
const goodsBuy = o => o.type === 'shop' ? sum(o.items, i => num(i.buy)) : 0;
const delivery = o => r2(num(o.fee) + o.extras * o.extraFee);
const total = o => r2(goodsSell(o) + delivery(o) + (o.type === 'merchant' ? num(o.amount) : 0));
const companyCut = o => r2(delivery(o) * o.pct / 100);
const courierCut = o => r2(delivery(o) - companyCut(o));
const unpriced = o => o.type === 'shop' && o.items.some(i => !filled(i.buy) || !filled(i.sell));
const done = o => o.status === 'delivered' || o.status === 'collected';
const courier = id => db.couriers.find(c => c.id === id);
const cname = id => courier(id)?.name || '—';
function account(id) {
  const os = db.orders.filter(o => o.courier === id && done(o));
  const led = db.ledger.filter(l => l.courier === id);
  const of = k => sum(led.filter(l => l.kind === k), l => l.amount);
  const float = of('float'), received = of('receive'), paid = of('share');
  const bought = sum(os, goodsBuy), got = sum(os, total);
  return { float, received, paid, bought, got, balance: r2(float + got - bought - received), shareDue: r2(sum(os, courierCut) - paid) };
}
const addLedger = (c, kind, amount, order) => db.ledger.push({ id: Date.now() + Math.random(), t: Date.now(), courier: c, kind, amount: r2(amount), order });

/* ===== التنقل ===== */
const VIEWS = { new: 'أوردر جديد', orders: 'الأوردرات', couriers: 'المناديب', customers: 'العملاء', reports: 'التقارير', settings: 'الإعدادات' };
let osearch = '', view = 'new', draft = newDraft(), filter = 'open', range = { from: day(Date.now()), to: day(Date.now()) }, search = '', armed = '';

function newDraft(type = 'shop') {
  return { type, phone: '', name: '', area: Object.keys(db.settings.areas)[0] || '', address: '', courier: '', note: '',
    items: [item()], fromArea: '', fee: String(Object.values(db.settings.areas)[0] ?? 0), extras: 0, merchant: '', amount: '', from: '', to: '' };
}
// التوصيل = سعر منطقة التسليم، ولو الاستلام من منطقة تانية يتضاف سعرها كمان
function recalcFee() {
  const d = draft, a = db.settings.areas;
  let f = a[d.area] ?? 0;
  if (d.type !== 'shop' && d.fromArea && d.fromArea !== d.area) f += a[d.fromArea] ?? 0;
  d.fee = String(f);
  const el = document.querySelector('#f-fee'); if (el) el.value = d.fee;
}
function item() { return { name: '', qty: '1', place: '', buy: '', sell: '' }; }
function go(v) { view = v; armed = ''; render(); window.scrollTo(0, 0); }

function render() {
  $('#nav').innerHTML = Object.entries(VIEWS).map(([k, v]) => `<button data-act="go" data-v="${k}" class="${view === k ? 'on' : ''}">${v}</button>`).join('');
  $('#dl').innerHTML = Object.keys(db.catalog).map(n => `<option value="${esc(n)}">`).join('');
  $('#app').innerHTML = (storageOk ? '' : '<div class="note warn">المتصفح مانع الحفظ. أي بيانات هتضيع لما تقفل الصفحة.</div>') + screens[view]();
  if (view === 'new') totals();
}

const field = (k, label, extra = '') => `<label>${label}<input id="f-${k}" data-f="${k}" value="${esc(draft[k])}" ${extra}></label>`;
const options = (list, sel) => list.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(sel) ? 'selected' : ''}>${esc(t)}</option>`).join('');

const screens = {
  new() {
    const d = draft;
    const cs = db.couriers.filter(c => c.active || c.id === d.courier);
    const itemRows = d.items.map((it, i) => `<tr>
      <td data-l="الصنف"><input class="nm" list="dl" data-i="${i}" data-k="name" aria-label="الصنف" placeholder="الصنف" value="${esc(it.name)}"></td>
      <td data-l="العدد"><input data-i="${i}" data-k="qty" aria-label="العدد" inputmode="decimal" value="${esc(it.qty)}"></td>
      <td data-l="من فين"><input data-i="${i}" data-k="place" aria-label="من فين" value="${esc(it.place)}"></td>
      <td data-l="سعر الشراء"><input data-i="${i}" data-k="buy" aria-label="سعر الشراء" inputmode="decimal" value="${esc(it.buy)}"></td>
      <td data-l="سعر البيع"><input data-i="${i}" data-k="sell" aria-label="سعر البيع" inputmode="decimal" value="${esc(it.sell)}"></td>
      <td><button class="sm" data-act="delItem" data-v="${i}" aria-label="امسح الصنف">✕</button></td></tr>`).join('');
    const body = {
      shop: `<h2>النوتة</h2><div class="scroll"><table id="items"><tr><th>الصنف</th><th>العدد</th><th>من فين</th><th>سعر الشراء</th><th>سعر البيع</th><th></th></tr>${itemRows}</table></div>
        <div class="row"><button data-act="addItem">+ صنف</button></div>`,
      merchant: `<h2>شحنة تاجر</h2><p>بيانات العميل هي بيانات المستلم.</p><div class="row">${field('merchant', 'اسم التاجر')}${field('amount', 'المبلغ المطلوب تحصيله للتاجر', 'inputmode="decimal"')}</div><div class="row">${field('from', 'استلام من (العنوان)')}<label>منطقة الاستلام<select data-f="fromArea">${options([['', 'نفس منطقة التسليم'], ...Object.keys(db.settings.areas).map(a => [a, a])], d.fromArea)}</select></label></div>`,
      errand: `<h2>مشوار أو طرد</h2><div class="row">${field('from', 'من فين (العنوان)')}<label>منطقة الاستلام<select data-f="fromArea">${options([['', 'نفس منطقة التسليم'], ...Object.keys(db.settings.areas).map(a => [a, a])], d.fromArea)}</select></label>${field('to', 'لفين (العنوان)')}</div>`
    }[d.type];
    return `${d.id ? `<div class="note">بتعدل أوردر رقم ${d.id} <button class="sm" data-act="fresh">سيبه وافتح جديد</button></div>` : ''}
    <div class="row">${Object.entries(TYPES).map(([k, v]) => `<button data-act="type" data-v="${k}" class="${d.type === k ? 'go' : ''}">${v}</button>`).join('')}</div>
    <div class="two"><section class="card">${body}
      <div class="row">${field('fee', 'التوصيل', 'inputmode="decimal"')}
        <button data-act="extra" data-v="1">+ مكان إضافي (${db.settings.extra})</button><button data-act="extra" data-v="-1" aria-label="شيل مكان إضافي">−</button></div>
    </section>
    <section class="card"><h2>العميل</h2>
      ${field('phone', 'رقم التليفون', 'type="tel" dir="ltr" autocomplete="off"')}
      <div id="known"></div>
      ${field('name', 'الاسم')}
      <label>${d.type === 'shop' ? 'المنطقة' : 'منطقة التسليم'}<select data-f="area">${options(Object.keys(db.settings.areas).map(a => [a, a]), d.area)}</select></label>
      ${field('address', 'العنوان')}
      <label>المندوب<select data-f="courier">${options([['', 'لسه (الأوردر يفضل عندي)'], ...cs.map(c => [c.id, c.name])], d.courier)}</select></label>
      
      ${field('note', 'ملاحظات')}
    </section></div>
    <section class="card"><div id="totals"></div>
      <div class="row"><button class="go" data-act="saveOrder" data-v="print">حفظ وطباعة</button><button data-act="saveOrder">حفظ بس</button></div>
    </section>`;
  },

  orders() {
    const open = o => o.status === 'pending' || o.status === 'out' || o.status === 'delivered';
    const q = digits(osearch).toLowerCase();
    const list = db.orders.filter(o => filter === 'all' || (filter === 'open' ? open(o) : o.status === filter)).filter(o => !q || String(o.id) === q || o.phone.includes(q) || o.name.toLowerCase().includes(osearch.trim().toLowerCase()) || cname(o.courier).includes(osearch.trim())).slice().reverse();
    const tabs = [['open', 'المفتوحة'], ['pending', 'عندي'], ['out', 'مع المندوب'], ['delivered', 'الفلوس عليه'], ['collected', 'اتحصل'], ['all', 'الكل']];
    return `<div class="card"><label>دور برقم الأوردر أو اسم أو تليفون العميل أو المندوب<input id="osearch" value="${esc(osearch)}"></label></div>
    <div class="row">${tabs.map(([k, v]) => `<button data-act="filter" data-v="${k}" class="${filter === k ? 'go' : ''}">${v}</button>`).join('')}</div>
    <div class="card scroll">${list.length ? `<table id="orders"><tr><th>رقم</th><th>العميل</th><th>المندوب</th><th>الإجمالي</th><th>الحالة</th><th>الإجراء</th></tr>${list.map(o => `<tr>
      <td data-l="رقم">${o.id}<br><small>${day(o.t)}<br>${TYPES[o.type]}</small></td><td data-l="العميل">${esc(o.name)}<br><small dir="ltr">${esc(o.phone)}</small></td><td data-l="المندوب">${esc(cname(o.courier))}</td>
      <td data-l="الإجمالي">${total(o)}${unpriced(o) ? '<br><small class="warn">فيه سعر ناقص</small>' : ''}</td><td data-l="الحالة" class="${o.status === 'delivered' ? 'warn' : ''}">${STATUS[o.status]}</td>
      <td><div class="row">
        ${o.status === 'pending' ? `<select id="as-${o.id}" aria-label="المندوب">${options([['', 'اختار المندوب'], ...db.couriers.filter(c => c.active).map(c => [c.id, c.name])], '')}</select><button class="sm go" data-act="assign" data-v="${o.id}">سلمته للمندوب</button>` : ''}
        ${o.status === 'pending' || o.status === 'out' ? `<button class="sm" data-act="edit" data-v="${o.id}">تعديل / الأسعار</button>` : ''}
        ${o.status === 'out' ? `<button class="sm go" data-act="delivered" data-v="${o.id}">اتسلم للعميل</button>` : ''}
        ${o.status === 'pending' || o.status === 'out' ? `<button class="sm" data-act="cancel" data-v="${o.id}">${armed === 'c' + o.id ? 'أكد الإلغاء' : 'إلغاء'}</button>` : ''}
        ${o.status === 'delivered' ? `<input id="rc-${o.id}" class="sm" style="width:100px" inputmode="decimal" aria-label="المبلغ المستلم" value="${r2(total(o) - goodsBuy(o))}"><small>الصافي بعد ما ترجعله تمن الشراء ${goodsBuy(o)}</small><button class="sm go" data-act="collect" data-v="${o.id}">استلمت الفلوس</button>` : ''}
        ${done(o) ? `<button class="sm" data-act="undo" data-v="${o.id}">${armed === 'u' + o.id ? 'أكد الرجوع' : 'رجّعه خطوة'}</button>` : ''}
        <button class="sm" data-act="print" data-v="${o.id}">شيك العميل</button><button class="sm" data-act="slip" data-v="${o.id}">ورقة المندوب</button>
      </div></td></tr>`).join('')}</table>` : 'مفيش أوردرات هنا.'}</div>`;
  },

  couriers() {
    const cards = db.couriers.filter(c => { const a = account(c.id); return c.active || a.balance || a.shareDue; }).map(c => {
      const a = account(c.id);
      return `<section class="card"><h2>${esc(c.name)}${c.active ? '' : ' (موقوف)'}</h2>
        <table><tr><td>العهدة اللي أخدها</td><td>${a.float}</td></tr><tr><td>اشترى بضاعة</td><td>− ${a.bought}</td></tr><tr><td>حصّل من الزباين</td><td>+ ${a.got}</td></tr><tr><td>سلمك</td><td>− ${a.received}</td></tr>
        <tr><td class="big">${a.balance < 0 ? 'ليه عندك' : 'المفروض معاه'}</td><td class="big">${Math.abs(a.balance)}</td></tr><tr><td>نصيبه اللي لسه ما اتصرفش</td><td>${a.shareDue}</td></tr></table>
        <div class="row"><label>المبلغ<input id="amt-${c.id}" inputmode="decimal"></label>
          <button data-act="float" data-v="${c.id}">إديته عهدة</button><button class="go" data-act="receive" data-v="${c.id}">استلمت منه</button><button data-act="payOut" data-v="${c.id}">دفعتله باقي ليه</button></div>
        <div class="row"><button data-act="share" data-v="${c.id}">${armed === 's' + c.id ? `أكد صرف ${a.shareDue}` : 'صرفت نصيبه'}</button><button data-act="toggle" data-v="${c.id}">${c.active ? 'إيقاف المندوب' : 'تشغيل'}</button></div></section>`;
    }).join('');
    const names = { float: 'عهدة', receive: 'استلمت', share: 'صرف نصيب' };
    const log = db.ledger.slice(-40).reverse();
    return `<section class="card"><div class="row"><label>اسم مندوب جديد<input id="newCourier"></label><button class="go" data-act="addCourier">ضيف</button></div></section>${cards}
    <section class="card scroll"><h2>آخر حركات الفلوس</h2>${log.length ? `<table>${log.map(l => `<tr><td>${new Date(l.t).toLocaleString('ar-EG')}</td><td>${esc(cname(l.courier))}</td><td>${names[l.kind]}${l.order ? ' أوردر ' + l.order : ''}</td><td dir="ltr">${l.amount}</td><td>${l.order ? '' : `<button class="sm" data-act="delLedger" data-v="${l.id}">${armed === 'l' + l.id ? 'أكد المسح' : 'امسح'}</button>`}</td></tr>`).join('')}</table>` : 'لسه مفيش حركات.'}</section>
    ${db.couriers.filter(c => !c.active).map(c => `<button data-act="toggle" data-v="${c.id}">تشغيل ${esc(c.name)} تاني</button>`).join(' ')}`;
  },

  customers() {
    return `<div class="card"><label>دور بالاسم أو الرقم<input id="search" value="${esc(search)}"></label><div id="custList" class="scroll">${custTable()}</div></div>`;
  },

  reports() {
    const os = db.orders.filter(o => done(o) && day(o.doneAt || o.t) >= range.from && day(o.doneAt || o.t) <= range.to);
    const goods = sum(os, o => goodsSell(o) - goodsBuy(o)), comp = sum(os, companyCut);
    const merch = {};
    db.orders.filter(o => o.type === 'merchant' && done(o) && !o.merchantPaid).forEach(o => { (merch[o.merchant || 'بدون اسم'] ||= []).push(o); });
    const stat = (t, v) => `<div class="card">${t}<div class="big">${v}</div></div>`;
    return `<div class="card"><div class="row"><label>من<input type="date" data-r="from" value="${range.from}"></label><label>إلى<input type="date" data-r="to" value="${range.to}"></label><button data-act="period" data-v="today">النهارده</button><button data-act="period" data-v="month">الشهر ده</button></div></div>
    <div class="stats">${stat('أوردرات اتسلمت', os.length)}${stat('مكسب البضاعة', goods)}${stat('نسبة الشركة من التوصيل', comp)}${stat('إجمالي المكسب', r2(goods + comp))}</div>
    <div class="card scroll"><h2>تقرير المناديب</h2><table><tr><th>المندوب</th><th>أوردرات</th><th>حصّل</th><th>نصيبه</th><th>نسبة الشركة</th><th>المفروض معاه دلوقتي</th></tr>${db.couriers.map(c => { const m = os.filter(o => o.courier === c.id); return `<tr><td>${esc(c.name)}</td><td>${m.length}</td><td>${sum(m, total)}</td><td>${sum(m, courierCut)}</td><td>${sum(m, companyCut)}</td><td>${account(c.id).balance}</td></tr>`; }).join('')}</table></div>
    <div class="card scroll"><h2>مستحقات التجار</h2>${Object.keys(merch).length ? `<table>${Object.entries(merch).map(([m, l]) => l.map(o => `<tr><td>${esc(m)}</td><td>أوردر ${o.id}</td><td>${num(o.amount)}</td><td>${o.status === 'collected' ? `<button class="sm" data-act="merchantPaid" data-v="${o.id}">${armed === 'm' + o.id ? 'أكد الدفع' : 'دفعت للتاجر'}</button>` : 'لسه ما اتحصلش من المندوب'}</td></tr>`).join('')).join('')}</table>` : 'مفيش فلوس مستحقة لتجار.'}</div>`;
  },

  settings() {
    const s = db.settings;
    return `<section class="card"><h2>النسب والأسعار</h2><div class="row"><label>نسبة الشركة من التوصيل %<input data-s="pct" inputmode="decimal" value="${s.pct}"></label><label>المكان الإضافي<input data-s="extra" inputmode="decimal" value="${s.extra}"></label></div>
      ${Object.entries(s.areas).map(([a, f]) => `<div class="row"><label>توصيل ${esc(a)}<input data-area="${esc(a)}" inputmode="decimal" value="${f}"></label><button class="sm" data-act="delArea" data-v="${esc(a)}">امسح</button></div>`).join('')}
      <div class="row"><label>منطقة جديدة<input id="newArea"></label><button data-act="addArea">ضيف</button></div></section>
    <section class="card scroll"><h2>أسعار الأصناف المحفوظة (سعر الواحد)</h2>${Object.keys(db.catalog).length ? `<table><tr><th>الصنف</th><th>من فين</th><th>سعر الشراء</th><th>سعر البيع</th><th></th></tr>${Object.entries(db.catalog).map(([n, c]) => `<tr><td>${esc(n)}</td>${['place', 'buy', 'sell'].map(k => `<td><input data-cat="${esc(n)}" data-k="${k}" aria-label="${k}" value="${esc(c[k])}"></td>`).join('')}<td><button class="sm" data-act="delCat" data-v="${esc(n)}">امسح</button></td></tr>`).join('')}</table>` : 'هتتملي لوحدها مع كل أوردر تحفظه.'}</section>
    <section class="card"><h2>ابدأ من جديد</h2><p>بيمسح الأوردرات وحركات الفلوس والعملاء. بيسيب المناديب والمناطق والأسعار. خد نسخة احتياطية الأول.</p><button data-act="reset">${armed === 'reset' ? 'أكد المسح النهائي' : 'امسح بيانات التجربة'}</button></section>
    <section class="card"><h2>النسخة الاحتياطية</h2><p>البيانات محفوظة على التابلت ده بس. خد نسخة كل يوم وابعتها لنفسك.</p>
      <div class="row"><button class="go" data-act="backup">نزّل نسخة</button><label>استرجاع من ملف (بيمسح الحالي ويحط الملف)<input type="file" id="restore" accept=".json,application/json"></label></div></section>`;
  }
};

function custTable() {
  const q = digits(search);
  const list = Object.entries(db.customers).filter(([p, c]) => !q || p.includes(q) || c.name.includes(search));
  if (!list.length) return '<p>العملاء بيتحفظوا لوحدهم مع أول أوردر.</p>';
  return `<table><tr><th>التليفون</th><th>الاسم</th><th>العنوان</th><th>أوردرات</th><th></th></tr>${list.slice(0, 200).map(([p, c]) => `<tr><td dir="ltr">${esc(p)}</td><td>${esc(c.name)}</td><td>${esc(c.area)} ${esc(c.address)}</td><td>${db.orders.filter(o => o.phone === p && o.status !== 'cancelled').length}</td><td><button class="sm" data-act="orderFor" data-v="${esc(p)}">أوردر جديد</button></td></tr>`).join('')}</table>`;
}

function totals() {
  const d = draft, o = { ...d, extraFee: d.extraFee ?? db.settings.extra, pct: d.pct ?? db.settings.pct, items: d.items.filter(i => i.name) };
  $('#totals').innerHTML = `${d.type === 'shop' ? `<div>البضاعة: ${goodsSell(o)}${unpriced(o) ? ' <span class="warn">(فيه أسعار لسه ناقصة)</span>' : ''}</div>` : ''}
    <div>التوصيل: ${delivery(o)}${d.type !== 'shop' && d.fromArea && d.fromArea !== d.area ? ` (${esc(d.fromArea)} + ${esc(d.area)})` : ''}${d.extras ? ` (منهم ${d.extras} مكان إضافي)` : ''}</div><div class="big">الإجمالي: ${total(o)} ج</div>`;
  const c = db.customers[digits(d.phone)];
  $('#known').innerHTML = c ? `<div class="note"><b>عميل متكرر: ${esc(c.name)}</b><br>طلب ${db.orders.filter(x => x.phone === digits(d.phone) && x.status !== 'cancelled').length} مرة قبل كده</div>` : '';
}
function fillCustomer() {
  const c = db.customers[digits(draft.phone)];
  if (!c) return;
  Object.assign(draft, { name: c.name, address: c.address });
  if (c.area in db.settings.areas) { draft.area = c.area; if (!draft.feeEdited) recalcFee(); }
  ['name', 'address', 'area', 'fee'].forEach(k => { const el = document.querySelector(`[data-f="${k}"]`); if (el) el.value = draft[k]; });
}

function saveOrder(print) {
  const d = draft, phone = digits(d.phone);
  const items = d.type === 'shop' ? d.items.filter(i => i.name.trim()).map(i => ({ ...i, name: i.name.trim() })) : [];
  if (phone.length < 8) return toast('اكتب رقم تليفون العميل');
  if (d.type === 'shop' && !items.length) return toast('اكتب صنف واحد على الأقل');
  const old = db.orders.find(o => o.id === d.id);
  const courierId = d.courier ? Number(d.courier) : '';
  const o = { ...d, phone, items, courier: courierId, id: old ? old.id : ++db.seq, t: old ? old.t : Date.now(), status: courierId ? (old && old.status !== 'pending' ? old.status : 'out') : 'pending',
    extraFee: old ? old.extraFee : db.settings.extra, pct: old ? old.pct : db.settings.pct };
  if (old) db.orders[db.orders.indexOf(old)] = o; else db.orders.push(o);
  db.customers[phone] = { name: d.name, area: d.area, address: d.address };
  items.forEach(i => {
    const prev = db.catalog[i.name] || { place: '', buy: '', sell: '' };
    const q = num(i.qty) > 0 ? num(i.qty) : 1;
    db.catalog[i.name] = { place: i.place || prev.place, buy: filled(i.buy) ? String(r2(num(i.buy) / q)) : prev.buy, sell: filled(i.sell) ? String(r2(num(i.sell) / q)) : prev.sell };
  });
  save();
  draft = newDraft();
  filter = 'open';
  if (print) printOrder(o, false);
  go(print ? 'new' : 'orders');
  toast('اتحفظ أوردر رقم ' + o.id + (courierId ? '' : ' (عندك لحد ما تسلمه لمندوب)'));
}

function printOrder(o, slip) {
  const row = (a, b) => `<tr><td style="text-align:right">${a}</td><td style="text-align:left">${b}</td></tr>`;
  const rows = o.items.map(i => {
    const q = num(i.qty) || 1, label = esc(i.name) + (q !== 1 ? ' × ' + q : '');
    return row(label + (slip && i.place ? `<br><small>من: ${esc(i.place)}</small>` : ''), filled(i.sell) ? num(i.sell) : '......');
  }).join('') + (o.type === 'merchant' ? row('قيمة الشحنة (' + esc(o.merchant) + ')', num(o.amount)) : '') + row('التوصيل', delivery(o));
  $('#print').innerHTML = `<div style="font-size:26px;font-weight:800">أمان</div><div>ثقة • سرعة</div><div dir="ltr"><b>01133212919</b></div><div>المقارق، جنب مطعم البرنس للمشويات</div>
    <p style="text-align:right">${slip ? '<b>ورقة المندوب</b><br>' : ''}أوردر ${o.id} - ${day(o.t)}<br>العميل: ${esc(o.name)}<br>التليفون: ${esc(o.phone)}<br>العنوان: ${esc(o.area)} ${esc(o.address)}<br>${o.courier ? 'المندوب: ' + esc(cname(o.courier)) : ''}
    ${o.fromArea ? '<br>منطقة الاستلام: ' + esc(o.fromArea) : ''}${o.from ? '<br>من: ' + esc(o.from) : ''}${o.to ? '<br>إلى: ' + esc(o.to) : ''}${o.note ? '<br>ملاحظات: ' + esc(o.note) : ''}</p>
    <table style="width:100%;border-collapse:collapse">${rows}</table>
    <p style="font-size:18px"><b>الإجمالي: ${total(o)} ج${unpriced(o) ? ' + الأسعار الناقصة' : ''}</b></p><div>شكراً لتعاملكم مع أمان</div>`;
  window.print();
}

/* ===== الأزرار ===== */
const byId = v => db.orders.find(o => o.id === Number(v));
// أزرار محتاجة ضغطتين للتأكيد
function confirmed(key) { if (armed === key) { armed = ''; return true; } armed = key; render(); return false; }
function amountOf(id) { const v = num($('#amt-' + id).value); if (v <= 0) toast('اكتب المبلغ الأول'); return v > 0 ? v : 0; }
function money(id, kind, sign) { const v = amountOf(id); if (!v) return; addLedger(Number(id), kind, sign * v); save(); render(); toast('اتسجل'); }

const acts = {
  go: v => go(v),
  type: v => { draft.type = v; if (!draft.feeEdited) recalcFee(); render(); },
  addItem: () => { draft.items.push(item()); render(); document.querySelector(`[data-i="${draft.items.length - 1}"][data-k="name"]`).focus(); },
  delItem: v => { draft.items.splice(v, 1); if (!draft.items.length) draft.items.push(item()); render(); },
  extra: v => { draft.extras = Math.max(0, draft.extras + Number(v)); totals(); },
  fresh: () => { draft = newDraft(); render(); },
  saveOrder: v => saveOrder(v === 'print'),
  filter: v => { filter = v; render(); },
  edit: v => { draft = JSON.parse(JSON.stringify(byId(v))); if (!draft.items.length) draft.items = [item()]; draft.feeEdited = true; go('new'); },
  assign: v => { const id = $('#as-' + v).value; if (!id) return toast('اختار المندوب الأول'); const o = byId(v); o.courier = Number(id); o.status = 'out'; save(); render(); toast('الأوردر اتسجل على ' + cname(o.courier)); },
  delivered: v => { const o = byId(v); if (unpriced(o)) return toast('اكتب سعر الشراء وسعر البيع الناقصة الأول'); o.status = 'delivered'; o.doneAt = Date.now(); save(); render(); },
  collect: v => { const o = byId(v); if (o.status !== 'delivered') return; const amt = filled($('#rc-' + v).value) ? num($('#rc-' + v).value) : r2(total(o) - goodsBuy(o)); if (amt < 0) return toast('المبلغ غلط'); o.status = 'collected'; o.received = amt; addLedger(o.courier, 'receive', amt, o.id); save(); render(); },
  undo: v => { if (!confirmed('u' + v)) return; const o = byId(v);
    if (o.status === 'collected') { if (o.merchantPaid) return toast('التاجر اتدفعله خلاص'); o.status = 'delivered'; db.ledger = db.ledger.filter(l => l.order !== o.id); } else { o.status = 'out'; delete o.doneAt; }
    save(); render(); },
  cancel: v => { if (!confirmed('c' + v)) return; byId(v).status = 'cancelled'; save(); render(); },
  print: v => printOrder(byId(v), false),
  slip: v => printOrder(byId(v), true),
  addCourier: () => { const n = $('#newCourier').value.trim(); if (!n) return toast('اكتب اسم المندوب'); const c = { id: Date.now(), name: n, active: true }; db.couriers.push(c); save(); render(); },
  toggle: v => { const c = courier(Number(v)); c.active = !c.active; if (!c.active && Number(draft.courier) === c.id) draft.courier = ''; save(); render(); },
  float: v => money(v, 'float', 1),
  receive: v => money(v, 'receive', 1),
  payOut: v => money(v, 'receive', -1),
  share: v => { const due = account(Number(v)).shareDue; if (due <= 0) return toast('مفيش نصيب مستحق'); if (!confirmed('s' + v)) return; addLedger(Number(v), 'share', due); save(); render(); },
  delLedger: v => { if (!confirmed('l' + v)) return; db.ledger = db.ledger.filter(l => String(l.id) !== v); save(); render(); },
  orderFor: v => { draft = newDraft(); draft.phone = v; go('new'); fillCustomer(); totals(); },
  period: v => { const t = day(Date.now()); range = { from: v === 'month' ? t.slice(0, 8) + '01' : t, to: t }; render(); },
  merchantPaid: v => { if (!confirmed('m' + v)) return; byId(v).merchantPaid = true; save(); render(); },
  addArea: () => { const n = $('#newArea').value.trim(); if (!n) return; db.settings.areas[n] = 0; save(); render(); },
  delArea: v => { delete db.settings.areas[v]; save(); render(); },
  delCat: v => { delete db.catalog[v]; save(); render(); },
  reset: () => { if (!confirmed('reset')) return; db.orders = []; db.ledger = []; db.customers = {}; db.seq = 100; save(); draft = newDraft(); toast('اتمسحت بيانات التجربة'); render(); },
  backup: () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(db)], { type: 'application/json' })); a.download = 'aman-backup-' + day(Date.now()) + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
};

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (b) acts[b.dataset.act](b.dataset.v);
});

document.addEventListener('input', e => {
  const el = e.target, ds = el.dataset;
  if (ds.f) {
    draft[ds.f] = el.value;
    if (ds.f === 'fee') draft.feeEdited = true;
    if ((ds.f === 'area' || ds.f === 'fromArea') && !draft.feeEdited) recalcFee();
    if (ds.f === 'phone') fillCustomer();
    totals();
  } else if (ds.i !== undefined) {
    const it = draft.items[ds.i];
    const unitOf = k => { const c = db.catalog[it.name.trim()]; return c && filled(c[k]) ? r2(num(c[k]) * (num(it.qty) > 0 ? num(it.qty) : 1)) : ''; };
    if (ds.k === 'qty') {
      // لما العدد يتغير، السعر يتضرب في العدد الجديد
      const old = num(it.qty) > 0 ? num(it.qty) : it.pq, n = num(el.value);
      it.qty = el.value;
      if (n > 0) {
        if (old > 0 && old !== n) ['buy', 'sell'].forEach(k => {
          if (filled(it[k])) { it[k] = String(r2(num(it[k]) / old * n)); document.querySelector(`[data-i="${ds.i}"][data-k="${k}"]`).value = it[k]; }
        });
        it.pq = n;
      }
    } else {
      it[ds.k] = el.value;
      // لما تكتب اسم صنف محفوظ سعره ينزل لوحده (على حسب العدد)، ولو غيرت الاسم يتشال
      if (ds.k === 'name') {
        const c = db.catalog[el.value.trim()];
        if (c || it.auto) {
          it.place = c ? c.place : ''; it.buy = c ? String(unitOf('buy')) : ''; it.sell = c ? String(unitOf('sell')) : '';
          ['place', 'buy', 'sell'].forEach(k => { document.querySelector(`[data-i="${ds.i}"][data-k="${k}"]`).value = it[k]; });
          it.auto = !!c;
        }
      } else it.auto = false;
    }
    totals();
  } else if (el.id === 'osearch') { osearch = el.value; render(); const n = $('#osearch'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
  else if (el.id === 'search') { search = el.value; $('#custList').innerHTML = custTable(); }
});

document.addEventListener('change', e => {
  const el = e.target, ds = el.dataset;
  if (ds.s) db.settings[ds.s] = Math.max(0, ds.s === 'pct' ? Math.min(100, num(el.value)) : num(el.value));
  else if (ds.area !== undefined) db.settings.areas[ds.area] = Math.max(0, num(el.value));
  else if (ds.cat !== undefined) db.catalog[ds.cat][ds.k] = ds.k === 'place' ? el.value : digits(el.value);
  else if (ds.r) { if (el.value) range[ds.r] = el.value; return render(); }
  else if (el.id === 'restore' && el.files[0]) {
    el.files[0].text().then(t => {
      const x = JSON.parse(t);
      if (!Array.isArray(x.orders) || !Array.isArray(x.couriers) || !Array.isArray(x.ledger) || !x.settings || !x.customers) throw 0;
      db = Object.assign(blank(), x); save(); draft = newDraft(); render(); toast('البيانات رجعت');
    }).catch(() => toast('الملف ده مش نسخة احتياطية سليمة'));
    return;
  } else return;
  save();
  if (!draft.id && !draft.phone && !draft.items.some(i => i.name)) draft = newDraft();
});

render();
if (navigator.storage?.persist) navigator.storage.persist();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
