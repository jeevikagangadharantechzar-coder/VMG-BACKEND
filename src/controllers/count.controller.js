import { countService } from "../services/index.service.js";
import { success } from "../utils/index.js";

const all = async (req, res) => success(res, await countService.all(req.user), "Counts fetched");

export { all };
