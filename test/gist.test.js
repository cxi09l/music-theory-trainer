import { describe, it, expect, vi } from "vitest";

const gistModule = globalThis.MTT.gist;

function fakeStorage(seed) {
  const values = new Map(Object.entries(seed || {}));
  return {
    getItem: (key) => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
    snapshot: () => Object.fromEntries(values),
  };
}

function response(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => typeof body === "string" ? body : JSON.stringify(body),
  };
}

describe("GitHub Gist sync credentials", () => {
  it("keeps one-time connection and automatic return visits functional", async () => {
    const storage = fakeStorage();
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({ login: "learner" }))
      .mockResolvedValueOnce(response([{ id: "gist-7", description: "music-theory-trainer-progress" }]));
    const gist = gistModule.create({ storage, fetch });

    const connected = await gist.connect("ghp_example_secret");

    expect(connected).toEqual({ username: "learner", gistId: "gist-7" });
    expect(gist.getStatus()).toMatchObject({ connected: true, gistId: "gist-7", credentialStorage: "device" });
    expect(storage.snapshot()).toEqual({
      "mtt.gh.token": "ghp_example_secret",
      "mtt.gh.gistId": "gist-7",
    });
    expect(fetch.mock.calls[0][1].headers.Authorization).toBe("Bearer ghp_example_secret");
  });

  it("retains nothing when account or Gist validation fails", async () => {
    const storage = fakeStorage();
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({ login: "learner" }))
      .mockResolvedValueOnce(response({ message: "Service unavailable" }, 503));
    const gist = gistModule.create({ storage, fetch });

    await expect(gist.connect("ghp_example_secret")).rejects.toThrow("Service unavailable");
    expect(gist.isConnected()).toBe(false);
    expect(storage.snapshot()).toEqual({});
  });

  it("reports blocked browser storage instead of claiming to be connected", async () => {
    const storage = {
      getItem: () => null,
      setItem: () => { throw new Error("blocked"); },
      removeItem: () => {},
    };
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({ login: "learner" }))
      .mockResolvedValueOnce(response([]));
    const gist = gistModule.create({ storage, fetch });

    await expect(gist.connect("ghp_example_secret")).rejects.toThrow("could not save");
    expect(gist.isConnected()).toBe(false);
  });

  it("disconnect removes both the credential and Gist identifier", () => {
    const storage = fakeStorage({
      "mtt.gh.token": "ghp_example_secret",
      "mtt.gh.gistId": "gist-7",
    });
    const gist = gistModule.create({ storage, fetch: vi.fn() });

    gist.disconnect();

    expect(gist.getStatus()).toMatchObject({ connected: false, gistId: null, credentialStorage: null, lastSuccess: null, error: null });
    expect(storage.snapshot()).toEqual({});
  });

  it("redacts a credential if an upstream error reflects it", async () => {
    const storage = fakeStorage();
    const fetch = vi.fn().mockResolvedValue(response({ message: "Rejected ghp_example_secret" }, 403));
    const gist = gistModule.create({ storage, fetch });

    await expect(gist.connect("ghp_example_secret")).rejects.toThrow("Rejected [redacted]");
    expect(storage.snapshot()).toEqual({});
  });

  it("creates one private progress Gist and remembers its identifier", async () => {
    const storage = fakeStorage({ "mtt.gh.token": "ghp_example_secret" });
    const fetch = vi.fn().mockResolvedValue(response({ id: "gist-new" }));
    const gist = gistModule.create({ storage, fetch });

    await gist.push({ savedAt: 9, totalAnswered: 4 });

    const [, options] = fetch.mock.calls[0];
    const requestBody = JSON.parse(options.body);
    expect(options.method).toBe("POST");
    expect(requestBody.public).toBe(false);
    expect(JSON.parse(requestBody.files["progress.json"].content)).toEqual({ savedAt: 9, totalAnswered: 4 });
    expect(storage.snapshot()["mtt.gh.gistId"]).toBe("gist-new");
  });

  it("finds an existing progress Gist past the first page of results", async () => {
    const storage = fakeStorage();
    const page1 = Array.from({ length: 100 }, (_, i) => ({ id: "other-" + i, description: "notes" }));
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({ login: "learner" }))
      .mockResolvedValueOnce(response(page1))
      .mockResolvedValueOnce(response([{ id: "gist-late", description: "music-theory-trainer-progress" }]));
    const gist = gistModule.create({ storage, fetch });

    const connected = await gist.connect("ghp_example_secret");

    expect(connected.gistId).toBe("gist-late");
    expect(fetch.mock.calls[2][0]).toContain("page=2");
  });
});

describe("GitHub Gist sync status", () => {
  const CONNECTED = { "mtt.gh.token": "ghp_example_secret", "mtt.gh.gistId": "gist-7" };

  function gistWith(body) {
    return response({ files: { "progress.json": { content: JSON.stringify(body) } } });
  }

  it("records the last success and skips a push the Gist already holds", async () => {
    const storage = fakeStorage(CONNECTED);
    const fetch = vi.fn().mockResolvedValueOnce(gistWith({ savedAt: 50 })).mockResolvedValue(response({}));
    const gist = gistModule.create({ storage, fetch, now: () => 1234 });

    await gist.pull();

    expect(gist.getStatus()).toMatchObject({ lastSuccess: 1234, error: null });
    expect(gist.needsPush({ savedAt: 50 })).toBe(false);
    expect(gist.needsPush({ savedAt: 60 })).toBe(true);
    await gist.push({ savedAt: 60 });
    expect(gist.needsPush({ savedAt: 60 })).toBe(false);
  });

  it("keeps a failure visible until the next success, flagging a rejected token", async () => {
    const storage = fakeStorage(CONNECTED);
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({ message: "Bad credentials" }, 401))
      .mockResolvedValueOnce(response({}));
    const gist = gistModule.create({ storage, fetch, now: () => 9 });

    await expect(gist.push({ savedAt: 1 })).rejects.toThrow("Bad credentials");
    expect(gist.getStatus()).toMatchObject({ error: "Bad credentials", authError: true, lastSuccess: null });

    await gist.push({ savedAt: 1 });
    expect(gist.getStatus()).toMatchObject({ error: null, authError: false, lastSuccess: 9 });
  });
});
