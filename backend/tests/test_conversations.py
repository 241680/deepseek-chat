def _mk_client(client, username):
    client.post("/api/auth/register", json={"username": username, "password": "secret123"})
    r = client.post("/api/auth/login", json={"username": username, "password": "secret123"})
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_create_and_list(client, auth_header):
    r = client.post("/api/conversations", json={}, headers=auth_header)
    assert r.status_code == 201
    cid = r.json()["id"]
    assert r.json()["title"] == "新对话"

    r = client.get("/api/conversations", headers=auth_header)
    assert r.status_code == 200
    assert [c["id"] for c in r.json()] == [cid]


def test_rename(client, auth_header):
    cid = client.post("/api/conversations", json={}, headers=auth_header).json()["id"]
    r = client.patch(f"/api/conversations/{cid}", json={"title": "周报模板"}, headers=auth_header)
    assert r.status_code == 200
    assert r.json()["title"] == "周报模板"


def test_delete_removes_conversation(client, auth_header):
    cid = client.post("/api/conversations", json={}, headers=auth_header).json()["id"]
    r = client.delete(f"/api/conversations/{cid}", headers=auth_header)
    assert r.status_code == 204
    assert client.get("/api/conversations", headers=auth_header).json() == []
    assert client.get(f"/api/conversations/{cid}/messages", headers=auth_header).status_code == 404


def test_messages_empty(client, auth_header):
    cid = client.post("/api/conversations", json={}, headers=auth_header).json()["id"]
    r = client.get(f"/api/conversations/{cid}/messages", headers=auth_header)
    assert r.status_code == 200
    assert r.json() == []


def test_other_users_conversation_is_404(client):
    alice = _mk_client(client, "alice")
    bob = _mk_client(client, "bob")
    cid = client.post("/api/conversations", json={}, headers=alice).json()["id"]
    assert client.get(f"/api/conversations/{cid}/messages", headers=bob).status_code == 404
    assert client.patch(f"/api/conversations/{cid}", json={"title": "x"}, headers=bob).status_code == 404
    assert client.delete(f"/api/conversations/{cid}", headers=bob).status_code == 404


def test_requires_auth(client):
    assert client.get("/api/conversations").status_code == 401
