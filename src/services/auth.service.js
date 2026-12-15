import crypto from "crypto";
import { prisma, User, PasswordReset } from "../models/index.model.js";
import { ApiError, hashPassword, comparePassword, signToken } from "../utils/index.js";
import { isProd, frontendUrl, jwt as jwtConfig } from "../config/env.js";
import { sendMail, isMailConfigured, passwordResetEmail } from "../utils/mailer.js";
import { ROLE_SLUGS } from "../constants/index.js";
import * as settingService from "./setting.service.js";
import { userSelect } from "./user.service.js";
import { summaryFor } from "./customer.service.js";

const sha256 = (v) => crypto.createHash("sha256").update(v).digest("hex");

// Profile returned to the frontend: user + role + permission keys (drives menus/buttons).
const getProfile = async(userId) => {
    const user = await User.findFirst({
        where: { id: userId, deletedAt: null },
        select: {
            ...userSelect,
            role: { select: { id: true, name: true, slug: true, permissions: { select: { permission: { select: { key: true } } } } } },
            customer: true,
        },
    });
    if (!user) throw ApiError.notFound("User not found");

    const { permissions, ...role } = user.role;
    const isSuperAdmin = role.slug === ROLE_SLUGS.SUPER_ADMIN;
    return {
        ...user,
        role,
        isSuperAdmin,
        permissions: isSuperAdmin ? ["*"] : permissions.map((p) => p.permission.key),
        // Customer logins: status drives the app home (pending banner, booking locked until ACTIVE).
        customer: summaryFor(user.customer) ?? null,
    };
};

const login = async({ email, password }) => {
    const user = await User.findFirst({ where: { email, deletedAt: null }, include: { role: true } });
    // Same message for unknown email and wrong password (no account enumeration).
    if (!user || !(await comparePassword(password, user.password))) {
        throw ApiError.unauthorized("Invalid email or password");
    }
    if (user.status !== "ACTIVE") throw ApiError.forbidden(`Account is ${user.status.toLowerCase()}. Contact admin`);
    if (!user.role.isActive) throw ApiError.forbidden("Your role is disabled. Contact admin");

    await User.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

    return {
        token: signToken({ sub: user.id, role: user.role.slug }),
        tokenType: "Bearer",
        expiresIn: jwtConfig.expiresIn,
        user: await getProfile(user.id),
    };
};

const updateProfile = async(userId, data) => {
    await User.update({ where: { id: userId }, data });
    return getProfile(userId);
};

/** Logged-in user changes own password. Returns a fresh token (old tokens stop working). */
const changePassword = async(userId, { currentPassword, newPassword }) => {
    const user = await User.findUnique({ where: { id: userId }, include: { role: true } });
    if (!(await comparePassword(currentPassword, user.password))) {
        throw ApiError.badRequest("Current password is incorrect", [{ field: "body.currentPassword", message: "Incorrect password" }]);
    }
    await settingService.assertPasswordPolicy(newPassword);
    await User.update({ where: { id: userId }, data: { password: await hashPassword(newPassword), passwordChangedAt: new Date() } });
    return { token: signToken({ sub: user.id, role: user.role.slug }), tokenType: "Bearer", expiresIn: jwtConfig.expiresIn };
};

/**
 * Creates a one-time reset token and emails a link: <FRONTEND_URL>/reset-password?token=...
 * Always responds the same way whether or not the email exists (no account enumeration).
 * In development without SMTP, the token is returned in the response so the flow can be tested.
 */
const forgotPassword = async({ email }) => {
    const user = await User.findFirst({ where: { email, deletedAt: null, status: "ACTIVE" } });
    if (!user) return {};

    const token = crypto.randomBytes(32).toString("hex");
    const minutes = await settingService.get("security.password_reset_expiry_minutes", 30);

    await prisma.$transaction([
        PasswordReset.deleteMany({ where: { userId: user.id, usedAt: null } }),
        PasswordReset.create({ data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + minutes * 60_000) } }),
    ]);

    const link = `${frontendUrl}/reset-password?token=${token}`;
    const company = await settingService.get("general.company_name", "VMG Transport");
    await sendMail({ to: user.email, ...passwordResetEmail({ name: user.name, link, minutes, company }) });

    return !isProd && !isMailConfigured() ? { resetToken: token, resetLink: link, expiresInMinutes: minutes } : {};
};

const resetPassword = async({ token, newPassword }) => {
    const record = await PasswordReset.findUnique({ where: { tokenHash: sha256(token) } });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
        throw ApiError.badRequest("Reset link is invalid or has expired");
    }
    await settingService.assertPasswordPolicy(newPassword);

    await prisma.$transaction([
        User.update({ where: { id: record.userId }, data: { password: await hashPassword(newPassword), passwordChangedAt: new Date() } }),
        PasswordReset.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
    ]);
};

export { login, getProfile, updateProfile, changePassword, forgotPassword, resetPassword };