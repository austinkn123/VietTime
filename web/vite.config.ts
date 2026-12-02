import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// `npm run build` writes the finished website to dist/, which the Python server serves.
// `npm run dev` is for working on the website itself: it reloads on every save and
// forwards the API to a server already running on this PC.
const server = 'http://localhost:8000';

export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': server, '/audio': server, '/setup': server } },
});
