const { authService } = require("../services/index.service");
const { success } = require("../utils");

const login = async (req, res) => success(res, await authService.login(req.body), "Login successful");

// JWT is stateless: the client drops the token. Kept as an endpoint so the frontend has one place to call.
const logout = async (req, res) => success(res, null, "Logged out");

const me = async (req, res) => success(res, await authService.getProfile(req.user.id));

const updateProfile = async (req, res) =>
  success(res, await authService.updateProfile(req.user.id, req.body), "Profile updated");

const changePassword = async (req, res) =>
  success(res, await authService.changePassword(req.user.id, req.body), "Password changed successfully");

const forgotPassword = async (req, res) =>
  success(res, await authService.forgotPassword(req.body), "If that email is registered, a reset link has been sent");

const resetPassword = async (req, res) => {
  await authService.resetPassword(req.body);
  success(res, null, "Password reset successfully. Please log in");
};

module.exports = { login, logout, me, updateProfile, changePassword, forgotPassword, resetPassword };
