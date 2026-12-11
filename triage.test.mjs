import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";

function getFreePort() {
    return new Promise((resolve, reject) => {
        const srv = net.createServer();
        srv.unref();
        srv.on("error", reject);
        srv.listen(0, "127.0.0.1", () => {
            const { port } = srv.address();
            srv.close(() => resolve(port));
        });
    });
}

async function waitForServer(baseUrl, timeoutMs = 3000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        try {
            const res = await fetch(`${baseUrl}/`);
            if (res.ok) return;
        } catch {
            // server is still starting up
        }
        await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error("Server did not start in time");
}

describe("POST /api/triage", () => {
    let child;
    let baseUrl;

    before(async () => {
        const port = await getFreePort();
        baseUrl = `http://127.0.0.1:${port}`;
        child = spawn(process.execPath, ["server.mjs"], {
            env: { ...process.env, PORT: String(port) },
            stdio: "ignore",
        });
        await waitForServer(baseUrl);
    });

    after(() => {
        if (child && !child.killed) {
            child.kill("SIGTERM");
        }
    });

    it("returns 400 invalid_input on empty text", async () => {
        const res = await fetch(`${baseUrl}/api/triage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: "   " }),
        });
        const body = await res.json();
        assert.equal(res.status, 400);
        assert.deepEqual(body, { status: "invalid_input" });
    });

    for (const marker of ["[timeout]", "[error]", "[bad-json]", "[bad-topic]", "[empty-draft]"]) {
        it(`falls back to manual_review for ${marker}`, async () => {
            const res = await fetch(`${baseUrl}/api/triage`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ text: `Заявка ${marker}` }),
            });
            const body = await res.json();
            assert.equal(res.status, 200);
            assert.deepEqual(body, {
                status: "manual_review",
                topic: null,
                draft: null,
            });
        });
    }
});
