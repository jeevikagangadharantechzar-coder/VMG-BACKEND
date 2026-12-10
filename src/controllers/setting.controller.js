const { settingService } = require("../services/index.service");
const { success, created } = require("../utils");

// ?format=grouped -> { general: { key: value } }, otherwise full rows
const list = async (req, res) => {
  const data = req.query.format === "grouped"
    ? await settingService.listGrouped(req.validatedQuery?.group ? { group: req.validatedQuery.group } : {})
    : await settingService.list(req.validatedQuery);
  success(res, data);
};

const listPublic = async (req, res) => success(res, await settingService.listPublic());

const passwordPolicy = async (req, res) => success(res, await settingService.getPasswordPolicy());

const getByKey = async (req, res) => success(res, await settingService.getByKey(req.params.key));

const create = async (req, res) => created(res, await settingService.create(req.body, req.user.id), "Setting created");

const update = async (req, res) =>
  success(res, await settingService.update(req.params.key, req.body, req.user.id), "Setting updated");

const bulkUpdate = async (req, res) =>
  success(res, await settingService.bulkUpdate(req.body.settings, req.user.id), "Settings updated");

const remove = async (req, res) => {
  await settingService.remove(req.params.key);
  success(res, null, "Setting deleted");
};

module.exports = { list, listPublic, passwordPolicy, getByKey, create, update, bulkUpdate, remove };
