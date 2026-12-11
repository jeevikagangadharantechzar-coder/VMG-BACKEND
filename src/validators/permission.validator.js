import { z, idParam } from "./common.validator.js";

const token = z.string().trim().toLowerCase().regex(/^[a-z0-9_]+$/, "Use a-z, 0-9 and _ only").max(100);

const list = { query: z.object({ module: z.string().optional(), grouped: z.enum(["true", "false"]).optional() }) };
const getById = { params: idParam };
const create = { body: z.object({ module: token, action: token, description: z.string().trim().max(500).optional() }) };
const update = { params: idParam, body: z.object({ description: z.string().trim().max(500).nullable() }) };

const remove = getById;
export { list, getById, create, update, remove };
