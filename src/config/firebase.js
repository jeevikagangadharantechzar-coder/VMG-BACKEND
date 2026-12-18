// Firebase Admin SDK, used only to send push notifications (FCM).
// The key file path comes from FIREBASE_SERVICE_ACCOUNT_PATH (see .env.example).
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { initializeApp, cert } from "firebase-admin/app";
import { getMessaging } from "firebase-admin/messaging";
import { firebaseServiceAccountPath } from "./env.js";

let messaging = null;

const keyPath = resolve(firebaseServiceAccountPath);
if (existsSync(keyPath)) {
  try {
    const app = initializeApp({ credential: cert(JSON.parse(readFileSync(keyPath, "utf8"))) });
    messaging = getMessaging(app);
  } catch (err) {
    console.warn(`[firebase] Could not load the service account key: ${err.message}. Push notifications are off.`);
  }
} else {
  console.warn(`[firebase] ${firebaseServiceAccountPath} not found. Push notifications are off.`);
}

/** FCM client, or null when Firebase is not configured. */
export default messaging;
