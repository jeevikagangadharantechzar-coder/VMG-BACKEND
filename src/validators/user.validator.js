import { z, idParam, listQuery, email, password, phone } from "./common.validator.js";
import { DRIVER_AVAILABILITY } from "../constants/index.js";

const status = z.enum(["ACTIVE", "INACTIVE", "BLOCKED"]);

const list = {
  query: listQuery.extend({
    roleId: z.coerce.number().int().positive().optional(),
    role: z.string().trim().toLowerCase().max(50).optional(), // role slug, e.g. driver (instead of roleId)
    status: status.optional(),
    availability: z.enum(DRIVER_AVAILABILITY).optional(), // only used for the driver role
  }),
};
const getById = { params: idParam };

const create = {
  body: z.object({
    name: z.string().trim().min(2).max(100),
    email,
    phone: phone.optional(),
    password,
    roleId: z.coerce.number().int().positive(),
    status: status.optional(),
    avatar: z.string().trim().max(500).optional(),
  }),
};

const update = {
  params: idParam,
  body: z
    .object({
      name: z.string().trim().min(2).max(100).optional(),
      email: email.optional(),
      phone: phone.nullable().optional(),
      roleId: z.coerce.number().int().positive().optional(),
      status: status.optional(),
      avatar: z.string().trim().max(500).nullable().optional(),
    })
    .strict()
    .refine((d) => Object.keys(d).length > 0, { message: "Nothing to update" }),
};

const updateStatus = { params: idParam, body: z.object({ status }) };

const resetPassword = {
  params: idParam,
  body: z
    .object({ newPassword: password, confirmPassword: password })
    .refine((d) => d.newPassword === d.confirmPassword, { message: "Passwords do not match", path: ["confirmPassword"] }),
};

const remove = getById;
export { list, getById, create, update, updateStatus, resetPassword, remove };
