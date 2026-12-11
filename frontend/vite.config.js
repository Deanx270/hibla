import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  envDir: "..",
  plugins: [react()],
  optimizeDeps: {
    exclude: ["onnxruntime-web"],
  },
  build: {
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ["three"],
          supabase: ["@supabase/supabase-js"],
        },
      },
    },
  },
});
