import { ApiError } from "../utils/index.js";

/**
 * Validates req.body / req.params / req.query against zod schemas.
 * Parsed body/params replace the originals; parsed query goes to req.validatedQuery
 * (Express 5 makes req.query read-only).
 */
const validate = (schemas) => (req, res, next) => {
  const errors = [];
  for (const part of ["params", "query", "body"]) {
    if (!schemas[part]) continue;
    let input = req[part] ?? {};
    // Empty query params (?roleId=&status=) mean "no filter", not an invalid value.
    if (part === "query") input = Object.fromEntries(Object.entries(input).filter(([, val]) => val !== ""));
    const result = schemas[part].safeParse(input);
    if (!result.success) {
      errors.push(...result.error.issues.map((i) => ({ field: [part, ...i.path].join("."), message: i.message })));
    } else if (part === "query") {
      req.validatedQuery = result.data;
    } else {
      req[part] = result.data;
    }
  }
  if (errors.length) throw ApiError.badRequest("Validation failed", errors);
  next();
};

export default validate;
