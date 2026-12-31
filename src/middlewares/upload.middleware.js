import fs from "fs";
import path from "path";
import crypto from "crypto";
import multer from "multer";
import { ApiError } from "../utils/index.js";

export const UPLOAD_ROOT = path.resolve("uploads");

const IMAGE_TYPES = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };

/**
 * Accepts one image in `field` (multipart/form-data) and saves it to uploads/<folder>/.
 * Sets req.file.url = "/uploads/<folder>/<file>" (served statically by app.js).
 * JSON requests pass through untouched, so the same route accepts JSON or multipart.
 */
export const uploadImage = (folder, field, maxMb = 2) => {
  const dir = path.join(UPLOAD_ROOT, folder);
  fs.mkdirSync(dir, { recursive: true });

  const upload = multer({
    storage: multer.diskStorage({
      destination: dir,
      filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${IMAGE_TYPES[file.mimetype]}`),
    }),
    limits: { fileSize: maxMb * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) =>
      IMAGE_TYPES[file.mimetype] ? cb(null, true) : cb(ApiError.badRequest("Only JPG, PNG or WEBP images are allowed")),
  }).single(field);

  return (req, res, next) =>
    upload(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        return next(ApiError.badRequest(err.code === "LIMIT_FILE_SIZE" ? `Image must be ${maxMb} MB or smaller` : err.message));
      }
      if (err) return next(err);
      if (req.file) req.file.url = `/uploads/${folder}/${req.file.filename}`;
      next();
    });
};

/**
 * For multipart requests the JSON payload is sent in a text field named "data".
 * Turns it back into req.body so the normal validators work.
 */
export const parseMultipartJson = (req, res, next) => {
  if (typeof req.body?.data === "string") {
    try {
      req.body = JSON.parse(req.body.data);
    } catch {
      throw ApiError.badRequest("Field 'data' must be valid JSON");
    }
  }
  next();
};

/** Deletes an uploaded file (used when the request fails or a picture is replaced). */
export const removeUpload = (url) => {
  if (!url?.startsWith("/uploads/")) return;
  const file = path.join(UPLOAD_ROOT, url.replace(/^\/uploads\//, ""));
  if (file.startsWith(UPLOAD_ROOT)) fs.promises.unlink(file).catch(() => {});
};

/**
 * Same as uploadImage but for JSON bodies: accepts the image as a base64 data URL,
 * e.g. { "profilePicture": "data:image/png;base64,iVBORw0..." } (handy for mobile apps).
 * Skipped when a multipart file was already uploaded or the field is not a data URL.
 */
export const acceptBase64Image = (folder, field, maxMb = 2) => {
  const dir = path.join(UPLOAD_ROOT, folder);
  fs.mkdirSync(dir, { recursive: true });

  return async (req, res, next) => {
    const value = req.body?.[field];
    if (req.file || typeof value !== "string" || !value.startsWith("data:")) return next();

    const match = value.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/);
    if (!match) throw ApiError.badRequest(`'${field}' must be a JPG, PNG or WEBP image as a base64 data URL`);
    const buffer = Buffer.from(match[2], "base64");
    if (!buffer.length) throw ApiError.badRequest(`'${field}' is empty`);
    if (buffer.length > maxMb * 1024 * 1024) throw ApiError.badRequest(`Image must be ${maxMb} MB or smaller`);

    const filename = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${IMAGE_TYPES[match[1]]}`;
    await fs.promises.writeFile(path.join(dir, filename), buffer);
    req.file = { filename, url: `/uploads/${folder}/${filename}` };
    delete req.body[field];
    next();
  };
};

/**
 * Several images in `field` (multipart/form-data, the same field repeated), saved to uploads/<folder>/.
 * Sets req.files[i].url. JSON requests pass through untouched (see acceptBase64Images).
 */
export const uploadImages = (folder, field, maxCount, maxMb = 5) => {
  const dir = path.join(UPLOAD_ROOT, folder);
  fs.mkdirSync(dir, { recursive: true });

  const upload = multer({
    storage: multer.diskStorage({
      destination: dir,
      filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${IMAGE_TYPES[file.mimetype]}`),
    }),
    limits: { fileSize: maxMb * 1024 * 1024, files: maxCount },
    fileFilter: (req, file, cb) =>
      IMAGE_TYPES[file.mimetype] ? cb(null, true) : cb(ApiError.badRequest("Only JPG, PNG or WEBP images are allowed")),
  }).array(field, maxCount);

  return (req, res, next) =>
    upload(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        const message = {
          LIMIT_FILE_SIZE: `Each image must be ${maxMb} MB or smaller`,
          LIMIT_FILE_COUNT: `At most ${maxCount} images`,
          LIMIT_UNEXPECTED_FILE: `Send the images in the '${field}' field (at most ${maxCount})`,
        }[err.code];
        return next(ApiError.badRequest(message ?? err.message));
      }
      if (err) return next(err);
      (req.files || []).forEach((f) => { f.url = `/uploads/${folder}/${f.filename}`; });
      next();
    });
};

/**
 * Same as uploadImages but for JSON bodies (handy for mobile apps):
 * { "photos": ["data:image/jpeg;base64,/9j/4AAQ...", ...] }. Skipped when files were sent as multipart.
 */
export const acceptBase64Images = (folder, field, maxCount, maxMb = 5) => {
  const dir = path.join(UPLOAD_ROOT, folder);
  fs.mkdirSync(dir, { recursive: true });

  return async (req, res, next) => {
    const values = req.body?.[field];
    if (req.files?.length || values === undefined) return next();
    const list = Array.isArray(values) ? values : [values];
    if (list.length > maxCount) throw ApiError.badRequest(`At most ${maxCount} images`);

    const buffers = list.map((value, i) => {
      const match = typeof value === "string" && value.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/);
      if (!match) throw ApiError.badRequest(`'${field}[${i}]' must be a JPG, PNG or WEBP image as a base64 data URL`);
      const buffer = Buffer.from(match[2], "base64");
      if (!buffer.length) throw ApiError.badRequest(`'${field}[${i}]' is empty`);
      if (buffer.length > maxMb * 1024 * 1024) throw ApiError.badRequest(`Each image must be ${maxMb} MB or smaller`);
      return { buffer, ext: IMAGE_TYPES[match[1]] };
    });

    req.files = [];
    for (const { buffer, ext } of buffers) {
      const filename = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${ext}`;
      await fs.promises.writeFile(path.join(dir, filename), buffer);
      req.files.push({ filename, url: `/uploads/${folder}/${filename}` });
    }
    delete req.body[field];
    next();
  };
};
