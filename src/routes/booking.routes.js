import { Router } from "express";
import { bookingController as c, locationController as l, trackingController, podController } from "../controllers/index.controller.js";
import { bookingValidator as v, trackingValidator, podValidator } from "../validators/index.validator.js";
import { authenticate, authorize, requireCustomer, requireStaff, validate } from "../middlewares/index.middleware.js";

const router = Router();
router.use(authenticate);

/* ---------- Customer app: /api/bookings/me ---------- */
const me = [requireCustomer];
router.get("/me/options", ...me, authorize("bookings.create"), c.options);
router.get("/me/home", ...me, authorize("bookings.view"), c.home);

// Saved places for the Destination screen (before /me/:id so "locations" is not read as an id)
router.get("/me/locations", ...me, authorize("bookings.create"), validate(v.locationList), l.list);
router.post("/me/locations", ...me, authorize("bookings.create"), validate(v.locationCreate), l.create);
router.put("/me/locations/:id", ...me, authorize("bookings.create"), validate(v.locationUpdate), l.update);
router.delete("/me/locations/:id", ...me, authorize("bookings.create"), validate(v.locationId), l.remove);
// "Choose on map": pin position -> address (before /me/:id so "geocode" is not read as an id)
router.get("/me/geocode/reverse", ...me, authorize("bookings.create"), validate(v.reverseGeocode), l.reverseGeocode);

router.get("/me", ...me, authorize("bookings.view"), validate(v.myList), c.myList);
router.post("/me", ...me, authorize("bookings.create"), validate(v.create), c.create);
router.get("/me/:id", ...me, authorize("bookings.view"), validate(v.getById), c.myGet);
router.get("/me/:id/tracking", ...me, authorize("trips.track"), validate(trackingValidator.byId), trackingController.myTrip);
router.get("/me/:id/pods", ...me, authorize("pods.view"), validate(podValidator.byId), podController.myPods);
router.put("/me/:id", ...me, authorize("bookings.update"), validate(v.update), c.myUpdate);
router.post("/me/:id/cancel", ...me, authorize("bookings.update"), validate(v.cancel), c.myCancel);

/* ---------- Admin web (Trips): every route below is staff only ---------- */
router.use(requireStaff);
router.get("/", authorize("bookings.view"), validate(v.list), c.list);
router.post("/", authorize("bookings.create"), validate(v.adminCreate), c.adminCreate);
router.get("/:id", authorize("bookings.view"), validate(v.getById), c.getById);
router.put("/:id", authorize("bookings.update"), validate(v.update), c.adminUpdate);
router.post("/:id/confirm", authorize("trips.convert"), validate(v.confirm), c.confirm);
router.post("/:id/assign", authorize("trips.assign"), validate(v.assign), c.assign);
router.post("/:id/reject", authorize("bookings.update"), validate(v.reject), c.reject);
router.post("/:id/cancel", authorize("bookings.update"), validate(v.adminCancel), c.adminCancel);
router.post("/:id/complete", authorize("pods.verify"), validate(v.complete), c.complete);

export default router;
