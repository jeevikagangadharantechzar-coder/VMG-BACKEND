import { z, listQuery } from "./common.validator.js";

const list = { query: listQuery.extend({ status: z.enum(["ACTIVE", "INACTIVE", "BLOCKED"]).optional() }) };

export { list };
