import { defineConfig } from 'vite';

export default defineConfig({
  // rutas relativas: el mismo build sirve en la raíz de un dominio o en usuario.github.io/salitre/
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
