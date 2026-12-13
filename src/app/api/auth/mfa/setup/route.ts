import QRCode from "qrcode";
import { route } from "@/server/http";
import { beginMfaSetup } from "@/server/services/auth";

export const POST = route({ auth: "user", allowNoSchool: true }, async ({ ctx }) => {
  const r = await beginMfaSetup(ctx.user.id);
  return { secret: r.secret, qr: await QRCode.toDataURL(r.otpauth) };
});
