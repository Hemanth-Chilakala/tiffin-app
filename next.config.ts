import type { NextConfig } from "next";

const config: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  serverExternalPackages: ["@google-cloud/firestore", "@google-cloud/storage", "@google-cloud/tasks"],
};

export default config;
