import { z } from "./common.validator.js";

const key = z.string().trim().regex(/^[a-z0-9_]+(\.[a-z0-9_]+)*$/, "Key format: group.name (a-z, 0-9, _)").max(150);
const value = z.union([z.string(), z.number(), z.boolean(), z.array(z.any()), z.record(z.string(), z.any()), z.null()]);
const type = z.enum(["STRING", "NUMBER", "BOOLEAN", "JSON"]);

const keyParam = z.object({ key });

const list = { query: z.object({ group: z.string().optional() }) };
const getByKey = { params: keyParam };

const create = {
  body: z.object({
    key,
    value,
    type: type.optional(),
    group: z.string().trim().max(100).optional(),
    label: z.string().trim().max(191).optional(),
    description: z.string().trim().max(500).optional(),
    isPublic: z.boolean().optional(),
  }),
};

const update = {
  params: keyParam,
  body: z.object({
    value,
    label: z.string().trim().max(191).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    isPublic: z.boolean().optional(),
  }),
};

// { "settings": { "general.company_name": "VMG", "security.password_min_length": 10 } }
const bulkUpdate = { body: z.object({ settings: z.record(key, value) }) };

const remove = keyParam;
export { list, getByKey, create, update, bulkUpdate, remove };
