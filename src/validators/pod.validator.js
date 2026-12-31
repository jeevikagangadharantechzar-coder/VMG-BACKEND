import { z, idParam, listQuery } from "./common.validator.js";
import { POD_TABS } from "../constants/index.js";

const optText = (max) => z.string().trim().max(max).optional().nullable().transform((v) => v || null);
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const stopParams = z.object({ id: z.coerce.number().int().positive(), stopId: z.coerce.number().int().positive() });

/* ---------- Driver app ---------- */
// Photos come as multipart files (field "photos") or base64 data URLs; the upload middleware stores them first.
const upload = {
  params: stopParams,
  body: z.object({ receiverName: optText(100), note: optText(500) }).default({}),
};
const byId = { params: idParam };

/* ---------- Admin web ---------- */
const list = {
  query: listQuery.extend({
    tab: z.enum(POD_TABS).optional(),
    customerId: z.coerce.number().int().positive().optional(),
    driverId: z.coerce.number().int().positive().optional(),
    from: dateOnly.optional(), // loading date from (inclusive), like the Trips page
    to: dateOnly.optional(),
  }),
};
const stopAction = { params: stopParams };
const reject = { params: stopParams, body: z.object({ reason: z.string().trim().min(3, "Give a reason").max(500) }) };

export { upload, byId, list, stopAction, reject };
