/** @type {import('next').NextConfig} */
const config = {
  output: "standalone",
  serverExternalPackages: ["better-sqlite3"],
  poweredByHeader: false,
};

export default config;
