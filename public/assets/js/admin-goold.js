(() => {
"use strict";
const view = document.querySelector("#view-applications");
if (!view) return;
const esc = v => String(v).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
view.insertAdjacentHTML("afterbegin", '<div class="visitor-tabs"><button type="button" class="visitor-tab active">Sell Orders</button><button type="button" class="visitor-tab" id="go-visitors">Sell Visitors</button></div><div class="order-cards"></div>');
const cards = view.querySelector(".order-cards");
async function paint() {
  try {
    const r = await fetch("/api/admin/applications", { credentials: "include" });
    if (!r.ok) return;
    const apps = (await r.json()).applications || [];
    const count = {};
    apps.forEach(a => count[a.request_status] = (count[a.request_status] || 0) + 1);
    const names = [...document.querySelector("#application-status").options].filter(o => o.value).map(o => o.value);
    cards.innerHTML = [["", "All", apps.length], ...names.map(n => [n, n, count[n] || 0])]
      .map(([v, label, n]) => `<button type="button" data-card="${esc(v)}">${esc(label)}<strong>${n}</strong></button>`).join("");
  } catch {}
}
view.addEventListener("click", e => {
  if (e.target.closest("#go-visitors")) return document.querySelector('.admin-nav [data-op-view="crm"]')?.click();
  const card = e.target.closest("[data-card]");
  if (!card) return;
  const select = document.querySelector("#application-status");
  select.value = card.dataset.card;
  select.dispatchEvent(new Event("change", { bubbles: true }));
});
new MutationObserver(() => { if (view.classList.contains("active")) paint(); }).observe(view, { attributes: true, attributeFilter: ["class"] });
})();
