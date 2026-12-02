import assert from "node:assert/strict";
import test from "node:test";

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request("http://localhost/", {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

test("server-renders the fair calendar and its navigation", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<html[^>]* lang="ko"/);
  assert.match(html, /<title>이모팁스 콘텐츠 페어 캘린더<\/title>/);
  assert.match(html.replaceAll("<!-- -->", ""), /<h2[^>]*>\d{4}년 \d{1,2}월<\/h2>/);
  assert.match(html, /aria-label="이전 달 보기"/);
  assert.match(html, /aria-label="다음 달 보기"/);
});

test("server-renders fair search and the content licensing filter", async () => {
  const response = await render();
  assert.equal(response.status, 200);

  const html = await response.text();
  assert.match(html, /<input[^>]*id="fair-search"[^>]*type="search"/);
  assert.match(html, /<option>해외<\/option>/);
  assert.match(html, /<option>콘텐츠·라이선스<\/option>/);
  assert.match(html, /<h2>페어 리스트<\/h2>/);
});
