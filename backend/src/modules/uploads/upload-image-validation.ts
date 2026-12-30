import sharp from "sharp";
import { HttpError } from "../../utils/http-error";

const maxPixels = 16_000_000;
const maxDimension = 6000;
const maxOutputBytes = 5 * 1024 * 1024;

function acceptedFormat(buffer: Buffer): string | undefined {
  if (buffer.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return "jpeg";
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "png";
  const tag = buffer.toString("ascii", 0, 6);
  if (tag === "GIF87a" || tag === "GIF89a") return "gif";
  if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return "webp";
  if (buffer.toString("ascii", 4, 8) === "ftyp" && ["avif", "mif1"].includes(buffer.toString("ascii", 8, 12))) return "avif";
}

export async function normalizeUploadImage(file: Pick<Express.Multer.File, "buffer" | "mimetype">): Promise<Buffer> {
  const format = acceptedFormat(file.buffer);
  if (!format || file.mimetype !== `image/${format}`) {
    throw new HttpError(400, "Image content does not match its type", undefined, "INVALID_FILE_TYPE");
  }

  try {
    const source = sharp(file.buffer, { failOn: "warning", limitInputPixels: maxPixels, pages: 1 });
    const { width, height, pages, format: decodedFormat, compression } = await source.metadata();
    if ((format === "avif" ? decodedFormat !== "heif" || compression !== "av1" : decodedFormat !== format) ||
        !width || !height || width > maxDimension || height > maxDimension || width * height > maxPixels) {
      throw new HttpError(400, "Unsupported image dimensions or format", undefined, "INVALID_IMAGE");
    }
    if ((pages ?? 1) > 1) {
      throw new HttpError(400, "Upload a still image rather than an animation", undefined, "INVALID_IMAGE");
    }

    // Decode and re-encode rather than forwarding the original bytes or metadata.
    const output = await source.autoOrient().timeout({ seconds: 5 }).toFormat(format as "jpeg" | "png" | "gif" | "webp" | "avif").toBuffer();
    if (output.length > maxOutputBytes) {
      throw new HttpError(400, "Processed image exceeds the size limit", undefined, "FILE_TOO_LARGE");
    }
    return output;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "Image could not be decoded within the upload limits", undefined, "INVALID_IMAGE");
  }
}
