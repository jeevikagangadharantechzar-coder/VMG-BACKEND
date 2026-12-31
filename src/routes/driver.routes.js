// Driver app: trips assigned to the logged-in driver (only their own trips are visible).
import { Router } from "express";
import { bookingController as c, trackingController, podController } from "../controllers/index.controller.js";
import { bookingValidator as v, trackingValidator, podValidator } from "../validators/index.validator.js";
import { authenticate, authorize, allowRoles, validate, uploadImages, acceptBase64Images } from "../middlewares/index.middleware.js";
import { ROLE_SLUGS, POD_PHOTO_HARD_LIMIT, POD_PHOTO_MAX_MB } from "../constants/index.js";

// POD photos: multipart files in "photos" (repeat the field), or JSON { "photos": ["data:image/jpeg;base64,..."] }
const podPhotos = [uploadImages("pods", "photos", POD_PHOTO_HARD_LIMIT, POD_PHOTO_MAX_MB), acceptBase64Images("pods", "photos", POD_PHOTO_HARD_LIMIT, POD_PHOTO_MAX_MB)];

const router = Router();
router.use(authenticate, allowRoles(ROLE_SLUGS.DRIVER)); // driver logins only (super admin passes too)

router.get("/trips", authorize("trips.view"), validate(v.driverList), c.driverList);
router.get("/trips/:id", authorize("trips.view"), validate(v.getById), c.driverGet);
router.post("/trips/:id/accept", authorize("trips.accept"), validate(v.getById), c.accept);
router.post("/trips/:id/decline", authorize("trips.reject"), validate(v.decline), c.decline);
router.post("/trips/:id/start", authorize("trips.accept"), validate(v.getById), c.start);
router.post("/trips/:id/location", authorize("trips.accept"), validate(trackingValidator.record), trackingController.record);
router.post("/trips/:id/stops/:stopId/complete", authorize("trips.accept"), validate(v.stopAction), c.completeStop);
router.post("/trips/:id/deliver", authorize("trips.accept"), validate(v.getById), c.deliver);

// Proof of delivery, for each drop-off after unloading
router.get("/trips/:id/pods", authorize("pods.view"), validate(podValidator.byId), podController.driverPods);
router.post("/trips/:id/stops/:stopId/pod", authorize("pods.upload"), ...podPhotos, validate(podValidator.upload), podController.upload);

export default router;
