require("esbuild").buildSync({
  entryPoints: ["src/app.tsx"],
  bundle: true,
  outfile: "app.js",
  jsx: "automatic",
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
});
