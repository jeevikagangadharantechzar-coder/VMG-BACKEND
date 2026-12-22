import { z, idParam, listQuery } from "./common.validator.js";

// iPhones send -1 when speed or heading is unknown.
const known = z.number().nullable().optional().transform((v) => (v === undefined || v === null || v < 0 ? null : v));

const record = {
  params: idParam,
  body: z.object({
    points: z
      .array(
        z.object({
          latitude: z.number().min(-90).max(90),
          longitude: z.number().min(-180).max(180),
          accuracy: known,
          speed: known, // metres per second
          heading: known,
          recordedAt: z.coerce.date({ error: "recordedAt must be a date-time" }),
        })
      )
      .min(1)
      .max(500, "Send at most 500 points at a time"),
  }),
};
const list = { query: listQuery.extend({ customerId: z.coerce.number().int().positive().optional(), driverId: z.coerce.number().int().positive().optional() }) };
const byId = { params: idParam };

export { record, list, byId };
