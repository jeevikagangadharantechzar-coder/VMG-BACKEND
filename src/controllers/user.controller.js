const userService = require("../services/user.service");

const getUsers = async (req, res) => {
  const users = await userService.getAllUsers();
  res.json({ success: true, data: users });
};

const createUser = async (req, res) => {
  const user = await userService.createUser(req.body);
  res.status(201).json({ success: true, data: user });
};

module.exports = { getUsers, createUser };
