module.exports = {
  ...require("./auth.middleware"),
  validate: require("./validate.middleware"),
  ...require("./error.middleware"),
  ...require("./rateLimit.middleware"),
};
