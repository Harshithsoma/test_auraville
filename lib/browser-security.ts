export const privateCacheControl = "private, no-store, max-age=0, must-revalidate";

export function browserHeaders(production: boolean, apiBase?: string) {
  const headers = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    { key: "Content-Security-Policy", value: "base-uri 'self'; frame-ancestors 'none'; object-src 'none'" }
  ];
  if (!production) return headers;
  let apiOrigin: string | undefined;
  try {
    const url = new URL(apiBase ?? "");
    if (["http:", "https:"].includes(url.protocol)) apiOrigin = url.origin;
  } catch {
    // An absent API URL does not widen the policy.
  }
  return [...headers,
    { key: "Strict-Transport-Security", value: "max-age=31536000" },
    { key: "Content-Security-Policy-Report-Only", value: [
      "default-src 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      "script-src 'self' https://checkout.razorpay.com",
      "script-src-attr 'none'",
      // Current carousel and image positioning rely on inline style attributes.
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://images.unsplash.com https://res.cloudinary.com",
      "font-src 'self'",
      ["connect-src 'self'", apiOrigin, "https://api.razorpay.com"].filter(Boolean).join(" "),
      "frame-src https://api.razorpay.com https://checkout.razorpay.com",
      "form-action 'self' https://api.razorpay.com"
    ].join("; ") }
  ];
}
