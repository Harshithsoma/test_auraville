import assert from "node:assert/strict";
import { once } from "node:events";
import { Writable } from "node:stream";
import test from "node:test";
import sharp from "sharp";
import { confirmTestDatabase } from "./local-test-database";
import { fixtureAccessToken } from "./fixture-access-token";

test("patched upload dependency preserves authorization and the single-image contract", { timeout: 20_000 }, async () => {
  assert.equal(process.env.RUN_BATCH2_DB_TESTS, "1");
  await confirmTestDatabase(["auraville_phase14a_lab"]);
  const { prisma } = await import("../src/prisma/prisma.service");
  const { cloudinary } = await import("../src/config/cloudinary");
  const { createApp } = await import("../src/app");
  const prefix = "batch2-upload-" + Date.now();
  const customer = await prisma.user.create({ data: { email: prefix + "-user@example.invalid" } });
  const administrator = await prisma.user.create({ data: { email: prefix + "-admin@example.invalid", role: "ADMIN" } });
  const admin = await fixtureAccessToken(prisma, administrator);
  const user = await fixtureAccessToken(prisma, customer);
  const original = cloudinary.uploader.upload_stream;
  const accepted: Buffer[] = [];
  cloudinary.uploader.upload_stream = ((_options: unknown, callback: (e: null, r: object) => void) =>
    new Writable({
      write(chunk: Buffer, _encoding, next) { accepted.push(chunk); next(); },
      final(next) {
        callback(null, { url: "https://example.invalid/image.png", secure_url: "https://example.invalid/image.png", public_id: "fixture" });
        next();
      }
    })) as unknown as typeof original;

  const server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const fixture = await sharp({ create: { width: 4, height: 3, channels: 3, background: "#427738" } }).png().toBuffer();
  const upload = async (token?: string, mode: "good" | "type" | "size" | "fields" | "empty" = "good") => {
    const data = new FormData();
    if (mode === "fields") data.append("caption", "unexpected metadata");
    if (mode !== "empty") {
      data.append("file", new Blob([mode === "size" ? Buffer.alloc(5 * 1024 * 1024 + 1) : fixture],
        { type: mode === "type" ? "text/plain" : "image/png" }), "fixture.png");
    }
    const response = await fetch("http://127.0.0.1:" + address.port + "/admin/uploads/image", {
      method: "POST", headers: token ? { authorization: "Bearer " + token } : {}, body: data
    });
    return { status: response.status, body: await response.json() as { error?: { code?: string }; data?: { publicId: string } } };
  };
  try {
    assert.equal((await upload()).status, 401);
    assert.equal((await upload(user)).status, 403);
    assert.equal((await upload(admin, "type")).body.error?.code, "INVALID_FILE_TYPE");
    assert.equal((await upload(admin, "size")).body.error?.code, "FILE_TOO_LARGE");
    assert.equal((await upload(admin, "fields")).body.error?.code, "INVALID_MULTIPART");
    assert.equal((await upload(admin, "empty")).status, 400);
    assert.deepEqual(accepted, []);
    const result = await upload(admin);
    assert.equal(result.status, 201);
    assert.equal(result.body.data?.publicId, "fixture");
    assert.equal((await sharp(Buffer.concat(accepted)).metadata()).width, 4);
  } finally {
    cloudinary.uploader.upload_stream = original;
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await prisma.user.deleteMany({ where: { id: { in: [customer.id, administrator.id] } } });
    await prisma.$disconnect();
  }
});
