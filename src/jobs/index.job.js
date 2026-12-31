// Background jobs, started by server.js.
import { removeOld } from "../services/tracking.service.js";
import { remindMissing } from "../services/pod.service.js";

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

const cleanTracking = async () => {
  try {
    const count = await removeOld();
    if (count) console.log(`[tracking] ${count} old location(s) deleted`);
  } catch (err) {
    console.warn(`[tracking] Clean-up failed: ${err.message}`);
  }
};

const remindPods = async () => {
  try {
    const count = await remindMissing();
    if (count) console.log(`[pod] ${count} driver(s) reminded to upload POD`);
  } catch (err) {
    console.warn(`[pod] Reminder failed: ${err.message}`);
  }
};

/** Each job runs once at startup, then on its interval. */
const startJobs = () => {
  cleanTracking();
  setInterval(cleanTracking, DAY_MS).unref();
  remindPods();
  setInterval(remindPods, HOUR_MS).unref(); // each trip is reminded every pod.reminder_interval_hours
};

export { startJobs };
