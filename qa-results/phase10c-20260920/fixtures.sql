\set ON_ERROR_STOP on
INSERT INTO "User" (id,email,"updatedAt") SELECT 'u'||i,'legacy'||i||'@example.invalid',now() FROM generate_series(1,6) i;
INSERT INTO "Category" (id,name,slug,"updatedAt") VALUES ('category','Rehearsal','rehearsal',now());
INSERT INTO "Product" (id,slug,name,tagline,description,"longDescription",price,image,"categoryId",rating,"reviewCount","updatedAt") SELECT 'p'||i,'p'||i,'Product '||i,'test','test','test',100,'/test.png','category',4.9,999,now() FROM generate_series(1,7) i;
INSERT INTO "ProductVariant" (id,"productId","frontendVariantId",label,price,unit,stock,"updatedAt") SELECT 'v'||p||'-'||v,'p'||p,'variant-'||v,'Variant '||v,100,'pack',100,now() FROM generate_series(1,7) p CROSS JOIN generate_series(1,2) v;
INSERT INTO "Order" (id,"userId",email,name,phone,"addressLine1",city,pincode,subtotal,"originalSubtotal","baseSavings","couponDiscount",gst,shipping,total,status,"updatedAt") SELECT 'o'||i,'u'||least(i,6),'legacy'||least(i,6)||'@example.invalid','Test','0000000000','Test only','Test','000000',100,100,0,0,0,0,100,'delivered',now() FROM generate_series(1,7) i;
INSERT INTO "OrderItem" (id,"orderId","productId","variantDbId","variantId",slug,name,image,"variantLabel","unitPrice",quantity,"lineTotal","updatedAt") VALUES
('i1','o1','p1','v1-1','variant-1','p1','Product 1','/test.png','Variant 1',100,1,100,now()),
('i2','o2','p2','v2-1','variant-1','p2','Product 2','/test.png','Variant 1',100,1,100,now()),
('i3','o2','p2','v2-2','variant-2','p2','Product 2','/test.png','Variant 2',100,1,100,now()),
('i4','o3','p3','v3-1','variant-1','p3','Product 3','/test.png','Variant 1',100,1,100,now()),
('i5','o4','p3','v3-2','variant-2','p3','Product 3','/test.png','Variant 2',100,1,100,now()),
('i6','o5','p4','v4-1','variant-1','p4','Product 4','/test.png','Variant 1',100,1,100,now()),
('i7','o6','p4','v4-2','variant-2','p4','Product 4','/test.png','Variant 2',100,1,100,now());
INSERT INTO "Review" (id,"productId","userId","orderId","orderItemId",name,rating,subject,body,"isVerifiedPurchase","isApproved","createdAt","updatedAt") VALUES
('r1','p1','u1','o1','i1','Test',4,'Verified purchase rating','Rated 4 from delivered order.',true,false,'2026-01-01','2026-01-01'),
('r2','p2','u2','o2','i2','Test',3,'Old written review','Old body',true,true,'2026-01-01','2026-01-01'),
('r3','p2','u2','o2','i3','Test',5,'New written review','New body',true,false,'2026-02-01','2026-02-01'),
('r4','p3','u3','o3','i4','Test',4,'Written approved','Body',true,true,'2026-01-01','2026-01-01'),
('r5','p3','u4','o4','i5','Test',2,'Written pending','Body',true,false,'2026-01-01','2026-01-01'),
('r6','p4','u5','o5','i6','Test',1,'Verified purchase rating','Rated 1 from delivered order.',true,false,'2026-01-01','2026-01-01'),
('r7','p4','u6','o6','i7','Test',5,'Written review','Body',true,true,'2026-01-01','2026-01-01'),
('r8',null,null,null,null,'Test',5,'General testimonial','Body',false,true,'2026-01-01','2026-01-01'),
('r9','p6',null,null,null,'Test',5,'General product testimonial','Body',false,false,'2026-01-01','2026-01-01'),
('r10','p7',null,null,null,'Test',5,'Orphan user','Body',true,true,'2026-01-01','2026-01-01'),
('r11',null,'u1',null,null,'Test',5,'Orphan product','Body',true,false,'2026-01-01','2026-01-01'),
('r12','p7','u1',null,null,'Test',3,'Legacy no order','Body',true,true,'2026-01-01','2026-01-01');
