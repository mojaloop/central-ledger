import assert from 'node:assert'
import { spawn, spawnSync } from 'node:child_process'
import path from 'node:path'
import process from 'node:process'
import { mergeTapStreams } from './tap-stream'
import { ResultTest, RunTask, RunTaskAll, RunTaskIntegration, RunTaskUnit, TagTask } from './types'
import { convertToXunit, findFiles } from './util'

/**
 * @file run.ts
 * @description Single entrypoint for running unit tests, coverage checks, integration tests.
 */

export const PROJECT_ROOT = path.resolve(__dirname, '../..')

// Local binaries.
export const NYC_BIN = path.join(PROJECT_ROOT, 'node_modules/.bin/nyc')
export const TAPE_BIN = path.join(PROJECT_ROOT, 'node_modules/.bin/tape')
export const TAP_XUNIT_BIN = path.join(PROJECT_ROOT, 'node_modules/.bin/tap-xunit')

/**
 * @function flushAndExit
 * @description Exit the process only once everything already queued on stdout has actually been
 *   written. `process.exit()` is synchronous, but writes to a non-TTY stdout (e.g. when piped into
 *   `tap-spec`) are not - calling it right after a large `console.log`/`write` can truncate that
 *   write mid-flight. Queuing an empty write and exiting in its callback guarantees everything
 *   enqueued before it has already drained, since a writable stream processes writes in order.
 */
function flushAndExit(code: number | null): void {
  code ??= 0
  process.stdout.write('', () => process.exit(code))
}

async function main() {
  try {
    const task = parseOptions(process.argv.slice(2), process.env)
    switch (task.tag) {
      case 'TEST_UNIT': {
        const result = await runUnitTests(task)
        flushAndExit(result.exitCode)
        break
      }
      case 'TEST_INTEGRATION': {
        const result = await runIntegrationTests()
        flushAndExit(result.exitCode)
        break
      }
      case 'TEST_ALL': {
        const exitCode = await runAllTests(task)
        flushAndExit(exitCode)
        break
      }
    }
  } catch (err: any) {
    console.log('Error:', err.message)
    console.log(usage)
  }
}

/**
 * @function runUnitTests
 * @description Run the unit tests based on the RunTaskUnit settings.
 * Always collects coverage data to .nyc_output (without checking thresholds).
 */
async function runUnitTests(task: RunTaskUnit): Promise<ResultTest> {
  let results: ResultTest

  switch (task.type) {
    case 'TAPE':
      console.error('==== Running Legacy (Tape) unit tests ====')
      results = await runUnitTestsTape()
      break
    case 'NATIVE':
      console.error('==== Running New (Native) unit tests ====')
      results = await runUnitTestsNative()
      break
    case 'BOTH': {
      // Run both suites silently (only accumulating their output, not relaying it live) because
      // each one emits its own separate "TAP version 13" document. Concatenating two raw TAP
      // documents on stdout is not valid TAP, and Node's native-test TAP dialect (nested
      // subtests, large stack-trace diagnostics) crashes older TAP consumers like tap-spec
      // outright - which then throws EPIPE back into this process when it keeps writing to a
      // closed pipe. mergeTapStreams() below produces the one valid, flattened TAP document
      // that should actually reach stdout.
      console.error('==== Running Legacy (Tape) unit tests ====')
      const resultsTape = await runUnitTestsTape({ silent: true, noClean: false })
      assert(resultsTape.exitCode !== null, 'Encountered unknown error when runUnitTestsTapeWithCoverage().')
      console.error('==== Running New (Native) unit tests ====')
      const resultsNative = await runUnitTestsNative({ silent: true, noClean: true })
      assert(resultsNative.exitCode !== null, 'Encountered unknown error when runUnitTestsNativeWithCoverage().')

      const outputMerged = mergeTapStreams(resultsTape.output, resultsNative.output)
      const exitCodeMerged = [resultsTape, resultsNative].reduce((acc, result) => {
        assert(result.exitCode !== null)
        return acc > 0 ? acc : result.exitCode
      }, 0)

      console.log(outputMerged)

      results = {
        output: outputMerged,
        exitCode: exitCodeMerged
      }
      break
    }
  }

  if (task.output === 'XUNIT') {
    assert(task.outputPath, 'expected outputPath to be defined')
    await convertToXunit(results.output, task.outputPath)
  }

  return results
}

/**
 * @function runUnitTestsTape
 */
async function runUnitTestsTape(opts: { silent?: boolean, noClean?: boolean } = {}): Promise<ResultTest> {
  return new Promise((resolve) => {
    const testFiles = findFiles(
      path.join(PROJECT_ROOT, 'test/unit'),
      '**/*.test.js'
    ).map(file => path.join(PROJECT_ROOT, 'test/unit', file))

    if (testFiles.length === 0) {
      console.warn(`runUnitTestsTape() - no test files found.`)
      resolve({ output: '', exitCode: 0 })
      return
    }

    const nycArgs: string[] = ['--silent', '--check-coverage=false']
    if (opts.noClean) nycArgs.push('--no-clean')

    const args = [...nycArgs, '--', TAPE_BIN, ...testFiles]
    const proc = spawn(NYC_BIN, args, {
      cwd: PROJECT_ROOT,
      env: {
        ...process.env,
        NODE_OPTIONS: '-r ts-node/register'
      },
      stdio: ['inherit', 'pipe', 'pipe']
    })

    let output = ''
    proc.stdout.on('data', (data: Buffer) => {
      const chunk = data.toString()
      output += chunk
      if (!opts.silent) process.stdout.write(chunk)
    })

    proc.stderr.on('data', (data: Buffer) => {
      process.stderr.write(data)
    })

    proc.on('close', (code) => {
      resolve({ output, exitCode: code })
    })

    proc.on('error', (err) => {
      console.error('Failed to run tape tests with coverage:', err.message)
      resolve({ output: '', exitCode: 1 })
    })
  })
}

/**
 * @function runUnitTestsNative
 */
async function runUnitTestsNative(opts: { silent?: boolean, noClean?: boolean } = {}): Promise<ResultTest> {
  return new Promise((resolve) => {
    const testFiles = findFiles(
      path.join(PROJECT_ROOT, 'src'),
      '**/*.unit.ts'
    ).map(f => path.join(PROJECT_ROOT, 'src', f))

    if (testFiles.length === 0) {
      resolve({ output: '', exitCode: 0 })
      return
    }

    const nycArgs: string[] = ['--silent', '--check-coverage=false']
    if (opts.noClean) nycArgs.push('--no-clean')

    const args = [
      ...nycArgs,
      '--',
      process.execPath,
      '--require', 'ts-node/register',
      '--test',
      '--test-reporter=tap',
      ...testFiles
    ]
    const proc = spawn(NYC_BIN, args, {
      cwd: PROJECT_ROOT,
      env: process.env,
      stdio: ['inherit', 'pipe', 'pipe']
    })

    let output = ''
    proc.stdout.on('data', (data: Buffer) => {
      const chunk = data.toString()
      output += chunk
      if (!opts.silent) process.stdout.write(chunk)
    })

    proc.stderr.on('data', (data: Buffer) => {
      process.stderr.write(data)
    })

    proc.on('close', (code) => {
      resolve({ output, exitCode: code })
    })

    proc.on('error', (err) => {
      console.error('Failed to run native tests with coverage:', err.message)
      resolve({ output: '', exitCode: 1 })
    })
  })
}

/**
 * @function runAllTests
 * @description Run all tests, merge coverage, and check thresholds.
 */
async function runAllTests(task: RunTaskAll): Promise<number> {
  console.error('==== Running all tests with combined coverage. ====\n')

  // Step 1: Run tape and native unit tests.
  console.error('==== Step 1: Running unit tests. ====')
  const resultTape = await runUnitTestsTape({ silent: true, noClean: false })
  if (resultTape.exitCode !== 0) {
    console.error('Tape unit tests failed')
    console.log(resultTape.output)
    return resultTape.exitCode ?? 1
  }

  const resultNative = await runUnitTestsNative({ silent: true, noClean: true })
  if (resultNative.exitCode !== 0) {
    console.error('Native unit tests failed')
    console.log(resultNative.output)
    return resultNative.exitCode ?? 1
  }

  // Merge and display unit test output
  const unitOutput = mergeTapStreams(resultTape.output, resultNative.output)
  console.log(unitOutput)
  console.error('\n==== Unit tests passed ====\n')

  // Step 2: Run integration tests.
  console.error('==== Step 2: Running integration tests. ====')
  const resultIntegration = await runIntegrationTests({ noClean: true })
  if (resultIntegration.exitCode !== 0) {
    console.error('Integration tests failed')
    return resultIntegration.exitCode ?? 1
  }
  console.error('\n==== Integration tests passed ====\n')

  // Step 3: Generate combined coverage report.
  console.error('==== Step 3: Generating coverage report. ====')
  const reportResult = spawnSync(NYC_BIN, ['report', '--reporter=lcov', '--reporter=text-summary'], {
    cwd: PROJECT_ROOT,
    stdio: 'inherit'
  })
  if (reportResult.status !== 0) {
    console.error('Failed to generate coverage report')
    return reportResult.status ?? 1
  }

  if (!task.onlyReport) {
    console.error('\n==== Step 4: Checking coverage thresholds. ====')
    const checkResult = spawnSync(NYC_BIN, ['check-coverage'], {
      cwd: PROJECT_ROOT,
      stdio: 'inherit'
    })
    if (checkResult.status !== 0) {
      console.error('Coverage check failed.')
      return checkResult.status ?? 1
    }
    console.error('Coverage thresholds met!')
    return 0
  }

  console.error('\n==== Skipping coverage threshold check. ====')
  return 0
}

/**
 * @function runIntegrationTests
 */
async function runIntegrationTests(opts: { noClean?: boolean } = {}): Promise<ResultTest> {
  const files = findFiles(
    path.join(PROJECT_ROOT, 'src'),
    '**/*.int.ts'
  ).map(f => path.join(PROJECT_ROOT, 'src', f))

  if (files.length === 0) {
    return { output: '', exitCode: 0 }
  }

  return new Promise((resolve) => {
    const nycArgs: string[] = ['--check-coverage=false']
    if (opts.noClean) nycArgs.push('--no-clean')

    const args = [
      ...nycArgs,
      '--',
      process.execPath,
      '--require', 'ts-node/register',
      '--test',
      '--test-reporter=spec',
      '--test-concurrency=2',
      ...files
    ]

    const proc = spawn(NYC_BIN, args, {
      cwd: PROJECT_ROOT,
      env: process.env,
      stdio: 'inherit'
    })

    proc.on('close', (code) => {
      resolve({ output: '', exitCode: code })
    })

    proc.on('error', (err) => {
      console.error('Failed to run integration tests with coverage:', err.message)
      resolve({ output: '', exitCode: 1 })
    })
  })
}

const parseUnitTestOptions = (args: Array<string>): Omit<RunTaskUnit, 'tag'> => {
  let type = 'BOTH' as RunTaskUnit['type']
  let output = 'DEFAULT' as RunTaskUnit['output']
  let outputPath = undefined
  args.forEach(arg => {
    const matchType = arg.match(/--type=(.*)$/)
    if (matchType) {
      assert(matchType.length >= 2)
      switch (matchType[1]) {
        case 'tape': type = 'TAPE'; return
        case 'native': type = 'NATIVE'; return
        case 'both': type = 'BOTH'; return
        default: {
          throw new Error(`Invalid --type=${matchType[1]}, expected: tape | native | both`)
        }
      }
    }

    const matchOutput = arg.match(/^--output=(.*)$/)
    if (matchOutput) {
      assert(matchOutput.length >= 2)
      switch (matchOutput[1]) {
        case 'default': output = 'DEFAULT'; return
        case 'xunit': output = 'XUNIT'; return
        default: {
          throw new Error(`Invalid --output=${matchOutput[1]}, expected: default | xunit`)
        }
      }
    }

    const matchOutputPath = arg.match(/^--outputPath=(.*)$/)
    if (matchOutputPath) {
      assert(matchOutputPath.length >= 2)
      outputPath = matchOutputPath[1]
      assert(typeof outputPath === 'string')
      return
    }

    throw new Error(`unhandled arg: ${arg}`)
  })

  // Validate options.
  if (output === 'XUNIT' && !outputPath) {
    throw new Error('Validation error:\n    Required: `--outputPath` when `--output=xunit`.')
  }

  return { type, output, outputPath }
}

const parseIntegrationOptions = (args: Array<string>): Omit<RunTaskIntegration, 'tag'> => {
  return {

  }
}

const parseOptionsAll = (args: Array<string>): Omit<RunTaskAll, 'tag'> => {
  let onlyReport = false
  args.forEach(arg => {
    if (arg.match(/^--only-report$/)) {
      onlyReport = true
      return
    }

    throw new Error(`unhandled arg: ${arg}. Supported args for 'all' are:\n  --only-report`)
  })

  return {
    onlyReport
  }
}

function parseOptions(args: Array<string>, _env: NodeJS.ProcessEnv): RunTask {
  assert(args.length > 0, 'expected at least one arg.')
  const taskCommand = args.shift()
  let tag: TagTask

  switch (taskCommand) {
    case 'unit': {
      tag = 'TEST_UNIT'
      const options = parseUnitTestOptions(args)

      return {
        tag,
        ...options,
      }
    }
    case 'integration': {
      tag = 'TEST_INTEGRATION'
      const options = parseIntegrationOptions(args)

      return {
        tag,
        ...options
      }
    }
    case 'functional': {
      throw new Error(`'${taskCommand}' not implemented.`)
    }
    case 'all': {
      tag = 'TEST_ALL'
      const options = parseOptionsAll(args)

      return {
        tag,
        ...options
      }
    }
    default: {
      throw new Error(`'${taskCommand}' not found.`)
    }
  }
}

const usage = `
Usage:

./testing/run.ts [unit | integration | functional | all]\n\n\
  'unit'          : Run the unit tests (always collects coverage to .nyc_output).
  'integration'   : Run the integration tests (always collects coverage to .nyc_output).
  'functional'    : *Preview - not yet implemented* Run the functional tests.
  'all'           : Run all tests (unit + integration), generate coverage report, check thresholds.

  Examples:

  # Run the unit tests.
  ./testing/run.ts unit

  # Run only the the legacy tape tests.
  ./testing/run.ts unit --type=tape

  # Run all the tests, outputting xunit (coverage is always collected to .nyc_output)
  ./testing/run.ts unit --output=xunit --outputPath=./test/results/xunit.xml

  # Run all of the integration tests.
  ./testing/run.ts integration

  # Run all tests (unit + integration), merge coverage, and check thresholds.
  ./testing/run.ts all

  # Run all tests but only report coverage (don't check thresholds).
  ./testing/run.ts all --only-report
`

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
