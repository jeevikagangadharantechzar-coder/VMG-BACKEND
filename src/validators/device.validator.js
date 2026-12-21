import { z } from "./common.validator.js";

const token = z.string().trim().min(10, "Invalid device token").max(512);

const register = {
  body: z.object({
    token,
    // Apps send "android" / "ios", the admin panel sends "WEB".
    platform: z.string().trim().toLowerCase().pipe(z.enum(["android", "ios", "web"])).default("android"),
  }),
};

// DELETE /devices (token in the body, apps) and DELETE /devices/:token (admin panel).
const remove = { body: z.object({ token }) };
const removeByParam = { params: z.object({ token }) };

export { register, remove, removeByParam };
