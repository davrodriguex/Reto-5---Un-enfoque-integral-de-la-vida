import { defineConfig } from 'vite';

export default defineConfig({
  // Rutas desde la raíz del dominio. Así los archivos del build cargan en Vercel.
  base: '/',
  server: {
    port: 5173,
    strictPort: true,
  },
});
