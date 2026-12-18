// Sends a test push through Firebase to check the backend setup end to end.
//   npm run push:test -- user@example.com   -> every phone/browser that user registered (POST /api/devices)
//   npm run push:test -- --token <fcm-token>  -> one device token
// Prints Firebase's answer per device. Saves nothing in the bell.
import prisma from "../src/config/db.js";
import { messaging } from "../src/config/firebase.js";

const [arg, value] = process.argv.slice(2);
const short = (t) => `${t.slice(0, 12)}...${t.slice(-6)}`;

const main = async () => {
  if (!messaging) throw new Error("Firebase is not configured: fill FIREBASE_* in .env");
  if (!arg) throw new Error("Usage: npm run push:test -- <user email>   or   npm run push:test -- --token <fcm token>");

  let devices;
  if (arg === "--token") {
    if (!value) throw new Error("Give the token after --token");
    devices = [{ token: value, platform: "?" }];
  } else {
    const user = await prisma.user.findFirst({ where: { email: arg.toLowerCase(), deletedAt: null }, select: { id: true, name: true } });
    if (!user) throw new Error(`No user with email ${arg}`);
    devices = await prisma.deviceToken.findMany({ where: { userId: user.id }, select: { token: true, platform: true } });
    if (!devices.length) {
      throw new Error(`${user.name} has no registered devices. Log in to the web panel and click the bell > Turn on desktop alerts first`);
    }
    console.log(`Sending to ${user.name}: ${devices.length} device(s)`);
  }

  const res = await messaging.sendEachForMulticast({
    tokens: devices.map((d) => d.token),
    notification: { title: "VMG test notification", body: `Push is working (${new Date().toLocaleTimeString()})` },
    data: { type: "TEST", link: "/" },
    android: { priority: "high" },
  });
  res.responses.forEach((r, i) => {
    const d = devices[i];
    console.log(r.success ? "OK  " : "FAIL", d.platform, short(d.token), r.success ? `(message ${r.messageId.split("/").pop()})` : `${r.error.code}: ${r.error.message}`);
  });
  console.log(`${res.successCount} sent, ${res.failureCount} failed`);
};

main()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
