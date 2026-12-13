import { NextRequest, NextResponse } from "next/server";
import { handleRazorpayWebhook } from "@/server/payments/razorpay";
import { errorResponse } from "@/server/http";

/** Razorpay → us. Raw body is required for HMAC verification. */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  try {
    const r = await handleRazorpayWebhook(raw, req.headers.get("x-razorpay-signature"), req.headers.get("x-razorpay-event-id"));
    return NextResponse.json(r);
  } catch (e) {
    return errorResponse(e);
  }
}
