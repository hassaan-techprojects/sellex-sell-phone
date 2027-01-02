-- 012: Separate iPhone models and seed the supplied storage-level Get up to prices.
-- Values are the customer's supplied Cashify guide values (including its stated adjustment).
BEGIN;

UPDATE device_catalog_models
SET is_active=false, is_published=false, updated_at=now()
WHERE name IN ('iPhone 15 / 15 Plus','iPhone 16 / 16 Plus');

UPDATE device_catalog_models
SET name='iPhone 17 Air', series='17 Series', updated_at=now()
WHERE name='iPhone Air'
  AND brand_id=(SELECT id FROM device_catalog_brands WHERE name='Apple')
  AND NOT EXISTS (SELECT 1 FROM device_catalog_models x WHERE x.brand_id=device_catalog_models.brand_id AND x.name='iPhone 17 Air');

WITH apple AS (SELECT id FROM device_catalog_brands WHERE name='Apple'),
items AS (
  SELECT * FROM jsonb_to_recordset('[
    {"name":"iPhone 14 Plus","series":"14 Series","storages":{"128GB":32300,"256GB":34500,"512GB":37000}},
    {"name":"iPhone 15","series":"15 Series","storages":{"128GB":50520,"256GB":48000,"512GB":51500}},
    {"name":"iPhone 15 Plus","series":"15 Series","storages":{"128GB":47500,"256GB":50500,"512GB":54000}},
    {"name":"iPhone 16","series":"16 Series","storages":{"128GB":58930,"256GB":61000,"512GB":65500}},
    {"name":"iPhone 16 Plus","series":"16 Series","storages":{"128GB":60000,"256GB":64000,"512GB":68500}},
    {"name":"iPhone 18","series":"18 Series","storages":{"256GB":80500,"512GB":87000}},
    {"name":"iPhone 18 Plus / Air","series":"18 Series","storages":{"256GB":85500,"512GB":92500,"1TB":99500}}
  ]'::jsonb) AS x(name text,series text,storages jsonb)
)
INSERT INTO device_catalog_models(brand_id,name,series,source_name,source_updated_at,is_active,is_published)
SELECT apple.id,items.name,items.series,'Customer supplied iPhone Get up to price guide',now(),true,true FROM apple CROSS JOIN items
ON CONFLICT(brand_id,name) DO UPDATE SET series=EXCLUDED.series,is_active=true,is_published=true,source_name=EXCLUDED.source_name,source_updated_at=now(),updated_at=now();

WITH items AS (
  SELECT * FROM jsonb_to_recordset('[
    {"name":"iPhone 12","series":"12 Series","storages":{"64GB":19110,"128GB":20160,"256GB":21700}},
    {"name":"iPhone 12 Mini","series":"12 Series","storages":{"64GB":16700,"128GB":17800,"256GB":19300}},
    {"name":"iPhone 12 Pro","series":"12 Series","storages":{"128GB":24000,"256GB":25500,"512GB":27300}},
    {"name":"iPhone 12 Pro Max","series":"12 Series","storages":{"128GB":26880,"256GB":28500,"512GB":30500}},
    {"name":"iPhone 13","series":"13 Series","storages":{"128GB":26900,"256GB":28700,"512GB":31000}},
    {"name":"iPhone 13 Mini","series":"13 Series","storages":{"128GB":23000,"256GB":24700,"512GB":26500}},
    {"name":"iPhone 13 Pro","series":"13 Series","storages":{"128GB":34470,"256GB":36500,"512GB":39000,"1TB":41500}},
    {"name":"iPhone 13 Pro Max","series":"13 Series","storages":{"128GB":36200,"256GB":38500,"512GB":41000,"1TB":44000}},
    {"name":"iPhone 14","series":"14 Series","storages":{"128GB":29720,"256GB":32000,"512GB":34500}},
    {"name":"iPhone 14 Plus","series":"14 Series","storages":{"128GB":32300,"256GB":34500,"512GB":37000}},
    {"name":"iPhone 14 Pro","series":"14 Series","storages":{"128GB":43740,"256GB":46300,"512GB":49300,"1TB":52500}},
    {"name":"iPhone 14 Pro Max","series":"14 Series","storages":{"128GB":46120,"256GB":46590,"512GB":50000,"1TB":53500}},
    {"name":"iPhone 15","series":"15 Series","storages":{"128GB":50520,"256GB":48000,"512GB":51500}},
    {"name":"iPhone 15 Plus","series":"15 Series","storages":{"128GB":47500,"256GB":50500,"512GB":54000}},
    {"name":"iPhone 15 Pro","series":"15 Series","storages":{"128GB":62000,"256GB":66150,"512GB":70500,"1TB":75500}},
    {"name":"iPhone 15 Pro Max","series":"15 Series","storages":{"256GB":70660,"512GB":75500,"1TB":81000}},
    {"name":"iPhone 16","series":"16 Series","storages":{"128GB":58930,"256GB":61000,"512GB":65500}},
    {"name":"iPhone 16 Plus","series":"16 Series","storages":{"128GB":60000,"256GB":64000,"512GB":68500}},
    {"name":"iPhone 16 Pro","series":"16 Series","storages":{"128GB":74500,"256GB":79500,"512GB":85000,"1TB":91000}},
    {"name":"iPhone 16 Pro Max","series":"16 Series","storages":{"256GB":85920,"512GB":92000,"1TB":98500}},
    {"name":"iPhone 17","series":"17 Series","storages":{"256GB":68000,"512GB":73500}},
    {"name":"iPhone 17 Air","series":"17 Series","storages":{"256GB":71000,"512GB":76500,"1TB":82500}},
    {"name":"iPhone 17 Pro","series":"17 Series","storages":{"256GB":94500,"512GB":101000,"1TB":108000}},
    {"name":"iPhone 17 Pro Max","series":"17 Series","storages":{"256GB":105000,"512GB":112500,"1TB":120500,"2TB":128500}},
    {"name":"iPhone 18","series":"18 Series","storages":{"256GB":80500,"512GB":87000}},
    {"name":"iPhone 18 Plus / Air","series":"18 Series","storages":{"256GB":85500,"512GB":92500,"1TB":99500}},
    {"name":"iPhone 18 Pro","series":"18 Series","storages":{"256GB":116500,"512GB":124500,"1TB":133000}},
    {"name":"iPhone 18 Pro Max","series":"18 Series","storages":{"256GB":132500,"512GB":141500,"1TB":151000,"2TB":160500}}
  ]'::jsonb) AS x(name text,series text,storages jsonb)
),
models AS (
  SELECT m.id,m.name FROM device_catalog_models m
  JOIN device_catalog_brands b ON b.id=m.brand_id
  JOIN items i ON i.name=m.name
  WHERE b.name='Apple'
),
variants AS (
  SELECT models.id AS model_id,models.name,kv.key AS storage,kv.value::numeric AS price
  FROM models JOIN items ON items.name=models.name
  CROSS JOIN LATERAL jsonb_each_text(items.storages) kv
)
INSERT INTO device_catalog_storages(model_id,storage_label,source_name,source_updated_at,is_active)
SELECT model_id,storage,'Customer supplied iPhone Get up to price guide',now(),true FROM variants
ON CONFLICT(model_id,storage_label) DO UPDATE SET is_active=true,source_name=EXCLUDED.source_name,source_updated_at=now();

WITH items AS (
  SELECT * FROM jsonb_to_recordset('[
    {"name":"iPhone 12","storages":{"64GB":19110,"128GB":20160,"256GB":21700}},
    {"name":"iPhone 12 Mini","storages":{"64GB":16700,"128GB":17800,"256GB":19300}},
    {"name":"iPhone 12 Pro","storages":{"128GB":24000,"256GB":25500,"512GB":27300}},
    {"name":"iPhone 12 Pro Max","storages":{"128GB":26880,"256GB":28500,"512GB":30500}},
    {"name":"iPhone 13","storages":{"128GB":26900,"256GB":28700,"512GB":31000}},
    {"name":"iPhone 13 Mini","storages":{"128GB":23000,"256GB":24700,"512GB":26500}},
    {"name":"iPhone 13 Pro","storages":{"128GB":34470,"256GB":36500,"512GB":39000,"1TB":41500}},
    {"name":"iPhone 13 Pro Max","storages":{"128GB":36200,"256GB":38500,"512GB":41000,"1TB":44000}},
    {"name":"iPhone 14","storages":{"128GB":29720,"256GB":32000,"512GB":34500}},
    {"name":"iPhone 14 Plus","storages":{"128GB":32300,"256GB":34500,"512GB":37000}},
    {"name":"iPhone 14 Pro","storages":{"128GB":43740,"256GB":46300,"512GB":49300,"1TB":52500}},
    {"name":"iPhone 14 Pro Max","storages":{"128GB":46120,"256GB":46590,"512GB":50000,"1TB":53500}},
    {"name":"iPhone 15","storages":{"128GB":50520,"256GB":48000,"512GB":51500}},
    {"name":"iPhone 15 Plus","storages":{"128GB":47500,"256GB":50500,"512GB":54000}},
    {"name":"iPhone 15 Pro","storages":{"128GB":62000,"256GB":66150,"512GB":70500,"1TB":75500}},
    {"name":"iPhone 15 Pro Max","storages":{"256GB":70660,"512GB":75500,"1TB":81000}},
    {"name":"iPhone 16","storages":{"128GB":58930,"256GB":61000,"512GB":65500}},
    {"name":"iPhone 16 Plus","storages":{"128GB":60000,"256GB":64000,"512GB":68500}},
    {"name":"iPhone 16 Pro","storages":{"128GB":74500,"256GB":79500,"512GB":85000,"1TB":91000}},
    {"name":"iPhone 16 Pro Max","storages":{"256GB":85920,"512GB":92000,"1TB":98500}},
    {"name":"iPhone 17","storages":{"256GB":68000,"512GB":73500}},
    {"name":"iPhone 17 Air","storages":{"256GB":71000,"512GB":76500,"1TB":82500}},
    {"name":"iPhone 17 Pro","storages":{"256GB":94500,"512GB":101000,"1TB":108000}},
    {"name":"iPhone 17 Pro Max","storages":{"256GB":105000,"512GB":112500,"1TB":120500,"2TB":128500}},
    {"name":"iPhone 18","storages":{"256GB":80500,"512GB":87000}},
    {"name":"iPhone 18 Plus / Air","storages":{"256GB":85500,"512GB":92500,"1TB":99500}},
    {"name":"iPhone 18 Pro","storages":{"256GB":116500,"512GB":124500,"1TB":133000}},
    {"name":"iPhone 18 Pro Max","storages":{"256GB":132500,"512GB":141500,"1TB":151000,"2TB":160500}}
  ]'::jsonb) AS x(name text,storages jsonb)
),
variants AS (
  SELECT items.name,kv.key AS storage,kv.value::numeric AS price
  FROM items CROSS JOIN LATERAL jsonb_each_text(items.storages) kv
)
INSERT INTO device_model_prices(brand,model,storage,get_upto,is_active,change_note)
SELECT 'Apple',name,storage,price,true,'Customer supplied iPhone Get up to price guide' FROM variants
ON CONFLICT(brand,model,storage) DO UPDATE SET get_upto=EXCLUDED.get_upto,is_active=true,change_note=EXCLUDED.change_note,updated_at=now();

UPDATE device_catalog_models m
SET is_active=true,is_published=true,updated_at=now()
FROM device_catalog_brands b
WHERE b.id=m.brand_id AND b.name='Apple'
  AND m.name IN ('iPhone 12','iPhone 12 Mini','iPhone 12 Pro','iPhone 12 Pro Max','iPhone 13','iPhone 13 Mini','iPhone 13 Pro','iPhone 13 Pro Max','iPhone 14','iPhone 14 Plus','iPhone 14 Pro','iPhone 14 Pro Max','iPhone 15','iPhone 15 Plus','iPhone 15 Pro','iPhone 15 Pro Max','iPhone 16','iPhone 16 Plus','iPhone 16 Pro','iPhone 16 Pro Max','iPhone 17','iPhone 17 Air','iPhone 17 Pro','iPhone 17 Pro Max','iPhone 18','iPhone 18 Plus / Air','iPhone 18 Pro','iPhone 18 Pro Max');

COMMIT;
