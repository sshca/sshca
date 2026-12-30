const ADMIN = "test@example.com";
const USER = "test2@example.com";
const PASSWORD = "development";
const PUBLIC_KEY =
  "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIEybn8XS4hLfuCZIAuFwzhO67BivYd5cIeP415RkRzZv passkey-test";

const graphql = (query: string, variables?: Record<string, unknown>) =>
  cy.request({
    method: "POST",
    url: "/api/graphql",
    body: { query, variables },
    failOnStatusCode: false,
  });

const login = (email: string) => {
  cy.visit("/");
  cy.get("input#Email").clear().type(email);
  cy.get("input#Password").clear().type(PASSWORD);
  cy.contains("button", "Submit").click();
};

const base64url = (value: string) =>
  btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const registrationResponse = (challenge: string) =>
  JSON.stringify({
    id: "AA",
    rawId: "AA",
    type: "public-key",
    response: {
      clientDataJSON: base64url(
        JSON.stringify({
          type: "webauthn.create",
          challenge,
          origin: "http://localhost:3000",
        }),
      ),
    },
  });

const addVirtualAuthenticator = (userVerified: boolean) =>
  cy
    .wrap(
      Cypress.automation("remote:debugger:protocol", {
        command: "WebAuthn.enable",
        params: {},
      }),
      { log: false },
    )
    .then(() =>
      Cypress.automation("remote:debugger:protocol", {
        command: "WebAuthn.addVirtualAuthenticator",
        params: {
          options: {
            protocol: "ctap2",
            transport: "internal",
            hasResidentKey: true,
            hasUserVerification: true,
            isUserVerified: userVerified,
            automaticPresenceSimulation: true,
          },
        },
      }),
    );

describe("Passkeys", () => {
  before(() => {
    cy.task("db:teardown");
    Cypress.session.clearAllSavedSessions();
    Cypress.Keyboard.defaults({ keystrokeDelay: 0 });
  });

  it("creates an admin and a normal user", () => {
    cy.visit("/");
    cy.contains("First User Signup").should("be.visible");
    cy.get("input#Email").type(ADMIN);
    cy.get("input#Password").type(PASSWORD);
    cy.contains("button", "Submit").click();
    cy.url().should("include", "/dash");
    cy.get("#Add-User").click();
    cy.get("#Email").type(USER);
    cy.get("#Password").type(PASSWORD);
    cy.get('[type="submit"]').click();
    cy.contains(USER).should("exist");
  });

  it("stops one user from reading or changing another user's passkeys", () => {
    cy.task("db:seedPasskey", { email: ADMIN, name: "Admin key" });
    cy.task("db:seedPasskey", { email: USER, name: "User key" }).then(
      (seeded) => {
        const own = seeded as { id: string; userId: string };
        login(USER);
        cy.url().should("include", "/account");
        cy.contains("User key").should("be.visible");
        cy.contains("Admin key").should("not.exist");

        cy.task("db:passkeysForEmail", { email: ADMIN }).then((passkeys) => {
          const other = (passkeys as { id: string; name: string }[])[0];
          graphql(
            `mutation($id: ID!) { deletePasskeyCredential(id: $id) { id } }`,
            { id: other.id },
          )
            .its("body.errors.0.message")
            .should("eq", "Invalid Auth");
          graphql(
            `mutation($id: ID!, $name: String!) { renamePasskeyCredential(id: $id, name: $name) { id } }`,
            { id: other.id, name: "stolen" },
          )
            .its("body.errors.0.message")
            .should("eq", "Invalid Auth");
          graphql(
            `query($id: ID!) { user(id: $id) { email passkeys { name } } }`,
            { id: "not-the-signed-in-user" },
          )
            .its("body.errors.0.message")
            .should("eq", "Invalid Auth");
          graphql(`query { allUsers { email passkeys { name } } }`)
            .its("body.errors.0.message")
            .should("eq", "Invalid Auth");
          graphql(
            `query($id: ID!) { user(id: $id) { email passkeys { name } } }`,
            { id: own.userId },
          ).then((response) => {
            expect(response.body.errors).to.eq(undefined);
            expect(response.body.data.user.passkeys.map((passkey: { name: string }) => passkey.name)).to.deep.eq([
              "User key",
            ]);
          });
        });

        cy.task("db:passkeysForEmail", { email: ADMIN }).should((passkeys) => {
          expect((passkeys as { name: string }[])[0].name).to.eq("Admin key");
        });
        graphql(
          `mutation($id: ID!, $name: String!) { renamePasskeyCredential(id: $id, name: $name) { name } }`,
          { id: own.id, name: "Renamed key" },
        ).then((response) => {
          expect(response.body.errors).to.eq(undefined);
          expect(response.body.data.renamePasskeyCredential.name).to.eq(
            "Renamed key",
          );
        });
        graphql(
          `mutation($id: ID!, $name: String!) { renamePasskeyCredential(id: $id, name: $name) { name } }`,
          { id: own.id, name: "User key" },
        );
      },
    );
  });

  it("rejects a registration challenge bound to someone else or the wrong session", () => {
    login(USER);
    cy.url().should("include", "/account");
    const foreignChallenge = "foreign-challenge-value-with-enough-entropy";
    const foreignNonce = "foreign-session-nonce-value-32b-minimum";
    cy.task("db:seedChallenge", {
      email: ADMIN,
      challenge: foreignChallenge,
      sessionNonce: foreignNonce,
      type: "REGISTRATION",
    });
    cy.setCookie("passkey_session", foreignNonce, {
      domain: "localhost",
      httpOnly: true,
      sameSite: "strict",
      secure: false,
      path: "/",
    });
    graphql(
      `mutation($response: String!) { completePasskeyRegistration(response: $response) { id } }`,
      { response: registrationResponse(foreignChallenge) },
    )
      .its("body.errors.0.message")
      .should("eq", "Invalid passkey challenge");
    cy.task("db:challengeCount", { challenge: foreignChallenge }).should(
      "eq",
      1,
    );

    const ownChallenge = "own-challenge-value-with-enough-entropy-ok";
    cy.task("db:seedChallenge", {
      email: USER,
      challenge: ownChallenge,
      sessionNonce: "correct-session-nonce-value-32b-minimum",
      type: "REGISTRATION",
    });
    cy.setCookie("passkey_session", "wrong-session-nonce-value-32b-minimum!", {
      domain: "localhost",
      httpOnly: true,
      sameSite: "strict",
      secure: false,
      path: "/",
    });
    graphql(
      `mutation($response: String!) { completePasskeyRegistration(response: $response) { id } }`,
      { response: registrationResponse(ownChallenge) },
    )
      .its("body.errors.0.message")
      .should("eq", "Invalid passkey challenge");
    cy.task("db:challengeCount", { challenge: ownChallenge }).should("eq", 1);

    cy.setCookie("passkey_session", "correct-session-nonce-value-32b-minimum", {
      domain: "localhost",
      httpOnly: true,
      sameSite: "strict",
      secure: false,
      path: "/",
    });
    graphql(
      `mutation($response: String!) { completePasskeyRegistration(response: $response) { id } }`,
      { response: registrationResponse(ownChallenge) },
    )
      .its("body.errors.0.message")
      .should("eq", "Invalid passkey");
    cy.task("db:challengeCount", { challenge: ownChallenge }).should("eq", 0);
  });

  it("refuses to delete the last sign-in method", () => {
    login(USER);
    cy.url().should("include", "/account");
    cy.task("db:setPassword", { email: USER, password: "", hash: false });
    cy.task("db:passkeysForEmail", { email: USER }).then((passkeys) => {
      const id = (passkeys as { id: string }[])[0].id;
      graphql(
        `mutation($id: ID!) { deletePasskeyCredential(id: $id) { id } }`,
        { id },
      )
        .its("body.errors.0.message")
        .should("eq", "Cannot remove the last sign-in method");
    });
    cy.task("db:passkeysForEmail", { email: USER }).should((passkeys) => {
      expect(passkeys).to.have.length(1);
    });
    cy.task("db:setPassword", {
      email: USER,
      password: PASSWORD,
      hash: true,
    });
  });

  it("asks for a recent login before deleting a passkey", () => {
    cy.task("db:setPassword", {
      email: USER,
      password: PASSWORD,
      hash: true,
    });
    cy.task("auth:staleToken", { email: USER }).then((token) => {
      cy.clearCookie("token");
      cy.setCookie("token", token as string, {
        domain: "localhost",
        httpOnly: true,
        sameSite: "strict",
        secure: false,
        path: "/",
      });
    });
    cy.visit("/account");
    cy.contains("User key").should("be.visible");
    cy.get('[aria-label="delete passkey"]').click();
    cy.contains("Confirm it's you").should("be.visible");
    cy.get("#ReauthPassword").type(PASSWORD);
    cy.contains("button", "Confirm password").click();
    cy.contains("User key").should("not.exist");
    cy.task("db:seedPasskey", { email: USER, name: "User key" });
  });

  it("lets an admin revoke another user's passkey", () => {
    cy.task("db:setPassword", {
      email: USER,
      password: PASSWORD,
      hash: true,
    });
    login(ADMIN);
    cy.url().should("include", "/dash");
    cy.task("db:passkeysForEmail", { email: USER }).then((passkeys) => {
      const seeded = (passkeys as { id: string; userId: string }[])[0];
      cy.visit(`/user/${seeded.userId}`);
      cy.contains("User key").should("be.visible");
      cy.get('[aria-label="delete passkey"]').click();
      cy.contains("User key").should("not.exist");
      graphql(
        `mutation($id: ID!) { deletePasskeyCredential(id: $id) { id } }`,
        { id: seeded.id },
      )
        .its("body.errors.0.message")
        .should("eq", "Invalid Auth");
    });
  });

  it("registers a discoverable passkey and signs in with the same session", () => {
    let authenticatorId = "";
    addVirtualAuthenticator(false).then((added) => {
      authenticatorId = (added as { authenticatorId: string }).authenticatorId;
    });
    login(USER);
    cy.url().should("include", "/account");
    cy.get("#PasskeyName").type("Unverified");
    cy.get("#Add-Passkey").click();
    cy.get("#PasskeyError").should("be.visible");
    cy.contains("Passkeys Not Configured").should("be.visible");
    cy.then(() =>
      Cypress.automation("remote:debugger:protocol", {
        command: "WebAuthn.removeVirtualAuthenticator",
        params: { authenticatorId },
      }),
    );

    addVirtualAuthenticator(true).then((added) => {
      authenticatorId = (added as { authenticatorId: string }).authenticatorId;
    });
    cy.get("#PasskeyName").clear().type("Laptop");
    cy.get("#Add-Passkey").click();
    cy.get("#PasskeyName").should("have.value", "");
    cy.contains("li", "Laptop").should("be.visible");

    login(ADMIN);
    cy.url().should("include", "/dash");
    graphql(
      `mutation($name: String!, $hostname: String!) {
        createHost(name: $name, hostname: $hostname) { id }
      }`,
      { name: "Passkey Host", hostname: "passkey.local" },
    ).then((createdHost) => {
      const hostId = createdHost.body.data.createHost.id as string;
      graphql(
        `mutation($name: String!, $subroles: [SubroleInput!]!) {
          createRole(name: $name, subroles: $subroles) { id }
        }`,
        {
          name: "Passkey Role",
          subroles: [
            { username: "alice", hostId, extensions: ["permit_pty"] },
          ],
        },
      ).then((createdRole) => {
        cy.task("db:passkeysForEmail", { email: USER }).then((passkeys) => {
          const userId = (passkeys as { userId: string }[])[0].userId;
          graphql(
            `mutation($id: ID!, $roleIds: [ID!]!) {
              editUserRoles(id: $id, roleIds: $roleIds) { id }
            }`,
            { id: userId, roleIds: [createdRole.body.data.createRole.id] },
          );
        });
      });
    });

    cy.clearCookie("token");
    cy.visit("/");
    cy.contains("button", "Sign in with passkey").click();
    cy.url().should("include", "/account");
    cy.contains(USER).should("be.visible");
    cy.contains("Laptop").should("be.visible");
    graphql(`query { listSubroles { id } }`).then((listed) => {
      const subroleId = listed.body.data.listSubroles[0].id as string;
      graphql(
        `mutation($key: String!, $subroleId: ID!) {
          generateKey(key: $key, subroleId: $subroleId)
        }`,
        { key: PUBLIC_KEY, subroleId },
      )
        .its("body.errors.0.message")
        .should("eq", "Passkey confirmation required");
      cy.task("client:beginLogin").then((nonce) => {
        cy.visit(`/cli-login/${nonce}`);
        cy.contains("Return to the terminal").should("be.visible");
        cy.task("client:waitForToken", { nonce }).then((token) => {
          cy.clearCookie("token");
          cy.setCookie("token", token as string, {
            domain: "localhost",
            httpOnly: true,
            sameSite: "strict",
            secure: false,
            path: "/",
          });
          graphql(
            `mutation($key: String!, $subroleId: ID!) {
              generateKey(key: $key, subroleId: $subroleId)
            }`,
            { key: PUBLIC_KEY, subroleId },
          ).then((enrolled) => {
            expect(enrolled.body.errors).to.eq(undefined);
            expect(enrolled.body.data.generateKey).to.include("cert");
          });
          graphql(
            `mutation($key: String!, $subroleId: ID!) {
              generateKey(key: $key, subroleId: $subroleId)
            }`,
            { key: PUBLIC_KEY, subroleId },
          )
            .its("body.errors.0.message")
            .should("eq", "Passkey confirmation required");
        });
      });
    });

    cy.clearCookie("token");
    cy.task("client:beginLogin").then((nonce) => {
      cy.visit(`/cli-login/${nonce}`, {
        onBeforeLoad(win) {
          const credentials = win.navigator.credentials;
          const originalGet = credentials.get.bind(credentials);
          const page = win as Window & {
            __passkeyGetCalls?: number;
            __allowPasskey?: boolean;
          };
          page.__allowPasskey = false;
          page.__passkeyGetCalls = 0;
          credentials.get = ((
            options?: CredentialRequestOptions,
          ): Promise<Credential | null> => {
            page.__passkeyGetCalls = (page.__passkeyGetCalls ?? 0) + 1;
            if (!page.__allowPasskey) {
              return Promise.reject(
                new DOMException(
                  "The operation either timed out or was not allowed.",
                  "NotAllowedError",
                ),
              );
            }
            return originalGet(options);
          }) as typeof credentials.get;
        },
      });
      cy.window().its("__passkeyGetCalls").should("be.gte", 1);
      cy.contains("Confirm with your passkey to continue.").should("be.visible");
      cy.contains("timed out or was not allowed").should("not.exist");
      cy.contains("NotAllowedError").should("not.exist");
      cy.window().then((win) => {
        (win as Window & { __allowPasskey?: boolean }).__allowPasskey = true;
      });
      cy.contains("button", "Confirm with passkey").should("be.enabled").click();
      cy.contains("Return to the terminal").should("be.visible");
      cy.task("client:waitForToken", { nonce });
    });

    let replay = "";
    cy.intercept("POST", "/api/graphql", (request) => {
      const query = String(request.body?.query ?? "");
      if (query.includes("completePasskeyLogin")) {
        replay = request.body.variables.response as string;
      }
      request.continue();
    });
    cy.clearCookie("token");
    cy.visit("/");
    cy.contains("button", "Sign in with passkey").click();
    cy.url().should("include", "/account");
    cy.then(() => {
      graphql(
        `mutation($response: String!) { completePasskeyLogin(response: $response) { id } }`,
        { response: replay },
      )
        .its("body.errors.0.message")
        .should("be.oneOf", ["Invalid passkey challenge", "Invalid passkey"]);
    });

    cy.task("db:setPasskeyCounter", { email: USER, counter: 1000000 });
    cy.clearCookie("token");
    cy.visit("/");
    cy.contains("button", "Sign in with passkey").click();
    cy.contains("Invalid passkey").should("be.visible");

    cy.then(() =>
      Cypress.automation("remote:debugger:protocol", {
        command: "WebAuthn.removeVirtualAuthenticator",
        params: { authenticatorId },
      }),
    );
  });
});
