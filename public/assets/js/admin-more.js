(() => {
"use strict";
const $ = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
// Sell Orders: date filter and export.
$("#view-applications .visitor-tabs").insertAdjacentHTML("afterend", '<p><label>Date filter <select id="o-range"><option value="">All time</option><option value="1">Last 24 hours</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option></select></label> <button type="button" id="o-export">Export</button></p>');
async function inRange() {
  const r = await fetch("/api/admin/applications", { credentials: "include" }), days = Number($("#o-range").value);
  return ((await r.json()).applications || []).filter(a => !days || Date.now() - new Date(a.created_at) <= days * 864e5);
}
async function filterRows() {
  const ids = new Set((await inRange()).map(a => String(a.id)));
  all("#applications-table [data-open-app]").forEach(b => b.closest("tr").hidden = !ids.has(b.dataset.openApp));
}
$("#o-range").addEventListener("change", filterRows);
new MutationObserver(() => { if ($("#o-range").value) filterRows(); }).observe($("#applications-table"), { childList: true });
$("#o-export").addEventListener("click", async () => {
  const cell = v => '"' + String(v ?? "").replace(/^([=+\-@])/, "'$1").replace(/"/g, '""') + '"';
  const rows = (await inRange()).map(a => [a.request_id, a.created_at, a.full_name, a.email, a.mobile_number, [a.device_details?.brand, a.device_details?.model].join(" "), a.request_status].map(cell).join(","));
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([["ID,Date,Customer,Email,Phone,Device,Status", ...rows].join("\r\n")], { type: "text/csv" }));
  link.download = "sell-orders.csv"; link.click();
});

const get = async (path, body) => {
  const r = await fetch("/api/admin" + path, { credentials: "include", headers: { "Content-Type": "application/json" }, method: body ? "POST" : "GET", body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.message || "Request failed."); return d;
};
// Device picture on a white background, small enough to upload.
async function whitePhoto(file) {
  const img = await createImageBitmap(file);
  for (const size of [600, 450, 320]) {
    const k = Math.min(1, size / Math.max(img.width, img.height)), c = document.createElement("canvas"), x = c.getContext("2d");
    c.width = c.height = size; x.fillStyle = "#fff"; x.fillRect(0, 0, size, size);
    x.drawImage(img, (size - img.width * k) / 2, (size - img.height * k) / 2, img.width * k, img.height * k);
    const data = c.toDataURL("image/jpeg", .8); if (data.length < 90000) return data;
  }
  throw new Error("This picture is too detailed. Choose a smaller one.");
}
const reload = () => $('.admin-nav [data-op-view="catalogue"]').click();
const opened = new Set();
function tidy() {
  const brandName = $("#catalogue-models .catalogue-heading h2")?.textContent;
  all(".catalogue-model-card:not([data-extra])").forEach(card => {
    card.dataset.extra = "1";
    const name = card.querySelector("h3").textContent;
    if (opened.has(name)) card.classList.add("open");
    card.insertAdjacentHTML("beforeend", '<form class="variant-add"><input name="storages" placeholder="New storage, e.g. 256GB" required><input name="price" type="number" min="1" placeholder="Get upto ₹" required><button class="rec-save">Add storage</button></form>');
    card.lastChild.addEventListener("submit", async e => {
      e.preventDefault(); opened.add(name);
      try { await get("/variants", { brand: brandName, name, ...Object.fromEntries(new FormData(e.target)) }); reload(); }
      catch (err) { alert(err.message); }
    });
  });
  const list = $("#catalogue-models");
  if (list && !$("#many")) {
    list.insertAdjacentHTML("beforebegin", '<details id="many"><summary>Add many models to the selected brand</summary><p>One model per line: name | storages | get upto</p><textarea rows="8" placeholder="Pixel 9 | 128GB,256GB | 30000"></textarea><button type="button" class="rec-save">Add all</button></details>');
    $("#many button").addEventListener("click", async () => {
      const brand = $("#catalogue-models .catalogue-heading h2").textContent, failed = [];
      for (const line of $("#many textarea").value.split("\n").filter(l => l.trim())) {
        const [name, storages, price] = line.split("|").map(v => (v || "").trim());
        try { await get("/variants", { brand, name, storages, price }); } catch (err) { failed.push(line); }
      }
      $("#many textarea").value = failed.join("\n");
      alert(failed.length ? failed.length + " lines were not added. They are left in the box." : "All models added.");
      reload();
    });
  }
  const add = $("#catalogue-add-model");
  if (add && !add.dataset.ready) {
    add.dataset.ready = "1";
    const brand = add.querySelector("select");
    const form = add.cloneNode(false); form.id = "catalogue-add-model";
    form.innerHTML = '<label>Brand</label><label>Model name<input name="name" required></label><label>Storage<input name="storage" placeholder="128GB" required></label><label>Get upto price (₹)<input name="price" type="number" min="1" required></label><label>Add image<input name="photo" type="file" accept="image/*" required></label><button class="rec-save">Add model</button>';
    form.dataset.ready = "1"; form.firstChild.appendChild(brand); add.replaceWith(form);
    form.addEventListener("submit", async e => {
      e.preventDefault();
      try {
        const body = Object.fromEntries(new FormData(form)); body.brand = brand.value; body.data = await whitePhoto(form.elements.photo.files[0]); delete body.photo;
        await get("/model-add", body); form.reset(); reload();
      } catch (err) { alert(err.message); }
    });
  }
  all(".catalogue-image-editor:not([data-ready])").forEach(box => {
    box.dataset.ready = "1";
    const id = box.querySelector("[data-save-model-image]").dataset.saveModelImage;
    box.innerHTML = '<label>Add image <input type="file" accept="image/*"></label>';
    box.querySelector("input").addEventListener("change", async e => {
      try { await get("/model-photo", { modelId: id, data: await whitePhoto(e.target.files[0]) }); reload(); }
      catch (err) { alert(err.message); }
    });
  });
  all(".catalogue-model-head:not([data-ready])").forEach(head => {
    head.dataset.ready = "1";
    head.insertAdjacentHTML("beforeend", '<button type="button" class="model-arrow" aria-label="Show model details">▾</button>');
    head.lastChild.addEventListener("click", () => head.parentElement.classList.toggle("open"));
  });
}
new MutationObserver(tidy).observe($(".admin-main"), { childList: true, subtree: true });

// Incomplete applications under Sell Visitors.
document.addEventListener("click", async e => {
  if (!e.target.closest('[data-op-view="crm"]')) return;
  const host = $('.admin-view.active');
  let box = $("#incomplete");
  if (!box) { host.insertAdjacentHTML("beforeend", '<div class="admin-panel" id="incomplete"></div>'); box = $("#incomplete"); }
  try {
    const rows = (await get("/incomplete")).rows;
    box.innerHTML = "<h2>Incomplete applications (" + rows.length + ")</h2>" + rows.map(r => `<details><summary>${esc(r.full_name)} · ${esc(r.mobile_number)} · ${esc(r.email)} · ${r.model ? esc(r.brand + " " + r.model + " " + r.storage) : "Signed in only"}</summary>${r.amount ? `<p>Get upto: <strong>₹${esc(r.amount)}</strong>${r.best === null ? "" : ` · Best price: <strong>₹${esc(r.best)}</strong>`}</p>` : ""}${(r.report || []).map(x => `<p>${esc(x[1])}: <strong>${esc(x[2])}</strong></p>`).join("") || "<p>No answers yet.</p>"}</details>`).join("");
  } catch (err) { box.textContent = err.message; }
});
})();

// City management: customers by city and area, with their full application.
(() => {
  const view = document.querySelector("#view-cities");
  if (!view) return;
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
  [...view.children].forEach(child => child.hidden = true);
  view.insertAdjacentHTML("beforeend", '<div class="admin-panel"><h2>City management</h2><input id="cc-search" placeholder="Search city, area, name or phone"><div id="cc-table" class="table-wrap"></div></div>');
  const table = view.querySelector("#cc-table"), search = view.querySelector("#cc-search");
  let apps = [];
  const paint = () => {
    const q = search.value.toLowerCase();
    const rows = apps.map(a => [a.device_details?.city || "Not recorded", a.device_details?.area || a.device_details?.pincode || "Not recorded", a.full_name, a.mobile_number, a.id])
      .filter(r => r.slice(0, 4).join(" ").toLowerCase().includes(q));
    table.innerHTML = rows.length ? "<table><thead><tr><th>City</th><th>Area</th><th>Customer</th><th>Phone</th><th></th></tr></thead><tbody>" + rows.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td><td>${esc(r[3])}</td><td><button type="button" data-city-open="${esc(r[4])}">View customer details</button></td></tr>`).join("") + "</tbody></table>" : '<div class="empty-state">No applications found.</div>';
  };
  async function load() {
    try {
      const r = await fetch("/api/admin/applications", { credentials: "include" });
      if (!r.ok) throw new Error();
      apps = (await r.json()).applications || []; paint();
    } catch { table.textContent = "Could not load customers."; }
  }
  search.addEventListener("input", paint);
  table.addEventListener("click", e => {
    const id = e.target.closest("[data-city-open]")?.dataset.cityOpen;
    if (!id) return;
    document.querySelector('.admin-nav [data-view="applications"]').click();
    let tries = 0;
    const timer = setInterval(() => {
      const button = document.querySelector(`#applications-table [data-open-app="${CSS.escape(id)}"]`);
      if (button) button.click();
      if (button || ++tries > 30) clearInterval(timer);
    }, 200);
  });
  new MutationObserver(() => { if (view.classList.contains("active")) load(); }).observe(view, { attributes: true, attributeFilter: ["class"] });
})();
