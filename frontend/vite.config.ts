import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// The dev server port is configurable via env so you can avoid clashes:
//   WEB_PORT   - port the Vite dev server listens on (default 5173)
// `host: true` binds to all interfaces (0.0.0.0) so a phone on the same Wi-Fi
// can open http://<your-computer-ip>:<WEB_PORT>. The app talks to Supabase
// directly (see src/supabase.ts), so no proxy is needed.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const webPort = Number(env.WEB_PORT || 5173);

  return {
    plugins: [react()],
    server: {
      host: true,
      port: webPort,
    },
  };
});
