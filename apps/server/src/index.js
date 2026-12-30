// The server is a guarded shelf: it stores a report and gives it back. Storing arrives in Phase 4.
export default {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (request.method === "GET" && pathname === "/health") return Response.json({ ok: true });
    return Response.json({ error: "Not found" }, { status: 404 });
  },
};
