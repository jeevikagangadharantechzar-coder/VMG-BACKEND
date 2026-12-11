import bcrypt from "bcryptjs";
import { bcryptRounds } from "../config/env.js";

const hashPassword = (plain) => bcrypt.hash(plain, bcryptRounds);
const comparePassword = (plain, hash) => bcrypt.compare(plain, hash);

export { hashPassword, comparePassword };
