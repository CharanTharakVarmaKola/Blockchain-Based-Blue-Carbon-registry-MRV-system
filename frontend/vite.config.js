import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/plots": "http://localhost:4000",
      "/reports": "http://localhost:4000",
      "/ledger": "http://localhost:4000",
    },
  },
});
