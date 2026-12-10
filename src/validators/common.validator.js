const { z } = require("zod");

const idParam = z.object({ id: z.coerce.number().int().positive() });

const listQuery = z.object({
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  search: z.string().trim().optional(),
  sortBy: z.string().optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
});

const password = z.string().min(1, "Password is required").max(128);
const email = z.email("Invalid email").trim().toLowerCase();
const phone = z.string().trim().regex(/^[+0-9\s-]{6,20}$/, "Invalid phone number");

module.exports = { z, idParam, listQuery, password, email, phone };
