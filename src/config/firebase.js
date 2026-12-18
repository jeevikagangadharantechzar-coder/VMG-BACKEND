// Firebase Admin: sends push notifications to the mobile apps and the web panel.
// Without FIREBASE_* in .env the app still runs: notifications are saved for the bell, only push is skipped.
import { initializeApp, cert } from "firebase-admin/app";
import { getMessaging } from "firebase-admin/messaging";
import { firebase } from "./env.js";

let messaging = null;

if (firebase.projectId && firebase.clientEmail && firebase.privateKey) {
  try {
    initializeApp({ credential: cert(firebase) });
    messaging = getMessaging();
  } catch (e) {
    console.error(`[firebase] Could not start (check FIREBASE_* in .env): ${e.message}. Push is off.`);
  }
} else {
  console.warn("[firebase] FIREBASE_* not set: push is off, in-app notifications still work.");
}

export { messaging };
