// Live tracking. Values can be changed in Settings (group "tracking").
const TRACKING_SETTINGS = [
  { key: "tracking.interval_seconds", value: "20", type: "NUMBER", group: "tracking", label: "Driver app sends its location every (seconds)", isPublic: true },
  { key: "tracking.live_minutes", value: "5", type: "NUMBER", group: "tracking", label: "Show \"no signal\" after (minutes)" },
  { key: "tracking.keep_days", value: "90", type: "NUMBER", group: "tracking", label: "Keep travel history for (days, 0 = forever)" },
];

export { TRACKING_SETTINGS };
