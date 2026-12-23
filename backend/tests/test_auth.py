def test_register_returns_token(client):
    r = client.post("/api/auth/register", json={"username": "bob", "password": "secret123"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["user"]["username"] == "bob"
    assert body["token"]


def test_register_duplicate_username_rejected(client):
    client.post("/api/auth/register", json={"username": "bob", "password": "secret123"})
    r = client.post("/api/auth/register", json={"username": "bob", "password": "secret123"})
    assert r.status_code == 400
    assert "已存在" in r.json()["detail"]


def test_register_short_password_rejected(client):
    r = client.post("/api/auth/register", json={"username": "bob", "password": "123"})
    assert r.status_code == 422


def test_login_wrong_password_rejected(client):
    client.post("/api/auth/register", json={"username": "bob", "password": "secret123"})
    r = client.post("/api/auth/login", json={"username": "bob", "password": "wrong-pass"})
    assert r.status_code == 401
    assert r.json()["detail"] == "用户名或密码错误"


def test_me_requires_token(client):
    r = client.get("/api/auth/me")
    assert r.status_code == 401


def test_me_with_token(client, auth_header):
    r = client.get("/api/auth/me", headers=auth_header)
    assert r.status_code == 200
    assert r.json()["username"] == "alice"


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["ok"] is True
