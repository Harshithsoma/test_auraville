-- Small synthetic catalog used by the existing guarded regression suites.
INSERT INTO "Category" ("id","slug","name","updatedAt")
VALUES ('qual2-c','qual2-c','CI fixture',now());
INSERT INTO "Product" ("id","slug","name","tagline","description","longDescription","price","image","ingredients","benefits","categoryId","updatedAt") VALUES
 ('lab-product-1099','qual2-p','CI fixture','Synthetic','Synthetic','Synthetic',290,'/fixture.webp',ARRAY[]::text[],ARRAY[]::text[],'qual2-c',now()),
 ('qual2-p-other','qual2-p-other','Other CI fixture','Synthetic','Synthetic','Synthetic',290,'/fixture.webp',ARRAY[]::text[],ARRAY[]::text[],'qual2-c',now());
INSERT INTO "ProductVariant" ("id","productId","frontendVariantId","label","unit","price","stock","isActive","updatedAt") VALUES
 ('qual2-v','lab-product-1099','qual2-v','Pack of 1','pack',290,100,true,now()),
 ('qual2-v-other','qual2-p-other','qual2-v-other','Pack of 1','pack',290,100,true,now());
