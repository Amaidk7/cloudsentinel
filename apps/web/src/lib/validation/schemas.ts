import { z } from "zod";
import { SEVERITIES, STATUSES } from "@/lib/finding-types";
import { ROLES } from "@/lib/permissions";

const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(10, "Use at least 10 characters").max(128);

export const loginSchema = z.object({ email, password: z.string().min(1).max(128) });

export const signupSchema = z.object({
  name: z.string().trim().min(1).max(100),
  orgName: z.string().trim().min(2).max(100),
  email,
  password,
});

export const addMemberSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email,
  password,
  role: z.enum(ROLES),
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});

export const createAccountSchema = z.object({ kind: z.literal("DEMO") });

// Only us-east-1 for now: the synthetic Moto fixtures are built for that region.
export const startScanSchema = z.object({
  scanMode: z.literal("FULL").default("FULL"), // "INCREMENTAL" arrives in Stage 8
  region: z.enum(["us-east-1"]).default("us-east-1"),
});

// ---- findings list filters ("" from an HTML form means "not set") ----

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const findingsQuerySchema = paginationSchema.extend({
  severity: z.preprocess(blankToUndefined, z.enum(SEVERITIES).optional()),
  status: z.preprocess(blankToUndefined, z.enum([...STATUSES, "ACTIVE", "ALL"] as const).default("ACTIVE")),
  rule: z.preprocess(blankToUndefined, z.string().trim().max(100).optional()),
  q: z.preprocess(blankToUndefined, z.string().trim().max(100).optional()),
});
