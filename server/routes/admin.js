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
    pool.query(`SELECT (SELECT COUNT(*) FROM customers) customers,(SELECT COUNT(*) FROM sell_requests WHERE archived_at IS NULL) applications,(SELECT COUNT(*) FROM sell_requests WHERE archived_at IS NULL AND request_status='New') new_applications,(SELECT COUNT(*) FROM sell_requests WHERE archived_at IS NULL AND request_status='Purchased') purchased`),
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

router.use((err,req,res,next) => {
 console.error("Admin CRM error:",err.message);
 if(res.headersSent) return next(err);
 res.status(500).json({success:false,message:"The request could not be completed."});
});
module.exports = { router, requireCustomer, requireStaff, requireAdmin };
