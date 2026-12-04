// Bundles each Lambda handler into a single file under dist/<name>/index.js.
// Terraform zips each dist/<name> folder (see infra/lambda.tf).
import { build } from 'esbuild';
import { rmSync } from 'node:fs';

const handlers = ['api', 'worker'];

rmSync('dist', { recursive: true, force: true });

await Promise.all(
  handlers.map((name) =>
    build({
      entryPoints: [`src/handlers/${name}.ts`],
      outfile: `dist/${name}/index.js`,
      bundle: true,
      platform: 'node',
      target: 'node22',
      format: 'cjs',
      sourcemap: 'inline',
      minify: true,
      logLevel: 'info',
    }),
  ),
);
