const express = require("express");
const multer = require("multer");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const pool = require("../db");

const router = express.Router();
const BUCKET = "uploads";
const MAX_FILE = 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE, files: 2, fields: 8, fieldSize: 128 * 1024 },
  fileFilter(req, file, cb) {
    const type = String(file.mimetype || "").toLowerCase();
    if (type === "application/pdf" || type.startsWith("image/")) return cb(null, true);
    cb(new Error("Only image files and PDF files are allowed."));
  }
});

const s3 = new S3Client({ forcePathStyle: true });
function storageConfigured() {
  return Boolean(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY && process.env.AWS_ENDPOINT_URL_S3 && process.env.AWS_REGION);
}
function fileExtension(file) {
  const type = String(file.mimetype || "").toLowerCase();
  return ({
    "image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/gif":"gif",
    "image/avif":"avif","image/heic":"heic","image/heif":"heif",
    "image/bmp":"bmp","image/tiff":"tif","application/pdf":"pdf"
  })[type] || "img";
}

function requireCustomer(req, res, next) {
  if (!req.session.customerId || req.session.adminUserId) {
    return res.status(401).json({ success: false, message: "Please sign in with a customer account." });
  }
  next();
}
async function requireStaff(req, res, next) {
  if (!req.session.adminUserId) return res.status(401).json({ success: false, message: "Staff sign-in required." });
  const staff = await pool.query("SELECT role,is_active FROM admin_users WHERE id=$1", [req.session.adminUserId]);
  if (!staff.rows[0] || !staff.rows[0].is_active) {
    return req.session.destroy(() => res.status(401).json({ success: false, message: "This staff account is inactive." }));
  }
  req.session.staffRole = staff.rows[0].role;
  next();
}
async function requireAdmin(req, res, next) {
  if (!req.session.adminUserId) return res.status(401).json({ success: false, message: "Admin sign-in required." });
  const staff = await pool.query("SELECT role,is_active FROM admin_users WHERE id=$1", [req.session.adminUserId]);
  if (!staff.rows[0] || !staff.rows[0].is_active) return req.session.destroy(() => res.status(401).json({ success: false, message: "This staff account is inactive." }));
  if (staff.rows[0].role !== "ADMIN") return res.status(403).json({ success: false, message: "Admin permission required." });
  req.session.staffRole = "ADMIN";
  next();
}
function validFile(file) {
  if (!file || file.size > MAX_FILE) return false;
  const b = file.buffer;
  if (file.mimetype === "application/pdf") return b.subarray(0, 5).toString() === "%PDF-";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return true;
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return true;
  if (b.length >= 12 && b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP") return true;
  if (b.length >= 12 && b.subarray(4, 8).toString() === "ftyp") return true;
  if (b.length >= 2 && b.subarray(0, 2).toString() === "BM") return true;
  if (b.length >= 4 && (b.subarray(0, 4).equals(Buffer.from([0x49,0x49,0x2a,0x00])) || b.subarray(0, 4).equals(Buffer.from([0x4d,0x4d,0x00,0x2a])))) return true;
  if (b.length >= 6 && ["GIF87a","GIF89a"].includes(b.subarray(0,6).toString())) return true;
  return false;
}
function slug(value) {
  return String(value || "file").replace(/[^a-z0-9._-]/gi, "_").slice(0, 80);
}
async function audit(client, actor, action, type, id, details = {}) {
  await client.query(
    "INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,$2,$3,$4,$5)",
    [actor || null, action, type, String(id || ""), JSON.stringify(details)]
  );
}

// Submit the existing evaluation answers with the two required device photos.
router.post("/requests", requireCustomer, (req, res, next) => {
  upload.fields([{ name: "frontPhoto", maxCount: 1 }, { name: "backPhoto", maxCount: 1 }])(req, res, err => {
    if (err) return res.status(400).json({ success: false, message: err.message || "Upload failed." });
    next();
  });
}, async (req, res) => {
  const front = req.files?.frontPhoto?.[0];
  const back = req.files?.backPhoto?.[0];
  if (!front || !back) return res.status(400).json({ success: false, message: "Upload both front and back phone photos." });
  if (!validFile(front) || !validFile(back)) return res.status(400).json({ success: false, message: "Each upload must be a valid image or PDF file." });
  if (!storageConfigured()) return res.status(503).json({ success: false, message: "Phone photo storage is not configured for this deployment yet." });
  let frontKey, backKey;
  const requestId = "SX" + Date.now().toString(36).toUpperCase() + crypto.randomBytes(3).toString("hex").toUpperCase();
  const prefix = "sell-requests/" + req.session.customerId + "/" + requestId;
  try {
    const details = JSON.parse(String(req.body.deviceDetails || "{}"));
    const evaluation = JSON.parse(String(req.body.evaluationSummary || "{}"));
    if (!details.model || !details.storage || !Array.isArray(evaluation.overallAnswers) || !evaluation.physicalAnswers) {
      return res.status(400).json({ success: false, message: "Evaluation details are incomplete. Please review and submit again." });
    }
    for (const [name, file] of [["front", front], ["back", back]]) {
      const key = prefix + "/" + name + "-" + crypto.randomUUID() + "." + fileExtension(file);
      await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: file.buffer, ContentType: file.mimetype, Metadata: { requestid: requestId, side: name } }));
      if (name === "front") frontKey = key; else backKey = key;
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const saved = await client.query(
        `INSERT INTO sell_requests(request_id,customer_id,device_details,evaluation_summary,request_status,front_photo_key,back_photo_key)
         VALUES($1,$2,$3::jsonb,$4::jsonb,'New',$5,$6)
         RETURNING id,request_id,created_at,request_status`,
        [requestId, req.session.customerId, JSON.stringify(details), JSON.stringify(evaluation), frontKey, backKey]
      );
      await client.query(
        "INSERT INTO sell_request_status_history(sell_request_id,old_status,new_status,reason) VALUES($1,NULL,'New','Customer submitted the sell request')",
        [saved.rows[0].id]
      );
      await client.query("COMMIT");
      return res.status(201).json({ success: true, message: "Your sell request has been submitted.", request: saved.rows[0] });
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally { client.release(); }
  } catch (error) {
    for (const key of [frontKey, backKey].filter(Boolean)) {
      try { await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key })); } catch {}
    }
    console.error("Sell request submission:", error.message);
    return res.status(500).json({ success: false, message: "Could not submit your request. Please try again." });
  }
});

router.get("/me", requireStaff, async (req, res) => {
  const r = await pool.query("SELECT id,full_name,email,role FROM admin_users WHERE id=$1 AND is_active=true", [req.session.adminUserId]);
  if (!r.rows[0]) return res.status(401).json({ success: false });
  res.json({ success: true, staff: r.rows[0] });
});

router.get("/overview", requireStaff, async (req, res) => {
  const [totals, statuses, recent, customers] = await Promise.all([
    pool.query(`SELECT
      (SELECT COUNT(*) FROM customers) customers,
      (SELECT COUNT(*) FROM sell_requests WHERE archived_at IS NULL) applications,
      (SELECT COUNT(*) FROM sell_requests WHERE archived_at IS NULL AND request_status='New') new_applications,
      (SELECT COUNT(*) FROM sell_requests WHERE archived_at IS NULL AND request_status='Purchased') purchased,
      (SELECT COUNT(*) FROM sell_requests WHERE archived_at IS NULL AND created_at::date=CURRENT_DATE) today_applications,
      (SELECT COUNT(*) FROM admin_followups WHERE status='PENDING') pending_followups,
      (SELECT COUNT(*) FROM admin_followups WHERE status='PENDING' AND due_at<now()) overdue_followups,
      (SELECT COUNT(*) FROM sell_requests WHERE archived_at IS NULL AND request_status='Interested') interested,
      (SELECT COALESCE(SUM(purchase_price),0) FROM sell_purchases) purchase_spend,
      (SELECT COALESCE(AVG(purchase_price),0) FROM sell_purchases) average_purchase_price,
      (SELECT CASE WHEN COUNT(*)=0 THEN 0 ELSE ROUND(100.0*COUNT(*) FILTER (WHERE request_status='Purchased')/COUNT(*),1) END FROM sell_requests WHERE archived_at IS NULL) conversion_rate`),
    pool.query("SELECT s.name,COUNT(r.id)::int count FROM sell_request_statuses s LEFT JOIN sell_requests r ON r.request_status=s.name AND r.archived_at IS NULL GROUP BY s.id ORDER BY s.sort_order,s.name"),
    pool.query(`SELECT r.id,r.request_id,r.request_status,r.created_at,r.quoted_price,r.device_details,c.full_name,c.mobile_number,c.email FROM sell_requests r JOIN customers c ON c.id=r.customer_id WHERE r.archived_at IS NULL ORDER BY r.created_at DESC LIMIT 8`),
    pool.query("SELECT COUNT(*)::int total,COUNT(*) FILTER (WHERE created_at >= now()-interval '30 days')::int recent FROM customers")
  ]);
  res.json({ success: true, totals: totals.rows[0], statuses: statuses.rows, recent: recent.rows, customerStats: customers.rows[0] });
});

router.get("/applications", requireStaff, async (req, res) => {
  const q = String(req.query.q || "").trim().slice(0,100);
  const status = String(req.query.status || "").trim();
  const archived = req.query.archived === "true";
  const sortOptions = { created_desc:"r.created_at DESC", created_asc:"r.created_at ASC", customer_asc:"c.full_name ASC", status_asc:"r.request_status ASC", price_desc:"r.quoted_price DESC NULLS LAST" };
  const orderBy = sortOptions[String(req.query.sort||"created_desc")] || sortOptions.created_desc;
  const values = [];
  let where = archived ? "r.archived_at IS NOT NULL" : "r.archived_at IS NULL";
  if (q) { values.push("%"+q+"%"); where += ` AND (r.request_id ILIKE $1 OR c.customer_id ILIKE $1 OR c.full_name ILIKE $1 OR c.mobile_number ILIKE $1 OR c.email ILIKE $1 OR r.device_details::text ILIKE $1)`; }
  if (status) { values.push(status); where += ` AND r.request_status=$${values.length}`; }
  const r = await pool.query(`SELECT r.id,r.request_id,r.request_status,r.created_at,r.updated_at,r.quoted_price,r.final_price,r.device_details,c.id customer_pk,c.customer_id,c.full_name,c.mobile_number,c.email,c.city FROM sell_requests r JOIN customers c ON c.id=r.customer_id WHERE ${where} ORDER BY ${orderBy} LIMIT 10000`, values);
  res.json({ success: true, applications: r.rows });
});

router.get("/customers", requireStaff, async (req, res) => {
  const q = String(req.query.q || "").trim().slice(0,100);
  const values = [];
  const sortOptions = { created_desc:"c.created_at DESC", created_asc:"c.created_at ASC", name_asc:"c.full_name ASC", applications_desc:"application_count DESC" };
  const orderBy = sortOptions[String(req.query.sort||"created_desc")] || sortOptions.created_desc;
  let where = "";
  if (q) { values.push("%"+q+"%"); where = "WHERE c.full_name ILIKE $1 OR c.customer_id ILIKE $1 OR c.mobile_number ILIKE $1 OR c.email ILIKE $1"; }
  const r = await pool.query(`SELECT c.id,c.customer_id,c.full_name,c.mobile_number,c.email,c.city,c.phone_verified,c.created_at,(SELECT sr.device_details FROM sell_requests sr WHERE sr.customer_id=c.id ORDER BY sr.created_at DESC LIMIT 1) latest_device_details,COUNT(s.id)::int application_count FROM customers c LEFT JOIN sell_requests s ON s.customer_id=c.id ${where} GROUP BY c.id ORDER BY ${orderBy} LIMIT 1000`, values);
  res.json({ success: true, customers: r.rows });
});

router.get("/applications/:id", requireStaff, async (req, res) => {
  const r = await pool.query(`SELECT r.*,(to_jsonb(c) - 'password_hash') customer FROM sell_requests r JOIN customers c ON c.id=r.customer_id WHERE r.id=$1`, [req.params.id]);
  if (!r.rows[0]) return res.status(404).json({ success: false, message: "Application not found." });
  const item = r.rows[0];
  if ((item.front_photo_key || item.back_photo_key) && !storageConfigured()) return res.status(503).json({ success: false, message: "Private photo storage is not configured for this deployment." });
  const [front, back, history, notes] = await Promise.all([
    item.front_photo_key ? getSignedUrl(s3,new GetObjectCommand({Bucket:BUCKET,Key:item.front_photo_key}),{expiresIn:900}) : null,
    item.back_photo_key ? getSignedUrl(s3,new GetObjectCommand({Bucket:BUCKET,Key:item.back_photo_key}),{expiresIn:900}) : null,
    pool.query("SELECT h.*,a.full_name actor_name FROM sell_request_status_history h LEFT JOIN admin_users a ON a.id=h.changed_by WHERE h.sell_request_id=$1 ORDER BY h.created_at DESC",[item.id]),
    pool.query("SELECT n.*,a.full_name actor_name FROM sell_request_notes n LEFT JOIN admin_users a ON a.id=n.created_by WHERE n.sell_request_id=$1 ORDER BY n.created_at DESC",[item.id])
  ]);
  res.json({ success: true, application: { ...item, photos: { front, back }, history: history.rows, notes: notes.rows } });
});

router.patch("/applications/:id/status", requireStaff, async (req, res) => {
  const status = String(req.body.status || "").trim();
  const reason = String(req.body.reason || "").trim().slice(0,2000);
  const allowed = await pool.query("SELECT name FROM sell_request_statuses WHERE name=$1 AND is_active=true",[status]);
  if (!allowed.rows[0]) return res.status(400).json({ success: false, message: "Select an active status." });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const old = await client.query("SELECT request_status FROM sell_requests WHERE id=$1 AND archived_at IS NULL FOR UPDATE",[req.params.id]);
    if (!old.rows[0]) { await client.query("ROLLBACK"); return res.status(404).json({success:false,message:"Application not found."}); }
    await client.query("UPDATE sell_requests SET request_status=$1,updated_at=now() WHERE id=$2",[status,req.params.id]);
    await client.query("INSERT INTO sell_request_status_history(sell_request_id,old_status,new_status,changed_by,reason) VALUES($1,$2,$3,$4,$5)",[req.params.id,old.rows[0].request_status,status,req.session.adminUserId,reason||null]);
    await audit(client,req.session.adminUserId,"STATUS_CHANGED","sell_request",req.params.id,{from:old.rows[0].request_status,to:status,reason});
    await client.query("COMMIT");
    res.json({success:true,status});
  } catch(e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
});

router.post("/applications/:id/notes", requireStaff, async (req, res) => {
  const note = String(req.body.note || "").trim().slice(0,4000);
  if (!note) return res.status(400).json({success:false,message:"Enter a note."});
  const r = await pool.query("INSERT INTO sell_request_notes(sell_request_id,note,created_by) VALUES($1,$2,$3) RETURNING *",[req.params.id,note,req.session.adminUserId]);
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'NOTE_ADDED','sell_request',$2,$3)",[req.session.adminUserId,String(req.params.id),JSON.stringify({noteId:r.rows[0].id})]);
  res.status(201).json({success:true,note:r.rows[0]});
});

router.get("/statuses", requireStaff, async (req,res) => {
 const r=await pool.query("SELECT * FROM sell_request_statuses ORDER BY sort_order,name");
 res.json({success:true,statuses:r.rows});
});
router.post("/statuses", requireAdmin, async (req,res) => {
 const name=String(req.body.name||"").trim().slice(0,60);
 if(name.length<2) return res.status(400).json({success:false,message:"Enter a status name."});
 try { const r=await pool.query("INSERT INTO sell_request_statuses(name,sort_order) VALUES($1,COALESCE((SELECT MAX(sort_order)+1 FROM sell_request_statuses),1)) RETURNING *",[name]); await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'STATUS_CREATED','status',$2,'{}')",[req.session.adminUserId,name]); res.status(201).json({success:true,status:r.rows[0]}); } catch(e) { if(e.code==="23505") return res.status(409).json({success:false,message:"That status already exists."}); throw e; }
});
router.patch("/statuses/:id", requireAdmin, async (req,res) => {
 const active=Boolean(req.body.is_active);
 const newName=String(req.body.name||"").trim().slice(0,60);
 const client=await pool.connect();
 try {
  await client.query("BEGIN");
  const current=await client.query("SELECT * FROM sell_request_statuses WHERE id=$1 FOR UPDATE",[req.params.id]);
  if(!current.rows[0] || current.rows[0].is_system){await client.query("ROLLBACK");return res.status(404).json({success:false,message:"Status not found or protected."});}
  const oldName=current.rows[0].name;
  if(newName && newName.length<2){await client.query("ROLLBACK");return res.status(400).json({success:false,message:"Status names must contain at least 2 characters."});}
  if(newName && newName!==oldName){
   const duplicate=await client.query("SELECT id FROM sell_request_statuses WHERE name=$1 AND id<>$2",[newName,req.params.id]);
   if(duplicate.rows[0]){await client.query("ROLLBACK");return res.status(409).json({success:false,message:"That status name already exists."});}
   await client.query("UPDATE sell_requests SET request_status=$1,updated_at=now() WHERE request_status=$2",[newName,oldName]);
   await client.query("UPDATE sell_request_status_history SET old_status=$1 WHERE old_status=$2",[newName,oldName]);
   await client.query("UPDATE sell_request_status_history SET new_status=$1 WHERE new_status=$2",[newName,oldName]);
  }
  const updated=await client.query("UPDATE sell_request_statuses SET name=COALESCE(NULLIF($1,''),name),is_active=$2 WHERE id=$3 RETURNING *",[newName,active,req.params.id]);
  await audit(client,req.session.adminUserId,"STATUS_UPDATED","status",req.params.id,{from:oldName,to:updated.rows[0].name,is_active:updated.rows[0].is_active});
  await client.query("COMMIT");
  res.json({success:true,status:updated.rows[0]});
 } catch(e){await client.query("ROLLBACK");throw e;} finally{client.release();}
});

router.post("/analysts", requireAdmin, async (req,res) => {
 const name=String(req.body.fullName||"").trim(), email=String(req.body.email||"").trim().toLowerCase(), password=req.body.password;
 if(name.length<2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof password!=="string" || password.length<12 || password.length>72) return res.status(400).json({success:false,message:"Enter a name, valid email and a password of at least 12 characters."});
 const hash=await bcrypt.hash(password,12);
 try { const r=await pool.query("INSERT INTO admin_users(full_name,email,password_hash,role,created_by) VALUES($1,$2,$3,'ANALYST',$4) RETURNING id,full_name,email,role,is_active,created_at",[name,email,hash,req.session.adminUserId]); await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'ANALYST_CREATED','admin_user',$2,'{}')",[req.session.adminUserId,String(r.rows[0].id)]); res.status(201).json({success:true,analyst:r.rows[0]}); } catch(e) { if(e.code==="23505") return res.status(409).json({success:false,message:"That staff email already exists."}); throw e; }
});
router.get("/analysts", requireAdmin, async (req,res) => { const r=await pool.query("SELECT id,full_name,email,role,is_active,created_at FROM admin_users ORDER BY created_at DESC"); res.json({success:true,analysts:r.rows}); });
router.patch("/analysts/:id", requireAdmin, async (req,res) => {
 const active=Boolean(req.body.is_active);
 if(String(req.params.id)===String(req.session.adminUserId)) return res.status(400).json({success:false,message:"You cannot deactivate your own Admin account."});
 const r=await pool.query("UPDATE admin_users SET is_active=$1,updated_at=now() WHERE id=$2 AND role='ANALYST' RETURNING id,full_name,email,role,is_active",[active,req.params.id]);
 if(!r.rows[0]) return res.status(404).json({success:false,message:"Analyst not found."});
 await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'ANALYST_ACCESS_CHANGED','admin_user',$2,$3)",[req.session.adminUserId,String(req.params.id),JSON.stringify({is_active:active})]);
 res.json({success:true,analyst:r.rows[0]});
});

router.post("/applications/:id/archive", requireAdmin, async (req,res) => {
 const r=await pool.query("UPDATE sell_requests SET archived_at=now(),updated_at=now() WHERE id=$1 AND archived_at IS NULL RETURNING id",[req.params.id]);
 if(!r.rows[0]) return res.status(404).json({success:false,message:"Application not found."});
 await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'APPLICATION_ARCHIVED','sell_request',$2,'{}')",[req.session.adminUserId,String(req.params.id)]);
 res.json({success:true});
});

router.get("/audit", requireAdmin, async (req,res) => {
 const r=await pool.query("SELECT l.*,a.full_name actor_name FROM admin_audit_logs l LEFT JOIN admin_users a ON a.id=l.actor_id ORDER BY l.created_at DESC LIMIT 500");
 res.json({success:true,logs:r.rows});
});

router.get("/prices", requireStaff, async (req,res) => {
 const r=await pool.query("SELECT * FROM device_model_prices ORDER BY brand,model,storage");
 res.json({success:true,prices:r.rows});
});
router.post("/prices", requireAdmin, async (req,res) => {
 const brand=String(req.body.brand||"").trim(),model=String(req.body.model||"").trim(),storage=String(req.body.storage||"").trim(),price=Number(req.body.getUpto);
 if(!brand||!model||!Number.isFinite(price)||price<0) return res.status(400).json({success:false,message:"Enter brand, model and a valid Get Upto amount."});
 const r=await pool.query(`INSERT INTO device_model_prices(brand,model,storage,get_upto,created_by,updated_by) VALUES($1,$2,$3,$4,$5,$5)
 ON CONFLICT(brand,model,storage) DO UPDATE SET get_upto=EXCLUDED.get_upto,is_active=true,updated_by=EXCLUDED.updated_by,updated_at=now() RETURNING *`,[brand,model,storage,price,req.session.adminUserId]);
 await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'BASE_PRICE_UPDATED','device_model_price',$2,$3)",[req.session.adminUserId,String(r.rows[0].id),JSON.stringify({brand,model,storage,getUpto:price})]);
 res.json({success:true,price:r.rows[0]});
});

router.get("/export", requireStaff, async (req,res) => {
 const format=String(req.query.format||"csv").toLowerCase();
 if(!["csv","json","xlsx","pdf"].includes(format)) return res.status(400).json({success:false,message:"Choose CSV, Excel, PDF or JSON."});
 const allowed={
  request_id:"Request ID",request_status:"Status",created_at:"Submitted",
  quoted_price:"Quoted price",final_price:"Final price",customer_id:"Customer ID",
  full_name:"Customer name",mobile_number:"Mobile",email:"Email",city:"City",
  brand:"Brand",model:"Model",storage:"Storage",area:"Area",pincode:"PIN code",
  overall_answers:"Overall answers",physical_answers:"Physical answers",
  functional_issues:"Functional issues",warranty:"Warranty",has_fault:"Fault reported"
 };
 const requested=String(req.query.columns||"").split(",").filter(k=>Object.hasOwn(allowed,k));
 const columns=requested.length?requested:Object.keys(allowed);
 const values=[];let where="r.archived_at IS NULL";
 if(req.query.status){values.push(String(req.query.status).slice(0,60));where+=` AND r.request_status=$${values.length}`;}
 if(req.query.customer_id){values.push(String(req.query.customer_id).slice(0,30));where+=` AND c.customer_id=$${values.length}`;}
 if(req.query.request_id){values.push(String(req.query.request_id).slice(0,80));where+=` AND r.request_id=$${values.length}`;}
 if(req.query.from && /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.from))){values.push(req.query.from);where+=` AND r.created_at >= $${values.length}::date`;}
 if(req.query.to && /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to))){values.push(req.query.to);where+=` AND r.created_at < ($${values.length}::date + interval '1 day')`;}
 const result=await pool.query(`SELECT r.request_id,r.request_status,r.created_at,r.quoted_price,r.final_price,c.customer_id,c.full_name,c.mobile_number,c.email,c.city,r.device_details,r.evaluation_summary FROM sell_requests r JOIN customers c ON c.id=r.customer_id WHERE ${where} ORDER BY r.created_at DESC LIMIT 10000`,values);
 const rows=result.rows.map(x=>{const d=x.device_details||{},e=x.evaluation_summary||{};return {request_id:x.request_id,request_status:x.request_status,created_at:x.created_at,quoted_price:x.quoted_price,final_price:x.final_price,customer_id:x.customer_id,full_name:x.full_name,mobile_number:x.mobile_number,email:x.email,city:x.city??null,brand:d.brand??null,model:d.model??null,storage:d.storage??null,area:d.area??null,pincode:d.pincode??null,overall_answers:e.overallAnswers??e.overallQuestions??null,physical_answers:e.physicalAnswers??e.physicalGroups??null,functional_issues:e.functionalIssues??null,warranty:e.warranty??null,has_fault:e.hasFault===undefined?null:Boolean(e.hasFault)};});
 if(format==="json") return res.json({success:true,columns,rows:rows.map(row=>Object.fromEntries(columns.map(k=>[k,row[k]])))});
 if(format==="csv"){
  const cell=v=>'"'+String(typeof v==="object"&&v!==null?JSON.stringify(v):v??"").replace(/"/g,'""')+'"';
  res.setHeader("Content-Type","text/csv; charset=utf-8");res.setHeader("Content-Disposition",'attachment; filename="sellex-applications.csv"');
  return res.send([columns.map(k=>allowed[k]).join(","),...rows.map(row=>columns.map(k=>cell(row[k])).join(","))].join("\r\n"));
 }
 if(format==="xlsx"){
  const ExcelJS=require("exceljs");const book=new ExcelJS.Workbook();const sheet=book.addWorksheet("Sell Applications");
  sheet.columns=columns.map(k=>({header:allowed[k],key:k,width:Math.min(38,Math.max(14,allowed[k].length+5))}));
  rows.forEach(row=>sheet.addRow(Object.fromEntries(columns.map(k=>[k,row[k]===null||row[k]===undefined?"NULL":typeof row[k]==="object"?JSON.stringify(row[k]):row[k]]))));
  sheet.getRow(1).font={bold:true};sheet.views=[{state:"frozen",ySplit:1}];
  const buffer=await book.xlsx.writeBuffer();res.setHeader("Content-Type","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");res.setHeader("Content-Disposition",'attachment; filename="sellex-applications.xlsx"');return res.send(Buffer.from(buffer));
 }
 const PDFDocument=require("pdfkit");const doc=new PDFDocument({margin:42,size:"A4"});res.setHeader("Content-Type","application/pdf");res.setHeader("Content-Disposition",'attachment; filename="sellex-applications.pdf"');doc.pipe(res);
 doc.fontSize(18).text("SellEx — Sell Applications Report");doc.moveDown(.3).fontSize(8).fillColor("#666").text("Generated "+new Date().toLocaleString("en-IN")+" · "+rows.length+" applications");doc.moveDown().fillColor("#171717");
 for(const row of rows){const line=columns.map(k=>allowed[k]+": "+String(row[k]===null||row[k]===undefined?"NULL":typeof row[k]==="object"?JSON.stringify(row[k]):row[k])).join("  |  ");doc.fontSize(8).text(line,{width:510});doc.moveDown(.4);if(doc.y>745){doc.addPage();}}
 doc.end();
});

router.get("/customers/:id", requireStaff, async (req,res) => {
 const c=await pool.query("SELECT id,customer_id,full_name,mobile_number,email,city,phone_verified,created_at,updated_at FROM customers WHERE id=$1",[req.params.id]);
 if(!c.rows[0]) return res.status(404).json({success:false,message:"Customer not found."});
 const r=await pool.query("SELECT id,request_id,request_status,created_at,updated_at,quoted_price,final_price,device_details,evaluation_summary FROM sell_requests WHERE customer_id=$1 ORDER BY created_at DESC",[req.params.id]);
 res.json({success:true,customer:c.rows[0],applications:r.rows});
});


function requireFeaturePermission(permissionKey) {
  return async (req,res,next) => {
    try {
      if (!req.session.adminUserId) return res.status(401).json({success:false,message:"Staff sign-in required."});
      const staff=await pool.query("SELECT role,is_active FROM admin_users WHERE id=$1",[req.session.adminUserId]);
      if(!staff.rows[0] || !staff.rows[0].is_active) return res.status(401).json({success:false,message:"Staff account inactive."});
      if(staff.rows[0].role==="ADMIN") return next();
      const permission=await pool.query("SELECT is_allowed FROM admin_user_permissions WHERE admin_user_id=$1 AND permission_key=$2",[req.session.adminUserId,permissionKey]);
      if(!permission.rows[0]?.is_allowed) return res.status(403).json({success:false,message:"You do not have permission for this section."});
      next();
    } catch(e) { next(e); }
  };
}

// Phone catalogue is the single source for admin pricing and the customer valuation flow.


router.get("/public-catalogue", async (req,res) => {
  const brand=String(req.query.brand||"").trim().slice(0,100);
  if(!brand)return res.status(400).json({success:false,message:"Choose a phone brand."});
  const result=await pool.query(`SELECT m.id,m.name,m.image_url,m.series,
      COALESCE(json_agg(s.storage_label ORDER BY CASE WHEN RIGHT(s.storage_label,2)='TB' THEN LEFT(s.storage_label,LENGTH(s.storage_label)-2)::int*1024 ELSE LEFT(s.storage_label,LENGTH(s.storage_label)-2)::int END) FILTER(WHERE s.id IS NOT NULL),'[]'::json) AS storages
    FROM device_catalog_brands b
    JOIN device_catalog_models m ON m.brand_id=b.id AND m.is_active=true
    LEFT JOIN device_catalog_storages s ON s.model_id=m.id AND s.is_active=true
    WHERE b.name=$1 AND b.is_active=true
    GROUP BY m.id,m.name,m.image_url,m.series
    ORDER BY m.name`,[brand]);
  res.json({success:true,brand,models:result.rows});
});

router.get("/public-price", async (req,res) => {
  const brand=String(req.query.brand||"").trim().slice(0,100),model=String(req.query.model||"").trim().slice(0,180),storage=String(req.query.storage||"").trim().slice(0,60);
  if(!brand||!model||!storage)return res.status(400).json({success:false,message:"Brand, model and storage are required."});
  const r=await pool.query(`SELECT p.get_upto,p.updated_at FROM device_model_prices p
    JOIN device_catalog_brands b ON b.name=p.brand AND b.is_active=true
    JOIN device_catalog_models m ON m.brand_id=b.id AND m.name=p.model AND m.is_active=true
    JOIN device_catalog_storages s ON s.model_id=m.id AND s.storage_label=p.storage AND s.is_active=true
    WHERE p.brand=$1 AND p.model=$2 AND p.storage=$3 AND p.is_active=true`,[brand,model,storage]);
  if(!r.rows[0])return res.json({success:true,price:null,available:false});
  res.json({success:true,price:r.rows[0].get_upto,updatedAt:r.rows[0].updated_at,available:true});
});


router.get("/catalogue/sync-status", requireAdmin, async (req,res) => {
  const usage=await pool.query("SELECT request_count FROM device_catalog_api_usage WHERE usage_date=date_trunc('month',CURRENT_DATE)::date");
  const logs=await pool.query("SELECT brand,status,imported_models,imported_storages,message,created_at FROM device_catalog_sync_logs ORDER BY created_at DESC LIMIT 30");
  res.json({success:true,configured:Boolean(process.env.DEVICE_CATALOG_API_KEY),requestsUsed:Number(usage.rows[0]?.request_count||0),monthlyLimit:14,logs:logs.rows});
});
router.post("/catalogue/sync", requireAdmin, async (req,res) => {
  const apiKey=process.env.DEVICE_CATALOG_API_KEY;
  if(!apiKey)return res.status(503).json({success:false,message:"Phone catalogue API is not connected. Add DEVICE_CATALOG_API_KEY in the existing Vercel project's Production and Preview environment variables."});
  const brands=await pool.query("SELECT name FROM device_catalog_brands WHERE is_active=true ORDER BY name");
  const summary={syncedBrands:0,models:0,storages:0,emptyBrands:[],errors:[],requestsUsed:0,monthlyLimit:14};
  for(const brandRow of brands.rows){
    const brand=brandRow.name;
    const quota=await pool.query(`INSERT INTO device_catalog_api_usage(usage_date,request_count) VALUES(date_trunc('month',CURRENT_DATE)::date,1)
      ON CONFLICT(usage_date) DO UPDATE SET request_count=device_catalog_api_usage.request_count+1,updated_at=now()
      WHERE device_catalog_api_usage.request_count<14 RETURNING request_count`);
    if(!quota.rows[0]){summary.errors.push({brand,message:"SellEx's monthly catalogue sync limit has been reached. Try again next month."});break;}
    summary.requestsUsed=Number(quota.rows[0].request_count);
    try{
      const url="https://gsmarenaparser.p.rapidapi.com/api/values/clean/catalog?manufacturer="+encodeURIComponent(brand);
      const response=await fetch(url,{headers:{"x-rapidapi-key":apiKey,"x-rapidapi-host":"gsmarenaparser.p.rapidapi.com","accept":"application/json"}});
      if(!response.ok)throw new Error("Catalogue provider returned HTTP "+response.status);
      const payload=await response.json();
      const items=Array.isArray(payload)?payload:[];
      let modelCount=0,storageCount=0;
      for(const item of items){
        const manufacturer=String(item.manufacturer||"").trim();
        const modelName=String(item.model||"").trim();
        if(!modelName||manufacturer.toLowerCase()!==brand.toLowerCase())continue;
        const yearMatch=String(item.announce_date||"").match(/\b(19|20)\d{2}\b/);
        const modelResult=await pool.query(`INSERT INTO device_catalog_models(brand_id,name,image_url,series,external_id,source_name,source_updated_at,is_active)
          SELECT id,$2,$3,$4,$5,'Device Specs API / GSMArena global catalogue',now(),false FROM device_catalog_brands WHERE name=$1
          ON CONFLICT(brand_id,name) DO UPDATE SET image_url=COALESCE(EXCLUDED.image_url,device_catalog_models.image_url),
          external_id=COALESCE(EXCLUDED.external_id,device_catalog_models.external_id),source_name=EXCLUDED.source_name,
          source_updated_at=now(),updated_at=now() RETURNING id`,
          [brand,modelName,String(item.image_url||"").trim()||null,yearMatch?yearMatch[0]:null,String(item.id||"")||null]);
        if(!modelResult.rows[0])continue;
        modelCount++;
        const storageValues=Array.isArray(item.storage_gb)?item.storage_gb:[];
        for(const raw of storageValues){
          const gb=Number(raw);if(!Number.isFinite(gb)||gb<=0)continue;
          const label=gb>=1024?(gb%1024===0?(gb/1024)+"TB":gb+"GB"):gb+"GB";
          const storageResult=await pool.query(`INSERT INTO device_catalog_storages(model_id,storage_label,source_name,source_updated_at,is_active)
            VALUES($1,$2,'Device Specs API / GSMArena global catalogue',now(),false)
            ON CONFLICT(model_id,storage_label) DO UPDATE SET source_name=EXCLUDED.source_name,source_updated_at=now()
            RETURNING id`,[modelResult.rows[0].id,label]);
          if(storageResult.rows[0])storageCount++;
        }
      }
      const status=items.length?"SUCCESS":"EMPTY";
      await pool.query("INSERT INTO device_catalog_sync_logs(brand,status,imported_models,imported_storages,message) VALUES($1,$2,$3,$4,$5)",[brand,status,modelCount,storageCount,items.length?null:"No matching devices returned by provider."]);
      if(!items.length)summary.emptyBrands.push(brand);
      else summary.syncedBrands++;
      summary.models+=modelCount;summary.storages+=storageCount;
    }catch(error){
      const message=String(error.message||"Catalogue sync failed").slice(0,500);
      await pool.query("INSERT INTO device_catalog_sync_logs(brand,status,message) VALUES($1,'FAILED',$2)",[brand,message]);
      summary.errors.push({brand,message});
      if(message.includes("HTTP 401")||message.includes("HTTP 429"))break;
    }
  }
  res.json({success:true,summary});
});

router.get("/catalogue", requireStaff, async (req,res) => {
  const r=await pool.query(`
    SELECT b.id brand_id,b.name brand,b.image_url brand_image,b.is_active brand_active,b.source_name brand_source,
      m.id model_id,m.name model,m.image_url model_image,m.series,m.is_active model_active,m.source_name model_source,
      s.id storage_id,s.storage_label storage,s.is_active storage_active,s.source_name storage_source,
      p.id price_id,p.get_upto,p.is_active price_active,p.updated_at price_updated_at,p.change_note
    FROM device_catalog_brands b
    LEFT JOIN device_catalog_models m ON m.brand_id=b.id
    LEFT JOIN device_catalog_storages s ON s.model_id=m.id
    LEFT JOIN device_model_prices p ON p.brand= b.name AND p.model=m.name AND p.storage=COALESCE(s.storage_label,'')
    ORDER BY b.name,m.name,CASE WHEN RIGHT(s.storage_label,2)='TB' THEN LEFT(s.storage_label,LENGTH(s.storage_label)-2)::int*1024 ELSE LEFT(s.storage_label,LENGTH(s.storage_label)-2)::int END
  `);
  res.json({success:true,items:r.rows});
});
router.post("/catalogue/models", requireFeaturePermission("catalogue_manage"), async (req,res) => {
  const brand=String(req.body.brand||"").trim(),name=String(req.body.name||"").trim(),image=String(req.body.imageUrl||"").trim(),series=String(req.body.series||"").trim();
  if(!brand||!name) return res.status(400).json({success:false,message:"Choose a brand and enter a model name."});
  const b=await pool.query("SELECT id FROM device_catalog_brands WHERE name=$1",[brand]);
  if(!b.rows[0]) return res.status(404).json({success:false,message:"Brand not found in the catalogue."});
  try {
    const r=await pool.query("INSERT INTO device_catalog_models(brand_id,name,image_url,series,source_name) VALUES($1,$2,$3,$4,'Admin added') ON CONFLICT(brand_id,name) DO UPDATE SET image_url=EXCLUDED.image_url,series=EXCLUDED.series,is_active=true,updated_at=now() RETURNING *",[b.rows[0].id,name,image||null,series||null]);
    await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'CATALOGUE_MODEL_SAVED','device_model',$2,$3)",[req.session.adminUserId,String(r.rows[0].id),JSON.stringify({brand,name})]);
    res.status(201).json({success:true,model:r.rows[0]});
  } catch(e){if(e.code==="23505")return res.status(409).json({success:false,message:"This model already exists."});throw e;}
});
router.post("/catalogue/storages", requireFeaturePermission("catalogue_manage"), async (req,res) => {
  const modelId=Number(req.body.modelId),storage=String(req.body.storage||"").trim();
  if(!Number.isInteger(modelId)||modelId<1||!storage)return res.status(400).json({success:false,message:"Choose a model and enter a storage variant."});
  const r=await pool.query("INSERT INTO device_catalog_storages(model_id,storage_label,source_name) VALUES($1,$2,'Admin added') ON CONFLICT(model_id,storage_label) DO UPDATE SET is_active=true RETURNING *",[modelId,storage]);
  res.status(201).json({success:true,storage:r.rows[0]});
});
router.patch("/catalogue/visibility", requireFeaturePermission("catalogue_manage"), async (req,res) => {
  const type=String(req.body.type||""),id=Number(req.body.id),active=Boolean(req.body.isActive);
  const tables={brand:"device_catalog_brands",model:"device_catalog_models",storage:"device_catalog_storages"};
  if(!tables[type]||!Number.isInteger(id)||id<1)return res.status(400).json({success:false,message:"Invalid catalogue item."});
  const r=await pool.query("UPDATE "+tables[type]+" SET is_active=$1"+(type==="brand"||type==="model"?" ,updated_at=now()":"")+" WHERE id=$2 RETURNING id,is_active",[active,id]);
  if(!r.rows[0])return res.status(404).json({success:false,message:"Catalogue item not found."});
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'CATALOGUE_VISIBILITY_CHANGED',$2,$3,$4)",[req.session.adminUserId,type,String(id),JSON.stringify({is_active:active})]);
  res.json({success:true,item:r.rows[0]});
});
router.post("/catalogue/prices/bulk", requireFeaturePermission("catalogue_pricing"), async (req,res) => {
  const items=Array.isArray(req.body.items)?req.body.items:[];
  const note=String(req.body.note||"").trim().slice(0,500);
  if(!items.length||items.length>1000)return res.status(400).json({success:false,message:"Select between 1 and 1000 model/storage variants."});
  const client=await pool.connect();let saved=0;
  try{
    await client.query("BEGIN");
    for(const item of items){
      const brand=String(item.brand||"").trim(),model=String(item.model||"").trim(),storage=String(item.storage||"").trim(),price=Number(item.getUpto);
      if(!brand||!model||!Number.isFinite(price)||price<0)throw new Error("Every selected variant needs a valid non-negative price.");
      const result=await client.query(`INSERT INTO device_model_prices(brand,model,storage,get_upto,created_by,updated_by,change_note)
        VALUES($1,$2,$3,$4,$5,$5,$6)
        ON CONFLICT(brand,model,storage) DO UPDATE SET get_upto=EXCLUDED.get_upto,is_active=true,updated_by=EXCLUDED.updated_by,updated_at=now(),change_note=EXCLUDED.change_note
        RETURNING id`,[brand,model,storage,price,req.session.adminUserId,note||null]);
      await audit(client,req.session.adminUserId,"BASE_PRICE_UPDATED","device_model_price",result.rows[0].id,{brand,model,storage,getUpto:price,note});
      saved++;
    }
    await client.query("COMMIT");res.json({success:true,saved});
  }catch(e){await client.query("ROLLBACK");res.status(400).json({success:false,message:e.message||"Could not save prices."});}finally{client.release();}
});

router.get("/followups", requireFeaturePermission("followups_view"), async (req,res) => {
  const status=String(req.query.status||"").toUpperCase();
  const values=[];let where="1=1";
  if(["PENDING","COMPLETED","CANCELLED"].includes(status)){values.push(status);where+=" AND f.status=$1";}
  const r=await pool.query(`SELECT f.*,r.request_id,r.request_status,c.customer_id,c.full_name,c.mobile_number,c.email,c.city,
    r.device_details FROM admin_followups f JOIN sell_requests r ON r.id=f.sell_request_id
    JOIN customers c ON c.id=f.customer_id WHERE ${where} ORDER BY f.due_at ASC LIMIT 2000`,values);
  res.json({success:true,followups:r.rows});
});
router.post("/followups", requireFeaturePermission("followups_manage"), async (req,res) => {
  const requestId=Number(req.body.sellRequestId),dueAt=new Date(req.body.dueAt),priority=String(req.body.priority||"MEDIUM").toUpperCase(),note=String(req.body.note||"").trim().slice(0,3000);
  if(!Number.isInteger(requestId)||!Number.isFinite(dueAt.getTime())||!["LOW","MEDIUM","HIGH"].includes(priority))return res.status(400).json({success:false,message:"Choose an application and a valid follow-up date/time."});
  const request=await pool.query("SELECT id,customer_id FROM sell_requests WHERE id=$1",[requestId]);
  if(!request.rows[0])return res.status(404).json({success:false,message:"Application not found."});
  const r=await pool.query("INSERT INTO admin_followups(sell_request_id,customer_id,due_at,priority,note,created_by) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",[requestId,request.rows[0].customer_id,dueAt,priority,note||null,req.session.adminUserId]);
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'FOLLOWUP_CREATED','followup',$2,$3)",[req.session.adminUserId,String(r.rows[0].id),JSON.stringify({sellRequestId:requestId,dueAt,priority})]);
  res.status(201).json({success:true,followup:r.rows[0]});
});
router.patch("/followups/:id", requireFeaturePermission("followups_manage"), async (req,res) => {
  const status=String(req.body.status||"").toUpperCase();
  if(!["PENDING","COMPLETED","CANCELLED"].includes(status))return res.status(400).json({success:false,message:"Invalid follow-up status."});
  const r=await pool.query("UPDATE admin_followups SET status=$1,completed_by=CASE WHEN $1='COMPLETED' THEN $2 ELSE completed_by END,completed_at=CASE WHEN $1='COMPLETED' THEN now() ELSE NULL END,updated_at=now() WHERE id=$3 RETURNING *",[status,req.session.adminUserId,req.params.id]);
  if(!r.rows[0])return res.status(404).json({success:false,message:"Follow-up not found."});
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'FOLLOWUP_UPDATED','followup',$2,$3)",[req.session.adminUserId,String(req.params.id),JSON.stringify({status})]);
  res.json({success:true,followup:r.rows[0]});
});

router.get("/purchases", requireFeaturePermission("purchases_view"), async (req,res) => {
  const r=await pool.query(`SELECT p.*,c.customer_id,c.full_name,c.mobile_number,i.inventory_status,i.repair_cost,i.other_cost,i.resale_price,i.sold_at
    FROM sell_purchases p LEFT JOIN customers c ON c.id=p.customer_id LEFT JOIN sell_inventory i ON i.purchase_id=p.id
    ORDER BY p.purchased_at DESC LIMIT 2000`);
  res.json({success:true,purchases:r.rows});
});
router.post("/purchases", requireFeaturePermission("purchases_manage"), async (req,res) => {
  const sellRequestId=Number(req.body.sellRequestId),purchasePrice=Number(req.body.purchasePrice),paymentStatus=String(req.body.paymentStatus||"PENDING").toUpperCase();
  if(!Number.isInteger(sellRequestId)||!Number.isFinite(purchasePrice)||purchasePrice<0||!["PENDING","PAID","PARTIAL","REFUNDED"].includes(paymentStatus))return res.status(400).json({success:false,message:"Choose an application and enter a valid purchase price."});
  const client=await pool.connect();
  try{
    await client.query("BEGIN");
    const reqRow=await client.query("SELECT r.id,r.request_id,r.customer_id,r.device_details,r.request_status FROM sell_requests r WHERE r.id=$1 FOR UPDATE",[sellRequestId]);
    if(!reqRow.rows[0]){await client.query("ROLLBACK");return res.status(404).json({success:false,message:"Sell application not found."});}
    const d=reqRow.rows[0].device_details||{};
    const identifierLast4=String(req.body.deviceIdentifierLast4||"").trim();
    if(identifierLast4&&!/^[A-Za-z0-9]{4}$/.test(identifierLast4)){await client.query("ROLLBACK");return res.status(400).json({success:false,message:"Enter only the last 4 characters of the IMEI/serial number."});}
    const p=await client.query(`INSERT INTO sell_purchases(sell_request_id,customer_id,request_id_snapshot,brand,model,storage,purchase_price,payment_status,payment_method,notes,created_by,accessories_received,device_identifier_last4)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [sellRequestId,reqRow.rows[0].customer_id,reqRow.rows[0].request_id,String(d.brand||"Unknown"),String(d.model||"Unknown"),String(d.storage||""),purchasePrice,paymentStatus,String(req.body.paymentMethod||"").slice(0,40)||null,String(req.body.notes||"").slice(0,3000)||null,req.session.adminUserId,String(req.body.accessoriesReceived||"").slice(0,1000)||null,identifierLast4||null]);
    await client.query("INSERT INTO sell_inventory(purchase_id,updated_by) VALUES($1,$2)",[p.rows[0].id,req.session.adminUserId]);
    await client.query("UPDATE sell_requests SET request_status='Purchased',updated_at=now() WHERE id=$1",[sellRequestId]);
    await client.query("INSERT INTO sell_request_status_history(sell_request_id,old_status,new_status,reason) VALUES($1,$2,'Purchased','Purchase recorded in admin dashboard')",[sellRequestId,reqRow.rows[0].request_status]);
    await audit(client,req.session.adminUserId,"PURCHASE_RECORDED","sell_purchase",p.rows[0].id,{sellRequestId,purchasePrice});
    await client.query("COMMIT");res.status(201).json({success:true,purchase:p.rows[0]});
  }catch(e){await client.query("ROLLBACK");if(e.code==="23505")return res.status(409).json({success:false,message:"A purchase record already exists for this application."});throw e;}finally{client.release();}
});
router.get("/inventory", requireFeaturePermission("inventory_view"), async (req,res) => {
  const r=await pool.query(`SELECT i.*,p.brand,p.model,p.storage,p.purchase_price,p.purchased_at,p.payment_status,p.request_id_snapshot,p.device_identifier_last4,p.accessories_received,EXTRACT(DAY FROM now()-p.purchased_at)::int AS days_in_stock,c.full_name,c.mobile_number
    FROM sell_inventory i JOIN sell_purchases p ON p.id=i.purchase_id LEFT JOIN customers c ON c.id=p.customer_id
    ORDER BY i.updated_at DESC LIMIT 2000`);
  res.json({success:true,inventory:r.rows});
});
router.patch("/inventory/:id", requireFeaturePermission("inventory_manage"), async (req,res) => {
  const status=String(req.body.status||"").toUpperCase(),repair=Number(req.body.repairCost??0),other=Number(req.body.otherCost??0),resale=req.body.resalePrice===""||req.body.resalePrice==null?null:Number(req.body.resalePrice),notes=String(req.body.notes||"").slice(0,3000);
  if(!["INSPECTION","REPAIR","READY","SOLD","WRITTEN_OFF"].includes(status)||!Number.isFinite(repair)||repair<0||!Number.isFinite(other)||other<0||(resale!==null&&(!Number.isFinite(resale)||resale<0)))return res.status(400).json({success:false,message:"Check inventory status and cost amounts."});
  const r=await pool.query("UPDATE sell_inventory SET inventory_status=$1,repair_cost=$2,other_cost=$3,resale_price=$4,sold_at=CASE WHEN $1='SOLD' THEN COALESCE(sold_at,now()) ELSE NULL END,condition_notes=$5,updated_by=$6,updated_at=now() WHERE id=$7 RETURNING *",[status,repair,other,resale,notes||null,req.session.adminUserId,req.params.id]);
  if(!r.rows[0])return res.status(404).json({success:false,message:"Inventory item not found."});
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'INVENTORY_UPDATED','sell_inventory',$2,$3)",[req.session.adminUserId,String(req.params.id),JSON.stringify({status,repair,other,resale})]);
  res.json({success:true,item:r.rows[0]});
});
router.get("/expenses", requireFeaturePermission("finance_view"), async (req,res) => {
  const r=await pool.query("SELECT e.*,p.request_id_snapshot,p.brand,p.model FROM sell_expenses e LEFT JOIN sell_purchases p ON p.id=e.purchase_id ORDER BY e.expense_date DESC,e.id DESC LIMIT 2000");
  res.json({success:true,expenses:r.rows});
});
router.post("/expenses", requireFeaturePermission("finance_manage"), async (req,res) => {
  const category=String(req.body.category||"").trim().slice(0,80),amount=Number(req.body.amount),purchaseId=req.body.purchaseId?Number(req.body.purchaseId):null,date=String(req.body.date||"").trim(),description=String(req.body.description||"").slice(0,2000);
  if(!category||!Number.isFinite(amount)||amount<0|| (purchaseId!==null&&!Number.isInteger(purchaseId)))return res.status(400).json({success:false,message:"Enter a category and valid expense amount."});
  const r=await pool.query("INSERT INTO sell_expenses(category,amount,purchase_id,expense_date,description,created_by) VALUES($1,$2,$3,COALESCE(NULLIF($4,'')::date,CURRENT_DATE),$5,$6) RETURNING *",[category,amount,purchaseId,date,description||null,req.session.adminUserId]);
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'EXPENSE_RECORDED','sell_expense',$2,$3)",[req.session.adminUserId,String(r.rows[0].id),JSON.stringify({category,amount,purchaseId})]);
  res.status(201).json({success:true,expense:r.rows[0]});
});
router.get("/finance", requireFeaturePermission("finance_view"), async (req,res) => {
  const r=await pool.query(`SELECT
    COALESCE((SELECT SUM(purchase_price) FROM sell_purchases),0) purchase_spend,
    COALESCE((SELECT SUM(repair_cost+other_cost) FROM sell_inventory),0) repair_and_other_cost,
    COALESCE((SELECT SUM(amount) FROM sell_expenses),0) recorded_expenses,
    COALESCE((SELECT SUM(resale_price) FROM sell_inventory WHERE inventory_status='SOLD'),0) resale_revenue,
    (SELECT COUNT(*)::int FROM sell_inventory WHERE inventory_status<>'SOLD' AND inventory_status<>'WRITTEN_OFF') unsold_units,
    (SELECT COUNT(*)::int FROM sell_inventory WHERE inventory_status='SOLD') sold_units`);
  const soldCosts=await pool.query(`SELECT
    COALESCE(SUM(p.purchase_price),0) purchase_cost_of_sold,
    COALESCE(SUM(i.repair_cost+i.other_cost),0) repair_cost_of_sold,
    COALESCE((SELECT SUM(e.amount) FROM sell_expenses e WHERE e.purchase_id IS NULL OR e.purchase_id IN (SELECT purchase_id FROM sell_inventory WHERE inventory_status='SOLD')),0) expenses_for_realized_profit
    FROM sell_inventory i JOIN sell_purchases p ON p.id=i.purchase_id WHERE i.inventory_status='SOLD'`);
  const x=r.rows[0],realized=soldCosts.rows[0],allCost=Number(x.purchase_spend)+Number(x.repair_and_other_cost)+Number(x.recorded_expenses);
  const realizedCost=Number(realized.purchase_cost_of_sold)+Number(realized.repair_cost_of_sold)+Number(realized.expenses_for_realized_profit);
  res.json({success:true,finance:{...x,total_cost:allCost,realized_cost:realizedCost,net_profit:Number(x.resale_revenue)-realizedCost}});
});
router.get("/partners", requireFeaturePermission("partners_view"), async (req,res) => {
  const r=await pool.query("SELECT * FROM sell_partners ORDER BY created_at DESC");
  res.json({success:true,partners:r.rows});
});
router.post("/partners", requireFeaturePermission("partners_manage"), async (req,res) => {
  const name=String(req.body.name||"").trim().slice(0,160),type=String(req.body.commissionType||"FIXED").toUpperCase(),value=Number(req.body.commissionValue||0);
  if(!name||!["FIXED","PERCENT"].includes(type)||!Number.isFinite(value)||value<0)return res.status(400).json({success:false,message:"Enter a partner name and valid commission."});
  const r=await pool.query("INSERT INTO sell_partners(partner_name,phone,email,city,partner_type,commission_type,commission_value,notes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *",[name,String(req.body.phone||"").slice(0,40)||null,String(req.body.email||"").slice(0,180)||null,String(req.body.city||"").slice(0,120)||null,String(req.body.partnerType||"REFERRAL").slice(0,60),type,value,String(req.body.notes||"").slice(0,2000)||null,req.session.adminUserId]);
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'PARTNER_CREATED','sell_partner',$2,'{}')",[req.session.adminUserId,String(r.rows[0].id)]);
  res.status(201).json({success:true,partner:r.rows[0]});
});
router.patch("/partners/:id", requireFeaturePermission("partners_manage"), async (req,res) => {
  const active=Boolean(req.body.isActive);
  const r=await pool.query("UPDATE sell_partners SET is_active=$1,updated_at=now() WHERE id=$2 RETURNING *",[active,req.params.id]);
  if(!r.rows[0])return res.status(404).json({success:false,message:"Partner not found."});
  res.json({success:true,partner:r.rows[0]});
});
router.get("/visitors", requireFeaturePermission("visitors_view"), async (req,res) => {
  const r=await pool.query(`SELECT COUNT(*)::int events,COUNT(DISTINCT session_key)::int sessions,
    COUNT(*) FILTER(WHERE created_at>=now()-interval '24 hours')::int today_events,
    COUNT(DISTINCT session_key) FILTER(WHERE created_at>=now()-interval '24 hours')::int today_sessions
    FROM sell_visitor_events`);
  const pages=await pool.query("SELECT page_path,COUNT(*)::int views FROM sell_visitor_events GROUP BY page_path ORDER BY views DESC LIMIT 20");
  res.json({success:true,summary:r.rows[0],pages:pages.rows});
});
router.post("/visitor-event", async (req,res) => {
  const event=String(req.body.event||"").trim().slice(0,80),page=String(req.body.page||"").slice(0,300),brand=String(req.body.brand||"").slice(0,100),device=String(req.body.device||"").slice(0,30),session=String(req.body.session||"").slice(0,100);
  if(!["page_view","brand_view","model_view","valuation_start"].includes(event))return res.status(400).json({success:false,message:"Unsupported visitor event."});
  await pool.query("INSERT INTO sell_visitor_events(event_name,page_path,brand,device_type,session_key) VALUES($1,$2,$3,$4,$5)",[event,page||null,brand||null,device||null,session||null]);
  res.status(202).json({success:true});
});
router.get("/permissions", requireAdmin, async (req,res) => {
  const users=await pool.query("SELECT id,full_name,email,role,is_active FROM admin_users ORDER BY full_name");
  const permissions=await pool.query("SELECT * FROM admin_user_permissions ORDER BY admin_user_id,permission_key");
  res.json({success:true,users:users.rows,permissions:permissions.rows});
});
router.put("/permissions/:userId", requireAdmin, async (req,res) => {
  const userId=Number(req.params.userId),permissions=Array.isArray(req.body.permissions)?req.body.permissions:[];
  if(!Number.isInteger(userId)||!permissions.length||permissions.length>40)return res.status(400).json({success:false,message:"Select permission settings."});
  const allowedKeys=new Set(["catalogue_view","catalogue_manage","catalogue_pricing","followups_view","followups_manage","purchases_view","purchases_manage","inventory_view","inventory_manage","finance_view","finance_manage","partners_view","partners_manage","visitors_view","reports_view","audit_view"]);
  const client=await pool.connect();
  try{await client.query("BEGIN");for(const p of permissions){const key=String(p.key||""),allowed=Boolean(p.allowed);if(!allowedKeys.has(key))throw new Error("Unknown permission key.");await client.query("INSERT INTO admin_user_permissions(admin_user_id,permission_key,is_allowed,updated_by) VALUES($1,$2,$3,$4) ON CONFLICT(admin_user_id,permission_key) DO UPDATE SET is_allowed=EXCLUDED.is_allowed,updated_by=EXCLUDED.updated_by,updated_at=now()",[userId,key,allowed,req.session.adminUserId]);}await audit(client,req.session.adminUserId,"PERMISSIONS_UPDATED","admin_user",userId,{permissions});await client.query("COMMIT");res.json({success:true});}catch(e){await client.query("ROLLBACK");res.status(400).json({success:false,message:e.message});}finally{client.release();}
});
router.get("/audit-log", requireFeaturePermission("audit_view"), async (req,res) => {
  const r=await pool.query("SELECT l.*,a.full_name actor_name FROM admin_audit_logs l LEFT JOIN admin_users a ON a.id=l.actor_id ORDER BY l.created_at DESC LIMIT 1000");
  res.json({success:true,logs:r.rows});
});


const operationsReportQueries = {
  purchases: `SELECT p.request_id_snapshot AS request_id,c.customer_id,c.full_name AS customer,p.brand,p.model,p.storage,p.purchase_price,p.payment_status,p.payment_method,p.purchased_at,p.notes
    FROM sell_purchases p LEFT JOIN customers c ON c.id=p.customer_id
    WHERE ($1::date IS NULL OR p.purchased_at::date >= $1) AND ($2::date IS NULL OR p.purchased_at::date <= $2)
    ORDER BY p.purchased_at DESC LIMIT 10000`,
  inventory: `SELECT p.request_id_snapshot AS request_id,p.brand,p.model,p.storage,p.purchase_price,i.inventory_status,i.repair_cost,i.other_cost,i.resale_price,
    CASE WHEN i.resale_price IS NULL THEN NULL ELSE i.resale_price-p.purchase_price-i.repair_cost-i.other_cost END AS device_margin,i.sold_at
    FROM sell_inventory i JOIN sell_purchases p ON p.id=i.purchase_id
    WHERE ($1::date IS NULL OR p.purchased_at::date >= $1) AND ($2::date IS NULL OR p.purchased_at::date <= $2)
    ORDER BY p.purchased_at DESC LIMIT 10000`,
  expenses: `SELECT e.expense_date,e.category,e.amount,p.request_id_snapshot AS request_id,p.brand,p.model,e.description
    FROM sell_expenses e LEFT JOIN sell_purchases p ON p.id=e.purchase_id
    WHERE ($1::date IS NULL OR e.expense_date >= $1) AND ($2::date IS NULL OR e.expense_date <= $2)
    ORDER BY e.expense_date DESC LIMIT 10000`,
  followups: `SELECT f.due_at,f.priority,f.status,r.request_id,c.customer_id,c.full_name,c.mobile_number,f.note,f.completed_at
    FROM admin_followups f JOIN sell_requests r ON r.id=f.sell_request_id JOIN customers c ON c.id=f.customer_id
    WHERE ($1::date IS NULL OR f.due_at::date >= $1) AND ($2::date IS NULL OR f.due_at::date <= $2)
    ORDER BY f.due_at DESC LIMIT 10000`,
  partners: `SELECT partner_name,phone,email,city,partner_type,commission_type,commission_value,is_active,created_at
    FROM sell_partners ORDER BY created_at DESC LIMIT 10000`,
  monthly_purchases: `SELECT date_trunc('month',p.purchased_at)::date AS month,p.brand,p.model,COUNT(*)::int AS purchases,COALESCE(SUM(p.purchase_price),0) AS purchase_spend
    FROM sell_purchases p WHERE ($1::date IS NULL OR p.purchased_at::date >= $1) AND ($2::date IS NULL OR p.purchased_at::date <= $2)
    GROUP BY date_trunc('month',p.purchased_at)::date,p.brand,p.model ORDER BY month DESC,p.brand,p.model LIMIT 10000`,
  brand_model_summary: `SELECT r.device_details->>'brand' AS brand,r.device_details->>'model' AS model,COUNT(*)::int AS applications,
    COUNT(*) FILTER(WHERE r.request_status='Purchased')::int AS purchased,
    COALESCE(SUM(r.quoted_price),0) AS quoted_total,COALESCE(SUM(r.final_price),0) AS final_total
    FROM sell_requests r WHERE r.archived_at IS NULL AND ($1::date IS NULL OR r.created_at::date >= $1) AND ($2::date IS NULL OR r.created_at::date <= $2)
    GROUP BY r.device_details->>'brand',r.device_details->>'model' ORDER BY applications DESC LIMIT 10000`,
  city_summary: `SELECT c.city,COUNT(r.id)::int AS applications,COUNT(DISTINCT c.id)::int AS customers,
    COUNT(r.id) FILTER(WHERE r.request_status='Purchased')::int AS purchased
    FROM customers c LEFT JOIN sell_requests r ON r.customer_id=c.id AND r.archived_at IS NULL
    WHERE ($1::date IS NULL OR r.created_at::date >= $1) AND ($2::date IS NULL OR r.created_at::date <= $2)
    GROUP BY c.city ORDER BY applications DESC LIMIT 10000`,
  conversion_summary: `SELECT request_status,COUNT(*)::int AS applications,
    ROUND(100.0*COUNT(*)/NULLIF(SUM(COUNT(*)) OVER(),0),1) AS share_percent
    FROM sell_requests WHERE archived_at IS NULL AND ($1::date IS NULL OR created_at::date >= $1) AND ($2::date IS NULL OR created_at::date <= $2)
    GROUP BY request_status ORDER BY applications DESC`,
  daily_applications: `SELECT created_at::date AS application_date,COUNT(*)::int AS applications,
    COUNT(*) FILTER(WHERE request_status='Purchased')::int AS purchased,
    COUNT(*) FILTER(WHERE request_status='Rejected')::int AS rejected
    FROM sell_requests WHERE archived_at IS NULL AND ($1::date IS NULL OR created_at::date >= $1) AND ($2::date IS NULL OR created_at::date <= $2)
    GROUP BY created_at::date ORDER BY application_date DESC LIMIT 10000`,
  profit: `SELECT
    COALESCE(SUM(i.resale_price) FILTER (WHERE i.inventory_status='SOLD'),0) AS resale_revenue,
    COALESCE(SUM(p.purchase_price) FILTER (WHERE i.inventory_status='SOLD'),0) AS purchase_cost_of_sold,
    COALESCE(SUM(i.repair_cost+i.other_cost) FILTER (WHERE i.inventory_status='SOLD'),0) AS repair_cost_of_sold,
    COALESCE((SELECT SUM(e.amount) FROM sell_expenses e WHERE e.purchase_id IS NULL OR e.purchase_id IN (SELECT purchase_id FROM sell_inventory WHERE inventory_status='SOLD')),0) AS realized_expenses,
    COALESCE(SUM(p.purchase_price),0) AS total_purchase_spend,
    COUNT(*) FILTER (WHERE i.inventory_status<>'SOLD' AND i.inventory_status<>'WRITTEN_OFF')::int AS unsold_units,
    COUNT(*) FILTER (WHERE i.inventory_status='SOLD')::int AS sold_units
    FROM sell_inventory i JOIN sell_purchases p ON p.id=i.purchase_id`
};
async function getOperationsReport(type,from,to){
  const sql=operationsReportQueries[type];
  if(!sql)return null;
  const params=type==="partners"||type==="profit"?[]:[from,to];
  const result=await pool.query(sql,params);
  const rows=result.rows.map(row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k,v===null||v===undefined?"NULL":v])));
  if(type==="profit"&&rows[0])rows[0].realized_net_profit=Number(rows[0].resale_revenue)-Number(rows[0].purchase_cost_of_sold)-Number(rows[0].repair_cost_of_sold)-Number(rows[0].realized_expenses);
  return rows;
}
router.get("/reports/operations/:type", requireFeaturePermission("reports_view"), async (req,res) => {
  const type=String(req.params.type||"").toLowerCase(),from=String(req.query.from||"").trim()||null,to=String(req.query.to||"").trim()||null;
  if(!operationsReportQueries[type])return res.status(404).json({success:false,message:"Unknown business report type."});
  if((from&&!/^\d{4}-\d{2}-\d{2}$/.test(from))||(to&&!/^\d{4}-\d{2}-\d{2}$/.test(to))||(from&&to&&from>to))return res.status(400).json({success:false,message:"Enter a valid report date range."});
  const rows=await getOperationsReport(type,from,to);
  res.json({success:true,type,rows,columns:rows.length?Object.keys(rows[0]):[]});
});
router.get("/reports/operations/:type/export/:format", requireFeaturePermission("reports_view"), async (req,res) => {
  const type=String(req.params.type||"").toLowerCase(),format=String(req.params.format||"").toLowerCase(),from=String(req.query.from||"").trim()||null,to=String(req.query.to||"").trim()||null;
  if(!operationsReportQueries[type])return res.status(404).json({success:false,message:"Unknown business report type."});
  if(!["xlsx","pdf"].includes(format))return res.status(400).json({success:false,message:"Only Excel and PDF exports are supported."});
  if((from&&!/^\d{4}-\d{2}-\d{2}$/.test(from))||(to&&!/^\d{4}-\d{2}-\d{2}$/.test(to))||(from&&to&&from>to))return res.status(400).json({success:false,message:"Enter a valid report date range."});
  const rows=await getOperationsReport(type,from,to),columns=rows.length?Object.keys(rows[0]):Object.keys(operationsReportQueries).includes(type)?["No records"]:[],filename="sellex-"+type+"-report";
  if(format==="xlsx"){
    const ExcelJS=require("exceljs"),book=new ExcelJS.Workbook(),sheet=book.addWorksheet("SellEx "+type);
    sheet.columns=columns.map(k=>({header:k.replace(/_/g," ").toUpperCase(),key:k,width:Math.min(38,Math.max(14,k.length+5))}));
    if(rows.length){
      for(const row of rows){
        const record={};
        for(const key of columns){
          const value=row[key];
          record[key]=value===null||value===undefined?"NULL":(typeof value==="object"?JSON.stringify(value):value);
        }
        sheet.addRow(record);
      }
    }else{
      sheet.addRow({"No records":"NULL"});
    }
    sheet.getRow(1).font={bold:true};sheet.views=[{state:"frozen",ySplit:1}];
    const buffer=await book.xlsx.writeBuffer();res.setHeader("Content-Type","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");res.setHeader("Content-Disposition",`attachment; filename="${filename}.xlsx"`);return res.send(Buffer.from(buffer));
  }
  const PDFDocument=require("pdfkit"),doc=new PDFDocument({margin:42,size:"A4"});res.setHeader("Content-Type","application/pdf");res.setHeader("Content-Disposition",`attachment; filename="${filename}.pdf"`);doc.pipe(res);
  doc.fontSize(17).text("SellEx — "+type.replace(/_/g," ").toUpperCase()+" REPORT");doc.moveDown(.3).fontSize(8).fillColor("#666").text("Generated "+new Date().toLocaleString("en-IN")+" · "+rows.length+" records");doc.moveDown().fillColor("#171717");
  for(const row of rows){doc.fontSize(8).text(columns.map(k=>k.replace(/_/g," ")+": "+String(row[k]===null||row[k]===undefined?"NULL":typeof row[k]==="object"?JSON.stringify(row[k]):row[k])).join("  |  "),{width:510});doc.moveDown(.4);if(doc.y>745)doc.addPage();}
  doc.end();
});

router.use((err,req,res,next) => {
 console.error("Admin CRM error:",err.message);
 if(res.headersSent) return next(err);
 res.status(500).json({success:false,message:"The request could not be completed."});
});
module.exports = { router, requireCustomer, requireStaff, requireAdmin };
 THEN substring(s.storage_label from '^[0-9]+')::int*1024 ELSE substring(s.storage_label from '^[0-9]+')::int END
  `);
  res.json({success:true,items:r.rows});
});
router.post("/catalogue/models", requireFeaturePermission("catalogue_manage"), async (req,res) => {
  const brand=String(req.body.brand||"").trim(),name=String(req.body.name||"").trim(),image=String(req.body.imageUrl||"").trim(),series=String(req.body.series||"").trim();
  if(!brand||!name) return res.status(400).json({success:false,message:"Choose a brand and enter a model name."});
  const b=await pool.query("SELECT id FROM device_catalog_brands WHERE name=$1",[brand]);
  if(!b.rows[0]) return res.status(404).json({success:false,message:"Brand not found in the catalogue."});
  try {
    const r=await pool.query("INSERT INTO device_catalog_models(brand_id,name,image_url,series,source_name) VALUES($1,$2,$3,$4,'Admin added') ON CONFLICT(brand_id,name) DO UPDATE SET image_url=EXCLUDED.image_url,series=EXCLUDED.series,is_active=true,updated_at=now() RETURNING *",[b.rows[0].id,name,image||null,series||null]);
    await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'CATALOGUE_MODEL_SAVED','device_model',$2,$3)",[req.session.adminUserId,String(r.rows[0].id),JSON.stringify({brand,name})]);
    res.status(201).json({success:true,model:r.rows[0]});
  } catch(e){if(e.code==="23505")return res.status(409).json({success:false,message:"This model already exists."});throw e;}
});
router.post("/catalogue/storages", requireFeaturePermission("catalogue_manage"), async (req,res) => {
  const modelId=Number(req.body.modelId),storage=String(req.body.storage||"").trim();
  if(!Number.isInteger(modelId)||modelId<1||!storage)return res.status(400).json({success:false,message:"Choose a model and enter a storage variant."});
  const r=await pool.query("INSERT INTO device_catalog_storages(model_id,storage_label,source_name) VALUES($1,$2,'Admin added') ON CONFLICT(model_id,storage_label) DO UPDATE SET is_active=true RETURNING *",[modelId,storage]);
  res.status(201).json({success:true,storage:r.rows[0]});
});
router.patch("/catalogue/visibility", requireFeaturePermission("catalogue_manage"), async (req,res) => {
  const type=String(req.body.type||""),id=Number(req.body.id),active=Boolean(req.body.isActive);
  const tables={brand:"device_catalog_brands",model:"device_catalog_models",storage:"device_catalog_storages"};
  if(!tables[type]||!Number.isInteger(id)||id<1)return res.status(400).json({success:false,message:"Invalid catalogue item."});
  const r=await pool.query("UPDATE "+tables[type]+" SET is_active=$1"+(type==="brand"||type==="model"?" ,updated_at=now()":"")+" WHERE id=$2 RETURNING id,is_active",[active,id]);
  if(!r.rows[0])return res.status(404).json({success:false,message:"Catalogue item not found."});
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'CATALOGUE_VISIBILITY_CHANGED',$2,$3,$4)",[req.session.adminUserId,type,String(id),JSON.stringify({is_active:active})]);
  res.json({success:true,item:r.rows[0]});
});
router.post("/catalogue/prices/bulk", requireFeaturePermission("catalogue_pricing"), async (req,res) => {
  const items=Array.isArray(req.body.items)?req.body.items:[];
  const note=String(req.body.note||"").trim().slice(0,500);
  if(!items.length||items.length>1000)return res.status(400).json({success:false,message:"Select between 1 and 1000 model/storage variants."});
  const client=await pool.connect();let saved=0;
  try{
    await client.query("BEGIN");
    for(const item of items){
      const brand=String(item.brand||"").trim(),model=String(item.model||"").trim(),storage=String(item.storage||"").trim(),price=Number(item.getUpto);
      if(!brand||!model||!Number.isFinite(price)||price<0)throw new Error("Every selected variant needs a valid non-negative price.");
      const result=await client.query(`INSERT INTO device_model_prices(brand,model,storage,get_upto,created_by,updated_by,change_note)
        VALUES($1,$2,$3,$4,$5,$5,$6)
        ON CONFLICT(brand,model,storage) DO UPDATE SET get_upto=EXCLUDED.get_upto,is_active=true,updated_by=EXCLUDED.updated_by,updated_at=now(),change_note=EXCLUDED.change_note
        RETURNING id`,[brand,model,storage,price,req.session.adminUserId,note||null]);
      await audit(client,req.session.adminUserId,"BASE_PRICE_UPDATED","device_model_price",result.rows[0].id,{brand,model,storage,getUpto:price,note});
      saved++;
    }
    await client.query("COMMIT");res.json({success:true,saved});
  }catch(e){await client.query("ROLLBACK");res.status(400).json({success:false,message:e.message||"Could not save prices."});}finally{client.release();}
});

router.get("/followups", requireFeaturePermission("followups_view"), async (req,res) => {
  const status=String(req.query.status||"").toUpperCase();
  const values=[];let where="1=1";
  if(["PENDING","COMPLETED","CANCELLED"].includes(status)){values.push(status);where+=" AND f.status=$1";}
  const r=await pool.query(`SELECT f.*,r.request_id,r.request_status,c.customer_id,c.full_name,c.mobile_number,c.email,c.city,
    r.device_details FROM admin_followups f JOIN sell_requests r ON r.id=f.sell_request_id
    JOIN customers c ON c.id=f.customer_id WHERE ${where} ORDER BY f.due_at ASC LIMIT 2000`,values);
  res.json({success:true,followups:r.rows});
});
router.post("/followups", requireFeaturePermission("followups_manage"), async (req,res) => {
  const requestId=Number(req.body.sellRequestId),dueAt=new Date(req.body.dueAt),priority=String(req.body.priority||"MEDIUM").toUpperCase(),note=String(req.body.note||"").trim().slice(0,3000);
  if(!Number.isInteger(requestId)||!Number.isFinite(dueAt.getTime())||!["LOW","MEDIUM","HIGH"].includes(priority))return res.status(400).json({success:false,message:"Choose an application and a valid follow-up date/time."});
  const request=await pool.query("SELECT id,customer_id FROM sell_requests WHERE id=$1",[requestId]);
  if(!request.rows[0])return res.status(404).json({success:false,message:"Application not found."});
  const r=await pool.query("INSERT INTO admin_followups(sell_request_id,customer_id,due_at,priority,note,created_by) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",[requestId,request.rows[0].customer_id,dueAt,priority,note||null,req.session.adminUserId]);
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'FOLLOWUP_CREATED','followup',$2,$3)",[req.session.adminUserId,String(r.rows[0].id),JSON.stringify({sellRequestId:requestId,dueAt,priority})]);
  res.status(201).json({success:true,followup:r.rows[0]});
});
router.patch("/followups/:id", requireFeaturePermission("followups_manage"), async (req,res) => {
  const status=String(req.body.status||"").toUpperCase();
  if(!["PENDING","COMPLETED","CANCELLED"].includes(status))return res.status(400).json({success:false,message:"Invalid follow-up status."});
  const r=await pool.query("UPDATE admin_followups SET status=$1,completed_by=CASE WHEN $1='COMPLETED' THEN $2 ELSE completed_by END,completed_at=CASE WHEN $1='COMPLETED' THEN now() ELSE NULL END,updated_at=now() WHERE id=$3 RETURNING *",[status,req.session.adminUserId,req.params.id]);
  if(!r.rows[0])return res.status(404).json({success:false,message:"Follow-up not found."});
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'FOLLOWUP_UPDATED','followup',$2,$3)",[req.session.adminUserId,String(req.params.id),JSON.stringify({status})]);
  res.json({success:true,followup:r.rows[0]});
});

router.get("/purchases", requireFeaturePermission("purchases_view"), async (req,res) => {
  const r=await pool.query(`SELECT p.*,c.customer_id,c.full_name,c.mobile_number,i.inventory_status,i.repair_cost,i.other_cost,i.resale_price,i.sold_at
    FROM sell_purchases p LEFT JOIN customers c ON c.id=p.customer_id LEFT JOIN sell_inventory i ON i.purchase_id=p.id
    ORDER BY p.purchased_at DESC LIMIT 2000`);
  res.json({success:true,purchases:r.rows});
});
router.post("/purchases", requireFeaturePermission("purchases_manage"), async (req,res) => {
  const sellRequestId=Number(req.body.sellRequestId),purchasePrice=Number(req.body.purchasePrice),paymentStatus=String(req.body.paymentStatus||"PENDING").toUpperCase();
  if(!Number.isInteger(sellRequestId)||!Number.isFinite(purchasePrice)||purchasePrice<0||!["PENDING","PAID","PARTIAL","REFUNDED"].includes(paymentStatus))return res.status(400).json({success:false,message:"Choose an application and enter a valid purchase price."});
  const client=await pool.connect();
  try{
    await client.query("BEGIN");
    const reqRow=await client.query("SELECT r.id,r.request_id,r.customer_id,r.device_details,r.request_status FROM sell_requests r WHERE r.id=$1 FOR UPDATE",[sellRequestId]);
    if(!reqRow.rows[0]){await client.query("ROLLBACK");return res.status(404).json({success:false,message:"Sell application not found."});}
    const d=reqRow.rows[0].device_details||{};
    const identifierLast4=String(req.body.deviceIdentifierLast4||"").trim();
    if(identifierLast4&&!/^[A-Za-z0-9]{4}$/.test(identifierLast4)){await client.query("ROLLBACK");return res.status(400).json({success:false,message:"Enter only the last 4 characters of the IMEI/serial number."});}
    const p=await client.query(`INSERT INTO sell_purchases(sell_request_id,customer_id,request_id_snapshot,brand,model,storage,purchase_price,payment_status,payment_method,notes,created_by,accessories_received,device_identifier_last4)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [sellRequestId,reqRow.rows[0].customer_id,reqRow.rows[0].request_id,String(d.brand||"Unknown"),String(d.model||"Unknown"),String(d.storage||""),purchasePrice,paymentStatus,String(req.body.paymentMethod||"").slice(0,40)||null,String(req.body.notes||"").slice(0,3000)||null,req.session.adminUserId,String(req.body.accessoriesReceived||"").slice(0,1000)||null,identifierLast4||null]);
    await client.query("INSERT INTO sell_inventory(purchase_id,updated_by) VALUES($1,$2)",[p.rows[0].id,req.session.adminUserId]);
    await client.query("UPDATE sell_requests SET request_status='Purchased',updated_at=now() WHERE id=$1",[sellRequestId]);
    await client.query("INSERT INTO sell_request_status_history(sell_request_id,old_status,new_status,reason) VALUES($1,$2,'Purchased','Purchase recorded in admin dashboard')",[sellRequestId,reqRow.rows[0].request_status]);
    await audit(client,req.session.adminUserId,"PURCHASE_RECORDED","sell_purchase",p.rows[0].id,{sellRequestId,purchasePrice});
    await client.query("COMMIT");res.status(201).json({success:true,purchase:p.rows[0]});
  }catch(e){await client.query("ROLLBACK");if(e.code==="23505")return res.status(409).json({success:false,message:"A purchase record already exists for this application."});throw e;}finally{client.release();}
});
router.get("/inventory", requireFeaturePermission("inventory_view"), async (req,res) => {
  const r=await pool.query(`SELECT i.*,p.brand,p.model,p.storage,p.purchase_price,p.purchased_at,p.payment_status,p.request_id_snapshot,p.device_identifier_last4,p.accessories_received,EXTRACT(DAY FROM now()-p.purchased_at)::int AS days_in_stock,c.full_name,c.mobile_number
    FROM sell_inventory i JOIN sell_purchases p ON p.id=i.purchase_id LEFT JOIN customers c ON c.id=p.customer_id
    ORDER BY i.updated_at DESC LIMIT 2000`);
  res.json({success:true,inventory:r.rows});
});
router.patch("/inventory/:id", requireFeaturePermission("inventory_manage"), async (req,res) => {
  const status=String(req.body.status||"").toUpperCase(),repair=Number(req.body.repairCost??0),other=Number(req.body.otherCost??0),resale=req.body.resalePrice===""||req.body.resalePrice==null?null:Number(req.body.resalePrice),notes=String(req.body.notes||"").slice(0,3000);
  if(!["INSPECTION","REPAIR","READY","SOLD","WRITTEN_OFF"].includes(status)||!Number.isFinite(repair)||repair<0||!Number.isFinite(other)||other<0||(resale!==null&&(!Number.isFinite(resale)||resale<0)))return res.status(400).json({success:false,message:"Check inventory status and cost amounts."});
  const r=await pool.query("UPDATE sell_inventory SET inventory_status=$1,repair_cost=$2,other_cost=$3,resale_price=$4,sold_at=CASE WHEN $1='SOLD' THEN COALESCE(sold_at,now()) ELSE NULL END,condition_notes=$5,updated_by=$6,updated_at=now() WHERE id=$7 RETURNING *",[status,repair,other,resale,notes||null,req.session.adminUserId,req.params.id]);
  if(!r.rows[0])return res.status(404).json({success:false,message:"Inventory item not found."});
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'INVENTORY_UPDATED','sell_inventory',$2,$3)",[req.session.adminUserId,String(req.params.id),JSON.stringify({status,repair,other,resale})]);
  res.json({success:true,item:r.rows[0]});
});
router.get("/expenses", requireFeaturePermission("finance_view"), async (req,res) => {
  const r=await pool.query("SELECT e.*,p.request_id_snapshot,p.brand,p.model FROM sell_expenses e LEFT JOIN sell_purchases p ON p.id=e.purchase_id ORDER BY e.expense_date DESC,e.id DESC LIMIT 2000");
  res.json({success:true,expenses:r.rows});
});
router.post("/expenses", requireFeaturePermission("finance_manage"), async (req,res) => {
  const category=String(req.body.category||"").trim().slice(0,80),amount=Number(req.body.amount),purchaseId=req.body.purchaseId?Number(req.body.purchaseId):null,date=String(req.body.date||"").trim(),description=String(req.body.description||"").slice(0,2000);
  if(!category||!Number.isFinite(amount)||amount<0|| (purchaseId!==null&&!Number.isInteger(purchaseId)))return res.status(400).json({success:false,message:"Enter a category and valid expense amount."});
  const r=await pool.query("INSERT INTO sell_expenses(category,amount,purchase_id,expense_date,description,created_by) VALUES($1,$2,$3,COALESCE(NULLIF($4,'')::date,CURRENT_DATE),$5,$6) RETURNING *",[category,amount,purchaseId,date,description||null,req.session.adminUserId]);
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'EXPENSE_RECORDED','sell_expense',$2,$3)",[req.session.adminUserId,String(r.rows[0].id),JSON.stringify({category,amount,purchaseId})]);
  res.status(201).json({success:true,expense:r.rows[0]});
});
router.get("/finance", requireFeaturePermission("finance_view"), async (req,res) => {
  const r=await pool.query(`SELECT
    COALESCE((SELECT SUM(purchase_price) FROM sell_purchases),0) purchase_spend,
    COALESCE((SELECT SUM(repair_cost+other_cost) FROM sell_inventory),0) repair_and_other_cost,
    COALESCE((SELECT SUM(amount) FROM sell_expenses),0) recorded_expenses,
    COALESCE((SELECT SUM(resale_price) FROM sell_inventory WHERE inventory_status='SOLD'),0) resale_revenue,
    (SELECT COUNT(*)::int FROM sell_inventory WHERE inventory_status<>'SOLD' AND inventory_status<>'WRITTEN_OFF') unsold_units,
    (SELECT COUNT(*)::int FROM sell_inventory WHERE inventory_status='SOLD') sold_units`);
  const soldCosts=await pool.query(`SELECT
    COALESCE(SUM(p.purchase_price),0) purchase_cost_of_sold,
    COALESCE(SUM(i.repair_cost+i.other_cost),0) repair_cost_of_sold,
    COALESCE((SELECT SUM(e.amount) FROM sell_expenses e WHERE e.purchase_id IS NULL OR e.purchase_id IN (SELECT purchase_id FROM sell_inventory WHERE inventory_status='SOLD')),0) expenses_for_realized_profit
    FROM sell_inventory i JOIN sell_purchases p ON p.id=i.purchase_id WHERE i.inventory_status='SOLD'`);
  const x=r.rows[0],realized=soldCosts.rows[0],allCost=Number(x.purchase_spend)+Number(x.repair_and_other_cost)+Number(x.recorded_expenses);
  const realizedCost=Number(realized.purchase_cost_of_sold)+Number(realized.repair_cost_of_sold)+Number(realized.expenses_for_realized_profit);
  res.json({success:true,finance:{...x,total_cost:allCost,realized_cost:realizedCost,net_profit:Number(x.resale_revenue)-realizedCost}});
});
router.get("/partners", requireFeaturePermission("partners_view"), async (req,res) => {
  const r=await pool.query("SELECT * FROM sell_partners ORDER BY created_at DESC");
  res.json({success:true,partners:r.rows});
});
router.post("/partners", requireFeaturePermission("partners_manage"), async (req,res) => {
  const name=String(req.body.name||"").trim().slice(0,160),type=String(req.body.commissionType||"FIXED").toUpperCase(),value=Number(req.body.commissionValue||0);
  if(!name||!["FIXED","PERCENT"].includes(type)||!Number.isFinite(value)||value<0)return res.status(400).json({success:false,message:"Enter a partner name and valid commission."});
  const r=await pool.query("INSERT INTO sell_partners(partner_name,phone,email,city,partner_type,commission_type,commission_value,notes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *",[name,String(req.body.phone||"").slice(0,40)||null,String(req.body.email||"").slice(0,180)||null,String(req.body.city||"").slice(0,120)||null,String(req.body.partnerType||"REFERRAL").slice(0,60),type,value,String(req.body.notes||"").slice(0,2000)||null,req.session.adminUserId]);
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'PARTNER_CREATED','sell_partner',$2,'{}')",[req.session.adminUserId,String(r.rows[0].id)]);
  res.status(201).json({success:true,partner:r.rows[0]});
});
router.patch("/partners/:id", requireFeaturePermission("partners_manage"), async (req,res) => {
  const active=Boolean(req.body.isActive);
  const r=await pool.query("UPDATE sell_partners SET is_active=$1,updated_at=now() WHERE id=$2 RETURNING *",[active,req.params.id]);
  if(!r.rows[0])return res.status(404).json({success:false,message:"Partner not found."});
  res.json({success:true,partner:r.rows[0]});
});
router.get("/visitors", requireFeaturePermission("visitors_view"), async (req,res) => {
  const r=await pool.query(`SELECT COUNT(*)::int events,COUNT(DISTINCT session_key)::int sessions,
    COUNT(*) FILTER(WHERE created_at>=now()-interval '24 hours')::int today_events,
    COUNT(DISTINCT session_key) FILTER(WHERE created_at>=now()-interval '24 hours')::int today_sessions
    FROM sell_visitor_events`);
  const pages=await pool.query("SELECT page_path,COUNT(*)::int views FROM sell_visitor_events GROUP BY page_path ORDER BY views DESC LIMIT 20");
  res.json({success:true,summary:r.rows[0],pages:pages.rows});
});
router.post("/visitor-event", async (req,res) => {
  const event=String(req.body.event||"").trim().slice(0,80),page=String(req.body.page||"").slice(0,300),brand=String(req.body.brand||"").slice(0,100),device=String(req.body.device||"").slice(0,30),session=String(req.body.session||"").slice(0,100);
  if(!["page_view","brand_view","model_view","valuation_start"].includes(event))return res.status(400).json({success:false,message:"Unsupported visitor event."});
  await pool.query("INSERT INTO sell_visitor_events(event_name,page_path,brand,device_type,session_key) VALUES($1,$2,$3,$4,$5)",[event,page||null,brand||null,device||null,session||null]);
  res.status(202).json({success:true});
});
router.get("/permissions", requireAdmin, async (req,res) => {
  const users=await pool.query("SELECT id,full_name,email,role,is_active FROM admin_users ORDER BY full_name");
  const permissions=await pool.query("SELECT * FROM admin_user_permissions ORDER BY admin_user_id,permission_key");
  res.json({success:true,users:users.rows,permissions:permissions.rows});
});
router.put("/permissions/:userId", requireAdmin, async (req,res) => {
  const userId=Number(req.params.userId),permissions=Array.isArray(req.body.permissions)?req.body.permissions:[];
  if(!Number.isInteger(userId)||!permissions.length||permissions.length>40)return res.status(400).json({success:false,message:"Select permission settings."});
  const allowedKeys=new Set(["catalogue_view","catalogue_manage","catalogue_pricing","followups_view","followups_manage","purchases_view","purchases_manage","inventory_view","inventory_manage","finance_view","finance_manage","partners_view","partners_manage","visitors_view","reports_view","audit_view"]);
  const client=await pool.connect();
  try{await client.query("BEGIN");for(const p of permissions){const key=String(p.key||""),allowed=Boolean(p.allowed);if(!allowedKeys.has(key))throw new Error("Unknown permission key.");await client.query("INSERT INTO admin_user_permissions(admin_user_id,permission_key,is_allowed,updated_by) VALUES($1,$2,$3,$4) ON CONFLICT(admin_user_id,permission_key) DO UPDATE SET is_allowed=EXCLUDED.is_allowed,updated_by=EXCLUDED.updated_by,updated_at=now()",[userId,key,allowed,req.session.adminUserId]);}await audit(client,req.session.adminUserId,"PERMISSIONS_UPDATED","admin_user",userId,{permissions});await client.query("COMMIT");res.json({success:true});}catch(e){await client.query("ROLLBACK");res.status(400).json({success:false,message:e.message});}finally{client.release();}
});
router.get("/audit-log", requireFeaturePermission("audit_view"), async (req,res) => {
  const r=await pool.query("SELECT l.*,a.full_name actor_name FROM admin_audit_logs l LEFT JOIN admin_users a ON a.id=l.actor_id ORDER BY l.created_at DESC LIMIT 1000");
  res.json({success:true,logs:r.rows});
});


const operationsReportQueries = {
  purchases: `SELECT p.request_id_snapshot AS request_id,c.customer_id,c.full_name AS customer,p.brand,p.model,p.storage,p.purchase_price,p.payment_status,p.payment_method,p.purchased_at,p.notes
    FROM sell_purchases p LEFT JOIN customers c ON c.id=p.customer_id
    WHERE ($1::date IS NULL OR p.purchased_at::date >= $1) AND ($2::date IS NULL OR p.purchased_at::date <= $2)
    ORDER BY p.purchased_at DESC LIMIT 10000`,
  inventory: `SELECT p.request_id_snapshot AS request_id,p.brand,p.model,p.storage,p.purchase_price,i.inventory_status,i.repair_cost,i.other_cost,i.resale_price,
    CASE WHEN i.resale_price IS NULL THEN NULL ELSE i.resale_price-p.purchase_price-i.repair_cost-i.other_cost END AS device_margin,i.sold_at
    FROM sell_inventory i JOIN sell_purchases p ON p.id=i.purchase_id
    WHERE ($1::date IS NULL OR p.purchased_at::date >= $1) AND ($2::date IS NULL OR p.purchased_at::date <= $2)
    ORDER BY p.purchased_at DESC LIMIT 10000`,
  expenses: `SELECT e.expense_date,e.category,e.amount,p.request_id_snapshot AS request_id,p.brand,p.model,e.description
    FROM sell_expenses e LEFT JOIN sell_purchases p ON p.id=e.purchase_id
    WHERE ($1::date IS NULL OR e.expense_date >= $1) AND ($2::date IS NULL OR e.expense_date <= $2)
    ORDER BY e.expense_date DESC LIMIT 10000`,
  followups: `SELECT f.due_at,f.priority,f.status,r.request_id,c.customer_id,c.full_name,c.mobile_number,f.note,f.completed_at
    FROM admin_followups f JOIN sell_requests r ON r.id=f.sell_request_id JOIN customers c ON c.id=f.customer_id
    WHERE ($1::date IS NULL OR f.due_at::date >= $1) AND ($2::date IS NULL OR f.due_at::date <= $2)
    ORDER BY f.due_at DESC LIMIT 10000`,
  partners: `SELECT partner_name,phone,email,city,partner_type,commission_type,commission_value,is_active,created_at
    FROM sell_partners ORDER BY created_at DESC LIMIT 10000`,
  monthly_purchases: `SELECT date_trunc('month',p.purchased_at)::date AS month,p.brand,p.model,COUNT(*)::int AS purchases,COALESCE(SUM(p.purchase_price),0) AS purchase_spend
    FROM sell_purchases p WHERE ($1::date IS NULL OR p.purchased_at::date >= $1) AND ($2::date IS NULL OR p.purchased_at::date <= $2)
    GROUP BY date_trunc('month',p.purchased_at)::date,p.brand,p.model ORDER BY month DESC,p.brand,p.model LIMIT 10000`,
  brand_model_summary: `SELECT r.device_details->>'brand' AS brand,r.device_details->>'model' AS model,COUNT(*)::int AS applications,
    COUNT(*) FILTER(WHERE r.request_status='Purchased')::int AS purchased,
    COALESCE(SUM(r.quoted_price),0) AS quoted_total,COALESCE(SUM(r.final_price),0) AS final_total
    FROM sell_requests r WHERE r.archived_at IS NULL AND ($1::date IS NULL OR r.created_at::date >= $1) AND ($2::date IS NULL OR r.created_at::date <= $2)
    GROUP BY r.device_details->>'brand',r.device_details->>'model' ORDER BY applications DESC LIMIT 10000`,
  city_summary: `SELECT c.city,COUNT(r.id)::int AS applications,COUNT(DISTINCT c.id)::int AS customers,
    COUNT(r.id) FILTER(WHERE r.request_status='Purchased')::int AS purchased
    FROM customers c LEFT JOIN sell_requests r ON r.customer_id=c.id AND r.archived_at IS NULL
    WHERE ($1::date IS NULL OR r.created_at::date >= $1) AND ($2::date IS NULL OR r.created_at::date <= $2)
    GROUP BY c.city ORDER BY applications DESC LIMIT 10000`,
  conversion_summary: `SELECT request_status,COUNT(*)::int AS applications,
    ROUND(100.0*COUNT(*)/NULLIF(SUM(COUNT(*)) OVER(),0),1) AS share_percent
    FROM sell_requests WHERE archived_at IS NULL AND ($1::date IS NULL OR created_at::date >= $1) AND ($2::date IS NULL OR created_at::date <= $2)
    GROUP BY request_status ORDER BY applications DESC`,
  daily_applications: `SELECT created_at::date AS application_date,COUNT(*)::int AS applications,
    COUNT(*) FILTER(WHERE request_status='Purchased')::int AS purchased,
    COUNT(*) FILTER(WHERE request_status='Rejected')::int AS rejected
    FROM sell_requests WHERE archived_at IS NULL AND ($1::date IS NULL OR created_at::date >= $1) AND ($2::date IS NULL OR created_at::date <= $2)
    GROUP BY created_at::date ORDER BY application_date DESC LIMIT 10000`,
  profit: `SELECT
    COALESCE(SUM(i.resale_price) FILTER (WHERE i.inventory_status='SOLD'),0) AS resale_revenue,
    COALESCE(SUM(p.purchase_price) FILTER (WHERE i.inventory_status='SOLD'),0) AS purchase_cost_of_sold,
    COALESCE(SUM(i.repair_cost+i.other_cost) FILTER (WHERE i.inventory_status='SOLD'),0) AS repair_cost_of_sold,
    COALESCE((SELECT SUM(e.amount) FROM sell_expenses e WHERE e.purchase_id IS NULL OR e.purchase_id IN (SELECT purchase_id FROM sell_inventory WHERE inventory_status='SOLD')),0) AS realized_expenses,
    COALESCE(SUM(p.purchase_price),0) AS total_purchase_spend,
    COUNT(*) FILTER (WHERE i.inventory_status<>'SOLD' AND i.inventory_status<>'WRITTEN_OFF')::int AS unsold_units,
    COUNT(*) FILTER (WHERE i.inventory_status='SOLD')::int AS sold_units
    FROM sell_inventory i JOIN sell_purchases p ON p.id=i.purchase_id`
};
async function getOperationsReport(type,from,to){
  const sql=operationsReportQueries[type];
  if(!sql)return null;
  const params=type==="partners"||type==="profit"?[]:[from,to];
  const result=await pool.query(sql,params);
  const rows=result.rows.map(row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k,v===null||v===undefined?"NULL":v])));
  if(type==="profit"&&rows[0])rows[0].realized_net_profit=Number(rows[0].resale_revenue)-Number(rows[0].purchase_cost_of_sold)-Number(rows[0].repair_cost_of_sold)-Number(rows[0].realized_expenses);
  return rows;
}
router.get("/reports/operations/:type", requireFeaturePermission("reports_view"), async (req,res) => {
  const type=String(req.params.type||"").toLowerCase(),from=String(req.query.from||"").trim()||null,to=String(req.query.to||"").trim()||null;
  if(!operationsReportQueries[type])return res.status(404).json({success:false,message:"Unknown business report type."});
  if((from&&!/^\d{4}-\d{2}-\d{2}$/.test(from))||(to&&!/^\d{4}-\d{2}-\d{2}$/.test(to))||(from&&to&&from>to))return res.status(400).json({success:false,message:"Enter a valid report date range."});
  const rows=await getOperationsReport(type,from,to);
  res.json({success:true,type,rows,columns:rows.length?Object.keys(rows[0]):[]});
});
router.get("/reports/operations/:type/export/:format", requireFeaturePermission("reports_view"), async (req,res) => {
  const type=String(req.params.type||"").toLowerCase(),format=String(req.params.format||"").toLowerCase(),from=String(req.query.from||"").trim()||null,to=String(req.query.to||"").trim()||null;
  if(!operationsReportQueries[type])return res.status(404).json({success:false,message:"Unknown business report type."});
  if(!["xlsx","pdf"].includes(format))return res.status(400).json({success:false,message:"Only Excel and PDF exports are supported."});
  if((from&&!/^\d{4}-\d{2}-\d{2}$/.test(from))||(to&&!/^\d{4}-\d{2}-\d{2}$/.test(to))||(from&&to&&from>to))return res.status(400).json({success:false,message:"Enter a valid report date range."});
  const rows=await getOperationsReport(type,from,to),columns=rows.length?Object.keys(rows[0]):Object.keys(operationsReportQueries).includes(type)?["No records"]:[],filename="sellex-"+type+"-report";
  if(format==="xlsx"){
    const ExcelJS=require("exceljs"),book=new ExcelJS.Workbook(),sheet=book.addWorksheet("SellEx "+type);
    sheet.columns=columns.map(k=>({header:k.replace(/_/g," ").toUpperCase(),key:k,width:Math.min(38,Math.max(14,k.length+5))}));
    if(rows.length){
      for(const row of rows){
        const record={};
        for(const key of columns){
          const value=row[key];
          record[key]=value===null||value===undefined?"NULL":(typeof value==="object"?JSON.stringify(value):value);
        }
        sheet.addRow(record);
      }
    }else{
      sheet.addRow({"No records":"NULL"});
    }
    sheet.getRow(1).font={bold:true};sheet.views=[{state:"frozen",ySplit:1}];
    const buffer=await book.xlsx.writeBuffer();res.setHeader("Content-Type","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");res.setHeader("Content-Disposition",`attachment; filename="${filename}.xlsx"`);return res.send(Buffer.from(buffer));
  }
  const PDFDocument=require("pdfkit"),doc=new PDFDocument({margin:42,size:"A4"});res.setHeader("Content-Type","application/pdf");res.setHeader("Content-Disposition",`attachment; filename="${filename}.pdf"`);doc.pipe(res);
  doc.fontSize(17).text("SellEx — "+type.replace(/_/g," ").toUpperCase()+" REPORT");doc.moveDown(.3).fontSize(8).fillColor("#666").text("Generated "+new Date().toLocaleString("en-IN")+" · "+rows.length+" records");doc.moveDown().fillColor("#171717");
  for(const row of rows){doc.fontSize(8).text(columns.map(k=>k.replace(/_/g," ")+": "+String(row[k]===null||row[k]===undefined?"NULL":typeof row[k]==="object"?JSON.stringify(row[k]):row[k])).join("  |  "),{width:510});doc.moveDown(.4);if(doc.y>745)doc.addPage();}
  doc.end();
});

router.use((err,req,res,next) => {
 console.error("Admin CRM error:",err.message);
 if(res.headersSent) return next(err);
 res.status(500).json({success:false,message:"The request could not be completed."});
});
module.exports = { router, requireCustomer, requireStaff, requireAdmin };
 THEN substring(s.storage_label from '^[0-9]+')::int*1024 ELSE substring(s.storage_label from '^[0-9]+')::int END) FILTER(WHERE s.id IS NOT NULL),'[]'::json) AS storages
    FROM device_catalog_brands b
    JOIN device_catalog_models m ON m.brand_id=b.id AND m.is_active=true
    LEFT JOIN device_catalog_storages s ON s.model_id=m.id AND s.is_active=true
    WHERE b.name=$1 AND b.is_active=true
    GROUP BY m.id,m.name,m.image_url,m.series
    ORDER BY m.name`,[brand]);
  res.json({success:true,brand,models:result.rows});
});

router.get("/public-price", async (req,res) => {
  const brand=String(req.query.brand||"").trim().slice(0,100),model=String(req.query.model||"").trim().slice(0,180),storage=String(req.query.storage||"").trim().slice(0,60);
  if(!brand||!model||!storage)return res.status(400).json({success:false,message:"Brand, model and storage are required."});
  const r=await pool.query(`SELECT p.get_upto,p.updated_at FROM device_model_prices p
    JOIN device_catalog_brands b ON b.name=p.brand AND b.is_active=true
    JOIN device_catalog_models m ON m.brand_id=b.id AND m.name=p.model AND m.is_active=true
    JOIN device_catalog_storages s ON s.model_id=m.id AND s.storage_label=p.storage AND s.is_active=true
    WHERE p.brand=$1 AND p.model=$2 AND p.storage=$3 AND p.is_active=true`,[brand,model,storage]);
  if(!r.rows[0])return res.json({success:true,price:null,available:false});
  res.json({success:true,price:r.rows[0].get_upto,updatedAt:r.rows[0].updated_at,available:true});
});


router.get("/catalogue/sync-status", requireAdmin, async (req,res) => {
  const usage=await pool.query("SELECT request_count FROM device_catalog_api_usage WHERE usage_date=date_trunc('month',CURRENT_DATE)::date");
  const logs=await pool.query("SELECT brand,status,imported_models,imported_storages,message,created_at FROM device_catalog_sync_logs ORDER BY created_at DESC LIMIT 30");
  res.json({success:true,configured:Boolean(process.env.DEVICE_CATALOG_API_KEY),requestsUsed:Number(usage.rows[0]?.request_count||0),monthlyLimit:14,logs:logs.rows});
});
router.post("/catalogue/sync", requireAdmin, async (req,res) => {
  const apiKey=process.env.DEVICE_CATALOG_API_KEY;
  if(!apiKey)return res.status(503).json({success:false,message:"Phone catalogue API is not connected. Add DEVICE_CATALOG_API_KEY in the existing Vercel project's Production and Preview environment variables."});
  const brands=await pool.query("SELECT name FROM device_catalog_brands WHERE is_active=true ORDER BY name");
  const summary={syncedBrands:0,models:0,storages:0,emptyBrands:[],errors:[],requestsUsed:0,monthlyLimit:14};
  for(const brandRow of brands.rows){
    const brand=brandRow.name;
    const quota=await pool.query(`INSERT INTO device_catalog_api_usage(usage_date,request_count) VALUES(date_trunc('month',CURRENT_DATE)::date,1)
      ON CONFLICT(usage_date) DO UPDATE SET request_count=device_catalog_api_usage.request_count+1,updated_at=now()
      WHERE device_catalog_api_usage.request_count<14 RETURNING request_count`);
    if(!quota.rows[0]){summary.errors.push({brand,message:"SellEx's monthly catalogue sync limit has been reached. Try again next month."});break;}
    summary.requestsUsed=Number(quota.rows[0].request_count);
    try{
      const url="https://gsmarenaparser.p.rapidapi.com/api/values/clean/catalog?manufacturer="+encodeURIComponent(brand);
      const response=await fetch(url,{headers:{"x-rapidapi-key":apiKey,"x-rapidapi-host":"gsmarenaparser.p.rapidapi.com","accept":"application/json"}});
      if(!response.ok)throw new Error("Catalogue provider returned HTTP "+response.status);
      const payload=await response.json();
      const items=Array.isArray(payload)?payload:[];
      let modelCount=0,storageCount=0;
      for(const item of items){
        const manufacturer=String(item.manufacturer||"").trim();
        const modelName=String(item.model||"").trim();
        if(!modelName||manufacturer.toLowerCase()!==brand.toLowerCase())continue;
        const yearMatch=String(item.announce_date||"").match(/\b(19|20)\d{2}\b/);
        const modelResult=await pool.query(`INSERT INTO device_catalog_models(brand_id,name,image_url,series,external_id,source_name,source_updated_at,is_active)
          SELECT id,$2,$3,$4,$5,'Device Specs API / GSMArena global catalogue',now(),false FROM device_catalog_brands WHERE name=$1
          ON CONFLICT(brand_id,name) DO UPDATE SET image_url=COALESCE(EXCLUDED.image_url,device_catalog_models.image_url),
          external_id=COALESCE(EXCLUDED.external_id,device_catalog_models.external_id),source_name=EXCLUDED.source_name,
          source_updated_at=now(),updated_at=now() RETURNING id`,
          [brand,modelName,String(item.image_url||"").trim()||null,yearMatch?yearMatch[0]:null,String(item.id||"")||null]);
        if(!modelResult.rows[0])continue;
        modelCount++;
        const storageValues=Array.isArray(item.storage_gb)?item.storage_gb:[];
        for(const raw of storageValues){
          const gb=Number(raw);if(!Number.isFinite(gb)||gb<=0)continue;
          const label=gb>=1024?(gb%1024===0?(gb/1024)+"TB":gb+"GB"):gb+"GB";
          const storageResult=await pool.query(`INSERT INTO device_catalog_storages(model_id,storage_label,source_name,source_updated_at,is_active)
            VALUES($1,$2,'Device Specs API / GSMArena global catalogue',now(),false)
            ON CONFLICT(model_id,storage_label) DO UPDATE SET source_name=EXCLUDED.source_name,source_updated_at=now()
            RETURNING id`,[modelResult.rows[0].id,label]);
          if(storageResult.rows[0])storageCount++;
        }
      }
      const status=items.length?"SUCCESS":"EMPTY";
      await pool.query("INSERT INTO device_catalog_sync_logs(brand,status,imported_models,imported_storages,message) VALUES($1,$2,$3,$4,$5)",[brand,status,modelCount,storageCount,items.length?null:"No matching devices returned by provider."]);
      if(!items.length)summary.emptyBrands.push(brand);
      else summary.syncedBrands++;
      summary.models+=modelCount;summary.storages+=storageCount;
    }catch(error){
      const message=String(error.message||"Catalogue sync failed").slice(0,500);
      await pool.query("INSERT INTO device_catalog_sync_logs(brand,status,message) VALUES($1,'FAILED',$2)",[brand,message]);
      summary.errors.push({brand,message});
      if(message.includes("HTTP 401")||message.includes("HTTP 429"))break;
    }
  }
  res.json({success:true,summary});
});

router.get("/catalogue", requireStaff, async (req,res) => {
  const r=await pool.query(`
    SELECT b.id brand_id,b.name brand,b.image_url brand_image,b.is_active brand_active,b.source_name brand_source,
      m.id model_id,m.name model,m.image_url model_image,m.series,m.is_active model_active,m.source_name model_source,
      s.id storage_id,s.storage_label storage,s.is_active storage_active,s.source_name storage_source,
      p.id price_id,p.get_upto,p.is_active price_active,p.updated_at price_updated_at,p.change_note
    FROM device_catalog_brands b
    LEFT JOIN device_catalog_models m ON m.brand_id=b.id
    LEFT JOIN device_catalog_storages s ON s.model_id=m.id
    LEFT JOIN device_model_prices p ON p.brand= b.name AND p.model=m.name AND p.storage=COALESCE(s.storage_label,'')
    ORDER BY b.name,m.name,CASE WHEN s.storage_label ~ '^[0-9]+TB
  `);
  res.json({success:true,items:r.rows});
});
router.post("/catalogue/models", requireFeaturePermission("catalogue_manage"), async (req,res) => {
  const brand=String(req.body.brand||"").trim(),name=String(req.body.name||"").trim(),image=String(req.body.imageUrl||"").trim(),series=String(req.body.series||"").trim();
  if(!brand||!name) return res.status(400).json({success:false,message:"Choose a brand and enter a model name."});
  const b=await pool.query("SELECT id FROM device_catalog_brands WHERE name=$1",[brand]);
  if(!b.rows[0]) return res.status(404).json({success:false,message:"Brand not found in the catalogue."});
  try {
    const r=await pool.query("INSERT INTO device_catalog_models(brand_id,name,image_url,series,source_name) VALUES($1,$2,$3,$4,'Admin added') ON CONFLICT(brand_id,name) DO UPDATE SET image_url=EXCLUDED.image_url,series=EXCLUDED.series,is_active=true,updated_at=now() RETURNING *",[b.rows[0].id,name,image||null,series||null]);
    await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'CATALOGUE_MODEL_SAVED','device_model',$2,$3)",[req.session.adminUserId,String(r.rows[0].id),JSON.stringify({brand,name})]);
    res.status(201).json({success:true,model:r.rows[0]});
  } catch(e){if(e.code==="23505")return res.status(409).json({success:false,message:"This model already exists."});throw e;}
});
router.post("/catalogue/storages", requireFeaturePermission("catalogue_manage"), async (req,res) => {
  const modelId=Number(req.body.modelId),storage=String(req.body.storage||"").trim();
  if(!Number.isInteger(modelId)||modelId<1||!storage)return res.status(400).json({success:false,message:"Choose a model and enter a storage variant."});
  const r=await pool.query("INSERT INTO device_catalog_storages(model_id,storage_label,source_name) VALUES($1,$2,'Admin added') ON CONFLICT(model_id,storage_label) DO UPDATE SET is_active=true RETURNING *",[modelId,storage]);
  res.status(201).json({success:true,storage:r.rows[0]});
});
router.patch("/catalogue/visibility", requireFeaturePermission("catalogue_manage"), async (req,res) => {
  const type=String(req.body.type||""),id=Number(req.body.id),active=Boolean(req.body.isActive);
  const tables={brand:"device_catalog_brands",model:"device_catalog_models",storage:"device_catalog_storages"};
  if(!tables[type]||!Number.isInteger(id)||id<1)return res.status(400).json({success:false,message:"Invalid catalogue item."});
  const r=await pool.query("UPDATE "+tables[type]+" SET is_active=$1"+(type==="brand"||type==="model"?" ,updated_at=now()":"")+" WHERE id=$2 RETURNING id,is_active",[active,id]);
  if(!r.rows[0])return res.status(404).json({success:false,message:"Catalogue item not found."});
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'CATALOGUE_VISIBILITY_CHANGED',$2,$3,$4)",[req.session.adminUserId,type,String(id),JSON.stringify({is_active:active})]);
  res.json({success:true,item:r.rows[0]});
});
router.post("/catalogue/prices/bulk", requireFeaturePermission("catalogue_pricing"), async (req,res) => {
  const items=Array.isArray(req.body.items)?req.body.items:[];
  const note=String(req.body.note||"").trim().slice(0,500);
  if(!items.length||items.length>1000)return res.status(400).json({success:false,message:"Select between 1 and 1000 model/storage variants."});
  const client=await pool.connect();let saved=0;
  try{
    await client.query("BEGIN");
    for(const item of items){
      const brand=String(item.brand||"").trim(),model=String(item.model||"").trim(),storage=String(item.storage||"").trim(),price=Number(item.getUpto);
      if(!brand||!model||!Number.isFinite(price)||price<0)throw new Error("Every selected variant needs a valid non-negative price.");
      const result=await client.query(`INSERT INTO device_model_prices(brand,model,storage,get_upto,created_by,updated_by,change_note)
        VALUES($1,$2,$3,$4,$5,$5,$6)
        ON CONFLICT(brand,model,storage) DO UPDATE SET get_upto=EXCLUDED.get_upto,is_active=true,updated_by=EXCLUDED.updated_by,updated_at=now(),change_note=EXCLUDED.change_note
        RETURNING id`,[brand,model,storage,price,req.session.adminUserId,note||null]);
      await audit(client,req.session.adminUserId,"BASE_PRICE_UPDATED","device_model_price",result.rows[0].id,{brand,model,storage,getUpto:price,note});
      saved++;
    }
    await client.query("COMMIT");res.json({success:true,saved});
  }catch(e){await client.query("ROLLBACK");res.status(400).json({success:false,message:e.message||"Could not save prices."});}finally{client.release();}
});

router.get("/followups", requireFeaturePermission("followups_view"), async (req,res) => {
  const status=String(req.query.status||"").toUpperCase();
  const values=[];let where="1=1";
  if(["PENDING","COMPLETED","CANCELLED"].includes(status)){values.push(status);where+=" AND f.status=$1";}
  const r=await pool.query(`SELECT f.*,r.request_id,r.request_status,c.customer_id,c.full_name,c.mobile_number,c.email,c.city,
    r.device_details FROM admin_followups f JOIN sell_requests r ON r.id=f.sell_request_id
    JOIN customers c ON c.id=f.customer_id WHERE ${where} ORDER BY f.due_at ASC LIMIT 2000`,values);
  res.json({success:true,followups:r.rows});
});
router.post("/followups", requireFeaturePermission("followups_manage"), async (req,res) => {
  const requestId=Number(req.body.sellRequestId),dueAt=new Date(req.body.dueAt),priority=String(req.body.priority||"MEDIUM").toUpperCase(),note=String(req.body.note||"").trim().slice(0,3000);
  if(!Number.isInteger(requestId)||!Number.isFinite(dueAt.getTime())||!["LOW","MEDIUM","HIGH"].includes(priority))return res.status(400).json({success:false,message:"Choose an application and a valid follow-up date/time."});
  const request=await pool.query("SELECT id,customer_id FROM sell_requests WHERE id=$1",[requestId]);
  if(!request.rows[0])return res.status(404).json({success:false,message:"Application not found."});
  const r=await pool.query("INSERT INTO admin_followups(sell_request_id,customer_id,due_at,priority,note,created_by) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",[requestId,request.rows[0].customer_id,dueAt,priority,note||null,req.session.adminUserId]);
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'FOLLOWUP_CREATED','followup',$2,$3)",[req.session.adminUserId,String(r.rows[0].id),JSON.stringify({sellRequestId:requestId,dueAt,priority})]);
  res.status(201).json({success:true,followup:r.rows[0]});
});
router.patch("/followups/:id", requireFeaturePermission("followups_manage"), async (req,res) => {
  const status=String(req.body.status||"").toUpperCase();
  if(!["PENDING","COMPLETED","CANCELLED"].includes(status))return res.status(400).json({success:false,message:"Invalid follow-up status."});
  const r=await pool.query("UPDATE admin_followups SET status=$1,completed_by=CASE WHEN $1='COMPLETED' THEN $2 ELSE completed_by END,completed_at=CASE WHEN $1='COMPLETED' THEN now() ELSE NULL END,updated_at=now() WHERE id=$3 RETURNING *",[status,req.session.adminUserId,req.params.id]);
  if(!r.rows[0])return res.status(404).json({success:false,message:"Follow-up not found."});
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'FOLLOWUP_UPDATED','followup',$2,$3)",[req.session.adminUserId,String(req.params.id),JSON.stringify({status})]);
  res.json({success:true,followup:r.rows[0]});
});

router.get("/purchases", requireFeaturePermission("purchases_view"), async (req,res) => {
  const r=await pool.query(`SELECT p.*,c.customer_id,c.full_name,c.mobile_number,i.inventory_status,i.repair_cost,i.other_cost,i.resale_price,i.sold_at
    FROM sell_purchases p LEFT JOIN customers c ON c.id=p.customer_id LEFT JOIN sell_inventory i ON i.purchase_id=p.id
    ORDER BY p.purchased_at DESC LIMIT 2000`);
  res.json({success:true,purchases:r.rows});
});
router.post("/purchases", requireFeaturePermission("purchases_manage"), async (req,res) => {
  const sellRequestId=Number(req.body.sellRequestId),purchasePrice=Number(req.body.purchasePrice),paymentStatus=String(req.body.paymentStatus||"PENDING").toUpperCase();
  if(!Number.isInteger(sellRequestId)||!Number.isFinite(purchasePrice)||purchasePrice<0||!["PENDING","PAID","PARTIAL","REFUNDED"].includes(paymentStatus))return res.status(400).json({success:false,message:"Choose an application and enter a valid purchase price."});
  const client=await pool.connect();
  try{
    await client.query("BEGIN");
    const reqRow=await client.query("SELECT r.id,r.request_id,r.customer_id,r.device_details,r.request_status FROM sell_requests r WHERE r.id=$1 FOR UPDATE",[sellRequestId]);
    if(!reqRow.rows[0]){await client.query("ROLLBACK");return res.status(404).json({success:false,message:"Sell application not found."});}
    const d=reqRow.rows[0].device_details||{};
    const identifierLast4=String(req.body.deviceIdentifierLast4||"").trim();
    if(identifierLast4&&!/^[A-Za-z0-9]{4}$/.test(identifierLast4)){await client.query("ROLLBACK");return res.status(400).json({success:false,message:"Enter only the last 4 characters of the IMEI/serial number."});}
    const p=await client.query(`INSERT INTO sell_purchases(sell_request_id,customer_id,request_id_snapshot,brand,model,storage,purchase_price,payment_status,payment_method,notes,created_by,accessories_received,device_identifier_last4)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [sellRequestId,reqRow.rows[0].customer_id,reqRow.rows[0].request_id,String(d.brand||"Unknown"),String(d.model||"Unknown"),String(d.storage||""),purchasePrice,paymentStatus,String(req.body.paymentMethod||"").slice(0,40)||null,String(req.body.notes||"").slice(0,3000)||null,req.session.adminUserId,String(req.body.accessoriesReceived||"").slice(0,1000)||null,identifierLast4||null]);
    await client.query("INSERT INTO sell_inventory(purchase_id,updated_by) VALUES($1,$2)",[p.rows[0].id,req.session.adminUserId]);
    await client.query("UPDATE sell_requests SET request_status='Purchased',updated_at=now() WHERE id=$1",[sellRequestId]);
    await client.query("INSERT INTO sell_request_status_history(sell_request_id,old_status,new_status,reason) VALUES($1,$2,'Purchased','Purchase recorded in admin dashboard')",[sellRequestId,reqRow.rows[0].request_status]);
    await audit(client,req.session.adminUserId,"PURCHASE_RECORDED","sell_purchase",p.rows[0].id,{sellRequestId,purchasePrice});
    await client.query("COMMIT");res.status(201).json({success:true,purchase:p.rows[0]});
  }catch(e){await client.query("ROLLBACK");if(e.code==="23505")return res.status(409).json({success:false,message:"A purchase record already exists for this application."});throw e;}finally{client.release();}
});
router.get("/inventory", requireFeaturePermission("inventory_view"), async (req,res) => {
  const r=await pool.query(`SELECT i.*,p.brand,p.model,p.storage,p.purchase_price,p.purchased_at,p.payment_status,p.request_id_snapshot,p.device_identifier_last4,p.accessories_received,EXTRACT(DAY FROM now()-p.purchased_at)::int AS days_in_stock,c.full_name,c.mobile_number
    FROM sell_inventory i JOIN sell_purchases p ON p.id=i.purchase_id LEFT JOIN customers c ON c.id=p.customer_id
    ORDER BY i.updated_at DESC LIMIT 2000`);
  res.json({success:true,inventory:r.rows});
});
router.patch("/inventory/:id", requireFeaturePermission("inventory_manage"), async (req,res) => {
  const status=String(req.body.status||"").toUpperCase(),repair=Number(req.body.repairCost??0),other=Number(req.body.otherCost??0),resale=req.body.resalePrice===""||req.body.resalePrice==null?null:Number(req.body.resalePrice),notes=String(req.body.notes||"").slice(0,3000);
  if(!["INSPECTION","REPAIR","READY","SOLD","WRITTEN_OFF"].includes(status)||!Number.isFinite(repair)||repair<0||!Number.isFinite(other)||other<0||(resale!==null&&(!Number.isFinite(resale)||resale<0)))return res.status(400).json({success:false,message:"Check inventory status and cost amounts."});
  const r=await pool.query("UPDATE sell_inventory SET inventory_status=$1,repair_cost=$2,other_cost=$3,resale_price=$4,sold_at=CASE WHEN $1='SOLD' THEN COALESCE(sold_at,now()) ELSE NULL END,condition_notes=$5,updated_by=$6,updated_at=now() WHERE id=$7 RETURNING *",[status,repair,other,resale,notes||null,req.session.adminUserId,req.params.id]);
  if(!r.rows[0])return res.status(404).json({success:false,message:"Inventory item not found."});
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'INVENTORY_UPDATED','sell_inventory',$2,$3)",[req.session.adminUserId,String(req.params.id),JSON.stringify({status,repair,other,resale})]);
  res.json({success:true,item:r.rows[0]});
});
router.get("/expenses", requireFeaturePermission("finance_view"), async (req,res) => {
  const r=await pool.query("SELECT e.*,p.request_id_snapshot,p.brand,p.model FROM sell_expenses e LEFT JOIN sell_purchases p ON p.id=e.purchase_id ORDER BY e.expense_date DESC,e.id DESC LIMIT 2000");
  res.json({success:true,expenses:r.rows});
});
router.post("/expenses", requireFeaturePermission("finance_manage"), async (req,res) => {
  const category=String(req.body.category||"").trim().slice(0,80),amount=Number(req.body.amount),purchaseId=req.body.purchaseId?Number(req.body.purchaseId):null,date=String(req.body.date||"").trim(),description=String(req.body.description||"").slice(0,2000);
  if(!category||!Number.isFinite(amount)||amount<0|| (purchaseId!==null&&!Number.isInteger(purchaseId)))return res.status(400).json({success:false,message:"Enter a category and valid expense amount."});
  const r=await pool.query("INSERT INTO sell_expenses(category,amount,purchase_id,expense_date,description,created_by) VALUES($1,$2,$3,COALESCE(NULLIF($4,'')::date,CURRENT_DATE),$5,$6) RETURNING *",[category,amount,purchaseId,date,description||null,req.session.adminUserId]);
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'EXPENSE_RECORDED','sell_expense',$2,$3)",[req.session.adminUserId,String(r.rows[0].id),JSON.stringify({category,amount,purchaseId})]);
  res.status(201).json({success:true,expense:r.rows[0]});
});
router.get("/finance", requireFeaturePermission("finance_view"), async (req,res) => {
  const r=await pool.query(`SELECT
    COALESCE((SELECT SUM(purchase_price) FROM sell_purchases),0) purchase_spend,
    COALESCE((SELECT SUM(repair_cost+other_cost) FROM sell_inventory),0) repair_and_other_cost,
    COALESCE((SELECT SUM(amount) FROM sell_expenses),0) recorded_expenses,
    COALESCE((SELECT SUM(resale_price) FROM sell_inventory WHERE inventory_status='SOLD'),0) resale_revenue,
    (SELECT COUNT(*)::int FROM sell_inventory WHERE inventory_status<>'SOLD' AND inventory_status<>'WRITTEN_OFF') unsold_units,
    (SELECT COUNT(*)::int FROM sell_inventory WHERE inventory_status='SOLD') sold_units`);
  const soldCosts=await pool.query(`SELECT
    COALESCE(SUM(p.purchase_price),0) purchase_cost_of_sold,
    COALESCE(SUM(i.repair_cost+i.other_cost),0) repair_cost_of_sold,
    COALESCE((SELECT SUM(e.amount) FROM sell_expenses e WHERE e.purchase_id IS NULL OR e.purchase_id IN (SELECT purchase_id FROM sell_inventory WHERE inventory_status='SOLD')),0) expenses_for_realized_profit
    FROM sell_inventory i JOIN sell_purchases p ON p.id=i.purchase_id WHERE i.inventory_status='SOLD'`);
  const x=r.rows[0],realized=soldCosts.rows[0],allCost=Number(x.purchase_spend)+Number(x.repair_and_other_cost)+Number(x.recorded_expenses);
  const realizedCost=Number(realized.purchase_cost_of_sold)+Number(realized.repair_cost_of_sold)+Number(realized.expenses_for_realized_profit);
  res.json({success:true,finance:{...x,total_cost:allCost,realized_cost:realizedCost,net_profit:Number(x.resale_revenue)-realizedCost}});
});
router.get("/partners", requireFeaturePermission("partners_view"), async (req,res) => {
  const r=await pool.query("SELECT * FROM sell_partners ORDER BY created_at DESC");
  res.json({success:true,partners:r.rows});
});
router.post("/partners", requireFeaturePermission("partners_manage"), async (req,res) => {
  const name=String(req.body.name||"").trim().slice(0,160),type=String(req.body.commissionType||"FIXED").toUpperCase(),value=Number(req.body.commissionValue||0);
  if(!name||!["FIXED","PERCENT"].includes(type)||!Number.isFinite(value)||value<0)return res.status(400).json({success:false,message:"Enter a partner name and valid commission."});
  const r=await pool.query("INSERT INTO sell_partners(partner_name,phone,email,city,partner_type,commission_type,commission_value,notes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *",[name,String(req.body.phone||"").slice(0,40)||null,String(req.body.email||"").slice(0,180)||null,String(req.body.city||"").slice(0,120)||null,String(req.body.partnerType||"REFERRAL").slice(0,60),type,value,String(req.body.notes||"").slice(0,2000)||null,req.session.adminUserId]);
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'PARTNER_CREATED','sell_partner',$2,'{}')",[req.session.adminUserId,String(r.rows[0].id)]);
  res.status(201).json({success:true,partner:r.rows[0]});
});
router.patch("/partners/:id", requireFeaturePermission("partners_manage"), async (req,res) => {
  const active=Boolean(req.body.isActive);
  const r=await pool.query("UPDATE sell_partners SET is_active=$1,updated_at=now() WHERE id=$2 RETURNING *",[active,req.params.id]);
  if(!r.rows[0])return res.status(404).json({success:false,message:"Partner not found."});
  res.json({success:true,partner:r.rows[0]});
});
router.get("/visitors", requireFeaturePermission("visitors_view"), async (req,res) => {
  const r=await pool.query(`SELECT COUNT(*)::int events,COUNT(DISTINCT session_key)::int sessions,
    COUNT(*) FILTER(WHERE created_at>=now()-interval '24 hours')::int today_events,
    COUNT(DISTINCT session_key) FILTER(WHERE created_at>=now()-interval '24 hours')::int today_sessions
    FROM sell_visitor_events`);
  const pages=await pool.query("SELECT page_path,COUNT(*)::int views FROM sell_visitor_events GROUP BY page_path ORDER BY views DESC LIMIT 20");
  res.json({success:true,summary:r.rows[0],pages:pages.rows});
});
router.post("/visitor-event", async (req,res) => {
  const event=String(req.body.event||"").trim().slice(0,80),page=String(req.body.page||"").slice(0,300),brand=String(req.body.brand||"").slice(0,100),device=String(req.body.device||"").slice(0,30),session=String(req.body.session||"").slice(0,100);
  if(!["page_view","brand_view","model_view","valuation_start"].includes(event))return res.status(400).json({success:false,message:"Unsupported visitor event."});
  await pool.query("INSERT INTO sell_visitor_events(event_name,page_path,brand,device_type,session_key) VALUES($1,$2,$3,$4,$5)",[event,page||null,brand||null,device||null,session||null]);
  res.status(202).json({success:true});
});
router.get("/permissions", requireAdmin, async (req,res) => {
  const users=await pool.query("SELECT id,full_name,email,role,is_active FROM admin_users ORDER BY full_name");
  const permissions=await pool.query("SELECT * FROM admin_user_permissions ORDER BY admin_user_id,permission_key");
  res.json({success:true,users:users.rows,permissions:permissions.rows});
});
router.put("/permissions/:userId", requireAdmin, async (req,res) => {
  const userId=Number(req.params.userId),permissions=Array.isArray(req.body.permissions)?req.body.permissions:[];
  if(!Number.isInteger(userId)||!permissions.length||permissions.length>40)return res.status(400).json({success:false,message:"Select permission settings."});
  const allowedKeys=new Set(["catalogue_view","catalogue_manage","catalogue_pricing","followups_view","followups_manage","purchases_view","purchases_manage","inventory_view","inventory_manage","finance_view","finance_manage","partners_view","partners_manage","visitors_view","reports_view","audit_view"]);
  const client=await pool.connect();
  try{await client.query("BEGIN");for(const p of permissions){const key=String(p.key||""),allowed=Boolean(p.allowed);if(!allowedKeys.has(key))throw new Error("Unknown permission key.");await client.query("INSERT INTO admin_user_permissions(admin_user_id,permission_key,is_allowed,updated_by) VALUES($1,$2,$3,$4) ON CONFLICT(admin_user_id,permission_key) DO UPDATE SET is_allowed=EXCLUDED.is_allowed,updated_by=EXCLUDED.updated_by,updated_at=now()",[userId,key,allowed,req.session.adminUserId]);}await audit(client,req.session.adminUserId,"PERMISSIONS_UPDATED","admin_user",userId,{permissions});await client.query("COMMIT");res.json({success:true});}catch(e){await client.query("ROLLBACK");res.status(400).json({success:false,message:e.message});}finally{client.release();}
});
router.get("/audit-log", requireFeaturePermission("audit_view"), async (req,res) => {
  const r=await pool.query("SELECT l.*,a.full_name actor_name FROM admin_audit_logs l LEFT JOIN admin_users a ON a.id=l.actor_id ORDER BY l.created_at DESC LIMIT 1000");
  res.json({success:true,logs:r.rows});
});


const operationsReportQueries = {
  purchases: `SELECT p.request_id_snapshot AS request_id,c.customer_id,c.full_name AS customer,p.brand,p.model,p.storage,p.purchase_price,p.payment_status,p.payment_method,p.purchased_at,p.notes
    FROM sell_purchases p LEFT JOIN customers c ON c.id=p.customer_id
    WHERE ($1::date IS NULL OR p.purchased_at::date >= $1) AND ($2::date IS NULL OR p.purchased_at::date <= $2)
    ORDER BY p.purchased_at DESC LIMIT 10000`,
  inventory: `SELECT p.request_id_snapshot AS request_id,p.brand,p.model,p.storage,p.purchase_price,i.inventory_status,i.repair_cost,i.other_cost,i.resale_price,
    CASE WHEN i.resale_price IS NULL THEN NULL ELSE i.resale_price-p.purchase_price-i.repair_cost-i.other_cost END AS device_margin,i.sold_at
    FROM sell_inventory i JOIN sell_purchases p ON p.id=i.purchase_id
    WHERE ($1::date IS NULL OR p.purchased_at::date >= $1) AND ($2::date IS NULL OR p.purchased_at::date <= $2)
    ORDER BY p.purchased_at DESC LIMIT 10000`,
  expenses: `SELECT e.expense_date,e.category,e.amount,p.request_id_snapshot AS request_id,p.brand,p.model,e.description
    FROM sell_expenses e LEFT JOIN sell_purchases p ON p.id=e.purchase_id
    WHERE ($1::date IS NULL OR e.expense_date >= $1) AND ($2::date IS NULL OR e.expense_date <= $2)
    ORDER BY e.expense_date DESC LIMIT 10000`,
  followups: `SELECT f.due_at,f.priority,f.status,r.request_id,c.customer_id,c.full_name,c.mobile_number,f.note,f.completed_at
    FROM admin_followups f JOIN sell_requests r ON r.id=f.sell_request_id JOIN customers c ON c.id=f.customer_id
    WHERE ($1::date IS NULL OR f.due_at::date >= $1) AND ($2::date IS NULL OR f.due_at::date <= $2)
    ORDER BY f.due_at DESC LIMIT 10000`,
  partners: `SELECT partner_name,phone,email,city,partner_type,commission_type,commission_value,is_active,created_at
    FROM sell_partners ORDER BY created_at DESC LIMIT 10000`,
  monthly_purchases: `SELECT date_trunc('month',p.purchased_at)::date AS month,p.brand,p.model,COUNT(*)::int AS purchases,COALESCE(SUM(p.purchase_price),0) AS purchase_spend
    FROM sell_purchases p WHERE ($1::date IS NULL OR p.purchased_at::date >= $1) AND ($2::date IS NULL OR p.purchased_at::date <= $2)
    GROUP BY date_trunc('month',p.purchased_at)::date,p.brand,p.model ORDER BY month DESC,p.brand,p.model LIMIT 10000`,
  brand_model_summary: `SELECT r.device_details->>'brand' AS brand,r.device_details->>'model' AS model,COUNT(*)::int AS applications,
    COUNT(*) FILTER(WHERE r.request_status='Purchased')::int AS purchased,
    COALESCE(SUM(r.quoted_price),0) AS quoted_total,COALESCE(SUM(r.final_price),0) AS final_total
    FROM sell_requests r WHERE r.archived_at IS NULL AND ($1::date IS NULL OR r.created_at::date >= $1) AND ($2::date IS NULL OR r.created_at::date <= $2)
    GROUP BY r.device_details->>'brand',r.device_details->>'model' ORDER BY applications DESC LIMIT 10000`,
  city_summary: `SELECT c.city,COUNT(r.id)::int AS applications,COUNT(DISTINCT c.id)::int AS customers,
    COUNT(r.id) FILTER(WHERE r.request_status='Purchased')::int AS purchased
    FROM customers c LEFT JOIN sell_requests r ON r.customer_id=c.id AND r.archived_at IS NULL
    WHERE ($1::date IS NULL OR r.created_at::date >= $1) AND ($2::date IS NULL OR r.created_at::date <= $2)
    GROUP BY c.city ORDER BY applications DESC LIMIT 10000`,
  conversion_summary: `SELECT request_status,COUNT(*)::int AS applications,
    ROUND(100.0*COUNT(*)/NULLIF(SUM(COUNT(*)) OVER(),0),1) AS share_percent
    FROM sell_requests WHERE archived_at IS NULL AND ($1::date IS NULL OR created_at::date >= $1) AND ($2::date IS NULL OR created_at::date <= $2)
    GROUP BY request_status ORDER BY applications DESC`,
  daily_applications: `SELECT created_at::date AS application_date,COUNT(*)::int AS applications,
    COUNT(*) FILTER(WHERE request_status='Purchased')::int AS purchased,
    COUNT(*) FILTER(WHERE request_status='Rejected')::int AS rejected
    FROM sell_requests WHERE archived_at IS NULL AND ($1::date IS NULL OR created_at::date >= $1) AND ($2::date IS NULL OR created_at::date <= $2)
    GROUP BY created_at::date ORDER BY application_date DESC LIMIT 10000`,
  profit: `SELECT
    COALESCE(SUM(i.resale_price) FILTER (WHERE i.inventory_status='SOLD'),0) AS resale_revenue,
    COALESCE(SUM(p.purchase_price) FILTER (WHERE i.inventory_status='SOLD'),0) AS purchase_cost_of_sold,
    COALESCE(SUM(i.repair_cost+i.other_cost) FILTER (WHERE i.inventory_status='SOLD'),0) AS repair_cost_of_sold,
    COALESCE((SELECT SUM(e.amount) FROM sell_expenses e WHERE e.purchase_id IS NULL OR e.purchase_id IN (SELECT purchase_id FROM sell_inventory WHERE inventory_status='SOLD')),0) AS realized_expenses,
    COALESCE(SUM(p.purchase_price),0) AS total_purchase_spend,
    COUNT(*) FILTER (WHERE i.inventory_status<>'SOLD' AND i.inventory_status<>'WRITTEN_OFF')::int AS unsold_units,
    COUNT(*) FILTER (WHERE i.inventory_status='SOLD')::int AS sold_units
    FROM sell_inventory i JOIN sell_purchases p ON p.id=i.purchase_id`
};
async function getOperationsReport(type,from,to){
  const sql=operationsReportQueries[type];
  if(!sql)return null;
  const params=type==="partners"||type==="profit"?[]:[from,to];
  const result=await pool.query(sql,params);
  const rows=result.rows.map(row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k,v===null||v===undefined?"NULL":v])));
  if(type==="profit"&&rows[0])rows[0].realized_net_profit=Number(rows[0].resale_revenue)-Number(rows[0].purchase_cost_of_sold)-Number(rows[0].repair_cost_of_sold)-Number(rows[0].realized_expenses);
  return rows;
}
router.get("/reports/operations/:type", requireFeaturePermission("reports_view"), async (req,res) => {
  const type=String(req.params.type||"").toLowerCase(),from=String(req.query.from||"").trim()||null,to=String(req.query.to||"").trim()||null;
  if(!operationsReportQueries[type])return res.status(404).json({success:false,message:"Unknown business report type."});
  if((from&&!/^\d{4}-\d{2}-\d{2}$/.test(from))||(to&&!/^\d{4}-\d{2}-\d{2}$/.test(to))||(from&&to&&from>to))return res.status(400).json({success:false,message:"Enter a valid report date range."});
  const rows=await getOperationsReport(type,from,to);
  res.json({success:true,type,rows,columns:rows.length?Object.keys(rows[0]):[]});
});
router.get("/reports/operations/:type/export/:format", requireFeaturePermission("reports_view"), async (req,res) => {
  const type=String(req.params.type||"").toLowerCase(),format=String(req.params.format||"").toLowerCase(),from=String(req.query.from||"").trim()||null,to=String(req.query.to||"").trim()||null;
  if(!operationsReportQueries[type])return res.status(404).json({success:false,message:"Unknown business report type."});
  if(!["xlsx","pdf"].includes(format))return res.status(400).json({success:false,message:"Only Excel and PDF exports are supported."});
  if((from&&!/^\d{4}-\d{2}-\d{2}$/.test(from))||(to&&!/^\d{4}-\d{2}-\d{2}$/.test(to))||(from&&to&&from>to))return res.status(400).json({success:false,message:"Enter a valid report date range."});
  const rows=await getOperationsReport(type,from,to),columns=rows.length?Object.keys(rows[0]):Object.keys(operationsReportQueries).includes(type)?["No records"]:[],filename="sellex-"+type+"-report";
  if(format==="xlsx"){
    const ExcelJS=require("exceljs"),book=new ExcelJS.Workbook(),sheet=book.addWorksheet("SellEx "+type);
    sheet.columns=columns.map(k=>({header:k.replace(/_/g," ").toUpperCase(),key:k,width:Math.min(38,Math.max(14,k.length+5))}));
    if(rows.length){
      for(const row of rows){
        const record={};
        for(const key of columns){
          const value=row[key];
          record[key]=value===null||value===undefined?"NULL":(typeof value==="object"?JSON.stringify(value):value);
        }
        sheet.addRow(record);
      }
    }else{
      sheet.addRow({"No records":"NULL"});
    }
    sheet.getRow(1).font={bold:true};sheet.views=[{state:"frozen",ySplit:1}];
    const buffer=await book.xlsx.writeBuffer();res.setHeader("Content-Type","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");res.setHeader("Content-Disposition",`attachment; filename="${filename}.xlsx"`);return res.send(Buffer.from(buffer));
  }
  const PDFDocument=require("pdfkit"),doc=new PDFDocument({margin:42,size:"A4"});res.setHeader("Content-Type","application/pdf");res.setHeader("Content-Disposition",`attachment; filename="${filename}.pdf"`);doc.pipe(res);
  doc.fontSize(17).text("SellEx — "+type.replace(/_/g," ").toUpperCase()+" REPORT");doc.moveDown(.3).fontSize(8).fillColor("#666").text("Generated "+new Date().toLocaleString("en-IN")+" · "+rows.length+" records");doc.moveDown().fillColor("#171717");
  for(const row of rows){doc.fontSize(8).text(columns.map(k=>k.replace(/_/g," ")+": "+String(row[k]===null||row[k]===undefined?"NULL":typeof row[k]==="object"?JSON.stringify(row[k]):row[k])).join("  |  "),{width:510});doc.moveDown(.4);if(doc.y>745)doc.addPage();}
  doc.end();
});

router.use((err,req,res,next) => {
 console.error("Admin CRM error:",err.message);
 if(res.headersSent) return next(err);
 res.status(500).json({success:false,message:"The request could not be completed."});
});
module.exports = { router, requireCustomer, requireStaff, requireAdmin };
 THEN substring(s.storage_label from '^[0-9]+')::int*1024 ELSE substring(s.storage_label from '^[0-9]+')::int END
  `);
  res.json({success:true,items:r.rows});
});
router.post("/catalogue/models", requireFeaturePermission("catalogue_manage"), async (req,res) => {
  const brand=String(req.body.brand||"").trim(),name=String(req.body.name||"").trim(),image=String(req.body.imageUrl||"").trim(),series=String(req.body.series||"").trim();
  if(!brand||!name) return res.status(400).json({success:false,message:"Choose a brand and enter a model name."});
  const b=await pool.query("SELECT id FROM device_catalog_brands WHERE name=$1",[brand]);
  if(!b.rows[0]) return res.status(404).json({success:false,message:"Brand not found in the catalogue."});
  try {
    const r=await pool.query("INSERT INTO device_catalog_models(brand_id,name,image_url,series,source_name) VALUES($1,$2,$3,$4,'Admin added') ON CONFLICT(brand_id,name) DO UPDATE SET image_url=EXCLUDED.image_url,series=EXCLUDED.series,is_active=true,updated_at=now() RETURNING *",[b.rows[0].id,name,image||null,series||null]);
    await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'CATALOGUE_MODEL_SAVED','device_model',$2,$3)",[req.session.adminUserId,String(r.rows[0].id),JSON.stringify({brand,name})]);
    res.status(201).json({success:true,model:r.rows[0]});
  } catch(e){if(e.code==="23505")return res.status(409).json({success:false,message:"This model already exists."});throw e;}
});
router.post("/catalogue/storages", requireFeaturePermission("catalogue_manage"), async (req,res) => {
  const modelId=Number(req.body.modelId),storage=String(req.body.storage||"").trim();
  if(!Number.isInteger(modelId)||modelId<1||!storage)return res.status(400).json({success:false,message:"Choose a model and enter a storage variant."});
  const r=await pool.query("INSERT INTO device_catalog_storages(model_id,storage_label,source_name) VALUES($1,$2,'Admin added') ON CONFLICT(model_id,storage_label) DO UPDATE SET is_active=true RETURNING *",[modelId,storage]);
  res.status(201).json({success:true,storage:r.rows[0]});
});
router.patch("/catalogue/visibility", requireFeaturePermission("catalogue_manage"), async (req,res) => {
  const type=String(req.body.type||""),id=Number(req.body.id),active=Boolean(req.body.isActive);
  const tables={brand:"device_catalog_brands",model:"device_catalog_models",storage:"device_catalog_storages"};
  if(!tables[type]||!Number.isInteger(id)||id<1)return res.status(400).json({success:false,message:"Invalid catalogue item."});
  const r=await pool.query("UPDATE "+tables[type]+" SET is_active=$1"+(type==="brand"||type==="model"?" ,updated_at=now()":"")+" WHERE id=$2 RETURNING id,is_active",[active,id]);
  if(!r.rows[0])return res.status(404).json({success:false,message:"Catalogue item not found."});
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'CATALOGUE_VISIBILITY_CHANGED',$2,$3,$4)",[req.session.adminUserId,type,String(id),JSON.stringify({is_active:active})]);
  res.json({success:true,item:r.rows[0]});
});
router.post("/catalogue/prices/bulk", requireFeaturePermission("catalogue_pricing"), async (req,res) => {
  const items=Array.isArray(req.body.items)?req.body.items:[];
  const note=String(req.body.note||"").trim().slice(0,500);
  if(!items.length||items.length>1000)return res.status(400).json({success:false,message:"Select between 1 and 1000 model/storage variants."});
  const client=await pool.connect();let saved=0;
  try{
    await client.query("BEGIN");
    for(const item of items){
      const brand=String(item.brand||"").trim(),model=String(item.model||"").trim(),storage=String(item.storage||"").trim(),price=Number(item.getUpto);
      if(!brand||!model||!Number.isFinite(price)||price<0)throw new Error("Every selected variant needs a valid non-negative price.");
      const result=await client.query(`INSERT INTO device_model_prices(brand,model,storage,get_upto,created_by,updated_by,change_note)
        VALUES($1,$2,$3,$4,$5,$5,$6)
        ON CONFLICT(brand,model,storage) DO UPDATE SET get_upto=EXCLUDED.get_upto,is_active=true,updated_by=EXCLUDED.updated_by,updated_at=now(),change_note=EXCLUDED.change_note
        RETURNING id`,[brand,model,storage,price,req.session.adminUserId,note||null]);
      await audit(client,req.session.adminUserId,"BASE_PRICE_UPDATED","device_model_price",result.rows[0].id,{brand,model,storage,getUpto:price,note});
      saved++;
    }
    await client.query("COMMIT");res.json({success:true,saved});
  }catch(e){await client.query("ROLLBACK");res.status(400).json({success:false,message:e.message||"Could not save prices."});}finally{client.release();}
});

router.get("/followups", requireFeaturePermission("followups_view"), async (req,res) => {
  const status=String(req.query.status||"").toUpperCase();
  const values=[];let where="1=1";
  if(["PENDING","COMPLETED","CANCELLED"].includes(status)){values.push(status);where+=" AND f.status=$1";}
  const r=await pool.query(`SELECT f.*,r.request_id,r.request_status,c.customer_id,c.full_name,c.mobile_number,c.email,c.city,
    r.device_details FROM admin_followups f JOIN sell_requests r ON r.id=f.sell_request_id
    JOIN customers c ON c.id=f.customer_id WHERE ${where} ORDER BY f.due_at ASC LIMIT 2000`,values);
  res.json({success:true,followups:r.rows});
});
router.post("/followups", requireFeaturePermission("followups_manage"), async (req,res) => {
  const requestId=Number(req.body.sellRequestId),dueAt=new Date(req.body.dueAt),priority=String(req.body.priority||"MEDIUM").toUpperCase(),note=String(req.body.note||"").trim().slice(0,3000);
  if(!Number.isInteger(requestId)||!Number.isFinite(dueAt.getTime())||!["LOW","MEDIUM","HIGH"].includes(priority))return res.status(400).json({success:false,message:"Choose an application and a valid follow-up date/time."});
  const request=await pool.query("SELECT id,customer_id FROM sell_requests WHERE id=$1",[requestId]);
  if(!request.rows[0])return res.status(404).json({success:false,message:"Application not found."});
  const r=await pool.query("INSERT INTO admin_followups(sell_request_id,customer_id,due_at,priority,note,created_by) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",[requestId,request.rows[0].customer_id,dueAt,priority,note||null,req.session.adminUserId]);
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'FOLLOWUP_CREATED','followup',$2,$3)",[req.session.adminUserId,String(r.rows[0].id),JSON.stringify({sellRequestId:requestId,dueAt,priority})]);
  res.status(201).json({success:true,followup:r.rows[0]});
});
router.patch("/followups/:id", requireFeaturePermission("followups_manage"), async (req,res) => {
  const status=String(req.body.status||"").toUpperCase();
  if(!["PENDING","COMPLETED","CANCELLED"].includes(status))return res.status(400).json({success:false,message:"Invalid follow-up status."});
  const r=await pool.query("UPDATE admin_followups SET status=$1,completed_by=CASE WHEN $1='COMPLETED' THEN $2 ELSE completed_by END,completed_at=CASE WHEN $1='COMPLETED' THEN now() ELSE NULL END,updated_at=now() WHERE id=$3 RETURNING *",[status,req.session.adminUserId,req.params.id]);
  if(!r.rows[0])return res.status(404).json({success:false,message:"Follow-up not found."});
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'FOLLOWUP_UPDATED','followup',$2,$3)",[req.session.adminUserId,String(req.params.id),JSON.stringify({status})]);
  res.json({success:true,followup:r.rows[0]});
});

router.get("/purchases", requireFeaturePermission("purchases_view"), async (req,res) => {
  const r=await pool.query(`SELECT p.*,c.customer_id,c.full_name,c.mobile_number,i.inventory_status,i.repair_cost,i.other_cost,i.resale_price,i.sold_at
    FROM sell_purchases p LEFT JOIN customers c ON c.id=p.customer_id LEFT JOIN sell_inventory i ON i.purchase_id=p.id
    ORDER BY p.purchased_at DESC LIMIT 2000`);
  res.json({success:true,purchases:r.rows});
});
router.post("/purchases", requireFeaturePermission("purchases_manage"), async (req,res) => {
  const sellRequestId=Number(req.body.sellRequestId),purchasePrice=Number(req.body.purchasePrice),paymentStatus=String(req.body.paymentStatus||"PENDING").toUpperCase();
  if(!Number.isInteger(sellRequestId)||!Number.isFinite(purchasePrice)||purchasePrice<0||!["PENDING","PAID","PARTIAL","REFUNDED"].includes(paymentStatus))return res.status(400).json({success:false,message:"Choose an application and enter a valid purchase price."});
  const client=await pool.connect();
  try{
    await client.query("BEGIN");
    const reqRow=await client.query("SELECT r.id,r.request_id,r.customer_id,r.device_details,r.request_status FROM sell_requests r WHERE r.id=$1 FOR UPDATE",[sellRequestId]);
    if(!reqRow.rows[0]){await client.query("ROLLBACK");return res.status(404).json({success:false,message:"Sell application not found."});}
    const d=reqRow.rows[0].device_details||{};
    const identifierLast4=String(req.body.deviceIdentifierLast4||"").trim();
    if(identifierLast4&&!/^[A-Za-z0-9]{4}$/.test(identifierLast4)){await client.query("ROLLBACK");return res.status(400).json({success:false,message:"Enter only the last 4 characters of the IMEI/serial number."});}
    const p=await client.query(`INSERT INTO sell_purchases(sell_request_id,customer_id,request_id_snapshot,brand,model,storage,purchase_price,payment_status,payment_method,notes,created_by,accessories_received,device_identifier_last4)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [sellRequestId,reqRow.rows[0].customer_id,reqRow.rows[0].request_id,String(d.brand||"Unknown"),String(d.model||"Unknown"),String(d.storage||""),purchasePrice,paymentStatus,String(req.body.paymentMethod||"").slice(0,40)||null,String(req.body.notes||"").slice(0,3000)||null,req.session.adminUserId,String(req.body.accessoriesReceived||"").slice(0,1000)||null,identifierLast4||null]);
    await client.query("INSERT INTO sell_inventory(purchase_id,updated_by) VALUES($1,$2)",[p.rows[0].id,req.session.adminUserId]);
    await client.query("UPDATE sell_requests SET request_status='Purchased',updated_at=now() WHERE id=$1",[sellRequestId]);
    await client.query("INSERT INTO sell_request_status_history(sell_request_id,old_status,new_status,reason) VALUES($1,$2,'Purchased','Purchase recorded in admin dashboard')",[sellRequestId,reqRow.rows[0].request_status]);
    await audit(client,req.session.adminUserId,"PURCHASE_RECORDED","sell_purchase",p.rows[0].id,{sellRequestId,purchasePrice});
    await client.query("COMMIT");res.status(201).json({success:true,purchase:p.rows[0]});
  }catch(e){await client.query("ROLLBACK");if(e.code==="23505")return res.status(409).json({success:false,message:"A purchase record already exists for this application."});throw e;}finally{client.release();}
});
router.get("/inventory", requireFeaturePermission("inventory_view"), async (req,res) => {
  const r=await pool.query(`SELECT i.*,p.brand,p.model,p.storage,p.purchase_price,p.purchased_at,p.payment_status,p.request_id_snapshot,p.device_identifier_last4,p.accessories_received,EXTRACT(DAY FROM now()-p.purchased_at)::int AS days_in_stock,c.full_name,c.mobile_number
    FROM sell_inventory i JOIN sell_purchases p ON p.id=i.purchase_id LEFT JOIN customers c ON c.id=p.customer_id
    ORDER BY i.updated_at DESC LIMIT 2000`);
  res.json({success:true,inventory:r.rows});
});
router.patch("/inventory/:id", requireFeaturePermission("inventory_manage"), async (req,res) => {
  const status=String(req.body.status||"").toUpperCase(),repair=Number(req.body.repairCost??0),other=Number(req.body.otherCost??0),resale=req.body.resalePrice===""||req.body.resalePrice==null?null:Number(req.body.resalePrice),notes=String(req.body.notes||"").slice(0,3000);
  if(!["INSPECTION","REPAIR","READY","SOLD","WRITTEN_OFF"].includes(status)||!Number.isFinite(repair)||repair<0||!Number.isFinite(other)||other<0||(resale!==null&&(!Number.isFinite(resale)||resale<0)))return res.status(400).json({success:false,message:"Check inventory status and cost amounts."});
  const r=await pool.query("UPDATE sell_inventory SET inventory_status=$1,repair_cost=$2,other_cost=$3,resale_price=$4,sold_at=CASE WHEN $1='SOLD' THEN COALESCE(sold_at,now()) ELSE NULL END,condition_notes=$5,updated_by=$6,updated_at=now() WHERE id=$7 RETURNING *",[status,repair,other,resale,notes||null,req.session.adminUserId,req.params.id]);
  if(!r.rows[0])return res.status(404).json({success:false,message:"Inventory item not found."});
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'INVENTORY_UPDATED','sell_inventory',$2,$3)",[req.session.adminUserId,String(req.params.id),JSON.stringify({status,repair,other,resale})]);
  res.json({success:true,item:r.rows[0]});
});
router.get("/expenses", requireFeaturePermission("finance_view"), async (req,res) => {
  const r=await pool.query("SELECT e.*,p.request_id_snapshot,p.brand,p.model FROM sell_expenses e LEFT JOIN sell_purchases p ON p.id=e.purchase_id ORDER BY e.expense_date DESC,e.id DESC LIMIT 2000");
  res.json({success:true,expenses:r.rows});
});
router.post("/expenses", requireFeaturePermission("finance_manage"), async (req,res) => {
  const category=String(req.body.category||"").trim().slice(0,80),amount=Number(req.body.amount),purchaseId=req.body.purchaseId?Number(req.body.purchaseId):null,date=String(req.body.date||"").trim(),description=String(req.body.description||"").slice(0,2000);
  if(!category||!Number.isFinite(amount)||amount<0|| (purchaseId!==null&&!Number.isInteger(purchaseId)))return res.status(400).json({success:false,message:"Enter a category and valid expense amount."});
  const r=await pool.query("INSERT INTO sell_expenses(category,amount,purchase_id,expense_date,description,created_by) VALUES($1,$2,$3,COALESCE(NULLIF($4,'')::date,CURRENT_DATE),$5,$6) RETURNING *",[category,amount,purchaseId,date,description||null,req.session.adminUserId]);
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'EXPENSE_RECORDED','sell_expense',$2,$3)",[req.session.adminUserId,String(r.rows[0].id),JSON.stringify({category,amount,purchaseId})]);
  res.status(201).json({success:true,expense:r.rows[0]});
});
router.get("/finance", requireFeaturePermission("finance_view"), async (req,res) => {
  const r=await pool.query(`SELECT
    COALESCE((SELECT SUM(purchase_price) FROM sell_purchases),0) purchase_spend,
    COALESCE((SELECT SUM(repair_cost+other_cost) FROM sell_inventory),0) repair_and_other_cost,
    COALESCE((SELECT SUM(amount) FROM sell_expenses),0) recorded_expenses,
    COALESCE((SELECT SUM(resale_price) FROM sell_inventory WHERE inventory_status='SOLD'),0) resale_revenue,
    (SELECT COUNT(*)::int FROM sell_inventory WHERE inventory_status<>'SOLD' AND inventory_status<>'WRITTEN_OFF') unsold_units,
    (SELECT COUNT(*)::int FROM sell_inventory WHERE inventory_status='SOLD') sold_units`);
  const soldCosts=await pool.query(`SELECT
    COALESCE(SUM(p.purchase_price),0) purchase_cost_of_sold,
    COALESCE(SUM(i.repair_cost+i.other_cost),0) repair_cost_of_sold,
    COALESCE((SELECT SUM(e.amount) FROM sell_expenses e WHERE e.purchase_id IS NULL OR e.purchase_id IN (SELECT purchase_id FROM sell_inventory WHERE inventory_status='SOLD')),0) expenses_for_realized_profit
    FROM sell_inventory i JOIN sell_purchases p ON p.id=i.purchase_id WHERE i.inventory_status='SOLD'`);
  const x=r.rows[0],realized=soldCosts.rows[0],allCost=Number(x.purchase_spend)+Number(x.repair_and_other_cost)+Number(x.recorded_expenses);
  const realizedCost=Number(realized.purchase_cost_of_sold)+Number(realized.repair_cost_of_sold)+Number(realized.expenses_for_realized_profit);
  res.json({success:true,finance:{...x,total_cost:allCost,realized_cost:realizedCost,net_profit:Number(x.resale_revenue)-realizedCost}});
});
router.get("/partners", requireFeaturePermission("partners_view"), async (req,res) => {
  const r=await pool.query("SELECT * FROM sell_partners ORDER BY created_at DESC");
  res.json({success:true,partners:r.rows});
});
router.post("/partners", requireFeaturePermission("partners_manage"), async (req,res) => {
  const name=String(req.body.name||"").trim().slice(0,160),type=String(req.body.commissionType||"FIXED").toUpperCase(),value=Number(req.body.commissionValue||0);
  if(!name||!["FIXED","PERCENT"].includes(type)||!Number.isFinite(value)||value<0)return res.status(400).json({success:false,message:"Enter a partner name and valid commission."});
  const r=await pool.query("INSERT INTO sell_partners(partner_name,phone,email,city,partner_type,commission_type,commission_value,notes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *",[name,String(req.body.phone||"").slice(0,40)||null,String(req.body.email||"").slice(0,180)||null,String(req.body.city||"").slice(0,120)||null,String(req.body.partnerType||"REFERRAL").slice(0,60),type,value,String(req.body.notes||"").slice(0,2000)||null,req.session.adminUserId]);
  await pool.query("INSERT INTO admin_audit_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'PARTNER_CREATED','sell_partner',$2,'{}')",[req.session.adminUserId,String(r.rows[0].id)]);
  res.status(201).json({success:true,partner:r.rows[0]});
});
router.patch("/partners/:id", requireFeaturePermission("partners_manage"), async (req,res) => {
  const active=Boolean(req.body.isActive);
  const r=await pool.query("UPDATE sell_partners SET is_active=$1,updated_at=now() WHERE id=$2 RETURNING *",[active,req.params.id]);
  if(!r.rows[0])return res.status(404).json({success:false,message:"Partner not found."});
  res.json({success:true,partner:r.rows[0]});
});
router.get("/visitors", requireFeaturePermission("visitors_view"), async (req,res) => {
  const r=await pool.query(`SELECT COUNT(*)::int events,COUNT(DISTINCT session_key)::int sessions,
    COUNT(*) FILTER(WHERE created_at>=now()-interval '24 hours')::int today_events,
    COUNT(DISTINCT session_key) FILTER(WHERE created_at>=now()-interval '24 hours')::int today_sessions
    FROM sell_visitor_events`);
  const pages=await pool.query("SELECT page_path,COUNT(*)::int views FROM sell_visitor_events GROUP BY page_path ORDER BY views DESC LIMIT 20");
  res.json({success:true,summary:r.rows[0],pages:pages.rows});
});
router.post("/visitor-event", async (req,res) => {
  const event=String(req.body.event||"").trim().slice(0,80),page=String(req.body.page||"").slice(0,300),brand=String(req.body.brand||"").slice(0,100),device=String(req.body.device||"").slice(0,30),session=String(req.body.session||"").slice(0,100);
  if(!["page_view","brand_view","model_view","valuation_start"].includes(event))return res.status(400).json({success:false,message:"Unsupported visitor event."});
  await pool.query("INSERT INTO sell_visitor_events(event_name,page_path,brand,device_type,session_key) VALUES($1,$2,$3,$4,$5)",[event,page||null,brand||null,device||null,session||null]);
  res.status(202).json({success:true});
});
router.get("/permissions", requireAdmin, async (req,res) => {
  const users=await pool.query("SELECT id,full_name,email,role,is_active FROM admin_users ORDER BY full_name");
  const permissions=await pool.query("SELECT * FROM admin_user_permissions ORDER BY admin_user_id,permission_key");
  res.json({success:true,users:users.rows,permissions:permissions.rows});
});
router.put("/permissions/:userId", requireAdmin, async (req,res) => {
  const userId=Number(req.params.userId),permissions=Array.isArray(req.body.permissions)?req.body.permissions:[];
  if(!Number.isInteger(userId)||!permissions.length||permissions.length>40)return res.status(400).json({success:false,message:"Select permission settings."});
  const allowedKeys=new Set(["catalogue_view","catalogue_manage","catalogue_pricing","followups_view","followups_manage","purchases_view","purchases_manage","inventory_view","inventory_manage","finance_view","finance_manage","partners_view","partners_manage","visitors_view","reports_view","audit_view"]);
  const client=await pool.connect();
  try{await client.query("BEGIN");for(const p of permissions){const key=String(p.key||""),allowed=Boolean(p.allowed);if(!allowedKeys.has(key))throw new Error("Unknown permission key.");await client.query("INSERT INTO admin_user_permissions(admin_user_id,permission_key,is_allowed,updated_by) VALUES($1,$2,$3,$4) ON CONFLICT(admin_user_id,permission_key) DO UPDATE SET is_allowed=EXCLUDED.is_allowed,updated_by=EXCLUDED.updated_by,updated_at=now()",[userId,key,allowed,req.session.adminUserId]);}await audit(client,req.session.adminUserId,"PERMISSIONS_UPDATED","admin_user",userId,{permissions});await client.query("COMMIT");res.json({success:true});}catch(e){await client.query("ROLLBACK");res.status(400).json({success:false,message:e.message});}finally{client.release();}
});
router.get("/audit-log", requireFeaturePermission("audit_view"), async (req,res) => {
  const r=await pool.query("SELECT l.*,a.full_name actor_name FROM admin_audit_logs l LEFT JOIN admin_users a ON a.id=l.actor_id ORDER BY l.created_at DESC LIMIT 1000");
  res.json({success:true,logs:r.rows});
});


const operationsReportQueries = {
  purchases: `SELECT p.request_id_snapshot AS request_id,c.customer_id,c.full_name AS customer,p.brand,p.model,p.storage,p.purchase_price,p.payment_status,p.payment_method,p.purchased_at,p.notes
    FROM sell_purchases p LEFT JOIN customers c ON c.id=p.customer_id
    WHERE ($1::date IS NULL OR p.purchased_at::date >= $1) AND ($2::date IS NULL OR p.purchased_at::date <= $2)
    ORDER BY p.purchased_at DESC LIMIT 10000`,
  inventory: `SELECT p.request_id_snapshot AS request_id,p.brand,p.model,p.storage,p.purchase_price,i.inventory_status,i.repair_cost,i.other_cost,i.resale_price,
    CASE WHEN i.resale_price IS NULL THEN NULL ELSE i.resale_price-p.purchase_price-i.repair_cost-i.other_cost END AS device_margin,i.sold_at
    FROM sell_inventory i JOIN sell_purchases p ON p.id=i.purchase_id
    WHERE ($1::date IS NULL OR p.purchased_at::date >= $1) AND ($2::date IS NULL OR p.purchased_at::date <= $2)
    ORDER BY p.purchased_at DESC LIMIT 10000`,
  expenses: `SELECT e.expense_date,e.category,e.amount,p.request_id_snapshot AS request_id,p.brand,p.model,e.description
    FROM sell_expenses e LEFT JOIN sell_purchases p ON p.id=e.purchase_id
    WHERE ($1::date IS NULL OR e.expense_date >= $1) AND ($2::date IS NULL OR e.expense_date <= $2)
    ORDER BY e.expense_date DESC LIMIT 10000`,
  followups: `SELECT f.due_at,f.priority,f.status,r.request_id,c.customer_id,c.full_name,c.mobile_number,f.note,f.completed_at
    FROM admin_followups f JOIN sell_requests r ON r.id=f.sell_request_id JOIN customers c ON c.id=f.customer_id
    WHERE ($1::date IS NULL OR f.due_at::date >= $1) AND ($2::date IS NULL OR f.due_at::date <= $2)
    ORDER BY f.due_at DESC LIMIT 10000`,
  partners: `SELECT partner_name,phone,email,city,partner_type,commission_type,commission_value,is_active,created_at
    FROM sell_partners ORDER BY created_at DESC LIMIT 10000`,
  monthly_purchases: `SELECT date_trunc('month',p.purchased_at)::date AS month,p.brand,p.model,COUNT(*)::int AS purchases,COALESCE(SUM(p.purchase_price),0) AS purchase_spend
    FROM sell_purchases p WHERE ($1::date IS NULL OR p.purchased_at::date >= $1) AND ($2::date IS NULL OR p.purchased_at::date <= $2)
    GROUP BY date_trunc('month',p.purchased_at)::date,p.brand,p.model ORDER BY month DESC,p.brand,p.model LIMIT 10000`,
  brand_model_summary: `SELECT r.device_details->>'brand' AS brand,r.device_details->>'model' AS model,COUNT(*)::int AS applications,
    COUNT(*) FILTER(WHERE r.request_status='Purchased')::int AS purchased,
    COALESCE(SUM(r.quoted_price),0) AS quoted_total,COALESCE(SUM(r.final_price),0) AS final_total
    FROM sell_requests r WHERE r.archived_at IS NULL AND ($1::date IS NULL OR r.created_at::date >= $1) AND ($2::date IS NULL OR r.created_at::date <= $2)
    GROUP BY r.device_details->>'brand',r.device_details->>'model' ORDER BY applications DESC LIMIT 10000`,
  city_summary: `SELECT c.city,COUNT(r.id)::int AS applications,COUNT(DISTINCT c.id)::int AS customers,
    COUNT(r.id) FILTER(WHERE r.request_status='Purchased')::int AS purchased
    FROM customers c LEFT JOIN sell_requests r ON r.customer_id=c.id AND r.archived_at IS NULL
    WHERE ($1::date IS NULL OR r.created_at::date >= $1) AND ($2::date IS NULL OR r.created_at::date <= $2)
    GROUP BY c.city ORDER BY applications DESC LIMIT 10000`,
  conversion_summary: `SELECT request_status,COUNT(*)::int AS applications,
    ROUND(100.0*COUNT(*)/NULLIF(SUM(COUNT(*)) OVER(),0),1) AS share_percent
    FROM sell_requests WHERE archived_at IS NULL AND ($1::date IS NULL OR created_at::date >= $1) AND ($2::date IS NULL OR created_at::date <= $2)
    GROUP BY request_status ORDER BY applications DESC`,
  daily_applications: `SELECT created_at::date AS application_date,COUNT(*)::int AS applications,
    COUNT(*) FILTER(WHERE request_status='Purchased')::int AS purchased,
    COUNT(*) FILTER(WHERE request_status='Rejected')::int AS rejected
    FROM sell_requests WHERE archived_at IS NULL AND ($1::date IS NULL OR created_at::date >= $1) AND ($2::date IS NULL OR created_at::date <= $2)
    GROUP BY created_at::date ORDER BY application_date DESC LIMIT 10000`,
  profit: `SELECT
    COALESCE(SUM(i.resale_price) FILTER (WHERE i.inventory_status='SOLD'),0) AS resale_revenue,
    COALESCE(SUM(p.purchase_price) FILTER (WHERE i.inventory_status='SOLD'),0) AS purchase_cost_of_sold,
    COALESCE(SUM(i.repair_cost+i.other_cost) FILTER (WHERE i.inventory_status='SOLD'),0) AS repair_cost_of_sold,
    COALESCE((SELECT SUM(e.amount) FROM sell_expenses e WHERE e.purchase_id IS NULL OR e.purchase_id IN (SELECT purchase_id FROM sell_inventory WHERE inventory_status='SOLD')),0) AS realized_expenses,
    COALESCE(SUM(p.purchase_price),0) AS total_purchase_spend,
    COUNT(*) FILTER (WHERE i.inventory_status<>'SOLD' AND i.inventory_status<>'WRITTEN_OFF')::int AS unsold_units,
    COUNT(*) FILTER (WHERE i.inventory_status='SOLD')::int AS sold_units
    FROM sell_inventory i JOIN sell_purchases p ON p.id=i.purchase_id`
};
async function getOperationsReport(type,from,to){
  const sql=operationsReportQueries[type];
  if(!sql)return null;
  const params=type==="partners"||type==="profit"?[]:[from,to];
  const result=await pool.query(sql,params);
  const rows=result.rows.map(row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k,v===null||v===undefined?"NULL":v])));
  if(type==="profit"&&rows[0])rows[0].realized_net_profit=Number(rows[0].resale_revenue)-Number(rows[0].purchase_cost_of_sold)-Number(rows[0].repair_cost_of_sold)-Number(rows[0].realized_expenses);
  return rows;
}
router.get("/reports/operations/:type", requireFeaturePermission("reports_view"), async (req,res) => {
  const type=String(req.params.type||"").toLowerCase(),from=String(req.query.from||"").trim()||null,to=String(req.query.to||"").trim()||null;
  if(!operationsReportQueries[type])return res.status(404).json({success:false,message:"Unknown business report type."});
  if((from&&!/^\d{4}-\d{2}-\d{2}$/.test(from))||(to&&!/^\d{4}-\d{2}-\d{2}$/.test(to))||(from&&to&&from>to))return res.status(400).json({success:false,message:"Enter a valid report date range."});
  const rows=await getOperationsReport(type,from,to);
  res.json({success:true,type,rows,columns:rows.length?Object.keys(rows[0]):[]});
});
router.get("/reports/operations/:type/export/:format", requireFeaturePermission("reports_view"), async (req,res) => {
  const type=String(req.params.type||"").toLowerCase(),format=String(req.params.format||"").toLowerCase(),from=String(req.query.from||"").trim()||null,to=String(req.query.to||"").trim()||null;
  if(!operationsReportQueries[type])return res.status(404).json({success:false,message:"Unknown business report type."});
  if(!["xlsx","pdf"].includes(format))return res.status(400).json({success:false,message:"Only Excel and PDF exports are supported."});
  if((from&&!/^\d{4}-\d{2}-\d{2}$/.test(from))||(to&&!/^\d{4}-\d{2}-\d{2}$/.test(to))||(from&&to&&from>to))return res.status(400).json({success:false,message:"Enter a valid report date range."});
  const rows=await getOperationsReport(type,from,to),columns=rows.length?Object.keys(rows[0]):Object.keys(operationsReportQueries).includes(type)?["No records"]:[],filename="sellex-"+type+"-report";
  if(format==="xlsx"){
    const ExcelJS=require("exceljs"),book=new ExcelJS.Workbook(),sheet=book.addWorksheet("SellEx "+type);
    sheet.columns=columns.map(k=>({header:k.replace(/_/g," ").toUpperCase(),key:k,width:Math.min(38,Math.max(14,k.length+5))}));
    if(rows.length){
      for(const row of rows){
        const record={};
        for(const key of columns){
          const value=row[key];
          record[key]=value===null||value===undefined?"NULL":(typeof value==="object"?JSON.stringify(value):value);
        }
        sheet.addRow(record);
      }
    }else{
      sheet.addRow({"No records":"NULL"});
    }
    sheet.getRow(1).font={bold:true};sheet.views=[{state:"frozen",ySplit:1}];
    const buffer=await book.xlsx.writeBuffer();res.setHeader("Content-Type","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");res.setHeader("Content-Disposition",`attachment; filename="${filename}.xlsx"`);return res.send(Buffer.from(buffer));
  }
  const PDFDocument=require("pdfkit"),doc=new PDFDocument({margin:42,size:"A4"});res.setHeader("Content-Type","application/pdf");res.setHeader("Content-Disposition",`attachment; filename="${filename}.pdf"`);doc.pipe(res);
  doc.fontSize(17).text("SellEx — "+type.replace(/_/g," ").toUpperCase()+" REPORT");doc.moveDown(.3).fontSize(8).fillColor("#666").text("Generated "+new Date().toLocaleString("en-IN")+" · "+rows.length+" records");doc.moveDown().fillColor("#171717");
  for(const row of rows){doc.fontSize(8).text(columns.map(k=>k.replace(/_/g," ")+": "+String(row[k]===null||row[k]===undefined?"NULL":typeof row[k]==="object"?JSON.stringify(row[k]):row[k])).join("  |  "),{width:510});doc.moveDown(.4);if(doc.y>745)doc.addPage();}
  doc.end();
});

router.use((err,req,res,next) => {
 console.error("Admin CRM error:",err.message);
 if(res.headersSent) return next(err);
 res.status(500).json({success:false,message:"The request could not be completed."});
});
module.exports = { router, requireCustomer, requireStaff, requireAdmin };
