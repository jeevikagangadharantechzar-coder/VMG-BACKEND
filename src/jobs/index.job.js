// Background jobs, started by server.js.
import { removeOld } from "../services/tracking.service.js";

const DAY_MS = 24 * 60 * 60_000;

const cleanTracking = async () => {
  try {
    const count = await removeOld();
    if (count) console.log(`[tracking] ${count} old location(s) deleted`);
  } catch (err) {
    console.warn(`[tracking] Clean-up failed: ${err.message}`);
  }
};

/** Runs once at startup, then daily. */
const startJobs = () => {
  cleanTracking();
  setInterval(cleanTracking, DAY_MS).unref();
};

export { startJobs };
