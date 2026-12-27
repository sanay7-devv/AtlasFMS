// Vite reads .env; the local server deliberately uses NODE_ENV=development.
// A distributable client must still build with the real production React runtime.
process.env.NODE_ENV='production';
const {build}=await import('vite');
await build();
