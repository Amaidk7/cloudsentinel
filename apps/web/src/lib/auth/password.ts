import { compare, hash } from "bcryptjs";

const ROUNDS = 12;

export const hashPassword = (plain: string) => hash(plain, ROUNDS);
export const verifyPassword = (plain: string, hashed: string) => compare(plain, hashed);
