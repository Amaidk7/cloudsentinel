from .base import FAIL, PASS, UNKNOWN, rule

# Actions that deserve a specific resource scope rather than "*".
SENSITIVE_PREFIXES = ("iam:", "kms:", "sts:assumerole", "s3:put", "s3:delete",
                      "ec2:terminate", "rds:delete")


def _as_list(value):
    if value is None:
        return []
    return value if isinstance(value, list) else [value]


def _allow_statements(config):
    doc = config.get("PolicyDocument")
    if doc is None:
        return None
    statements = _as_list(doc.get("Statement"))
    return [s for s in statements if isinstance(s, dict) and s.get("Effect") == "Allow"]


def _is_admin(statement):
    return "*" in _as_list(statement.get("Action")) and "*" in _as_list(statement.get("Resource"))


@rule(
    key="IAM_NO_ADMIN_WILDCARD",
    title="IAM policy grants full administrator access",
    resource_type="AWS::IAM::Policy",
    severity="CRITICAL",
    remediation="Replace Action '*' on Resource '*' with the specific actions and resources needed.",
)
def iam_no_admin_wildcard(config):
    allows = _allow_statements(config)
    if allows is None:
        return UNKNOWN, {"reason": "policy document not collected"}
    bad = [i for i, s in enumerate(allows) if _is_admin(s)]
    if bad:
        return FAIL, {"statement_indexes": bad}
    return PASS, {}


@rule(
    key="IAM_NO_WILDCARD_RESOURCE",
    title="Sensitive IAM action allowed on all resources",
    resource_type="AWS::IAM::Policy",
    severity="HIGH",
    remediation="Scope sensitive actions to specific resource ARNs instead of '*'.",
)
def iam_no_wildcard_resource(config):
    allows = _allow_statements(config)
    if allows is None:
        return UNKNOWN, {"reason": "policy document not collected"}
    risky = []
    for s in allows:
        if _is_admin(s) or "*" not in _as_list(s.get("Resource")):
            continue  # admin policies are reported by IAM_NO_ADMIN_WILDCARD
        for action in _as_list(s.get("Action")):
            a = str(action).lower()
            if a.endswith(":*") or a.startswith(SENSITIVE_PREFIXES):
                risky.append(str(action))
    if risky:
        return FAIL, {"actions": sorted(set(risky))}
    return PASS, {}


@rule(
    key="IAM_USER_MFA_ENABLED",
    title="IAM user has no MFA device",
    resource_type="AWS::IAM::User",
    severity="HIGH",
    remediation="Enrol the user in multi-factor authentication.",
)
def iam_user_mfa(config):
    if "MFAEnabled" not in config:
        return UNKNOWN, {"reason": "MFA status not collected"}
    enabled = bool(config["MFAEnabled"])
    return (PASS if enabled else FAIL), {"mfa_enabled": enabled}
