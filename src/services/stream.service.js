// Live notifications (Server-Sent Events): open admin panel tabs get news without waiting for the next poll.
// Connections are kept in memory, so this needs the single PM2 instance set in ecosystem.config.cjs.
const HEARTBEAT_MS = 25_000;        // below Nginx's 60 s read timeout
const MAX_AGE_MS = 15 * 60_000;     // then the browser reconnects, which checks the login again

const connections = new Map(); // userId -> Set of responses

/** Keeps the response open and sends this user's events to it. */
const open = (userId, res) => {
  res.status(200).set({ "Content-Type": "text/event-stream", "X-Accel-Buffering": "no" }); // no Nginx buffering
  res.write(": connected\n\n");

  if (!connections.has(userId)) connections.set(userId, new Set());
  const mine = connections.get(userId);
  mine.add(res);

  const heartbeat = setInterval(() => res.write(": ping\n\n"), HEARTBEAT_MS);
  const maxAge = setTimeout(() => res.end(), MAX_AGE_MS);
  res.on("close", () => {
    clearInterval(heartbeat);
    clearTimeout(maxAge);
    mine.delete(res);
    if (!mine.size && connections.get(userId) === mine) connections.delete(userId);
  });
};

/** Sends a notification to every open tab of these users. */
const send = (userIds, notification) => {
  const message = `event: notification\ndata: ${JSON.stringify(notification)}\n\n`;
  for (const id of userIds) connections.get(id)?.forEach((res) => res.write(message));
};

/** No message to show: tells the user's tabs to load their notifications again. */
const refresh = (userId) => send([userId], { type: "REFRESH" });

/** Open streams would keep the server from stopping. */
const closeAll = () => connections.forEach((set) => set.forEach((res) => res.end()));

export { open, send, refresh, closeAll };
