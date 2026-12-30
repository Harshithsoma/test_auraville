import { randomUUID } from "node:crypto";
import { cloudinary } from "../../config/cloudinary";
import { env } from "../../config/env";
import { HttpError } from "../../utils/http-error";

const managedTag = "auraville_managed_v1";
const managedFolder = env.CLOUDINARY_UPLOAD_FOLDER + "/managed-v1";
const managedId = /^aur-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export type UploadedImageResult = {
  url: string;
  secureUrl: string;
  publicId: string;
};

export async function uploadImageToCloudinary(params: {
  buffer: Buffer;
}): Promise<UploadedImageResult> {
  const { buffer } = params;

  return new Promise<UploadedImageResult>((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        public_id: managedFolder + "/aur-" + randomUUID(),
        type: "upload",
        tags: [managedTag],
        timeout: env.EXTERNAL_API_TIMEOUT_MS,
        resource_type: "image",
        overwrite: false
      },
      (error, result) => {
        if (error || !result) {
          reject(
            new HttpError(
              502,
              "Image upload failed",
              undefined,
              "IMAGE_UPLOAD_FAILED"
            )
          );
          return;
        }

        resolve({
          url: result.url,
          secureUrl: result.secure_url,
          publicId: result.public_id
        });
      }
    );

    uploadStream.end(buffer);
  });
}

export async function deleteImageFromCloudinary(publicId: string): Promise<void> {
  const prefix = managedFolder + "/";
  if (!publicId.startsWith(prefix) || !managedId.test(publicId.slice(prefix.length))) {
    throw new HttpError(400, "Only newly managed Auraville images can be deleted here", undefined, "UNMANAGED_IMAGE");
  }
  try {
    const resource = await cloudinary.api.resource(publicId, { resource_type: "image", type: "upload", tags: true, timeout: env.EXTERNAL_API_TIMEOUT_MS });
    if (resource.public_id !== publicId || !Array.isArray(resource.tags) || !resource.tags.includes(managedTag)) {
      throw new HttpError(400, "Image is not registered as an Auraville upload", undefined, "UNMANAGED_IMAGE");
    }
    const options = { resource_type: "image", type: "upload", timeout: env.EXTERNAL_API_TIMEOUT_MS, invalidate: true } as const;
    const result = await cloudinary.uploader.destroy(publicId, options);

    if (result.result !== "ok" && result.result !== "not found") {
      throw new HttpError(
        502,
        "Image delete failed",
        undefined,
        "IMAGE_DELETE_FAILED"
      );
    }
  } catch (error) {
    if (typeof error === "object" && error && ("http_code" in error && error.http_code === 404)) return;
    if (error instanceof HttpError) {
      throw error;
    }

    throw new HttpError(
      502,
      "Image delete failed",
      undefined,
      "IMAGE_DELETE_FAILED"
    );
  }
}
