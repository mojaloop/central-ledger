import { describe, it } from 'node:test'
import PRNG from '../prng'
import assert from 'node:assert'
import { loggerFactory } from '@mojaloop/central-services-logger/src/contextLogger'
import MockClock, { Clock } from '../mock-clock'
import { envOrDefaultNumber, pastDate } from '../util'
import ReferenceClearing from './model'
import { OptionsSettlement, Payment } from './types'

const logger = loggerFactory()

describe('reference-clearing', () => {
  it('is internally consistent', () => {
    const iterations = 100
    const stepsMax = envOrDefaultNumber('STEPS_MAX', 5000)
    const seed = envOrDefaultNumber('SEED', Math.floor(Math.random() * 1e8))
    const prng = new PRNG(seed)
    const clock = new MockClock(prng, new Date('2026-01-01'))

    logger.warn(`\tSEED      = ${seed}`)
    logger.warn(`\tSTEPS_MAX = ${stepsMax} `)

    for (let idx = 0; idx < iterations; idx++) {
      const options: FuzzOptions = {
        iteration: idx,
        stepsMax
      }
      const fuzz = new ReferenceClearingFuzzer(options, prng, clock)
      fuzz.run()
    }
  })
})

interface FuzzOptions {
  /**
   * Hint about which iteration we're on.
   */
  iteration: number,

  /**
   * How many steps the fuzzer should take.
   */
  stepsMax: number
}

type ActionName =
  | 'deposit'
  | 'withdrawPrepare'
  | 'withdrawCommit'
  | 'withdrawAbort'
  | 'disableDfsp'
  | 'enableDfsp'
  | 'disableAccount'
  | 'enableAccount'
  | 'setNetDebitCap'
  | 'payPrepare'
  | 'payFulfil'
  | 'payAbort'
  | 'settle'

class ReferenceClearingFuzzer {
  private step = 1
  private readonly stepsMax: number
  private weights: Record<string, number> = {}
  private model: ReferenceClearing
  private dfspIds: Array<string>
  private pendingWithdraws: Map<number, { dfspId: string, amount: bigint }> = new Map()
  private pendingPayments: Set<number> = new Set()
  private closedDfsps: Set<string> = new Set()
  private closedDfspAccounts: Set<string> = new Set()

  private countPaymentsPrepared = 0
  private countPaymentsFulfilled = 0
  private countPaymentsAborted = 0
  private countSettlementsRun = 0

  /**
   * Run the `sweepPayableAndReturned` job every _n_ steps.
   */
  private sweepInterval = 100;

  constructor(
    private options: FuzzOptions,
    private prng: PRNG,
    private clock: Clock
  ) {
    assert(options.stepsMax)
    this.stepsMax = options.stepsMax

    // Generate dfsp ids sequentially.
    // this.dfspIds = PRNG.randomDfsps(this.prng.intExclusive(200))
    this.dfspIds = PRNG.randomDfsps(this.prng.intExclusive(20))
    this.model = new ReferenceClearing(this.dfspIds)

    // Randomly turn off and on clearing credit.
    this.dfspIds.forEach(dfspId => {
      this.model.setClearingCredit({dfspId, clearingCredit: this.prng.coin()})
    })

    this.applyWeights()
  }

  private applyWeights() {
    const weight = () => {
      const base = this.prng.intExclusive(10)
      return base * base
    }

    this.weights = Object.fromEntries(
      Object.keys(this.actions).map(a => [a, weight()])
    )
  }

  public run() {
    try {
      while (this.step <= this.stepsMax) {
        this.doStep()
        this.clock.tick()

        if (this.step % this.sweepInterval === 0) {
          this.model.sweepPayableAndReturned()
        }

        this.step += 1
      }
    } catch (err: any) {
      logger.error(`ReferenceClearingFuzzer.run() died on step: ${this.step}.`)
      logger.error(`Error: ${err.message}\nStack: ${err.stack}`)
      logger.error(`ReferenceClearingFuzzer.run() rerun with SEED=${this.prng.seed}`)
      throw err
    }

    logger.warn(`[${`${this.options.iteration}`.padStart(2)}] ReferenceClearingFuzzer: prepared=${`${this.countPaymentsPrepared}`.padStart(6)}` +
      ` fulfilled=${`${this.countPaymentsFulfilled}`.padStart(6)}` +
      ` aborted=${`${this.countPaymentsAborted}`.padStart(6)}` +
      ` settlements run=${`${this.countSettlementsRun}`.padStart(6)}`
    )
  }

  private doStep() {
    try {
      this.randomAction()()
      this.clock.tick()

    } catch (err: any) {
      logger.error(`Fuzzer died on iteration=${this.options.iteration} step=${this.step} with error: ${err.message}.`)

      // Print the balance sheet for debugging.
      // logger.warn(`Balance Sheet:\n` + this.model.tAccounts(this.clock.now))

      throw err
    }
  }

  private randomAction(): () => void {
    const table = PRNG.generateWeightedChoiceTable<ActionName>(this.weights)
    const action = this.prng.randomElementFrom(table)
    return this.actions[action]
  }

  private actions: Record<ActionName, () => void> = {
    deposit: () => this.deposit(),
    withdrawPrepare: () => this.withdrawPrepare(),
    withdrawCommit: () => this.withdrawCommit(),
    withdrawAbort: () => this.withdrawAbort(),
    disableDfsp: () => this.disableDfsp(),
    enableDfsp: () => this.enableDfsp(),
    disableAccount: () => this.disableAccount(),
    enableAccount: () => this.enableAccount(),
    setNetDebitCap: () => this.setNetDebitCap(),
    payPrepare: () => this.payPrepare(),
    payFulfil: () => this.payFulfil(),
    payAbort: () => this.payAbort(),
    settle: () => this.settle()
  }

  private deposit() {
    const dfspId = this.randomDfspOpen()
    if (!dfspId) return

    const amountDeposit = this.prng.intExclusive(100000)
    this.model.deposit(dfspId, BigInt(amountDeposit))
  }

  private withdrawPrepare() {
    const dfspId = this.randomDfspOpen()
    if (!dfspId) return

    const balance = this.model.getBalance(dfspId).availableToWithdraw
    if (balance === 0n) return

    const amount = this.prng.bigintExclusive(balance)
    const idxWithdrawal = this.model.withdrawPrepare(dfspId, BigInt(amount))
    this.pendingWithdraws.set(idxWithdrawal, { dfspId, amount: BigInt(amount) })

    return
  }

  private withdrawCommit() {
    const eligible = this.dfspsWithPendingWithdrawals()
    if (eligible.length === 0) return

    const dfspId = this.prng.randomElementFrom(eligible)
    const pendingForDfsp = [...this.pendingWithdraws.entries()]
      .filter(([_, p]) => p.dfspId === dfspId)

    const [id] = this.prng.randomElementFrom(pendingForDfsp)
    this.model.withdrawCommit(id)
    this.pendingWithdraws.delete(id)
  }

  private withdrawAbort() {
    if (this.pendingWithdraws.size === 0) return

    const [randomWithdrawal] = this.prng.randomElementFrom(Array.from(this.pendingWithdraws))
    this.model.withdrawAbort(randomWithdrawal)
    this.pendingWithdraws.delete(randomWithdrawal)
  }

  private disableDfsp() {
    if (this.dfspIds.length === 0) return

    const randomDfsp = this.prng.randomElementFrom(this.dfspIds)
    this.model.disableDfsp(randomDfsp)

    this.closedDfsps.add(randomDfsp)
  }

  private enableDfsp() {
    if (this.dfspIds.length === 0) return

    const randomDfsp = this.prng.randomElementFrom(this.dfspIds)
    this.model.enableDfsp(randomDfsp)

    this.closedDfsps.delete(randomDfsp)
  }

  private disableAccount() {
    if (this.dfspIds.length === 0) return

    const randomDfsp = this.prng.randomElementFrom(this.dfspIds)
    this.model.disableAccount(randomDfsp)

    this.closedDfspAccounts.add(randomDfsp)
  }

  private enableAccount() {
    if (this.dfspIds.length === 0) return

    const randomDfsp = this.prng.randomElementFrom(this.dfspIds)
    this.model.enableAccount(randomDfsp)

    this.closedDfspAccounts.delete(randomDfsp)
  }

  private setNetDebitCap() {
    if (this.dfspIds.length === 0) return

    const randomDfsp = this.prng.randomElementFrom(this.dfspIds)
    const balanceDfsp = this.model.getBalance(randomDfsp)
    const sum = balanceDfsp.unrestricted.netCredits + balanceDfsp.restricted.netCredits

    // 50% chance to split somewhere along the total funds.
    let amount = 0n
    if (sum > 2n && this.prng.coin()) {
      amount = this.prng.bigintExclusive(sum / 2n)
      this.model.setNetDebitCap({
        dfspId: randomDfsp,
        amount
      })

      return
    }

    amount = this.prng.coin() ?
      ReferenceClearing.MAX_U128 :
      BigInt(this.prng.intExclusive(1000000))

    this.model.setNetDebitCap({
      dfspId: randomDfsp,
      amount
    })
  }

  private payPrepare() {
    const pair = this.randomDfspPairOpen()
    if (!pair) return

    const [payer, payee] = pair
    const balancePayer = this.model.getBalance(payer)

    // Payer can send up to their unrestricted net credit amount.
    const availableMin = balancePayer.unrestricted.netCredits
    if (availableMin === 0n) return

    const amount = this.prng.intExclusive(Number(availableMin))
    const payment: Payment = {
      payer,
      payee,
      amount: BigInt(amount),
      ts: this.clock.now
    }
    const id = this.model.payPrepare(payment)
    this.pendingPayments.add(id)

    this.countPaymentsPrepared += 1
  }

  private payFulfil() {
    if (this.pendingPayments.size === 0) return

    const randomPayment = this.prng.randomElementFrom(Array.from(this.pendingPayments))
    this.model.payFulfil(randomPayment)
    this.pendingPayments.delete(randomPayment)

    this.countPaymentsFulfilled += 1
  }

  private payAbort() {
    if (this.pendingPayments.size === 0) return

    const randomPayment = this.prng.randomElementFrom(Array.from(this.pendingPayments))
    this.model.payAbort(randomPayment)
    this.pendingPayments.delete(randomPayment)

    this.countPaymentsAborted += 1
  }

  private settle() {
    const unit = this.prng.randomElementWeighted(
      ['ms', 's', 'm', 'h', 'd'],
      [100, 60, 12, 5, 1],
    ) as Parameters<typeof pastDate>[1]
    const amount = this.prng.intExclusive(3) + 1
    const close = pastDate(amount, unit, this.clock.now)
    const open = pastDate(amount, unit, close)

    const optionsSettlement: OptionsSettlement = {
      windows: [
        [open, close]
      ]
    }
    this.model.settle(optionsSettlement)
    this.countSettlementsRun += 1
  }

  private randomDfspOpen(): string | undefined {
    const open = this.dfspIds.filter(id =>
      !this.closedDfsps.has(id) && !this.closedDfspAccounts.has(id)
    )
    if (open.length === 0) return undefined
    return this.prng.randomElementFrom(open)
  }

  private randomDfspPairOpen(): [string, string] | undefined {
    const open = this.dfspIds.filter(id =>
      !this.closedDfsps.has(id) && !this.closedDfspAccounts.has(id)
    )
    if (open.length < 2) return undefined
    return this.prng.randomSampleFrom(open, 2) as [string, string]
  }

  private dfspsWithPendingWithdrawals(): string[] {
    const withPending = new Set([...this.pendingWithdraws.values()].map(p => p.dfspId))
    return [...withPending].filter(id =>
      !this.closedDfsps.has(id) && !this.closedDfspAccounts.has(id)
    )
  }
}
