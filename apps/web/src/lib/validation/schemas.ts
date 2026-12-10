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

// ---- remediation workflow ----
export const statusChangeSchema = z
  .object({
    to: z.enum(["ACKNOWLEDGED", "IN_PROGRESS", "ACCEPTED_RISK", "OPEN"]),
    reason: z.preprocess(blankToUndefined, z.string().trim().max(500).optional()),
    until: z.preprocess(blankToUndefined, z.coerce.date().optional()),
  })
  .superRefine((v, ctx) => {
    if (v.to === "ACCEPTED_RISK" && (!v.reason || v.reason.length < 5)) {
      ctx.addIssue({ code: "custom", path: ["reason"], message: "Give a reason (at least 5 characters)." });
    }
    if (v.until) {
      const t = v.until.getTime();
      if (t <= Date.now() || t > Date.now() + 366 * 86_400_000) {
        ctx.addIssue({ code: "custom", path: ["until"], message: "The expiry date must be within the next year." });
      }
    }
  });

export const assignSchema = z.object({
  assigneeId: z.string().trim().min(1, "Choose a person").max(64),
  dueAt: z.preprocess(blankToUndefined, z.coerce.date().optional()),
});

export const commentSchema = z.object({
  body: z.string().trim().min(1, "Write something first").max(2000, "Keep it under 2000 characters"),
});
