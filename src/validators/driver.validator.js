import { z, listQuery } from "./common.validator.js";
import { DRIVER_AVAILABILITY } from "../constants/index.js";

const list = {
  query: listQuery.extend({
    status: z.enum(["ACTIVE", "INACTIVE", "BLOCKED"]).optional(),
    availability: z.enum(DRIVER_AVAILABILITY).optional(),
  }),
};

export { list };
