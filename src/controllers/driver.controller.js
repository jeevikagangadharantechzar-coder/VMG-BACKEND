import { driverService } from "../services/index.service.js";
import { success } from "../utils/index.js";

const list = async (req, res) => {
  const { items, meta } = await driverService.list(req.validatedQuery);
  success(res, items, "Drivers fetched", 200, meta);
};

export { list };
