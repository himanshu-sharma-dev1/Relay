export default {
  base: "/static/",
  build: {
    rollupOptions: {
      input: { relay: "index.html", connected: "connected.html" },
    },
  },
  server: { proxy: { "/api": "http://127.0.0.1:8765" } },
};
