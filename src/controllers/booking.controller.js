import { bookingService as s } from "../services/index.service.js";
import { success, created } from "../utils/index.js";

const listed = (res, { items, meta }, message) => success(res, items, message, 200, meta);
const cid = (req) => req.user.customerId;

/* ---------- Customer app ---------- */
const options = async(req, res) => success(res, await s.options(cid(req)));
const home = async(req, res) => success(res, await s.home(cid(req), req.user));
const myList = async(req, res) => listed(res, await s.myList(cid(req), req.validatedQuery), "Bookings fetched");
const myGet = async(req, res) => success(res, await s.myGet(cid(req), req.params.id));
const create = async(req, res) => {
    const b = await s.create(cid(req), req.body, req.user);
    created(res, b, `Booking ${b.bookingCode} has been sent to our planner`);
};
const myUpdate = async(req, res) => success(res, await s.myUpdate(cid(req), req.params.id, req.body, req.user), "Booking updated");
const myCancel = async(req, res) => success(res, await s.myCancel(cid(req), req.params.id, req.body.reason, req.user), "Booking cancelled");

/* ---------- Admin web ---------- */
const list = async(req, res) => listed(res, await s.list(req.validatedQuery), "Bookings fetched");
const getById = async(req, res) => success(res, await s.getById(req.params.id));
const adminCreate = async(req, res) => {
    const b = await s.adminCreate(req.body, req.user);
    created(res, b, `Trip ${b.bookingCode} created`);
};
const adminUpdate = async(req, res) => success(res, await s.adminUpdate(req.params.id, req.body, req.user), "Booking updated");
const confirm = async(req, res) => success(res, await s.confirm(req.params.id, req.body, req.user), "Booking confirmed");
const assign = async(req, res) => success(res, await s.assign(req.params.id, req.body, req.user), "Driver assigned");
const reject = async(req, res) => success(res, await s.reject(req.params.id, req.body.reason, req.user), "Booking rejected");
const adminCancel = async(req, res) => success(res, await s.adminCancel(req.params.id, req.body.reason, req.user), "Booking cancelled");
const complete = async(req, res) => success(res, await s.complete(req.params.id, req.body.note, req.user), "Trip completed");


/* ---------- Driver app ---------- */
const driverList = async(req, res) => listed(res, await s.driverList(req.user.id, req.validatedQuery), "Trips fetched");
const driverGet = async(req, res) => success(res, await s.driverGet(req.user.id, req.params.id));
const accept = async(req, res) => success(res, await s.accept(req.user.id, req.params.id, req.user), "Trip accepted");
const decline = async(req, res) => success(res, await s.decline(req.user.id, req.params.id, req.body.reason, req.user), "Trip declined");
const start = async(req, res) => success(res, await s.start(req.user.id, req.params.id, req.user), "Trip started");
const completeStop = async(req, res) =>
    success(res, await s.completeStop(req.user.id, req.params.id, req.params.stopId, req.user), "Stop completed");
const deliver = async(req, res) => success(res, await s.deliver(req.user.id, req.params.id, req.user), "Trip delivered");

export {
    options,
    home,
    myList,
    myGet,
    create,
    myUpdate,
    myCancel,
    list,
    getById,
    adminCreate,
    adminUpdate,
    confirm,
    assign,
    reject,
    adminCancel,
    complete,
    driverList,
    driverGet,
    accept,
    decline,
    start,
    completeStop,
    deliver,
};