import { z, idParam } from "./common.validator.js";
import { list as bookingList } from "./booking.validator.js";
import { DISPATCH_STATUS_LABELS, DISPATCH_TABS } from "../constants/index.js";

const list = {
  query: bookingList.query.omit({ status: true }).extend({
    tab: z.enum(Object.keys(DISPATCH_TABS)).optional(),
    status: z.enum(Object.keys(DISPATCH_STATUS_LABELS)).optional(), // one queue status; wins over tab
  }),
};
const byId = { params: idParam };
const assignConsole = {
  body: z
    .object({
      bookingIds: z
        .array(z.coerce.number().int().positive())
        .min(1, "Choose at least one trip")
        .max(20)
        .refine((ids) => new Set(ids).size === ids.length, "The same trip is listed twice"),
      driverId: z.coerce.number().int().positive(),
      truckId: z.coerce.number().int().positive().optional(),
      truckNo: z.string().trim().min(1).max(20).optional(),
    })
    .refine((b) => b.truckId || b.truckNo, { message: "Choose a truck (truckId)", path: ["truckId"] }),
};

export { list, byId, assignConsole };
