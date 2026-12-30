import { Router, type RequestHandler } from "express";
import multer from "multer";
import { requireAdmin, requireAuth } from "../../middleware/auth.middleware";
import { validateRequest } from "../../middleware/validate.middleware";
import { HttpError } from "../../utils/http-error";
import { deleteImageController, uploadImageController } from "./uploads.controller";
import { deleteImageSchema } from "./uploads.validation";

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif"
]);

// The admin client sends only one file and no multipart text fields.
const imageLimits = { fileSize: MAX_IMAGE_SIZE_BYTES, files: 1, fields: 0, parts: 2, fieldNameSize: 32, fieldArrayIndexLimit: 0 };

const upload = multer({
  storage: multer.memoryStorage(),
  limits: imageLimits,
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_MIME_TYPES.has(file.mimetype)) {
      cb(new HttpError(400, "Unsupported image type", undefined, "INVALID_FILE_TYPE"));
      return;
    }

    cb(null, true);
  }
});

const singleImageUploadMiddleware: RequestHandler = (req, res, next) => {
  upload.single("file")(req, res, (error) => {
    if (!error) {
      next();
      return;
    }

    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
      next(
        new HttpError(
          400,
          "Image file too large",
          { maxBytes: MAX_IMAGE_SIZE_BYTES },
          "FILE_TOO_LARGE"
        )
      );
      return;
    }

    if (error instanceof multer.MulterError) {
      next(new HttpError(400, "Invalid image upload", undefined, "INVALID_MULTIPART"));
      return;
    }

    if (error instanceof HttpError) return next(error);
    next(new HttpError(400, "Malformed multipart image", undefined, "INVALID_MULTIPART"));
  });
};

// Hold at most two upload pipelines, including parser, decoder and provider.
let uploadsInFlight = 0;
const uploadCapacity: RequestHandler = (_req, res, next) => {
  if (uploadsInFlight >= 2) {
    res.set("Retry-After", "5");
    return next(new HttpError(503, "Image uploads are busy; try again shortly", undefined, "UPLOAD_BUSY"));
  }
  uploadsInFlight++;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    uploadsInFlight--;
  };
  res.once("finish", release);
  res.once("close", release);
  next();
};

export const uploadsRouter = Router();

uploadsRouter.post(
  "/admin/uploads/image",
  requireAuth,
  requireAdmin,
  uploadCapacity,
  singleImageUploadMiddleware,
  uploadImageController
);

uploadsRouter.delete(
  "/admin/uploads/image",
  requireAuth,
  requireAdmin,
  validateRequest(deleteImageSchema),
  deleteImageController
);
