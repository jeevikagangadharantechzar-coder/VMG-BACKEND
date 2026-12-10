const { z, email, password, phone } = require("./common.validator");

const login = { body: z.object({ email, password }) };

const updateProfile = {
  body: z
    .object({
      name: z.string().trim().min(2).max(100).optional(),
      phone: phone.nullable().optional(),
      avatar: z.string().trim().max(500).nullable().optional(),
    })
    .strict(),
};

const changePassword = {
  body: z
    .object({
      currentPassword: password,
      newPassword: password,
      confirmPassword: password,
    })
    .refine((d) => d.newPassword === d.confirmPassword, { message: "Passwords do not match", path: ["confirmPassword"] })
    .refine((d) => d.newPassword !== d.currentPassword, { message: "New password must differ from current password", path: ["newPassword"] }),
};

const forgotPassword = { body: z.object({ email }) };

const resetPassword = {
  body: z
    .object({ token: z.string().min(10), newPassword: password, confirmPassword: password })
    .refine((d) => d.newPassword === d.confirmPassword, { message: "Passwords do not match", path: ["confirmPassword"] }),
};

module.exports = { login, updateProfile, changePassword, forgotPassword, resetPassword };
