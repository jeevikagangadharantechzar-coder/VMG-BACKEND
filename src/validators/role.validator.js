import { z, idParam, listQuery } from "./common.validator.js";

const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9_]+$/, "Slug may contain a-z, 0-9 and _ only").max(50);
const permissionRefs = z.array(z.union([z.coerce.number().int().positive(), z.string().trim().min(3)])); // ids or keys

const list = { query: listQuery.extend({ isActive: z.enum(["true", "false"]).optional() }) };
const getById = { params: idParam };

const create = {
  body: z.object({
    name: z.string().trim().min(2).max(100),
    slug: slug.optional(),
    description: z.string().trim().max(500).optional(),
    isActive: z.boolean().optional(),
    permissions: permissionRefs.optional(),
  }),
};

const update = {
  params: idParam,
  body: z
    .object({
      name: z.string().trim().min(2).max(100).optional(),
      description: z.string().trim().max(500).nullable().optional(),
      isActive: z.boolean().optional(),
      permissions: permissionRefs.optional(),
    })
    .strict(),
};

const setPermissions = { params: idParam, body: z.object({ permissions: permissionRefs }) };

const remove = getById;
export { list, getById, create, update, setPermissions, remove };
