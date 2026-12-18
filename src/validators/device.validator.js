import { z } from "./common.validator.js";

const token = z.string().trim().min(10, "Invalid device token").max(255);

const register = {
  body: z.object({
    token,
    platform: z.enum(["android", "ios"]).default("android"),
  }),
};

const remove = {
  body: z.object({ token }),
};

export { register, remove };
