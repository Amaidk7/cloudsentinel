export const AUDIT_LABEL: Record<string, string> = {
  "organization.created": "Organization created",
  "member.added": "Team member added",
  "cloud_account.created": "Cloud account added",
  "scan.started": "Scan started",
  "scan.cancel_requested": "Scan cancelled",
  "finding.opened": "Finding opened by a scan",
  "finding.reopened": "Finding reopened by a scan",
  "finding.resolved": "Finding resolved",
  "finding.status_changed": "Finding status changed",
  "finding.assigned": "Finding assigned",
  "finding.commented": "Comment added",
  "finding.fix_submitted": "Fix submitted for verification",
  "finding.fix_not_verified": "Fix not verified by re-scan",
  "finding.acceptance_expired": "Risk acceptance expired",
  "simulator.fix_applied": "Demo fix applied",
  "simulator.reset": "Demo cloud reset",
};

export const auditLabel = (action: string) => AUDIT_LABEL[action] ?? action;
