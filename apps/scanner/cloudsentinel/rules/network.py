from .base import FAIL, PASS, UNKNOWN, rule

WORLD_V4 = "0.0.0.0/0"
WORLD_V6 = "::/0"


def world_exposed_ports(config, ports):
    """Return list of {port, cidr} where any of `ports` is open to the world.

    Handles port ranges (e.g. 0-65535) and protocol "-1" (all traffic).
    """
    exposed = []
    for perm in config.get("IpPermissions", []):
        proto = str(perm.get("IpProtocol"))
        if proto not in ("tcp", "-1"):
            continue
        lo = perm.get("FromPort", 0) if proto == "tcp" else 0
        hi = perm.get("ToPort", 65535) if proto == "tcp" else 65535
        if lo is None or hi is None:
            continue
        cidrs = [r.get("CidrIp") for r in perm.get("IpRanges", [])]
        cidrs += [r.get("CidrIpv6") for r in perm.get("Ipv6Ranges", [])]
        world = [c for c in cidrs if c in (WORLD_V4, WORLD_V6)]
        for port in ports:
            if lo <= port <= hi:
                exposed += [{"port": port, "cidr": c} for c in world]
    return exposed


def _sg_check(config, ports):
    if "IpPermissions" not in config:
        return UNKNOWN, {"reason": "inbound rules not collected"}
    exposed = world_exposed_ports(config, ports)
    if exposed:
        return FAIL, {"exposed": exposed}
    return PASS, {}


@rule(
    key="SG_NO_WORLD_SSH",
    title="Security group allows SSH from the internet",
    resource_type="AWS::EC2::SecurityGroup",
    severity="CRITICAL",
    remediation="Restrict SSH (TCP 22) to an approved trusted range or a private access path.",
)
def sg_no_world_ssh(config):
    return _sg_check(config, [22])


@rule(
    key="SG_NO_WORLD_RDP",
    title="Security group allows RDP from the internet",
    resource_type="AWS::EC2::SecurityGroup",
    severity="CRITICAL",
    remediation="Restrict RDP (TCP 3389) to an approved trusted range or a private access path.",
)
def sg_no_world_rdp(config):
    return _sg_check(config, [3389])


@rule(
    key="SG_NO_WORLD_DATABASE_PORTS",
    title="Security group exposes a database port to the internet",
    resource_type="AWS::EC2::SecurityGroup",
    severity="HIGH",
    remediation="Allow database ports (MySQL 3306, PostgreSQL 5432, SQL Server 1433) only from application subnets.",
)
def sg_no_world_db(config):
    return _sg_check(config, [3306, 5432, 1433])
