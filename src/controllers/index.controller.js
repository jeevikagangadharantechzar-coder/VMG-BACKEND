// Single entry point for all controllers.
// Usage: const { userController } = require("../controllers/index.controller");
module.exports = {
  authController: require("./auth.controller"),
  userController: require("./user.controller"),
  roleController: require("./role.controller"),
  permissionController: require("./permission.controller"),
  settingController: require("./setting.controller"),
};
