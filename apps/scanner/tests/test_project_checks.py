from cloudsentinel.project_checks import default_host_ports_in_compose, find_secrets


def test_detects_secret_shapes():
    assert find_secrets("key = AKIAABCDEFGHIJKLMNOP") == ["AWS access key id"]
    assert find_secrets("-----BEGIN RSA PRIVATE KEY-----\nabc") == ["private key block"]
    assert "GitHub token" in find_secrets("token ghp_" + "a" * 36)
    assert find_secrets('AUTH_SECRET="' + "A" * 40 + '"') == ["long AUTH_SECRET value"]


def test_clean_text_and_placeholders_pass():
    assert find_secrets('AUTH_SECRET="replace-with-a-random-local-secret"') == []
    assert find_secrets("AWS_ACCESS_KEY_ID = testing") == []
    assert find_secrets("nothing to see here") == []


def test_compose_port_check():
    good = '    ports:\n      - "127.0.0.1:54173:5432"\n      - "127.0.0.1:63791:6379"\n'
    bad = '    ports:\n      - "5432:5432"\n      - "127.0.0.1:3000:3000"\n'
    assert default_host_ports_in_compose(good) == []
    assert default_host_ports_in_compose(bad) == ["5432", "3000"]
