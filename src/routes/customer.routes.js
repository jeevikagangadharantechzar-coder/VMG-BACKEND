import { Router } from "express";
import { customerController as c } from "../controllers/index.controller.js";
import { customerValidator as v } from "../validators/index.validator.js";
import {
  authenticate, authorize, requireCustomer, validate, registerLimiter, uploadImage, parseMultipartJson, acceptBase64Image,
} from "../middlewares/index.middleware.js";

const router = Router();

// Picture: multipart file "profilePicture" (JSON in a "data" field), or JSON with "profilePicture" as a base64 data URL.
const picture = [uploadImage("customers", "profilePicture"), acceptBase64Image("customers", "profilePicture")];
const withPicture = [uploadImage("customers", "profilePicture"), parseMultipartJson, acceptBase64Image("customers", "profilePicture")];

/* ---------- Public: customer app before login ---------- */
router.get("/registration-options", c.registrationOptions);
router.get("/check-email", validate(v.checkEmail), c.checkEmail);
router.post("/register", registerLimiter, ...withPicture, validate(v.register), c.register);

/* ---------- Customer app: logged-in customer ---------- */
router.get("/me", authenticate, requireCustomer, c.getMine);
router.put("/me", authenticate, requireCustomer, validate(v.updateMe), c.updateMine);
router.put("/me/profile-picture", authenticate, requireCustomer, ...picture, c.setMyProfilePicture);
router.post("/me/resubmit", authenticate, requireCustomer, c.resubmit);

/* ---------- Admin web ---------- */
router.use(authenticate);
router.get("/", authorize("customers.view"), validate(v.list), c.list);
router.post("/", authorize("customers.create"), ...withPicture, validate(v.adminCreate), c.create);
router.get("/:id", authorize("customers.view"), validate(v.getById), c.getById);
router.put("/:id", authorize("customers.update"), validate(v.update), c.update);
router.put("/:id/profile-picture", authorize("customers.update"), validate(v.profilePicture), ...picture, c.setProfilePicture);
router.post("/:id/approve", authorize("customers.approve"), validate(v.approve), c.approve);
router.post("/:id/request-changes", authorize("customers.approve"), validate(v.requestChanges), c.requestChanges);
router.post("/:id/reject", authorize("customers.approve"), validate(v.reject), c.reject);
router.patch("/:id/status", authorize("customers.update"), validate(v.updateStatus), c.updateStatus);
router.delete("/:id", authorize("customers.delete"), validate(v.remove), c.remove);

export default router;
