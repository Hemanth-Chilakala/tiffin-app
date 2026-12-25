import type { NextConfig } from "next";

const config: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  serverExternalPackages: ["@google-cloud/firestore", "@google-cloud/storage", "@google-cloud/tasks"],
  // The Cloud Tasks client reads this file by a path the build cannot follow. Without it no voice note is ever processed.
  outputFileTracingIncludes: { "/api/**": ["./node_modules/@google-cloud/tasks/build/protos/protos.json"] },
};

export default config;
