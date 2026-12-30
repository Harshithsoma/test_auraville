import { fixtureAccessToken } from "./fixture-access-token";
import assert from "node:assert/strict";
import { confirmTestDatabase } from "./local-test-database";
import { createHmac } from "node:crypto";
import { once } from "node:events";
import test, { type TestContext } from "node:test";
import type { OrderFulfillmentStage, OrderStatus, PaymentStatus, Prisma } from "@prisma/client";

async function main(t: TestContext) {
  assert.equal(process.env.RUN_PHASE13A_DB_TESTS, "1");
  await confirmTestDatabase(["auraville_phase13a_lab"]);
  assert.equal(process.env.NODE_ENV, "test");
  const target = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(target.pathname, "/auraville_phase13a_lab");
  assert.equal(process.env.RAZORPAY_API_BASE_URL, "http://127.0.0.1:8091");

  const { PrismaClient } = require("@prisma/client") as typeof import("@prisma/client");
  const db = new PrismaClient();
  const [identity] = await db.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  assert.equal(identity?.name, target.pathname.slice(1));
  const stamp = "p13a-" + Date.now();
  const secrets = process.env.RAZORPAY_WEBHOOK_SECRET;
  assert.ok(secrets);
  const marker = "synthetic-instrument-not-for-client";
  type Gate = { providerOrder: string; path: "capture" | "failure"; reached: () => void; release: Promise<void> };
  let gate: Gate | undefined;
  let serializationConflicts = 0;
  // Pause after a real transaction read to force overlap without altering production hooks.
  Object.assign(globalThis, { prisma: new Proxy(db, {
    get(client, key) {
      if (key !== "$transaction") return Reflect.get(client, key, client);
      return async (callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options: { isolationLevel: Prisma.TransactionIsolationLevel }) => {
        try {
          return await client.$transaction(async (tx) => {
            const order = new Proxy(tx.order, {
              get(model, property) {
                if (property !== "findUnique") return Reflect.get(model, property, model);
                return async (args: Prisma.OrderFindUniqueArgs) => {
                  const value = await model.findUnique(args);
                  const current = gate;
                  const path = args.include?.items ? "capture" : "failure";
                  if (current && args.where.razorpayOrderId === current.providerOrder && current.path === path) {
                    gate = undefined;
                    current.reached();
                    await current.release;
                  }
                  return value;
                };
              }
            });
            return callback(new Proxy(tx, { get: (model, property) => property === "order" ? order : Reflect.get(model, property, model) }));
          }, options);
        } catch (error) {
          if ((error as { code?: string })?.code === "P2034") serializationConflicts++;
          throw error;
        }
      };
    }
  }) });
  const { createApp } = require("../src/app") as typeof import("../src/app");
  const server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const web = `http://127.0.0.1:${addr.port}`;
  const owner = await db.user.findUniqueOrThrow({ where: { id: "lab-customer" } });
  const admin = await db.user.findUniqueOrThrow({ where: { id: "lab-admin" } });
  const other = await db.user.create({ data: { email: stamp + "@example.invalid", name: "Isolated order viewer" } });
  const variant = await db.productVariant.findFirstOrThrow({
    where: { productId: "lab-product-1099", isActive: true, stock: { gte: 10 } }, include: { product: true }
  });
  const startStock = variant.stock;
  let seq = 0;
  const preserve = process.env.PHASE13A_KEEP_FIXTURES === "1";
  type Fixture = Awaited<ReturnType<typeof fixture>>;

  async function fixture(label: string, orderStatus: OrderStatus = "pending", paymentStatus: PaymentStatus = "created",
    method = "upi", stage?: OrderFulfillmentStage) {
    const id = stamp + "-" + label;
    const razor = "order_" + id, winner = "pay_" + id;
    const terminal = paymentStatus === "paid" || paymentStatus === "refunded";
    const stages: Partial<Record<OrderStatus, OrderFulfillmentStage>> = {
      packed: "processing", shipped: "shipped", out_for_delivery: "out_for_delivery", delivered: "delivered"
    };
    const coupon = await db.coupon.create({data: {code: id, type: "FLAT", discountValue: 10, usedCount: terminal ? 1 : 0, usageLimit: 2}});
    await db.order.create({data: {
      id, userId: owner.id, email: owner.email!, name: "Synthetic order", phone: "9000000000",
      addressLine1: "Fixture address", city: "Chennai", pincode: "600001", originalSubtotal: 300, subtotal: 300, baseSavings: 0,
      couponCode: coupon.code, couponDiscount: 10, gst: 0, shipping: 0, total: 290,
      status: orderStatus, fulfillmentStage: stage ?? stages[orderStatus] ?? "order_placed", razorpayOrderId: razor,
      items: {create: {
        productId: variant.productId, variantDbId: variant.id, variantId: variant.frontendVariantId,
        slug: variant.product.slug, name: variant.product.name, image: variant.product.image, variantLabel: variant.label,
        unitPrice: 300, quantity: 1, lineTotal: 300
      }},
      payment: {create: {
        razorpayOrderId: razor, razorpayPaymentId: terminal ? winner : null, amount: 29000, status: paymentStatus,
        ...(terminal ? {razorpaySignature: createHmac("sha256", secrets!).update(JSON.stringify(signedPayload("payment.captured", razor, winner, method))).digest("hex"), rawPayload: signedPayload("payment.captured", razor, winner, method)} : {})
      }}
    }});
    if (terminal) await db.couponUsage.create({data: {couponId: coupon.id, userId: owner.id, orderId: id, email: owner.email!}});
    return { id, razor, winner, coupon: coupon.id };
  }

  function signedPayload(type: "payment.failed" | "payment.captured", order: string, payment: string, method: string, note?: string) {
    return {event:type,payload:{payment:{entity:{
      id: payment, order_id: order, method, amount: 29000, currency: "INR", status: type === "payment.failed" ? "failed" : "captured",
      vpa: marker, ...(note ? {notes:{orderId:note}} : {})
    }}}};
  }
  async function event(f: Fixture, kind: "failure" | "capture", opt: { id?: string; payment?: string; method?: string; sig?: string; note?: string; provider?: string; entityOrder?: string; missingAttempt?: boolean } = {}) {
    const id = opt.id ?? `${stamp}-evt-${++seq}`;
    const payload = signedPayload(kind === "capture" ? "payment.captured" : "payment.failed",
      opt.provider ?? f.razor, opt.payment ?? f.winner, opt.method ?? (kind === "failure" ? "wallet" : "upi"), opt.note);
    const entity = payload.payload.payment.entity;
    const body = JSON.stringify({event: payload.event, payload: {
      payment: {entity: {...entity, ...(opt.missingAttempt ? {id:undefined} : {})}},
      ...(opt.entityOrder ? {order:{entity:{id:opt.entityOrder}}} : {})
    }});
    const signature = opt.sig ?? createHmac("sha256", secrets!).update(body).digest("hex");
    const response = await fetch(web + "/payments/webhook/razorpay", {
      method:"POST",headers:{"content-type":"application/json","x-razorpay-signature":signature,"x-razorpay-event-id":id},body
    });
    const data = await response.json() as { data?: { received: boolean; idempotent: boolean }; error?: { code?: string } };
    const log = await db.paymentWebhookEvent.findUnique({where:{razorpayEventId:id}});
    return {id, status:response.status, idempotent:data.data?.idempotent, processed: Boolean(log?.processedAt), logged:Boolean(log)};
  }
  const snapshot = async (f: Fixture) => {
    const order = await db.order.findUniqueOrThrow({where:{id:f.id},include:{payment:true,items:true}});
    const stock = (await db.productVariant.findUniqueOrThrow({where:{id:variant.id}})).stock;
    const coupon = await db.coupon.findUniqueOrThrow({where:{id:f.coupon}});
    const usage = await db.couponUsage.count({where:{orderId:f.id}});
    const tokens = await db.reviewRequestToken.count({where:{orderId:f.id}});
    return {order,stock,used:coupon.usedCount,usage,tokens};
  };
  const ack = (result: Awaited<ReturnType<typeof event>>, idempotent = false) => {
    assert.equal(result.status, 200);
    assert.equal(result.processed, true);
    assert.equal(result.idempotent, idempotent);
  };
  const withAuth = async (user: typeof owner) => ({ Authorization: "Bearer " + await fixtureAccessToken(db, user) });
  async function details(f: Fixture, status: PaymentStatus, orderStatus: OrderStatus, method: string | null) {
    for(const [route, user] of [["/orders/",owner],["/admin/orders/",admin]] as const) {
      const r = await fetch(web + route + f.id,{headers:await withAuth(user)});
      assert.equal(r.status,200);
      const body = await r.text();
      assert.ok(!body.includes(marker) && !body.includes('"rawPayload"') && !body.includes('"razorpaySignature"'));
      const {data} = JSON.parse(body);
      assert.equal(data.status,orderStatus);
      assert.equal(data.payment.status,status);
      assert.equal(data.payment.method,method);
      if(route==="/orders/" && orderStatus==="delivered") assert.equal(data.items[0].canRate,true);
    }
  }

  try {
    for (const [label, payment, order, otherAttempt, method] of [
      ["confirmed","paid","confirmed",false,"upi"], ["packed","paid","packed",false,"card"],
      ["shipped","paid","shipped",false,"netbanking"], ["out-for-delivery","paid","out_for_delivery",false,"wallet"],
      ["delivered","paid","delivered",false,"emi"], ["refunded","refunded","cancelled",false,"paylater"],
      ["unrelated-attempt","paid","shipped",true,"upi"]
    ] as const) await t.test("terminal " + label, async () => {
      const f = await fixture(label,order,payment,method);
      const before = await snapshot(f);
      ack(await event(f,"failure",{payment:otherAttempt ? f.winner+"-other" : f.winner}));
      const after = await snapshot(f);
      console.log(JSON.stringify({case:label,payment:[before.order.payment?.status,after.order.payment?.status],
        order:[before.order.status,after.order.status],stock:[before.stock,after.stock],usage:[before.usage,after.usage]}));
      assert.deepEqual(after,before);
      await details(f,payment,order,method);
      if (payment==="refunded") {
        ack(await event(f,"capture",{method}));
        assert.deepEqual(await snapshot(f),before);
      }
    });
    await t.test("genuine failure, identical delivery and distinct attempt", async () => {
      const f=await fixture("genuine");
      const before=await snapshot(f);
      const first=await event(f,"failure",{payment:f.winner+"-1"});
      ack(first);
      const failed=await snapshot(f);
      assert.equal(failed.order.status,"payment_failed");
      assert.equal(failed.order.payment?.status,"failed");
      assert.equal(failed.order.payment?.razorpayPaymentId,null);
      assert.deepEqual([failed.stock,failed.usage,failed.used,failed.tokens,failed.order.items],
        [before.stock,0,0,0,before.order.items]);
      await details(f,"failed","payment_failed","wallet");
      ack(await event(f,"failure",{id:first.id,payment:f.winner+"-1"}),true);
      assert.deepEqual(await snapshot(f),failed);
      ack(await event(f,"failure",{payment:f.winner+"-1"}));
      await details(f,"failed","payment_failed","wallet");
      ack(await event(f,"failure",{payment:f.winner+"-2",method:"netbanking"}));
      const second=await snapshot(f);
      assert.deepEqual([second.stock,second.usage,second.used,second.tokens],[before.stock,0,0,0]);
      await details(f,"failed","payment_failed","netbanking");
    });
    await t.test("failure then valid capture, delayed failure and capture replay", async () => {
      const f=await fixture("retry");
      const before=await snapshot(f);
      ack(await event(f,"failure",{payment:f.winner+"-1"}));
      const capture=await event(f,"capture");
      ack(capture);
      const paid=await snapshot(f);
      assert.deepEqual([paid.order.status,paid.order.payment?.status,paid.order.payment?.razorpayPaymentId,
        paid.stock,paid.used,paid.usage,paid.tokens],["confirmed","paid",f.winner,before.stock-1,1,1,0]);
      assert.deepEqual(paid.order.items,before.order.items);
      ack(await event(f,"failure",{payment:f.winner+"-1"}));
      ack(await event(f,"capture",{id:capture.id}),true);
      ack(await event(f,"capture"));
      assert.deepEqual(await snapshot(f),paid);
      await details(f,"paid","confirmed","upi");
    });
    if (process.env.PHASE13A_BASELINE !== "1") {
      await t.test("real capture, fulfillment snapshot, late failure and capture replay",async () => {
        const f=await fixture("capture-then-shipped");
        const before=await snapshot(f);
        ack(await event(f,"capture",{method:"card"}));
        await db.order.update({where:{id:f.id},data:{status:"shipped",fulfillmentStage:"shipped"}});
        const shipped=await snapshot(f);
        ack(await event(f,"failure",{payment:f.winner+"-not-the-capture"}));
        ack(await event(f,"capture",{method:"wallet"}));
        assert.deepEqual(await snapshot(f),shipped);
        assert.deepEqual([shipped.stock,shipped.used,shipped.usage,shipped.tokens,shipped.order.items],
          [before.stock-1,1,1,0,before.order.items]);
        await details(f,"paid","shipped","card");
      });
      await t.test("protected order or fulfillment stage even with inconsistent unpaid state",async () => {
        for (const [key,status,stage] of [["cancelled","cancelled","order_placed"],
          ["legacy-packed","packed","processing"],["legacy-stage","pending","shipped"]] as const) {
          const f=await fixture(key,status,"created","upi",stage);
          const before=await snapshot(f);
          ack(await event(f,"failure"));
          assert.deepEqual(await snapshot(f),before);
        }
      });
      await t.test("signature, unknown and inconsistent associations, and detail authorization",async () => {
        const f=await fixture("target"), paid=await fixture("other","shipped","paid");
        const before=await snapshot(f), otherBefore=await snapshot(paid);
        const mismatch=await fixture("inconsistent");
        await db.payment.update({where:{orderId:mismatch.id},data:{razorpayOrderId:mismatch.razor+"-mismatch"}});
        const mismatchBefore=await snapshot(mismatch);
        for(const [result,status,logged] of [
          [await event(f,"failure",{sig:"bad"}),400,false],
          [await event(f,"failure",{provider:f.razor+"-unknown"}),404,true],
          [await event(f,"failure",{note:paid.id}),400,true],
          [await event(f,"failure",{entityOrder:paid.razor}),400,false],
          [await event(f,"failure",{payment:paid.winner}),400,true],
          [await event(f,"failure",{missingAttempt:true}),400,false],
          [await event(mismatch,"failure"),400,true]
        ] as const) {
          assert.equal(result.status,status);
          assert.equal(result.logged,logged);
          assert.equal(result.processed,false);
        }
        assert.deepEqual(await snapshot(f),before);
        assert.deepEqual(await snapshot(paid),otherBefore);
        assert.deepEqual(await snapshot(mismatch),mismatchBefore);
        assert.equal((await fetch(web+"/orders/"+paid.id)).status,401);
        assert.equal((await fetch(web+"/orders/"+paid.id,{headers:await withAuth(other)})).status,404);
        assert.equal((await fetch(web+"/admin/orders/"+paid.id,{headers:await withAuth(owner)})).status,403);
      });
      for (const path of ["failure","capture"] as const) await t.test("concurrent " + path + " reads first",async () => {
        const f=await fixture("race-"+path);
        const before=await snapshot(f);
        const conflictsBefore=serializationConflicts;
        let release!: () => void, reached!: () => void;
        const read=new Promise<void>(r=>{reached=r;});
        gate={providerOrder:f.razor,path,reached,release:new Promise<void>(r=>{release=r;})};
        const first=event(f,path);
        try {
          await Promise.race([read,first.then(()=>{throw new Error("Test gate not reached");})]);
          ack(await event(f,path==="capture"?"failure":"capture"));
        } finally { release(); gate=undefined; }
        ack(await first);
        assert.equal(serializationConflicts-conflictsBefore,1);
        const paid=await snapshot(f);
        assert.deepEqual([paid.order.status,paid.order.payment?.status,paid.order.payment?.razorpayPaymentId,
          paid.stock,paid.used,paid.usage,paid.tokens],["confirmed","paid",f.winner,before.stock-1,1,1,0]);
        assert.deepEqual(paid.order.items,before.order.items);
        await details(f,"paid","confirmed","upi");
        console.log(JSON.stringify({case:"race-"+path,conflicts:serializationConflicts-conflictsBefore,
          payment:paid.order.payment?.status,order:paid.order.status,stock:[before.stock,paid.stock],
          used:[before.used,paid.used],usage:[before.usage,paid.usage],reviewTokens:paid.tokens}));
      });
    }
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));
    if (!preserve) {
      await db.paymentWebhookEvent.deleteMany({where:{razorpayEventId:{startsWith:stamp}}});
      await db.order.deleteMany({where:{id:{startsWith:stamp}}});
      await db.coupon.deleteMany({where:{code:{startsWith:stamp}}});
      await db.user.delete({where:{id:other.id}});
      await db.productVariant.update({where:{id:variant.id},data:{stock:startStock}});
    } else console.log("browser fixture prefix: " + stamp);
    await db.$disconnect();
  }
}

test("Phase 13A signed webhook and persisted state", { timeout: 45_000 }, main);
