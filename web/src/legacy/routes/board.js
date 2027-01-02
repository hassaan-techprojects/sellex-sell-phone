const { priceFor, validReport } = require("../price");
const router = require("express").Router();
const pool = require("../db");
const { requireStaff, requireAdmin } = require("./admin");

let ready;
const setup = () => ready || (ready = pool.query(`
  CREATE TABLE IF NOT EXISTS sell_leads(id BIGSERIAL PRIMARY KEY, customer_id BIGINT NOT NULL, brand TEXT NOT NULL, model TEXT NOT NULL,
    storage TEXT NOT NULL, amount NUMERIC(12,2), views INT NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'New',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(customer_id,brand,model,storage));
  ALTER TABLE sell_leads ADD COLUMN IF NOT EXISTS report JSONB;
  CREATE TABLE IF NOT EXISTS model_photos(model_id BIGINT PRIMARY KEY, data BYTEA NOT NULL);
  CREATE TABLE IF NOT EXISTS site_records(id BIGSERIAL PRIMARY KEY, section TEXT NOT NULL, title TEXT NOT NULL, value TEXT, details TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
`).catch(e => { ready = null; throw e; }));

// Photos are optional, so older databases must allow them to be empty.
let optional;
router.use("/requests", async (req, res, next) => {
  optional = optional || pool.query("ALTER TABLE sell_requests ALTER COLUMN front_photo_key DROP NOT NULL, ALTER COLUMN back_photo_key DROP NOT NULL")
    .catch(e => console.error("Optional photos:", e.message));
  await optional;
  next();
});

// Model picture: a link saved in the dashboard first, otherwise the Wikipedia article picture.
router.get("/model-image", async (req, res) => {
  const brand = String(req.query.brand || "").slice(0, 60), model = String(req.query.model || "").slice(0, 120);
  const name = model.toLowerCase().startsWith(brand.toLowerCase()) ? model : brand + " " + model;
  try {
    await setup();
    const own = (await pool.query("SELECT value FROM site_records WHERE section='images' AND is_active AND lower(title)=lower($1) LIMIT 1", [name])).rows[0];
    if (own && /^https:\/\//.test(own.value)) return res.redirect(own.value);
    const q = new URLSearchParams({ action: "query", format: "json", generator: "search", gsrsearch: name, gsrlimit: "5", prop: "pageimages", piprop: "thumbnail", pithumbsize: "400" });
    const data = await (await fetch("https://en.wikipedia.org/w/api.php?" + q, { headers: { "User-Agent": "SellEx/1.0" }, signal: AbortSignal.timeout(5000) })).json();
    const plain = v => v.toLowerCase().replace(/[^a-z0-9+]/g, "");
    const page = Object.values(data.query?.pages || {}).find(p => p.thumbnail && plain(p.title) === plain(name));
    if (page && !req.query.draw) { res.set("Cache-Control", "public, max-age=86400"); return res.redirect(page.thumbnail.source); }
  } catch (e) { console.error("Model image:", e.message); }
  // Last resort: a drawing on white, so no model is ever blank.
  const label = name.slice(0, 34).replace(/[&<>"]/g, "");
  res.type("image/svg+xml").send(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 360"><rect width="300" height="360" fill="#fff"/><g stroke="#222" stroke-width="4"><rect x="45" y="35" width="100" height="250" rx="18" fill="#70283d"/><rect x="155" y="35" width="100" height="250" rx="18" fill="#222"/><circle cx="182" cy="66" r="13" fill="#555"/><circle cx="182" cy="100" r="13" fill="#555"/></g><rect x="73" y="43" width="44" height="9" rx="4" fill="#000"/><text x="150" y="325" text-anchor="middle" font-family="sans-serif" font-size="15">${label}</text></svg>`);
});

// Count each price a signed-in customer views, then let the price route answer.
router.get("/public-price", (req, res, next) => {
  const { customerId, adminUserId } = req.session;
  const v = ["brand", "model", "storage"].map(k => String(req.query[k] || "").trim().slice(0, 180));
  if (customerId && !adminUserId && v.every(Boolean)) {
    setup().then(() => pool.query(`INSERT INTO sell_leads(customer_id,brand,model,storage,amount)
      VALUES($1,$2::text,$3::text,$4::text,(SELECT get_upto FROM device_model_prices WHERE brand=$2::text AND model=$3::text AND storage=$4::text LIMIT 1))
      ON CONFLICT(customer_id,brand,model,storage) DO UPDATE SET views=sell_leads.views+1,amount=EXCLUDED.amount,created_at=now()`, [customerId, ...v]))
      .catch(e => console.error("Lead capture:", e.message));
  }
  next();
});

const canSeeVisitors = async (req, res, next) => {
  const r = await pool.query(`SELECT 1 FROM admin_users a WHERE a.id=$1 AND (a.role='ADMIN' OR EXISTS(SELECT 1 FROM admin_user_permissions p
    WHERE p.admin_user_id=a.id AND p.permission_key='visitors_view' AND p.is_allowed))`, [req.session.adminUserId]);
  if (!r.rows[0]) return res.status(403).json({ success: false, message: "You do not have permission to view sell visitors." });
  await setup();
  next();
};

// Sell Visitors combines customers who checked a price with submitted sell applications.
// Lead IDs use an L prefix; application IDs remain numeric so each opens its correct detail screen.
const LEAD_STATUSES = ["New", "Contacting", "Interested", "Not interested", "Converted"];
router.get("/sell-visitors", requireStaff, canSeeVisitors, async (req, res) => {
  const [leads, applications, statusRows] = await Promise.all([
    pool.query(`SELECT 'L'||l.id id,l.created_at,l.status,l.amount,l.views,l.converted_request_id,cr.request_id converted_request,
        c.full_name customer,c.email,c.mobile_number phone,l.brand category,concat_ws(' ',l.brand,l.model,l.storage) product,
        'lead'::text record_type
      FROM sell_leads l JOIN customers c ON c.id=l.customer_id
      LEFT JOIN sell_requests cr ON cr.id=l.converted_request_id
      WHERE l.converted_request_id IS NULL
        AND NOT EXISTS(SELECT 1 FROM sell_requests r WHERE r.customer_id=l.customer_id AND r.device_details->>'model'=l.model)
      ORDER BY l.created_at DESC LIMIT 10000`),
    pool.query(`SELECT r.id::text id,r.created_at,r.request_status status,r.quoted_price amount,
        NULL::int views,NULL::bigint converted_request_id,r.request_id converted_request,
        c.full_name customer,c.email,c.mobile_number phone,
        COALESCE(r.device_details->>'brand','') category,
        concat_ws(' ',r.device_details->>'brand',r.device_details->>'model',r.device_details->>'storage') product,
        'application'::text record_type
      FROM sell_requests r JOIN customers c ON c.id=r.customer_id
      WHERE r.archived_at IS NULL ORDER BY r.created_at DESC LIMIT 10000`),
    pool.query("SELECT name FROM sell_request_statuses ORDER BY sort_order,name")
  ]);
  const visitors = [...leads.rows, ...applications.rows]
    .sort((a,b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0,10000);
  const statusNames = statusRows.rows.map(x => x.name);
  const canonical = (value) => statusNames.find(name => name.toLowerCase().replace(/[\s-]/g,"") === String(value).toLowerCase().replace(/[\s-]/g,"")) || value;
  for (const visitor of visitors) if (visitor.record_type === "lead") visitor.status = canonical(visitor.status === "Contacting" ? "Contacted" : visitor.status);
  const allStatuses = [...statusNames];
  for (const leadStatus of LEAD_STATUSES) {
    const mapped = canonical(leadStatus === "Contacting" ? "Contacted" : leadStatus);
    if (!allStatuses.includes(mapped)) allStatuses.push(mapped);
  }
  const statusCounts = allStatuses.map(status => ({ status, count: visitors.filter(v => v.status === status).length }));
  res.json({ success: true, visitors, statuses: allStatuses, statusCounts, viewsTracked: true });
});

router.patch("/applications/:id/status", (req, res, next) => /^L\d+$/.test(req.params.id) ? next() : next("route"), requireStaff, canSeeVisitors, async (req, res) => {
  const status = String(req.body.status || "").trim();
  const configured = await pool.query("SELECT name FROM sell_request_statuses WHERE name=$1", [status]);
  if ((!LEAD_STATUSES.includes(status) && !configured.rows[0]) || status === "Converted") {
    return res.status(400).json({ success: false, message: "Choose an available status. Use Convert to order to mark a lead as converted." });
  }
  const updated = await pool.query("UPDATE sell_leads SET status=$1 WHERE id=$2 AND converted_request_id IS NULL RETURNING id", [status, req.params.id.slice(1)]);
  if (!updated.rows[0]) return res.status(404).json({ success: false, message: "Visitor lead not found or already converted." });
  res.json({ success: true, status });
});

router.get("/leads/:id", requireStaff, canSeeVisitors, async (req, res) => {
  const id = Number(String(req.params.id).replace(/^L/, ""));
  if (!Number.isInteger(id)) return res.status(404).json({ success: false, message: "Lead not found." });
  const r = await pool.query(`SELECT 'L'||l.id id,l.brand,l.model,l.storage,l.amount,l.views,l.status,l.created_at,l.report,l.converted_request_id,cr.request_id converted_request,
      c.id customer_pk,c.customer_id,c.full_name,c.mobile_number,c.email,c.city,c.created_at customer_since
    FROM sell_leads l JOIN customers c ON c.id=l.customer_id LEFT JOIN sell_requests cr ON cr.id=l.converted_request_id WHERE l.id=$1`, [id]);
  if (!r.rows[0]) return res.status(404).json({ success: false, message: "Lead not found." });
  const configured = await pool.query("SELECT name FROM sell_request_statuses ORDER BY sort_order,name");
  const statuses = [...new Set([...LEAD_STATUSES, ...configured.rows.map(x => x.name)])];
  res.json({ success: true, lead: r.rows[0], statuses });
});

// Turn a lead into a sell request (an order) so it enters the sales stages.
router.post("/leads/:id/convert", requireStaff, canSeeVisitors, async (req, res) => {
  const id = Number(String(req.params.id).replace(/^L/, ""));
  if (!Number.isInteger(id)) return res.status(400).json({ success: false, message: "Lead not found." });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const l = await client.query("SELECT * FROM sell_leads WHERE id=$1 FOR UPDATE", [id]);
    const lead = l.rows[0];
    if (!lead) { await client.query("ROLLBACK"); return res.status(404).json({ success: false, message: "Lead not found." }); }
    if (lead.converted_request_id) { await client.query("ROLLBACK"); return res.status(409).json({ success: false, message: "This lead is already an order." }); }
    const requestId = "SX" + Date.now().toString(36).toUpperCase() + require("crypto").randomBytes(3).toString("hex").toUpperCase();
    const details = { brand: lead.brand, model: lead.model, storage: lead.storage, source: "Converted from lead" };
    const evaluation = { ...(lead.report || {}), convertedFromLead: true };
    const r = await client.query(`INSERT INTO sell_requests(request_id,customer_id,device_details,evaluation_summary,request_status,quoted_price,assigned_to)
      VALUES($1,$2,$3::jsonb,$4::jsonb,'New',$5,$6) RETURNING id,request_id`, [requestId, lead.customer_id, JSON.stringify(details), JSON.stringify(evaluation), lead.amount, req.session.adminUserId]);
    await client.query("INSERT INTO sell_request_status_history(sell_request_id,old_status,new_status,changed_by,reason) VALUES($1,NULL,'New',$2,'Converted from a lead by staff')", [r.rows[0].id, req.session.adminUserId]);
    await client.query("UPDATE sell_leads SET status='Converted',converted_request_id=$1 WHERE id=$2", [r.rows[0].id, id]);
    await client.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'LEAD_CONVERTED','sell_request',$2,$3)", [req.session.adminUserId, String(r.rows[0].id), JSON.stringify({ leadId: id })]);
    await client.query("COMMIT");
    res.status(201).json({ success: true, request: r.rows[0] });
  } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
});

router.post("/draft", async (req, res) => {
  const { customerId, adminUserId } = req.session, b = req.body;
  if (!customerId || adminUserId || !b.brand || !b.model || !b.storage) return res.json({ success: false });
  await setup();
  await pool.query(`INSERT INTO sell_leads(customer_id,brand,model,storage,report,amount) VALUES($1,$2::text,$3::text,$4::text,$5::jsonb,(SELECT get_upto FROM device_model_prices WHERE brand=$2::text AND model=$3::text AND storage=$4::text LIMIT 1))
    ON CONFLICT(customer_id,brand,model,storage) DO UPDATE SET report=EXCLUDED.report,amount=COALESCE(EXCLUDED.amount,sell_leads.amount),created_at=now()`, [customerId, String(b.brand), String(b.model), String(b.storage), JSON.stringify(b.report || []).slice(0, 20000)]);
  res.json({ success: true });
});

// Signed-in customers who have not submitted, with whatever they answered.
router.get("/incomplete", requireStaff, canSeeVisitors, async (req, res) => {
  const r = await pool.query(`SELECT c.full_name,c.email,c.mobile_number,l.brand,l.model,l.storage,l.amount,l.report,l.created_at
    FROM customers c LEFT JOIN sell_leads l ON l.customer_id=c.id
    WHERE NOT EXISTS(SELECT 1 FROM sell_requests r WHERE r.customer_id=c.id AND (l.id IS NULL OR r.device_details->>'model'=l.model))
    ORDER BY l.created_at DESC NULLS LAST LIMIT 500`);
  res.json({ success: true, rows: r.rows.map(x => ({ ...x, best: x.amount && x.report ? priceFor(x.amount, x.report).price : null })) });
});

const rawImage = v => Buffer.from(String(v || "").replace(/^data:image\/jpeg;base64,/, ""), "base64");
async function savePhoto(modelId, data) {
  const bytes = rawImage(data);
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error("Not a picture.");
  await pool.query("INSERT INTO model_photos VALUES($1,$2) ON CONFLICT(model_id) DO UPDATE SET data=EXCLUDED.data", [modelId, bytes]);
  await pool.query("UPDATE device_catalog_models SET image_url=$1 WHERE id=$2", ["/api/admin/model-photo/" + modelId + "?v=" + Date.now(), modelId]);
}
router.get("/model-photo/:id", async (req, res) => {
  await setup();
  const r = await pool.query("SELECT data FROM model_photos WHERE model_id=$1", [Number(req.params.id) || 0]);
  if (!r.rows[0]) return res.sendStatus(404);
  res.type("jpeg").set("Cache-Control", "public, max-age=31536000").send(r.rows[0].data);
});
router.post("/model-photo", requireAdmin, async (req, res) => {
  await setup();
  await savePhoto(Number(req.body.modelId), req.body.data);
  res.json({ success: true });
});
router.post("/model-add", requireAdmin, async (req, res) => {
  await setup();
  const t = k => String(req.body[k] || "").trim().slice(0, 120), price = Number(req.body.price);
  if (!t("brand") || !t("name") || !t("storage") || !(price > 0) || !req.body.data) return res.status(400).json({ success: false, message: "Brand, model, storage, price and picture are all required." });
  const b = (await pool.query("SELECT id FROM device_catalog_brands WHERE name=$1", [t("brand")])).rows[0];
  if (!b) return res.status(404).json({ success: false, message: "Brand not found." });
  if (!/^\d{1,4}(GB|TB)$/i.test(t("storage"))) return res.status(400).json({ success: false, message: "Enter storage like 128GB or 1TB." });
  const m = (await pool.query("INSERT INTO device_catalog_models(brand_id,name,source_name) VALUES($1,$2,'Admin added') ON CONFLICT(brand_id,name) DO UPDATE SET is_active=true RETURNING id", [b.id, t("name")])).rows[0];
  await pool.query("INSERT INTO device_catalog_storages(model_id,storage_label,source_name) VALUES($1,$2,'Admin added') ON CONFLICT(model_id,storage_label) DO UPDATE SET is_active=true", [m.id, t("storage")]);
  await pool.query(`INSERT INTO device_model_prices(brand,model,storage,get_upto,created_by,updated_by) VALUES($1,$2,$3,$4,$5,$5)
    ON CONFLICT(brand,model,storage) DO UPDATE SET get_upto=EXCLUDED.get_upto,updated_by=EXCLUDED.updated_by,is_active=true`, [t("brand"), t("name"), t("storage"), price, req.session.adminUserId]);
  await savePhoto(m.id, req.body.data);
  await publish(t("brand"), t("name"));
  res.json({ success: true });
});

// Saving a price publishes that model, so the website updates at once.
const publish = (brand, model) => pool.query(`UPDATE device_catalog_models m SET is_published=true,is_active=true,updated_at=now()
  FROM device_catalog_brands b WHERE b.id=m.brand_id AND b.name=$1 AND m.name=$2`, [brand, model]);
router.post("/catalogue/prices/bulk", (req, res, next) => {
  res.on("finish", () => {
    if (res.statusCode < 300) for (const i of req.body.items || []) publish(i.brand, i.model).catch(e => console.error("Publish:", e.message));
  });
  next();
});

// Add a model, or more storage options to it, each with its get upto price.
router.post("/variants", requireAdmin, async (req, res) => {
  const brand = String(req.body.brand || "").trim(), name = String(req.body.name || "").trim().slice(0, 120), price = Number(req.body.price);
  const storages = String(req.body.storages || "").split(",").map(s => s.replace(/\s/g, "").toUpperCase()).filter(Boolean);
  if (!name || !(price > 0) || !storages.length || !storages.every(s => /^\d{1,4}(GB|TB)$/.test(s))) return res.status(400).json({ success: false, message: "Enter a model, storage like 128GB or 1TB, and a price." });
  const b = (await pool.query("SELECT id FROM device_catalog_brands WHERE name=$1", [brand])).rows[0];
  if (!b) return res.status(404).json({ success: false, message: "Brand not found." });
  const m = (await pool.query("INSERT INTO device_catalog_models(brand_id,name,source_name) VALUES($1,$2,'Admin added') ON CONFLICT(brand_id,name) DO UPDATE SET is_active=true RETURNING id", [b.id, name])).rows[0];
  for (const storage of storages) {
    await pool.query("INSERT INTO device_catalog_storages(model_id,storage_label,source_name) VALUES($1,$2,'Admin added') ON CONFLICT(model_id,storage_label) DO UPDATE SET is_active=true", [m.id, storage]);
    await pool.query(`INSERT INTO device_model_prices(brand,model,storage,get_upto,created_by,updated_by) VALUES($1,$2,$3,$4,$5,$5)
      ON CONFLICT(brand,model,storage) DO UPDATE SET get_upto=EXCLUDED.get_upto,updated_by=EXCLUDED.updated_by,is_active=true`, [brand, name, storage, price, req.session.adminUserId]);
  }
  await publish(brand, name);
  res.json({ success: true });
});

// Open /api/admin/version on the live site to confirm the new server code is deployed.
router.get("/version", (req, res) => res.json({ version: "header-and-quote-1" }));

router.post("/quote", async (req, res) => {
  const b = req.body;
  if (!req.session.customerId) return res.status(401).json({ success: false, message: "Please sign in to see your best price." });
  if (!validReport(b.report)) return res.status(400).json({ success: false, message: "Please refresh the page and complete the evaluation again." });
  const p = (await pool.query("SELECT get_upto FROM device_model_prices WHERE lower(trim(brand))=lower(trim($1)) AND lower(trim(model))=lower(trim($2)) AND lower(replace(storage,' ',''))=lower(replace($3,' ','')) AND is_active AND get_upto>0 LIMIT 1", [b.brand, b.model, b.storage])).rows[0];
  if (!p) return res.status(404).json({ success: false, message: "No price is set for " + b.model + " " + b.storage + " yet." });
  res.json({ success: true, available: true, price: priceFor(p.get_upto, b.report).price });
});

router.use((err, req, res, next) => {
  console.error("Board:", err.message);
  res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
});
module.exports = router;
