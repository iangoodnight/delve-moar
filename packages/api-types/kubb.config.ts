import { parserTs } from '@kubb/parser-ts';
import { pluginZod } from '@kubb/plugin-zod';
import { defineConfig } from 'kubb';

// Kubb codegen for Zod schemas, paired with openapi-typescript's TS-type
// output. Drives `src/zod/`; the openapi-typescript output lives at
// `src/index.ts` alongside it.
//
// Run via `pnpm --filter @delve-moar/api-types gen:zod` or as part of
// `scripts/gen_types.sh` (which also starts the API server first).
export default defineConfig({
  root: '.',
  // gen_types.sh passes the server it started; 8000 is for a run by hand
  input: process.env.OPENAPI_URL ?? 'http://localhost:8000/openapi.json',
  output: {
    path: 'src/zod',
    clean: true,
    format: false, // our commit hooks handle the formatting
    // the root barrel is src/zod/index.ts, the package's `./zod` export
    barrel: { type: 'named' },
  },
  // keep `.ts` on relative imports: node only runs ts sources that way
  parsers: [parserTs({ extension: { '.ts': '.ts' } })],
  plugins: [
    pluginZod({
      // flat under `src/zod/`, not the plugin's default `src/zod/zod/`
      output: { path: '.' },
      // descriptions as runtime `.describe()` so z.toJSONSchema() keeps
      // them; titles are FastAPI's field-name guesses ("Ispublic"), so no
      meta: { title: false, description: 'schema' },
    }),
  ],
});
