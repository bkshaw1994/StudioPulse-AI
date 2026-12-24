import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { safeHttpUrl, safeOauthAuthorizeUrl } from "../src/lib/safeUrl.ts";

describe("safeUrl helpers", () => {
  it("permits http/https URLs and rejects unsafe schemes or malformed URLs", () => {
    assert.equal(safeHttpUrl("https://www.youtube.com/watch?v=abc"), "https://www.youtube.com/watch?v=abc");
    assert.equal(safeHttpUrl("http://localhost:3000/test"), "http://localhost:3000/test");
    assert.equal(safeHttpUrl("javascript:alert(1)"), undefined);
    assert.equal(safeHttpUrl("data:text/html,<script>alert(1)</script>"), undefined);
    assert.equal(safeHttpUrl("not a url"), undefined);
    assert.equal(safeHttpUrl(null), undefined);
  });

  it("restricts OAuth authorize URLs to HTTPS allowlisted Google/Meta hosts", () => {
    assert.equal(
      safeOauthAuthorizeUrl("https://accounts.google.com/o/oauth2/v2/auth?client_id=1"),
      "https://accounts.google.com/o/oauth2/v2/auth?client_id=1"
    );
    assert.equal(
      safeOauthAuthorizeUrl("https://www.facebook.com/v22.0/dialog/oauth?client_id=2"),
      "https://www.facebook.com/v22.0/dialog/oauth?client_id=2"
    );
    assert.equal(safeOauthAuthorizeUrl("http://accounts.google.com/auth"), null);
    assert.equal(safeOauthAuthorizeUrl("https://evil.example.com/oauth"), null);
    assert.equal(safeOauthAuthorizeUrl("javascript:alert(1)"), null);
    assert.equal(safeOauthAuthorizeUrl(""), null);
  });
});
