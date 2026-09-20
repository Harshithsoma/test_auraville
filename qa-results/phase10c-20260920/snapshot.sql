SELECT 'User',count(*) FROM "User" UNION ALL SELECT 'Product',count(*) FROM "Product" UNION ALL SELECT 'ProductVariant',count(*) FROM "ProductVariant" UNION ALL SELECT 'Order',count(*) FROM "Order" UNION ALL SELECT 'OrderItem',count(*) FROM "OrderItem" UNION ALL SELECT 'Review',count(*) FROM "Review";
SELECT "isVerifiedPurchase",count(*) FROM "Review" GROUP BY 1;
SELECT "userId","productId",count(*) FROM "Review" WHERE "isVerifiedPurchase" GROUP BY 1,2 ORDER BY 1,2;
SELECT id,rating,"reviewCount" FROM "Product" ORDER BY id;
SELECT 'User' as entity,md5(string_agg(row_to_json(t)::text,'' ORDER BY id)) FROM "User" t UNION ALL SELECT 'ProductVariant',md5(string_agg(row_to_json(t)::text,'' ORDER BY id)) FROM "ProductVariant" t UNION ALL SELECT 'Order',md5(string_agg(row_to_json(t)::text,'' ORDER BY id)) FROM "Order" t UNION ALL SELECT 'OrderItem',md5(string_agg(row_to_json(t)::text,'' ORDER BY id)) FROM "OrderItem" t;
SELECT id,md5((to_jsonb(t)-'verifiedRatingKey'-'textStatus')::text) as legacy_hash FROM "Review" t ORDER BY id;
SELECT id,md5((to_jsonb(t)-'rating'-'reviewCount')::text) as legacy_hash FROM "Product" t ORDER BY id;
