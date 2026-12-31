import { billingService as s } from "../services/index.service.js";
import { success } from "../utils/index.js";

const sendPage = async (res, load, message) => {
  const { items, meta } = await load;
  success(res, items, message, 200, meta);
};

/* ---------- Billing page ---------- */
const summary = async (req, res) => success(res, await s.summary(), "Billing summary fetched");
const unbilled = async (req, res) => {
  const { customers, meta } = await s.unbilled(req.validatedQuery);
  success(res, customers, "Trips to invoice fetched", 200, meta);
};
const create = async (req, res) => success(res, await s.create(req.body, req.user), "Draft invoice created");
const generate = async (req, res) => {
  const result = await s.generate(req.body, req.user);
  success(res, result, `${result.created === 1 ? "1 draft invoice" : `${result.created} draft invoices`} created`);
};

/* ---------- Invoices ---------- */
const list = (req, res) => sendPage(res, s.list(req.validatedQuery), "Invoices fetched");
const getById = async (req, res) => success(res, await s.getById(req.params.id), "Invoice fetched");
const update = async (req, res) => success(res, await s.update(req.params.id, req.body, req.user), "Draft invoice updated");
const remove = async (req, res) => success(res, await s.remove(req.params.id), "Draft invoice deleted");
const issue = async (req, res) => {
  const inv = await s.issue(req.params.id, req.user);
  success(res, inv, `Invoice ${inv.invoiceNo} issued`);
};
const send = async (req, res) => {
  const { invoice, emailed, recipients } = await s.send(req.params.id, req.user);
  success(
    res,
    { ...invoice, emailed, recipients },
    emailed ? `Invoice ${invoice.invoiceNo} sent to ${recipients.join(", ")}` : `Invoice ${invoice.invoiceNo} is issued, but the email was not sent (email is not set up on the server)`
  );
};
const voidInvoice = async (req, res) => {
  const inv = await s.voidInvoice(req.params.id, req.body.reason, req.user);
  success(res, inv, `Invoice ${inv.invoiceNo} voided. Its trips can be invoiced again`);
};

/* ---------- Payments ---------- */
const addPayment = async (req, res) => {
  const inv = await s.addPayment(req.params.id, req.body, req.user);
  success(res, inv, inv.status === "PAID" ? "Payment recorded. Invoice fully paid" : "Payment recorded");
};
const updatePayment = async (req, res) => success(res, await s.updatePayment(req.params.id, req.body), "Payment updated");
const removePayment = async (req, res) => success(res, await s.removePayment(req.params.id), "Payment removed");
const listPayments = (req, res) => sendPage(res, s.listPayments(req.validatedQuery), "Payments fetched");

/* ---------- Customer app ---------- */
const myList = (req, res) => sendPage(res, s.myList(req.user.customerId, req.validatedQuery), "Invoices fetched");
const myGet = async (req, res) => success(res, await s.myGet(req.user.customerId, req.params.id), "Invoice fetched");

export {
  summary, unbilled, create, generate, list, getById, update, remove, issue, send, voidInvoice,
  addPayment, updatePayment, removePayment, listPayments, myList, myGet,
};
