import { z, idParam, listQuery } from "./common.validator.js";
import { TRUCK_STATUS } from "../constants/index.js";

const truckNo = z
  .string()
  .trim()
  .max(20)
  .regex(/^[A-Za-z0-9][A-Za-z0-9 -]*$/, "Use letters, numbers, spaces or - only")
  .transform((v) => v.toUpperCase().replace(/\s+/g, " "));
const type = z.string().trim().min(1).max(50).transform((v) => v.toUpperCase().replace(/[\s-]+/g, "_")); // checked against settings in the service
const status = z.enum(Object.values(TRUCK_STATUS));
// "" or null clears the date
const date = z.preprocess((v) => (v === "" ? null : v), z.iso.date("Use YYYY-MM-DD").nullable().optional());

const body = z.object({
  truckNo,
  type,
  capacityTonnes: z.coerce.number().positive("Capacity must be more than 0").max(1000),
  roadTaxExpiry: date,
  insuranceExpiry: date,
  notes: z.string().trim().max(500).nullable().optional().transform((v) => (v === "" ? null : v)),
});

const list = {
  query: listQuery.extend({
    status: status.optional(),
    type: type.optional(),
    minCapacity: z.coerce.number().positive().optional(), // trucks that can carry this load
  }),
};
const getById = { params: idParam };
const create = { body: body.extend({ status: status.optional() }) };
const update = {
  params: idParam,
  body: body.partial().refine((b) => Object.values(b).some((v) => v !== undefined), { message: "Nothing to update" }),
};
const updateStatus = { params: idParam, body: z.object({ status }) };

export { list, getById, create, update, updateStatus };
