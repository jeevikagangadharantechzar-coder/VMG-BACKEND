// Billing: invoices from completed trips + payments received.
//   Customer app: /api/billing/me/invoices
//   Admin web:    everything else (staff only)
import { Router } from "express";
import { billingController as c } from "../controllers/index.controller.js";
import { billingValidator as v } from "../validators/index.validator.js";
import { authenticate, authorize, requireCustomer, requireStaff, validate } from "../middlewares/index.middleware.js";

const router = Router();
router.use(authenticate);

/* ---------- Customer app ---------- */
router.get("/me/invoices", requireCustomer, authorize("invoices.view"), validate(v.myList), c.myList);
router.get("/me/invoices/:id", requireCustomer, authorize("invoices.view"), validate(v.byId), c.myGet);

/* ---------- Admin web ---------- */
router.use(requireStaff);

// Billing page
router.get("/summary", authorize("invoices.view"), c.summary);
router.get("/unbilled", authorize("invoices.view"), validate(v.unbilled), c.unbilled);

// Invoices
router.get("/invoices", authorize("invoices.view"), validate(v.list), c.list);
router.post("/invoices", authorize("invoices.create"), validate(v.create), c.create);
router.post("/invoices/generate", authorize("invoices.create"), validate(v.generate), c.generate);
router.get("/invoices/:id", authorize("invoices.view"), validate(v.byId), c.getById);
router.put("/invoices/:id", authorize("invoices.update"), validate(v.update), c.update);
router.delete("/invoices/:id", authorize("invoices.delete"), validate(v.byId), c.remove);
router.post("/invoices/:id/issue", authorize("invoices.update"), validate(v.byId), c.issue);
router.post("/invoices/:id/send", authorize("invoices.send"), validate(v.byId), c.send);
router.post("/invoices/:id/void", authorize("invoices.delete"), validate(v.voidInvoice), c.voidInvoice);

// Payments
router.post("/invoices/:id/payments", authorize("payments.create"), validate(v.addPayment), c.addPayment);
router.get("/payments", authorize("payments.view"), validate(v.listPayments), c.listPayments);
router.put("/payments/:id", authorize("payments.update"), validate(v.updatePayment), c.updatePayment);
router.delete("/payments/:id", authorize("payments.update"), validate(v.byId), c.removePayment);

export default router;
