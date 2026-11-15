import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'

const backend = path.resolve(import.meta.dirname, '../../backend')
const executable = path.join(
  backend,
  '.venv',
  process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'
)
const result = spawnSync(
  existsSync(executable) ? executable : 'python',
  [path.join(backend, 'tests/run_frontend_e2e.py')],
  {
    stdio: 'inherit',
    windowsHide: true,
  }
)
if (result.error) throw result.error
process.exit(result.status ?? 1)
