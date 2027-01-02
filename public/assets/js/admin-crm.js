// CRM tools adapted from HoverUp: toasts, quick search, pipeline board and WhatsApp.
(() => {
"use strict";
const $ = s => document.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
function toast(message) {
  const t = document.createElement("div");
  t.className = "crm-toast"; t.setAttribute("role", "status"); t.textContent = message;
  document.body.appendChild(t); setTimeout(() => t.remove(), 3500);
}
window.alert = toast;
async function api(path, options) {
  const r = await fetch("/api/admin" + path, { credentials: "include", headers: { "Content-Type": "application/json" }, ...options });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.message || "Request failed.");
  return d;
}
const device = a => [a.device_details?.brand, a.device_details?.model, a.device_details?.storage].filter(Boolean).join(" ");
// Ported from HoverUp shared/templates.ts: fill {{placeholders}} once, as plain text.
const clean = v => String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
const render = (text, data) => text.replace(/\{\{\s*([a-zA-Z]\w*)\s*\}\}/g, (_m, k) => clean(Object.hasOwn(data, k) ? data[k] : ""));
const whatsappDigits = phone => {
  let d = String(phone || "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return d.length === 10 ? "91" + d : d;
};
const templates = {
  "Request received": "Hi {{firstName}}, we received your request {{ref}} to sell your {{device}}. Your best price is ₹{{amount}}, confirmed after inspection.",
  "Arrange pickup": "Hi {{firstName}}, when can we pick up your {{device}}? Please share a convenient time and address.",
  "Follow up": "Hi {{firstName}}, are you still looking to sell your {{device}}? Your request {{ref}} is with SellEx.",
  "Documents": "Hi {{firstName}}, please keep the charger, box and bill for your {{device}} ready, if you have them.",
  "Thank you": "Hi {{firstName}}, thank you for selling your {{device}} to SellEx."
};
let template = Object.keys(templates)[0];
const whatsapp = a => `https://wa.me/${whatsappDigits(a.mobile_number)}?text=${encodeURIComponent(render(templates[template], { firstName: clean(a.full_name).split(" ")[0], device: device(a), ref: a.request_id, amount: Number(a.quoted_price || 0).toLocaleString("en-IN") }))}`;

// Customer 360 and segments, modelled on the HoverUp customer pages.
const day = 864e5;
const segments = {
  "All sellers": () => true,
  "Repeat sellers": c => c.list.length > 1,
  "High value (₹30,000+)": c => c.value >= 30000,
  "Still New after 2 days": c => c.list.some(a => a.request_status === "New" && Date.now() - new Date(a.created_at) > 2 * day),
  "Active in last 30 days": c => Date.now() - c.last <= 30 * day
};
let segment = "All sellers";
function customers(list) {
  const map = new Map();
  list.forEach(a => {
    const key = whatsappDigits(a.mobile_number) || a.email;
    const c = map.get(key) || { name: a.full_name, phone: a.mobile_number, email: a.email, list: [], value: 0, first: Infinity, last: 0 };
    const at = +new Date(a.created_at) || 0;
    c.list.push(a); c.value += Number(a.quoted_price) || 0; c.first = Math.min(c.first, at); c.last = Math.max(c.last, at);
    map.set(key, c);
  });
  return [...map.values()].sort((a, b) => b.last - a.last);
}
const date = t => t ? new Date(t).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
const profile = c => `<article><strong>${esc(c.name)}</strong><span>${esc(c.phone)} · ${esc(c.email)}</span><span>${c.list.length} request(s) · quoted ₹${c.value.toLocaleString("en-IN")} · first ${date(c.first)} · latest ${date(c.last)}</span><details><summary>History</summary>${c.list.map(a => `<p>${date(+new Date(a.created_at))} · ${esc(device(a))} · ₹${esc(a.quoted_price ?? "—")} · ${esc(a.request_status)} <button type="button" data-view-app="${esc(a.id)}">View</button> <a href="${esc(whatsapp(a))}" target="_blank" rel="noopener">WhatsApp</a></p>`).join("")}</details></article>`;
const options = (map, chosen) => Object.keys(map).map(k => `<option ${k === chosen ? "selected" : ""}>${esc(k)}</option>`).join("");

$(".admin-topbar").insertAdjacentHTML("beforeend", '<button type="button" id="crm-search">Search <kbd>Ctrl K</kbd></button><button type="button" id="crm-board">Pipeline</button><button type="button" id="crm-360">Customer 360</button>');
document.body.insertAdjacentHTML("beforeend", '<dialog id="crm-dialog"><div class="crm-head"><h2></h2><button type="button" aria-label="Close">✕</button></div><input placeholder="Name, phone, model or request ID"><div class="crm-filters"><label>WhatsApp message <select id="crm-template"></select></label> <label>Segment <select id="crm-segment"></select></label></div><div class="crm-body"></div></dialog>');
const dialog = $("#crm-dialog"), title = dialog.querySelector("h2"), input = dialog.querySelector("input"), body = dialog.querySelector(".crm-body");
let apps = [], statuses = [], mode = "search";
function open(a) {
  dialog.close();
  $('.admin-nav [data-view="applications"]').click();
  const button = document.createElement("button");
  button.dataset.openApp = a; button.hidden = true; document.body.appendChild(button); button.click(); button.remove();
}
const card = a => `<article draggable="${mode === "board"}" data-id="${esc(a.id)}"><strong>${esc(a.full_name)}</strong><span>${esc(device(a))}</span><span>₹${esc(a.quoted_price ?? "—")} · ${esc(a.mobile_number)}</span><div><button type="button" data-view-app="${esc(a.id)}">View</button> <a href="${esc(whatsapp(a))}" target="_blank" rel="noopener">WhatsApp</a>${mode === "board" ? ` <select aria-label="Status">${statuses.map(s => `<option ${s === a.request_status ? "selected" : ""}>${esc(s)}</option>`).join("")}</select>` : ""}</div></article>`;
function paint() {
  const q = input.value.toLowerCase();
  const found = apps.filter(a => [a.full_name, a.mobile_number, a.email, a.request_id, device(a)].join(" ").toLowerCase().includes(q));
  body.className = "crm-body " + mode;
  $("#crm-template").innerHTML = options(templates, template);
  $("#crm-segment").innerHTML = options(segments, segment);
  $("#crm-segment").parentElement.hidden = mode !== "360";
  if (mode === "360") { body.innerHTML = customers(found).filter(segments[segment]).map(profile).join("") || "<p>No sellers in this segment.</p>"; return; }
  body.innerHTML = mode === "search" ? found.slice(0, 20).map(card).join("") || "<p>No matching applications.</p>"
    : statuses.map(s => { const list = found.filter(a => a.request_status === s); return `<section data-status="${esc(s)}"><h3>${esc(s)} <em>${list.length}</em></h3>${list.map(card).join("")}</section>`; }).join("");
}
async function show(next) {
  mode = next; title.textContent = next === "board" ? "Pipeline" : next === "360" ? "Customer 360" : "Search applications";
  input.value = ""; body.innerHTML = "<p>Loading…</p>";
  if (!dialog.open) dialog.showModal();
  try {
    apps = (await api("/applications")).applications || [];
    statuses = (await api("/statuses")).statuses.filter(s => s.is_active).map(s => s.name);
    paint(); input.focus();
  } catch (e) { body.textContent = e.message; }
}
async function move(id, status) {
  const a = apps.find(x => String(x.id) === id);
  if (!a || a.request_status === status) return;
  try {
    await api(`/applications/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
    a.request_status = status; toast(a.full_name + " moved to " + status);
  } catch (e) { toast(e.message); }
  paint();
}
$("#crm-search").addEventListener("click", () => show("search"));
$("#crm-360").addEventListener("click", () => show("360"));
$("#crm-template").addEventListener("change", e => { template = e.target.value; paint(); });
$("#crm-segment").addEventListener("change", e => { segment = e.target.value; paint(); });
$("#crm-board").addEventListener("click", () => show("board"));
document.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); show("search"); } });
input.addEventListener("input", paint);
dialog.querySelector(".crm-head button").addEventListener("click", () => dialog.close());
body.addEventListener("click", e => { const v = e.target.closest("[data-view-app]"); if (v) open(v.dataset.viewApp); });
body.addEventListener("change", e => move(e.target.closest("article").dataset.id, e.target.value));
body.addEventListener("dragstart", e => e.dataTransfer.setData("text", e.target.closest("article").dataset.id));
body.addEventListener("dragover", e => e.preventDefault());
body.addEventListener("drop", e => { e.preventDefault(); const column = e.target.closest("section"); if (column) move(e.dataTransfer.getData("text"), column.dataset.status); });
})();
