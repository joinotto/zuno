// SPDX-License-Identifier: Apache-2.0

import console from 'node:console'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, URL } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const packageData = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
const releaseWorkflow = await readFile(join(root, '.github/workflows/release.yml'), 'utf8')
const failures = []
const requiredPackageFiles = [
  'LICENSE',
  'NOTICE',
  'README.md',
  'package.json',
  ...Object.values(packageData.exports)
    .flatMap((entry) => Object.values(entry))
    .map((file) => file.replace('./', '')),
]

check(packageData.name === '@ottoai/zuno', 'package.json', 'Package name must be @ottoai/zuno.')
check(packageData.version !== '0.0.0', 'package.json', 'Package version must not be 0.0.0.')
check(packageData.license === 'Apache-2.0', 'package.json', 'Package license must be Apache-2.0.')
check(packageData.type === 'module', 'package.json', 'Package type must be module.')
check(packageData.private !== true, 'package.json', 'Public package must not be private.')
check(
  packageData.publishConfig?.access === 'public',
  'package.json',
  'Package access must be public.',
)
check(
  packageData.repository?.url === 'https://github.com/joinotto/zuno',
  'package.json',
  'Package repository URL must match the trusted publisher repository.',
)
check(packageData.exports['.'] !== undefined, 'package.json', 'Package must export its main entry.')
validateTarball()

check(
  /^\s+NPM_CONFIG_PROVENANCE:\s+true\s*$/mu.test(releaseWorkflow),
  '.github/workflows/release.yml',
  'Release workflow must enable package provenance.',
)
check(
  /^\s+id-token:\s+write\s*$/mu.test(releaseWorkflow),
  '.github/workflows/release.yml',
  'Release workflow must allow an OIDC identity token.',
)
check(
  /^\s+environment:\s+npm\s*$/mu.test(releaseWorkflow),
  '.github/workflows/release.yml',
  'Release workflow must use the npm environment.',
)
check(
  !/registry-url|NODE_AUTH_TOKEN|NPM_TOKEN/u.test(releaseWorkflow),
  '.github/workflows/release.yml',
  'Release workflow must not configure token-based npm authentication.',
)
check(
  packageData.scripts?.release === 'pnpm build && node scripts/publish-package.mjs',
  'package.json',
  'Release script must use the direct npm publisher.',
)

if (failures.length > 0) {
  console.error('Release validation failed.')
  console.error(failures.join('\n'))
  process.exitCode = 1
} else {
  console.log(`Release validation passed for ${packageData.name}@${packageData.version}.`)
}

function validateTarball() {
  const label = 'package'
  const result = spawnSync('npm', ['pack', '--dry-run', '--ignore-scripts', '--json'], {
    cwd: root,
    encoding: 'utf8',
    env: {
      ...process.env,
      NPM_CONFIG_CACHE: process.env.NPM_CONFIG_CACHE ?? join(tmpdir(), 'zuno-npm-cache'),
    },
  })

  if (result.status !== 0) {
    failures.push(`${label}: npm pack failed: ${result.stderr.trim()}`)
    return
  }

  const output = JSON.parse(result.stdout)
  const pack = findPackageMetadata(output)

  if (pack === undefined) {
    failures.push(`${label}: npm pack returned no package metadata.`)
    return
  }

  const files = new Set(pack.files.map((file) => file.path))

  for (const file of requiredPackageFiles) {
    check(files.has(file), label, `Tarball must contain ${file}.`)
  }

  check(pack.unpackedSize < 2_000_000, label, 'Tarball must be smaller than 2 MB unpacked.')
  check(
    [...files].every((file) => !file.startsWith('src/') && !file.startsWith('test/')),
    label,
    'Tarball must not contain source or test directories.',
  )
}

function findPackageMetadata(output) {
  if (Array.isArray(output)) {
    return output.find(hasPackageFiles)
  }

  if (hasPackageFiles(output)) {
    return output
  }

  if (typeof output === 'object' && output !== null) {
    return Object.values(output).find(hasPackageFiles)
  }

  return undefined
}

function hasPackageFiles(value) {
  return (
    typeof value === 'object' && value !== null && 'files' in value && Array.isArray(value.files)
  )
}

function check(condition, label, message) {
  if (!condition) {
    failures.push(`${label}: ${message}`)
  }
}
