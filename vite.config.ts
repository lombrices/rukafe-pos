import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Se compila a un único index.html para publicarlo como artifact.
// minify: false deja el código legible para quien lo revise.
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  build: { minify: false, cssMinify: false },
  test: { globals: true, environment: 'node' },
});
