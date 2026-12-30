import assert from "node:assert/strict";
import { confirmTestDatabase } from "./local-test-database";
import { createHmac } from "node:crypto";
import { env } from "../src/config/env";
import { processRazorpayWebhook, verifyPayment } from "../src/modules/payments/payments.service";
import { PrismaClient, Role } from "@prisma/client";
import {
  createReview,
  createVerifiedReviewRating,
  getVerifiedReviewPrompt,
  listApprovedReviews,
  updateVerifiedReviewText
} from "../src/modules/reviews/reviews.service";
import {
  adminApproveReview,
  adminDeleteReview,
  adminListReviews
} from "../src/modules/admin/admin.service";
import { getUserOrderById } from "../src/modules/orders/orders.service";
import { verifiedRateSchema } from "../src/modules/reviews/reviews.validation";

const prisma = new PrismaClient();
const prefix = "phase10b-regression";
const user = (id: string, email: string, name: string) => ({
  id,
  email,
  name,
  phone: null,
  role: Role.USER
});

async function expectCode(run: () => Promise<unknown>, code: string) {
  await assert.rejects(run, (error: unknown) => {
    return Boolean(
      error &&
      typeof error === "object" &&
      "errorCode" in error &&
      (error as { errorCode?: string }).errorCode === code
    );
  });
}

async function createOrder(params: {
  id: string;
  userId: string;
  email: string;
  status: "pending" | "delivered";
  itemSpecs: Array<{ productId: string; variantIndex: number }>;
}) {
  const products = await Promise.all(
    params.itemSpecs.map((item) =>
      prisma.product.findUniqueOrThrow({
        where: { id: item.productId },
        include: { variants: { orderBy: { sortOrder: "asc" } } }
      })
    )
  );

  return prisma.order.create({
    data: {
      id: params.id,
      userId: params.userId,
      email: params.email,
      name: "Phase 10A Tester",
      phone: "9000000000",
      addressLine1: "1 Test Street",
      city: "Chennai",
      state: "Tamil Nadu",
      pincode: "600001",
      country: "India",
      originalSubtotal: 300,
      subtotal: 300,
      baseSavings: 0,
      couponDiscount: 0,
      gst: 0,
      shipping: 0,
      total: 300,
      status: params.status,
      fulfillmentStage: params.status === "delivered" ? "delivered" : "order_placed",
      ...(params.status === "delivered" ? {
        razorpayOrderId: params.id + "-provider",
        payment: { create: {
          razorpayOrderId: params.id + "-provider", razorpayPaymentId: params.id + "-capture",
          razorpaySignature: "fixture", amount: 30000, currency: "INR", status: "paid",
          rawPayload: { source: "verify", captureConfirmed: true }
        } }
      } : {}),
      items: {
        create: params.itemSpecs.map((spec, index) => {
          const product = products[index];
          const variant = product.variants[spec.variantIndex];
          if (!variant) throw new Error("Missing seeded variant");
          return {
            productId: product.id,
            variantDbId: variant.id,
            variantId: variant.frontendVariantId,
            slug: product.slug,
            name: product.name,
            image: product.image,
            variantLabel: variant.label,
            unitPrice: variant.price,
            compareAtPrice: variant.compareAtPrice,
            quantity: 1,
            lineTotal: variant.price
          };
        })
      }
    },
    include: { items: { orderBy: { createdAt: "asc" } } }
  });
}

async function main() {
  assert.equal(process.env.RUN_PHASE10B_DB_TESTS, "1", "Explicit test opt-in required");
  await confirmTestDatabase(["auraville_phase10b_test"]);
  await prisma.reviewRequestToken.deleteMany({ where: { user: { email: { startsWith: prefix } } } });
  await prisma.review.deleteMany({ where: { email: { startsWith: prefix } } });
  await prisma.order.deleteMany({ where: { email: { startsWith: prefix } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });

  const [account1, account2, account3] = await Promise.all([
    prisma.user.create({ data: { email: `${prefix}-1@example.com`, name: "Rating One" } }),
    prisma.user.create({ data: { email: `${prefix}-2@example.com`, name: "Rating Two" } }),
    prisma.user.create({ data: { email: `${prefix}-3@example.com`, name: "General Reviewer" } })
  ]);
  const product1 = "aur-palmyra-health-mix";
  const product2 = "aur-palmyra-sprout-laddu";

  const delivered = await createOrder({
    id: `${prefix}-delivered-1`,
    userId: account1.id,
    email: account1.email,
    status: "delivered",
    itemSpecs: [
      { productId: product1, variantIndex: 0 },
      { productId: product1, variantIndex: 1 }
    ]
  });
  const laterDelivered = await createOrder({
    id: `${prefix}-delivered-2`,
    userId: account1.id,
    email: account1.email,
    status: "delivered",
    itemSpecs: [{ productId: product1, variantIndex: 0 }]
  });
  const pending = await createOrder({
    id: `${prefix}-pending`,
    userId: account1.id,
    email: account1.email,
    status: "pending",
    itemSpecs: [{ productId: product2, variantIndex: 0 }]
  });
  const otherDelivered = await createOrder({
    id: `${prefix}-delivered-other`,
    userId: account2.id,
    email: account2.email,
    status: "delivered",
    itemSpecs: [{ productId: product1, variantIndex: 0 }]
  });

  const first = await createVerifiedReviewRating({
    user: user(account1.id, account1.email, account1.name ?? "Rating One"),
    payload: {
      orderId: delivered.id,
      orderItemId: delivered.items[0].id,
      productId: product1,
      rating: 4
    }
  });
  let aggregate = await prisma.product.findUniqueOrThrow({
    where: { id: product1 },
    select: { rating: true, reviewCount: true }
  });
  assert.equal(Number(aggregate.rating), 4);
  assert.equal(aggregate.reviewCount, 1);

  const sameProductDifferentVariant = await createVerifiedReviewRating({
    user: user(account1.id, account1.email, account1.name ?? "Rating One"),
    payload: {
      orderId: delivered.id,
      orderItemId: delivered.items[1].id,
      productId: product1,
      rating: 5
    }
  });
  assert.equal(sameProductDifferentVariant.data.reviewId, first.data.reviewId);
  assert.equal(
    await prisma.review.count({ where: { verifiedRatingKey: `${account1.id}:${product1}` } }),
    1
  );
  aggregate = await prisma.product.findUniqueOrThrow({
    where: { id: product1 },
    select: { rating: true, reviewCount: true }
  });
  assert.equal(Number(aggregate.rating), 5);
  assert.equal(aggregate.reviewCount, 1);

  await updateVerifiedReviewText({
    user: user(account1.id, account1.email, account1.name ?? "Rating One"),
    payload: {
      reviewId: first.data.reviewId,
      subject: "Useful health mix",
      body: "Good texture and easy to prepare."
    }
  });
  let ratingRow = await prisma.review.findUniqueOrThrow({ where: { id: first.data.reviewId } });
  assert.equal(ratingRow.textStatus, "PENDING");
  assert.equal(ratingRow.isApproved, false);
  assert.equal((await listApprovedReviews({ page: 1, limit: 50, productId: product1 })).data.length, 0);

  await adminApproveReview({ id: first.data.reviewId });
  ratingRow = await prisma.review.findUniqueOrThrow({ where: { id: first.data.reviewId } });
  assert.equal(ratingRow.textStatus, "APPROVED");
  assert.equal((await listApprovedReviews({ page: 1, limit: 50, productId: product1 })).data.length, 1);

  const rejected = await adminDeleteReview({ id: first.data.reviewId });
  assert.equal(rejected.data.deleted, false);
  assert.equal(rejected.data.textRejected, true);
  ratingRow = await prisma.review.findUniqueOrThrow({ where: { id: first.data.reviewId } });
  assert.equal(ratingRow.textStatus, "REJECTED");
  assert.equal(ratingRow.rating, 5);
  assert.equal((await listApprovedReviews({ page: 1, limit: 50, productId: product1 })).data.length, 0);

  const laterUpdate = await createVerifiedReviewRating({
    user: user(account1.id, account1.email, account1.name ?? "Rating One"),
    payload: {
      orderId: laterDelivered.id,
      orderItemId: laterDelivered.items[0].id,
      productId: product1,
      rating: 3
    }
  });
  assert.equal(laterUpdate.data.reviewId, first.data.reviewId);

  await createVerifiedReviewRating({
    user: user(account2.id, account2.email, account2.name ?? "Rating Two"),
    payload: {
      orderId: otherDelivered.id,
      orderItemId: otherDelivered.items[0].id,
      productId: product1,
      rating: 4
    }
  });
  aggregate = await prisma.product.findUniqueOrThrow({
    where: { id: product1 },
    select: { rating: true, reviewCount: true }
  });
  assert.equal(Number(aggregate.rating), 3.5);
  assert.equal(aggregate.reviewCount, 2);

  const zeroAggregate = await prisma.product.findUniqueOrThrow({
    where: { id: product2 },
    select: { rating: true, reviewCount: true }
  });
  assert.equal(Number(zeroAggregate.rating), 0);
  assert.equal(zeroAggregate.reviewCount, 0);

  await expectCode(
    () =>
      createVerifiedReviewRating({
        user: user(account1.id, account1.email, account1.name ?? "Rating One"),
        payload: {
          orderId: otherDelivered.id,
          orderItemId: otherDelivered.items[0].id,
          productId: product1,
          rating: 5
        }
      }),
    "REVIEW_NOT_ELIGIBLE"
  );
  await expectCode(
    () =>
      createVerifiedReviewRating({
        user: user(account1.id, account1.email, account1.name ?? "Rating One"),
        payload: {
          orderId: pending.id,
          orderItemId: pending.items[0].id,
          productId: product2,
          rating: 5
        }
      }),
    "REVIEW_NOT_ELIGIBLE"
  );
  await expectCode(
    () =>
      createVerifiedReviewRating({
        user: user(account1.id, account1.email, account1.name ?? "Rating One"),
        payload: {
          orderId: delivered.id,
          orderItemId: delivered.items[0].id,
          productId: product2,
          rating: 5
        }
      }),
    "REVIEW_NOT_ELIGIBLE"
  );

  assert.equal(
    verifiedRateSchema.safeParse({
      params: {},
      query: {},
      body: { orderId: delivered.id, orderItemId: delivered.items[0].id, productId: product1, rating: 0 }
    }).success,
    false
  );
  assert.equal(
    verifiedRateSchema.safeParse({
      params: {},
      query: {},
      body: { orderId: delivered.id, orderItemId: delivered.items[0].id, productId: product1, rating: 6 }
    }).success,
    false
  );

  await assert.rejects(
    prisma.review.create({
      data: {
        userId: account1.id,
        productId: product1,
        name: "Duplicate",
        email: account1.email,
        rating: 5,
        body: "",
        isVerifiedPurchase: true,
        verifiedRatingKey: `${account1.id}:${product1}`
      }
    }),
    (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && (error as { code?: string }).code === "P2002")
  );

  const orderView = await getUserOrderById({ userId: account1.id, orderId: delivered.id });
  assert.equal(orderView.data.items.filter((item) => item.canRate).length, 1);
  assert.equal(orderView.data.items[0].verifiedReview?.rating, 3);
  assert.equal(orderView.data.items[1].verifiedReview?.rating, 3);

  await createReview({
    user: user(account3.id, account3.email, account3.name ?? "General Reviewer"),
    payload: {
      rating: 5,
      subject: "General brand feedback",
      body: "A site testimonial that must not alter product stars.",
      productId: product1
    }
  });
  const general = await prisma.review.findFirstOrThrow({
    where: { userId: account3.id, isVerifiedPurchase: false }
  });
  await adminApproveReview({ id: general.id });
  aggregate = await prisma.product.findUniqueOrThrow({
    where: { id: product1 },
    select: { rating: true, reviewCount: true }
  });
  assert.equal(Number(aggregate.rating), 3.5);
  assert.equal(aggregate.reviewCount, 2);

  const adminRows = await adminListReviews({ page: 1, limit: 50, productId: product1 });
  assert(adminRows.data.some((review) => review.reviewType === "VERIFIED_PRODUCT"));
  assert(adminRows.data.some((review) => review.reviewType === "GENERAL_TESTIMONIAL"));

  const promptAccount = await prisma.user.create({
    data: { email: `${prefix}-prompt@example.com`, name: "Prompt User" }
  });
  await createOrder({
    id: `${prefix}-prompt-order`,
    userId: promptAccount.id,
    email: promptAccount.email,
    status: "delivered",
    itemSpecs: [
      { productId: product2, variantIndex: 0 },
      { productId: product2, variantIndex: 1 }
    ]
  });
  const prompt = await getVerifiedReviewPrompt(
    user(promptAccount.id, promptAccount.email, promptAccount.name ?? "Prompt User")
  );
  assert.equal(prompt.data?.productId, product2);

  for (let round = 0; round < 12; round += 1) {
    await Promise.all([
      createVerifiedReviewRating({ user: user(account1.id, account1.email, "One"), payload: {
        orderId: delivered.id, orderItemId: delivered.items[0]!.id, productId: product1, rating: round % 5 + 1
      }}),
      createVerifiedReviewRating({ user: user(account2.id, account2.email, "Two"), payload: {
        orderId: otherDelivered.id, orderItemId: otherDelivered.items[0]!.id, productId: product1, rating: (round + 1) % 5 + 1
      }})
    ]);
    const actual = await prisma.review.aggregate({where:{productId:product1,verifiedRatingKey:{not:null}},_avg:{rating:true},_count:true});
    const cached = await prisma.product.findUniqueOrThrow({where:{id:product1}});
    assert.equal(Number(cached.rating), actual._avg.rating);
    assert.equal(cached.reviewCount, actual._count);
  }

  const razorpayOrderId = prefix + "-paid";
  await prisma.order.update({where:{id:delivered.id},data:{razorpayOrderId}});
  const razorpayPaymentId = prefix + "-payment";
  const razorpaySignature = createHmac("sha256",env.RAZORPAY_KEY_SECRET).update(razorpayOrderId+"|"+razorpayPaymentId).digest("hex");
  await prisma.payment.update({where:{orderId:delivered.id},data:{razorpayOrderId,razorpayPaymentId,razorpaySignature}});
  for (const status of ["packed", "shipped", "out_for_delivery", "delivered", "cancelled"] as const) {
    await prisma.order.update({where:{id:delivered.id},data:{status}});
    const rawBody = Buffer.from(JSON.stringify({event:"payment.captured",payload:{payment:{entity:{id:razorpayPaymentId,order_id:razorpayOrderId,amount:30000,currency:"INR",status:"captured",captured:true,amount_refunded:0}}}}));
    const signatureHeader = createHmac("sha256", env.RAZORPAY_WEBHOOK_SECRET).update(rawBody).digest("hex");
    await processRazorpayWebhook({rawBody,signatureHeader,eventIdHeader:prefix+status+Date.now()});
    assert.equal((await prisma.order.findUniqueOrThrow({where:{id:delivered.id}})).status,status);
    const verification = {orderId:delivered.id,razorpayOrderId,razorpayPaymentId,razorpaySignature};
    if (status === "cancelled") await expectCode(()=>verifyPayment(verification,account1.id),"PAYMENT_STATE_CONFLICT");
    else assert.equal((await verifyPayment(verification,account1.id)).data.status,status);
  }
  await prisma.payment.update({where:{orderId:delivered.id},data:{status:"refunded"}});
  const refundReplay = Buffer.from(JSON.stringify({event:"payment.captured",payload:{payment:{entity:{id:razorpayPaymentId,order_id:razorpayOrderId,amount:30000,currency:"INR",status:"captured",captured:true,amount_refunded:0}}}}));
  await processRazorpayWebhook({rawBody:refundReplay,signatureHeader:createHmac("sha256",env.RAZORPAY_WEBHOOK_SECRET).update(refundReplay).digest("hex"),eventIdHeader:prefix+"refund"+Date.now()});
  assert.equal((await prisma.payment.findUniqueOrThrow({where:{orderId:delivered.id}})).status,"refunded");
  assert.equal((await prisma.order.findUniqueOrThrow({where:{id:delivered.id}})).status,"cancelled");
  await expectCode(()=>adminApproveReview({id:first.data.reviewId}),"REVIEW_TEXT_NOT_SUBMITTED");
  console.log("Concurrent aggregates and paid replay preservation: PASS");

  console.log(JSON.stringify({
    migrationRuntime: "PASS",
    verifiedRatingCount: aggregate.reviewCount,
    verifiedAverage: Number(aggregate.rating),
    sameProductDifferentVariant: "PASS",
    laterPurchaseUpdate: "PASS",
    moderationIndependentFromRating: "PASS",
    generalTestimonialExcludedFromAggregate: "PASS",
    ownershipAndDeliveryGuards: "PASS",
    ratingBounds: "PASS",
    databaseUniqueness: "PASS",
    orderDetailDeduplication: "PASS",
    zeroRatingStateData: "PASS"
  }, null, 2));
}

main()
  .finally(() => prisma.$disconnect())
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
