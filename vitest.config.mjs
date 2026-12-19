import { fileURLToPath } from "node:url";
export default {
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { globalSetup: "tests/setup.mjs", fileParallelism: false, testTimeout: 30000 },
};
