from cloudsentinel.adapters.provider_interface import InventoryResult
from cloudsentinel.inventory.normalize import config_fingerprint, make_resource, tags_to_dict


def test_fingerprint_ignores_key_order():
    assert config_fingerprint({"a": 1, "b": 2}) == config_fingerprint({"b": 2, "a": 1})


def test_fingerprint_changes_when_config_changes():
    assert config_fingerprint({"Encrypted": False}) != config_fingerprint({"Encrypted": True})


def test_tags_to_dict():
    assert tags_to_dict([{"Key": "env", "Value": "prod"}, {"Key": "x"}]) == {"env": "prod", "x": ""}
    assert tags_to_dict(None) == {}


def test_make_resource_shape():
    r = make_resource(rtype="AWS::EC2::Volume", key="vol-1", region="us-east-1", config={"Encrypted": True})
    assert set(r) == {"type", "key", "region", "config", "tags", "fingerprint"}
    assert r["tags"] == {} and len(r["fingerprint"]) == 64


def test_inventory_result_complete_flag():
    assert InventoryResult().complete is True
    assert InventoryResult(errors={"rds": "ClientError"}).complete is False
