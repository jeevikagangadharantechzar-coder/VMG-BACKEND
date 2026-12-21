import jwt from "jsonwebtoken";
import { jwt as jwtConfig } from "../config/env.js";

const signToken = (payload) => jwt.sign(payload, jwtConfig.secret, { expiresIn: jwtConfig.expiresIn });
const verifyToken = (token) => jwt.verify(token, jwtConfig.secret);

// Active users get a new token at most once an hour (sooner if JWT_EXPIRES_IN is very short).
const RENEW_AFTER_SECONDS = 60 * 60;
const shouldRenew = ({ iat, exp }) => Date.now() / 1000 - iat > Math.min(RENEW_AFTER_SECONDS, (exp - iat) / 2);

export { signToken, verifyToken, shouldRenew };
