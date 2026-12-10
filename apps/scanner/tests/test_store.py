
import json
import uuid
from pathlib import Path
from urllib.parse import urlparse

from dotenv import dotenv_values

from cloudsentinel.findings.fingerprint import finding_fingerprint
from cloudsentinel.worker.store import PgStore


def test_migrate_simulator_resource_keys():
    env_path = Path(__file__).resolve().parents[2] / "web" / ".env"
    dsn = dotenv_values(env_path).get("TEST_DATABASE_URL")

    assert dsn, "TEST_DATABASE_URL is missing."

    db_name = urlparse(dsn).path.lstrip("/")
    assert db_name == "cloudsentinel_test", (
        f"Refusing to run integration test against database: {db_name}"
    )

    store = PgStore(dsn)

    class RollbackTestData(Exception):
        pass

    suffix = uuid.uuid4().hex
    org_id = f"test-org-{suffix}"
    account_id = f"test-account-{suffix}"
    resource_id = f"test-resource-{suffix}"
    finding_id = f"test-finding-{suffix}"
    task_id = f"test-task-{suffix}"
    fix_id = f"test-fix-{suffix}"

    external_ref = f"test-external-{suffix}"
    old_key = f"sg-old-{suffix}"
    new_key = "demo-sg:us-east-1:demo-open-sg"
    rule_key = "SG_NO_WORLD_SSH"

    try:
        with store.conn.transaction():
            store.conn.execute(
                "INSERT INTO organizations (id, name) VALUES (%s, %s)",
                (org_id, "Migration Test"),
            )

            store.conn.execute(
                """INSERT INTO cloud_accounts
                   (id, organization_id, display_name, external_account_ref)
                   VALUES (%s, %s, %s, %s)""",
                (account_id, org_id, "Migration Test Account", external_ref),
            )

            store.conn.execute(
                """INSERT INTO cloud_resources
                   (id, organization_id, cloud_account_id, resource_type,
                    resource_key, region, config_json, tags_json,
                    fingerprint, last_seen_at)
                   VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb,
                           '{}'::jsonb, %s, now() AT TIME ZONE 'utc')""",
                (
                    resource_id,
                    org_id,
                    account_id,
                    "AWS::EC2::SecurityGroup",
                    old_key,
                    "us-east-1",
                    json.dumps({"GroupName": "demo-open-sg"}),
                    "test-config-fingerprint",
                ),
            )

            old_fingerprint = finding_fingerprint(
                "aws",
                external_ref,
                "AWS::EC2::SecurityGroup",
                old_key,
                rule_key,
            )

            store.conn.execute(
                """INSERT INTO findings
                   (id, organization_id, cloud_account_id, resource_id,
                    rule_key, rule_version, fingerprint, title, severity,
                    evidence_json, first_seen_at, last_seen_at)
                   VALUES (%s, %s, %s, %s, %s, 1, %s, %s,
                           'HIGH'::"Severity", '{}'::jsonb,
                           now() AT TIME ZONE 'utc',
                           now() AT TIME ZONE 'utc')""",
                (
                    finding_id,
                    org_id,
                    account_id,
                    resource_id,
                    rule_key,
                    old_fingerprint,
                    "Migration test finding",
                ),
            )

            store.conn.execute(
                """INSERT INTO remediation_tasks
                   (id, organization_id, finding_id)
                   VALUES (%s, %s, %s)""",
                (task_id, org_id, finding_id),
            )

            store.conn.execute(
                """INSERT INTO simulator_fixes
                   (id, organization_id, cloud_account_id, rule_key, resource_key)
                   VALUES (%s, %s, %s, %s, %s)""",
                (fix_id, org_id, account_id, rule_key, old_key),
            )

            resources = [
                {
                    "type": "AWS::EC2::SecurityGroup",
                    "key": new_key,
                    "config": {"GroupName": "demo-open-sg"},
                }
            ]

            migrated = store.migrate_simulator_resource_keys(
                account_id, "aws", external_ref, resources
            )

            assert migrated == 1

            resource = store.conn.execute(
                "SELECT resource_key FROM cloud_resources WHERE id = %s",
                (resource_id,),
            ).fetchone()

            finding = store.conn.execute(
                "SELECT id, resource_id, fingerprint FROM findings WHERE id = %s",
                (finding_id,),
            ).fetchone()

            fix = store.conn.execute(
                """SELECT resource_key FROM simulator_fixes
                   WHERE id = %s""",
                (fix_id,),
            ).fetchone()

            task = store.conn.execute(
                "SELECT finding_id FROM remediation_tasks WHERE id = %s",
                (task_id,),
            ).fetchone()

            expected_fingerprint = finding_fingerprint(
                "aws",
                external_ref,
                "AWS::EC2::SecurityGroup",
                new_key,
                rule_key,
            )

            assert resource[0] == new_key
            assert finding == (finding_id, resource_id, expected_fingerprint)
            assert fix[0] == new_key
            assert task[0] == finding_id

            # A second migration must be a no-op.
            assert store.migrate_simulator_resource_keys(
                account_id, "aws", external_ref, resources
            ) == 0

            raise RollbackTestData()

    except RollbackTestData:
        pass
    finally:
        if store._conn is not None:
            store._conn.close()
