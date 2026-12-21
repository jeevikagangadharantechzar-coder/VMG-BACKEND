import { z, idParam } from "./common.validator.js";

const list = {
  query: z.object({
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().max(100).optional(),
    unread: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  }),
};

const byId = { params: idParam };

export { list, byId };
