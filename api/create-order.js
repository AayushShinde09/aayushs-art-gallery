/* POST /api/create-order
 * Creates a Razorpay order on the server so the Key Secret never reaches the browser.
 * Required environment variables: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET
 * Body: { amount: <integer paise, >= 100>, currency?: "INR", receipt?: "<order ref>" }
 * Returns: { order_id, amount, currency, key_id, test_mode }
 */
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    console.error("Razorpay is not configured: missing RAZORPAY_KEY_ID or RAZORPAY_KEY_SECRET.");
    return res.status(500).json({ error: "Online payment is not configured on the server yet. Please try again later or contact Aayush on WhatsApp." });
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  body = body && typeof body === "object" ? body : {};

  const amount = Number(body.amount);
  const currency = typeof body.currency === "string" && /^[A-Z]{3}$/.test(body.currency) ? body.currency : "INR";
  const MIN_AMOUNT_PAISE = 100;
  const MAX_AMOUNT_PAISE = 100000000; // Rs 10,00,000 safety cap
  if (!Number.isInteger(amount) || amount < MIN_AMOUNT_PAISE) {
    return res.status(400).json({ error: "Amount must be a whole number of at least 100 paise (Rs 1)." });
  }
  if (amount > MAX_AMOUNT_PAISE) {
    return res.status(400).json({ error: "Amount exceeds the maximum supported order value." });
  }

  const cleanReceipt = typeof body.receipt === "string" ? body.receipt.replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 40) : "";
  const receipt = cleanReceipt || ("rcpt_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));

  const auth = Buffer.from(keyId + ":" + keySecret).toString("base64");
  let rzpRes, data;
  try {
    rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Basic " + auth },
      body: JSON.stringify({ amount, currency, receipt, payment_capture: 1 })
    });
    data = await rzpRes.json().catch(() => ({}));
  } catch (err) {
    console.error("Razorpay order request failed:", err && err.message);
    return res.status(500).json({ error: "Could not reach the payment gateway. Please try again." });
  }

  if (!rzpRes.ok) {
    const errCode = data && data.error && data.error.code;
    console.error("Razorpay order error:", rzpRes.status, errCode || "");
    if (rzpRes.status === 401 || rzpRes.status === 403) {
      return res.status(401).json({ error: "Payment gateway authentication failed. Please try again later or contact Aayush on WhatsApp." });
    }
    return res.status(500).json({ error: (data && data.error && data.error.description) || "Could not create the payment order. Please try again." });
  }

  return res.status(200).json({ order_id: data.id, amount: data.amount, currency: data.currency, key_id: keyId, test_mode: /^rzp_test_/.test(keyId) });
};
