const roles = require("./roles.constant");
const permissions = require("./permissions.constant");
const settings = require("./settings.constant");

module.exports = { ...roles, ...permissions, ...settings };
