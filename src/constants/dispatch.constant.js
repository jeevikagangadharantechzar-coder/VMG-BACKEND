// Dispatch queue (web > Dispatch): priced trips until the driver starts.
const DISPATCH_STATUS_LABELS = Object.freeze({
  unassigned: "Needs assignment", // priced, no driver yet
  awaiting: "Awaiting driver",    // sent to the driver, no answer yet
  rejected: "Rejected",           // the driver declined, needs another one
  confirmed: "Confirmed",         // the driver accepted
});

// Tabs on the page -> the queue statuses they show.
const DISPATCH_TABS = Object.freeze({
  awaiting: ["unassigned", "awaiting", "rejected"],
  confirmed: ["confirmed"],
  rejected: ["rejected"],
  all: ["unassigned", "awaiting", "rejected", "confirmed"],
});

export { DISPATCH_STATUS_LABELS, DISPATCH_TABS };
