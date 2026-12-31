// Proof of delivery (POD). Settings can be changed in Settings (group "pod").
const POD_STATUS = { PENDING: "PENDING", APPROVED: "APPROVED", REJECTED: "REJECTED" };

const POD_STATUS_LABELS = {
  MISSING: "Not uploaded",
  PENDING: "Waiting for review",
  APPROVED: "Approved",
  REJECTED: "Upload again",
};

// Tabs of the POD review page (GET /api/pods?tab=...).
//   review:   delivered, at least one POD waiting for staff
//   waiting:  delivered, nothing to review: the driver still has to upload (missing or rejected)
//   rejected: delivered, at least one POD rejected
//   approved: completed with PODs
const POD_TABS = ["review", "waiting", "rejected", "approved", "all"];

// Upload limits. pod.max_photos (settings) can be lower than POD_PHOTO_HARD_LIMIT, never higher.
const POD_PHOTO_HARD_LIMIT = 10;
const POD_PHOTO_MAX_MB = 5;

const POD_SETTINGS = [
  { key: "pod.reminder_interval_hours", value: "24", type: "NUMBER", group: "pod", label: "POD reminder interval (hours, 0 = off)" },
  { key: "pod.block_assignment_when_pending", value: "true", type: "BOOLEAN", group: "pod", label: "Block new trips while POD pending" },
  { key: "pod.max_photos", value: "5", type: "NUMBER", group: "pod", label: "Photos per drop-off (max 10)", isPublic: true },
  { key: "pod.receiver_name_required", value: "false", type: "BOOLEAN", group: "pod", label: "Driver must enter the receiver's name", isPublic: true },
];

export { POD_STATUS, POD_STATUS_LABELS, POD_TABS, POD_PHOTO_HARD_LIMIT, POD_PHOTO_MAX_MB, POD_SETTINGS };
