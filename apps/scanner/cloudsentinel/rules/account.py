from .base import FAIL, PASS, UNKNOWN, rule


@rule(
    key="CLOUDTRAIL_ENABLED",
    title="No CloudTrail trail is logging",
    resource_type="AWS::Account",
    severity="HIGH",
    remediation="Create a multi-region CloudTrail trail and make sure logging is turned on.",
)
def cloudtrail_enabled(config):
    if "Trails" not in config:
        return UNKNOWN, {"reason": "trail list not collected"}
    trails = config["Trails"] or []
    logging_trails = [t for t in trails if t.get("IsLogging")]
    if logging_trails:
        return PASS, {"logging_trails": len(logging_trails)}
    return FAIL, {"trails_found": len(trails), "logging_trails": 0}
