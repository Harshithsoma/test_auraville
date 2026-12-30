import { Router } from "express";
import { catalogListRateLimiter, catalogSearchRateLimiter } from "../../middleware/rate-limit.middleware";
import { validateRequest } from "../../middleware/validate.middleware";
import { catalogSearchController, getProductBySlugController, listProductsController } from "./products.controller";
import { catalogSearchSchema, getProductBySlugSchema, listProductsSchema } from "./products.validation";

export const productsRouter = Router();

productsRouter.get("/catalog/search", catalogSearchRateLimiter, validateRequest(catalogSearchSchema), catalogSearchController);
productsRouter.get("/products", catalogListRateLimiter, validateRequest(listProductsSchema), listProductsController);
productsRouter.get("/products/:slug", validateRequest(getProductBySlugSchema), getProductBySlugController);
