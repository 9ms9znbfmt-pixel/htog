import { generateKeyPairSync, randomBytes } from "node:crypto";
const { publicKey, privateKey } = generateKeyPairSync("ec", {
  namedCurve: "prime256v1",
});
const pub = publicKey.export({ format: "jwk" });
const priv = privateKey.export({ format: "jwk" });
const bytes = Buffer.concat([
  Buffer.from([4]),
  Buffer.from(pub.x, "base64url"),
  Buffer.from(pub.y, "base64url"),
]);
console.log("VAPID_PUBLIC_KEY=" + bytes.toString("base64url"));
console.log("VAPID_PRIVATE_KEY=" + priv.d);
console.log("HTOG_WEBHOOK_SECRET=" + randomBytes(32).toString("hex"));
console.log(
  "\nPUBLIC KEY만 app/config.js에 넣으세요. PRIVATE KEY와 WEBHOOK SECRET은 Supabase 서버 설정에만 넣으세요.",
);
