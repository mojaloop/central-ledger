import { describe, it } from 'node:test'
import fs from 'node:fs'
import path from 'path'
import PRNG from '../../testing/prng'
import assert from 'node:assert'
import { loggerFactory } from '@mojaloop/central-services-logger/src/contextLogger'
import MockClock, { Clock } from '../../testing/mock-clock'
import { envOrDefaultNumber, pastDate, sanitizeTestName } from '../../testing/util'
import ReferenceSettlement, { OptionsSettlement, Payment } from '../../testing/fuzz/reference-settlement'
import Harness from '../../testing/harness/harness'
import { LedgerTigerBeetle } from './tigerbeetle/ledger-tigerbeetle'
import { CreateDfspCommand, CreateHubAccountCommand, SettlementCloseWindowCommand, SettlementParticipantV2, SettlementPrepareCommand, SettlementUpdateV2, WithdrawCommitResponse, WithdrawPrepareResponse } from './shared/types'
import { Reporter } from './shared/reporter'
import Trace from '../../testing/fuzz/trace'
import * as ApiHelpers from '../../testing/api-helpers'
import { PaymentPrepareResultTag } from '../../handlers/payment-prepare'
import { PaymentFulfilResultTag } from '../../handlers/payment-fulfil'

const logger = loggerFactory()
const harness = Harness.getInstance()

describe('settlement fuzz', () => {
  it('ledger-tigerbeetle and reference-settlement are consistent', async (context) => {
    const stepsMax = envOrDefaultNumber('STEPS_MAX', 5000)
    const seed = envOrDefaultNumber('SEED', Math.floor(Math.random() * 1e8))
    const prng = new PRNG(seed)
    const clock = new MockClock(prng, new Date('2026-01-01'))
    const options: FuzzOptions = {
      stepsMax,
      testname: context.name
    }
    const fuzz = new SettlementFuzzer(options, prng, clock)

    // If we do this in a loop and reinint multiple times, we get a swarm!
    await fuzz.run()
  })
})

interface FuzzOptions {
  testname: string,

  /**
   * How many steps the fuzzer should take.
   */
  stepsMax: number
}

type ActionName =
  | 'deposit'
  | 'withdraw'
  | 'pay'
  | 'settle'

class SettlementFuzzer {
  private step = 1
  private readonly stepsMax: number
  private _trace = new Trace()
  private weights: Record<string, number> = {}
  private model: ReferenceSettlement
  private dfspIds: Array<string>

  private ledger!: LedgerTigerBeetle
  private reporter!: Reporter
  private timings: Array<{action: ActionName, ms: number}> = []

  constructor(
    private options: FuzzOptions,
    private prng: PRNG,
    private clock: Clock
  ) {
    assert(options.stepsMax)
    this.stepsMax = options.stepsMax

    // Generate dfsp ids sequentially.
    this.dfspIds = PRNG.randomDfsps(this.prng.intExclusive(200))
    // this.dfspIds = PRNG.randomDfsps(5)
    this.model = new ReferenceSettlement(this.dfspIds)

    this.applyWeights()
  }

  private applyWeights() {
    // TODO: randomize these!
    this.weights = {
      ...this.weights,
      deposit: 1,
      withdraw: 1,
      pay: 10,
      settle: 1
    }
  }

  private async ledgerInit(): Promise<void> {
    const cmd: CreateHubAccountCommand = {
      currency: 'USD',
      settlementModel: {
        name: `DEFERRED_MULTILATERAL_NET_USD`,
        settlementGranularity: "NET",
        settlementInterchange: "MULTILATERAL",
        settlementDelay: "DEFERRED",
        currency: 'USD',
        requireLiquidityCheck: true,
        ledgerAccountType: "POSITION",
        settlementAccountType: "SETTLEMENT",
        autoPositionReset: true
      },
      ids: [this.prng.idSmall(), this.prng.idSmall()]
    }

    await this.ledger.createHubAccount(cmd)
    await this.ledger.closeSettlementWindow({
      id: 1,
      reason: 'test close',
      now: this.clock.now
    })

    for (const dfspId of this.dfspIds) {
      const cmd: CreateDfspCommand = {
        dfspId,
        isProxy: false,
        currencies: ['USD'],
      }
      const result = await this.ledger.createDfsp(cmd)
      assert(result.type === 'SUCCESS')

      await this.ledger.setNetDebitCap({
        netDebitCapType: 'UNLIMITED',
        dfspId,
        currency: 'USD'
      })
    }
  }

  public async run(): Promise<void> {
    logger.warn(`SettlementFuzzer.run() running:`)
    logger.warn(`\tSEED      = ${this.prng.seed}`)
    logger.warn(`\tSTEPS_MAX = ${this.stepsMax} `)

    try {
      await harness.up()
      harness.configOverride({ LEDGER: 'TIGERBEETLE' })
      await harness.setupGlobals()
      this.ledger = harness.ledger as LedgerTigerBeetle
      this.reporter = new Reporter({
        ledger: this.ledger,
        config: harness.config
      })

    } catch (err: any) {
      logger.error(`SettlementFuzzer.run() died on setup.`)
      logger.error(`Error: ${err.message}\nStack: ${err.stack}`)
      throw err
    }

    const preInit = performance.now()
    await this.ledgerInit()
    const postInit = performance.now()
    logger.info(`ledgerInit() took: ${(postInit-preInit).toFixed(0)} ms.`)

    try {
      while (this.step <= this.stepsMax) {
        const preStep = performance.now()
        const action = await this.doStep()
        this.clock.tick()

        // Check the balance every n steps to increase performance.
        if (this.step % 50 === 0) {
          await this.balanceCheck()
        }

        const postStep = performance.now()
        this.timings.push({
          action,
          ms: postStep - preStep
        })

        this.step += 1
      }

      // Do a final balance check.
      await this.balanceCheck()
    } catch (err: any) {
      logger.error(`SettlementFuzzer.run() died on step: ${this.step}.`)
      logger.error(`Error: ${err.message}\nStack: ${err.stack}`)
      logger.error(`SettlementFuzzer.run() rerun with SEED=${this.prng.seed}`)
      throw err
    } finally {
      this.printTrace()
      this.analyseTimings()
      await harness.teardownGlobals()
      await harness.down()
    }
  }

  private printTrace() {
    const filename = path.basename(__filename)
    assert(filename)
    const dirTrace = `.fuzz_output/${filename}/${sanitizeTestName(this.options.testname)}`
    const pathTrace = `${dirTrace}/trace.txt`
    fs.mkdirSync(dirTrace, { recursive: true });
    fs.writeFileSync(pathTrace, this._trace.toString())
    console.log(`Fuzz trace written to ${pathTrace}.`)
  }

  private analyseTimings() {
    const actions: Array<ActionName> = ['deposit', 'withdraw', 'pay', 'settle']

    const COL_ACTION = 10
    const COL_COUNT = 8
    const COL_P = 10
    const COL_TREND = 40

    let output = ''
    output += 'Action'.padEnd(COL_ACTION)
    output += 'Count'.padStart(COL_COUNT)
    output += 'p50'.padStart(COL_P)
    output += 'p95'.padStart(COL_P)
    output += 'p99'.padStart(COL_P)
    output += 'p100'.padStart(COL_P)
    output += '  Trend (first 3 ... last 3)\n'
    output += '─'.repeat(COL_ACTION + COL_COUNT + COL_P * 4 + COL_TREND) + '\n'

    for (const action of actions) {
      const timings = this.timings
        .filter(t => t.action === action)
        .map(t => t.ms)

      if (timings.length === 0) {
        output += `${action.padEnd(COL_ACTION)}${'-'.padStart(COL_COUNT)}\n`
        continue
      }

      const sorted = [...timings].sort((a, b) => a - b)
      const p50 = sorted[Math.floor(sorted.length * 0.50)]
      const p95 = sorted[Math.floor(sorted.length * 0.95)]
      const p99 = sorted[Math.floor(sorted.length * 0.99)]
      const p100 = sorted[sorted.length - 1]

      const first3 = timings.slice(0, 3).map(t => t.toFixed(0))
      const last3 = timings.slice(-3).map(t => t.toFixed(0))
      const trend = `[${first3.join(', ')} ... ${last3.join(', ')}]`

      output += action.padEnd(COL_ACTION)
      output += timings.length.toString().padStart(COL_COUNT)
      output += p50.toFixed(0).padStart(COL_P)
      output += p95.toFixed(0).padStart(COL_P)
      output += p99.toFixed(0).padStart(COL_P)
      output += p100.toFixed(0).padStart(COL_P)
      output += `  ${trend}\n`
    }

    console.log('\nTimings Analysis:\n' + output)
  }

  private async balanceCheck() {
    const balanceSheetModel = this.model.balanceSheet(this.clock.now)
    const balanceSheetReal = await this.reporter.balanceSheet(this.clock.now)

    const model = balanceSheetModel.toTAccounts(this.dfspIds, ['USD'])
    const real = balanceSheetReal.toTAccounts(this.dfspIds, ['USD'])

    if (model !== real) {
      console.log(SettlementFuzzer.printSideBySide(real, model, 'Real', 'Model'))
      throw new Error(`balance state drifted.`)
    }
    assert.equal(model, real)
  }

  private async doStep(): Promise<ActionName> {
    const action = this.randomAction2()
    await this.actions[action]()
    this.clock.tick()

    return action
  }

  private randomAction2(): ActionName {
    const table = PRNG.generateWeightedChoiceTable<ActionName>(this.weights)
    return this.prng.randomElementFrom(table)
  }

  private randomAction(): () => Promise<void> {
    const table = PRNG.generateWeightedChoiceTable<ActionName>(this.weights)
    const action = this.prng.randomElementFrom(table)
    return this.actions[action]
  }

  private traceResult(action: ActionName, input: any, output: any, statePost?: string, statePre?: string) {
    const outputClone = structuredClone(output)
    this._trace.push({
      step: this.step,
      action,
      path: '',
      payload: input,
      code: 0,
      body: outputClone,
      prngCalls: this.prng.callCount,
      statePost,
      statePre,
    })
  }

  private actions: Record<ActionName, () => Promise<void>> = {
    deposit: () => this.deposit(),
    withdraw: () => this.withdraw(),
    pay: () => this.pay(),
    settle: () => this.settle()
  }

  private async deposit(): Promise<void> {
    const dfspId = this.randomDfsp()
    const amountDeposit = this.prng.intExclusive(100000)

    const cmd = {
      dfspId,
      amount: Number((amountDeposit / 100).toFixed(2)),
      currency: 'USD',
      transferId: this.prng.uuidv4(),
      reason: this.prng.randomString()
    }
    const resultDeposit = await this.ledger.deposit(cmd)
    if (resultDeposit.type === 'FAILURE') {
      logger.error(`deposit() failed with error: ${resultDeposit.error.message}`)
    }
    this.traceResult('deposit', cmd, resultDeposit)

    this.model.deposit(dfspId, BigInt(amountDeposit))
  }

  private async withdraw(): Promise<void> {
    const dfspId = this.randomDfsp()
    const balance = this.model.getBalance(dfspId)
    const availableDeposit = balance.deposit.netDebits
    const availableUnrestricted = balance.unrestricted.netCredits
    const availableMin = availableDeposit < availableUnrestricted ? availableDeposit : availableUnrestricted
    if (availableMin === 0n) return

    // Can withdraw up to the netDebit amount.
    const amount = this.prng.intExclusive(Number(availableMin))

    const transferId = this.prng.uuidv4()
    const cmdWithdrawPrepare = {
      dfspId,
      amount: amount / 100,
      currency: 'USD',
      transferId,
      reason: this.prng.randomString()
    }
    const cmdWithdrawCommit = { transferId }
    const resultWithdrawPrepare = await this.ledger.withdrawPrepare(cmdWithdrawPrepare)
    unwrap(resultWithdrawPrepare)
    const resultWithdrawCommit = await this.ledger.withdrawCommit(cmdWithdrawCommit)
    unwrap(resultWithdrawCommit)

    this.traceResult(
      'withdraw',
      [cmdWithdrawPrepare, cmdWithdrawCommit],
      [resultWithdrawPrepare, resultWithdrawCommit]
    )
    this.model.withdraw(dfspId, BigInt(amount))
  }

  private async pay(): Promise<void> {
    const [payer, payee] = this.randomDfspPair()
    const balancePayer = this.model.getBalance(payer)

    // const balanceSheetPre = await this.reporter.balanceSheet(this.clock.now)

    // Payer can send up to their unrestricted net credit amount.
    const availableDeposit = balancePayer.deposit.netDebits
    const availableUnrestricted = balancePayer.unrestricted.netCredits
    const availableMin = availableDeposit < availableUnrestricted ? availableDeposit : availableUnrestricted
    if (availableMin === 0n) return

    const amount = this.prng.intExclusive(Number(availableMin))

    const payment = ApiHelpers.buildPayment()
      .deps(harness)
      .parties(payer, payee)
      .transferId(this.prng.uuidv4())
      .amount((amount / 100).toFixed(2), 'USD')
      .expiry(10e10)
      .date(this.clock.now)
      .build()
    const prepare = payment.toPrepare()
    const resultPrepare = await this.ledger.prepare([prepare])
    if (resultPrepare[0].tag !== PaymentPrepareResultTag.OK) {
      logger.warn(`prepare failed`, resultPrepare[0].tag)
    }
    const fulfil = payment.toFulfil()
    const resultFulfil = await this.ledger.fulfil([fulfil])
    if (resultFulfil[0].tag !== PaymentFulfilResultTag.OK) {
      logger.warn(`fulfil failed`, resultFulfil[0].tag)
      // Rollback
      await this.ledger.fulfil([payment.toAbort()])
    }

    // const balanceSheetPost = await this.reporter.balanceSheet(this.clock.now)

    this.traceResult(
      'pay',
      [prepare, fulfil],
      [resultPrepare, resultFulfil],
      // balanceSheetPost.toTAccounts([payer, payee], ['USD']),
      // balanceSheetPre.toTAccounts([payer, payee], ['USD'])
    )

    // Only apply to the model if both the prepare and fulfil succeeded.
    if (resultPrepare[0].tag !== PaymentPrepareResultTag.OK) return
    if (resultFulfil[0].tag !== PaymentFulfilResultTag.OK) return
    const paymentModel: Payment = {
      payer,
      payee,
      amount: BigInt(amount),
      ts: this.clock.now
    }
    this.model.pay(paymentModel)
  }

  private async settle(): Promise<void> {
    const unit = this.prng.randomElementWeighted(
      ['ms', 's', 'm', 'h', 'd'],
      [100, 60, 12, 5, 1],
    ) as Parameters<typeof pastDate>[1]
    const amount = this.prng.intExclusive(3) + 1
    const close = this.clock.now
    const open = new Date(0)

    const balanceSheetPre = await this.reporter.balanceSheet(this.clock.now)

    // TODO: come up with more complicated windows later on!
    const optionsSettlement: OptionsSettlement = {
      windows: [
        [open, close]
      ]
    }

    try {
      await this.settleLedger()
    } catch(err: any) {
      if (err.message.match(/^No fulfilled payments found.*/)) return
      throw err
    }
    this.model.settle(optionsSettlement)

    const balanceSheetPost = await this.reporter.balanceSheet(this.clock.now)
    this.traceResult(
      'settle',
      {},
      {},
      balanceSheetPost.toTAccounts(this.dfspIds, ['USD']),
      balanceSheetPre.toTAccounts(this.dfspIds, ['USD'])
    )
  }

  /**
   * Close the open window and settle all unsettled payments.
   */
  private async settleLedger(): Promise<void> {
    // Get the open window.
    const responseGetWindows = await this.ledger.getSettlementWindows({ state: 'OPEN' })
    assert(responseGetWindows.type === 'SUCCESS')
    assert(responseGetWindows.result.length === 1)
    const windowId = responseGetWindows.result[0].settlementWindowId

    // Close the settlement window.
    const cmdCloseSettlementWindow: SettlementCloseWindowCommand = {
      id: windowId,
      reason: this.prng.randomString(),
      now: this.clock.now
    }
    const responseCloseWindow = await this.ledger.closeSettlementWindow(cmdCloseSettlementWindow)
    assert(responseCloseWindow.type === 'SUCCESS')

    const responseGetClosedWindows = await this.ledger.getSettlementWindows({ state: 'CLOSED' })
    assert(responseGetClosedWindows.type === 'SUCCESS')

    const cmdSettlementPrepare: SettlementPrepareCommand = {
      windowIds: responseGetClosedWindows.result.map(window => window.settlementWindowId),
      model: 'DEFERRED_MULTILATERAL_NET_USD',
      reason: this.prng.randomString(),
      now: this.clock.now
    }
    // console.log(`settleLedger() - settling windows: [${cmdSettlementPrepare.windowIds.join(',')}]`)
    const responseSettlementPrepare = await this.ledger.settlementPrepare(cmdSettlementPrepare)
    if (responseSettlementPrepare.type === 'FAILURE') {
      throw responseSettlementPrepare.error
    }
    const settlementId = responseSettlementPrepare.result.id
    const resultGetSettlement = await this.ledger.getSettlement({ id: settlementId })
    assert(resultGetSettlement.type === 'SUCCESS')
    const updates = resultGetSettlement.result.participants.map(participantAny => {
      const participant = participantAny as SettlementParticipantV2
      // assert(participant.accounts.length === 1)
      if (participant.accounts.length !== 1) {
        throw new Error(`Expected exactly 1 account.`)
      }
      const update: SettlementUpdateV2 = {
        dfspId: participant.dfspId,
        accountId: participant.accounts[0].id,
        state: 'PS_TRANSFERS_RECORDED',
        reason: 'test',
        externalReference: 'testing'
      }
      return update
    })
    const responseSettlementUpdate = await this.ledger.settlementUpdate({
      id: settlementId,
      updates
    })
    assert(responseSettlementUpdate.type === 'SUCCESS')
    const resultCommit = await this.ledger.settlementCommit({ id: settlementId })
    // assert(resultCommit.type === 'SUCCESS')
    if (resultCommit.type === 'FAILURE') {
      logger.error(`settlementCommit failed with error: ${resultCommit.error.message}.`)
      throw resultCommit.error
    }

    const resultGetSettlementFinal = await this.ledger.getSettlement({ id: settlementId })
    assert(resultGetSettlementFinal.type === 'SUCCESS')
    assert(resultGetSettlementFinal.result.state === 'SETTLED')
  }

  private randomDfsp(): string {
    return this.prng.randomElementFrom(this.dfspIds)
  }

  private randomDfspPair(): [string, string] {
    return this.prng.randomSampleFrom(this.dfspIds, 2) as [string, string]
  }

  private static printSideBySide(
    left: string,
    right: string,
    labelLeft: string,
    labelRight: string):
    string {
    const leftLines = left.split('\n')
    const rightLines = right.split('\n')
    const maxLines = Math.max(leftLines.length, rightLines.length)
    const leftWidth = Math.max(...leftLines.map(l => l.length), labelLeft.length)

    let output = ''
    output += `${labelLeft.padEnd(leftWidth)}  │  ${labelRight}\n`
    output += `${'─'.repeat(leftWidth)}──┼──${'─'.repeat(40)}\n`

    for (let i = 0; i < maxLines; i++) {
      const l = (leftLines[i] || '').padEnd(leftWidth)
      const r = rightLines[i] || ''
      output += `${l}  │  ${r}\n`
    }

    return output
  }
}

function unwrap(response: WithdrawPrepareResponse | WithdrawCommitResponse) {
  if (response.type === 'SUCCESS') {
    return
  }

  if (response.type === 'FAILURE') {
    throw response.error
  }
  if (response.type === 'INSUFFICIENT_FUNDS') {
    throw new Error(`insufficent funds`)
  }
} 