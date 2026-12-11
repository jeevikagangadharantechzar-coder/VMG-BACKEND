import jwt from "jsonwebtoken";
import { jwt as jwtConfig } from "../config/env.js";

const signToken = (payload) => jwt.sign(payload, jwtConfig.secret, { expiresIn: jwtConfig.expiresIn });
const verifyToken = (token) => jwt.verify(token, jwtConfig.secret);

export { signToken, verifyToken };
