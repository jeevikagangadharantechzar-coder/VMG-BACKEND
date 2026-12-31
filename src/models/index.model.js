// Central access point for all Prisma models (schemas live in prisma/schema/*.prisma).
// Usage: import { User, Role } from "../models/index.model.js";
import prisma from "../config/db.js";

export { prisma };
export const User = prisma.user;
export const Role = prisma.role;
export const Permission = prisma.permission;
export const RolePermission = prisma.rolePermission;
export const Setting = prisma.setting;
export const PasswordReset = prisma.passwordReset;
export const Customer = prisma.customer;
export const CustomerContact = prisma.customerContact;
export const Booking = prisma.booking;
export const BookingRoute = prisma.bookingRoute;
export const BookingStop = prisma.bookingStop;
export const BookingEvent = prisma.bookingEvent;
export const SavedLocation = prisma.savedLocation;
export const Truck = prisma.truck;
export const TripLocation = prisma.tripLocation;
export const TripPod = prisma.tripPod;
export const TripPodPhoto = prisma.tripPodPhoto;
export const Invoice = prisma.invoice;
export const InvoiceItem = prisma.invoiceItem;
export const InvoicePayment = prisma.invoicePayment;
export const DeviceToken = prisma.deviceToken;
export const Notification = prisma.notification;
