(async () => {
"use strict";
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
let records;
try { records = (await (await fetch("/api/admin/site")).json()).records || []; } catch { return; }
const of = s => records.filter(r => r.section === s);
const main = document.querySelector("main");
if (!main) return;
const box = html => `<section class="section-wrap cms-block">${html}</section>`;
const page = of("pages").find(r => String(r.id) === new URLSearchParams(location.search).get("page"));
if (page) { main.innerHTML = box(`<h1>${esc(page.title)}</h1><p>${esc(page.details)}</p>`); return; }
of("site").reverse().forEach(r => main.insertAdjacentHTML("afterbegin", `<p class="cms-notice"><strong>${esc(r.title)}</strong> ${esc(r.value)}</p>`));
main.insertAdjacentHTML("beforeend",
  of("content").map(r => box(`<h2>${esc(r.value || r.title)}</h2><p>${esc(r.details)}</p>`)).join("") +
  (of("reviews").length ? box("<h2>Customer reviews</h2>" + of("reviews").map(r => `<blockquote><p>${esc(r.details)}</p><strong>${esc(r.title)}</strong> ${esc(r.value)}</blockquote>`).join("")) : "") +
  (of("pages").length ? box(of("pages").map(r => `<a href="index.html?page=${r.id}">${esc(r.title)}</a>`).join(" · ")) : ""));
})();
