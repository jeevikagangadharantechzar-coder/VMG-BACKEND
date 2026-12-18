import { z, idParam, listQuery } from "./common.validator.js";

const list = { query: listQuery.pick({ page: true, limit: true }).extend({ unread: z.stringbool().optional() }) };
const byId = { params: idParam };

// FCM tokens are ~150-200 characters.
const token = z.string().trim().min(20, "Invalid device token").max(512);
const registerDevice = {
  body: z.object({
    token,
    platform: z.string().trim().toUpperCase().pipe(z.enum(["ANDROID", "IOS", "WEB"], "platform must be android, ios or web")),
  }),
};
const removeDevice = { params: z.object({ token }) };

export { list, byId, registerDevice, removeDevice };
