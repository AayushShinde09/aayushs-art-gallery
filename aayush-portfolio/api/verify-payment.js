/* POST /api/verify-payment
 * Verifies a Razorpay payment signature on the server:
 * expected = HMAC-SHA256(order_id + "|" + payment_id, RAZORPAY_KEY_SECRET)
 * Body: { razorpay_order_id, razorpay_payment_id, razorpay_signature }
 * Returns 200 { verified: true } only when the signature matches; otherwise 400 and never marks paid.
 */
const crypto = require("crypto");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ verified: false, error: "Method not allowed." });
  }

  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keySecret) {
    console.error("Razorpay verification is not configured: missing RAZORPAY_KEY_SECRET.");
    return res.status(500).json({ verified: false, error: "Payment verification is not configured on the server yet." });
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  body = body && typeof body === "object" ? body : {};

  const orderId = typeof body.razorpay_order_id === "string" ? body.razorpay_order_id.trim() : "";
  const paymentId = typeof body.razorpay_payment_id === "string" ? body.razorpay_payment_id.trim() : "";
  const signature = typeof body.razorpay_signature === "string" ? body.razorpay_signature.trim().toLowerCase() : "";
  if (!orderId || !paymentId || !signature) {
    return res.status(400).json({ verified: false, error: "Missing payment details." });
  }

  const expected = crypto.createHmac("sha256", keySecret).update(orderId + "|" + paymentId).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  const matches = a.length === b.length && crypto.timingSafeEqual(a, b);

  if (!matches) {
    console.error("Razorpay signature mismatch for order:", orderId);
    return res.status(400).json({ verified: false, error: "Payment verification failed: signature mismatch." });
  }

  return res.status(200).json({ verified: true, order_id: orderId, payment_id: paymentId });
};
