import hashlib


def finding_fingerprint(provider: str, account_id: str, resource_type: str,
                        resource_key: str, rule_key: str) -> str:
    """Stable id of 'this rule on this resource in this account'.

    Same inputs -> same hash, so repeated scans never create duplicate findings.
    """
    raw = "|".join([provider, account_id, resource_type, resource_key, rule_key])
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()
