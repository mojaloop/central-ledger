/*****
 License
 --------------
 Copyright © 2020-2026 Mojaloop Foundation
 The Mojaloop files are made available by the Mojaloop Foundation under the Apache License, Version 2.0 (the "License") and you may not use these files except in compliance with the License. You may obtain a copy of the License at

 http://www.apache.org/licenses/LICENSE-2.0

 Unless required by applicable law or agreed to in writing, the Mojaloop files are distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the License for the specific language governing permissions and limitations under the License.

 Contributors
 --------------
 This is the official list of the Mojaloop project contributors for this file.
 Names of the original copyright holders (individuals or organizations)
 should be listed with a '*' in the first column. People who have
 contributed from an organization can be listed under the organization
 that actually holds the copyright for their contributions (see the
 Mojaloop Foundation for an example). Those individuals should have
 their names indented and be marked with a '-'. Email address can be added
 optionally within square brackets <email>.

 * TigerBeetle
 - Lewis Daly <lewis@tigerbeetle.com>
 --------------

 ******/

import assert from "node:assert"
import { BalanceSheet } from "../../domain/ledger/shared/reporter"
import {
  AccountCode,
  LedgerAccount,
  LegacyLedgerAccount,
  LegacyLimitItem,
} from "../../domain/ledger/shared/types"
import { Account, AccountFlag, GrossObligation, OptionsSettlement, Payment } from "./types"
import { minBigint } from "../util"


class AccountSet {
  public root: Account = new Account([])

  // Assets.
  /**
   * Funds deposited at scheme for supporting payments.
   */
  public deposit: Account = new Account([])

  /**
   * Funds owed to the scheme for cleared payments. 
   */
  public receivable: Account = new Account([AccountFlag.creditsMustNotExceedDebits])

  // Liabilities.

  /**
   * Available funds for payments.
   */
  public unrestricted: Account = new Account([AccountFlag.debitsMustNotExceedCredits])

  /**
   * Available funds that exceed the net debit cap.
   */
  public restricted: Account = new Account([AccountFlag.debitsMustNotExceedCredits])

  /**
   * Payments prepared but not fulfilled.
   */
  public reserved: Account = new Account([AccountFlag.debitsMustNotExceedCredits])

  /**
   * Funds returned after a payment was aborted.
   */
  public returned: Account = new Account([AccountFlag.debitsMustNotExceedCredits])

  /**
   * Payments fulfilled but not settled (counted against the NDC).
   */
  public committed: Account = new Account([])

  /**
   * Funds owed by the scheme from cleared payments.
   */
  public payable: Account = new Account([AccountFlag.debitsMustNotExceedCredits])


  private _netDebitCap: bigint = ReferenceClearing.MAX_U128
  private _clearingCredit: boolean = false

  constructor(private dfspId: string) { }

  public getAccounts(): Array<Account> {
    return [
      this.root,
      this.deposit,
      this.receivable,
      this.unrestricted,
      this.restricted,
      this.reserved,
      this.committed,
      this.returned,
      this.payable,
    ]
  }

  public setNetDebitCap(amount: bigint): void {
    if (amount === this._netDebitCap) return
    this._netDebitCap = amount

    this._moveNetDebitCap()
  }

  get netDebitCap() {
    return this._netDebitCap
  }

  /**
   * When clearing credit is enabled, lets the Payee use the funds in payable to 
   * support payments.
   */
  public setClearingCredit(clearingCredit: boolean): void {
    this._clearingCredit = clearingCredit;
  }

  get clearingCredit() {
    return this._clearingCredit;
  }

  /**
   * Move all funds from restricted to unrestricted.
   */
  public sweepRestrictedToUnrestricted() {
    const amount = this.restricted.netCredits
    this.restricted.debit(amount)
    this.unrestricted.credit(amount)
  }

  /**
   * Perform the 'Chess Move' to cap the unrestricted account to the net debit cap amount.
   */
  public moveNetDebitCap() {
    this._moveNetDebitCap()
  }

  private _moveNetDebitCap() {
    // Move all funds from restricted to unrestricted.
    const amountRestricted = this.restricted.netCredits
    this.restricted.debit(amountRestricted)
    this.unrestricted.credit(amountRestricted)

    // Reduce the amount we apply by the outstanding obligations the dfsp already has.
    let netDebitCapRemainder = this._netDebitCap
    netDebitCapRemainder -= this.reserved.netCredits
    netDebitCapRemainder -= this.committed.netCredits
    // If the dfsp has already promised funds, then decreases the NDC, this could be the case.
    if (netDebitCapRemainder < 0n) {
      netDebitCapRemainder = 0n
    }

    const amountUnrestricted = this.unrestricted.netCredits
    // Move from unrestricted to restricted.
    this.unrestricted.debit(amountUnrestricted)
    this.restricted.credit(amountUnrestricted)

    // Move back the NDC remainder.
    const balancingDebit = minBigint(netDebitCapRemainder, this.restricted.netCredits);
    this.restricted.debit(balancingDebit)
    this.unrestricted.credit(balancingDebit)
  }

  /**
   * Returns the total amount the dfsp can withdraw. It's the smaller of 
   * (deposit.netDebits, (this.unrestricted.netCredits + this.restricted.netCredits))
   */
  get availableToWithdraw() {
    const debitSide = this.deposit.netDebits
    // Deposit could be in overdraft.
    if (debitSide <= 0n) return 0n

    const creditSide = this.unrestricted.netCredits + this.restricted.netCredits

    return minBigint(debitSide, creditSide)
  }

  /**
   * Assert that the balance of the unrestricted account does not exceed the net debit cap.
   */
  public checkNetDebitCap(): void {
    if (this.unrestricted.netCredits > this.netDebitCap) {
      throw new Error(`Net debit cap violation for ${this.dfspId}. ` +
        `unrestricted.netCredits=${this.unrestricted.netCredits} ` +
        `netDebitCap=${this.netDebitCap}`
      )
    }
  }

  /**
   * Legacy representation of the dfsp accounts, summed into POSITION and SETTLEMENT.
   */
  public toDfspAccounts(now: Date): Array<LegacyLedgerAccount> {
    return [
      {
        id: 0n,
        ledgerAccountType: 'POSITION',
        currency: 'USD',
        isActive: true,
        value: Number(this.unrestricted.netCredits),
        reservedValue: 0,
        changedDate: now,
        createdDate: now,
      },
      {
        id: 1n,
        ledgerAccountType: 'SETTLEMENT',
        currency: 'USD',
        isActive: true,
        value: Number(this.deposit.netDebits),
        reservedValue: 0,
        changedDate: now,
        createdDate: now,
      }
    ]
  }

  /**
   * Detailed representation of the dfsp accounts.
   */
  public toDfspAccountsExtended(): Array<LedgerAccount> {
    let id = 0n
    const currency = 'USD'

    return [
      {
        id: id += 1n,
        code: AccountCode.Deposit,
        currency,
        status: 'ENABLED',
        creditsPosted: this.deposit.creditsPosted,
        debitsPosted: this.deposit.debitsPosted,
        creditsPending: this.deposit.creditsPending,
        debitsPending: this.deposit.debitsPending,
      },
      {
        id: id += 1n,
        code: AccountCode.Receivable,
        currency,
        status: 'ENABLED',
        creditsPosted: this.receivable.creditsPosted,
        debitsPosted: this.receivable.debitsPosted,
        creditsPending: this.receivable.creditsPending,
        debitsPending: this.receivable.debitsPending,
      },
      {
        id: id += 1n,
        code: AccountCode.Unrestricted,
        currency,
        status: 'ENABLED',
        creditsPosted: this.unrestricted.creditsPosted,
        debitsPosted: this.unrestricted.debitsPosted,
        creditsPending: this.unrestricted.creditsPending,
        debitsPending: this.unrestricted.debitsPending,
      },
      {
        id: id += 1n,
        code: AccountCode.Restricted,
        currency,
        status: 'ENABLED',
        creditsPosted: this.restricted.creditsPosted,
        debitsPosted: this.restricted.debitsPosted,
        creditsPending: this.restricted.creditsPending,
        debitsPending: this.restricted.debitsPending,
      },
      {
        id: id += 1n,
        code: AccountCode.Reserved,
        currency,
        status: 'ENABLED',
        creditsPosted: this.reserved.creditsPosted,
        debitsPosted: this.reserved.debitsPosted,
        creditsPending: this.reserved.creditsPending,
        debitsPending: this.reserved.debitsPending,
      },
      {
        id: id += 1n,
        code: AccountCode.Committed,
        currency,
        status: 'ENABLED',
        creditsPosted: this.committed.creditsPosted,
        debitsPosted: this.committed.debitsPosted,
        creditsPending: this.committed.creditsPending,
        debitsPending: this.committed.debitsPending,
      },
      {
        id: id += 1n,
        code: AccountCode.Returned,
        currency,
        status: 'ENABLED',
        creditsPosted: this.returned.creditsPosted,
        debitsPosted: this.returned.debitsPosted,
        creditsPending: this.returned.creditsPending,
        debitsPending: this.returned.debitsPending,
      },
      {
        id: id += 1n,
        code: AccountCode.Payable,
        currency,
        status: 'ENABLED',
        creditsPosted: this.payable.creditsPosted,
        debitsPosted: this.payable.debitsPosted,
        creditsPending: this.payable.creditsPending,
        debitsPending: this.payable.debitsPending,
      }
    ]
  }
}

interface NetDebitCap {
  dfspId: string

  /**
   * Set to MAX_U128 for 'unlimited'.
   */
  amount: bigint
}

interface ClearingCredit {
  dfspId: string,
  clearingCredit: boolean
}

/**
 * Simplified Mojaloop clearing + settlement model, with some support for lifecycle options.
 */
export default class ReferenceClearing {
  private control = new Account([])
  private settlement = new Account([])
  private dfsps: Record<string, AccountSet> = {}
  private pendingWithdraws: Record<number, { dfspId: string, amount: bigint }> = {}
  private pendingPayments: Record<number, Payment> = {}
  private pendingIdxWithdraw: number = 0
  private pendingIdxPay: number = 0
  private paymentsUnsettled: Array<Payment> = []

  private disabledDfsps: Set<string> = new Set()
  private disabledDfspAccounts: Set<string> = new Set()


  constructor(private ids: Array<string>) {
    this.ids.forEach(dfspId => this.dfsps[dfspId] = new AccountSet(dfspId))
  }

  /**
   * Deposit funds to a dfsp's account.
   * 
   * ```drcr
   *   USD DR dfsp_a:deposit      CR dfsp_a:unrestricted 100
   *   move_ndc()
   * ```
   */
  public deposit(dfspId: string, amount: bigint): void {
    const dfsp = this.getDfsp(dfspId)
    this.checkOpen(dfspId)

    dfsp.deposit.debit(amount)
    dfsp.unrestricted.credit(amount)
    dfsp.moveNetDebitCap()

    this.checkBalances()
    this.checkNetDebitCaps()
  }

  /**
   * Prepare a withdrawal of funds.
   * 
   * ```drcr
   *   USD DR dfsp_a:restricted   CR dfsp_a:unrestricted MAX balancing_debit
   *   USD DR dfsp_a:unrestricted CR dfsp_a:deposit      700 pending ^90
   *   move_ndc()
   * ```
   */
  public withdrawPrepare(dfspId: string, amount: bigint): number {
    const dfsp = this.getDfsp(dfspId)
    this.checkOpen(dfspId)

    // Per-transfer balance check.
    if (amount > dfsp.deposit.netDebits) {
      throw new Error('Credits must not exceed debits.')
    }

    // Sweep balance from restricted to unrestricted.
    dfsp.sweepRestrictedToUnrestricted()
    dfsp.unrestricted.debitPending(amount)
    dfsp.deposit.creditPending(amount)
    dfsp.moveNetDebitCap()

    this.checkBalances()
    this.checkNetDebitCaps()

    const idx = this.pendingIdxWithdraw
    this.pendingIdxWithdraw += 1

    this.pendingWithdraws[idx] = {
      dfspId, amount
    }

    return idx
  }

  /**
   * Commit a withdrawal of funds.
   * 
   * ```drcr
   *   USD DR dfsp_a:unrestricted CR dfsp_a:deposit 700 post_pending_transfer ^90
   * ```
   */
  public withdrawCommit(id: number) {
    // Take the withdrawal id and post pending.
    const withdrawal = this.pendingWithdraws[id]
    assert(withdrawal)

    const { dfspId, amount } = withdrawal
    const dfsp = this.getDfsp(dfspId)
    this.checkOpen(dfspId)

    dfsp.unrestricted.debitPostPending(amount)
    dfsp.deposit.creditPostPending(amount)
    this.checkBalances()
    this.checkNetDebitCaps()

    delete this.pendingWithdraws[id]
  }

  /**
   * Abort a withdrawal of funds.
   * 
   * ```drcr
   *   USD DR dfsp_a:unrestricted CR dfsp_a:deposit 700 void_pending_transfer ^90
   * ```
   */
  public withdrawAbort(idx: number) {
    // Take the withdrawal id and void pending.
    const withdrawal = this.pendingWithdraws[idx]
    assert(withdrawal)

    const { dfspId, amount } = withdrawal
    const dfsp = this.getDfsp(dfspId)

    // We don't check if the dfsp is active to abort a withdrawal.
    dfsp.unrestricted.debitVoidPending(amount)
    dfsp.deposit.creditVoidPending(amount)
    dfsp.moveNetDebitCap()

    this.checkBalances()
    this.checkNetDebitCaps()
    delete this.pendingWithdraws[idx]
  }

  /**
   * Change the Net Debit Cap.
   */
  public setNetDebitCap(netDebitCap: NetDebitCap) {
    const dfsp = this.getDfsp(netDebitCap.dfspId)
    dfsp.setNetDebitCap(netDebitCap.amount)

    this.checkBalances()
    this.checkNetDebitCaps()
  }

  public setClearingCredit(setting: ClearingCredit) {
    const dfsp = this.getDfsp(setting.dfspId)
    dfsp.setClearingCredit(setting.clearingCredit)
  }

  public disableDfsp(dfspId: string) {
    this.getDfsp(dfspId)
    this.disabledDfsps.add(dfspId)
  }

  public enableDfsp(dfspId: string) {
    this.getDfsp(dfspId)
    this.disabledDfsps.delete(dfspId)
  }

  public disableAccount(dfspId: string) {
    this.getDfsp(dfspId)
    this.disabledDfspAccounts.add(dfspId)
  }

  public enableAccount(dfspId: string) {
    this.getDfsp(dfspId)
    this.disabledDfspAccounts.delete(dfspId)
  }

  /**
   * Prepare a payment.
   * 
   * ```drcr
   *  GLB DR dfsp_a:root         CR dfsp_b:root         45 pending ^1
   *  USD DR dfsp_a:unrestricted CR dfsp_b:unrestricted  0
   *  USD DR dfsp_a:unrestricted CR dfsp_a:reserved     45
   * ```
   */
  public payPrepare(payment: Payment): number {
    const payer = this.getDfsp(payment.payer)
    const payee = this.getDfsp(payment.payee)
    this.checkOpen(payment.payer)
    this.checkOpen(payment.payee)

    // Lifecycle transfer that follows the Mojaloop clearing lifecycle.
    payer.root.debitPending(payment.amount)
    payee.root.creditPending(payment.amount)

    // Ensure both dfsp accounts exist for this currency. 
    // We might choose to remove this transfer at a later date.
    payer.unrestricted.debit(0n)
    payee.unrestricted.credit(0n)

    // Reserve the Payer's funds.
    payer.unrestricted.debit(payment.amount)
    payer.reserved.credit(payment.amount)

    const idx = this.pendingIdxPay
    this.pendingIdxPay += 1
    this.pendingPayments[idx] = payment

    this.checkBalances()
    this.checkNetDebitCaps()
    return idx
  }

  /**
   * Fulfil a payment.
   * 
   * ```drcr
   *   GLB DR dfsp_a:root           CR dfsp_b:root            45 post_pending_transfer ^1
   *   USD DR dfsp_a:reserved       CR dfsp_a:committed       45
   *   USD DR dfsp_a:receivable     CR dfsp_b:payable         45
   *   move_ndc()
   * ```
   */
  public payFulfil(id: number) {
    const payment = this.pendingPayments[id]
    assert(payment)

    const payer = this.getDfsp(payment.payer)
    const payee = this.getDfsp(payment.payee)

    // Post the pending lifecycle transfer. 
    payer.root.debitPostPending(payment.amount)
    payee.root.creditPostPending(payment.amount)

    // Keep track of the Payer's total committments to the scheme.
    payer.reserved.debit(payment.amount)
    payer.committed.credit(payment.amount)

    // Raise a receivable from the Payer, and a payable to Payee, which will be dismissed when
    // this payment is settled.
    payer.receivable.debit(payment.amount)
    payee.payable.credit(payment.amount)

    if (payee.clearingCredit) {
      // Payee has clearing credit enabled, allow them to use this to make payments.
      payee.payable.debit(payment.amount)
      payee.restricted.credit(payment.amount)
    }

    this.checkBalances()
    this.checkNetDebitCaps()

    this.paymentsUnsettled.push(payment)
    delete this.pendingPayments[id]
  }

  public payPrepareAndFulfil(payment: Payment): void {
    const id = this.payPrepare(payment)
    this.payFulfil(id)
  }

  /**
   * Abort a payment.
   * 
   * ```drcr
   *   GLB DR dfsp_a:root       CR dfsp_b:root         45 void_pending_transfer ^1
   *   USD DR dfsp_a:restricted CR dfsp_a:returned 45
   *   move_ndc()
   * ```
   */
  public payAbort(id: number) {
    const payment = this.pendingPayments[id]
    assert(payment)

    const payer = this.getDfsp(payment.payer)
    const payee = this.getDfsp(payment.payee)

    // Void the lifecycle transfer.
    payer.root.debitVoidPending(payment.amount)
    payee.root.creditVoidPending(payment.amount)

    // Reverse the reserved funds. It's not safe to just credit unrestricted, since
    // the payer's NDC might have changed in the meantime.
    payer.reserved.debit(payment.amount)
    payer.returned.credit(payment.amount)

    this.checkBalances()
    this.checkNetDebitCaps()
    delete this.pendingPayments[id]
  }

  /**
   * Iterate through all of the dfsps with a payable net_credits > 0, and _iff_ they
   * have clearingCredit enabled, let them spend this liquidity.
   * 
   * ```drcr
   *   USD DR dfsp_b:payable        CR dfsp_b:unrestricted   MAX balancing_debit
   * ```
   * 
   * Also sweep through the returned funds and move back to unrestricted safely.
   * 
   * ```drcr
   *   USD DR dfsp_b:return         CR dfsp_b:unrestricted   MAX balancing_debit
   * ```
   * 
   * Then apply the net debit cap.
   */
  public sweepPayableAndReturned() {
    Object.values(this.dfsps).forEach(dfsp => {
      // Only give DFSP clearing credit if it's enabled.
      if (dfsp.clearingCredit) {
        const payableNetCredits = dfsp.payable.netCredits;
        assert(payableNetCredits >= 0n)
        dfsp.payable.debit(payableNetCredits)
        dfsp.unrestricted.credit(payableNetCredits)
      }

      const returnedNetCredits = dfsp.returned.netCredits;
      assert(returnedNetCredits >= 0n)
      dfsp.returned.debit(returnedNetCredits)
      dfsp.unrestricted.credit(returnedNetCredits)

      dfsp.moveNetDebitCap()
    })

    this.checkBalances()
    this.checkNetDebitCaps()
  }

  public settle(options: OptionsSettlement): void {
    assert(options)
    assert(options.windows.length === 1, 'Only single window is currently supported.')
    const [start, end] = options.windows[0]
    assert(start.getTime() < end.getTime())

    const paymentsMatch = []
    const paymentsUnmatch = []

    try {
      for (const payment of this.paymentsUnsettled) {
        if (payment.ts >= start && payment.ts <= end) {
          paymentsMatch.push(payment)
        } else {
          paymentsUnmatch.push(payment)
        }
      }
      this.paymentsUnsettled = paymentsUnmatch

      if (paymentsMatch.length === 0) return

      const obligations: Record<string, GrossObligation> = {}
      for (const dfsp of Object.keys(this.dfsps)) {
        obligations[dfsp] = { dfspToScheme: 0n, schemeToDfsp: 0n }
      }
      
      // For each payment, sum up the obligations.
      for (const payment of paymentsMatch) {
        const obligationPayer = obligations[payment.payer]
        obligations[payment.payer] = {
          dfspToScheme: obligationPayer.dfspToScheme + payment.amount,
          schemeToDfsp: obligationPayer.schemeToDfsp
        }
        const obligationPayee = obligations[payment.payee]
        obligations[payment.payee] = {
          dfspToScheme: obligationPayee.dfspToScheme,
          schemeToDfsp: obligationPayee.schemeToDfsp + payment.amount
        }
      }

      const sumCheck = Object.values(obligations).reduce((acc, curr) => {
        acc = acc + curr.dfspToScheme - curr.schemeToDfsp
        return acc
      }, 0n)
      assert.equal(sumCheck, 0n, 'Expected net movements to sum to zero.')

      assert(this.settlement.netCredits === 0n)
      assert(this.settlement.netDebits === 0n)

      for (const [dfspId, accounts] of Object.entries(this.dfsps)) {
        const obligation = obligations[dfspId]

        // Adjust the deposits by the net amount.
        if (obligation.dfspToScheme > obligation.schemeToDfsp) {
          // DFSP owes Scheme net.
          const net = obligation.dfspToScheme - obligation.schemeToDfsp
          // Reduce the deposit amount by the settlement amount.
          this.settlement.debit(net)
          accounts.deposit.credit(net)

        } else if (obligation.schemeToDfsp > obligation.dfspToScheme) {
          // Scheme owes DFSP net.
          const net = obligation.schemeToDfsp - obligation.dfspToScheme
          // Increase the deposit amount of the dfsp.
          accounts.deposit.debit(net)
          this.settlement.credit(net)

        } else {
          assert(obligation.schemeToDfsp - obligation.dfspToScheme === 0n)
        }

        // Dismiss the receivable the scheme has by zeroing out the committed amount.
        accounts.committed.debit(obligation.dfspToScheme)
        accounts.receivable.credit(obligation.dfspToScheme)

        // Payee side:
        // Sweep up to the settlement amount from Payable -> Restricted.
        const payableNetCredits = accounts.payable.netCredits
        const amountSweep = minBigint(payableNetCredits, obligation.schemeToDfsp)
        accounts.payable.debit(amountSweep)
        accounts.unrestricted.credit(amountSweep)

        accounts.moveNetDebitCap()
      }

      this.checkBalances()
    } catch (err) {
      // Put them back for later settlement.
      this.paymentsUnsettled.push(...paymentsMatch)
      throw err
    }
  }

  public getBalance(dfspId: string): AccountSet {
    return this.getDfsp(dfspId)
  }

  private getDfsp(dfspId: string): AccountSet {
    const dfsp = this.dfsps[dfspId]
    assert(dfsp, `No dfsp '${dfspId}' found.`)
    return dfsp
  }

  private checkOpen(dfspId: string) {
    if (this.disabledDfsps.has(dfspId)) throw new Error(`Dfsp closed: ${dfspId}`)
    if (this.disabledDfspAccounts.has(dfspId)) throw new Error(`Dfsp account closed: ${dfspId}`)
  }

  /**
   * Sum of debits must equal sum of credits.
   */
  private checkBalances(): void {
    let sumDebitsPending = 0n
    let sumCreditsPending = 0n
    let sumDebitsPosted = 0n
    let sumCreditsPosted = 0n

    const allAccounts: Array<Account> = [
      this.control, this.settlement
    ]

    Object.values(this.dfsps).forEach(accountSet => {
      const accounts = accountSet.getAccounts()
      allAccounts.push(...accounts)
    })

    allAccounts.forEach(account => {
      sumDebitsPending += account.debitsPending
      sumCreditsPending += account.creditsPending
      sumDebitsPosted += account.debitsPosted
      sumCreditsPosted += account.creditsPosted
    })

    assert.equal(sumDebitsPosted, sumCreditsPosted)
    assert.equal(sumDebitsPending, sumCreditsPending)
  }

  /**
   * The funds in unrestricted must never exceed the net debit cap.
   */
  private checkNetDebitCaps(): void {
    Object.values(this.dfsps).map(accountSet => accountSet.checkNetDebitCap())
  }

  /**
   * Build a balance sheet that we can compare to the fuzzer's balance sheet.
   */
  public balanceSheet(now: Date): BalanceSheet {
    const dfspAccounts: Record<string, Array<LegacyLedgerAccount>> = {}
    const netDebitCaps: Record<string, Array<LegacyLimitItem>> = {}
    const dfspAccountsExtended: Record<string, Array<LedgerAccount>> = {}

    for (const dfspId of this.ids) {
      const accountSet = this.dfsps[dfspId]
      dfspAccounts[dfspId] = accountSet.toDfspAccounts(now)
      dfspAccountsExtended[dfspId] = accountSet.toDfspAccountsExtended()
      netDebitCaps[dfspId] = []
    }

    return new BalanceSheet({
      generatedAt: now,
      dfspAccounts,
      netDebitCaps,
      dfspAccountsExtended,
      schemeAccountsExtended: this.toSchemeAccountsExtended(),
      currencyConfigs: [{
        currency: 'USD',
        assetScale: 2,
        idOperation: 101,
        idControl: 102,
        settlementBalance: 900n
      }],
    })
  }

  public tAccounts(now: Date, dfspFilter?: Array<string>): string {
    const balanceSheet = this.balanceSheet(now)
    let dfsps = Object.keys(this.dfsps)
    if (dfspFilter) {
      dfsps = dfspFilter
    }

    return balanceSheet.toTAccounts(dfsps, ['USD'])
  }

  private toSchemeAccountsExtended(): Array<LedgerAccount> {
    return [{
      id: 1n,
      code: AccountCode.Settlement,
      currency: 'USD',
      status: 'ENABLED',
      creditsPosted: this.settlement.creditsPosted,
      debitsPosted: this.settlement.debitsPosted,
      creditsPending: this.settlement.creditsPending,
      debitsPending: this.settlement.debitsPending,
    }]
  }

  public static MAX_U128 = 2n ** 128n - 1n
}
