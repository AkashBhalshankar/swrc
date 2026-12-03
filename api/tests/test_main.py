from fastapi.testclient import TestClient


def signup(client: TestClient, name: str, phone: str, password: str = "secret123"):
    return client.post(
        "/api/signup",
        json={"name": name, "phone": phone, "password": password},
    )


def test_health(client: TestClient):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"ok": True}


def test_first_signup_is_admin(client: TestClient):
    response = signup(client, "Admin", "9999999999")

    assert response.status_code == 200
    assert response.json()["user"]["role"] == "admin"
    assert response.json()["user"]["approved"] is True


def test_second_signup_is_pending(client: TestClient):
    signup(client, "Admin", "9999999999")
    response = signup(client, "Member", "8888888888")

    assert response.status_code == 200
    assert response.json()["pending"] is True

    login = client.post(
        "/api/login",
        json={"phone": "8888888888", "password": "secret123"},
    )
    assert login.status_code == 403
    assert "approval" in login.json()["detail"].lower()


def test_admin_can_approve_member(client: TestClient):
    admin_signup = signup(client, "Admin", "9999999999")
    admin_session = admin_signup.json()["session"]
    member_signup = signup(client, "Member", "8888888888")
    assert member_signup.json()["pending"] is True

    users = client.get(
        "/api/users",
        headers={"Authorization": f"Bearer {admin_session}"},
    ).json()
    member = next(user for user in users if user["phone"] == "8888888888")

    approval = client.post(
        f"/api/users/{member['id']}/approval",
        headers={"Authorization": f"Bearer {admin_session}"},
        json={"approved": True},
    )
    assert approval.status_code == 200

    login = client.post(
        "/api/login",
        json={"phone": "8888888888", "password": "secret123"},
    )
    assert login.status_code == 200
    assert login.json()["user"]["approved"] is True


def test_member_cannot_access_admin_routes(client: TestClient):
    admin_signup = signup(client, "Admin", "9999999999")
    admin_session = admin_signup.json()["session"]
    signup(client, "Member", "8888888888")

    users = client.get(
        "/api/users",
        headers={"Authorization": f"Bearer {admin_session}"},
    ).json()
    member = next(user for user in users if user["phone"] == "8888888888")
    client.post(
        f"/api/users/{member['id']}/approval",
        headers={"Authorization": f"Bearer {admin_session}"},
        json={"approved": True},
    )

    member_login = client.post(
        "/api/login",
        json={"phone": "8888888888", "password": "secret123"},
    )
    member_session = member_login.json()["session"]

    response = client.get(
        "/api/users",
        headers={"Authorization": f"Bearer {member_session}"},
    )
    assert response.status_code == 403
    assert "admin" in response.json()["detail"].lower()


def test_wrong_passcode_is_rejected(client: TestClient):
    response = client.post(
        "/api/token",
        json={"room": "srwc-main", "passcode": "wrong", "name": "Guest"},
    )

    assert response.status_code == 403
    assert "passcode" in response.json()["detail"].lower()
