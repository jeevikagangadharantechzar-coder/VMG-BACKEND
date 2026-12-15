// Driver list for the planner (assign dropdown). Only drivers are returned, never other staff or customer logins.
import { User, Booking } from "../models/index.model.js";
import { getPagination, buildMeta, getSort } from "../utils/index.js";
import { BOOKING_STATUS as B, ROLE_SLUGS } from "../constants/index.js";
import * as settingService from "./setting.service.js";

const OPEN = [B.ASSIGNED, B.ACCEPTED, B.IN_TRANSIT];

const list = async (q) => {
  const { page, limit, skip } = getPagination(q);
  const where = { deletedAt: null, role: { slug: ROLE_SLUGS.DRIVER } };
  if (q.status) where.status = q.status;
  if (q.search) where.OR = [{ name: { contains: q.search } }, { phone: { contains: q.search } }];

  const [rows, total, blockOnPod] = await Promise.all([
    User.findMany({
      where,
      select: { id: true, name: true, phone: true, avatar: true, status: true },
      orderBy: getSort(q, ["name", "createdAt"], { name: "asc" }),
      skip,
      take: limit,
    }),
    User.count({ where }),
    settingService.get("pod.block_assignment_when_pending", true),
  ]);

  const grouped = await Booking.groupBy({
    by: ["driverId", "status"],
    where: { driverId: { in: rows.map((d) => d.id) }, status: { in: [...OPEN, B.DELIVERED] } },
    _count: { _all: true },
  });
  const countOf = (id, statuses) =>
    grouped.filter((g) => g.driverId === id && statuses.includes(g.status)).reduce((n, g) => n + g._count._all, 0);

  const items = rows.map((d) => {
    const awaitingPod = countOf(d.id, [B.DELIVERED]);
    // Same rules as POST /bookings/:id/assign
    let blockedReason = null;
    if (d.status !== "ACTIVE") blockedReason = `Driver account is ${d.status.toLowerCase()}`;
    else if (blockOnPod && awaitingPod) blockedReason = `${awaitingPod} trip${awaitingPod === 1 ? "" : "s"} awaiting POD`;
    return { ...d, openTrips: countOf(d.id, OPEN), awaitingPod, canAssign: !blockedReason, blockedReason };
  });
  return { items, meta: buildMeta(total, page, limit) };
};

export { list };
