import { fixtureAccessToken } from "./fixture-access-token";
import assert from "node:assert/strict";
import { confirmTestDatabase } from "./local-test-database";
import { createHmac } from "node:crypto";
import { once } from "node:events";
import { spawn as spawnChild } from "node:child_process";
import http from "node:http";
import test from "node:test";
import type { Prisma, OrderStatus, PaymentStatus } from "@prisma/client";

test("Phase 13B signed confirmation and reconciliation", { timeout: 50_000 }, async t => {
  assert.equal(process.env.RUN_PHASE13B_DB_TESTS, "1");
  await confirmTestDatabase(["auraville_phase13b_lab"]);
  assert.equal(process.env.NODE_ENV, "test");
  const dbUrl = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(dbUrl.pathname, "/auraville_phase13b_lab");
  assert.equal(process.env.RAZORPAY_API_BASE_URL, "http://127.0.0.1:8091");
  const { PrismaClient } = require("@prisma/client") as typeof import("@prisma/client");
  const db = new PrismaClient();
  assert.equal((await db.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`)[0]?.name, "auraville_phase13b_lab");
  const prefix = "p13b-" + Date.now();
  const key = process.env.RAZORPAY_KEY_SECRET;
  const webhookKey = process.env.RAZORPAY_WEBHOOK_SECRET;
  assert.ok(key && webhookKey);
  const signedWebhookKey: string = webhookKey;
  let gate: { id: string; readsLeft: number; reached(): void; release: Promise<void> } | null = null;
  let conflicts = 0;
  let fault: "persist" | "before-commit" | "after-commit" | null = null;
  let failCount = 0;
  Object.assign(globalThis, { prisma: new Proxy(db, {
    get(client, prop) {
      if (prop === "paymentWebhookEvent") return new Proxy(client.paymentWebhookEvent, {
        get(model, field) {
          if (field !== "createMany") return Reflect.get(model, field, model);
          return (args: Prisma.PaymentWebhookEventCreateManyArgs) => {
            if (fault === "persist") {
              fault = null;
              throw new Error("Synthetic persistence unavailable");
            }
            return model.createMany(args);
          };
        }
      });
      if (prop !== "$transaction") return Reflect.get(client, prop, client);
      return async (body: (tx: Prisma.TransactionClient) => Promise<unknown>, opts: { isolationLevel: Prisma.TransactionIsolationLevel }) => {
        try {
          let markedComplete = false;
          const result = await client.$transaction(async tx => {
            const order = new Proxy(tx.order, {
              get(model, field) {
                if (field !== "findUnique") return Reflect.get(model, field, model);
                return async (args: Prisma.OrderFindUniqueArgs) => {
                  const row = await model.findUnique(args);
                  if (gate && args.where.id === gate.id && args.include?.items && --gate.readsLeft === 0) {
                    const hold = gate;
                    gate = null;
                    hold.reached();
                    await hold.release;
                  }
                  return row;
                };
              }
            });
            const webhookLedger = new Proxy(tx.paymentWebhookEvent, {
              get(model, field) {
                if (field !== "update") return Reflect.get(model, field, model);
                return (args: Prisma.PaymentWebhookEventUpdateArgs) => {
                  if (args.data.processedAt) {
                    markedComplete = true;
                    if (fault === "before-commit" || failCount > 0) {
                      fault = null;
                      if (failCount > 0) failCount--;
                      throw new Error("Synthetic failure after financial writes but before commit");
                    }
                  }
                  return model.update(args);
                };
              }
            });
            return body(new Proxy(tx, { get: (model, field) => field === "order" ? order :
                field === "paymentWebhookEvent" ? webhookLedger : Reflect.get(model, field, model) }));
          }, opts);
          if (markedComplete && fault === "after-commit") {
            fault = null;
            throw new Error("Synthetic loss of commit response");
          }
          return result;
        } catch (error) {
          if ((error as { code?: string }).code === "P2034") conflicts++;
          throw error;
        }
      };
    }
  }) });
  const { createApp } = require("../src/app") as typeof import("../src/app");
  const { issueGuestCheckoutToken } = require("../src/modules/payments/guest-checkout") as typeof import("../src/modules/payments/guest-checkout");
  const app = createApp().listen(0,"127.0.0.1");
  await once(app,"listening");
  const addr = app.address();
  assert.ok(addr && typeof addr === "object");
  const api = "http://127.0.0.1:" + addr.port;
  type Evidence = { id: string; order_id: string; amount: number; currency: string; status: string; captured: boolean; method: string; amount_refunded: number };
  const evidence = new Map<string,Evidence | number | "timeout">();
  let lookups = 0;
  const stub = http.createServer((req,res) => {
    assert.equal(req.method,"GET");
    assert.ok(req.url?.startsWith("/v1/payments/"));
    lookups++;
    const value = evidence.get(req.url!.split("/").at(-1)!);
    if (value === "timeout") return;
    res.writeHead(typeof value === "number" ? value : value ? 200 : 404, {"Content-Type":"application/json"})
      .end(JSON.stringify(typeof value === "object" ? value : {}));
  }).listen(8091,"127.0.0.1");
  await once(stub,"listening");
  const owner = await db.user.create({data:{email:prefix+"-owner@example.invalid"}});
  const other = await db.user.create({data:{email:prefix+"-other@example.invalid"}});
  const headersFor = async (u: typeof owner) => ({Authorization:"Bearer "+await fixtureAccessToken(db, u)});
  const variant = await db.productVariant.findFirstOrThrow({where:{productId:"lab-product-1099",isActive:true},include:{product:true}});
  const initialStock = variant.stock;
  await db.productVariant.update({where:{id:variant.id},data:{stock:Math.max(initialStock,30)}});
  let sequence = 0;
  type Fixture = Awaited<ReturnType<typeof make>>;
  async function make(name: string, guest = false) {
    const id = prefix+"-"+name, rp = "order_"+id, pay = "pay_"+id;
    const coupon=await db.coupon.create({data:{code:id,type:"FLAT",discountValue:10,usageLimit:2}});
    await db.order.create({data:{
      id, userId:guest?null:owner.id, email:owner.email!, name:"Synthetic buyer", phone:"9000000000",
      addressLine1:"Fixture address", city:"Chennai", pincode:"600001", originalSubtotal:300, subtotal:300,
      baseSavings:0,couponCode:coupon.code,couponDiscount:10,gst:0,shipping:0,total:290,razorpayOrderId:rp,
      items:{create:{productId:variant.productId,variantDbId:variant.id,variantId:variant.frontendVariantId,slug:variant.product.slug,
        name:variant.product.name,image:variant.product.image,variantLabel:variant.label,unitPrice:300,quantity:1,lineTotal:300}},
      payment:{create:{razorpayOrderId:rp,amount:29000,currency:"INR"}}
    }});
    const entity = {id:pay,order_id:rp,amount:29000,currency:"INR",status:"captured",captured:true,method:"upi",amount_refunded:0};
    evidence.set(pay,entity);
    return {id,rp,pay,coupon:coupon.id,entity,guest};
  }
  const signature = (rp: string,pay: string) => createHmac("sha256",key).update(rp+"|"+pay).digest("hex");
  async function verify(f: Fixture, opts: { actor?: "none"|"other"; badSignature?: boolean; rp?: string; pay?: string; guestToken?: string } = {}) {
    const rp=opts.rp??f.rp,pay=opts.pay??f.pay;
    const r=await fetch(api+"/payments/verify",{method:"POST",headers:{"Content-Type":"application/json",
      ...(opts.actor==="none"||f.guest?{}:await headersFor(opts.actor==="other"?other:owner))},
      body:JSON.stringify({orderId:f.id,razorpayOrderId:rp,razorpayPaymentId:pay,
        razorpaySignature:opts.badSignature?"invalid":signature(rp,pay),guestCheckoutToken:opts.guestToken})});
    return {status:r.status,body:await r.json() as {data?:{status?:string;cartReconciled?:boolean};error?:{code?:string}}};
  }
  async function webhook(f: Fixture, opts: { id?: string; event?: string; entity?: Partial<Evidence>; badSignature?: boolean } = {}) {
    const id=opts.id??prefix+"-hook-"+(++sequence);
    const event=opts.event??"payment.captured";
    const body=JSON.stringify({event,payload:{payment:{entity:{...f.entity,...opts.entity}}}});
    const r=await fetch(api+"/payments/webhook/razorpay",{method:"POST",headers:{"Content-Type":"application/json",
      "x-razorpay-event-id":id,"x-razorpay-signature":opts.badSignature?"invalid":createHmac("sha256",signedWebhookKey).update(body).digest("hex")},body});
    const row=await db.paymentWebhookEvent.findUnique({where:{razorpayEventId:id}});
    return {id,status:r.status,processed:Boolean(row?.processedAt),body:await r.json() as {data?:{idempotent?:boolean};error?:{code?:string}}};
  }
  const state = async (f: Fixture) => ({
    order:await db.order.findUniqueOrThrow({where:{id:f.id},include:{payment:true,items:true}}),
    stock:(await db.productVariant.findUniqueOrThrow({where:{id:variant.id}})).stock,
    used:(await db.coupon.findUniqueOrThrow({where:{id:f.coupon}})).usedCount,
    usage:await db.couponUsage.count({where:{orderId:f.id}}),
    notifications:await db.reviewRequestToken.count({where:{orderId:f.id}})
  });
  const assertPaid = async (f: Fixture, before: Awaited<ReturnType<typeof state>>, orderStatus: OrderStatus = "confirmed") => {
    const paid=await state(f);
    assert.deepEqual([paid.order.status,paid.order.payment?.status,paid.order.payment?.razorpayPaymentId,paid.stock,paid.used,paid.usage,paid.notifications],
      [orderStatus,"paid",f.pay,before.stock-1,1,1,0]);
    assert.deepEqual(paid.order.items,before.order.items);
    return paid;
  };

  const { ingestWebhook } = require("../src/modules/payments/webhook-ledger") as typeof import("../src/modules/payments/webhook-ledger");
  const { recoverPaymentWebhooks, processRazorpayWebhook } = require("../src/modules/payments/payments.service") as typeof import("../src/modules/payments/payments.service");
  const { getOrderPaymentMethod } = require("../src/modules/payments/payment-method") as typeof import("../src/modules/payments/payment-method");
  const signed = (id: string, event: unknown) => {
    const rawBody = Buffer.from(JSON.stringify(event));
    return { rawBody, eventIdHeader: id, signatureHeader: createHmac("sha256", signedWebhookKey).update(rawBody).digest("hex") };
  };
  const capture = (entity: Evidence) => ({ event: "payment.captured", payload: { payment: { entity } } });
  const ledger = (id: string) => db.paymentWebhookEvent.findUniqueOrThrow({ where: { razorpayEventId: id } });
  const recoveryMeta = (payload: Prisma.JsonValue) =>
    (payload as { auravilleRecoveryV1: { state: string; attempts: number } }).auravilleRecoveryV1;
  const makeDue = (id: string) => db.$executeRaw`
    UPDATE "PaymentWebhookEvent"
    SET payload = jsonb_set(payload::jsonb, '{auravilleRecoveryV1,nextAttemptAt}', '"2000-01-01T00:00:00.000Z"')
    WHERE "razorpayEventId" = ${id}
  `;
  function worker() {
    return new Promise<{ completed: number; unavailable: number }>((resolve, reject) => {
      const child = spawnChild(process.execPath, ["--import", "tsx", "scripts/recover-payment-webhooks.ts", "--retry"],
        { stdio: ["ignore", "pipe", "ignore"] });
      let output = "";
      child.stdout.on("data", chunk => { output += chunk; });
      child.once("error", reject);
      child.once("close", code => {
        if (code !== 0) return reject(new Error("Isolated recovery worker did not exit successfully"));
        try { resolve(JSON.parse(output.trimEnd().split("\n").at(-2)!)); } catch (error) { reject(error); }
      });
    });
  }

  try {
    await t.test("failed persistence is not acknowledged; signed redelivery commits once", async () => {
      const f = await make("storage-outage"), before = await state(f), id = prefix + "-storage";
      fault = "persist";
      assert.equal((await webhook(f, { id })).status, 500);
      assert.equal(await db.paymentWebhookEvent.count({ where: { razorpayEventId: id } }), 0);
      assert.deepEqual(await state(f), before);
      assert.equal((await webhook(f, { id })).status, 200);
      await assertPaid(f, before);
    });
    await t.test("durable receipt survives process replacement; external workers and webhook contend", async () => {
      const f = await make("restart"), before = await state(f), n = lookups, id = prefix + "-restart";
      await ingestWebhook(signed(id, { event: "payment.captured", payload: { payment: { entity: {
        ...f.entity, email: "omitted@example.invalid", vpa: "omitted@fixture", card: { last4: "9999" }
      } } } }));
      const pending = await ledger(id);
      assert.equal(pending.processedAt, null);
      assert.doesNotMatch(JSON.stringify(pending.payload), /omitted|last4/);
      assert.deepEqual(await state(f), before);
      const workers = await Promise.all([worker(), worker()]);
      assert.ok(workers.some(result => result.completed > 0));
      const paid = await assertPaid(f, before);
      assert.equal(paid.order.fulfillmentStage, "order_placed");
      assert.equal(getOrderPaymentMethod(paid.order.payment), "upi");
      assert.deepEqual([paid.order.total, paid.order.couponDiscount, paid.order.payment?.amount],
        [before.order.total, before.order.couponDiscount, before.order.payment?.amount]);
      assert.equal(lookups, n);

      const racing = await make("handler-worker"), start = await state(racing), raceId = prefix + "-handler-worker";
      await ingestWebhook(signed(raceId, capture(racing.entity)));
      const [redelivery, recovery] = await Promise.all([webhook(racing, { id: raceId }), worker()]);
      assert.equal(redelivery.status, 200);
      assert.equal(recovery.unavailable, 0);
      await assertPaid(racing, start);
    });
    await t.test("concurrent duplicate deliveries and conflicting event ID preserve one financial commit", async () => {
      const f = await make("duplicate"), before = await state(f), id = prefix + "-duplicate";
      const results = await Promise.all([webhook(f, { id }), webhook(f, { id })]);
      assert.deepEqual(results.map(r => r.status), [200, 200]);
      assert.deepEqual(results.map(r => r.body.data?.idempotent).sort(), [false, true]);
      const saved = await ledger(id);
      assert.equal((await webhook(f, { id, entity: { id: f.pay + "-different" } })).status, 409);
      assert.deepEqual(await ledger(id), saved);
      await assertPaid(f, before);
    });
    await t.test("failure at completion rolls back finance; recovery honors backoff and commits once", async () => {
      const f = await make("rollback"), before = await state(f), id = prefix + "-rollback";
      fault = "before-commit";
      const first = await webhook(f, { id });
      assert.equal(first.status, 503);
      assert.equal(first.processed, false);
      const deferred = await ledger(id);
      assert.equal(recoveryMeta(deferred.payload).state, "retry");
      assert.equal((await webhook(f, { id })).body.error?.code, "WEBHOOK_RETRY_PENDING");
      assert.deepEqual(await ledger(id), deferred);
      assert.deepEqual(await state(f), before);
      await makeDue(id);
      assert.ok((await recoverPaymentWebhooks()).completed >= 1);
      const paid = await assertPaid(f, before);
      assert.equal((await webhook(f, { id })).body.data?.idempotent, true);
      assert.deepEqual(await state(f), paid);
    });
    await t.test("lost commit response and provider redelivery never repeat financial writes", async () => {
      const f = await make("lost-commit"), before = await state(f), id = prefix + "-lost-commit";
      fault = "after-commit";
      assert.equal((await webhook(f, { id })).status, 200);
      const paid = await assertPaid(f, before);
      assert.equal((await webhook(f, { id })).body.data?.idempotent, true);
      assert.deepEqual(await state(f), paid);
    });
    await t.test("automatic attempts are capped; legacy rows require matching signed redelivery", async () => {
      const f = await make("attempt-cap"), before = await state(f), id = prefix + "-attempts";
      failCount = 5;
      assert.equal((await webhook(f, { id })).status, 503);
      for (let i = 0; i < 4; i++) {
        await makeDue(id);
        await recoverPaymentWebhooks();
      }
      const exhausted = await ledger(id);
      assert.deepEqual([recoveryMeta(exhausted.payload).state, recoveryMeta(exhausted.payload).attempts], ["exhausted", 5]);
      assert.equal(exhausted.processedAt, null);
      assert.equal((await webhook(f, { id })).body.data?.idempotent, true);
      assert.deepEqual(await state(f), before);

      const legacy = await make("legacy"), start = await state(legacy), legacyId = prefix + "-legacy";
      await db.paymentWebhookEvent.create({ data: {
        razorpayEventId: legacyId, eventType: "payment.captured", payload: capture(legacy.entity)
      } });
      await recoverPaymentWebhooks();
      assert.equal((await ledger(legacyId)).processedAt, null);
      assert.equal((await webhook(legacy, { id: legacyId, entity: { amount: 1 } })).status, 409);
      assert.equal((await webhook(legacy, { id: legacyId })).status, 200);
      await assertPaid(legacy, start);
    });
    await t.test("refund evidence before confirmation blocks capture; later evidence does not rewrite the winner", async () => {
      const f = await make("refund-notice"), before = await state(f), id = prefix + "-refund";
      const refund = signed(id, { event: "refund.processed", payload: { refund: { entity: {
        id: "refund_" + f.id, payment_id: f.pay, status: "processed", amount: 1000
      } } } });
      await ingestWebhook(refund);
      assert.equal((await webhook(f)).body.error?.code, "PAYMENT_REFUND_REVIEW");
      assert.equal((await verify(f)).body.error?.code, "PAYMENT_REFUND_REVIEW");
      assert.equal((await processRazorpayWebhook(refund)).data.received, true);
      assert.equal((await processRazorpayWebhook(refund)).data.idempotent, true);
      assert.deepEqual(await state(f), before);

      const paid = await make("refund-after"), start = await state(paid);
      assert.equal((await webhook(paid)).status, 200);
      const owned = await assertPaid(paid, start);
      await processRazorpayWebhook(signed(prefix + "-refund-after", { event: "refund.processed", payload: {
        refund: { entity: { payment_id: paid.pay, amount: 29000 } }
      } }));
      assert.deepEqual(await state(paid), owned);
    });
    await t.test("recovery pass selects at most 20 persisted entries and never calls the provider", async () => {
      const n = lookups;
      const payload = { event: "payment.authorized" };
      await Promise.all(Array.from({ length: 21 }, (_, index) => ingestWebhook(signed(prefix + "-cap-" + index, payload))));
      assert.deepEqual([ (await recoverPaymentWebhooks()).selected, (await recoverPaymentWebhooks()).selected ], [20, 1]);
      assert.equal(lookups, n);
    });
    await t.test("browser provider timeout does not mark failure; signed recovery still succeeds", async () => {
      const f = await make("provider-timeout"), before = await state(f), id = prefix + "-timeout", n = lookups;
      evidence.set(f.pay, "timeout");
      const result = await verify(f);
      assert.deepEqual([result.status, result.body.error?.code], [503, "PAYMENT_LOOKUP_UNAVAILABLE"]);
      assert.equal(lookups, n + 1);
      assert.deepEqual(await state(f), before);
      await ingestWebhook(signed(id, capture(f.entity)));
      assert.equal((await recoverPaymentWebhooks()).completed, 1);
      assert.equal(lookups, n + 1);
      await assertPaid(f, before);
    });
    await t.test("simultaneous refund and capture never rewrite a winner or refund automatically", async () => {
      const f = await make("refund-race"), before = await state(f), id = prefix + "-refund-race";
      const eventId = id + "-capture";
      const refund = signed(id, { event: "refund.processed", payload: {
        refund: { entity: { id: "refund_" + f.id, payment_id: f.pay, amount: 29000, status: "processed" } }
      } });
      const [confirmation, notice] = await Promise.all([webhook(f, { id: eventId }), processRazorpayWebhook(refund)]);
      assert.equal(notice.data.received, true);
      assert.equal(recoveryMeta((await ledger(id)).payload).state, "manual");
      if (confirmation.status === 200) await assertPaid(f, before);
      else {
        assert.deepEqual([confirmation.status, confirmation.body.error?.code], [409, "PAYMENT_REFUND_REVIEW"]);
        assert.deepEqual(await state(f), before);
      }
    });
    await t.test("browser first, repeated verification, delayed capture and duplicate delivery",async ()=>{
      const f=await make("browser"),before=await state(f),n=lookups;
      assert.equal((await verify(f)).status,200);
      assert.equal(lookups,n+1);
      const paid=await assertPaid(f,before);
      assert.equal((await verify(f)).status,200);
      assert.equal(lookups,n+1);assert.deepEqual(await state(f),paid);
      const cap=await webhook(f);assert.equal(cap.status,200);assert.ok(cap.processed);
      const after=await state(f);assert.deepEqual((after.order.payment?.rawPayload as {auravilleCapturedMethod:{method:string}}).auravilleCapturedMethod.method,"upi");
      assert.equal((await webhook(f,{id:cap.id})).body.data?.idempotent,true);
      assert.equal((await verify(f)).status,200);assert.equal(lookups,n+1);
      assert.deepEqual(await state(f),after);
    });
    await t.test("webhook first, lost response retry, shipped fulfillment and late failure",async ()=>{
      const f=await make("webhook"),before=await state(f),n=lookups;
      assert.equal((await webhook(f)).status,200);
      assert.equal((await verify(f)).status,200); // The first successful response can be discarded.
      assert.equal((await verify(f)).status,200);
      await db.order.update({where:{id:f.id},data:{status:"shipped",fulfillmentStage:"shipped"}});
      const shipped=await assertPaid(f,before,"shipped");
      assert.equal((await webhook(f,{event:"payment.failed",entity:{id:f.pay+"-other",status:"failed",method:"wallet"}})).status,200);
      assert.equal((await verify(f)).body.data?.status,"shipped");
      assert.equal(lookups,n);assert.deepEqual(await state(f),shipped);
    });
    await t.test("transient provider failure and genuine authorized/failed attempts",async ()=>{
      for(const [label,provider,code,status] of [
        ["temporary",503,"PAYMENT_LOOKUP_UNAVAILABLE",503],["authorized","authorized","PAYMENT_CAPTURE_PENDING",409],
        ["failed","failed","PAYMENT_FAILED",409]
      ] as const){
        const f=await make(label),before=await state(f);
        evidence.set(f.pay,typeof provider==="number"?provider:{...f.entity,status:provider,captured:false});
        const actual=await verify(f);
        assert.deepEqual([actual.status,actual.body.error?.code],[status,code]);
        assert.deepEqual(await state(f),before);
        if(label==="temporary"){assert.equal((await webhook(f)).status,200);assert.equal((await verify(f)).status,200);await assertPaid(f,before);}
        if(label==="failed"){
          assert.equal((await webhook(f,{event:"payment.failed",entity:{status:"failed"}})).status,200);
          assert.equal((await state(f)).order.status,"payment_failed");
          assert.equal((await webhook(f)).status,200);await assertPaid(f,before);
        }
      }
    });
    for(const competitor of ["webhook","browser","failure webhook"] as const)await t.test("controlled concurrent browser and "+competitor,async ()=>{
      const f=await make("race-"+competitor.replace(" ", "-")),before=await state(f),previous=conflicts;
      let reached!:()=>void,release!:()=>void;
      const entered=new Promise<void>(r=>{reached=r;});
      // The second read is after provider evidence, inside the write-capable transaction.
      gate={id:f.id,readsLeft:2,reached,release:new Promise<void>(r=>{release=r;})};
      const first=verify(f);
      try {
        await Promise.race([entered,first.then(()=>{throw Error("gate not reached");})]);
        const second=competitor==="browser"?verify(f):competitor==="failure webhook"
          ?webhook(f,{event:"payment.failed",entity:{id:f.pay+"-failed",status:"failed",captured:false,method:"card"}}):webhook(f);
        assert.equal((await second).status,200);
      } finally {release();gate=null;}
      assert.equal((await first).status,200);
      assert.equal(conflicts-previous,1);
      await assertPaid(f,before);
    });
    await t.test("guest context, unauthorized account, signatures and mismatched identifiers",async ()=>{
      const guest=await make("guest",true), otherGuest=await make("guest-other",true), f=await make("security");
      const accountBefore=await state(f),guestBefore=await state(guest),n=lookups;
      assert.equal((await verify(f,{actor:"other"})).status,404);
      assert.equal((await verify(f,{actor:"none"})).status,404);
      assert.equal((await verify(f,{badSignature:true})).status,400);
      assert.equal((await webhook(f,{badSignature:true})).status,400);
      assert.equal((await verify(f,{rp:guest.rp})).status,400);
      assert.equal((await verify(guest)).status,404);
      assert.equal((await verify(guest,{guestToken:issueGuestCheckoutToken(otherGuest.id,otherGuest.rp)})).status,404);
      assert.equal(lookups,n);
      assert.deepEqual(await state(f),accountBefore);assert.deepEqual(await state(guest),guestBefore);
      assert.equal((await verify(guest,{guestToken:issueGuestCheckoutToken(guest.id,guest.rp)})).status,200);
      const paidGuest=await assertPaid(guest,guestBefore);
      assert.equal((await verify(guest,{guestToken:issueGuestCheckoutToken(otherGuest.id,otherGuest.rp)})).status,404);
      assert.equal((await verify(guest,{guestToken:issueGuestCheckoutToken(guest.id,guest.rp),badSignature:true})).status,400);
      assert.deepEqual(await state(guest),paidGuest);
      assert.equal((await verify(f,{pay:guest.pay})).status,409);
      const different=await webhook(guest,{entity:{id:guest.pay+"-other"}});
      assert.equal(different.status,409);assert.equal(different.processed,false);
      assert.match(JSON.stringify((await db.paymentWebhookEvent.findUniqueOrThrow({ where: { razorpayEventId: different.id } })).payload), /PAYMENT_ATTEMPT_CONFLICT/);
      await assertPaid(guest,guestBefore);
      assert.equal((await verify(guest,{guestToken:issueGuestCheckoutToken(guest.id,guest.rp),pay:guest.pay+"-other"})).status,409);
    });
    await t.test("amount, currency, refund, cancellation and absent winning evidence",async ()=>{
      const f=await make("mismatched");
      const before=await state(f);
      assert.equal((await webhook(f,{entity:{amount:28999}})).status,409);
      evidence.set(f.pay,{...f.entity,currency:"USD"});
      assert.equal((await verify(f)).status,409);assert.deepEqual(await state(f),before);
      for(const [status,payment,expected] of [["cancelled","paid",409],["cancelled","refunded",409],["confirmed","paid",409]] as const){
        const g=await make(status+payment);
        await db.order.update({where:{id:g.id},data:{status}});
        await db.payment.update({where:{orderId:g.id},data:{status:payment as PaymentStatus,
          razorpayPaymentId:status==="confirmed"?null:g.pay,razorpaySignature:signature(g.rp,g.pay),rawPayload:{captureConfirmed:true}}});
        const original=await state(g);assert.equal((await verify(g)).status,expected);assert.deepEqual(await state(g),original);
      }
    });
    await t.test("account cart reconciles old purchased row without touching new or other account rows",async ()=>{
      const time=new Date(Date.now()-10000);
      const unrelated=await db.productVariant.findFirstOrThrow({where:{productId:{not:variant.productId},isActive:true}});
      await db.userCartItem.createMany({data:[
        {userId:owner.id,productId:variant.productId,variantId:variant.frontendVariantId,quantity:1,updatedAt:time},
        {userId:other.id,productId:variant.productId,variantId:variant.frontendVariantId,quantity:1,updatedAt:time}
      ]});
      const f=await make("cart");
      await db.userCartItem.create({data:{userId:owner.id,productId:unrelated.productId,variantId:unrelated.frontendVariantId,quantity:1,updatedAt:new Date(Date.now()+1000)}});
      assert.equal((await webhook(f)).status,200);
      assert.equal((await verify(f)).body.data?.cartReconciled,true);
      assert.deepEqual((await db.userCartItem.findMany({where:{userId:owner.id}})).map(i=>i.productId),[unrelated.productId]);
      await db.userCartItem.create({data:{userId:owner.id,productId:variant.productId,variantId:variant.frontendVariantId,quantity:1,updatedAt:new Date(Date.now()+1000)}});
      assert.equal((await verify(f)).status,200);
      assert.equal(await db.userCartItem.count({where:{userId:owner.id}}),2);
      assert.equal(await db.userCartItem.count({where:{userId:other.id}}),1);
    });
  } finally {
    for(const server of [app,stub]){
      server.closeAllConnections();
      await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
    }
    await db.paymentWebhookEvent.deleteMany({where:{razorpayEventId:{startsWith:prefix}}});
    await db.order.deleteMany({where:{id:{startsWith:prefix}}});
    await db.coupon.deleteMany({where:{code:{startsWith:prefix}}});
    await db.user.deleteMany({where:{id:{in:[owner.id,other.id]}}});
    await db.productVariant.update({where:{id:variant.id},data:{stock:initialStock}});
    await db.$disconnect();
  }
});
