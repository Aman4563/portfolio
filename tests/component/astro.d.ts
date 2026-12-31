// `astro check` reads .astro files itself. This tells the plain TypeScript compiler what importing one gives.
declare module "*.astro" {
  const component: import("astro/runtime/server/index.js").AstroComponentFactory;
  export default component;
}
